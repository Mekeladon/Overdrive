// ===== Overdrive Football — stat updates, milestones and records during a game =====
'use strict';

const Feats = (() => {
  const NAMES = {
    py: 'PASSING YARDS', ptd: 'TOUCHDOWN PASSES', ry: 'RUSHING YARDS', rtd: 'RUSHING TOUCHDOWNS', rec: 'CATCHES', rcy: 'RECEIVING YARDS',
    rctd: 'RECEIVING TOUCHDOWNS', td: 'TOUCHDOWNS', tkl: 'TACKLES', sck: 'SACKS', dint: 'INTERCEPTIONS', fgm: 'FIELD GOALS',
    plng: 'YARD PASS', rlng: 'YARD RUN', rclng: 'YARD CATCH', kry: 'KICK RETURN YARDS', pry: 'PUNT RETURN YARDS', krlng: 'YARD KICK RETURN', prlng: 'YARD PUNT RETURN', fglng: 'YARD FIELD GOAL',
  };
  const every = (step, to) => Array.from({ length: Math.floor(to / step) }, (_, i) => (i + 1) * step);
  const GAME = { py: [200, 300, 400, 500], ptd: [3, 4, 5, 6, 7], ry: [100, 150, 200, 250], rcy: [100, 150, 200, 250], rec: [10, 15], td: [3, 4, 5, 6], tkl: [10, 15], sck: [3, 4, 5], dint: [2, 3, 4], fgm: [4, 5, 6], kry: [100, 150, 200], pry: [50, 100, 150] };
  const SEASON = { py: every(1000, 6000), ptd: every(10, 60), ry: every(500, 3000), rcy: every(500, 3000), rec: [50, 75, 100, 125], td: every(10, 40), tkl: [50, 100, 150], sck: [10, 15, 20, 25], dint: [5, 10, 15], fgm: [20, 30, 40], kry: every(500, 3000), pry: every(250, 2000) };
  const CAREER = { py: every(5000, 80000), ptd: every(50, 600), ry: every(1000, 25000), rcy: every(1000, 25000), rec: every(100, 2000), td: every(25, 300), tkl: every(100, 3000), sck: every(25, 300), dint: every(10, 150), fgm: every(50, 800), kry: every(1000, 20000), pry: every(500, 10000) };
  // a single-game record has to be a real performance, not just the first one ever
  const FLOOR = { py: 200, ptd: 3, ry: 100, rtd: 2, rec: 7, rcy: 100, rctd: 2, tkl: 8, sck: 3, dint: 2, fgm: 3, plng: 50, rlng: 40, rclng: 50, fglng: 50, kry: 90, pry: 50, krlng: 45, prlng: 30 };
  const TOTALS = ['py', 'ptd', 'ry', 'rtd', 'rec', 'rcy', 'rctd', 'tkl', 'sck', 'dint', 'fgm', 'kry', 'pry'];

  let G = null; // what we know at kickoff, and what has already been shown
  const val = (s, k) => (!s ? 0 : k === 'td' ? (s.rtd || 0) + (s.rctd || 0) + (s.dtd || 0) + (s.krtd || 0) + (s.prtd || 0) : s[k] || 0);
  const num = (n) => Math.round(n).toLocaleString('en-US');

  // kind: 'regular', 'playoff' or 'exhibition' (Pro Bowl stats do not count, so no totals and no records)
  function begin(m, kind, saved) {
    fresh(m, kind);
    if (!saved) return; // picking up a game in progress: nothing is announced twice
    G.shown = JSON.parse(JSON.stringify(saved.shown)); G.told = new Set(saved.told); Object.assign(G.book.game, saved.game);
  }
  const state = () => (G ? { shown: G.shown, told: [...G.told], game: G.book.game } : null);
  function fresh(m, kind) {
    const L = League.state;
    G = { shown: {}, told: new Set(), kind, year: L.year, book: { game: {}, season: {}, career: {} }, seasons: 0, games: 0 };
    if (kind === 'exhibition') return;
    G.games = L.gr ? L.gr.n : 0;
    for (const k in FLOOR) if (L.gr && L.gr[k]) G.book.game[k] = { ...L.gr[k] };
    if (kind !== 'regular') return; // season and career records are for the regular season
    const years = new Set(), top = (o, k, e) => { const t = o[k] || (o[k] = []); t.push(e); t.sort((a, b) => b.v - a.v); if (t.length > 2) t.length = 2; };
    for (const p of Object.values(League.players())) {
      const sum = {};
      for (const y in p.s) {
        if (+y !== L.year) years.add(y);
        for (const k of TOTALS) { const v = val(p.s[y], k); if (!v) continue; sum[k] = (sum[k] || 0) + v; top(G.book.season, k, { v, pid: p.id, y: +y }); }
      }
      for (const k in sum) top(G.book.career, k, { v: sum[k], pid: p.id });
    }
    G.seasons = years.size;
  }

  // what this player's line for the play says, and his totals for the game
  function describe(p, d, s) {
    const did = [], tot = [];
    const sg = (n) => (n > 0 ? '+' : '') + n;
    if (d.pc) did.push(`${sg(d.py || 0)} PASS YDS`);
    if (d.ptd) did.push('TD PASS');
    if (d.pint) did.push('THREW INT');
    if (d.sk) did.push('SACKED');
    if (d.pa && !d.pc && !d.pint) did.push('INCOMPLETE');
    if (d.ra) did.push(`${sg(d.ry || 0)} RUSH YDS`);
    if (d.rec) did.push(`${sg(d.rcy || 0)} REC YDS`);
    if (d.kr) did.push(`${d.kry || 0} YD KICK RETURN`);
    if (d.pr) did.push(`${d.pry || 0} YD PUNT RETURN`);
    if (d.rtd || d.rctd || d.dtd || d.krtd || d.prtd) did.push('TOUCHDOWN');
    if (d.sck) did.push('SACK'); else if (d.tkl) did.push('TACKLE');
    if (d.dint) did.push('INTERCEPTION'); else if (d.pd) did.push('PASS BROKEN UP');
    if (d.ff) did.push('FORCED FUMBLE');
    if (d.blk) did.push('BLOCKED KICK');
    if (d.fum) did.push('FUMBLE');
    if (d.fga) did.push(d.fgm ? 'FIELD GOAL' : 'MISSED FG');
    if (d.xpa) did.push(d.xpm ? 'EXTRA POINT' : 'MISSED XP');
    if (d.pnt) did.push(`${d.pny || 0} YD PUNT`);
    if (!did.length) return null;
    const some = (n, t) => (n ? `, ${n} ${t}` : '');
    if (d.pa || d.sk) tot.push(`${s.pc || 0}/${s.pa || 0}, ${s.py || 0} YDS${some(s.ptd, 'TD')}${some(s.pint, 'INT')}`);
    if (d.ra) tot.push(`${s.ra} CAR, ${s.ry || 0} YDS${some(s.rtd, 'TD')}`);
    if (d.rec) tot.push(`${s.rec} REC, ${s.rcy || 0} YDS${some(s.rctd, 'TD')}`);
    if (d.tkl || d.sck || d.dint || d.pd || d.ff || d.dtd || d.blk) tot.push(`${s.tkl || 0} TKL${some(s.sck, 'SCK')}${some(s.dint, 'INT')}${some(s.pd, 'PD')}${some(s.ff, 'FF')}${some(s.blk, 'BLK')}`);
    if (d.fga || d.xpa) tot.push(`FG ${s.fgm || 0}/${s.fga || 0}, XP ${s.xpm || 0}/${s.xpa || 0}`);
    if (d.kr) tot.push(`${s.kr} KR, ${s.kry || 0} YDS${some(s.krtd, 'TD')}`);
    if (d.pr) tot.push(`${s.pr} PR, ${s.pry || 0} YDS${some(s.prtd, 'TD')}`);
    if (d.pnt) tot.push(`${s.pnt} PUNTS, ${(s.pny / s.pnt).toFixed(1)} AVG`);
    const rank = d.rtd || d.rctd || d.dtd || d.krtd || d.prtd || d.dint ? 0 : d.sck || d.ff || d.blk ? 1 : d.rec || d.ra || d.kr || d.pr ? 2 : d.pa || d.sk ? 3 : 4;
    const bad = !!(d.pint || (d.pa && !d.pc) || d.sk || d.fum || (d.fga && !d.fgm) || (d.xpa && !d.xpm));
    return { p, bad, did: did.join(' · '), total: tot.join(' · '), rank };
  }

  function feats(p, was, s) {
    const out = [], L = League.state, once = (key) => { const k = p.id + key; if (G.told.has(k)) return false; G.told.add(k); return true; };
    const crossed = (list, a, b) => (list || []).filter((t) => a < t && b >= t).pop();
    const who = (e) => { const q = League.player(e.pid); return q ? Sim.nm(q).toUpperCase() : ''; };
    for (const k in GAME) {
      const t = crossed(GAME[k], val(was, k), val(s, k));
      if (t && once('g' + k + t)) out.push({ g: k, text: `${t} ${NAMES[k]}`, sub: 'THIS GAME' });
    }
    if (G.kind === 'exhibition') return out;
    if (G.games >= 24) for (const k in FLOOR) {
      const r = G.book.game[k], v = val(s, k);
      if (v < FLOOR[k] || v <= val(was, k) || !r || v <= r.v) continue;
      const lng = k.endsWith('lng'), old = r.pid === p.id ? null : r;
      if (once('G' + k)) { const i = out.findIndex((x) => x.g === k); if (i >= 0) out.splice(i, 1); } else { G.book.game[k] = { v, pid: p.id, y: L.year }; continue; } // the record says it all
      out.push({ rec: true, text: lng ? `LONGEST: ${v} ${NAMES[k]}` : `${num(v)} ${NAMES[k]} IN A GAME`, sub: old ? `OLD RECORD: ${num(old.v)}, ${who(old)}` : `BREAKS OWN RECORD: ${num(r.v)}` });
      G.book.game[k] = { v, pid: p.id, y: L.year };
    }
    if (G.kind !== 'regular') return out;
    const before = p.s[L.year], car = {};
    for (const y in p.s) for (const k of [...TOTALS, 'dtd', 'krtd', 'prtd']) car[k] = (car[k] || 0) + (p.s[y][k] || 0);
    for (const k in SEASON) {
      const base = val(before, k), t = crossed(SEASON[k], base + val(was, k), base + val(s, k));
      if (t && once('s' + k + t)) out.push({ text: `${num(t)} ${NAMES[k]}`, sub: 'THIS SEASON' });
      const cb = val(car, k), c = crossed(CAREER[k], cb + val(was, k), cb + val(s, k));
      if (c && once('c' + k + c)) out.push({ text: `${num(c)} ${NAMES[k]}`, sub: 'CAREER' });
    }
    if (p.exp === 0 && val(car, 'td') + val(was, 'td') === 0 && val(s, 'td') > 0 && once('first')) out.push({ text: 'FIRST CAREER TOUCHDOWN', sub: 'ROOKIE' });
    for (const [scope, need, base, label] of [['season', 1, before, 'IN A SEASON'], ['career', 2, car, 'IN A CAREER']]) {
      if (G.seasons < need) continue;
      for (const k of TOTALS) {
        if (val(s, k) <= val(was, k)) continue;
        const best = (G.book[scope][k] || []).find((e) => !(e.pid === p.id && (scope === 'career' || e.y === L.year)));
        const a = val(base, k) + val(was, k), b = val(base, k) + val(s, k);
        if (best && a <= best.v && b > best.v && once(scope + k)) out.push({ rec: true, text: `MOST ${NAMES[k]} ${label}: ${num(b)}`, sub: best.pid === p.id ? `BREAKS OWN RECORD: ${num(best.v)}` : `OLD RECORD: ${num(best.v)}, ${who(best)}` });
      }
    }
    return out;
  }

  // Everything that changed since the last call. Call it only when the play really counts (after any penalty).
  function flush(m) {
    const cards = [], notes = [];
    if (!G) return { cards, notes };
    for (const pid in m.box) {
      const s = m.box[pid], was = G.shown[pid] || {}, d = {};
      let any = false;
      for (const k in s) { const n = (typeof s[k] === 'number' ? s[k] : 0) - (was[k] || 0); if (n) { d[k] = n; any = true; } }
      if (!any) continue;
      const p = League.player(pid);
      if (!p) continue;
      const c = describe(p, d, s);
      if (c) cards.push(c);
      const f = feats(p, was, s);
      if (f.length) { f.sort((a, b) => (b.rec ? 1 : 0) - (a.rec ? 1 : 0)); notes.push({ p, rec: f.some((x) => x.rec), items: f.slice(0, 3) }); }
    }
    G.shown = JSON.parse(JSON.stringify(m.box));
    cards.sort((a, b) => a.rank - b.rank);
    notes.sort((a, b) => (b.rec ? 1 : 0) - (a.rec ? 1 : 0));
    return { cards, notes };
  }

  // the league's single-game record book, kept up to date after every game
  function book(gr, box, year) {
    gr.n = (gr.n || 0) + 1;
    for (const pid in box) for (const k in FLOOR) { const v = val(box[pid], k); if (v > 0 && (!gr[k] || v > gr[k].v)) gr[k] = { v, pid: +pid, y: year }; }
  }

  // saves from before the record book: start it from this season's box scores and every season's longest plays
  function seed(L) {
    const gr = { n: 0 };
    const all = [...(L.schedule || []), ...((L.po && L.po.rounds) || [])];
    for (const wk of all) for (const g of wk || []) if (g && g.done && g.box) book(gr, g.box, L.year);
    for (const id in L.players) for (const src of [L.players[id].s, L.players[id].ps]) for (const y in src) for (const k of ['plng', 'rlng', 'rclng', 'fglng', 'krlng', 'prlng']) {
      const v = src[y][k] || 0;
      if (v > 0 && (!gr[k] || v > gr[k].v)) gr[k] = { v, pid: +id, y: +y };
    }
    return gr;
  }

  return { seed, begin, state, flush, book, GAME, SEASON, CAREER };
})();
