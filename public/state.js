// Pure application state: no DOM, no network. Event -> action -> reduce -> derive -> render.
export const NEXT_STATUS = { open: 'assigned', assigned: 'in_progress', in_progress: 'resolved' };
export const LABELS = { open: 'Open', assigned: 'Assigned', in_progress: 'In progress', resolved: 'Resolved',
  irrigation: 'Irrigation', sensor: 'Sensor', soil_test: 'Soil test', pest_scouting: 'Pest scouting', equipment: 'Equipment',
  low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
const RANK = { urgent: 0, high: 1, normal: 2, low: 3 };

export const initial = () => ({ ready: false, user: null, requests: [], filters: { status: '', category: '', q: '' },
  selectedId: null, notice: null, errors: {}, busy: false });

export function reduce(s, a) {
  switch (a.type) {
    case 'session': return { ...s, ready: true, user: a.user, requests: a.user ? s.requests : [], selectedId: null };
    case 'loaded': return { ...s, requests: a.requests, busy: false, selectedId: a.requests.some((r) => r.id === s.selectedId) ? s.selectedId : null };
    case 'filter': return { ...s, filters: { ...s.filters, [a.key]: a.value } };
    case 'select': return { ...s, selectedId: a.id, errors: {} };
    case 'upsert': { const has = s.requests.some((r) => r.id === a.request.id);
      return { ...s, errors: {}, requests: has ? s.requests.map((r) => (r.id === a.request.id ? a.request : r)) : [a.request, ...s.requests] }; }
    case 'removed': return { ...s, requests: s.requests.filter((r) => r.id !== a.id), selectedId: s.selectedId === a.id ? null : s.selectedId };
    case 'notice': return { ...s, notice: a.notice };
    case 'errors': return { ...s, errors: a.errors || {} };
    case 'busy': return { ...s, busy: a.busy };
    default: return s;
  }
}

// Derived data: never stored, always recomputed from state.
export function derive(s) {
  const list = [...s.requests].sort((x, y) => RANK[x.priority] - RANK[y.priority] || y.id - x.id);
  const counts = { open: 0, assigned: 0, in_progress: 0, resolved: 0 };
  for (const r of list) counts[r.status] += 1;
  return { list, counts, selected: list.find((r) => r.id === s.selectedId) || null };
}

export const queryString = ({ status, category, q }) =>
  new URLSearchParams(Object.entries({ status, category, q }).filter(([, v]) => v)).toString();
