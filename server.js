// FarmServe Hub server: HTTP routing, validation, business rules, SQLite persistence. Zero dependencies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
export const CATEGORIES = ['irrigation', 'sensor', 'soil_test', 'pest_scouting', 'equipment'];
export const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
export const STATUSES = ['open', 'assigned', 'in_progress', 'resolved'];
const NEXT = { open: 'assigned', assigned: 'in_progress', in_progress: 'resolved' };
const MAX_ACTIVE_PER_FIELD = 3; // business rule BR-3
const MAX_BODY = 10_000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

class HttpError extends Error {
  constructor(status, message, errors) { super(message); this.status = status; this.errors = errors; }
}
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');

function openDb(file, seed) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('farmer','technician')), salt TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY AUTOINCREMENT, field TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('irrigation','sensor','soil_test','pest_scouting','equipment')),
      priority TEXT NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
      description TEXT NOT NULL, contact TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','in_progress','resolved')),
      assigned_to TEXT, resolution TEXT, created_by INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL);`);
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
    const ins = db.prepare('INSERT INTO users (username, role, salt, hash) VALUES (?,?,?,?)');
    // Demo-only accounts (see README). Passwords are stored as salted scrypt hashes.
    for (const [u, r, pw] of [['farmer1', 'farmer', 'farmer123'], ['farmer2', 'farmer', 'farmer456'], ['tech1', 'technician', 'tech123']]) {
      const salt = crypto.randomBytes(16).toString('hex');
      ins.run(u, r, salt, hashPw(pw, salt));
    }
  }
  if (seed && db.prepare('SELECT COUNT(*) AS n FROM requests').get().n === 0) {
    const ins = db.prepare(`INSERT INTO requests (field, category, priority, description, contact, status, assigned_to, resolution, created_by, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
    const rows = [
      [1, 'North Field', 'irrigation', 'high', 'Drip line pressure drops near row 14; suspect a blocked emitter.', 'open'],
      [1, 'North Field', 'sensor', 'normal', 'Soil moisture probe B3 reports flat readings since Monday.', 'assigned', 'tech1'],
      [1, 'Greenhouse 2', 'pest_scouting', 'urgent', 'Whitefly colonies spotted on tomato leaves along the east wall.', 'in_progress', 'tech1'],
      [1, 'Orchard West', 'soil_test', 'low', 'Request pH and nitrogen test before the spring fertilizer plan.', 'resolved', 'tech1', 'Soil pH 6.4, nitrogen adequate; report emailed.'],
      [1, 'Orchard West', 'equipment', 'normal', 'Sprayer pump leaks at the main coupling after cold start.', 'open'],
      [2, 'South Paddock', 'irrigation', 'urgent', 'Pivot irrigation stopped at 40% of its circle; alarm light is on.', 'assigned', 'tech1'],
      [2, 'South Paddock', 'sensor', 'low', 'Weather station battery warning appears twice per day.', 'open'],
      [2, 'Wheat Block 4', 'pest_scouting', 'high', 'Yellow rust symptoms on flag leaves in the north corner.', 'open'],
    ];
    rows.forEach(([uid, f, c, p, d, s, a = null, res = null], i) => {
      const t = new Date(Date.UTC(2026, 10, 20 + i, 8)).toISOString();
      ins.run(f, c, p, d, uid === 1 ? 'farmer1@example.com' : '+20 100 555 0102', s, a, res, uid, t, t);
    });
  }
  return db;
}

function validateNew(b) {
  const s = (v) => (typeof v === 'string' ? v.trim() : '');
  const v = { field: s(b.field), category: b.category, priority: b.priority, description: s(b.description), contact: s(b.contact) };
  const errors = {};
  if (v.field.length < 2 || v.field.length > 40) errors.field = 'Field name must be 2–40 characters.';
  if (!CATEGORIES.includes(v.category)) errors.category = 'Choose a valid category.';
  if (!PRIORITIES.includes(v.priority)) errors.priority = 'Choose a valid priority.';
  if (v.description.length < 10 || v.description.length > 500) errors.description = 'Description must be 10–500 characters.';
  if (!/^([^@\s]+@[^@\s]+\.[^@\s]+|\+?[0-9][0-9 \-]{6,14})$/.test(v.contact)) errors.contact = 'Enter a valid email address or phone number.';
  return { v, errors };
}

