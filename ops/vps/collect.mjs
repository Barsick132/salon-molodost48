import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { requiredMedia } from './import.mjs';

const origin = 'https://salon-molodost48.tidysnow.chatgpt.site';
const mb = 1024 * 1024;
const digest = (data) => createHash('sha256').update(data).digest('hex');

// Keep these signatures aligned with the Worker's sites/media.ts.
function valid(data, type) {
  const ascii = (start, length) => data.toString('latin1', start, start + length);
  switch (type) {
    case 'image/jpeg':
      return data.length > 3 && data.readUInt16BE() === 0xffd8 && data[2] === 0xff;
    case 'image/png':
      return (
        data.length >= 33 &&
        data.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
        ascii(12, 4) === 'IHDR'
      );
    case 'image/webp':
      return ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP' && /^VP8[ LX]$/.test(ascii(12, 4));
    case 'image/svg+xml':
      return /^\s*<svg[\s/>]/i.test(
        data.toString('utf8', 0, 8192).replace(/<\?xml[^>]*>|<!--[^]*?-->|<!DOCTYPE[^>]*>/gi, ''),
      );
    case 'video/mp4':
      return (
        data.length >= 12 && ascii(4, 4) === 'ftyp' && !/^(avif|heic|mif1|qt  )$/.test(ascii(8, 4))
      );
    case 'video/webm':
      return data.toString('hex', 0, 4) === '1a45dfa3' && ascii(4, 124).includes('webm');
    default:
      return false;
  }
}

async function local(path, limit) {
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size > limit) throw new Error('Invalid input');
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}

async function load(entry, attachments, request) {
  const limit = (entry.type.startsWith('video/') ? 50 : 12) * mb;
  const max = entry.size ?? limit;
  if (max > limit) throw new Error('File too large');
  if (attachments) {
    const path = join(attachments, entry.key);
    try {
      if ((await realpath(path)) !== path) throw new Error('Invalid path');
      return await local(path, max);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const url = new URL(entry.url, origin);
  if (url.origin !== origin) throw new Error('Invalid origin');
  const response = await request(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  });
  const length = response.headers.get('content-length');
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (response.status !== 200 || type !== entry.type || Number(length) > max) {
    await response.body?.cancel();
    throw new Error('Unexpected response');
  }
  const parts = [];
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.byteLength;
    if (received > max) throw new Error('File too large');
    parts.push(chunk);
  }
  if (length && !response.headers.has('content-encoding') && received !== Number(length))
    throw new Error('Incorrect length');
  return Buffer.concat(parts, received);
}

async function save(folder, name, data) {
  const temp = join(folder, '.' + randomUUID());
  try {
    await writeFile(temp, data, { flag: 'wx', mode: 0o600, flush: true });
    await rename(temp, join(folder, name));
  } finally {
    await rm(temp, { force: true });
  }
}

export async function collect(backup, folder, attachments, request = fetch) {
  const input = await local(backup, 64 * mb);
  const { tables } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
  if (
    !Array.isArray(tables.analytics_events) ||
    !Array.isArray(tables.team_audit) ||
    !Array.isArray(tables.team_memberships) ||
    !Array.isArray(tables.team_google_logins) ||
    tables.team_memberships.length ||
    tables.team_google_logins.length
  )
    throw new Error('Use the owner export without credentials');
  const entries = requiredMedia(tables);
  if (attachments) attachments = await realpath(attachments);
  const marker = '.collect-' + digest(input);
  try {
    await mkdir(folder, { mode: 0o700 });
    await writeFile(join(folder, marker), '', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const stat = await lstat(folder);
    if (!stat.isDirectory() || stat.mode & 0o077) throw new Error('Not a private collection');
  }
  const names = await readdir(folder);
  if (!names.includes(marker) || names.includes('snapshot.json'))
    throw new Error('Use a new directory');
  const missing = [];
  const media = [];
  for (const entry of entries) {
    const { key, type } = entry;
    const suffix = '-' + encodeURIComponent(key);
    const cached = names.find(
      (name) => name.length === 64 + suffix.length && name.endsWith(suffix),
    );
    let bytes, sha256;
    try {
      if (cached) {
        const saved = await local(join(folder, cached), 50 * mb);
        const hash = digest(saved);
        if (hash + suffix === cached) {
          sha256 = hash;
          bytes = saved;
        }
      }
      bytes ??= await load(entry, attachments, request);
      if (!valid(bytes, type) || (entry.size && bytes.length !== entry.size))
        throw new Error('Invalid media');
    } catch {
      missing.push(key);
      continue;
    }
    if (!sha256) {
      sha256 = digest(bytes);
      await save(folder, sha256 + suffix, bytes);
    }
    media.push({ file: sha256 + suffix, key, type, size: bytes.length, sha256 });
  }
  if (!missing.length) await save(folder, 'snapshot.json', JSON.stringify({ tables, media }));
  return { missing, files: media.length };
}

if (import.meta.main) {
  process.umask(0o077);
  try {
    if (![4, 5].includes(process.argv.length)) throw new Error('Invalid arguments');
    const { missing, files } = await collect(...process.argv.slice(2));
    if (missing.length) {
      console.error(missing.join('\n'));
      process.exitCode = 1;
    } else console.log(JSON.stringify({ files }));
  } catch {
    console.error(
      'Check the backup and paths: node ops/vps/collect.mjs BACKUP.json NEW_DIR [ATTACHMENTS_DIR]',
    );
    process.exitCode = 1;
  }
}
