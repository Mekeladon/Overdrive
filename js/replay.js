// ===== Overdrive Football — replay library: keeps clips in the browser's database, saved ones also in the Claude account =====
'use strict';

// A clip is { meta, tape }. The tape holds every man's and the ball's position 30 times a second, so a replay is the
// real play drawn again, not a re-run. Highlights are kept by themselves until newer ones push them out; saved ones
// stay until they are deleted.
const Replays = (() => {
  const RECENT = 120, SAVED = 60, CLOUD_MAX = 200000;
  const metas = new Map(), mem = new Map(); // mem: packed tapes the browser would not store
  const changedFns = [];
  let dbp = null, chain = Promise.resolve(), ready = null, syncing = null;
  const changed = () => changedFns.forEach((f) => f());
  const gone = () => { try { return JSON.parse(Store.get('ofl_rp_gone')) || []; } catch (e) { return []; } };

  function idb() {
    return dbp || (dbp = new Promise((ok) => {
      try {
        const r = indexedDB.open('overdrive-replays', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('tape', { keyPath: 'id' }); };
        r.onsuccess = () => ok(r.result);
        r.onerror = r.onblocked = () => ok(null);
      } catch (e) { ok(null); }
    }));
  }
  async function tx(mode, fn) {
    const d = await idb();
    if (!d) throw new Error('no database');
    return new Promise((ok, no) => {
      const t = d.transaction(['meta', 'tape'], mode), out = fn(t.objectStore('meta'), t.objectStore('tape'));
      t.oncomplete = () => ok(out && out.result);
      t.onerror = t.onabort = () => no(t.error || new Error('not stored'));
    });
  }
  const later = (fn) => (chain = chain.then(fn).catch((e) => console.warn('replay', e)));

  async function write(m, pack) {
    try { await tx('readwrite', (a, b) => { a.put(m); if (pack) b.put({ id: m.id, ...pack }); }); if (pack) mem.delete(m.id); }
    catch (e) { if (pack) mem.set(m.id, pack); }
  }
  async function packed(id) {
    if (mem.has(id)) return mem.get(id);
    let t = null;
    try { t = await tx('readonly', (a, b) => b.get(id)); } catch (e) { /* not stored here */ }
    if (t) return t;
    const c = Cloud.mine('replaytapes');
    if (!c) return null;
    const s = await c.doc(id).get();
    if (!s.exists) return null;
    const p = { enc: s.data().enc, body: s.data().body };
    if (metas.has(id)) later(() => write(metas.get(id), p));
    return p;
  }
  function erase(id) {
    metas.delete(id); mem.delete(id);
    later(() => tx('readwrite', (a, b) => { a.delete(id); b.delete(id); }));
  }
  function prune() {
    const old = [...metas.values()].filter((m) => !m.saved).sort((a, b) => b.at - a.at).slice(RECENT);
    for (const m of old) erase(m.id);
  }

  function init() {
    return ready || (ready = tx('readonly', (a) => a.getAll()).then((l) => { for (const m of l || []) if (!metas.has(m.id)) metas.set(m.id, m); changed(); }, () => {}));
  }
  function add(meta, tape) {
    metas.set(meta.id, meta);
    prune(); changed();
    later(async () => { const p = await Slots.pack(JSON.stringify(tape)); if (metas.has(meta.id)) await write(meta, p); });
  }
  const savedCount = () => [...metas.values()].filter((m) => m.saved).length;
  function save(id) {
    const m = metas.get(id);
    if (!m) return false;
    if (m.saved) return true;
    if (savedCount() >= SAVED) return false;
    m.saved = Date.now(); changed();
    later(() => write(m));
    sync();
    return true;
  }
  function del(id) {
    const m = metas.get(id);
    if (!m) return;
    if (m.cloud) Store.set('ofl_rp_gone', JSON.stringify([...new Set([...gone(), id])]));
    erase(id); changed(); sync();
  }
  async function load(id) {
    await chain;
    const m = metas.get(id), p = m && await packed(id);
    return p ? { meta: m, tape: JSON.parse(await Slots.unpack(p.enc, p.body)) } : null;
  }

  // Saved replays follow you between devices. One that the account had and no longer has was deleted elsewhere.
  function sync() { return (syncing = (syncing || Promise.resolve()).then(syncNow).catch((e) => console.warn('replay sync', e))); }
  async function syncNow() {
    const M = Cloud.mine('replays'), T = Cloud.mine('replaytapes');
    if (!M) return;
    await init(); await chain;
    for (const id of gone()) {
      await M.doc(id).delete(); await T.doc(id).delete();
      Store.set('ofl_rp_gone', JSON.stringify(gone().filter((x) => x !== id)));
    }
    const s = await M.get();
    if (s.metadata && s.metadata.fromCache) return;
    const there = new Map(s.docs.map((d) => [d.id, d.data()]));
    let moved = false;
    for (const [id, m] of there) if (!metas.has(id) && !gone().includes(id)) { const c = { ...m, id, cloud: true }; metas.set(id, c); moved = true; later(() => write(c)); }
    for (const m of [...metas.values()]) {
      if (!m.saved || there.has(m.id)) continue;
      if (m.cloud) { erase(m.id); moved = true; continue; }
      const p = await packed(m.id);
      if (!p || p.body.length > CLOUD_MAX || !metas.has(m.id)) continue;
      await T.doc(m.id).set({ enc: p.enc, body: p.body });
      await M.doc(m.id).set({ ...m, cloud: true });
      m.cloud = true; later(() => write(m));
    }
    if (moved) changed();
  }

  const list = (f) => [...metas.values()].filter(f).sort((a, b) => b.at - a.at);
  return { init, add, save, del, load, sync, list, get: (id) => metas.get(id), savedCount, SAVED, onChange: (f) => changedFns.push(f), idle: () => chain };
})();
