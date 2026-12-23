// ===== Overdrive Football — storage, dialogs, cloud save (works as a claude.ai artifact and as a plain page) =====
'use strict';

// Browser storage that never throws; falls back to memory when the browser refuses it.
const Store = (() => {
  const mem = {};
  return {
    get(k) { if (k in mem) return mem[k]; try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); delete mem[k]; return true; } catch (e) { mem[k] = v; return false; } },
    del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch (e) { /* nothing stored */ } },
  };
})();

// In-page dialogs (the artifact frame blocks alert and confirm)
const Dialog = (() => {
  function show(msg, buttons) {
    const el = document.getElementById('dialog');
    el.innerHTML = '<div class="dlg-box" role="alertdialog" aria-modal="true"><p></p><div class="dlg-btns"></div></div>';
    el.querySelector('p').textContent = msg;
    const row = el.querySelector('.dlg-btns');
    for (const [label, cls, fn] of buttons) {
      const b = document.createElement('button');
      b.className = 'btn ' + cls; b.textContent = label;
      b.onclick = (e) => { e.stopPropagation(); el.classList.add('hidden'); el.innerHTML = ''; if (fn) fn(); };
      row.appendChild(b);
    }
    el.onclick = (e) => e.stopPropagation();
    el.classList.remove('hidden');
  }
  return {
    tell: (msg) => show(msg, [['OK', 'big', null]]),
    ask: (msg, yes, label = 'YES', cls = 'go') => show(msg, [[label, cls, yes], ['CANCEL', 'alt', null]]),
    choose: show,
  };
})();

// Full screen, where the browser allows it (iPhone browsers do not offer it to web pages)
const Full = (() => {
  const d = document, root = d.documentElement;
  const enter = root.requestFullscreen || root.webkitRequestFullscreen, leave = d.exitFullscreen || d.webkitExitFullscreen;
  const can = !!enter && (d.fullscreenEnabled || d.webkitFullscreenEnabled) === true;
  const on = () => !!(d.fullscreenElement || d.webkitFullscreenElement);
  const no = () => Dialog.tell('This browser does not let the game go full screen. Turning your phone sideways gives you the biggest picture.');
  return {
    can, on,
    async toggle() {
      if (!can) return no();
      const want = !on();
      // some app views accept the request and then never answer it
      const slow = setTimeout(() => { if (on() !== want) no(); }, 2500);
      try { await (want ? enter.call(root, { navigationUI: 'hide' }) : leave.call(d)); } catch (e) { no(); }
      clearTimeout(slow);
    },
    onChange(f) { for (const n of ['fullscreenchange', 'webkitfullscreenchange']) d.addEventListener(n, f); },
  };
})();

