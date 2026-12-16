// A small stand-in for the parts of Firestore this app uses, for tests only.
// Data lives in localStorage so several tabs can act as several people.
// It does not enforce firestore.rules.
const KEY = 'fake-firestore';
const listeners = new Set();
const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
const notify = () => setTimeout(() => listeners.forEach((run) => run()), 0);
const save = (db) => { localStorage.setItem(KEY, JSON.stringify(db)); notify(); };
window.addEventListener('storage', notify);

let tick = 0;
const stamp = (ms) => ({ __ms: ms });
const revive = (value) => {
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') {
    if ('__ms' in value) return { toMillis: () => value.__ms, toDate: () => new Date(value.__ms), __ms: value.__ms };
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, revive(v)]));
  }
  return value;
};

const FieldValue = {
  serverTimestamp: () => ({ op: 'now' }),
  delete: () => ({ op: 'delete' }),
  increment: (n) => ({ op: 'add', n }),
  arrayUnion: (...items) => ({ op: 'union', items }),
  arrayRemove: (...items) => ({ op: 'remove', items }),
};
const REMOVE = {};
const resolve = (value, old) => {
  if (value === undefined) throw new Error('Firestore rejects undefined values');
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => resolve(v));
  if ('__ms' in value) return stamp(value.__ms);
  if (value.op === 'now') { tick += 0.001; return stamp(Date.now() + tick); }
  if (value.op === 'delete') return REMOVE;
  if (value.op === 'add') return (old || 0) + value.n;
  if (value.op === 'union') return [...(old || []), ...value.items.filter((x) => !(old || []).includes(x))];
  if (value.op === 'remove') return (old || []).filter((x) => !value.items.includes(x));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, (old || {})[k])]).filter(([, v]) => v !== REMOVE));
};
const merge = (old, change) => {
  const out = { ...old };
  Object.entries(change).forEach(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v) && !v.op && !('__ms' in v)) out[k] = merge(out[k] || {}, v);
    else {
      const next = resolve(v, out[k]);
      if (next === REMOVE) delete out[k]; else out[k] = next;
    }
  });
  return out;
};
const setPath = (data, path, value) => {
  const [head, ...rest] = path;
  const out = { ...data };
  if (rest.length) { out[head] = setPath(out[head] || {}, rest, value); return out; }
  const next = resolve(value, out[head]);
  if (next === REMOVE) delete out[head]; else out[head] = next;
  return out;
};

const snapshot = (ref, raw) => ({
  id: ref.id, ref, exists: raw !== undefined, metadata: { hasPendingWrites: false }, data: () => (raw === undefined ? undefined : revive(raw)),
});
const watch = (compute, next) => {
  let before;
  const run = () => {
    const { key, value } = compute();
    if (key !== before) { before = key; next(value); }
  };
  listeners.add(run);
  setTimeout(() => listeners.has(run) && run(), 0);
  return () => listeners.delete(run);
};

const writes = {
  set: (db, ref, data, options) => { db[ref.path] = options && options.merge ? merge(db[ref.path] || {}, data) : resolve(data); },
  update: (db, ref, data) => {
    if (!db[ref.path]) throw Object.assign(new Error('not found'), { code: 'not-found' });
    Object.entries(data).forEach(([k, v]) => { db[ref.path] = setPath(db[ref.path], k.split('.'), v); });
  },
  delete: (db, ref) => { delete db[ref.path]; },
};
const write = async (kind, ...args) => { const db = load(); writes[kind](db, ...args); save(db); };

const makeDoc = (path) => {
  const ref = {
    path,
    id: path.split('/').pop(),
    collection: (name) => makeQuery(`${path}/${name}`),
    set: (data, options) => write('set', ref, data, options),
    update: (data) => write('update', ref, data),
    delete: () => write('delete', ref),
    get: async () => snapshot(ref, load()[path]),
    onSnapshot: (next) => watch(() => { const raw = load()[path]; return { key: JSON.stringify(raw) || 'none', value: snapshot(ref, raw) }; }, next),
  };
  return ref;
};

const rank = (v) => (v && v.__ms !== undefined ? v.__ms : v);
function makeQuery(path, steps = []) {
  const add = (step) => makeQuery(path, [...steps, step]);
  const result = () => {
    const db = load();
    let docs = Object.keys(db).filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/'))
      .map((k) => snapshot(makeDoc(k), db[k]));
    steps.forEach((step) => { docs = step(docs); });
    return { key: JSON.stringify(docs.map((d) => [d.id, db[d.ref.path]])), value: { docs } };
  };
  return {
    doc: (id) => makeDoc(`${path}/${id || Math.random().toString(36).slice(2, 12) + Date.now().toString(36)}`),
    where: (field, op, value) => add((docs) => docs.filter((d) => (op === '==' ? d.data()[field] === value : (d.data()[field] || []).includes(value)))),
    orderBy: (field, direction) => add((docs) => docs.slice().sort((a, b) => {
      const [x, y] = [rank(a.data()[field]), rank(b.data()[field])];
      return (x < y ? -1 : x > y ? 1 : 0) * (direction === 'desc' ? -1 : 1);
    })),
    limit: (n) => add((docs) => docs.slice(0, n)),
    get: async () => result().value,
    onSnapshot: (next) => watch(result, next),
  };
}

export const firestore = {
  collection: (name) => makeQuery(name),
  batch: () => {
    const queue = [];
    const add = (kind) => (...args) => { queue.push([kind, args]); };
    return {
      set: add('set'),
      update: add('update'),
      delete: add('delete'),
      commit: async () => { const db = load(); queue.forEach(([kind, args]) => writes[kind](db, ...args)); save(db); },
    };
  },
};
export const auth = { signOut: async () => {} };
const firebase = { firestore: { FieldValue }, auth: { GoogleAuthProvider: function GoogleAuthProvider() {} } };
export default firebase;
