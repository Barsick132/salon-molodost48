#!/bin/sh
# Run as molodost from a systemd timer. Keep this updater outside the releases.
set -eu
umask 077
exec /usr/bin/python3 -I - <<'PY'
import fcntl, gzip, hashlib, io, json, os, pwd, re, signal, sqlite3
import subprocess, tarfile, tempfile, time
from pathlib import Path

if os.geteuid() == 0 or pwd.getpwuid(os.geteuid()).pw_name != 'molodost':
    raise SystemExit('Run as molodost')
os.chdir('/srv/molodost')
lock = os.open('.', os.O_DIRECTORY)
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    raise SystemExit(0)

db = Path('data/site.sqlite')
current = Path('current')
releases = Path('releases')
repo = 'Barsick132/salon-molodost48'
origin = 'https://raw.githubusercontent.com/' + repo + '/vps-releases/'
api = 'https://api.github.com/repos/' + repo + '/git/ref/heads/main'
curl = ['/usr/bin/curl', '-q', '-fsS', '--connect-timeout', '6']

def check(ok, error):
    if not ok:
        raise SystemExit(error)

def download(url, size=65536):
    # No credentials, redirects or local curl configuration.
    args = ['--proto', '=https', '--max-time', '45', '--max-filesize', str(size)]
    return subprocess.run(curl + args + [url], check=True, stdout=subprocess.PIPE).stdout

def main_head():
    ref = json.loads(download(api))
    check(ref['ref'] == 'refs/heads/main' and ref['object']['type'] == 'commit', 'Unexpected Git ref')
    sha = ref['object']['sha']
    check(re.fullmatch('[0-9a-f]{40}', sha), 'Invalid commit')
    return sha

def unpack(data, folder):
    # Limit expansion before parsing. Never restore links, file modes or owners.
    limit = 32 * 1024**2
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as compressed:
        content = compressed.read(limit + 1)
    check(len(content) <= limit, 'Archive too large')
    files = {'dist/server/index.js', 'ops/vps/server.mjs', 'ops/vps/storage.mjs',
             'ops/vps/backup.mjs', 'ops/vps/collect.mjs', 'ops/vps/import.mjs'}
    migrations = {}
    with tarfile.open(fileobj=io.BytesIO(content), mode='r:') as archive:
        for item in archive:
            name = item.name
            sql = re.fullmatch(r'drizzle/[0-9]{4}_[a-z0-9_]+\.sql', name)
            check((name in files or sql) and item.type in (b'0', b'\0') and
                  not item.sparse and 0 < item.size <= limit, 'Unexpected tar entry')
            path = folder / name
            path.parent.mkdir(parents=True, exist_ok=True)
            payload = archive.extractfile(item).read()
            with path.open('xb') as out:
                out.write(payload)
            if sql:
                migrations[path.name] = hashlib.sha256(payload).hexdigest()
            else:
                files.remove(name)
                subprocess.run(['/opt/molodost-node/bin/node', '--check', str(path)], check=True)
    check(not files and migrations, 'Incomplete release')
    with sqlite3.connect('file:data/site.sqlite?mode=ro', uri=True) as conn:
        actual = dict(conn.execute('SELECT name,sha256 FROM vps_migrations'))
    if previous:
        active = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                  for p in (current / 'drizzle').glob('*.sql')}
        check(active == actual, 'Active release and database migrations differ')
    check(migrations == actual, 'Migrations changed. Manual review and backup required')

def ready(sha):
    args = ['--noproxy', '*', '--max-time', '2', '-H', 'Host: 127.0.0.1:18080',
            '-D', '-', '-o', '/dev/null', 'http://127.0.0.1:3100/readyz']
    for _ in range(15):
        time.sleep(1)
        result = subprocess.run(curl + args, stdout=subprocess.PIPE)
        headers = result.stdout.lower().splitlines()
        if not result.returncode and headers and b' 200 ' in headers[0] and (
            b'x-molodost-release: ' + sha.encode() in headers
        ):
            return True
    return False

def switch(link):
    if link is None:
        current.unlink(missing_ok=True)
    else:
        os.symlink(link, tmp / 'next')
        os.replace(tmp / 'next', current)
    Path('restart').touch()

if Path('paused').exists() or not db.is_file():
    raise SystemExit(0)
releases.mkdir(exist_ok=True)
check(not releases.is_symlink(), 'Expected releases directory')
previous = os.readlink(current) if current.is_symlink() else None
check(not current.exists() or previous, 'Expected a current symlink')
if previous:
    check(current.is_dir() and current.resolve().parent == releases.resolve() and
          re.fullmatch('[0-9a-f]{40}', current.resolve().name), 'Invalid current release')
sha = main_head()
target = releases / sha
# A rolled-back SHA also stays on disk. Never restart a known bad release on each tick.
if target.exists() or target.is_symlink():
    raise SystemExit(0)
manifest = json.loads(download(origin + 'manifest.json'))
if manifest['commit'] != sha:
    raise SystemExit(0)  # CI is still building main, or the CDN is stale.
data = download(origin + 'vps.tar.gz', 16 * 1024**2)
check(hashlib.sha256(data).hexdigest() == manifest['sha256'], 'Archive checksum mismatch')

with tempfile.TemporaryDirectory(dir=releases) as temporary:
    tmp = Path(temporary)
    stage = tmp / 'stage'
    unpack(data, stage)
    if main_head() != sha or Path('paused').exists():
        raise SystemExit(0)
    check((current.is_symlink() and os.readlink(current) == previous) or
          (not previous and not os.path.lexists(current)), 'Concurrent switch')
    stage.rename(target)
    signal.signal(signal.SIGTERM, signal.default_int_handler)
    try:
        switch(target)
        check(ready(sha), 'New release failed its readiness check')
    except BaseException:
        switch(previous)
        if previous:
            check(ready(Path(previous).name), 'Rollback health check failed')
        raise
    print('Activated', sha)
PY