// Cloud save. The league is gzipped, cut into pieces under the store's 256 KB document limit and kept in the
// player's own private area. Pieces go to one of two slots and the "meta" document is switched last, so an
// interrupted upload never damages the previous save.
const Cloud = (() => {
  const SAVE = 'ofl_save_v1', SYNC = 'ofl_sync_v1', PIECE = 180000;
  let db = null, uid = null, status = 'checking', busy = false, timer = 0, seq = 0, asking = false;
  const listeners = [];
  const local = () => { try { return JSON.parse(Store.get(SYNC)) || { rev: 0, dirty: false }; } catch (e) { return { rev: 0, dirty: false }; } };
  const setLocal = (o) => Store.set(SYNC, JSON.stringify(o));
  const TEXT = {
    checking: 'Checking for your cloud save…',
    none: 'Saved in this browser only. Use Export / Import to move it to another device.',
    ok: 'Saved to your Claude account. Pick up where you left off on any device.',
    saving: 'Saving to your Claude account…',
    offline: "Saved on this device. It will upload when the cloud save can be reached.",
    conflict: 'This device and your cloud save are different. Reopen the title screen to choose one.',
    full: 'Your cloud save is full, so new games are only saved on this device.',
  };
  function setStatus(s) {
    status = s;
    document.querySelectorAll('.sync-note').forEach((n) => { n.textContent = TEXT[s]; });
    listeners.forEach((f) => f(s));
  }
  const doc = (id) => db.doc('data/users/' + uid + '/' + id);
  const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const pipe = async (bytes, t) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer());
  async function pack(raw) {
    const bytes = new TextEncoder().encode(raw);
    return typeof CompressionStream === 'function' ? { enc: 'gz', body: b64(await pipe(bytes, new CompressionStream('gzip'))) } : { enc: 'raw', body: b64(bytes) };
  }
  async function unpack(enc, body) {
    const bytes = unb64(body);
    return new TextDecoder().decode(enc === 'gz' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes);
  }
  async function readMeta() {
    const s = await doc('meta').get();
    if (s.metadata && s.metadata.fromCache) throw { code: 'unavailable' }; // not confirmed by the store
    return s.exists ? s.data() : null;
  }
  async function download(m) {
    const parts = await Promise.all(Array.from({ length: m.n }, (_, i) => doc(`save-${m.slot}-${i}`).get()));
    if (parts.some((p) => !p.exists || p.data().rev !== m.rev)) throw { code: 'unavailable' };
    const raw = await unpack(m.enc, parts.map((p) => p.data().d).join(''));
    const o = JSON.parse(raw);
    if (!o || !o.teams || !o.players) throw { code: 'unavailable' };
    return raw;
  }
  // bring the cloud copy onto this device
  async function take(m) {
    if (m.gone) Store.del(SAVE);
    else Store.set(SAVE, await download(m));
    setLocal({ rev: m.rev, dirty: false });
  }
  async function upload(baseRev) {
    const mark = seq, raw = Store.get(SAVE), rev = baseRev + 1, slot = rev % 2 ? 'a' : 'b';
    let m = { rev, slot, n: 0, at: Date.now(), gone: true };
    if (raw) {
      const { enc, body } = await pack(raw);
      const n = Math.ceil(body.length / PIECE);
      for (let i = 0; i < n; i++) await doc(`save-${slot}-${i}`).set({ rev, d: body.slice(i * PIECE, (i + 1) * PIECE) });
      m = { rev, slot, n, enc, at: Date.now(), label: describe(raw), gone: false };
    }
    await doc('meta').set(m);
    setLocal({ rev, dirty: seq !== mark });
  }
  function describe(raw) {
    try { const o = JSON.parse(raw); return `${o.year} ${o.teams[o.user].name}, ${o.phase === 'regular' ? 'week ' + (o.week + 1) : o.phase}`; } catch (e) { return 'saved league'; }
  }
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  function choose(m) {
    if (asking) return;
    asking = true;
    setStatus('conflict');
    const done = (p) => { busy = true; p.then(() => setStatus('ok'), fail).then(() => { asking = false; busy = false; if (local().dirty) push(); }); };
    Dialog.choose(`Two different saves. This device has: ${Store.get(SAVE) ? describe(Store.get(SAVE)) : 'no league'}. Your cloud save has: ${m.gone ? 'no league (deleted)' : m.label} (${when(m.at)}). Which one do you want to keep? The other is replaced.`, [
      ['KEEP CLOUD SAVE', 'go', () => done(take(m))],
      ['KEEP THIS DEVICE', '', () => done(upload(m.rev))],
    ]);
  }
  function fail(e) {
    const c = e && e.code;
    if (c === 'quota_exceeded') setStatus('full');
    else if (c === 'invalid_argument') { db = null; setStatus('none'); } // this viewer may not write
    else { setStatus('offline'); clearTimeout(timer); timer = setTimeout(sync, 30000); }
  }
  // compare this device with the cloud and move whichever side is newer
  async function sync() {
    if (!db || busy || asking) return;
    if (Game.active) { if (local().dirty) return push(); return; }
    busy = true;
    try {
      const m = await readMeta(), l = local(), have = !!Store.get(SAVE);
      if (m && m.rev !== l.rev) {
        if (have && l.dirty) { busy = false; return choose(m); }
        const mark = seq;
        const before = Store.get(SAVE);
        if (m.gone && have && !l.rev) { busy = false; return choose(m); }
        await take(m);
        if (seq !== mark) { Store.set(SAVE, before); setLocal({ rev: l.rev, dirty: true }); }
      } else if (have && (!m || l.dirty)) { setStatus('saving'); await upload(m ? m.rev : 0); }
      else if (!have && l.dirty && m && !m.gone) await upload(m.rev);
      setStatus('ok');
    } catch (e) { fail(e); }
    busy = false;
    if (local().dirty && status === 'ok') push();
  }
  function push() { clearTimeout(timer); timer = setTimeout(pushNow, 1500); }
  async function pushNow() {
    if (!db || asking) return;
    if (busy) return push();
    if (!local().dirty) return;
    busy = true; setStatus('saving');
    try {
      const m = await readMeta(), l = local();
      if (m && m.rev !== l.rev) { busy = false; if (Game.active) { setStatus('conflict'); return; } return choose(m); }
      await upload(m ? m.rev : 0);
      setStatus('ok');
    } catch (e) { fail(e); }
    busy = false;
    if (local().dirty && status === 'ok') push();
  }
  // called by the league every time it saves or is deleted
  function changed() { seq++; setLocal({ rev: local().rev, dirty: true }); if (db) push(); }

  async function init() {
    if (!window.claude || !window.claude.use) { setStatus('none'); return; }
    const late = setTimeout(() => { if (status === 'checking') setStatus('offline'); }, 10000);
    try {
      const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      const id = u ? await u.id() : null;
      if (!d || !id) { setStatus('none'); return; }
      db = d; uid = id;
      // a save made before cloud saves existed counts as unsaved work
      if (Store.get(SAVE) && !Store.get(SYNC)) setLocal({ rev: 0, dirty: true });
      await sync();
    } catch (e) { fail(e); } finally { clearTimeout(late); }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (local().dirty) { clearTimeout(timer); pushNow(); } } else sync();
    });
  }
  return { init, changed, onStatus: (f) => listeners.push(f), get status() { return status; }, get note() { return TEXT[status]; } };
})();
