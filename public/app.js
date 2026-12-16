// Browser controller: events -> HTTP -> actions -> state -> render. All data is written with textContent (no innerHTML).
import { initial, reduce, derive, queryString, NEXT_STATUS, LABELS } from './state.js';

let state = initial();
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed.'), { status: res.status, errors: data.errors || {} });
  return data;
}
const dispatch = (a) => { state = reduce(state, a); render(); };
const say = (notice) => dispatch({ type: 'notice', notice });

async function load() {
  try { dispatch({ type: 'loaded', requests: (await api('GET', `/api/requests?${queryString(state.filters)}`)).requests }); }
  catch (e) { if (e.status === 401) dispatch({ type: 'session', user: null }); else say(e.message); }
}

function render() {
  const { user, errors } = state, d = derive(state);
  $('login-view').hidden = !(state.ready && !user);
  $('app-view').hidden = !user;
  $('logout').hidden = !user;
  $('whoami').textContent = user ? `${user.username} (${user.role})` : '';
  $('notice').textContent = state.notice || '';
  $('result-count').textContent = user ? `(${d.list.length})` : '';
  $('counts').replaceChildren(...['open', 'assigned', 'in_progress', 'resolved'].map((k) =>
    el('li', {}, el('strong', { textContent: String(d.counts[k]) }), ` ${LABELS[k]}`)));
  $('list').replaceChildren(...(d.list.length ? d.list.map((r) => {
    const btn = el('button', { type: 'button', className: 'item' + (r.id === state.selectedId ? ' sel' : '') });
    btn.dataset.id = r.id; btn.setAttribute('aria-pressed', String(r.id === state.selectedId));
    btn.append(el('span', { className: 'badge p-' + r.priority, textContent: LABELS[r.priority] }), el('strong', { textContent: ` ${r.field} · ${LABELS[r.category]}` }),
      el('span', { className: 'desc', textContent: r.description }), el('span', { className: 'st st-' + r.status, textContent: `Status: ${LABELS[r.status]}` }));
    return el('li', {}, btn);
  }) : [el('li', { className: 'muted', textContent: 'No requests match these filters.' })]));
  for (const k of ['field', 'category', 'priority', 'description', 'contact']) {
    $('e-' + k).textContent = errors[k] || '';
    $('n-' + k).toggleAttribute('aria-invalid', Boolean(errors[k]));
  }
  renderDetail(d.selected);
}

function renderDetail(r) {
  const box = $('detail-body');
  if (!r) return box.replaceChildren(el('p', { className: 'muted', textContent: 'Select a request to see its details.' }));
  const rows = [['Field', r.field], ['Category', LABELS[r.category]], ['Priority', LABELS[r.priority]], ['Status', LABELS[r.status]], ['Owner', r.owner],
    ['Assigned to', r.assigned_to || '—'], ['Contact', r.contact], ['Description', r.description], ['Resolution', r.resolution || '—'], ['Last updated', r.updated_at.slice(0, 16).replace('T', ' ')]];
  const dl = el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  const kids = [dl];
  const next = NEXT_STATUS[r.status];
  if (state.user.role === 'technician' && next) {
    const form = el('form', { id: 'update-form', noValidate: true });
    if (next === 'resolved') form.append(el('label', { htmlFor: 'u-res', textContent: 'Resolution note' }), el('textarea', { id: 'u-res', rows: 3, maxLength: 500 }), el('p', { className: 'err', id: 'e-resolution', textContent: state.errors.resolution || '' }));
    form.append(el('button', { type: 'submit', textContent: `Mark as ${LABELS[next]}` }));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      try { const { request } = await api('PATCH', `/api/requests/${r.id}`, { status: next, resolution: $('u-res')?.value }); dispatch({ type: 'upsert', request }); say(`Request #${r.id} is now ${LABELS[request.status]}.`); }
      catch (e) { dispatch({ type: 'errors', errors: e.errors }); say(e.message); }
    });
    kids.push(form);
  }
  if (state.user.role === 'farmer' && r.status === 'open' && r.owner === state.user.username) {
    kids.push(el('button', { type: 'button', className: 'danger', textContent: 'Delete this request', onclick: async () => {
      try { await api('DELETE', `/api/requests/${r.id}`); dispatch({ type: 'removed', id: r.id }); say(`Request #${r.id} deleted.`); } catch (e) { say(e.message); } } }));
  }
  box.replaceChildren(...kids);
}

$('list').addEventListener('click', (ev) => {
  const b = ev.target.closest('button.item'); if (!b) return;
  dispatch({ type: 'select', id: Number(b.dataset.id) }); $('detail').focus();
});
$('filter-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  dispatch({ type: 'filter', key: 'q', value: $('f-q').value }); dispatch({ type: 'filter', key: 'status', value: $('f-status').value }); dispatch({ type: 'filter', key: 'category', value: $('f-category').value });
  load();
});
$('new-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const body = Object.fromEntries(new FormData(ev.target));
  try {
    const { request } = await api('POST', '/api/requests', body);
    dispatch({ type: 'upsert', request }); ev.target.reset(); say(`Request #${request.id} submitted.`);
  } catch (e) {
    dispatch({ type: 'errors', errors: e.errors }); say(e.message);
    const first = ['field', 'category', 'priority', 'description', 'contact'].find((k) => e.errors[k]); if (first) $('n-' + first).focus();
  }
});
$('login-form').addEventListener('submit', async (ev) => {
  ev.preventDefault(); $('login-error').textContent = '';
  try { const { user } = await api('POST', '/api/login', { username: $('username').value, password: $('password').value }); $('password').value = ''; say(''); dispatch({ type: 'session', user }); load(); }
  catch (e) { $('login-error').textContent = e.message; }
});
$('logout').addEventListener('click', async () => { await api('POST', '/api/logout'); say('Signed out.'); dispatch({ type: 'session', user: null }); });

(async () => {
  try { const { user } = await api('GET', '/api/me'); dispatch({ type: 'session', user }); load(); } catch { dispatch({ type: 'session', user: null }); }
})();
