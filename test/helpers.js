import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';

export const tmpDb = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'farmserve-')), 'test.db');
export async function start(opts = {}) {
  const app = createApp({ dbFile: tmpDb(), ...opts });
  const port = await app.listen(0);
  return { app, base: `http://127.0.0.1:${port}` };
}
export async function call(base, method, url, body, cookie = '', headers = {}) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...headers },
    body: method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body ?? {})) });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}
export async function login(base, username, password) {
  const r = await call(base, 'POST', '/api/login', { username, password });
  return (r.headers.get('set-cookie') || '').split(';')[0];
}
export const valid = (over = {}) => ({ field: 'Test Plot', category: 'irrigation', priority: 'normal', description: 'Valve 3 does not close fully.', contact: 'a@b.co', ...over });
