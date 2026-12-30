// ===== Overdrive Football — play-by-play game simulator =====
'use strict';

const Sim = (() => {
  // Who can play. Injured men drop behind healthy ones; a position that runs short borrows a backup from a similar one.
  const ALT = { QB: ['P', 'TE'], RB: ['WR', 'S'], WR: ['TE', 'RB', 'CB'], TE: ['OL', 'WR'], OL: ['DL', 'TE'], DL: ['OL', 'LB'], LB: ['S', 'DL'], CB: ['S', 'WR'], S: ['CB', 'LB'], K: ['P'], P: ['K'] };
  function isOut(p, m) { const h = m && m.inj && m.inj[p.id]; return !!p.inj || !!(h && !(h.back <= m.pl)); }
  function healthy(tid, m) {
    const all = League.depth(tid), d = {}, used = new Set();
    for (const pos in all) d[pos] = all[pos].filter((p) => !isOut(p, m));
    for (const pos in all) {
      const n = DATA.positions[pos].start;
      for (const alt of ALT[pos]) for (const p of all[alt].filter((q) => !isOut(q, m)).slice(alt === 'P' || alt === 'K' ? 0 : DATA.positions[alt].start)) {
        if (d[pos].length < n && !used.has(p.id)) { used.add(p.id); d[pos].push(p); }
      }
      if (d[pos].length < n) d[pos].push(...all[pos].filter((p) => isOut(p, m)).slice(0, n - d[pos].length));
    }
    return d;
  }
  // injuries in a game nobody watches, about as many as in one that is played on the field
  function simInjuries(m) {
    if (League.state.settings.injuries === 'off') return;
    for (const tid of [m.h, m.a]) {
      if (!U.chance(0.2)) continue;
      const u = m.units[tid], men = [...u.rbs.slice(0, 1), ...u.rbs.slice(0, 1), u.qb, ...u.wrs, u.te, ...u.ol, ...u.dl, ...u.lb, ...u.cb, ...u.s].filter(Boolean);
      const [names, lo, hi] = U.weighted([[['Ankle sprain', 'Bruised thigh', 'Shoulder sprain'], 1, 2, 0.6], [['Hamstring strain', 'Knee sprain', 'Cracked ribs'], 3, 5, 0.3], [['Broken hand', 'Torn knee ligament', 'Broken collarbone'], 6, 10, 0.1]], (x) => x[3]);
      m.inj[U.pick(men).id] = { n: U.pick(names), w: U.randInt(lo, hi) };
    }
  }
  function unit(tid, m) {
    const d = healthy(tid, m);
    const r = (arr) => U.avg(arr.filter(Boolean).map((p) => p.ovr)) || 40;
    const u = {
      tid, d,
      qb: d.QB[0], rbs: d.RB.slice(0, 2), wrs: d.WR.slice(0, 3), te: d.TE[0], ol: d.OL.slice(0, 5),
      dl: d.DL.slice(0, 4), lb: d.LB.slice(0, 3), cb: d.CB.slice(0, 2), s: d.S.slice(0, 2), k: d.K[0], p: d.P[0], ret: League.returner(tid, d),
    };
    u.qbR = r([u.qb]); u.rbR = r([u.rbs[0]]); u.recR = r([...u.wrs, u.te]); u.olR = r(u.ol);
    u.dlR = r(u.dl); u.lbR = r(u.lb); u.dbR = r([...u.cb, ...u.s]);
    return u;
  }

  function newMatch(h, a, opts = {}) {
    const qlen = (League.state.settings.qlen || 2) * 60;
    return {
      h, a, units: { [h]: unit(h), [a]: unit(a) },
      score: { [h]: 0, [a]: 0 }, qs: { [h]: [0, 0, 0, 0], [a]: [0, 0, 0, 0] },
      quarter: 1, time: qlen, qlen, box: {}, scoring: [], playoff: !!opts.playoff, over: false, inj: {}, pl: 0,
      to: { [h]: 3, [a]: 3 }, // timeouts: three each half, two in overtime
      pen: { [h]: { n: 0, y: 0 }, [a]: { n: 0, y: 0 } },
    };
  }
  const OT = 600; // overtime is 10:00 however short the quarters are, long enough that ties are as rare as in the NFL
  const other = (m, tid) => (tid === m.h ? m.a : m.h);

  function st(m, p, k, v = 1) {
    if (!p) return;
    const s = m.box[p.id] || (m.box[p.id] = {});
    s[k] = (s[k] || 0) + v;
  }
  function stMax(m, p, k, v) {
    if (!p) return;
    const s = m.box[p.id] || (m.box[p.id] = {});
    s[k] = Math.max(s[k] || 0, v);
  }

  function advance(m, sec) {
    m.time -= sec;
    if (m.time > 0) return 'ok';
    if (m.quarter === 1 || m.quarter === 3) { m.quarter++; m.time = m.qlen; return 'quarter'; }
    if (m.quarter === 2) { m.quarter = 3; m.time = m.qlen; m.to = { [m.h]: 3, [m.a]: 3 }; return 'half'; }
    if (m.score[m.h] === m.score[m.a] && (m.quarter === 4 || m.playoff)) {
      m.quarter++; m.time = OT; // the next score wins, so few overtimes last this long
      m.to = { [m.h]: 2, [m.a]: 2 };
      m.qs[m.h].push(0); m.qs[m.a].push(0);
      return 'ot';
    }
    m.time = 0; m.over = true;
    return 'end';
  }

  function addScore(m, tid, pts, desc) {
    m.score[tid] += pts;
    m.qs[tid][m.quarter - 1] = (m.qs[tid][m.quarter - 1] || 0) + pts;
    m.scoring.push({ q: m.quarter, tm: Math.max(0, Math.round(m.time)), t: tid, pts, d: desc });
    if (m.quarter > 4 && m.score[m.h] !== m.score[m.a]) m.over = true;
  }

  // tired legs: low-stamina players break off fewer long gains
  const staF = (p) => 0.7 + ((p && p.a.sta) || 70) / 230;
  const nm = (p) => (p ? `${p.fn[0]}. ${p.ln}` : 'Unknown');

  function fgProb(dist, k) {
    const kac = k ? k.a.kac : 50, kpw = k ? k.a.kpw : 50;
    const maxD = 50 + (kpw - 70) * 0.35;
    let p = 0.995 - Math.max(0, dist - 20) * 0.0135 + (kac - 70) * 0.004;
    if (dist > maxD) p -= (dist - maxD) * 0.08;
    return U.clamp(p, 0.02, 0.995);
  }
  function maxFG(k) { return Math.round(51 + ((k ? k.a.kpw : 50) - 70) * 0.35); }
  function xpProb(k) { return U.clamp(0.94 + ((k ? k.a.kac : 50) - 70) * 0.002, 0.8, 0.995); }

  function pickTackler(du, kind) {
    const groups = kind === 'run'
      ? [[du.dl, 0.32], [du.lb, 0.5], [du.s, 0.13], [du.cb, 0.05]]
      : kind === 'short'
        ? [[du.lb, 0.4], [du.cb, 0.35], [du.s, 0.2], [du.dl, 0.05]]
        : [[du.cb, 0.45], [du.s, 0.4], [du.lb, 0.15]];
    const g = U.weighted(groups.filter((x) => x[0].length), (x) => x[1]);
    return U.weighted(g[0], (p) => p.a.tkl + 20);
  }

  function punt(m, off, def, yard) {
    const pp = m.units[off].p;
    st(m, pp, 'pnt');
    let dist = Math.round(U.gauss(43 + ((pp ? pp.a.kpw : 50) - 70) * 0.25, 6));
    dist = U.clamp(dist, 20, 70);
    let land = yard + dist;
    let next, ret = 0, td = false;
    if (land >= 100) { next = 20; }
    else {
      const rf = retF(m.units[def].ret);
      ret = Math.max(0, Math.round(U.gauss(7, 5) * rf));
      if (ret && U.chance(0.04)) ret += Math.round(U.expo(18) * rf);
      td = land - ret <= 0 || (ret > 0 && U.chance(0.006 * rf));
      if (td) ret = land;
      next = U.clamp(100 - land + ret, 1, 99);
    }
    st(m, pp, 'pny', dist);
    return { dist, next, ret, td };
  }

  // a quick, shifty return man gains more
  const retF = (p) => U.clamp(1 + (((p ? p.a.spd * 0.6 + p.a.agi * 0.4 : 60) - 75) * 0.012), 0.7, 1.35);
  function retStat(m, p, kind, yds, td) { // kind: 'k' kickoff, 'p' punt
    st(m, p, kind + 'r'); st(m, p, kind + 'ry', yds); stMax(m, p, kind + 'rlng', yds);
    if (td) st(m, p, kind + 'rtd');
  }
  function tryXP(m, tid) {
    const k = m.units[tid].k;
    st(m, k, 'xpa');
    if (Math.random() < xpProb(k)) { st(m, k, 'xpm'); addScore(m, tid, 1, 'XP'); }
  }
  // Onside kicks: allowed when behind in the second half. A computer team tries one when time is running out on it.
  const mayOnside = (m, t) => (m.quarter === 3 || m.quarter === 4) && m.score[t] < m.score[other(m, t)];
  function onsideTime(m, t) {
    return m.quarter === 4 && mayOnside(m, t) && m.time <= m.qlen * (m.score[other(m, t)] - m.score[t] > 8 ? 0.45 : 0.3);
  }
  // A simulated kickoff to recv. Returns who has the ball, and where.
  function kickoff(m, recv, noTD) {
    for (let i = 0; i < 4; i++) {
      if (!noTD && onsideTime(m, other(m, recv))) return U.chance(0.15) ? { poss: other(m, recv), yard: U.randInt(45, 50) } : { poss: recv, yard: U.randInt(48, 55) };
      if (U.chance(0.45)) return { poss: recv, yard: 25 };
      const p = m.units[recv].ret, rf = retF(p), from = U.randInt(0, 6);
      let y = Math.max(8, Math.round(U.gauss(21, 5) * rf));
      if (U.chance(0.05)) y += Math.round(U.expo(20) * rf);
      const td = !noTD && (from + y >= 100 || U.chance(0.005 * rf));
      if (!td) { y = Math.min(y, 95 - from); retStat(m, p, 'k', y); return { poss: recv, yard: from + y }; }
      retStat(m, p, 'k', 100 - from, true);
      addScore(m, recv, 6, `${nm(p)} kickoff return TD`);
      if (m.over) return { poss: recv, yard: 25 };
      tryXP(m, recv);
      recv = other(m, recv);
    }
    return { poss: recv, yard: 25 };
  }
  // Late in a half the team that needs time stops the clock. m.human is never spent for you.
  function useTimeout(m, off, def, sec) {
    if (sec <= 7) return sec;
    for (const t of [off, def]) {
      const behind = m.score[t] < m.score[t === off ? def : off];
      const want = m.quarter >= 4 ? behind && m.time < Math.min(100, m.qlen * 0.6) : m.quarter === 2 && t === off && m.time < Math.min(45, m.qlen * 0.4);
      if (want && m.to[t] > 0 && t !== m.human) { m.to[t]--; return 7; }
    }
    return sec;
  }

  // Simulate one possession. Returns { nextPoss, next, clock, summary, plays, yds, res }
  function simDrive(m, off, startYard) {
    const def = other(m, off);
    const ou = m.units[off], du = m.units[def];
    let yard = startYard, down = 1, togo = Math.min(10, 100 - startYard);
    let plays = 0, yds = 0;
    const startTime = { q: m.quarter, t: m.time };
    let elapsed = 0;
    const done = (res, nextPoss, next, clock, detail) => ({ res, nextPoss, next, clock, plays, yds, detail, elapsed, startTime });

    for (let guard = 0; guard < 40; guard++) {
      if (m.over) return done('END', def, 25, 'end');
      const late = m.quarter >= 4 && m.time < Math.min(150, m.qlen * 0.5);
      const diff = m.score[off] - m.score[def];
      const halfEnd = (m.quarter === 2 || m.quarter >= 4) && m.time < 22;
      const fgDist = 100 - yard + 17;
      const inRange = fgDist <= maxFG(ou.k);

      // --- special teams decisions
      let call = null;
      if (halfEnd && inRange && !(m.quarter >= 4 && diff > 3)) call = 'FG';
      else if (down === 4) {
        const desperate = late && diff < 0 && (diff < -3 || !inRange);
        if (desperate) call = 'GO';
        else if (inRange && !(togo <= 1 && fgDist <= 22 && U.chance(0.4))) call = 'FG';
        else if (togo <= 1 && yard >= 42 && U.chance(0.55)) call = 'GO';
        else if (togo <= 3 && yard >= 60 && !inRange && U.chance(0.5)) call = 'GO';
        else call = 'PUNT';
      }
      if (call === 'FG') {
        const k = ou.k;
        st(m, k, 'fga');
        plays++;
        const clk = advance(m, 5); elapsed += 5;
        if (Math.random() < fgProb(fgDist, k)) {
          st(m, k, 'fgm'); stMax(m, k, 'fglng', fgDist);
          addScore(m, off, 3, `${nm(k)} ${fgDist} yd field goal`);
          return done('FG', def, 25, clk, `${fgDist} yd field goal is GOOD`);
        }
        return done('MISSFG', def, U.clamp(100 - (yard - 7), 20, 99), clk, `${fgDist} yd field goal is NO GOOD`);
      }
      if (call === 'PUNT') {
        plays++;
        const r = punt(m, off, def, yard);
        const clk = advance(m, 7); elapsed += 7;
        if (r.ret > 0) retStat(m, du.ret, 'p', r.ret, r.td);
        if (r.td) {
          addScore(m, def, 6, `${nm(du.ret)} punt return TD`);
          if (!m.over) tryXP(m, def);
          return done('PUNTTD', off, 25, clk, `${nm(du.ret)} returns the punt ${r.ret} yds for a TOUCHDOWN`);
        }
        return done('PUNT', def, r.next, clk, `Punt, ${r.dist} yds`);
      }

      // --- a flag before or during the play: walk it off and run the down again
      if (Math.random() < 0.05) {
        const onOff = U.chance(0.55), y0 = onOff ? (U.chance(0.45) ? 10 : 5) : U.weighted([[5, 0.6], [15, 0.4]], (x) => x[1])[0];
        const y = Math.min(y0, Math.floor((onOff ? yard : 100 - yard) / 2)), t = m.pen[onOff ? off : def];
        t.n++; t.y += y;
        if (onOff) { yard -= y; togo += y; }
        else { yard += y; if (y0 > 5 || y >= togo) { down = 1; togo = Math.min(10, 100 - yard); } else togo -= y; }
        continue;
      }

      // --- offensive play
      plays++;
      let passProb = 0.55;
      if (down === 1) passProb = 0.48;
      if (down >= 3 && togo >= 6) passProb = 0.82;
      if (down >= 3 && togo <= 2) passProb = 0.38;
      if (late && diff < 0) passProb = 0.78;
      if (late && diff > 0) passProb = 0.3;
      const hurry = (m.quarter === 2 || m.quarter >= 4) && m.time < Math.min(120, m.qlen * 0.4) && (m.quarter === 2 || diff <= 0);
      let gain = 0, sec = 0, turnover = null, playDesc = '';
      let scorer = null, passer = null;

      if (Math.random() < passProb) {
        const qb = ou.qb;
        const sackP = U.clamp(0.065 + (du.dlR - ou.olR) * 0.003, 0.02, 0.14);
        if (Math.random() < sackP) {
          const loss = U.randInt(3, 9);
          gain = -Math.min(loss, yard - 1);
          const sacker = U.weighted([...du.dl, ...du.lb], (p) => (du.dl.includes(p) ? 3 : 1) * (p.a.str + p.a.spd));
          st(m, qb, 'sk'); st(m, sacker, 'sck'); st(m, sacker, 'tkl');
          if (U.chance(0.18)) { st(m, sacker, 'ff'); if (U.chance(0.5)) { st(m, qb, 'fum'); turnover = 'FUM'; } }
          sec = hurry ? 11 : U.randInt(14, 19);
          playDesc = `${nm(qb)} sacked by ${nm(sacker)}`;
        } else {
          const targets = [[ou.wrs[0], 0.28], [ou.wrs[1], 0.22], [ou.wrs[2], 0.14], [ou.te, 0.18], [ou.rbs[0], 0.13], [ou.rbs[1], 0.05]].filter((x) => x[0]);
          const tgt = U.weighted(targets, (x) => x[1] * (0.6 + x[0].ovr / 100))[0];
          const r = Math.random();
          const depthT = r < 0.55 ? 'short' : r < 0.88 ? 'mid' : 'deep';
          let air = depthT === 'short' ? U.gauss(5, 2.5) : depthT === 'mid' ? U.gauss(13, 3) : U.gauss(29, 8);
          air = Math.round(U.clamp(air, -2, 60));
          let comp = { short: 0.69, mid: 0.53, deep: 0.35 }[depthT] + (ou.qbR - 70) * 0.005 + (tgt.ovr - du.dbR) * 0.004;
          if (tgt.pos === 'RB') comp += 0.08;
          comp = U.clamp(comp, 0.2, 0.9);
          let intP = U.clamp(0.022 + (du.dbR - ou.qbR) * 0.0008 + (depthT === 'deep' ? 0.018 : 0), 0.006, 0.07);
          st(m, qb, 'pa'); st(m, tgt, 'tgt');
          const roll = Math.random();
          if (roll < intP) {
            const picker = U.weighted([...du.cb, ...du.s, ...du.lb], (p) => p.a.cov + (du.lb.includes(p) ? -20 : 10));
            st(m, qb, 'pint'); st(m, picker, 'dint'); st(m, picker, 'pd');
            turnover = 'INT';
            gain = Math.min(air, 99 - yard);
            sec = 8;
            playDesc = `${nm(qb)} intercepted by ${nm(picker)}`;
            m._picker = picker;
          } else if (roll < intP + comp) {
            let yac = Math.round(U.expo(depthT === 'deep' ? 5 : 3.5 + (tgt.a.spd - 70) * 0.05) * staF(tgt));
            gain = Math.max(-3, air + yac);
            if (yard + gain >= 100) gain = 100 - yard;
            st(m, qb, 'pc'); st(m, qb, 'py', gain); stMax(m, qb, 'plng', gain);
            st(m, tgt, 'rec'); st(m, tgt, 'rcy', gain); stMax(m, tgt, 'rclng', gain);
            if (yard + gain < 100) {
              const tk = pickTackler(du, depthT === 'short' ? 'short' : 'deep');
              st(m, tk, 'tkl');
              if (U.chance(0.006)) { st(m, tk, 'ff'); st(m, tgt, 'fum'); turnover = 'FUM'; }
            } else { scorer = tgt; passer = qb; st(m, qb, 'ptd'); st(m, tgt, 'rctd'); }
            const oob = U.chance(0.25);
            sec = oob ? 6 : hurry ? 11 : U.randInt(14, 19);
            playDesc = `${nm(qb)} to ${nm(tgt)} for ${gain}`;
          } else {
            if (U.chance(0.3)) st(m, U.weighted([...du.cb, ...du.s, ...du.lb], (p) => p.a.cov), 'pd');
            gain = 0; sec = 5;
            playDesc = `${nm(qb)} incomplete to ${nm(tgt)}`;
          }
        }
      } else {
        const r = Math.random();
        const carrier = r < 0.72 ? ou.rbs[0] : r < 0.9 ? (ou.rbs[1] || ou.rbs[0]) : ou.qb;
        let base = 3.9 + ((ou.rbR + ou.olR) / 2 - (du.dlR + du.lbR) / 2) * 0.05;
        if (carrier === ou.qb) base -= 0.5;
        let y = U.gauss(base, 2.8);
        if (Math.random() < 0.07 + (carrier.a.spd - 70) * 0.0015) y += U.expo(12) * staF(carrier);
        gain = Math.round(U.clamp(y, -5, 99));
        if (yard + gain >= 100) gain = 100 - yard;
        if (yard + gain <= 0) gain = -yard + 1;
        st(m, carrier, 'ra'); st(m, carrier, 'ry', gain); stMax(m, carrier, 'rlng', gain);
        if (yard + gain >= 100) { scorer = carrier; st(m, carrier, 'rtd'); }
        else {
          const tk = pickTackler(du, 'run');
          st(m, tk, 'tkl');
          if (U.chance(0.011)) { st(m, tk, 'ff'); st(m, carrier, 'fum'); turnover = 'FUM'; }
        }
        sec = hurry ? 10 : U.randInt(13, 18);
        playDesc = `${nm(carrier)} rush for ${gain}`;
      }

      yard += gain; yds += gain;
      sec = useTimeout(m, off, def, sec);
      elapsed += sec;

      // --- results
      if (turnover === 'INT') {
        const picker = m._picker;
        const ret = Math.round(U.expo(7));
        const defYard = U.clamp(100 - yard, 1, 99);
        if (defYard + ret >= 100 || U.chance(0.03)) {
          st(m, picker, 'dtd');
          const clk = advance(m, sec);
          addScore(m, def, 6, `${nm(picker)} interception return TD`);
          if (Math.random() < xpProb(du.k)) { st(m, du.k, 'xpa'); st(m, du.k, 'xpm'); addScore(m, def, 1, 'XP'); } else st(m, du.k, 'xpa');
          return done('PICK6', off, 25, clk, 'Intercepted and returned for a TOUCHDOWN');
        }
        const clk = advance(m, sec);
        return done('INT', def, U.clamp(defYard + ret, 1, 99), clk, playDesc);
      }
      if (turnover === 'FUM') {
        const clk = advance(m, sec);
        return done('FUM', def, U.clamp(100 - yard, 1, 99), clk, 'Fumble lost');
      }
      if (yard >= 100) {
        const clk = advance(m, sec);
        const desc = passer ? `${nm(scorer)} ${gain} yd pass from ${nm(passer)}` : `${nm(scorer)} ${gain} yd run`;
        addScore(m, off, 6, desc);
        if (!m.over) {
          const k = ou.k;
          const needTwo = m.quarter >= 4 && m.time < Math.min(180, m.qlen * 0.6) && [-2, -5, -10].includes(m.score[off] - m.score[def]);
          if (needTwo) {
            if (U.chance(0.47)) addScore(m, off, 2, '2-pt conversion');
          } else {
            st(m, k, 'xpa');
            if (Math.random() < xpProb(k)) { st(m, k, 'xpm'); addScore(m, off, 1, 'XP'); }
          }
        }
        return done('TD', def, 25, clk, `TOUCHDOWN — ${desc}`);
      }
      if (yard <= 0) {
        const clk = advance(m, sec);
        addScore(m, def, 2, 'Safety');
        return done('SAFETY', def, 35, clk, 'SAFETY');
      }
      if (gain >= togo) { down = 1; togo = Math.min(10, 100 - yard); }
      else {
        togo -= gain; down++;
        if (down > 4) {
          const clk = advance(m, sec);
          return done('DOWNS', def, U.clamp(100 - yard, 1, 99), clk, 'Turnover on downs');
        }
      }
      const clk = advance(m, sec);
      if (clk === 'half' || clk === 'end' || clk === 'ot') return done('CLOCK', def, 25, clk, clk === 'half' ? 'End of half' : 'End of regulation');
    }
    return done('PUNT', def, 25, 'ok', 'Drive stalled');
  }

  const KICKS = ['TD', 'FG', 'PICK6', 'PUNTTD']; // drives that end with a kickoff
  function simGame(h, a, opts = {}) {
    const m = newMatch(h, a, opts);
    const first = U.chance(0.5) ? h : a;
    let { poss, yard } = kickoff(m, first);
    for (let guard = 0; guard < 400 && !m.over; guard++) {
      const r = simDrive(m, poss, yard);
      if (m.over || r.clock === 'end') break;
      if (r.clock === 'half') { ({ poss, yard } = kickoff(m, other(m, first))); continue; }
      if (r.clock === 'ot') { ({ poss, yard } = kickoff(m, U.chance(0.5) ? h : a)); continue; }
      poss = r.nextPoss; yard = r.next;
      if (KICKS.includes(r.res)) ({ poss, yard } = kickoff(m, poss));
    }
    m.over = true;
    simInjuries(m);
    return m;
  }

  return { unit, newMatch, advance, addScore, st, stMax, simDrive, simGame, kickoff, mayOnside, onsideTime, tryXP, KICKS, retStat, fgProb, maxFG, xpProb, punt, other, nm };
})();
