// ===== Overdrive Football — league state, players, seasons, awards, draft =====
'use strict';

const League = (() => {
  const SEASON_LENGTHS = [10, 12, 14, 16, 17];
  const weeksNow = () => (L && L.schedule.length) || 16; // the season being played keeps the length it started with
  // Leagues of 32 have eight divisions and follow the NFL's rules. Leagues started with 12 or 16 teams keep theirs.
  const hasDivs = () => !!(L && L.teams[0].div);
  const lengths = () => (L && !hasDivs() ? SEASON_LENGTHS.slice(0, 4) : SEASON_LENGTHS); // 17 games need divisions
  const seasonLen = () => (lengths().includes(L.settings.season) ? L.settings.season : hasDivs() ? 17 : 16);
  const gamesNow = () => (L.schedule.length ? Math.round(L.schedule.reduce((n, wk) => n + wk.length, 0) * 2 / L.teams.length) : 16); // per team; byes don't count
  let L = null;

  // ---------------------------------------------------------------- stats helpers
  const MAX_KEYS = new Set(['plng', 'rlng', 'rclng', 'fglng', 'krlng', 'prlng']);

  function addLine(into, from) {
    for (const k in from) {
      if (k === 't' || k === 'by') continue;
      if (MAX_KEYS.has(k)) into[k] = Math.max(into[k] || 0, from[k]);
      else into[k] = (into[k] || 0) + from[k];
    }
    return into;
  }

  function passerRating(s) {
    const att = s.pa || 0;
    if (!att) return 0;
    const c = (s.pc / att) * 100;
    const a = U.clamp((c - 30) * 0.05, 0, 2.375);
    const b = U.clamp(((s.py || 0) / att - 3) * 0.25, 0, 2.375);
    const cc = U.clamp(((s.ptd || 0) / att) * 20, 0, 2.375);
    const d = U.clamp(2.375 - ((s.pint || 0) / att) * 25, 0, 2.375);
    return ((a + b + cc + d) / 6) * 100;
  }

  const f0 = (v) => String(Math.round(v));
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const pct = (v) => (Math.round(v * 1000) / 10).toFixed(1) + '%';

  // Leaderboard categories. q = qualifier: [perGameMin, careerMin, statKey]
  const STAT_CATS = [
    { k: 'py', label: 'Passing Yards', group: 'Passing', v: (s) => s.py || 0, f: f0, extra: (s) => `${s.pc || 0}/${s.pa || 0}, ${s.ptd || 0} TD, ${s.pint || 0} INT` },
    { k: 'ptd', label: 'Passing TDs', group: 'Passing', v: (s) => s.ptd || 0, f: f0, extra: (s) => `${s.py || 0} yds, ${s.pint || 0} INT` },
    { k: 'rate', label: 'Passer Rating', group: 'Passing', v: passerRating, f: f1, q: [10, 250, 'pa'], extra: (s) => `${s.pc || 0}/${s.pa || 0}, ${s.py || 0} yds` },
    { k: 'cmp', label: 'Completion %', group: 'Passing', v: (s) => (s.pa ? s.pc / s.pa : 0), f: pct, q: [10, 250, 'pa'], extra: (s) => `${s.pc || 0}/${s.pa || 0}` },
    { k: 'pint', label: 'Interceptions Thrown', group: 'Passing', v: (s) => s.pint || 0, f: f0, extra: (s) => `${s.pa || 0} att` },
    { k: 'ry', label: 'Rushing Yards', group: 'Rushing', v: (s) => s.ry || 0, f: f0, extra: (s) => `${s.ra || 0} car, ${s.rtd || 0} TD` },
    { k: 'rtd', label: 'Rushing TDs', group: 'Rushing', v: (s) => s.rtd || 0, f: f0, extra: (s) => `${s.ry || 0} yds` },
    { k: 'ypc', label: 'Yards per Carry', group: 'Rushing', v: (s) => (s.ra ? s.ry / s.ra : 0), f: f1, q: [5, 150, 'ra'], extra: (s) => `${s.ry || 0} yds on ${s.ra || 0}` },
    { k: 'ra', label: 'Carries', group: 'Rushing', v: (s) => s.ra || 0, f: f0, extra: (s) => `${s.ry || 0} yds` },
    { k: 'rec', label: 'Receptions', group: 'Receiving', v: (s) => s.rec || 0, f: f0, extra: (s) => `${s.rcy || 0} yds, ${s.rctd || 0} TD` },
    { k: 'rcy', label: 'Receiving Yards', group: 'Receiving', v: (s) => s.rcy || 0, f: f0, extra: (s) => `${s.rec || 0} rec, ${s.rctd || 0} TD` },
    { k: 'rctd', label: 'Receiving TDs', group: 'Receiving', v: (s) => s.rctd || 0, f: f0, extra: (s) => `${s.rcy || 0} yds` },
    { k: 'ypr', label: 'Yards per Catch', group: 'Receiving', v: (s) => (s.rec ? s.rcy / s.rec : 0), f: f1, q: [1.5, 60, 'rec'], extra: (s) => `${s.rec || 0} rec` },
    { k: 'scrim', label: 'Scrimmage Yards', group: 'Total', v: (s) => (s.ry || 0) + (s.rcy || 0), f: f0, extra: (s) => `${s.ry || 0} rush, ${s.rcy || 0} rec` },
    { k: 'ttd', label: 'Total TDs', group: 'Total', v: (s) => (s.rtd || 0) + (s.rctd || 0) + (s.dtd || 0) + (s.krtd || 0) + (s.prtd || 0), f: f0, extra: (s) => `${s.rtd || 0} rush, ${s.rctd || 0} rec` },
    { k: 'tkl', label: 'Tackles', group: 'Defense', v: (s) => s.tkl || 0, f: f0, extra: (s) => `${s.sck || 0} sck, ${s.dint || 0} INT` },
    { k: 'sck', label: 'Sacks', group: 'Defense', v: (s) => s.sck || 0, f: f0, extra: (s) => `${s.tkl || 0} tkl` },
    { k: 'dint', label: 'Interceptions', group: 'Defense', v: (s) => s.dint || 0, f: f0, extra: (s) => `${s.pd || 0} PD` },
    { k: 'pd', label: 'Passes Defended', group: 'Defense', v: (s) => s.pd || 0, f: f0, extra: (s) => `${s.dint || 0} INT` },
    { k: 'ff', label: 'Forced Fumbles', group: 'Defense', v: (s) => s.ff || 0, f: f0, extra: (s) => `${s.tkl || 0} tkl` },
    { k: 'fgm', label: 'Field Goals Made', group: 'Kicking', v: (s) => s.fgm || 0, f: f0, extra: (s) => `${s.fgm || 0}/${s.fga || 0}, long ${s.fglng || 0}` },
    { k: 'fgp', label: 'Field Goal %', group: 'Kicking', v: (s) => (s.fga ? s.fgm / s.fga : 0), f: pct, q: [0.8, 40, 'fga'], extra: (s) => `${s.fgm || 0}/${s.fga || 0}` },
    { k: 'kpts', label: 'Kicking Points', group: 'Kicking', v: (s) => (s.fgm || 0) * 3 + (s.xpm || 0), f: f0, extra: (s) => `${s.fgm || 0} FG, ${s.xpm || 0} XP` },
    { k: 'pavg', label: 'Punting Average', group: 'Punting', v: (s) => (s.pnt ? s.pny / s.pnt : 0), f: f1, q: [1, 60, 'pnt'], extra: (s) => `${s.pnt || 0} punts` },
    { k: 'kry', label: 'Kick Return Yards', group: 'Returns', v: (s) => s.kry || 0, f: f0, extra: (s) => `${s.kr || 0} returns, ${s.krtd || 0} TD` },
    { k: 'kravg', label: 'Kick Return Average', group: 'Returns', v: (s) => (s.kr ? s.kry / s.kr : 0), f: f1, q: [0.8, 25, 'kr'], extra: (s) => `${s.kr || 0} returns, long ${s.krlng || 0}` },
    { k: 'pry', label: 'Punt Return Yards', group: 'Returns', v: (s) => s.pry || 0, f: f0, extra: (s) => `${s.pr || 0} returns, ${s.prtd || 0} TD` },
    { k: 'pravg', label: 'Punt Return Average', group: 'Returns', v: (s) => (s.pr ? s.pry / s.pr : 0), f: f1, q: [0.8, 25, 'pr'], extra: (s) => `${s.pr || 0} returns, long ${s.prlng || 0}` },
    { k: 'rettd', label: 'Return TDs', group: 'Returns', v: (s) => (s.krtd || 0) + (s.prtd || 0), f: f0, extra: (s) => `${s.krtd || 0} kick, ${s.prtd || 0} punt` },
  ];

  // ---------------------------------------------------------------- player generation
  function calcOvr(pos, a) {
    const w = DATA.ovrWeights[pos];
    let sum = 0, tw = 0;
    for (const k in w) { sum += a[k] * w[k]; tw += w[k]; }
    return Math.round(sum / tw);
  }

  function makeAttrs(pos, q) {
    const a = {};
    const off = DATA.attrOffsets[pos];
    const w = DATA.ovrWeights[pos];
    for (const k in DATA.attrNames) {
      if (k === 'sta') { a.sta = genSta(pos, q, 25); continue; }
      const base = w[k] ? q : q + (off[k] !== undefined ? off[k] : -40);
      a[k] = Math.round(U.clamp(U.gauss(base, w[k] ? 5 : 7), 15, 99));
    }
    // nudge core attrs so overall lands close to q
    const diff = q - calcOvr(pos, a);
    for (const k in w) a[k] = Math.round(U.clamp(a[k] + diff, 20, 99));
    return a;
  }

  function genSta(pos, q, age) {
    const base = 66 + (q - 65) * 0.35 + (DATA.staAdj[pos] || 0) - Math.max(0, age - 29) * 1.5;
    return Math.round(U.clamp(U.gauss(base, 8), 35, 99));
  }

  function genFace() {
    return {
      skin: U.randInt(0, 5), hair: U.randInt(0, 7), hc: U.randInt(0, 5),
      beard: U.chance(0.35) ? U.randInt(1, 3) : 0, eye: U.randInt(0, 2), brow: U.randInt(0, 1),
    };
  }

  function genCollege(pos, q, lastYear) {
    const c = U.pick(DATA.colleges);
    const yrs = q > 78 && U.chance(0.4) ? 3 : 4;
    const first = lastYear - yrs + 1;
    const starts = U.clamp(Math.round(yrs - 1 + (q - 65) / 15 + U.rand(-0.5, 0.5)), 1, yrs);
    const st = {};
    const g = (m, sd) => Math.max(0, Math.round(U.gauss(m, sd)));
    const z = (q - 60);
    for (let i = 0; i < starts; i++) {
      switch (pos) {
        case 'QB': { const y = g(2300 + z * 60, 450); st.py = (st.py || 0) + y; st.ptd = (st.ptd || 0) + g(y / 125, 3); st.pint = (st.pint || 0) + g(10 - z / 6, 3); st.pa = (st.pa || 0) + Math.round(y / 7.6); break; }
        case 'RB': { const y = g(800 + z * 35, 220); st.ry = (st.ry || 0) + y; st.rtd = (st.rtd || 0) + g(y / 95, 2); st.ra = (st.ra || 0) + Math.round(y / 5.1); st.rec = (st.rec || 0) + g(18, 6); break; }
        case 'WR': { const r = g(45 + z * 1.4, 10); st.rec = (st.rec || 0) + r; st.rcy = (st.rcy || 0) + g(r * 14, 90); st.rctd = (st.rctd || 0) + g(r / 8, 2); break; }
        case 'TE': { const r = g(28 + z, 8); st.rec = (st.rec || 0) + r; st.rcy = (st.rcy || 0) + g(r * 11.5, 60); st.rctd = (st.rctd || 0) + g(r / 9, 1.5); break; }
        case 'OL': st.gs = (st.gs || 0) + g(12, 1); break;
        case 'DL': st.tkl = (st.tkl || 0) + g(38 + z * 0.6, 8); st.sck = (st.sck || 0) + g(5 + z / 5, 2); break;
        case 'LB': st.tkl = (st.tkl || 0) + g(75 + z * 1.4, 14); st.sck = (st.sck || 0) + g(3 + z / 10, 1.5); st.dint = (st.dint || 0) + g(1, 1); break;
        case 'CB': st.tkl = (st.tkl || 0) + g(40, 9); st.dint = (st.dint || 0) + g(2.5 + z / 10, 1.4); st.pd = (st.pd || 0) + g(9 + z / 4, 3); break;
        case 'S': st.tkl = (st.tkl || 0) + g(62 + z * 0.8, 12); st.dint = (st.dint || 0) + g(2.5 + z / 12, 1.3); st.pd = (st.pd || 0) + g(6, 2); break;
        case 'K': { const a = g(20, 4); st.fga = (st.fga || 0) + a; st.fgm = (st.fgm || 0) + Math.min(a, Math.round(a * U.clamp(0.7 + z * 0.006, 0.5, 0.95))); break; }
        case 'P': st.pnt = (st.pnt || 0) + g(55, 8); st.pavg = Math.round((41 + z * 0.12 + U.rand(-1, 1)) * 10) / 10; break;
      }
    }
    // awards
    const aw = [];
    const yearsList = [];
    for (let y = first; y <= lastYear; y++) yearsList.push(y);
    const lateYears = yearsList.slice(-starts);
    if (q >= 70) {
      const n = U.clamp(Math.round((q - 66) / 6 + U.rand(-0.6, 0.6)), 1, starts);
      U.shuffle(lateYears.slice()).slice(0, n).sort().forEach((y) => aw.push(`All-${c.conf} First Team (${y})`));
    } else if (q >= 63 && U.chance(0.5)) {
      aw.push(`All-${c.conf} Second Team (${U.pick(lateYears)})`);
    }
    if (q >= 77 && U.chance(0.75)) {
      const n = q >= 84 ? U.randInt(1, 2) : 1;
      U.shuffle(lateYears.slice()).slice(0, n).sort().forEach((y) => aw.push(`All-American (${y})`));
    }
    if (q >= 80 && U.chance(0.35)) aw.push(`${c.conf} Player of the Year (${lastYear})`);
    if (q >= 84 && U.chance(0.18) && ['QB', 'RB', 'WR'].includes(pos)) aw.push(`Golden Helmet Trophy (${lastYear})`);
    if (U.chance(0.07)) aw.push(`National Champion (${U.pick(yearsList)})`);
    if (U.chance(0.06)) aw.push(`Bowl Game MVP (${U.pick(lateYears)})`);
    if (U.chance(0.25)) aw.push('Team Captain');
    return { n: c.name, cf: c.conf, y1: first, y2: lastYear, st, aw };
  }

  function genHeightWeight(pos) {
    const s = DATA.sizes[pos];
    return [U.randInt(s[0][0], s[0][1]), U.randInt(Math.round(s[1][0] / 5), Math.round(s[1][1] / 5)) * 5];
  }

  function createPlayer(pos, q, age, extra = {}) {
    const id = L.nextPid++;
    const a = makeAttrs(pos, q);
    const [ht, wt] = genHeightWeight(pos);
    const ovr = calcOvr(pos, a);
    const youth = U.clamp(27 - age, 0, 6);
    const p = {
      id, fn: U.pick(DATA.firstNames), ln: U.pick(DATA.lastNames), pos, num: 0, age, ht, wt,
      home: U.pick(DATA.hometowns), face: genFace(), a, ovr,
      pot: U.clamp(Math.round(ovr + youth * U.rand(0.8, 2.6) + U.gauss(0, 2)), ovr, 99),
      team: null, st: 'A', exp: 0, col: null, dr: null,
      s: {}, ps: {}, aw: [], rings: [], pbRings: [],
      ...extra,
    };
    L.players[id] = p;
    return p;
  }

  function assignNumber(p, teamId) {
    const used = new Set(roster(teamId).filter((x) => x.id !== p.id).map((x) => x.num));
    const ranges = DATA.positions[p.pos].nums;
    const cands = [];
    for (let i = 0; i < ranges.length; i += 2) for (let n = ranges[i]; n <= ranges[i + 1]; n++) if (!used.has(n)) cands.push(n);
    if (cands.length) p.num = U.pick(cands);
    else { for (let n = 1; n < 100; n++) if (!used.has(n)) { p.num = n; break; } }
  }

  // ---------------------------------------------------------------- award names
  const AW = {
    MVP: 'MVP', OPOY: 'Offensive Player of the Year', DPOY: 'Defensive Player of the Year',
    ROY: 'Rookie of the Year', OROY: 'Offensive Rookie of the Year', DROY: 'Defensive Rookie of the Year',
    AP1: 'All-Pro 1st Team', AP2: 'All-Pro 2nd Team', PB: 'Pro Bowl', PBMVP: 'Pro Bowl MVP',
    BMVP: `${DATA.bowlName} MVP`, HOF: 'Hall of Fame',
  };

  // ---------------------------------------------------------------- Pro Bowl pseudo-teams
  const PB_TEAMS = {
    PBW: { id: 'PBW', name: 'WFC All-Stars', city: 'WFC', abbr: 'WFC', conf: 'WFC', c1: '#c62828', c2: '#f2f2f2', pb: true, hist: [] },
    PBE: { id: 'PBE', name: 'EFC All-Stars', city: 'EFC', abbr: 'EFC', conf: 'EFC', c1: '#1f4fb5', c2: '#f2f2f2', pb: true, hist: [] },
  };
  const PB_OF = { WFC: 'PBW', EFC: 'PBE' };
  const isPB = (id) => id === 'PBW' || id === 'PBE';

  // ---------------------------------------------------------------- roster helpers
  function team(id) { return isPB(id) ? PB_TEAMS[id] : L.teams[id]; }
  function players() { return L.players; }
  function player(id) { return L.players[id]; }
  function roster(teamId) {
    const out = [];
    for (const id in L.players) { const p = L.players[id]; if (p.team === teamId && p.st === 'A') out.push(p); }
    return out;
  }
  function depth(teamId) {
    const d = {};
    for (const pos of DATA.posOrder) d[pos] = [];
    if (isPB(teamId)) {
      const r = (L.pb && L.pb.rosters[teamId]) || {};
      for (const pos of DATA.posOrder) d[pos] = (r[pos] || []).map((id) => L.players[id]).filter(Boolean);
      return d;
    }
    for (const p of roster(teamId)) d[p.pos].push(p);
    const over = (L.depthOverride && L.depthOverride[teamId]) || {};
    for (const pos of DATA.posOrder) {
      d[pos].sort((a, b) => b.ovr - a.ovr);
      const ord = over[pos];
      if (ord && ord.length) {
        d[pos].sort((a, b) => {
          const ia = ord.indexOf(a.id), ib = ord.indexOf(b.id);
          return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || b.ovr - a.ovr;
        });
      }
    }
    return d;
  }
  function setStarter(teamId, pid) {
    const p = L.players[pid];
    if (!p || p.team !== teamId) return;
    L.depthOverride = L.depthOverride || {};
    const ov = (L.depthOverride[teamId] = L.depthOverride[teamId] || {});
    const d = depth(teamId)[p.pos].map((x) => x.id).filter((x) => x !== pid);
    const startCount = DATA.positions[p.pos].start;
    // move to the slot just inside the starter range (top)
    d.unshift(pid);
    ov[p.pos] = d;
    void startCount;
  }
  function moveDepth(teamId, pid, dir) {
    const p = L.players[pid];
    if (!p) return;
    L.depthOverride = L.depthOverride || {};
    const ov = (L.depthOverride[teamId] = L.depthOverride[teamId] || {});
    const d = depth(teamId)[p.pos].map((x) => x.id);
    const i = d.indexOf(pid), j = i + dir;
    if (i < 0 || j < 0 || j >= d.length) return;
    [d[i], d[j]] = [d[j], d[i]];
    ov[p.pos] = d;
  }
  function swapDepth(teamId, a, b) {
    const pa = L.players[a], pb = L.players[b];
    if (!pa || !pb || pa.pos !== pb.pos || pa.team !== teamId || pb.team !== teamId) return;
    L.depthOverride = L.depthOverride || {};
    const ov = (L.depthOverride[teamId] = L.depthOverride[teamId] || {});
    const d = depth(teamId)[pa.pos].map((x) => x.id);
    const i = d.indexOf(a), j = d.indexOf(b);
    [d[i], d[j]] = [d[j], d[i]];
    ov[pa.pos] = d;
  }
  function resetDepth(teamId) { if (L.depthOverride) delete L.depthOverride[teamId]; if (L.ret) delete L.ret[teamId]; }

  // The return man fields kickoffs and punts. You can name one; otherwise it is the quickest player who isn't a star.
  const RET_POS = ['WR', 'RB', 'CB', 'S', 'TE'];
  const retScore = (p) => p.a.spd * 0.6 + p.a.agi * 0.4;
  function returnMen(teamId, d = depth(teamId)) {
    const list = [];
    for (const pos of RET_POS) (d[pos] || []).forEach((p) => list.push(p));
    return list.sort((a, b) => retScore(b) - retScore(a));
  }
  function returner(teamId, d = depth(teamId)) {
    const men = returnMen(teamId, d), named = L.ret && L.ret[teamId];
    const mine = named && men.find((p) => p.id === named);
    if (mine) return mine;
    const star = new Set([d.WR[0], d.WR[1], d.RB[0], d.CB[0], d.TE[0]].filter(Boolean).map((p) => p.id));
    return men.find((p) => !star.has(p.id)) || men[0] || null;
  }
  function setReturner(teamId, pid) { (L.ret = L.ret || {})[teamId] = pid; }

  function teamRating(teamId, d = depth(teamId)) {
    const top = (pos, n) => U.avg(d[pos].slice(0, n).map((p) => p.ovr));
    const off = top('QB', 1) * 0.35 + top('RB', 1) * 0.1 + top('WR', 3) * 0.2 + top('TE', 1) * 0.07 + top('OL', 5) * 0.28;
    const def = top('DL', 4) * 0.35 + top('LB', 3) * 0.3 + top('CB', 2) * 0.2 + top('S', 2) * 0.15;
    const ovr = off * 0.5 + def * 0.42 + U.avg([top('K', 1), top('P', 1)]) * 0.08;
    return { off: Math.round(off), def: Math.round(def), ovr: Math.round(ovr), raw: { off, def, ovr } };
  }
  const startAvg = (d, pos) => U.avg(d[pos].slice(0, DATA.positions[pos].start).map((p) => p.ovr));
  // every position of a team against the league, weakest first
  function posReport(tid) {
    const ds = L.teams.map((t) => ({ t: t.id, d: depth(t.id) })), mine = ds.find((x) => x.t === tid).d;
    return DATA.posOrder.map((pos) => {
      const me = startAvg(mine, pos), all = ds.map((x) => startAvg(x.d, pos)), avg = U.avg(all);
      return { pos, me, avg, gap: avg - me, rank: 1 + all.filter((v) => v > me).length, have: mine[pos].length, men: mine[pos].slice(0, DATA.positions[pos].start) };
    }).sort((a, b) => b.gap - a.gap);
  }
  // How a team's ratings would change if it gave up and got these assets. New men slot into the depth chart where
  // movePlayer() would put them. Draft picks don't change anything until they are used.
  function tradeImpact(tid, lose, gain) {
    const was = depth(tid), now = {}, men = (ks) => ks.filter((k) => k[0] === 'p').map((k) => L.players[k.slice(1)]);
    const out = new Set(men(lose).map((p) => p.id));
    for (const pos of DATA.posOrder) now[pos] = was[pos].filter((p) => !out.has(p.id));
    for (const p of men(gain)) { const a = now[p.pos], i = a.findIndex((q) => q.ovr < p.ovr); a.splice(i < 0 ? a.length : i, 0, p); }
    const pos = DATA.posOrder.map((q) => ({ pos: q, was: startAvg(was, q), now: startAvg(now, q) })).filter((x) => Math.abs(x.now - x.was) > 0.04);
    return { was: teamRating(tid, was).raw, now: teamRating(tid, now).raw, pos };
  }

  function stars(ovr) {
    if (ovr >= 90) return 5; if (ovr >= 85) return 4.5; if (ovr >= 80) return 4; if (ovr >= 75) return 3.5;
    if (ovr >= 70) return 3; if (ovr >= 65) return 2.5; if (ovr >= 60) return 2; if (ovr >= 55) return 1.5; return 1;
  }
  function potGrade(p) {
    const d = p.pot;
    if (d >= 88) return 'A+'; if (d >= 82) return 'A'; if (d >= 77) return 'B+'; if (d >= 72) return 'B';
    if (d >= 67) return 'C+'; if (d >= 62) return 'C'; return 'D';
  }

  // ---------------------------------------------------------------- new league
  // The players are made before a team is picked, so the picker can show how good every team is. Starting the
  // league takes exactly these players. L is only borrowed here: a franchise that is still loaded isn't touched.
  let fresh = null;
  function preview() {
    const was = L;
    try { fresh = build(); return L.teams.map((t) => teamRating(t.id).ovr); } finally { L = was; }
  }
  function build() {
    L = {
      v: 2, schedV: 2, created: Date.now(), settings: { qlen: 2, qlenV: 3, diff: 'normal', defense: 'play', passV: 1, season: 17 }, pb: null, pbHist: [],
      user: 0, coach: { name: 'Coach', w: 0, l: 0, t: 0, pw: 0, pl: 0, titles: [] },
      year: DATA.startYear, phase: 'regular', week: 0,
      teams: DATA.teams.map((t, i) => ({ id: i, ...t, hist: [] })),
      players: {}, nextPid: 1, nextGid: 1,
      schedule: [], po: null, champs: [], awards: {}, news: [], draft: null, draftClass: [], depthOverride: {},
      lastResult: null,
    };
    // nobody has finished anywhere yet, so the first year's order in each division is drawn
    U.shuffle(L.teams.slice()).forEach((t, i, all) => { if (t.div) t.place = 1 + all.slice(0, i).filter((o) => o.conf === t.conf && o.div === t.div).length; });
    for (const t of L.teams) {
      const strength = U.gauss(0, 2.5);
      for (const pos of DATA.posOrder) {
        const info = DATA.positions[pos];
        for (let i = 0; i < info.roster; i++) {
          const starter = i < info.start;
          let q = starter ? U.gauss(72 + strength, 6) : U.gauss(59 + strength / 2, 5);
          if (starter && i === 0 && U.chance(0.12)) q += U.rand(6, 14); // franchise star
          q = Math.round(U.clamp(q, 44, 95));
          const age = starter ? Math.round(U.clamp(U.gauss(27, 3), 22, 34)) : Math.round(U.clamp(U.gauss(25, 2.5), 22, 31));
          const exp = Math.max(0, age - 22 - (U.chance(0.3) ? 1 : 0));
          const p = createPlayer(pos, q, age, { exp });
          p.col = genCollege(pos, q + U.randInt(-4, 4), DATA.startYear - 1 - exp);
          p.dr = { y: DATA.startYear, fnd: true };
          p.team = t.id;
          assignNumber(p, t.id);
        }
      }
    }
    // a few free agents to sign
    for (let i = 0; i < L.teams.length * 2.5; i++) {
      const pos = U.pick(DATA.posOrder);
      const age = U.randInt(23, 31);
      const q = Math.round(U.clamp(U.gauss(55, 5), 42, 68));
      const p = createPlayer(pos, q, age, { exp: Math.max(0, age - 23), st: 'FA' });
      p.col = genCollege(pos, q, DATA.startYear - 1 - p.exp);
      p.dr = { y: DATA.startYear - p.exp, und: true };
      p.fy = 0;
    }
    return L;
  }
  function newLeague(userTeamId, coachName, season) {
    L = fresh || build(); fresh = null;
    L.created = Date.now(); L.user = userTeamId; L.coach.name = coachName || 'Coach';
    if (SEASON_LENGTHS.includes(season)) L.settings.season = season;
    L.schedule = genSchedule();
    setLen();
    genDraftClass();
    news(`Welcome to the inaugural ${DATA.startYear} ${DATA.leagueAbbr} season! ${coachName} takes over the ${teamName(userTeamId)}.`);
    save();
    return L;
  }

  function teamName(id, full) { const t = L.teams[id]; return full ? `${t.city} ${t.name}` : t.name; }

  function news(text) {
    L.news.unshift({ y: L.year, w: L.week, text });
    if (L.news.length > 80) L.news.length = 80;
  }

  // ---------------------------------------------------------------- schedule
  function roundRobin(ids) {
    const arr = ids.slice();
    const rounds = [];
    for (let r = 0; r < arr.length - 1; r++) {
      const pairs = [];
      for (let i = 0; i < arr.length / 2; i++) {
        const a = arr[i], b = arr[arr.length - 1 - i];
        pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(pairs);
      arr.splice(1, 0, arr.pop());
    }
    return rounds;
  }
  // Leagues with 8 teams in a conference: every rival once, then the other conference; in 16 games that is all 15 other
  // teams plus one rematch with a rival. Older leagues with 6 play every rival twice (home and away) in 12 games or more.
  function genSchedule() {
    const N = seasonLen(), toGames = (wk, w) => wk.map(([h, a]) => ({ id: L.nextGid++, w, h, a, hs: 0, as: 0, done: false }));
    if (hasDivs()) {
      // some draws leave a team with a long run of home or away games: draw again, and keep the best
      let best = null, bl = 99;
      for (let i = 0; i < 5 && bl > 4; i++) { const wks = divSchedule(N), l = longestRun(wks); if (l < bl) { bl = l; best = wks; } }
      return best.map(toGames);
    }
    const W = U.shuffle(L.teams.filter((t) => t.conf === 'WFC').map((t) => t.id));
    const E = U.shuffle(L.teams.filter((t) => t.conf === 'EFC').map((t) => t.id));
    const n = W.length, twice = n < 8 && N >= 12;
    const rw = roundRobin(W), re = roundRobin(E), inConf = rw.map((x, r) => [...x, ...re[r]]), back = (rd) => rd.map(([a, b]) => [b, a]), rounds = [];
    for (const rd of inConf) { rounds.push(rd); if (twice) rounds.push(back(rd)); }
    for (let w = 0; w < n && rounds.length < N; w++) rounds.push(W.map((a, i) => (w % 2 ? [a, E[(i + w) % n]] : [E[(i + w) % n], a])));
    if (!twice) {
      // the rematch swaps home and away, so those two weeks are even already and the others have to balance
      const again = rounds.length < N ? rounds.shift() : null;
      evenHomes(rounds, rounds.length / 2);
      if (again) rounds.push(again, back(again));
    }
    return spread(rounds, 0, Math.random).map(toGames);
  }
  function longestRun(weeks) {
    const run = {};
    let max = 0;
    for (const wk of weeks) for (const g of wk) g.forEach((t, side) => { run[t] = run[t] && run[t][0] === side ? [side, run[t][1] + 1] : [side, 1]; max = Math.max(max, run[t][1]); });
    return max;
  }
  // 32 teams, the NFL's way. Everyone plays his division twice and one other division of his conference (a different one
  // each year). Longer seasons add a division of the other conference and the teams that finished in the same place last
  // year. Every step below is a full week of 16 games, so home and away come out even (9 and 8 in a 17-game season).
  function divSchedule(N) {
    const y = L.year - DATA.startYear, rounds = [], back = (rd) => rd.map(([a, b]) => [b, a]);
    const D = ['WFC', 'EFC'].map((c) => DATA.divisions.map((d) => L.teams.filter((t) => t.conf === c && t.div === d).sort((a, b) => a.place - b.place).map((t) => t.id)));
    const all = [...D[0], ...D[1]], rr = all.map((d) => roundRobin(U.shuffle(d.slice())));
    for (let r = 0; r < 3; r++) { const rd = rr.flatMap((x) => x[r]); rounds.push(rd, back(rd)); }
    const last = rounds.length - 1;
    // division a against division b: four weeks, two at home and two away
    const meet = (pairs, weeks, flip) => {
      for (let r = 0; r < weeks; r++) rounds.push(pairs.flatMap(([a, b]) => a.map((t, i) => ((r + flip) % 2 ? [b[(i + r) % 4], t] : [t, b[(i + r) % 4]]))));
    };
    const PAIRS = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]][y % 3], other = (i, k) => D[1][(i + y + k) % 4];
    meet(D.flatMap((c) => [[c[PAIRS[0]], c[PAIRS[1]]], [c[PAIRS[2]], c[PAIRS[3]]]]), 4, Math.floor(y / 3) % 2);
    if (N >= 12) meet(D[0].map((d, i) => [d, other(i, 0)]), N === 12 ? 2 : 4, Math.floor(y / 4) % 2);
    if (N >= 16) {
      const same = (a, b) => a.map((t, i) => [t, b[i]]), [A, B, C2, D2] = PAIRS;
      rounds.push(D.flatMap((c) => [...same(c[A], c[C2]), ...same(c[B], c[D2])]), D.flatMap((c) => [...same(c[D2], c[A]), ...same(c[C2], c[B])]));
    }
    if (N === 17) { const rd = D[0].flatMap((d, i) => d.map((t, k) => [t, other(i, 2)[k]])); rounds.push(y % 2 ? back(rd) : rd); }
    // Byes in weeks 5 to 12, four teams a week: two games leave each of eight weeks and together they fill one new week.
    const place = rounds.map((_, i) => (i === last ? 2 : 0)); // the season ends with division games
    for (let t = 0; N >= 16 && t < 500 && rounds.length === N; t++) {
      const from = U.shuffle([...rounds.keys()].filter((i) => i !== last)).slice(0, 8), used = new Set(), took = [];
      let tries = 0;
      const fill = (k) => {
        if (k === 16) return true;
        if (++tries > 300) return false; // a dead end: start again with other weeks
        for (const g of U.shuffle(rounds[from[k >> 1]].slice())) {
          if (used.has(g[0]) || used.has(g[1])) continue;
          used.add(g[0]).add(g[1]); took.push(g);
          if (fill(k + 1)) return true;
          used.delete(g[0]); used.delete(g[1]); took.pop();
        }
        return false;
      };
      if (fill(0)) {
        for (const i of from) { rounds[i] = rounds[i].filter((g) => !took.includes(g)); place[i] = 1; }
        rounds.push(took); place.push(0);
      }
    }
    // line the weeks up so each kind is where it belongs; spread() then only trades weeks of the same kind
    const kind = (k) => U.shuffle([...rounds.keys()].filter((i) => place[i] === k)), full = kind(0), byes = kind(1);
    const order = [...(byes.length ? full.splice(0, 4) : []), ...byes, ...full, last];
    return spread(order.map((i) => rounds[i]), 0, Math.random, order.map((i) => place[i]));
  }
  // swap home and away until everyone has the same number of home games
  function evenHomes(rounds, want) {
    const home = {}, all = rounds.flat();
    for (const g of all) { home[g[0]] = (home[g[0]] || 0) + 1; home[g[1]] = home[g[1]] || 0; }
    for (let i = 0; i < 20000 && Object.values(home).some((n) => n !== want); i++) {
      const g = U.pick(all);
      if (home[g[0]] > home[g[1]] || (home[g[0]] === home[g[1]] && home[g[0]] !== want)) { home[g[0]]--; home[g[1]]++; g.reverse(); }
    }
  }
  // Put the weeks in the order that keeps rematches farthest apart and avoids long runs of home or away games.
  // The first `fixed` weeks stay where they are. A week is a list of [home, away].
  // With `kind`, only weeks of the same kind trade places.
  function spread(weeks, fixed, rnd, kind) {
    const n = weeks.length, pair = ([a, b]) => (a < b ? a * 100 + b : b * 100 + a);
    const score = (order) => {
      const last = {}, run = {};
      let gap = 99, streak = 0, over = 0;
      order.forEach((k, w) => {
        for (const g of weeks[k]) {
          const id = pair(g);
          if (last[id] !== undefined && w >= fixed) gap = Math.min(gap, w - last[id]);
          last[id] = w;
          g.forEach((t, side) => { const r = run[t]; run[t] = r && r.side === side ? { side, n: r.n + 1 } : { side, n: 1 }; if (w >= fixed) { streak = Math.max(streak, run[t].n); if (run[t].n > 3) over++; } });
        }
      });
      return Math.min(gap, 5) * 10 - Math.max(0, streak - 3) * 6 - (kind ? over * 2 : 0);
    };
    let best = null, bs = -1e9;
    for (let t = 0; t < (kind ? 3 : 12); t++) {
      const ord = [...Array(n).keys()];
      for (let i = n - 1; i > fixed; i--) { const j = fixed + Math.floor(rnd() * (i - fixed + 1)); if (!kind || kind[ord[i]] === kind[ord[j]]) [ord[i], ord[j]] = [ord[j], ord[i]]; }
      let sc = score(ord);
      for (let i = 0; i < (kind ? 900 : 400) && n - fixed > 1; i++) {
        const a = fixed + Math.floor(rnd() * (n - fixed)), b = fixed + Math.floor(rnd() * (n - fixed));
        if (kind && (a === b || kind[ord[a]] !== kind[ord[b]])) continue;
        [ord[a], ord[b]] = [ord[b], ord[a]];
        const s2 = score(ord);
        if (s2 >= sc) sc = s2; else [ord[a], ord[b]] = [ord[b], ord[a]];
      }
      if (sc > bs) { bs = sc; best = ord; }
    }
    return best.map((k) => weeks[k]);
  }
  // a season already under way in an older save: re-order the weeks nobody has played yet
  function respread(o) {
    const sch = o.schedule;
    if (o.phase !== 'regular' || !sch.length) return;
    let fixed = 0;
    sch.forEach((wk, i) => { if (wk.some((g) => g.done || (o.live && o.live.gid === g.id))) fixed = i + 1; });
    fixed = Math.max(fixed, o.week);
    let seed = (o.created || 1) % 233280; // the same answer every time the save is opened
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const from = sch.map((wk) => wk.map((g) => Object.assign([g.h, g.a], { g })));
    o.schedule = spread(from, fixed, rnd).map((wk, w) => wk.map((x) => { x.g.w = w; return x.g; }));
  }
  const seasonStarted = () => L.phase !== 'regular' || L.week > 0 || !!L.live || L.schedule.some((wk) => wk.some((g) => g.done));
  // A new length starts with the next season, or right away if nobody has played yet.
  function setSeasonLength(n) {
    L.settings.season = n;
    if (!seasonStarted()) { L.schedule = genSchedule(); setLen(); }
    save();
  }
  const setLen = () => { (L.lens = L.lens || {})[L.year] = gamesNow(); };

  // ---------------------------------------------------------------- standings
  function standings(year) {
    const rec = {};
    for (const t of L.teams) rec[t.id] = { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, cw: 0, cl: 0, ct: 0, dw: 0, dl: 0, dt: 0, strk: '', last: [] };
    if (year === undefined || year === L.year) {
      for (const wk of L.schedule) for (const g of wk) {
        if (!g.done) continue;
        const H = rec[g.h], A = rec[g.a];
        H.pf += g.hs; H.pa += g.as; A.pf += g.as; A.pa += g.hs;
        const conf = L.teams[g.h].conf === L.teams[g.a].conf, div = conf && !!L.teams[g.h].div && L.teams[g.h].div === L.teams[g.a].div;
        if (div) { const d = g.hs - g.as; H[d > 0 ? 'dw' : d < 0 ? 'dl' : 'dt']++; A[d < 0 ? 'dw' : d > 0 ? 'dl' : 'dt']++; }
        if (g.hs > g.as) { H.w++; A.l++; if (conf) { H.cw++; A.cl++; } H.last.push('W'); A.last.push('L'); }
        else if (g.hs < g.as) { A.w++; H.l++; if (conf) { A.cw++; H.cl++; } H.last.push('L'); A.last.push('W'); }
        else { H.t++; A.t++; if (conf) { H.ct++; A.ct++; } H.last.push('T'); A.last.push('T'); }
      }
    }
    for (const id in rec) {
      const r = rec[id];
      r.pct = r.w + r.l + r.t ? (r.w + r.t * 0.5) / (r.w + r.l + r.t) : 0;
      r.cpct = r.cw + r.cl + r.ct ? (r.cw + r.ct * 0.5) / (r.cw + r.cl + r.ct) : 0;
      let n = 0; const lastR = r.last[r.last.length - 1];
      for (let i = r.last.length - 1; i >= 0 && r.last[i] === lastR; i--) n++;
      r.strk = lastR ? lastR + n : '-';
    }
    return rec;
  }
  // ---- NFL tiebreakers. Division: head-to-head, division record, common opponents, conference record, strength of victory,
  // point difference. Wild card and seeding: head-to-head (only if one team beat, or lost to, all the others), conference
  // record, common opponents (at least four games), strength of victory, point difference.
  function played() {
    const by = {};
    for (const t of L.teams) by[t.id] = [];
    for (const wk of L.schedule) for (const g of wk) if (g.done) {
      const h = g.hs > g.as ? 1 : g.hs < g.as ? 0 : 0.5;
      by[g.h].push([g.a, h]); by[g.a].push([g.h, 1 - h]);
    }
    return by;
  }
  function breakTie(ids, rec, by, wild) {
    const pct = (l) => (l.length ? l.reduce((n, g) => n + g[1], 0) / l.length : 0);
    const steps = [
      (id, grp) => {
        const l = by[id].filter((g) => grp.includes(g[0]));
        if (!wild || grp.length === 2) return l.length ? pct(l) : 0.5;
        const met = grp.every((o) => o === id || l.some((g) => g[0] === o));
        return met && l.every((g) => g[1] === 1) ? 1 : met && l.every((g) => g[1] === 0) ? 0 : 0.5;
      },
      (id) => (wild ? rec[id].cpct : (rec[id].dw + rec[id].dt / 2) / Math.max(1, rec[id].dw + rec[id].dl + rec[id].dt)),
      (id, grp) => {
        const both = (o) => grp.every((q) => by[q].some((g) => g[0] === o)), of = (q) => by[q].filter((g) => both(g[0]));
        return wild && grp.some((q) => of(q).length < 4) ? 0 : pct(of(id));
      },
      (id) => (wild ? 0 : rec[id].cpct),
      (id) => { const w = by[id].filter((g) => g[1] === 1); return w.length ? w.reduce((n, g) => n + rec[g[0]].pct, 0) / w.length : 0; },
      (id) => rec[id].pf - rec[id].pa,
      (id) => rec[id].pf,
      (id) => -id,
    ];
    let grp = ids;
    for (let i = 0; i < steps.length && grp.length > 1; i++) {
      const v = grp.map((id) => steps[i](id, grp)), top = Math.max(...v), left = grp.filter((_, k) => v[k] > top - 1e-9);
      if (left.length < grp.length) { grp = left; i = -1; } // someone is out: the others start over
    }
    return grp[0];
  }
  // best to worst. When teams of one division are tied for a wild card, only the best of them is compared with the others.
  function rankTeams(ids, rec, by, wild, divs) {
    const left = ids.slice(), out = [];
    while (left.length) {
      const top = Math.max(...left.map((id) => rec[id].pct));
      let tied = left.filter((id) => rec[id].pct > top - 1e-9);
      if (wild && tied.length > 1) { const first = {}; for (const id of divs) if (tied.includes(id) && first[L.teams[id].div] === undefined) first[L.teams[id].div] = id; tied = Object.values(first); }
      const id = tied.length > 1 ? breakTie(tied, rec, by, wild) : tied[0];
      out.push(id); left.splice(left.indexOf(id), 1);
    }
    return out;
  }
  // each conference: its four divisions from first to last, and everybody in playoff order (division winners first)
  function divStandings(conf) {
    const rec = standings(), by = played(), divs = {};
    for (const d of DATA.divisions) divs[d] = rankTeams(L.teams.filter((t) => t.conf === conf && t.div === d).map((t) => t.id), rec, by, false);
    const flat = Object.values(divs).flat(), wins = DATA.divisions.map((d) => divs[d][0]), rest = flat.filter((id) => !wins.includes(id));
    const seed = [...rankTeams(wins, rec, by, true, flat), ...rankTeams(rest, rec, by, true, flat)];
    for (const id of wins) rec[id].first = true;
    return { divs: Object.fromEntries(DATA.divisions.map((d) => [d, divs[d].map((id) => rec[id])])), seeds: seed.map((id) => rec[id]) };
  }
  function confStandings(conf) {
    if (hasDivs()) return divStandings(conf).seeds;
    const rec = standings();
    return L.teams.filter((t) => t.conf === conf).map((t) => rec[t.id])
      .sort((a, b) => b.pct - a.pct || b.cpct - a.cpct || (b.pf - b.pa) - (a.pf - a.pa) || b.pf - a.pf);
  }

  // ---------------------------------------------------------------- applying games
  function starterIds(teamId) {
    const d = depth(teamId);
    const ids = [];
    for (const pos of DATA.posOrder) d[pos].filter((p) => !p.inj).slice(0, DATA.positions[pos].start).forEach((p) => ids.push(p.id));
    return ids;
  }

  // m is a Sim match object (see sim.js)
  function recordGame(g, m, playoff) {
    endLive(g);
    g.hs = m.score[g.h]; g.as = m.score[g.a]; g.done = true; g.ot = m.quarter > 4;
    g.q = m.qs; g.box = m.box; g.log = m.scoring; g.pen = m.pen;
    const year = L.year;
    const key = playoff ? 'ps' : 's';
    const touched = new Set();
    for (const tid of [g.h, g.a]) {
      for (const pid of starterIds(tid)) touched.add(+pid);
    }
    for (const pid in m.box) {
      touched.add(+pid);
      const bp = L.players[pid];
      if (bp) m.box[pid].t = bp.team;
    }
    for (const pid of touched) {
      const p = L.players[pid];
      if (!p) continue;
      const bucket = p[key];
      const line = bucket[year] || (bucket[year] = { t: p.team });
      // he changed teams during the season: from here on, keep what he did for each team apart as well
      if (line.gp && line.t !== p.team && !line.by) line.by = { [line.t]: { ...line } };
      line.t = p.team;
      line.gp = (line.gp || 0) + 1;
      if (m.box[pid]) addLine(line, m.box[pid]);
      if (line.by) {
        const q = line.by[p.team] || (line.by[p.team] = { t: p.team });
        q.gp = (q.gp || 0) + 1;
        if (m.box[pid]) addLine(q, m.box[pid]);
      }
    }
    for (const pid in m.inj || {}) {
      const p = L.players[pid], h = m.inj[pid];
      if (!p || !h.w) continue;
      p.inj = { n: h.n, w: h.w, f: 1 }; // f: happened this week, so the count starts with the next game
      if (p.team === L.user || p.ovr >= 86) news(`${teamName(p.team)} ${p.pos} ${p.fn} ${p.ln} is out ${h.w} week${h.w > 1 ? 's' : ''} (${h.n.toLowerCase()}).`);
    }
    Feats.book(L.gr || (L.gr = { n: 0 }), m.box, year);
    if (g.h === L.user || g.a === L.user) {
      const us = g.h === L.user ? g.hs : g.as, them = g.h === L.user ? g.as : g.hs;
      const c = L.coach;
      if (playoff) { if (us > them) c.pw++; else c.pl++; }
      else if (us > them) c.w++; else if (us < them) c.l++; else c.t++;
      L.lastResult = { gid: g.id, playoff: !!playoff };
    }
  }

  function findGame(gid) {
    if (L.pb && L.pb.game && L.pb.game.id === gid) return { g: L.pb.game, playoff: true, probowl: true };
    for (const wk of L.schedule) for (const g of wk) if (g.id === gid) return { g, playoff: false };
    if (L.po) for (const rd of L.po.rounds) for (const g of rd) if (g.id === gid) return { g, playoff: true };
    return null;
  }

  // ---------------------------------------------------------------- season flow
  function currentGames() {
    if (L.phase === 'regular') return L.schedule[L.week] || [];
    if (L.phase === 'playoffs') return L.po.rounds[L.po.round] || [];
    return [];
  }
  function userGame() {
    return currentGames().find((g) => !g.done && (g.h === L.user || g.a === L.user)) || null;
  }

  function simRemainingCurrent() {
    const playoff = L.phase === 'playoffs';
    for (const g of currentGames()) {
      if (g.done) continue;
      const m = Sim.simGame(g.h, g.a, { playoff });
      recordGame(g, m, playoff);
    }
    advance();
  }

  // a week goes by: injured players are one game closer to coming back
  function heal() {
    for (const id in L.players) {
      const p = L.players[id];
      if (!p.inj) continue;
      if (p.inj.f) delete p.inj.f; else p.inj.w--;
      if (p.inj.w > 0) continue;
      delete p.inj;
      if (p.team === L.user) news(`${p.pos} ${p.fn} ${p.ln} is healthy again.`);
    }
  }
  function advance() {
    heal();
    if (L.phase === 'regular') {
      L.week++;
      if (L.week >= weeksNow()) startPlayoffs();
      else {
        if (U.chance(0.45)) cpuTrade();
        if (U.chance(0.5)) findOffers(U.chance(0.2) ? 2 : 1);
        if (L.week === deadline() - 1) news(`The trade deadline is after this week's games.`);
        if (L.week === deadline()) news('The trade deadline has passed. Trades open again before the draft.');
      }
    } else if (L.phase === 'playoffs') {
      advancePlayoffs();
    }
    save();
  }

  function simToEndOfRegular() {
    while (L.phase === 'regular') simRemainingCurrent();
  }

  // 7 teams from a conference of 16, 4 from one of 8, 3 from one of 6. With an odd number the #1 seed has a bye.
  const poTeams = () => (L.teams.length >= 32 ? 7 : L.teams.length >= 16 ? 4 : 3);
  function seeds(conf) { return confStandings(conf).slice(0, poTeams()).map((r) => r.id); }

  function startPlayoffs() {
    L.phase = 'playoffs';
    const sW = seeds('WFC'), sE = seeds('EFC'), n = sW.length;
    L.po = {
      seeds: { WFC: sW, EFC: sE }, round: 0,
      names: [...(n === 7 ? ['Wild Card Round', 'Divisional Round'] : [n === 4 ? 'Conference Semifinals' : 'Wild Card Round']), 'Conference Championships', DATA.bowlName],
      rounds: [[...pairUp('WFC', sW), ...pairUp('EFC', sE)]],
    };
    const inP = [...sW, ...sE].includes(L.user), dw = hasDivs() && [sW, sE].some((x) => x.slice(0, 4).includes(L.user));
    selectProBowl();
    news(`The ${L.year} regular season is over. Playoff seeds — WFC: ${sW.map((i) => teamName(i)).join(', ')} | EFC: ${sE.map((i) => teamName(i)).join(', ')}.`);
    if (L.user !== null) news(inP ? `The ${teamName(L.user)} ${dw ? `win the ${L.teams[L.user].conf} ${L.teams[L.user].div} and ` : ''}are headed to the playoffs!` : `The ${teamName(L.user)} missed the playoffs.`);
  }
  function mkGame(h, a, w, label) { return { id: L.nextGid++, w, h, a, hs: 0, as: 0, done: false, label }; }
  function winner(g) { return g.hs > g.as ? g.h : g.a; }
  function loser(g) { return g.hs > g.as ? g.a : g.h; }
  // the teams still alive in a conference, best seed first: the best plays the worst, at home. An odd one out has a bye.
  function pairUp(conf, alive) {
    const n = alive.length, play = n % 2 ? alive.slice(1) : alive, k = play.length, all = poTeams();
    const label = n === 2 ? 'Championship' : n % 2 ? 'Wild Card' : all === 7 ? 'Divisional Round' : 'Semifinal';
    return play.slice(0, k / 2).map((t, i) => mkGame(t, play[k - 1 - i], weeksNow() + (L.po ? L.po.rounds.length : 0), `${conf} ${label}`));
  }

  function advancePlayoffs() {
    const po = L.po, rd = po.rounds[po.round];
    if (rd.some((g) => !g.done)) return;
    if (rd.length === 1) return endSeason();
    const out = new Set(po.rounds.flat().map(loser)), left = (c) => po.seeds[c].filter((t) => !out.has(t)), lW = left('WFC'), lE = left('EFC');
    if (lW.length > 1) po.rounds.push([...pairUp('WFC', lW), ...pairUp('EFC', lE)]);
    else {
      const [cW] = lW, [cE] = lE, st = standings(), [h, a] = st[cW].pct >= st[cE].pct ? [cW, cE] : [cE, cW];
      news(`The ${teamName(cW)} (WFC) and ${teamName(cE)} (EFC) will meet in the ${L.year} ${DATA.bowlName}!`);
      po.rounds.push([mkGame(h, a, weeksNow() + po.rounds.length, DATA.bowlName)]);
    }
    po.round++;
  }

  // ---------------------------------------------------------------- end of season: awards, rings, history
  function offScore(s) {
    return (s.py || 0) / 20 + (s.ptd || 0) * 4 - (s.pint || 0) * 3 + (s.ry || 0) / 11 + (s.rtd || 0) * 6 + (s.rcy || 0) / 11 + (s.rctd || 0) * 6 - (s.fum || 0) * 3 + (s.kry || 0) / 40 + (s.pry || 0) / 25 + ((s.krtd || 0) + (s.prtd || 0)) * 6;
  }
  function defScore(s) { return (s.tkl || 0) * 1 + (s.sck || 0) * 5 + (s.dint || 0) * 6 + (s.pd || 0) * 1.5 + (s.ff || 0) * 4 + (s.dtd || 0) * 6; }

  function endSeason() {
    const y = L.year;
    const bowl = L.po.rounds[L.po.rounds.length - 1][0];
    const champ = winner(bowl), ru = loser(bowl);
    const st = standings();
    const aw = {};
    const seasonLines = [];
    for (const id in L.players) {
      const p = L.players[id];
      const s = p.s[y];
      if (s && s.gp) seasonLines.push({ p, s });
    }
    const best = (list, fn) => { let b = null, bv = -1e9; for (const it of list) { const v = fn(it); if (v > bv) { bv = v; b = it; } } return b; };
    const isO = (p) => DATA.positions[p.pos].side === 'O';
    const isD = (p) => DATA.positions[p.pos].side === 'D';
    const mvp = best(seasonLines.filter((x) => isO(x.p)), (x) => offScore(x.s) * (x.p.pos === 'QB' ? 1.15 : 0.95) + (st[x.s.t] ? st[x.s.t].w * 4 : 0));
    const opoy = best(seasonLines.filter((x) => isO(x.p) && (!mvp || x.p !== mvp.p)), (x) => offScore(x.s) * (x.p.pos === 'QB' ? 0.9 : 1.15));
    const dpoy = best(seasonLines.filter((x) => isD(x.p)), (x) => defScore(x.s));
    const rookies = seasonLines.filter((x) => x.p.exp === 0 || (x.p.dr && x.p.dr.y === y && !x.p.dr.fnd));
    const oroy = best(rookies.filter((x) => isO(x.p)), (x) => offScore(x.s) + x.p.ovr / 10);
    const droy = best(rookies.filter((x) => isD(x.p)), (x) => defScore(x.s) + x.p.ovr / 10);
    const roy = best(rookies.filter((x) => isO(x.p) || isD(x.p)), (x) => Math.max(isO(x.p) ? offScore(x.s) : 0, isD(x.p) ? defScore(x.s) * 1.15 : 0) + x.p.ovr / 10);
    const give = (x, name, key) => { if (!x) return; x.p.aw.push({ y, n: name }); aw[key] = x.p.id; };
    give(mvp, AW.MVP, 'MVP');
    give(opoy, AW.OPOY, 'OPOY');
    give(dpoy, AW.DPOY, 'DPOY');
    give(roy, AW.ROY, 'ROY');
    give(oroy, AW.OROY, 'OROY');
    give(droy, AW.DROY, 'DROY');
    // Bowl MVP: best performer on the winning side
    let bmvp = null, bv = -1;
    for (const pid in bowl.box || {}) {
      const p = L.players[pid];
      if (!p || p.team !== champ) continue;
      const s = bowl.box[pid];
      const v = offScore(s) + defScore(s) * 1.3 + ((s.fgm || 0) * 3);
      if (v > bv) { bv = v; bmvp = p; }
    }
    if (bmvp) { bmvp.aw.push({ y, n: AW.BMVP }); aw.BMVP = bmvp.id; }
    // All-Pro teams: a full starting lineup, first and second team
    aw.AP1 = []; aw.AP2 = [];
    for (const pos of DATA.posOrder) {
      const n = DATA.positions[pos].start;
      const ranked = seasonLines.filter((x) => x.p.pos === pos).sort((a, b) => selScore(b.p, b.s) - selScore(a.p, a.s));
      ranked.slice(0, n).forEach((x) => { x.p.aw.push({ y, n: AW.AP1 }); aw.AP1.push(x.p.id); });
      ranked.slice(n, n * 2).forEach((x) => { x.p.aw.push({ y, n: AW.AP2 }); aw.AP2.push(x.p.id); });
    }
    L.awards[y] = aw;
    // Rings
    for (const p of roster(champ)) p.rings.push(y);
    // Team history
    const po = L.po;
    for (const t of L.teams) {
      const r = st[t.id];
      let res = 'Missed Playoffs';
      if (t.id === champ) res = `${DATA.bowlName} Champion`;
      else if (t.id === ru) res = `Lost ${DATA.bowlName}`;
      else { const g = po.rounds.flat().find((x) => loser(x) === t.id); if (g) res = 'Lost ' + g.label.slice(4).replace('Championship', 'Conf. Championship'); }
      t.hist.push({ y, w: r.w, l: r.l, t: r.t, pf: r.pf, pa: r.pa, res });
    }
    if (hasDivs()) for (const c of ['WFC', 'EFC']) for (const list of Object.values(divStandings(c).divs)) list.forEach((r, i) => {
      const t = L.teams[r.id];
      t.place = i + 1; // decides part of next year's schedule
      t.hist[t.hist.length - 1].pl = i + 1;
    });
    L.champs.push({ y, t: champ, ru, score: `${Math.max(bowl.hs, bowl.as)}-${Math.min(bowl.hs, bowl.as)}`, mvp: aw.BMVP || null });
    if (champ === L.user) L.coach.titles.push(y);
    news(`🏆 The ${teamName(champ, true)} win the ${y} ${DATA.bowlName}, defeating the ${teamName(ru)} ${Math.max(bowl.hs, bowl.as)}-${Math.min(bowl.hs, bowl.as)}!`);
    if (mvp) news(`${mvp.p.fn} ${mvp.p.ln} (${L.teams[mvp.s.t].abbr} ${mvp.p.pos}) is the ${y} ${DATA.leagueAbbr} MVP.`);
    if (!L.pb || L.pb.y !== y) selectProBowl();
    L.phase = 'probowl';
    setupDraft();
    save();
  }

  // ---------------------------------------------------------------- Pro Bowl
  function selScore(p, s) {
    if (p.pos === 'OL') return p.ovr * 2 + (s.gp || 0) * 0.5;
    if (p.pos === 'K') return (s.fgm || 0) * 3 + (s.xpm || 0) + (s.fga ? (s.fgm / s.fga) * 20 : 0) + p.ovr * 0.2;
    if (p.pos === 'P') return (s.pnt ? s.pny / s.pnt : 0) + p.ovr * 0.2;
    return (DATA.positions[p.pos].side === 'D' ? defScore(s) : offScore(s)) + p.ovr * 0.3;
  }

  function selectProBowl() {
    const y = L.year;
    const slots = { QB: 2, RB: 2, WR: 4, TE: 2, OL: 6, DL: 6, LB: 4, CB: 3, S: 3, K: 1, P: 1 };
    const pool = [];
    for (const id in L.players) {
      const p = L.players[id];
      const s = p.s[y];
      if (p.st === 'A' && s && s.gp && s.t !== null && s.t !== undefined) pool.push({ p, s });
    }
    const flip = y % 2 === 0;
    const pb = {
      y, rosters: { PBW: {}, PBE: {} }, done: false,
      game: { id: L.nextGid++, w: 19, h: flip ? 'PBW' : 'PBE', a: flip ? 'PBE' : 'PBW', hs: 0, as: 0, done: false, label: 'Pro Bowl' },
    };
    let mine = 0;
    for (const conf of ['WFC', 'EFC']) {
      const tid = PB_OF[conf];
      for (const pos in slots) {
        const picks = pool.filter((x) => x.p.pos === pos && L.teams[x.s.t].conf === conf)
          .sort((a, b) => selScore(b.p, b.s) - selScore(a.p, a.s)).slice(0, slots[pos]);
        pb.rosters[tid][pos] = picks.map((x) => x.p.id);
        picks.forEach((x) => { x.p.aw.push({ y, n: AW.PB }); if (x.p.team === L.user) mine++; });
      }
    }
    L.pb = pb;
    news(`${y} Pro Bowl rosters are set: the WFC All-Stars will face the EFC All-Stars after the ${DATA.bowlName}.${mine ? ` The ${teamName(L.user)} placed ${mine} player${mine === 1 ? '' : 's'}.` : ''}`);
  }

  function proBowlSide(pid) {
    for (const tid of ['PBW', 'PBE']) for (const pos in L.pb.rosters[tid]) if (L.pb.rosters[tid][pos].includes(+pid)) return tid;
    return null;
  }

  // Pro Bowl stats are kept in the game's box score only (exhibition: they do not count toward season or career totals)
  function recordProBowl(m) {
    const pb = L.pb, g = pb.game, y = pb.y;
    endLive(g);
    g.hs = m.score[g.h]; g.as = m.score[g.a]; g.done = true; g.ot = m.quarter > 4;
    g.q = m.qs; g.box = m.box; g.log = m.scoring; g.pen = m.pen;
    for (const pid in m.box) m.box[pid].t = proBowlSide(pid);
    const win = g.hs > g.as ? g.h : g.a, lose = win === g.h ? g.a : g.h;
    let mvp = null, bv = -1;
    for (const pos in pb.rosters[win]) for (const id of pb.rosters[win][pos]) {
      const p = L.players[id];
      if (!p) continue;
      p.pbRings = p.pbRings || [];
      p.pbRings.push(y);
      const s = m.box[id];
      if (s) { const v = offScore(s) + defScore(s) * 1.3 + (s.fgm || 0) * 3; if (v > bv) { bv = v; mvp = p; } }
    }
    if (mvp) mvp.aw.push({ y, n: AW.PBMVP });
    pb.done = true; pb.win = win; pb.mvp = mvp ? mvp.id : null;
    L.awards[y] = L.awards[y] || {};
    L.awards[y].PBMVP = pb.mvp;
    L.pbHist = L.pbHist || [];
    L.pbHist.push({ y, w: win, score: `${Math.max(g.hs, g.as)}-${Math.min(g.hs, g.as)}`, mvp: pb.mvp, gid: g.id });
    news(`The ${PB_TEAMS[win].name} beat the ${PB_TEAMS[lose].name} ${Math.max(g.hs, g.as)}-${Math.min(g.hs, g.as)} in the ${y} Pro Bowl and earn Pro Bowl rings.${mvp ? ` ${mvp.fn} ${mvp.ln} is the Pro Bowl MVP.` : ''}`);
    L.phase = 'awards';
    save();
  }
  function simProBowl() {
    const g = L.pb.game;
    recordProBowl(Sim.simGame(g.h, g.a, { playoff: true }));
  }

  // ---------------------------------------------------------------- trades
  // Assets are written as 'p<player id>' or 'k<year>-<round>-<team the pick came from>'. L.picks only lists picks
  // that changed hands. The other team judges every offer by the same visible values: there is no luck in it.
  const ROUNDS = 4;
  const pickOwner = (y, r, t) => { const o = L.picks && L.picks[`${y}-${r}-${t}`]; return o === undefined ? t : o; };
  const parsePick = (k) => { const [y, r, t] = k.slice(1).split('-').map(Number); return { y, r, t }; };
  // the next three drafts
  function pickYears() { const a = L.draft && L.draft.done ? L.year + 2 : L.year + 1; return [a, a + 1, a + 2]; }
  // where a pick falls in the draft, once the order is set
  const pickSpot = (y, r, t) => (L.draft && L.draft.year === y ? (r - 1) * L.teams.length + L.draft.orig.indexOf(t) : null);
  function teamPicks(tid) {
    const out = [];
    for (const y of pickYears()) for (let r = 1; r <= ROUNDS; r++) for (const t of L.teams) {
      if (pickOwner(y, r, t.id) !== tid) continue;
      const at = pickSpot(y, r, t.id);
      if (at !== null && at < L.draft.pick) continue; // already used
      out.push({ key: `k${y}-${r}-${t.id}`, y, r, t: t.id, n: at === null ? null : at + 1 });
    }
    return out.sort((a, b) => a.y - b.y || a.r - b.r || (a.n || 0) - (b.n || 0));
  }
  const ROUND_NAME = ['', '1st', '2nd', '3rd', '4th'];
  function assetName(k) {
    if (k[0] === 'p') { const p = L.players[k.slice(1)]; return `${p.pos} ${p.fn} ${p.ln}`; }
    const { y, r, t } = parsePick(k), at = pickSpot(y, r, t);
    return `${y} ${ROUND_NAME[r]}-round pick${at !== null ? ' #' + (at + 1) : ''}${pickOwner(y, r, t) !== t ? ` (from the ${teamName(t)})` : ''}`;
  }
  function owns(tid, k) {
    if (k[0] === 'p') { const p = L.players[k.slice(1)]; return !!p && p.st === 'A' && p.team === tid; }
    return teamPicks(tid).some((x) => x.key === k);
  }
  function tradeClosed() {
    if (L.live) return 'Finish your game in progress before making a trade.';
    if (L.phase === 'playoffs' || L.phase === 'probowl') return 'Trades are closed until the playoffs are over. They open again before the draft.';
    if (L.phase === 'regular' && L.week >= deadline()) return `The trade deadline was after week ${deadline()}. Trades open again before the draft.`;
    return null;
  }
  // the last week with trades: halfway through the season (older leagues have no deadline)
  const deadline = () => (hasDivs() ? Math.ceil(weeksNow() / 2) : Infinity);

  // What a player is worth: overall, how much he can still grow, age and position. Stars are worth far more than depth.
  const POS_W = { QB: 1.6, RB: 0.85, WR: 1.1, TE: 0.8, OL: 0.95, DL: 1.1, LB: 0.95, CB: 1.05, S: 0.9, K: 0.25, P: 0.15 };
  function playerValue(p) {
    const age = p.age - (p.pos === 'K' || p.pos === 'P' ? 4 : 0);
    const grow = age <= 22 ? 0.55 : age <= 24 ? 0.45 : age <= 26 ? 0.3 : 0;
    const x = Math.max(50, p.ovr + (p.pot - p.ovr) * grow);
    const a = age <= 24 ? 1.15 : age <= 27 ? 1.05 : age === 28 ? 0.95 : age === 29 ? 0.85 : Math.max(0.15, 0.7 - (age - 30) * 0.14);
    return 0.5 + 100 * Math.pow((x - 50) / 40, 3) * a * POS_W[p.pos] * (p.inj ? Math.max(0.6, 1 - p.inj.w * 0.05) : 1);
  }
  // worst team first: the best guess at next year's draft order
  function likelyOrder() {
    const st = standings(), k = L.phase === 'regular' ? Math.min(1, L.week / 10) : 0, v = {};
    for (const t of L.teams) v[t.id] = teamRating(t.id).ovr + (st[t.id].pct - 0.5) * 16 * k;
    return L.teams.map((t) => t.id).sort((a, b) => v[a] - v[b]);
  }
  function pickValue(k, order) {
    const { y, r, t } = parsePick(k), at = pickSpot(y, r, t), first = pickYears()[0];
    const slot = at !== null ? at : (r - 1) * L.teams.length + (y === first ? order.indexOf(t) : (L.teams.length - 1) / 2);
    return 50 * Math.exp(-slot * 0.065 * Math.min(1, 16 / L.teams.length)) * Math.pow(0.85, y - first);
  }
  // the offer as the other team sees it
  function evalTrade(tid, give, get, order = likelyOrder(), margin = { easy: 0.97, normal: 1.03, hard: 1.15 }[L.settings.diff || 'normal'] || 1.03) {
    const d = depth(tid), DP = DATA.positions;
    const comes = give.map((k) => {
      if (k[0] === 'k') return pickValue(k, order);
      const p = L.players[k.slice(1)], list = d[p.pos], better = list.filter((q) => q.ovr >= p.ovr).length;
      const fit = better < DP[p.pos].start ? 1.1 : better < DP[p.pos].roster ? 0.85 : 0.6; // starter, backup, or no room for him
      return playerValue(p) * fit;
    }).sort((a, b) => b - a);
    // a pile of small pieces does not add up to a star
    const inn = comes.reduce((n, v, i) => n + v * Math.max(0.3, 1 - i * 0.12), 0);
    const out = get.reduce((n, k) => {
      if (k[0] === 'k') return n + pickValue(k, order);
      const p = L.players[k.slice(1)];
      return n + playerValue(p) * (d[p.pos].indexOf(p) < DP[p.pos].start ? 1.15 : 1) * (p.ovr >= 85 ? 1.1 : 1);
    }, 0);
    const need = out * margin;
    return { inn, need, ratio: need > 0 ? inn / need : inn > 0 ? 9 : 0, ok: inn >= need };
  }
  // rules both teams must meet; returns what is wrong, or null
  function tradeProblem(tid, give, get, me = L.user) {
    const closed = tradeClosed();
    if (closed) return closed;
    if (!give.length || !get.length) return 'Pick at least one player or draft pick from each team.';
    if (tid === me || give.some((k) => !owns(me, k)) || get.some((k) => !owns(tid, k))) return 'Something in this offer has already changed teams.';
    for (const [t, lose, gain] of [[me, give, get], [tid, get, give]]) {
      const cnt = {}, r = roster(t);
      for (const p of r) cnt[p.pos] = (cnt[p.pos] || 0) + 1;
      let n = r.length, dn = 0;
      for (const k of lose) if (k[0] === 'p') { cnt[L.players[k.slice(1)].pos]--; dn--; }
      for (const k of gain) if (k[0] === 'p') { const q = L.players[k.slice(1)].pos; cnt[q] = (cnt[q] || 0) + 1; dn++; }
      n += dn;
      const who = t === L.user ? 'You' : `The ${teamName(t)}`;
      if (dn > 0 && n > DATA.rosterMax) return `${who} would have ${n} players. The limit is ${DATA.rosterMax}.`;
      for (const k of lose) if (k[0] === 'p') { const pos = L.players[k.slice(1)].pos; if (cnt[pos] < DATA.positions[pos].start) return `${who} would not have enough ${pos}s left to field a team.`; }
    }
    return null;
  }
  // what could be added to make the other team say yes: the cheapest single asset, or a few if one is not enough
  function askFor(tid, give, get) {
    const order = likelyOrder(), add = [];
    if (!get.length) return null;
    const mine = [...teamPicks(L.user).map((x) => x.key), ...roster(L.user).map((p) => 'p' + p.id)].filter((k) => !give.includes(k));
    for (let n = 0; n < 4; n++) {
      const tries = mine.filter((k) => !add.includes(k)).map((k) => ({ k, e: evalTrade(tid, [...give, ...add, k], get, order) }));
      const good = tries.filter((x) => x.e.ok && !tradeProblem(tid, [...give, ...add, x.k], get)).sort((a, b) => a.e.inn - b.e.inn)[0];
      if (good) return [...add, good.k];
      const legal = tries.filter((x) => { const q = tradeProblem(tid, [...give, ...add, x.k], get); return !q; }).sort((a, b) => b.e.inn - a.e.inn);
      if (!legal.length) return null;
      add.push(legal[0].k);
    }
    return null;
  }
  function movePlayer(p, to) {
    p.tr = { y: L.year, f: p.team };
    p.team = to;
    if (roster(to).some((q) => q.id !== p.id && q.num === p.num)) assignNumber(p, to);
    // on a depth chart you set by hand, he slots in where his rating belongs
    const ov = L.depthOverride && L.depthOverride[to] && L.depthOverride[to][p.pos];
    if (ov) {
      const list = ov.filter((id) => id !== p.id && L.players[id] && L.players[id].team === to), i = list.findIndex((id) => L.players[id].ovr < p.ovr);
      list.splice(i < 0 ? list.length : i, 0, p.id);
      L.depthOverride[to][p.pos] = list;
    }
  }
  function moveAsset(k, to) {
    if (k[0] === 'p') return movePlayer(L.players[k.slice(1)], to);
    const { y, r, t } = parsePick(k), at = pickSpot(y, r, t);
    L.picks = L.picks || {};
    if (to === t) delete L.picks[k.slice(1)]; else L.picks[k.slice(1)] = to;
    if (at !== null) L.draft.order[at] = to;
  }
  // returns null when the trade is done, or the reason it is not
  function makeTrade(tid, give, get) {
    const bad = tradeProblem(tid, give, get);
    if (bad) return bad;
    if (!evalTrade(tid, give, get).ok) return `The ${teamName(tid)} turn it down.`;
    swap(L.user, tid, give, get);
    save();
    return null;
  }
  // team a gives `give` to team b for `get`
  function swap(a, b, give, get) {
    const item = (k) => (k[0] === 'p' ? { p: +k.slice(1), n: assetName(k) } : { n: assetName(k) });
    (L.trades = L.trades || []).unshift({ y: L.year, w: L.week, ph: L.phase, a, b, ga: give.map(item), gb: get.map(item) });
    L.trades.length = Math.min(L.trades.length, 40);
    news(`TRADE: The ${teamName(a)} get ${get.map(assetName).join(', ')} from the ${teamName(b)} for ${give.map(assetName).join(', ')}.`);
    for (const k of give) moveAsset(k, b);
    for (const k of get) moveAsset(k, a);
    // computer teams sign or cut players to even out their rosters
    if (L.phase === 'regular') for (const t of [a, b]) if (t !== L.user) fillRoster(t, false);
  }
  // Two computer teams make a deal both think is fair: one is weak somewhere, the other has a man (or a draft pick) it wants.
  const CPU_FAIR = 0.95;
  function cpuTrade(pick) {
    if (tradeClosed()) return false;
    const order = likelyOrder(), all = U.shuffle(L.teams.map((t) => t.id).filter((t) => t !== L.user));
    const seller = pick ? onClock() : null;
    let tries = 0;
    for (const t of all) {
      if (t === seller) continue;
      const needs = pick ? [] : teamNeeds(t), d = depth(t);
      for (const o of pick ? [seller] : U.shuffle(all.filter((x) => x !== t))) {
        if (++tries > 24) return false;
        const od = depth(o);
        const men = pick ? [pick] : needs.flatMap((pos) => od[pos].filter((p, i) => !(pos === 'QB' && i === 0) && playerValue(p) >= 4 && !(p.tr && p.tr.y === L.year)
          && d[pos].filter((q) => q.ovr >= p.ovr).length < DATA.positions[pos].start)).map((p) => 'p' + p.id);
        if (!men.length) continue;
        const k = U.pick(men), pay = buildOffer(t, k, order, o, CPU_FAIR);
        if (pay) { swap(t, o, pay, [k]); return true; }
      }
    }
    return false;
  }
  function cpuPick() {
    const d = L.draft, n = L.teams.length;
    if (U.chance(0.06)) cpuTrade(`k${d.year}-${Math.floor(d.pick / n) + 1}-${d.orig[d.pick % n]}`); // someone moves up
    draftPlayer(cpuPickFor(onClock()).id);
  }
  // ---------------------------------------------------------------- offers from other teams
  // A team that is weak somewhere asks for one of your players there (or, during the draft, for the pick you are
  // about to make) and pays with players and picks it judges to be about equal. An offer is always one it would
  // accept right now, so pressing ACCEPT always works unless your own roster can't take it.
  function offers() {
    if (tradeClosed()) return [];
    return (L.offers || []).filter((o) => o.ph === L.phase && (o.ph !== 'regular' || L.week <= o.w + 1)
      && o.give.every((k) => owns(L.user, k)) && o.get.every((k) => owns(o.t, k)) && evalTrade(o.t, o.give, o.get).ok);
  }
  const offerKey = (t, k) => `${t}:${k}`;
  function buildOffer(tid, target, order, me = L.user, margin) {
    const inn = evalTrade(tid, [target], [], order).inn, theirs = depth(tid), mine = depth(me), DP = DATA.positions;
    const wantPos = target[0] === 'p' ? L.players[target.slice(1)].pos : null;
    const starts = (p) => mine[p.pos].filter((q) => q.ovr >= p.ovr && 'p' + q.id !== target).length < DP[p.pos].start;
    const pool = [];
    for (const x of teamPicks(tid)) pool.push({ k: x.key, like: 1 });
    for (const pos of DATA.posOrder) theirs[pos].forEach((p, i) => {
      if (pos === 'K' || pos === 'P' || (pos === 'QB' && i === 0)) return;
      const helps = starts(p);
      if (!helps && (i < DP[pos].start || p.ovr < 58)) return; // nobody offers you a man you have no use for
      pool.push({ k: 'p' + p.id, like: helps ? 3 : pos === wantPos ? 1 : 0.4 });
    });
    for (const x of pool) x.v = evalTrade(tid, [], [x.k], order, margin).need;
    const deals = [], fits = (v) => v <= inn && v >= inn * 0.8;
    pool.forEach((a, i) => {
      if (fits(a.v)) deals.push({ get: [a.k], like: a.like * 2 });
      for (let j = i + 1; j < pool.length; j++) { const b = pool[j]; if (Math.min(a.v, b.v) > inn * 0.08 && fits(a.v + b.v)) deals.push({ get: [a.k, b.k], like: (a.like + b.like) / 2 }); }
    });
    for (let n = 0; n < 8 && deals.length; n++) {
      const d = U.weighted(deals, (x) => x.like);
      if (!tradeProblem(tid, [target], d.get, me) && evalTrade(tid, [target], d.get, order, margin).ok
        && (me === L.user || evalTrade(me, d.get, [target], order, margin).ok)) return d.get;
      deals.splice(deals.indexOf(d), 1);
    }
    return null;
  }
  // n: how many teams call. pick: they are after this draft pick instead of a player.
  function findOffers(n, pick) {
    if (tradeClosed()) return;
    const list = (L.offers = offers()), no = L.noOffer || {}, order = likelyOrder();
    for (const t of U.shuffle(L.teams.map((x) => x.id).filter((x) => x !== L.user))) {
      if (n <= 0 || list.length >= 4) return;
      if (list.some((o) => o.t === t)) continue;
      const needs = teamNeeds(t), d = depth(t);
      const men = pick ? [pick] : roster(L.user).filter((p) => needs.includes(p.pos) && playerValue(p) >= 4
        && d[p.pos].filter((q) => q.ovr >= p.ovr).length < DATA.positions[p.pos].start).map((p) => 'p' + p.id);
      const free = men.filter((k) => !no[offerKey(t, k)] && !list.some((o) => o.give.includes(k) && !pick));
      if (!free.length) continue;
      const k = U.pick(free), get = buildOffer(t, k, order);
      if (!get) continue;
      list.push({ id: `${L.year}-${L.phase}-${L.week}-${t}-${k}`, t, give: [k], get, ph: L.phase, w: L.week, why: k[0] === 'p' ? L.players[k.slice(1)].pos : 'pick' });
      n--;
    }
  }
  function draftOffers() {
    const d = L.draft;
    if (L.phase !== 'draft' || !d || d.done || onClock() !== L.user) return;
    const T0 = L.teams.length, k = `k${d.year}-${Math.floor(d.pick / T0) + 1}-${d.orig[d.pick % T0]}`;
    if (U.chance(0.65)) findOffers(U.chance(0.3) ? 2 : 1, k);
  }
  function startDraft() { L.phase = 'draft'; L.offers = []; draftOffers(); save(); }
  function declineOffer(id) {
    const o = (L.offers || []).find((x) => x.id === id);
    if (!o) return;
    L.offers = L.offers.filter((x) => x !== o);
    (L.noOffer = L.noOffer || {})[offerKey(o.t, o.give[0])] = 1; // they won't ask for him again this year
    save();
  }
  function acceptOffer(id) {
    const o = offers().find((x) => x.id === id);
    return o ? makeTrade(o.t, o.give, o.get) : 'That offer is no longer available.';
  }

  // the positions where a team's starters trail the rest of the league the most
  function teamNeeds(tid) {
    return posReport(tid).filter((x) => x.pos !== 'K' && x.pos !== 'P' && x.gap > 0).slice(0, 3).map((x) => x.pos);
  }

  // ---------------------------------------------------------------- draft
  function genDraftClass() {
    const dist = { QB: 6, RB: 8, WR: 12, TE: 6, OL: 14, DL: 12, LB: 9, CB: 9, S: 6, K: 2, P: 2 };
    const ids = [];
    const draftYear = L.year + 1;
    for (const pos in dist) {
      for (let i = Math.round(dist[pos] * L.teams.length / 12); i > 0; i--) {
        let q = U.gauss(58, 7);
        if (U.chance(0.08)) q += U.rand(8, 16);
        q = Math.round(U.clamp(q, 40, 84));
        const age = U.randInt(21, 23);
        const p = createPlayer(pos, q, age, { st: 'P' });
        p.pot = U.clamp(Math.round(q + U.rand(4, 20)), q, 99);
        p.col = genCollege(pos, Math.round((q + p.pot) / 2), draftYear - 1);
        p.scout = Math.round(U.clamp(q + U.gauss(0, 4), 35, 90));
        p.spot = Math.round(U.clamp(p.pot + U.gauss(0, 5), p.scout, 99));
        ids.push(p.id);
      }
    }
    L.draftClass = ids;
  }

  function setupDraft() {
    const st = standings();
    const po = L.po;
    // teams that missed the playoffs pick first, then by the round they lost in; the champion is last
    const lostIn = {};
    po.rounds.forEach((rd, i) => rd.forEach((g) => { lostIn[loser(g)] = i + 1; if (rd.length === 1) lostIn[winner(g)] = i + 2; }));
    const depthOf = (tid) => lostIn[tid] || 0;
    const order = L.teams.map((t) => t.id).sort((a, b) => depthOf(a) - depthOf(b) || st[a].pct - st[b].pct || (st[a].pf - st[a].pa) - (st[b].pf - st[b].pa));
    const picks = [];
    for (let r = 1; r <= ROUNDS; r++) for (const t of order) picks.push(pickOwner(L.year + 1, r, t));
    L.draft = { year: L.year + 1, order: picks, orig: order, pick: 0, log: [] }; // order = who picks, orig = whose pick it was
  }

  function draftAvailable() { return L.draftClass.map((id) => L.players[id]).filter((p) => p && p.st === 'P'); }
  function onClock() { return L.draft && L.draft.pick < L.draft.order.length ? L.draft.order[L.draft.pick] : null; }

  function draftPlayer(pid) {
    const d = L.draft;
    const tid = onClock();
    const p = L.players[pid];
    if (tid === null || !p || p.st !== 'P') return false;
    const round = Math.floor(d.pick / L.teams.length) + 1;
    p.st = 'A'; p.team = tid; p.exp = 0;
    p.dr = { y: d.year, r: round, pk: d.pick + 1, t: tid };
    assignNumber(p, tid);
    d.log.push({ pk: d.pick + 1, r: round, t: tid, pid });
    if (tid === L.user) news(`With pick #${d.pick + 1}, the ${teamName(tid)} select ${p.pos} ${p.fn} ${p.ln} (${p.col.n}).`);
    d.pick++;
    if (d.pick >= d.order.length) finishDraft();
    return true;
  }

  function cpuPickFor(tid) {
    const cnt = {};
    for (const pos of DATA.posOrder) cnt[pos] = 0;
    for (const p of roster(tid)) cnt[p.pos]++;
    const avail = draftAvailable();
    return U.weighted(avail.map((p) => {
      const need = DATA.positions[p.pos].roster - cnt[p.pos];
      let v = p.scout * 0.7 + p.spot * 0.3 + need * 3;
      if ((p.pos === 'K' || p.pos === 'P') && need <= 0) v -= 25;
      return { p, v };
    }).sort((a, b) => b.v - a.v).slice(0, 3), (x, i) => 1).p;
  }

  function cpuDraftUntilUser() {
    while (L.draft && L.draft.pick < L.draft.order.length && onClock() !== L.user) cpuPick();
    draftOffers();
    save();
  }
  function autoDraftAll() {
    while (L.draft && L.draft.pick < L.draft.order.length) { if (onClock() === L.user) draftPlayer(cpuPickFor(L.user).id); else cpuPick(); }
    save();
  }

  function finishDraft() {
    for (const p of draftAvailable()) {
      p.st = 'FA'; p.fy = 0;
      p.dr = { y: L.draft.year, und: true };
    }
    L.draft.done = true;
    L.phase = 'offseason';
    L.offers = [];
    for (let i = U.randInt(1, 3); i > 0; i--) cpuTrade();
    findOffers(U.randInt(1, 3));
    news(`The ${L.draft.year} ${DATA.leagueAbbr} Draft is complete. Undrafted players are now free agents.`);
  }

  // ---------------------------------------------------------------- offseason → new season
  function progress(p) {
    const age = p.age - (p.pos === 'K' || p.pos === 'P' ? 4 : 0);
    let base;
    if (age <= 23) base = 3.2; else if (age <= 26) base = 1.8; else if (age <= 29) base = 0.2;
    else if (age <= 31) base = -1.6; else if (age <= 33) base = -3; else base = -5;
    if (base > 0) base *= U.clamp((p.pot - p.ovr) / 10, 0.1, 1.8);
    const w = DATA.ovrWeights[p.pos];
    for (const k in p.a) {
      let dlt = base + U.gauss(0, w[k] ? 1.6 : 1);
      if (k === 'spd' && age >= 28) dlt -= 1;
      p.a[k] = Math.round(U.clamp(p.a[k] + dlt, 15, 99));
    }
    const before = p.ovr;
    p.ovr = calcOvr(p.pos, p.a);
    if (p.ovr > p.pot) p.pot = p.ovr;
    return p.ovr - before;
  }

  function careerLine(p, playoffs) {
    const out = {};
    const src = playoffs ? p.ps : p.s;
    for (const y in src) addLine(out, src[y]);
    return out;
  }

  function legacyScore(p) {
    const c = careerLine(p);
    let v = (c.py || 0) / 1400 + (c.ptd || 0) / 10 + (c.ry || 0) / 450 + (c.rcy || 0) / 450 + ((c.rtd || 0) + (c.rctd || 0)) / 5;
    v += (c.tkl || 0) / 45 + (c.sck || 0) / 3.5 + (c.dint || 0) / 2 + (c.fgm || 0) / 25;
    const pts = { [AW.MVP]: 10, [AW.OPOY]: 6, [AW.DPOY]: 6, [AW.AP1]: 3, [AW.AP2]: 1.5, [AW.BMVP]: 3, [AW.ROY]: 2, [AW.OROY]: 1.5, [AW.DROY]: 1.5, [AW.PB]: 1, [AW.PBMVP]: 0.5, [AW.HOF]: 0 };
    for (const a of p.aw) v += pts[a.n] !== undefined ? pts[a.n] : 1;
    v += p.rings.length * 2;
    return v;
  }

  function retire(p, yr, quiet) {
    p.st = 'R'; p.ret = yr; p.lastTeam = p.team; p.team = null;
    const seasons = Object.keys(p.s).length;
    if (seasons >= 5 && legacyScore(p) >= 38) {
      p.hof = yr + 1;
      p.aw.push({ y: yr + 1, n: 'Hall of Fame' });
      news(`${p.fn} ${p.ln} (${p.pos}) retires and is inducted into the ${DATA.leagueAbbr} Hall of Fame!`);
    } else if (!quiet && (p.team === L.user || p.lastTeam === L.user || p.ovr >= 78)) {
      news(`${p.pos} ${p.fn} ${p.ln} has announced his retirement after ${seasons} ${DATA.leagueAbbr} season${seasons === 1 ? '' : 's'}.`);
    }
  }

  function freeAgents() {
    const out = [];
    for (const id in L.players) { const p = L.players[id]; if (p.st === 'FA') out.push(p); }
    return out.sort((a, b) => b.ovr - a.ovr);
  }

  function signFA(pid, tid) {
    const p = L.players[pid];
    if (!p || p.st !== 'FA') return 'Not a free agent.';
    if (roster(tid).length >= DATA.rosterMax) return `Roster is full (${DATA.rosterMax}). Release someone first.`;
    p.st = 'A'; p.team = tid; delete p.fy;
    assignNumber(p, tid);
    if (tid === L.user) news(`The ${teamName(tid)} sign free agent ${p.pos} ${p.fn} ${p.ln}.`);
    save();
    return null;
  }
  // Can he be cut? { err } if not. { rep } is the free agent who has to take his place when the team would be short without him.
  function cutCheck(pid) {
    const p = L.players[pid];
    if (!p || p.st !== 'A') return { err: 'Not on a roster.' };
    if (L.live) return { err: 'Finish your game in progress before cutting a player.' };
    if (roster(p.team).filter((x) => x.pos === p.pos).length > DATA.positions[p.pos].start) return {};
    const rep = freeAgents().find((x) => x.pos === p.pos && !x.inj);
    return rep ? { rep } : { err: `You need at least ${DATA.positions[p.pos].start} ${p.pos} on the roster, and there are no free agents to replace him.` };
  }
  function releasePlayer(pid) {
    const { err, rep } = cutCheck(pid);
    if (err) return err;
    const p = L.players[pid], tid = p.team;
    p.st = 'FA'; p.team = null; p.fy = 0;
    if (tid === L.user) news(`The ${teamName(tid)} release ${p.pos} ${p.fn} ${p.ln}.`);
    if (rep) signFA(rep.id, tid);
    save();
    return null;
  }

  function fillRoster(tid, isUser) {
    const r = roster(tid);
    const cnt = {};
    for (const pos of DATA.posOrder) cnt[pos] = r.filter((p) => p.pos === pos).length;
    const signed = [];
    for (const pos of DATA.posOrder) {
      const need = isUser ? DATA.positions[pos].start + (pos === 'QB' ? 1 : 0) : DATA.positions[pos].roster;
      while (cnt[pos] < need) {
        let fa = freeAgents().find((p) => p.pos === pos);
        if (!fa) {
          const age = U.randInt(23, 29);
          fa = createPlayer(pos, Math.round(U.clamp(U.gauss(54, 4), 42, 64)), age, { st: 'FA', exp: Math.max(0, age - 23) });
          fa.col = genCollege(pos, fa.ovr, L.year - 1 - fa.exp);
          fa.dr = { y: L.year - fa.exp, und: true };
        }
        fa.st = 'A'; fa.team = tid; delete fa.fy;
        assignNumber(fa, tid);
        cnt[pos]++;
        signed.push(fa);
      }
    }
    // trim excess
    if (!isUser) {
      for (const pos of DATA.posOrder) {
        const list = roster(tid).filter((p) => p.pos === pos).sort((a, b) => b.ovr - a.ovr);
        const max = DATA.positions[pos].roster + 1;
        list.slice(max).forEach((p) => { p.st = 'FA'; p.team = null; p.fy = 0; });
      }
    }
    let all = roster(tid);
    if (all.length > DATA.rosterMax) {
      const mins = {};
      for (const pos of DATA.posOrder) mins[pos] = DATA.positions[pos].start + 1;
      const cntNow = {};
      for (const p of all) cntNow[p.pos] = (cntNow[p.pos] || 0) + 1;
      all.sort((a, b) => a.ovr - b.ovr);
      for (const p of all) {
        if (roster(tid).length <= DATA.rosterMax) break;
        if (cntNow[p.pos] > mins[p.pos]) { cntNow[p.pos]--; p.st = 'FA'; p.team = null; p.fy = 0; if (isUser) news(`Roster limit: ${p.pos} ${p.fn} ${p.ln} was released.`); }
      }
    }
    return signed;
  }

  function startNewSeason() {
    const lastYear = L.year;
    const newYear = L.year + 1;
    // ages + progression + retirement
    for (const id in L.players) {
      const p = L.players[id];
      delete p.inj; // everyone is healthy by the new season
      if (p.st === 'R' || p.st === 'P') continue;
      const isRookie = p.dr && p.dr.y === newYear && !p.dr.und;
      if (!isRookie) {
        p.age++;
        if (p.st === 'A' || (p.s[lastYear] && p.s[lastYear].gp)) p.exp++;
        progress(p);
      }
      if (p.st === 'FA') p.fy = (p.fy || 0) + 1;
      const age = p.age - (p.pos === 'K' || p.pos === 'P' ? 4 : 0);
      let pr = age < 30 ? 0.01 : age < 32 ? 0.08 : age < 34 ? 0.22 : age < 36 ? 0.45 : 0.8;
      if (p.ovr < 55 && age >= 28) pr += 0.25;
      if (p.st === 'FA') pr += 0.2 + (p.fy >= 2 ? 0.6 : 0);
      if (isRookie) pr = 0;
      if (Math.random() < pr) retire(p, lastYear, p.st === 'FA');
    }
    // Remove never-played retirees (undrafted who never appeared in a game) to keep the save small
    for (const id in L.players) {
      const p = L.players[id];
      if (p.st === 'R' && !Object.keys(p.s).length && !Object.keys(p.ps).length) delete L.players[id];
    }
    // clear previous season's box scores to keep save small
    for (const wk of L.schedule) for (const g of wk) { delete g.box; delete g.log; }
    L.year = newYear;
    L.phase = 'regular';
    L.week = 0;
    L.po = null;
    L.pb = null;
    L.draft = null;
    L.offers = []; L.noOffer = {};
    L.lastResult = null;
    for (const k in L.picks || {}) if (parseInt(k, 10) <= newYear) delete L.picks[k];
    for (const t of L.teams) fillRoster(t.id, t.id === L.user);
    L.schedule = genSchedule();
    setLen();
    genDraftClass();
    news(`The ${newYear} ${DATA.leagueAbbr} season is underway!`);
    save();
  }

  // ---------------------------------------------------------------- leaderboards
  function seasonGames(year) {
    if (year === L.year) {
      if (L.phase === 'regular') return Math.max(1, L.week - (gamesNow() < weeksNow() && L.week > 4 ? 1 : 0)); // a week off for the bye
      return gamesNow();
    }
    return (L.lens && L.lens[year]) || 16;
  }

  function scopeMatch(teamId, scope) {
    if (scope === 'ALL') return true;
    if (scope === 'WFC' || scope === 'EFC') return teamId !== null && teamId !== undefined && L.teams[teamId].conf === scope;
    return teamId === +scope;
  }

  function lineFor(p, season, scope, playoffs) {
    const src = playoffs ? p.ps : p.s;
    if (season === 'career') {
      let out = null;
      for (const y in src) {
        const s = scoped(src[y], scope);
        if (s) out = addLine(out || {}, s);
      }
      return out;
    }
    const s = src[season];
    return s ? scoped(s, scope) : null;
  }
  // the part of a season line that belongs to a team or conference
  function scoped(s, scope) {
    if (scope === 'ALL' || !s.by) return scopeMatch(s.t, scope) ? s : null;
    let out = null;
    for (const t in s.by) if (scopeMatch(+t, scope)) { out = addLine(out || {}, s.by[t]); out.t = +t; }
    return out;
  }

  function leaders(catKey, season, scope, opts = {}) {
    const cat = STAT_CATS.find((c) => c.k === catKey);
    const out = [];
    const g = season === 'career' ? 0 : seasonGames(+season);
    for (const id in L.players) {
      const p = L.players[id];
      if (opts.activeOnly && p.st !== 'A') continue;
      const s = lineFor(p, season, scope, opts.playoffs);
      if (!s) continue;
      if (cat.q && !opts.playoffs) {
        const min = season === 'career' ? cat.q[1] : cat.q[0] * g;
        if ((s[cat.q[2]] || 0) < min) continue;
      } else if (cat.q && opts.playoffs) {
        if ((s[cat.q[2]] || 0) < cat.q[0] * 2) continue;
      }
      const v = cat.v(s);
      if (!v) continue;
      out.push({ p, s, v });
    }
    out.sort((a, b) => b.v - a.v);
    return { cat, rows: out };
  }

  // ---------------------------------------------------------------- the game being played right now
  // It lives in the league save (L.live). Writing the whole league after every play would be slow, so in between
  // the latest state also goes to a small key of its own, and load() uses whichever is further along.
  const liveKey = () => Slots.key('live', Slots.cur), saveKey = () => Slots.key('save', Slots.cur);
  function setLive(o, full) { L.live = o; if (full) save(); Store.set(liveKey(), JSON.stringify(o)); }
  function endLive(g) { if (L.live && L.live.gid === g.id) { L.live = null; Store.del(liveKey()); } }
  function liveGame(g) { return g && !g.done && L.live && L.live.gid === g.id && L.live.y === L.year ? L.live : null; }

  // ---------------------------------------------------------------- persistence
  function save() {
    if (!L) return;
    const ok = Store.set(saveKey(), JSON.stringify(L));
    Slots.note(Slots.cur, L);
    Cloud.changed();
    if (!ok) Slots.press((kept) => {
      if (kept || Cloud.status !== 'none' || save.warned) return;
      save.warned = true;
      Dialog.tell('Could not save the league (browser storage is full or blocked). Use Settings → Export Save to back it up.');
    });
    return ok;
  }
  // Bring older saves up to date (stamina, new award names, Pro Bowl fields)
  function migrate(o) {
    o.settings = o.settings || {};
    if (!o.settings.defense) o.settings.defense = 'play';
    // games were too long: saves still on the old 8-minute default move to 5-minute quarters (once)
    if (!o.settings.qlenV) { if (!o.settings.qlen || o.settings.qlen === 8) o.settings.qlen = 5; o.settings.qlenV = 2; }
    // the clock now runs in real time with no runoffs: 2 real minutes hold as many plays as the old 5-minute default
    if (o.settings.qlenV < 3) { if (o.settings.qlen === 5) o.settings.qlen = 2; o.settings.qlenV = 3; }
    if (!o.pbHist) o.pbHist = [];
    if (o.pb === undefined) o.pb = null;
    if (o.draft && !o.draft.orig) o.draft.orig = o.draft.order.slice(0, o.teams.length);
    if (!o.settings.passV) { delete o.settings.passType; o.settings.passV = 1; } // lobs became the default throw
    if (!o.schedV) { respread(o); o.schedV = 2; }
    for (const id in o.players) {
      const p = o.players[id];
      if (p.a && p.a.sta === undefined) p.a.sta = genSta(p.pos, p.ovr, p.age);
      if (!p.pbRings) p.pbRings = [];
      for (const a of p.aw) if (a.n === 'All-OFL') a.n = AW.AP1;
    }
    for (const y in o.awards) { const a = o.awards[y]; if (a.ALL && !a.AP1) a.AP1 = a.ALL; }
    if (!o.gr) o.gr = Feats.seed(o); // single-game record book
    o.v = 2;
    return o;
  }
  function load() {
    try {
      const raw = Store.get(saveKey());
      if (!raw) { L = null; return null; } // Slots.open() has made it plain text
      L = migrate(JSON.parse(raw));
      let q = null;
      try { q = JSON.parse(Store.get(liveKey())); } catch (e) { /* unreadable: the league save has the game */ }
      if (q && L.live && q.id === L.live.id && q.n > L.live.n) { L.live = q; save(); }
      return L;
    } catch (e) { console.error(e); L = null; return null; }
  }
  // delete the league in slot n
  function wipe(n = Slots.cur) { Slots.drop(n); if (n === Slots.cur) L = null; Cloud.changed(n); }
  function exportJSON() { return JSON.stringify(L); }
  function importJSON(txt, slot) {
    const obj = JSON.parse(txt);
    if (!obj || !obj.teams || !obj.players) throw new Error('Not an Overdrive Football save file.');
    const next = migrate(obj); // a file that can't be read must not disturb anything
    if (slot) { Slots.use(slot); Store.del(liveKey()); }
    L = next; save(); Slots.tidy(); return L;
  }

  return {
    get state() { return L; },
    get WEEKS() { return weeksNow(); }, get GAMES() { return gamesNow(); }, get LENGTHS() { return lengths(); }, get DEADLINE() { return deadline(); }, hasDivs, divStandings, poTeams, SEASON_LENGTHS, setSeasonLength, seasonStarted, STAT_CATS, AW, PB_OF, isPB, passerRating, addLine, offScore, defScore,
    preview, newLeague, load, save, wipe, exportJSON, importJSON,
    selectProBowl, recordProBowl, simProBowl, proBowlSide,
    team, teamName, player, players, roster, depth, setStarter, moveDepth, swapDepth, resetDepth, returner, returnMen, setReturner, teamRating, stars, potGrade,
    standings, confStandings, recordGame, setLive, liveGame, findGame, currentGames, userGame, simRemainingCurrent, simToEndOfRegular, advance,
    draftAvailable, onClock, draftPlayer, cpuDraftUntilUser, autoDraftAll, cpuPickFor,
    teamPicks, pickSpot, assetName, owns, tradeClosed, tradeProblem, evalTrade, askFor, makeTrade, cpuTrade, teamNeeds, posReport, tradeImpact, offers, findOffers, acceptOffer, declineOffer, startDraft, playerValue, pickOwner,
    freeAgents, signFA, cutCheck, releasePlayer, startNewSeason, careerLine, legacyScore, leaders, lineFor, news,
    winner, loser,
  };
})();