export function createApp({ dbFile = path.join(ROOT, 'data', 'servicehub.db'), seed = true, log = false } = {}) {
  const db = openDb(dbFile, seed);
  const failures = new Map(); // ip -> { count, resetAt } for login throttling
  const all = (sql, ...p) => db.prepare(sql).all(...p);
  const get = (sql, ...p) => db.prepare(sql).get(...p);
  const BASE = 'SELECT r.id, r.field, r.category, r.priority, r.description, r.contact, r.status, r.assigned_to, r.resolution, u.username AS owner, r.created_at, r.updated_at FROM requests r JOIN users u ON u.id = r.created_by';
  const json = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
    res.end(status === 204 ? undefined : JSON.stringify(body));
  };

  function readJson(req) {
    if (!(req.headers['content-type'] || '').includes('application/json')) throw new HttpError(415, 'Content-Type must be application/json.');
    return new Promise((resolve, reject) => {
      let size = 0, tooBig = false; const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > MAX_BODY) tooBig = true; else chunks.push(c); });
      req.on('end', () => {
        if (tooBig) return reject(new HttpError(413, 'Request body too large.'));
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text) return resolve({});
        try { const b = JSON.parse(text); resolve(b && typeof b === 'object' && !Array.isArray(b) ? b : {}); } catch { reject(new HttpError(400, 'Malformed JSON.')); }
      });
      req.on('error', reject);
    });
  }

  function currentUser(req) {
    const m = /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
    if (!m) return null;
    const row = get('SELECT u.id, u.username, u.role, s.created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?', m[1]);
    if (!row || Date.now() - row.created_at > 8 * 3600_000) return null;
    return { id: row.id, username: row.username, role: row.role, token: m[1] };
  }
  const need = (user) => { if (!user) throw new HttpError(401, 'Please sign in.'); return user; };

  async function api(req, res, url) {
    const { pathname: p } = url; const method = req.method; let m;
    const body = method === 'GET' ? {} : await readJson(req);
    if (method === 'POST' && p === '/api/login') {
      const ip = req.socket.remoteAddress; const f = failures.get(ip);
      if (f && f.count >= 5 && Date.now() < f.resetAt) throw new HttpError(429, 'Too many failed sign-in attempts. Try again in a minute.');
      const row = typeof body.username === 'string' && typeof body.password === 'string' ? get('SELECT * FROM users WHERE username = ?', body.username) : null;
      const ok = row && crypto.timingSafeEqual(Buffer.from(hashPw(body.password, row.salt), 'hex'), Buffer.from(row.hash, 'hex'));
      if (!ok) {
        const cur = f && Date.now() < f.resetAt ? f : { count: 0, resetAt: Date.now() + 60_000 };
        cur.count++; failures.set(ip, cur);
        throw new HttpError(401, 'Invalid username or password.');
      }
      failures.delete(ip);
      const token = crypto.randomBytes(32).toString('hex');
      db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, row.id, Date.now());
      return json(res, 200, { user: { username: row.username, role: row.role } }, { 'Set-Cookie': `sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800` });
    }
    const user = currentUser(req);
    if (method === 'POST' && p === '/api/logout') {
      if (user) db.prepare('DELETE FROM sessions WHERE token = ?').run(user.token);
      return json(res, 200, { ok: true }, { 'Set-Cookie': 'sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
    need(user);
    if (method === 'GET' && p === '/api/me') return json(res, 200, { user: { username: user.username, role: user.role } });

    if (method === 'GET' && p === '/api/requests') {
      const q = url.searchParams, where = [], args = [];
      if (user.role === 'farmer') { where.push('r.created_by = ?'); args.push(user.id); }
      const status = q.get('status'), category = q.get('category'), text = (q.get('q') || '').trim();
      if (status) { if (!STATUSES.includes(status)) throw new HttpError(422, 'Unknown status filter.'); where.push('r.status = ?'); args.push(status); }
      if (category) { if (!CATEGORIES.includes(category)) throw new HttpError(422, 'Unknown category filter.'); where.push('r.category = ?'); args.push(category); }
      if (text) { where.push('(r.field LIKE ? OR r.description LIKE ?)'); args.push(`%${text.slice(0, 60)}%`, `%${text.slice(0, 60)}%`); }
      const rows = all(`${BASE}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY r.id DESC`, ...args);
      return json(res, 200, { requests: rows });
    }
    if (method === 'POST' && p === '/api/requests') {
      const { v, errors } = validateNew(body);
      if (Object.keys(errors).length) throw new HttpError(422, 'Validation failed.', errors);
      const active = get("SELECT COUNT(*) AS n FROM requests WHERE field = ? AND status <> 'resolved'", v.field).n;
      if (active >= MAX_ACTIVE_PER_FIELD) throw new HttpError(409, `Field "${v.field}" already has ${MAX_ACTIVE_PER_FIELD} active requests. Wait for one to be resolved.`);
      const now = new Date().toISOString();
      const r = db.prepare('INSERT INTO requests (field, category, priority, description, contact, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .run(v.field, v.category, v.priority, v.description, v.contact, user.id, now, now);
      const id = Number(r.lastInsertRowid);
      return json(res, 201, { request: get(`${BASE} WHERE r.id = ?`, id) }, { Location: `/api/requests/${id}` });
    }
    if ((m = /^\/api\/requests\/(\d+)$/.exec(p))) {
      const id = Number(m[1]); const row = get(`${BASE} WHERE r.id = ?`, id);
      if (!row || (user.role === 'farmer' && row.owner !== user.username)) throw new HttpError(404, 'Request not found.');
      if (method === 'GET') return json(res, 200, { request: row });
      if (method === 'PATCH') {
        if (user.role !== 'technician') throw new HttpError(403, 'Only technicians can update requests.');
        const target = body.status, resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';
        if (!STATUSES.includes(target)) throw new HttpError(422, 'Validation failed.', { status: 'Choose a valid status.' });
        if (NEXT[row.status] !== target) throw new HttpError(409, `Cannot move a request from "${row.status}" to "${target}".`); // BR-1
        if (target === 'resolved' && (resolution.length < 10 || resolution.length > 500)) throw new HttpError(422, 'Validation failed.', { resolution: 'A resolution note of 10–500 characters is required.' }); // BR-2
        db.prepare('UPDATE requests SET status = ?, assigned_to = COALESCE(?, assigned_to), resolution = COALESCE(?, resolution), updated_at = ? WHERE id = ?')
          .run(target, target === 'assigned' ? user.username : null, target === 'resolved' ? resolution : null, new Date().toISOString(), id);
        return json(res, 200, { request: get(`${BASE} WHERE r.id = ?`, id) });
      }
      if (method === 'DELETE') {
        if (row.owner !== user.username) throw new HttpError(403, 'Only the owner can delete a request.');
        if (row.status !== 'open') throw new HttpError(409, 'Only open requests can be deleted.');
        db.prepare('DELETE FROM requests WHERE id = ?').run(id);
        return json(res, 204);
      }
    }
    throw new HttpError(404, 'Unknown API route.');
  }

  function serveStatic(res, pathname) {
    let rel; try { rel = decodeURIComponent(pathname); } catch { return json(res, 400, { error: 'Bad path.' }); }
    const file = path.normalize(path.join(PUBLIC, rel === '/' ? 'index.html' : rel));
    if (!file.startsWith(PUBLIC + path.sep)) return json(res, 403, { error: 'Forbidden.' });
    fs.readFile(file, (err, data) => {
      if (err) return json(res, 404, { error: 'Not found.' });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    if (log) res.on('finish', () => console.log(`${req.method} ${req.url} -> ${res.statusCode}`));
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (req.method === 'GET') serveStatic(res, url.pathname);
      else throw new HttpError(405, 'Method not allowed.');
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message, ...(e.errors && { errors: e.errors }) });
      console.error('Unexpected error:', e);
      json(res, 500, { error: 'Internal server error.' });
    }
  });

  return {
    server, db,
    listen: (port = 3000) => new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server.address().port))),
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(() => { db.close(); resolve(); }); }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = await createApp({ log: true }).listen(Number(process.env.PORT) || 3000);
  console.log(`FarmServe Hub running at http://127.0.0.1:${port}`);
}
