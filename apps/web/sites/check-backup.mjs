import assert from 'node:assert/strict';

const endpoint = '/api/admin/site/backup';
const file = (key) => endpoint + '/media?key=' + encodeURIComponent(key);

export async function checkBackup({ fetchSite, owner, db, images }) {
  // Direct downloads have no Origin header. Authentication must still be required.
  const { origin: _, ...headers } = owner;
  const admin = {
    'oai-authenticated-user-email': 'manager@example.org',
    'oai-authenticated-user-id': 'manager',
  };
  const id = crypto.randomUUID();
  const keys = [
    [id + '.svg', 'image/svg+xml'],
    ['products/' + id + '.webp', 'image/webp'],
    ['gallery/' + id + '.mp4', 'video/mp4'],
    ['gallery/' + id + '-preview.jpg', 'image/jpeg'],
    ['gallery/' + id + '-' + crypto.randomUUID() + '-preview.jpg', 'image/jpeg'],
  ];
  db.exec('SAVEPOINT backup_test');
  try {
    db.exec(`
      INSERT INTO team_memberships
        (id,email,provider,role,hours,invited_at,expires_at,subject,accepted_at,active,event_id)
        VALUES ('one','manager@example.org','sites','admin',24,'now','later','sites:manager','now',1,'accepted');
      INSERT INTO team_google_logins(nonce_hash, expires_at, client_id, session_hash)
        VALUES ('private-challenge',100,'private-client','private-session');
      INSERT INTO content (section,document,revision) VALUES ('blocks','{"title":"Молодость"}',8);
      INSERT INTO gallery (section,document,revision) VALUES ('gallery','{"items":[{"archived":true}]}',3);
      WITH RECURSIVE n(x) AS (VALUES (1) UNION ALL SELECT x+1 FROM n WHERE x<2101)
        INSERT INTO analytics_events
          (id, recorded_at, day, hour, visitor, session, page, action, area, source, device)
          SELECT x, 1, '2026-01-01', 1, 'viewer', 'visit', 'home', 'view', 'content', 'direct', 'desktop' FROM n;
      INSERT INTO team_audit SELECT id,'owner','saved','now' FROM analytics_events;
      DELETE FROM analytics_events WHERE id='151';
    `);
    assert.equal((await fetchSite('/api/admin/site', { headers: admin })).status, 200);
    for (const path of [endpoint, file(keys[0][0])]) {
      assert.equal((await fetchSite(path)).status, 401);
      assert.equal((await fetchSite(path, { headers: admin })).status, 403);
      assert.equal((await fetchSite(path, { method: 'POST', headers: owner })).status, 405);
    }
    const response = await fetchSite(endpoint, { headers });
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get('Content-Disposition'),
      'attachment; filename="molodost-backup.json"',
    );
    assert.match(response.headers.get('Content-Type'), /^application\/json/);
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    const expected = { team_google_logins: [], team_memberships: [] };
    for (const name of [
      'content',
      'gallery',
      'products',
      'promotions',
      'vacancies',
      'analytics_events',
      'team_audit',
    ]) {
      expected[name] = db
        .prepare('SELECT * FROM ' + name + ' ORDER BY rowid')
        .all()
        .map((row) => ({ ...row }));
    }
    // Activity after the export began belongs to the next snapshot.
    db.exec("INSERT INTO team_audit VALUES ('late','owner','updated','later')");
    assert.deepEqual(await response.json(), { tables: expected });
    for (const [key, mime] of keys) {
      images.set(key, new Uint8Array([1, 2, 3]).buffer);
      const download = await fetchSite(file(key), { headers });
      assert.equal(download.status, 200);
      assert.match(download.headers.get('Content-Disposition'), /^attachment;/);
      assert.equal(download.headers.get('Content-Type'), mime);
      assert.match(download.headers.get('Cache-Control'), /no-store/);
      assert.deepEqual([...new Uint8Array(await download.arrayBuffer())], [1, 2, 3]);
    }
    for (const key of [
      '',
      '../' + id + '.jpg',
      'other/' + id + '.jpg',
      'gallery/' + id + '.svg',
      'products/' + id + '.mp4',
    ]) {
      assert.equal((await fetchSite(file(key), { headers })).status, 400);
    }
    assert.equal((await fetchSite(file(id + '.jpg'), { headers })).status, 404);
  } finally {
    for (const [key] of keys) images.delete(key);
    db.exec('ROLLBACK TO backup_test; RELEASE backup_test');
  }
}
