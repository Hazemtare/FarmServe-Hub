import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, call, login, valid, tmpDb } from './helpers.js';
import { createApp } from '../server.js';

let app, base, farmer, farmer2, tech;
before(async () => {
  ({ app, base } = await start());
  farmer = await login(base, 'farmer1', 'farmer123'); farmer2 = await login(base, 'farmer2', 'farmer456'); tech = await login(base, 'tech1', 'tech123');
});
after(() => app.close());
const dbRow = (id) => app.db.prepare('SELECT * FROM requests WHERE id = ?').get(id);
const count = () => app.db.prepare('SELECT COUNT(*) AS n FROM requests').get().n;

test('auth: wrong password -> 401 and no cookie; unauthenticated API -> 401', async () => {
  const bad = await call(base, 'POST', '/api/login', { username: 'tech1', password: 'nope' });
  assert.equal(bad.status, 401); assert.equal(bad.headers.get('set-cookie'), null);
  assert.equal((await call(base, 'GET', '/api/requests')).status, 401);
});
test('auth: session cookie is HttpOnly + SameSite=Strict', async () => {
  const r = await call(base, 'POST', '/api/login', { username: 'tech1', password: 'tech123' });
  const c = r.headers.get('set-cookie'); assert.match(c, /HttpOnly/); assert.match(c, /SameSite=Strict/);
});

test('J1 browse/filter/search: technician sees all, farmer sees only own, filters narrow results', async () => {
  const all = await call(base, 'GET', '/api/requests', null, tech); assert.equal(all.status, 200); assert.equal(all.body.requests.length, 8);
  const mine = await call(base, 'GET', '/api/requests', null, farmer2); assert.equal(mine.body.requests.length, 3);
  assert.ok(mine.body.requests.every((r) => r.owner === 'farmer2'));
  const open = await call(base, 'GET', '/api/requests?status=open&category=sensor', null, tech);
  assert.deepEqual(open.body.requests.map((r) => r.id), [7]);
  const q = await call(base, 'GET', '/api/requests?q=whitefly', null, tech); assert.equal(q.body.requests.length, 1);
  assert.equal((await call(base, 'GET', '/api/requests?status=bogus', null, tech)).status, 422);
});

test('J2 create: valid -> 201 + Location + persisted row (not just a 2xx)', async () => {
  const before = count();
  const r = await call(base, 'POST', '/api/requests', valid({ field: 'J2 Plot' }), farmer);
  assert.equal(r.status, 201); assert.match(r.headers.get('location'), /^\/api\/requests\/\d+$/);
  const row = dbRow(r.body.request.id);
  assert.equal(count(), before + 1); assert.equal(row.status, 'open'); assert.equal(row.field, 'J2 Plot'); assert.equal(row.created_by, 1);
});
test('J2 create: invalid input -> 422 with per-field errors and NO row stored', async () => {
  const before = count();
  const r = await call(base, 'POST', '/api/requests', { field: 'x', category: 'magic', priority: '', description: 'short', contact: 'nope' }, farmer);
  assert.equal(r.status, 422); assert.deepEqual(Object.keys(r.body.errors).sort(), ['category', 'contact', 'description', 'field', 'priority']);
  assert.equal(count(), before);
});

test('J3 update: technician progresses open -> assigned -> in_progress -> resolved; stored data verified', async () => {
  const { body } = await call(base, 'POST', '/api/requests', valid({ field: 'J3 Plot' }), farmer); const id = body.request.id;
  let r = await call(base, 'PATCH', `/api/requests/${id}`, { status: 'assigned' }, tech); assert.equal(r.status, 200);
  assert.equal(dbRow(id).status, 'assigned'); assert.equal(dbRow(id).assigned_to, 'tech1');
  await call(base, 'PATCH', `/api/requests/${id}`, { status: 'in_progress' }, tech);
  r = await call(base, 'PATCH', `/api/requests/${id}`, { status: 'resolved', resolution: 'Replaced the worn valve seal.' }, tech);
  assert.equal(r.status, 200); assert.equal(dbRow(id).status, 'resolved'); assert.equal(dbRow(id).resolution, 'Replaced the worn valve seal.');
  assert.ok(dbRow(id).updated_at > dbRow(id).created_at || dbRow(id).updated_at >= dbRow(id).created_at);
});

