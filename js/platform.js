// ===== Overdrive Football — storage, dialogs, cloud save (works as a claude.ai artifact and as a plain page) =====
'use strict';

// Browser storage that never throws; falls back to memory when the browser refuses it.
const Store = (() => {
  const mem = {};
  return {
    get(k) { if (k in mem) return mem[k]; try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); delete mem[k]; return true; } catch (e) { mem[k] = v; return false; } },
    // write to the browser's storage while the page keeps working with the copy in memory
    keep(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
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

// Save slots. Every league has its own slot, so nothing is ever written over another league. The league being played
// is kept as plain text; the others are gzipped, because browsers only give a page about 5 MB.
const Slots = (() => {
  const N = 5, ids = Array.from({ length: N }, (_, i) => i + 1);
  const key = (kind, n) => `ofl_${kind}_v1${n === 1 ? '' : '_' + n}`; // slot 1 is where older versions kept their only save
  let cur = U.clamp(+Store.get('ofl_slot_v1') || 1, 1, N);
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
  const has = (n) => !!Store.get(key('save', n));
  const inflate = async (v) => (v && v.startsWith('gz:') ? unpack('gz', v.slice(3)) : v);
  const raw = (n) => inflate(Store.get(key('save', n)));
  async function squeeze(text) { const p = await pack(text); return p.enc === 'gz' ? 'gz:' + p.body : text; }
  // The league being played no longer fits as plain text (it grows every season): store it gzipped instead. The page
  // goes on with the plain copy in memory. Saves that come in while it is packing are covered by one more round.
  let pressing = false, again = false;
  async function press(done) {
    if (pressing) { again = true; return; }
    pressing = true;
    let kept = false;
    do {
      again = false;
      const n = cur, text = Store.get(key('save', n));
      if (!text || text.startsWith('gz:')) break;
      try { const z = await squeeze(text); kept = n !== cur || Store.get(key('save', n)) !== text || Store.keep(key('save', n), z); } catch (e) { kept = false; }
      if (n === cur && Store.get(key('save', n)) !== text) again = true;
    } while (again);
    pressing = false;
    done(kept);
  }
  // what the list of saves shows about a league
  const describe = (o) => ({ u: o.user, y: o.year, ph: o.phase, wk: o.week, coach: o.coach.name, w: o.coach.w, l: o.coach.l, t: o.coach.t, rings: (o.coach.titles || []).length, live: !!o.live, at: Date.now() });
  function info(n) {
    try {
      const i = JSON.parse(Store.get(key('info', n)));
      if (i) return i;
      const v = Store.get(key('save', n));
      return v && !v.startsWith('gz:') ? { ...describe(JSON.parse(v)), at: 0 } : null;
    } catch (e) { return null; }
  }
  const label = (i) => (i ? `${i.y} ${DATA.teams[i.u].name}, ${i.ph === 'regular' ? 'week ' + (i.wk + 1) : { probowl: 'Pro Bowl' }[i.ph] || i.ph}` : 'saved league');
  const note = (n, o, at) => Store.set(key('info', n), JSON.stringify({ ...describe(o), at: at || Date.now() }));
  async function put(n, text, at) {
    const o = JSON.parse(text);
    const ok = Store.set(key('save', n), n === cur ? text : await squeeze(text));
    note(n, o, at);
    return ok;
  }
  function drop(n) { for (const k of ['save', 'live', 'info']) Store.del(key(k, n)); }
  // gzip every league that is not being played
  async function tidy() {
    for (const n of ids) {
      const v = n !== cur && Store.get(key('save', n));
      if (!v || v.startsWith('gz:')) continue;
      const z = await squeeze(v);
      if (n !== cur && Store.get(key('save', n)) === v) Store.set(key('save', n), z);
    }
  }
  function use(n) { cur = n; Store.set('ofl_slot_v1', String(n)); }
  // make slot n the league being played
  async function open(n) {
    const v = Store.get(key('save', n)), text = await inflate(v);
    if (!info(n) && text) note(n, JSON.parse(text), 1);
    if (text !== v) Store.set(key('save', n), text);
    use(n);
    tidy();
  }
  async function copy(a, b) {
    const text = await raw(a);
    if (!text || has(b)) return false;
    const live = Store.get(key('live', a)); // a game in progress may be a few plays ahead of the league save
    const ok = await put(b, text);
    if (!ok) { drop(b); return false; }
    if (live) Store.set(key('live', b), live);
    return true;
  }
  return {
    N, ids, key, has, raw, press, info, label, note, put, drop, tidy, use, open, copy, pack, unpack,
    get cur() { return cur; },
    empty: () => ids.find((n) => !has(n)) || null,
    // the save to continue with: the last one played, or the newest if that one is gone
    last: () => (has(cur) ? cur : ids.filter(has).sort((a, b) => ((info(b) || {}).at || 0) - ((info(a) || {}).at || 0))[0] || null),
  };
})();

// Cloud save. Each slot is gzipped, cut into pieces under the store's 256 KB document limit and kept in the
// player's own private area. Pieces go to one of two sides (a or b) and the "meta" document is switched last, so an
// interrupted upload never damages the previous save.
const Cloud = (() => {
  const PIECE = 180000;
  let db = null, uid = null, status = 'checking', busy = false, timer = 0, asking = false;
  const seq = {}, listeners = [];
  const local = (n) => { try { return JSON.parse(Store.get(Slots.key('sync', n))) || { rev: 0, dirty: false }; } catch (e) { return { rev: 0, dirty: false }; } };
  const setLocal = (n, o) => Store.set(Slots.key('sync', n), JSON.stringify(o));
  const dirty = () => Slots.ids.filter((n) => local(n).dirty);
  const TEXT = {
    checking: 'Checking for your cloud saves…',
    none: 'Saved in this browser only. Use Export / Import to move a save to another device.',
    ok: 'Saved to your Claude account. Pick up where you left off on any device.',
    saving: 'Saving to your Claude account…',
    offline: "Saved on this device. It will upload when the cloud save can be reached.",
    conflict: 'This device and your cloud save are different. Reopen the title screen to choose one.',
    full: 'Your cloud storage is full, so new games are only saved on this device. Deleting a save makes room.',
  };
  function setStatus(s) {
    status = s;
    document.querySelectorAll('.sync-note').forEach((n) => { n.textContent = TEXT[s]; });
    listeners.forEach((f) => f(s));
  }
  const doc = (id) => db.doc('data/users/' + uid + '/' + id);
  const metaId = (n) => (n === 1 ? 'meta' : 'meta-' + n);
  const pieceId = (n, side, i) => `save${n === 1 ? '' : n}-${side}-${i}`;
  async function readMeta(n) {
    const s = await doc(metaId(n)).get();
    if (s.metadata && s.metadata.fromCache) throw { code: 'unavailable' }; // not confirmed by the store
    return s.exists ? s.data() : null;
  }
  async function download(n, m) {
    const parts = await Promise.all(Array.from({ length: m.n }, (_, i) => doc(pieceId(n, m.slot, i)).get()));
    if (parts.some((p) => !p.exists || p.data().rev !== m.rev)) throw { code: 'unavailable' };
    const raw = await Slots.unpack(m.enc, parts.map((p) => p.data().d).join(''));
    const o = JSON.parse(raw);
    if (!o || !o.teams || !o.players) throw { code: 'unavailable' };
    return raw;
  }
  // bring the cloud copy onto this device, unless the league was saved again while it was downloading
  async function take(n, m) {
    const mark = seq[n];
    const raw = m.gone ? null : await download(n, m);
    if (seq[n] !== mark) return;
    if (m.gone) Slots.drop(n);
    else await Slots.put(n, raw, m.at);
    setLocal(n, { rev: m.rev, dirty: false });
  }
  async function upload(n, baseRev) {
    const mark = seq[n], raw = await Slots.raw(n), rev = baseRev + 1, slot = rev % 2 ? 'a' : 'b';
    let m = { rev, slot, n: 0, at: Date.now(), gone: true };
    if (raw) {
      const { enc, body } = await Slots.pack(raw), k = Math.ceil(body.length / PIECE);
      for (let i = 0; i < k; i++) await doc(pieceId(n, slot, i)).set({ rev, d: body.slice(i * PIECE, (i + 1) * PIECE) });
      m = { rev, slot, n: k, enc, at: Date.now(), label: Slots.label(Slots.info(n)), gone: false };
    }
    await doc(metaId(n)).set(m);
    setLocal(n, { rev, dirty: seq[n] !== mark });
  }
  const when = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  function choose(n, m) {
    if (asking) return;
    asking = true;
    setStatus('conflict');
    const done = (fn) => { busy = true; fn().then(() => setStatus('ok'), fail).then(() => { asking = false; busy = false; sync(); }); };
    const opts = [
      ['KEEP CLOUD SAVE', '', () => done(() => take(n, m))],
      ['KEEP THIS DEVICE', '', () => done(() => upload(n, m.rev))],
    ];
    const free = Slots.empty();
    if (free && !m.gone && Slots.has(n)) opts.unshift(['KEEP BOTH', 'go', () => done(async () => {
      await Slots.put(free, await download(n, m), m.at); // the cloud one moves to an empty slot
      seq[free] = (seq[free] || 0) + 1; setLocal(free, { rev: local(free).rev, dirty: true });
      await upload(n, m.rev);
    })]);
    Dialog.choose(`Save ${n} is different on this device and in the cloud. This device has: ${Slots.has(n) ? Slots.label(Slots.info(n)) : 'no league'}. The cloud has: ${m.gone ? 'no league (deleted)' : m.label} (${when(m.at)}). Which one do you want to keep?`, opts);
  }
  function fail(e) {
    const c = e && e.code;
    if (c === 'quota_exceeded') setStatus('full');
    else if (c === 'invalid_argument') { db = null; setStatus('none'); } // this viewer may not write
    else { setStatus('offline'); clearTimeout(timer); timer = setTimeout(sync, 30000); }
  }
  // compare this device with the cloud, slot by slot, and move whichever side is newer
  async function sync() {
    if (!db || busy || asking) return;
    if (Game.active) { if (dirty().length) push(); return; }
    busy = true;
    const differ = [];
    try {
      const metas = await Promise.all(Slots.ids.map(readMeta));
      for (const n of Slots.ids) {
        const m = metas[n - 1], l = local(n), have = Slots.has(n);
        if (m && m.rev !== l.rev) {
          if ((have && l.dirty) || (m.gone && have && !l.rev)) differ.push([n, m]);
          else await take(n, m);
        } else if (l.dirty || (have && !m)) { setStatus('saving'); await upload(n, m ? m.rev : 0); }
      }
      if (!differ.length) setStatus('ok');
    } catch (e) { fail(e); busy = false; return; }
    busy = false;
    if (differ.length) return choose(...differ[0]);
    if (dirty().length) push();
  }
  function push() { clearTimeout(timer); timer = setTimeout(pushNow, 1500); }
  async function pushNow() {
    if (!db || asking) return;
    if (busy) return push();
    const list = dirty();
    if (!list.length) return;
    busy = true; setStatus('saving');
    try {
      for (const n of list) {
        const m = await readMeta(n);
        if (m && m.rev !== local(n).rev) { busy = false; if (Game.active) { setStatus('conflict'); return; } return choose(n, m); }
        await upload(n, m ? m.rev : 0);
      }
      setStatus('ok');
    } catch (e) { fail(e); busy = false; return; }
    busy = false;
    if (dirty().length) push();
  }
  // called every time a league is saved, copied or deleted
  function changed(n = Slots.cur) { seq[n] = (seq[n] || 0) + 1; setLocal(n, { rev: local(n).rev, dirty: true }); if (db) push(); }

  async function init() {
    if (!window.claude || !window.claude.use) { setStatus('none'); return; }
    const late = setTimeout(() => { if (status === 'checking') setStatus('offline'); }, 10000);
    try {
      const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      const id = u ? await u.id() : null;
      if (!d || !id) { setStatus('none'); return; }
      db = d; uid = id;
      Replays.sync();
      // a save made before cloud saves existed counts as unsaved work
      for (const n of Slots.ids) if (Slots.has(n) && !Store.get(Slots.key('sync', n))) setLocal(n, { rev: 0, dirty: true });
      await sync();
    } catch (e) { fail(e); } finally { clearTimeout(late); }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (dirty().length) { clearTimeout(timer); pushNow(); } } else { sync(); Replays.sync(); }
    });
  }
  // a private list of this player's own in the cloud store, or null without one
  const mine = (name) => (db ? db.collection('data/users/' + uid + '/lists/' + name) : null);
  return { init, changed, mine, onStatus: (f) => listeners.push(f), get status() { return status; }, get note() { return TEXT[status]; } };
})();
