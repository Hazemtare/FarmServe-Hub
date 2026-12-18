import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initial, reduce, derive, queryString } from '../public/state.js';

const R = (id, priority, status) => ({ id, priority, status, field: 'f' + id });
test('state: event -> state -> derived data (sorted by priority then newest; counts per status)', () => {
  let s = reduce(initial(), { type: 'loaded', requests: [R(1, 'low', 'open'), R(2, 'urgent', 'open'), R(3, 'urgent', 'resolved'), R(4, 'high', 'assigned')] });
  const d = derive(s); assert.deepEqual(d.list.map((r) => r.id), [3, 2, 4, 1]); assert.deepEqual(d.counts, { open: 2, assigned: 1, in_progress: 0, resolved: 1 });
});
test('state: upsert replaces or prepends; removed clears selection; reduce is pure', () => {
  const s0 = reduce(initial(), { type: 'loaded', requests: [R(1, 'low', 'open')] }); Object.freeze(s0.requests);
  const s1 = reduce(s0, { type: 'upsert', request: R(1, 'low', 'assigned') }); assert.equal(s1.requests[0].status, 'assigned'); assert.equal(s0.requests[0].status, 'open');
  const s2 = reduce(reduce(s1, { type: 'upsert', request: R(9, 'high', 'open') }), { type: 'select', id: 9 }); assert.equal(derive(s2).selected.id, 9);
  assert.equal(derive(reduce(s2, { type: 'removed', id: 9 })).selected, null);
});
test('state: logging out clears data; unknown action returns same state', () => {
  const s = reduce(initial(), { type: 'loaded', requests: [R(1, 'low', 'open')] });
  assert.equal(reduce(s, { type: 'session', user: null }).requests.length, 0); assert.equal(reduce(s, { type: 'zzz' }), s);
});
test('queryString omits empty filters', () => assert.equal(queryString({ status: 'open', category: '', q: 'a b' }), 'status=open&q=a+b'));

// ---- static accessibility / safety checks on the shipped HTML & JS ----
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
test('a11y: lang, viewport, single h1, skip link, main landmark, live region', () => {
  assert.match(html, /<html lang="en">/); assert.match(html, /name="viewport"/); assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
  assert.match(html, /class="skip" href="#main"/); assert.match(html, /<main id="main"/); assert.match(html, /role="status" aria-live="polite"/);
});
test('a11y: every input/select/textarea has a matching <label for>', () => {
  const ids = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 10); for (const id of ids) assert.match(html, new RegExp(`<label for="${id}"`), `missing label for #${id}`);
});
test('security: client never uses innerHTML/eval/document.write (comments ignored)', () => {
  const code = js.replace(/\/\/.*$/gm, '');
  assert.ok(!/innerHTML|outerHTML|eval\(|document\.write|insertAdjacentHTML/.test(code));
});
test('a11y: new request form fields declare required constraints', () => {
  assert.match(html, /id="n-field"[^>]*required[^>]*minlength="2"/);
  assert.match(html, /id="n-category"[^>]*required/);
  assert.match(html, /id="n-priority"[^>]*required/);
  assert.match(html, /id="n-description"[^>]*required[^>]*minlength="10"/);
  assert.match(html, /id="n-contact"[^>]*required/);
});

test('a11y: new request form fields retain accessible error descriptions', () => {
  for (const field of ['field', 'category', 'priority', 'description', 'contact']) {
    assert.match(html, new RegExp(`id="n-${field}"[^>]*aria-describedby="e-${field}"`));
    assert.match(html, new RegExp(`id="e-${field}"`));
  }
});