test('BR-1: skipping a workflow step -> 409 and stored row unchanged', async () => {
  const { body } = await call(base, 'POST', '/api/requests', valid({ field: 'BR1 Plot' }), farmer); const id = body.request.id;
  const r = await call(base, 'PATCH', `/api/requests/${id}`, { status: 'resolved', resolution: 'Trying to skip the workflow.' }, tech);
  assert.equal(r.status, 409); const row = dbRow(id); assert.equal(row.status, 'open'); assert.equal(row.resolution, null);
});
test('BR-2: resolving without a resolution note -> 422 and status not changed', async () => {
  const { body } = await call(base, 'POST', '/api/requests', valid({ field: 'BR2 Plot' }), farmer); const id = body.request.id;
  await call(base, 'PATCH', `/api/requests/${id}`, { status: 'assigned' }, tech); await call(base, 'PATCH', `/api/requests/${id}`, { status: 'in_progress' }, tech);
  const r = await call(base, 'PATCH', `/api/requests/${id}`, { status: 'resolved', resolution: ' ' }, tech);
  assert.equal(r.status, 422); assert.ok(r.body.errors.resolution); assert.equal(dbRow(id).status, 'in_progress');
});
test('BR-3: a field may have at most 3 active requests (4th -> 409, count stays 3)', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await call(base, 'POST', '/api/requests', valid({ field: 'BR3 Plot' }), farmer)).status, 201);
  const r = await call(base, 'POST', '/api/requests', valid({ field: 'BR3 Plot' }), farmer);
  assert.equal(r.status, 409); assert.equal(app.db.prepare("SELECT COUNT(*) AS n FROM requests WHERE field='BR3 Plot'").get().n, 3);
});

test('DELETE: owner may delete an open request; non-open -> 409; other farmer -> 404', async () => {
  const { body } = await call(base, 'POST', '/api/requests', valid({ field: 'Del Plot' }), farmer); const id = body.request.id;
  assert.equal((await call(base, 'DELETE', `/api/requests/${id}`, null, farmer2)).status, 404);
  assert.equal((await call(base, 'DELETE', `/api/requests/2`, null, farmer)).status, 409);
  assert.equal((await call(base, 'DELETE', `/api/requests/${id}`, null, farmer)).status, 204); assert.equal(dbRow(id), undefined);
});

test('persistence: data survives a server restart (same DB file)', async () => {
  const file = tmpDb(); const a = createApp({ dbFile: file }); const pa = await a.listen(0); const ba = `http://127.0.0.1:${pa}`;
  const c = await login(ba, 'farmer1', 'farmer123'); const made = await call(ba, 'POST', '/api/requests', valid({ field: 'Persist Plot' }), c);
  await a.close();
  const b = createApp({ dbFile: file }); const pb = await b.listen(0); const bb = `http://127.0.0.1:${pb}`;
  const t = await login(bb, 'tech1', 'tech123'); const got = await call(bb, 'GET', `/api/requests/${made.body.request.id}`, null, t);
  assert.equal(got.status, 200); assert.equal(got.body.request.field, 'Persist Plot'); await b.close();
});

// ---- HTTP contract & controlled errors ----
test('HTTP: 404 unknown route, 405 bad method, 400 malformed JSON, 415 wrong content type, 413 oversized body', async () => {
  assert.equal((await call(base, 'GET', '/api/nope', null, tech)).status, 404);
  assert.equal((await call(base, 'PUT', '/', {})).status, 405);
  assert.equal((await call(base, 'POST', '/api/requests', '{bad json', farmer)).status, 400);
  assert.equal((await call(base, 'POST', '/api/requests', 'x=1', farmer, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await call(base, 'POST', '/api/requests', valid({ description: 'x'.repeat(20_000) }), farmer)).status, 413);
});

// ---- Security controls ----
test('SEC authz: farmer cannot PATCH (403); farmer cannot read another farmer’s request (404)', async () => {
  assert.equal((await call(base, 'PATCH', '/api/requests/1', { status: 'assigned' }, farmer)).status, 403);
  assert.equal((await call(base, 'GET', '/api/requests/6', null, farmer)).status, 404);
  assert.equal(dbRow(1).status, 'open');
});
test('SEC injection: SQL metacharacters are data, never code', async () => {
  const n = count();
  const q = await call(base, 'GET', `/api/requests?q=${encodeURIComponent("' OR '1'='1")}`, null, tech); assert.equal(q.body.requests.length, 0);
  const r = await call(base, 'POST', '/api/requests', valid({ field: "x'); DROP TABLE requests;--" }), farmer); assert.equal(r.status, 201);
  assert.equal(count(), n + 1); assert.equal(r.body.request.field, "x'); DROP TABLE requests;--");
});
test('SEC XSS: script payload is stored/returned as inert text (UI renders via textContent)', async () => {
  const payload = '<script>alert(1)</script> padding';
  const r = await call(base, 'POST', '/api/requests', valid({ field: 'XSS Plot', description: payload }), farmer);
  assert.equal(r.status, 201); assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8'); assert.equal(r.body.request.description, payload);
});
test('SEC headers: CSP, nosniff, frame deny, no-store on API and static responses', async () => {
  for (const u of ['/', '/api/me']) {
    const r = await fetch(base + u, { headers: { Cookie: tech } });
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY'); assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});
test('SEC static: path traversal cannot read server source', async () => {
  for (const u of ['/..%2Fserver.js', '/%2e%2e/server.js', '/../package.json']) {
    const r = await fetch(base + u); const t = await r.text(); assert.notEqual(r.status, 200); assert.ok(!t.includes('createApp'));
  }
});
test('SEC login throttle: 6th failed attempt -> 429', async () => {
  const { app: a, base: b } = await start(); let last;
  for (let i = 0; i < 6; i++) last = await call(b, 'POST', '/api/login', { username: 'tech1', password: 'bad' + i });
  assert.equal(last.status, 429); await a.close();
});
test('SEC passwords are stored as salted hashes, not plaintext', () => {
  const rows = app.db.prepare('SELECT hash, salt FROM users').all();
  assert.ok(rows.every((r) => r.hash.length === 64 && r.salt.length === 32 && !['farmer123', 'farmer456', 'tech123'].includes(r.hash)));
});
test('SEC logout invalidates the session server-side', async () => {
  const c = await login(base, 'farmer1', 'farmer123'); await call(base, 'POST', '/api/logout', {}, c);
  assert.equal((await call(base, 'GET', '/api/me', null, c)).status, 401);
});

test('Validation boundaries: field name accepts 2 and 40 characters', async () => {
  const { app, base } = await start();
  try {
    const farmer = await login(base, 'farmer1', 'farmer123');

    const min = await call(base, 'POST', '/api/requests', valid({ field: 'AB' }), farmer);
    assert.equal(min.status, 201);

    const max = await call(base, 'POST', '/api/requests', valid({ field: 'F'.repeat(40) }), farmer);
    assert.equal(max.status, 201);
  } finally {
    await app.close();
  }
});

test('Validation boundaries: description accepts 10 and 500 characters', async () => {
  const { app, base } = await start();
  try {
    const farmer = await login(base, 'farmer1', 'farmer123');

    const min = await call(base, 'POST', '/api/requests', valid({ description: 'D'.repeat(10) }), farmer);
    assert.equal(min.status, 201);

    const max = await call(base, 'POST', '/api/requests', valid({ description: 'D'.repeat(500) }), farmer);
    assert.equal(max.status, 201);
  } finally {
    await app.close();
  }
});

test('Validation rejects values outside field and description boundaries', async () => {
  const { app, base } = await start();
  try {
    const farmer = await login(base, 'farmer1', 'farmer123');

    const shortField = await call(base, 'POST', '/api/requests', valid({ field: 'A' }), farmer);
    assert.equal(shortField.status, 422);
    assert.ok(shortField.body.errors.field);

    const longField = await call(base, 'POST', '/api/requests', valid({ field: 'F'.repeat(41) }), farmer);
    assert.equal(longField.status, 422);
    assert.ok(longField.body.errors.field);

    const shortDescription = await call(base, 'POST', '/api/requests', valid({ description: 'D'.repeat(9) }), farmer);
    assert.equal(shortDescription.status, 422);
    assert.ok(shortDescription.body.errors.description);

    const longDescription = await call(base, 'POST', '/api/requests', valid({ description: 'D'.repeat(501) }), farmer);
    assert.equal(longDescription.status, 422);
    assert.ok(longDescription.body.errors.description);
  } finally {
    await app.close();
  }
});

test('SEC session: malformed and unknown session tokens are rejected', async () => {
  const malformed = await call(base, 'GET', '/api/me', null, 'sid=invalid-token');
  assert.equal(malformed.status, 401);

  const unknown = await call(base, 'GET', '/api/me', null, `sid=${'a'.repeat(64)}`);
  assert.equal(unknown.status, 401);
});

test('SEC session: expired session is rejected after 8 hours', async () => {
  const cookie = await login(base, 'farmer1', 'farmer123');
  const token = cookie.split('=')[1];

  app.db.prepare('UPDATE sessions SET created_at = ? WHERE token = ?')
    .run(Date.now() - (8 * 3600_000) - 1000, token);

  const response = await call(base, 'GET', '/api/me', null, cookie);
  assert.equal(response.status, 401);
});

