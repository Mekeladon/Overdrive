// ===== Overdrive Football — menus, hub, lineups, player cards =====
'use strict';

const UI = (() => {
  const $app = () => document.getElementById('app');
  const $modal = () => document.getElementById('modal');
  let tab = 'home';
  let pickTeam = 0, newLen = 17, newOvr = [];
  const st = {
    teamView: null, teamSub: 'lineup', depthEdit: false, cutMode: false, depthSel: null,
    lead: { cat: 'py', season: null, scope: 'ALL', po: false, active: false, limit: 50 },
    schedWeek: null, draftPos: 'ALL', faPos: 'ALL', draftSort: 'best', faSort: 'ovr', allYear: null, apTeam: 'AP1', pbSide: null,
    card: { pid: null, tab: 'stats' }, tr: { tid: null, give: [], get: [], pos: { give: 'ALL', get: 'ALL' }, side: 'get', msg: '' },
  };

  const LS = () => League.state;
  const T = (id) => League.team(id);
  const AW = League.AW;
  const esc = U.esc;
  const has = (v) => v !== null && v !== undefined;
  const logo = (tid, cls = 'logo') => `<img class="px ${cls}" src="${Sprites.teamLogoURL(tid)}" alt="">`;
  const pname = (p) => `${p.fn} ${p.ln}`;
  const isMine = (p) => !!p && p.st === 'A' && p.team === LS().user; // on your team right now: stands out in every list
  const plink = (p, short) => p ? `<span class="clk${isMine(p) ? ' mine' : ''}" data-player="${p.id}">${esc(short ? p.fn[0] + '. ' + p.ln : pname(p))}</span>` : '—';
  const tlink = (tid, full) => `<span class="clk" data-team="${tid}">${esc(full ? T(tid).city + ' ' + T(tid).name : T(tid).name)}</span>`;
  const mini = (p) => `<img class="px mini" src="${Sprites.portraitURL(p)}" alt="">`;
  const teamOf = (p) => (has(p.team) ? p.team : p.lastTeam);
  const FA_T = { c1: '#454b5c', c2: '#22252e', name: 'Free Agent', abbr: 'FA', city: '' };
  function starsHTML(ovr) {
    const s = League.stars(ovr);
    return `<span class="stars">${'★'.repeat(Math.floor(s))}${s % 1 ? '<span class="half">★</span>' : ''}</span>`;
  }
  const fmtHt = (h) => `${Math.floor(h / 12)}'${h % 12}"`;
  const recStr = (r) => `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`;
  const textOn = (hex) => (U.luminance(hex) > 0.62 ? '#111' : '#fff');
  const inkOn = (hex) => `color:${textOn(hex)}${textOn(hex) === '#111' ? ';--sh:none' : ''}`; // dark text on a light team color needs no black shadow
  const fmtN = (n) => Number(n || 0).toLocaleString('en-US');

  // ================================================================ award look-up (icon, color, short label)
  const AWM = {
    [AW.HOF]: { ic: 'hof', t: '#f2c230', s: 'HOF', cls: 'hof' },
    [AW.MVP]: { ic: 'trophy', t: '#f2c230', s: 'MVP', cls: 'mvp' },
    [AW.OPOY]: { ic: 'fball', t: '#f2c230', s: 'OPOTY', cls: 'poy' },
    [AW.DPOY]: { ic: 'shield', t: '#f2c230', s: 'DPOTY', cls: 'poy' },
    [AW.ROY]: { ic: 'badge', t: '#f2c230', s: 'ROTY', cls: 'roy' },
    [AW.OROY]: { ic: 'fball', t: '#cfd6e0', s: 'OROTY', cls: 'roy' },
    [AW.DROY]: { ic: 'shield', t: '#cfd6e0', s: 'DROTY', cls: 'roy' },
    [AW.BMVP]: { ic: 'trophy', t: '#e39b4a', s: 'BOWL MVP', cls: 'bmvp' },
    [AW.AP1]: { ic: 'star', t: '#f2c230', s: 'ALL-PRO', cls: 'ap' },
    [AW.AP2]: { ic: 'star', t: '#cfd6e0', s: 'ALL-PRO 2ND', cls: 'ap2' },
    [AW.PB]: { ic: 'star', t: '#5aa0ff', s: 'PRO BOWL', cls: 'pb' },
    [AW.PBMVP]: { ic: 'trophy', t: '#5aa0ff', s: 'PRO BOWL MVP', cls: 'pb' },
  };
  const AW_ORDER = [AW.HOF, AW.MVP, AW.OPOY, AW.DPOY, AW.BMVP, AW.ROY, AW.OROY, AW.DROY, AW.AP1, AW.AP2, AW.PBMVP, AW.PB];
  const awMeta = (n) => AWM[n] || { ic: 'medal', t: '#cfd6e0', s: n.toUpperCase(), cls: '' };
  const ICON = {
    ring: () => Sprites.iconURL('ring', '#f2c230', '#7fd7ff'),
    pbRing: () => Sprites.iconURL('ring', '#cfd6e0', '#ff5a5a'),
  };
  function awardGroups(p) {
    const g = {};
    p.aw.forEach((a) => { (g[a.n] = g[a.n] || []).push(a.y); });
    return Object.keys(g).sort((a, b) => {
      const ia = AW_ORDER.indexOf(a), ib = AW_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    }).map((n) => ({ n, ys: g[n] }));
  }

  // compact row of trophies for small cards
  function trophyStrip(p, max = 6) {
    const items = [];
    if (p.rings.length) items.push(`<span class="ts" title="${p.rings.length}× ${DATA.bowlName} champion"><img class="px" src="${ICON.ring()}">${p.rings.length > 1 ? p.rings.length : ''}</span>`);
    if (p.pbRings && p.pbRings.length) items.push(`<span class="ts" title="${p.pbRings.length}× Pro Bowl ring"><img class="px" src="${ICON.pbRing()}">${p.pbRings.length > 1 ? p.pbRings.length : ''}</span>`);
    for (const g of awardGroups(p)) {
      const m = awMeta(g.n);
      items.push(`<span class="ts" title="${g.ys.length}× ${esc(g.n)}"><img class="px" src="${Sprites.iconURL(m.ic, m.t)}">${g.ys.length > 1 ? g.ys.length : ''}</span>`);
    }
    if (!items.length) return '';
    return `<div class="pc-tro">${items.slice(0, max).join('')}${items.length > max ? `<span class="ts more">+${items.length - max}</span>` : ''}</div>`;
  }

  // ================================================================ Retro-style player card
  // o: { slot, cls, line, actions, act, sel, team }
  function pcard(p, o = {}) {
    const tid = has(o.team) ? o.team : teamOf(p);
    const t = has(tid) ? T(tid) : FA_T;
    const ovr = p.st === 'P' ? p.scout : p.ovr;
    const attr = o.act ? `data-act="${o.act}" data-pid="${p.id}"` : `data-player="${p.id}"`;
    const tags = [];
    if (p.inj) tags.push(`<span class="tag hurt">OUT ${p.inj.w}W</span>`);
    if (p.exp === 0 && p.st === 'A') tags.push('<span class="tag">R</span>');
    if (p.st === 'R') tags.push(p.hof ? '<span class="tag gold">HOF</span>' : '<span class="tag">RET</span>');
    return `<div class="pc ${o.cls || ''} ${isMine(p) ? 'mine' : ''} ${o.sel ? 'sel' : ''}" ${attr} style="--c1:${t.c1};--c2:${t.c2};--tx:${textOn(t.c1)}${textOn(t.c1) === '#111' ? ';--sh:none' : ''}">
      <div class="pc-top"><span class="pc-pos">${esc(o.slot || p.pos)}</span><span class="pc-num">${p.num ? '#' + p.num : ''}</span></div>
      <div class="pc-por"><img class="px" src="${Sprites.portraitURL(p)}" alt=""><div class="pc-ovr">${ovr}</div>${tags.length ? `<div class="pc-tags">${tags.join('')}</div>` : ''}</div>
      <div class="pc-name">${esc(p.fn[0] + '. ' + p.ln)}</div>
      <div class="pc-stars">${starsHTML(ovr)}</div>
      ${o.line !== undefined ? `<div class="pc-line">${o.line}</div>` : ''}
      ${trophyStrip(p, o.cls && o.cls.includes('sm') ? 4 : 6)}
      ${o.actions ? `<div class="pc-act">${o.actions}</div>` : ''}
    </div>`;
  }

  function statShort(p, s) {
    if (!s || !s.gp) return `AGE ${p.age} · ${p.exp === 0 ? 'ROOKIE' : p.exp + ' YRS'}`;
    switch (p.pos) {
      case 'QB': return `${fmtN(s.py)} YDS · ${s.ptd || 0} TD`;
      case 'RB': return `${fmtN(s.ry)} YDS · ${(s.rtd || 0) + (s.rctd || 0)} TD`;
      case 'WR': case 'TE': return `${s.rec || 0} REC · ${fmtN(s.rcy)} YDS`;
      case 'OL': return `${s.gp} GAMES`;
      case 'K': return `${s.fgm || 0}/${s.fga || 0} FG`;
      case 'P': return `${s.pnt ? (s.pny / s.pnt).toFixed(1) : '0.0'} AVG`;
      default: return `${s.tkl || 0} TKL · ${s.sck || 0} SCK · ${s.dint || 0} INT`;
    }
  }

  function retLine(p) {
    const s = p.s[LS().year] || {};
    return s.kr || s.pr ? `${s.kr || 0} KR ${s.kry || 0} · ${s.pr || 0} PR ${s.pry || 0}` : `SPD ${p.a.spd} · AGI ${p.a.agi}`;
  }
  function pickReturner() {
    const tid = LS().user, now = League.returner(tid);
    $modal().innerHTML = `<div class="modal-box"><button class="btn sm warn modal-close" data-act="closemodal">✕</button><div class="card-body">
      <h2>CHOOSE YOUR RETURN MAN</h2><p class="muted">He fields kickoffs and punts, and you run with him. Speed and agility matter most. Fastest players first; starters can do it too, but they tire sooner.</p>
      <div class="card-row own">${League.returnMen(tid).map((p) => pcard(p, { cls: 'sm', act: 'setret', sel: now && now.id === p.id, line: `SPD ${p.a.spd} · AGI ${p.a.agi}<br>STA ${p.a.sta}` })).join('')}</div></div></div>`;
    $modal().classList.remove('hidden');
  }

  // ================================================================ Madden-style lineup (formation of cards)
  // d = depth object {QB:[...], ...}. opts: { edit, cut, line(p), team(p) }
  const cutBtn = (p) => `<button class="btn sm warn" data-act="release" data-pid="${p.id}">CUT</button>`;
  function lineup(d, opts = {}) {
    const card = (p, slot) => {
      if (!p) return `<div class="pc sm empty"><div class="pc-top"><span class="pc-pos">${slot}</span></div><div class="pc-empty">EMPTY</div></div>`;
      return pcard(p, {
        slot, cls: 'sm', line: opts.line ? opts.line(p) : statShort(p, p.s[LS().year]),
        act: opts.edit ? 'depthpick' : null, sel: opts.edit && st.depthSel === p.id, team: opts.team ? opts.team(p) : undefined, actions: opts.cut ? cutBtn(p) : '',
      });
    };
    const cell = (c, r, html) => `<div class="cell" style="grid-column:${c};grid-row:${r}">${html}</div>`;
    const off = [
      cell('1', 2, card(d.WR[0], 'WR')),
      ...[0, 1, 2, 3, 4].map((i) => cell(String(3 + i), 2, card(d.OL[i], ['LT', 'LG', 'C', 'RG', 'RT'][i]))),
      cell('8', 2, card(d.TE[0], 'TE')), cell('9', 2, card(d.WR[1], 'WR')),
      cell('2', 3, card(d.WR[2], 'SLOT')), cell('5', 3, card(d.QB[0], 'QB')), cell('5', 4, card(d.RB[0], 'RB')),
    ];
    const def = [
      cell('3', 1, card(d.S[0], 'FS')), cell('7', 1, card(d.S[1], 'SS')),
      cell('1', 2, card(d.CB[0], 'CB')), cell('3', 2, card(d.LB[0], 'OLB')), cell('5', 2, card(d.LB[1], 'MLB')), cell('7', 2, card(d.LB[2], 'OLB')), cell('9', 2, card(d.CB[1], 'CB')),
      ...[0, 1, 2, 3].map((i) => cell(String([3, 4, 6, 7][i]), 3, card(d.DL[i], ['DE', 'DT', 'DT', 'DE'][i]))),
    ];
    return `
      <h3 class="lu-h">OFFENSE</h3>
      <div class="scroll-x"><div class="formation"><div class="los" style="grid-row:1"></div>${off.join('')}</div></div>
      <h3 class="lu-h">DEFENSE</h3>
      <div class="scroll-x"><div class="formation def">${def.join('')}<div class="los" style="grid-row:4"></div></div></div>
      <h3 class="lu-h">SPECIAL TEAMS</h3>
      <div class="card-row">${card(d.K[0], 'K')}${card(d.P[0], 'P')}${opts.ret ? pcard(opts.ret, { slot: 'RETURN', cls: 'sm', line: retLine(opts.ret), actions: opts.pickRet ? '<button class="btn sm" data-act="retpick">CHANGE</button>' : '' }) : ''}</div>`;
  }

  function reserves(d, opts = {}) {
    let html = '';
    for (const pos of DATA.posOrder) {
      const rest = d[pos].slice(DATA.positions[pos].start);
      if (!rest.length) continue;
      html += `<div class="res-group"><div class="rg-h">${pos}</div><div class="card-row">${rest.map((p) => pcard(p, {
        cls: 'sm', line: statShort(p, p.s[LS().year]), act: opts.edit ? 'depthpick' : null, sel: opts.edit && st.depthSel === p.id,
        actions: opts.cut ? cutBtn(p) : '',
      })).join('')}</div></div>`;
    }
    return html || '<p class="muted">No reserves.</p>';
  }

  function depthFromIds(ids) {
    const d = {};
    for (const pos of DATA.posOrder) d[pos] = [];
    for (const id of ids || []) { const p = League.player(id); if (p) d[p.pos].push(p); }
    return d;
  }

  // ================================================================ title / new game
  function title() {
    Game.stop();
    document.getElementById('gameWrap').classList.add('hidden');
    $app().classList.remove('hidden');
    const last = Slots.last();
    $app().innerHTML = `
      <div class="title-screen">
        <canvas id="titleCanvas" class="title-field px" width="240" height="96"></canvas>
        <div class="logo-big">OVERDRIVE<br><span>FOOTBALL</span></div>
        <div class="tagline">THE ${DATA.leagueName.toUpperCase()}</div>
        <div class="title-btns">
          ${last ? `<button class="btn go big" data-act="continue">CONTINUE<small>${esc(Slots.label(Slots.info(last)).toUpperCase())}</small></button>
          <button class="btn big" data-act="saves">ALL SAVES (${Slots.ids.filter(Slots.has).length}/${Slots.N})</button>` : ''}
          <button class="btn big" data-act="newgame">NEW FRANCHISE</button>
          <button class="btn alt" data-act="importsave">IMPORT SAVE FILE</button>
        </div>
        <button class="btn alt" data-act="full">FULL SCREEN</button>
        <button class="btn alt hidden" id="installBtn">INSTALL ON THIS COMPUTER</button>
        <p class="muted sync-note">${esc(Cloud.note)}</p>
        <claude-share></claude-share>
      </div>`;
    drawTitleCanvas();
    offerInstall();
  }
  // inside the Claude desktop app the game can be installed as its own window
  async function offerInstall() {
    try {
      const d = window.claude && window.claude.use && await window.claude.use('desktop');
      const b = document.getElementById('installBtn');
      if (!d || !d.install || !b || (await d.install.state()) !== 'available') return;
      b.classList.remove('hidden');
      b.onclick = () => d.install.request();
    } catch (e) { /* not in the desktop app */ }
  }

  function drawTitleCanvas() {
    const c = document.getElementById('titleCanvas');
    if (!c) return;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    for (let i = 0; i < 12; i++) { x.fillStyle = i % 2 ? '#3a8f37' : '#3f9a3c'; x.fillRect(i * 20, 0, 20, 96); }
    x.fillStyle = '#f4f4f4';
    for (let i = 0; i <= 12; i++) x.fillRect(i * 20, 0, 1, 96);
    x.fillRect(0, 0, 240, 2); x.fillRect(0, 94, 240, 2);
    const teams = DATA.teams;
    const a = U.pick(teams.filter((t) => t.conf === 'WFC')), b = U.pick(teams.filter((t) => t.conf === 'EFC'));
    const kitA = { helmet: a.c1, jersey: a.c1, trim: a.c2, pants: '#ececec', socks: a.c1 };
    const kitB = { helmet: b.c1, jersey: '#f4f4f4', trim: b.c1, pants: b.c2, socks: b.c1 };
    for (let i = 0; i < 6; i++) {
      const s1 = Sprites.playerSprite(kitA, U.randInt(0, 5), 1 + (i % 2));
      x.drawImage(s1.right, 70 + (i % 3) * 14 - Math.floor(i / 3) * 30, 18 + i * 11);
      const s2 = Sprites.playerSprite(kitB, U.randInt(0, 5), (i % 2) + 1);
      x.drawImage(s2.left, 140 + (i % 3) * 10 + Math.floor(i / 3) * 24, 20 + i * 11);
    }
    x.fillStyle = '#8b5a2b'; x.fillRect(118, 30, 4, 2); x.fillStyle = '#121212'; x.fillRect(118, 32, 4, 1);
  }

  // ================================================================ list of saves
  function savesScreen() {
    const when = (t) => (t > 1 ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
    const phase = (i) => (i.ph === 'regular' ? `WEEK ${i.wk + 1}` : i.ph === 'probowl' ? 'PRO BOWL' : i.ph.toUpperCase());
    const row = (n) => {
      if (!Slots.has(n)) return `<div class="save-row empty"><b>SAVE ${n}</b><span class="muted">Empty</span></div>`;
      const i = Slots.info(n), t = i && DATA.teams[i.u];
      return `<div class="save-row" style="--c1:${t ? t.c1 : '#444'}">
        ${t ? `<img class="px" src="${Sprites.teamLogoCanvas(t).toDataURL()}" alt="">` : ''}
        <div class="sv-t"><b>SAVE ${n}${t ? ' · ' + esc(t.name.toUpperCase()) : ''}</b>
          ${i ? `<span>${i.y} ${phase(i)}${i.live ? ' · <span class="gold">GAME IN PROGRESS</span>' : ''}</span><small>${esc(i.coach)} · ${i.w}-${i.l}${i.t ? '-' + i.t : ''}${i.rings ? ` · ${i.rings} title${i.rings > 1 ? 's' : ''}` : ''}${when(i.at) ? ' · saved ' + when(i.at) : ''}</small>` : ''}</div>
        <div class="sv-b"><button class="btn go" data-act="svplay" data-n="${n}">PLAY</button>
          <button class="btn sm alt" data-act="svcopy" data-n="${n}">COPY</button>
          <button class="btn sm alt" data-act="svexport" data-n="${n}">EXPORT</button>
          <button class="btn sm warn" data-act="svdelete" data-n="${n}">DELETE</button></div></div>`;
    };
    $app().innerHTML = `<div class="content saves-screen"><div class="panel"><h2>SAVES</h2>
        <p class="muted">Each franchise has its own save. A new or imported franchise always goes into an empty one. COPY makes a backup you can go back to.</p>
        ${Slots.ids.map(row).join('')}
        <p class="muted sync-note">${esc(Cloud.note)}</p></div>
      <div class="center"><button class="btn alt big" data-act="title">◀ BACK</button> <button class="btn big" data-act="newgame">NEW FRANCHISE</button> <button class="btn alt big" data-act="importsave">IMPORT SAVE FILE</button></div></div>`;
  }
  const noRoom = () => { savesScreen(); Dialog.tell(`All ${Slots.N} saves are in use. Delete one you no longer need first (export it if you want a backup).`); };
  async function openSave(n) {
    if (!n) return title();
    try { await Slots.open(n); } catch (e) { console.error(e); return Dialog.tell('That save could not be opened.'); }
    if (!League.load()) return Dialog.tell('That save could not be opened.');
    Object.assign(st.tr, { give: [], get: [], msg: '' }); st.teamView = null; st.schedWeek = null; st.depthSel = null;
    tab = 'home'; render(); window.scrollTo(0, 0);
  }

  function newGameScreen() {
    const card = (t, i) => `
      <div class="team-card ${i === pickTeam ? 'sel' : ''}" data-act="pickteam" data-i="${i}" style="background:${t.c1};${inkOn(t.c1)}">
        <img class="px" src="${Sprites.teamLogoCanvas(t).toDataURL()}" alt="">
        <div class="tn">${esc(t.name.toUpperCase())}</div>
        <div class="tc">${esc(t.city)}</div><div class="to">OVR ${newOvr[i]}</div>
      </div>`;
    const conf = (c) => `<h2>${DATA.conferences[c].name.toUpperCase()} (${c})</h2>
      ${DATA.divisions.map((d) => `<h3 class="div-h">${c} ${d.toUpperCase()}</h3><div class="team-grid">${DATA.teams.map((t, i) => (t.conf === c && t.div === d ? card(t, i) : '')).join('')}</div>`).join('')}`;
    $app().innerHTML = `
      <div class="content">
        <div class="panel"><h2>NEW FRANCHISE</h2>
          <p>Pick the team you will coach in the ${DATA.leagueName}. Every player on all ${DATA.teams.length} teams is tracked — stats, awards and rings persist season after season.</p>
          <label>Coach name: <input type="text" id="coachName" value="Coach ${esc(DATA.lastNames[U.randInt(0, 80)])}" maxlength="24"></label>
          <label>Season: <select id="seasonLen">${League.SEASON_LENGTHS.map((n) => `<option value="${n}" ${n === newLen ? 'selected' : ''}>${n} games</option>`).join('')}</select></label>
        </div>
        <div class="panel">${conf('WFC')}<br>${conf('EFC')}</div>
        <div class="center">
          <button class="btn alt big" data-act="title">◀ BACK</button>
          <button class="btn go big" data-act="startleague">START AS THE ${esc(DATA.teams[pickTeam].name.toUpperCase())} ▶</button>
        </div>
      </div>`;
  }

  // ================================================================ hub
  function phaseLabel() {
    const L = LS();
    if (L.phase === 'regular') return `${L.year} SEASON<br>WEEK ${Math.min(L.week + 1, League.WEEKS)} OF ${League.WEEKS}`;
    if (L.phase === 'playoffs') return `${L.year} PLAYOFFS<br>${L.po.names[L.po.round].toUpperCase()}`;
    if (L.phase === 'probowl') return `${L.year} SEASON<br>PRO BOWL`;
    if (L.phase === 'awards') return `${L.year} SEASON<br>AWARDS`;
    if (L.phase === 'draft') return `${L.year + 1} OFL DRAFT<br>PICK ${Math.min(L.draft.pick + 1, L.draft.order.length)}`;
    return `${L.year} OFFSEASON<br>PREPARE FOR ${L.year + 1}`;
  }

  function render() {
    const L = LS();
    if (!L) return title();
    const t = T(L.user);
    const rec = League.standings()[L.user];
    const nOff = League.offers().length;
    const tabs = [['home', 'HOME'], ['roster', 'ROSTER'], ['standings', 'STANDINGS'], ['schedule', 'SCHEDULE'], ['leaders', 'LEADERS'],
      ['teams', 'TEAMS'], ['history', 'HISTORY'], ['replays', 'REPLAYS'], ['trade', nOff ? `TRADES (${nOff})` : 'TRADES'], ['fa', 'FREE AGENTS'], ['settings', 'SETTINGS']];
    const hot = (k) => (k === 'home' && ['draft', 'awards', 'offseason', 'probowl'].includes(L.phase)) || (k === 'trade' && nOff > 0);
    $app().innerHTML = `
      <div class="hub-head" style="background:${t.c1}; border-bottom:6px solid ${t.c2}; ${inkOn(t.c1)}">
        ${logo(L.user, '')}
        <div><div class="hn">${esc(t.city.toUpperCase())} ${esc(t.name.toUpperCase())}</div>
          <div class="hs">${esc(L.coach.name)} · ${L.phase === 'regular' || L.phase === 'playoffs' ? recStr(rec) : 'Career ' + L.coach.w + '-' + L.coach.l + (L.coach.t ? '-' + L.coach.t : '')} · ${t.conf}${t.div ? ' ' + t.div : ''}</div></div>
        <div class="spacer"></div>
        <div class="yr">${phaseLabel()}</div>
      </div>
      <div class="nav">${tabs.map(([k, n]) => `<button data-nav="${k}" class="${tab === k ? 'on' : ''} ${hot(k) ? 'hot' : ''}">${n}</button>`).join('')}
        <button data-act="title" style="margin-left:auto">MENU</button></div>
      <div class="content" id="tabContent"></div>`;
    const c = document.getElementById('tabContent');
    const fn = { home, roster: () => teamPage(L.user), standings, schedule, leaders, teams, history, replays, trade: trades, fa: freeAgents, settings }[tab] || home;
    c.innerHTML = fn();
    afterRender();
  }

  function afterRender() {
    document.querySelectorAll('[data-change]').forEach((el) => {
      el.onchange = () => onChange(el.dataset.change, el.value, el);
    });
  }

  // ================================================================ home
  function home() {
    const L = LS();
    if (L.phase === 'probowl') return proBowlScreen();
    if (L.phase === 'awards') return awardsCeremony();
    if (L.phase === 'draft') return draftRoom();
    if (L.phase === 'offseason') return offseason();
    const g = League.userGame();
    const st_ = League.standings();
    let main = '';
    if (g) {
      const side = (tid) => {
        const r = League.teamRating(tid);
        return `<div class="side">${logo(tid, 'px')}<div class="tn">${esc(T(tid).name.toUpperCase())}</div>
          <div>${recStr(st_[tid])}</div><div class="rt">OFF ${r.off} · DEF ${r.def}</div></div>`;
      };
      const lv = League.liveGame(g);
      if (lv) main = liveHTML(g, lv, L.phase === 'playoffs' ? g.label || '' : 'WEEK ' + (L.week + 1), 'play');
      else main = `<div class="panel center">
        <h2>${L.phase === 'playoffs' ? esc(g.label || '').toUpperCase() : 'WEEK ' + (L.week + 1)} — NEXT GAME</h2>
        <div class="matchup">${side(g.a)}<div class="vs">@</div>${side(g.h)}</div>
        <button class="btn go big" data-act="play">▶ PLAY GAME</button>
        <button class="btn alt big" data-act="simgame">SIM GAME</button>
        ${L.phase === 'regular' ? '<br><button class="btn alt sm" data-act="simseason">SIM TO END OF REGULAR SEASON</button>' : ''}
      </div>`;
    } else if (L.phase === 'playoffs') {
      const alive = League.currentGames().some((x) => x.h === L.user || x.a === L.user);
      const bye = L.po.round === 0 && L.po.seeds.WFC.length % 2 === 1 && (L.po.seeds.WFC[0] === L.user || L.po.seeds.EFC[0] === L.user);
      main = `<div class="panel center"><h2>${esc(L.po.names[L.po.round].toUpperCase())}</h2>
        <p>${bye ? 'Your team earned a first-round BYE as the #1 seed! Watch the Wild Card round.' : alive ? '' : 'Your season is over. Sim the rest of the playoffs to crown a champion.'}</p>
        <button class="btn go big" data-act="simround">SIM ${esc(L.po.names[L.po.round].toUpperCase())}</button></div>`;
    } else if (L.phase === 'regular') {
      main = `<div class="panel center"><h2>WEEK ${L.week + 1} — BYE WEEK</h2>
        <p>Your team has the week off. Injured players still get a week closer to coming back.</p>
        <button class="btn go big" data-act="simround">SIM WEEK ${L.week + 1}</button>
        <br><button class="btn alt sm" data-act="simseason">SIM TO END OF REGULAR SEASON</button></div>`;
    }
    let results = '';
    const prev = L.phase === 'regular' ? L.schedule[L.week - 1] : (L.po && L.po.rounds[L.po.round - 1]) || (L.phase === 'playoffs' ? L.schedule[League.WEEKS - 1] : null);
    if (prev && prev.length) results = `<div class="panel"><h2>LATEST RESULTS</h2><div class="res-list">${prev.map(resChip).join('')}</div></div>`;
    const last = L.lastResult ? League.findGame(L.lastResult.gid) : null;
    let lastHTML = '';
    if (last && last.g.done) {
      const g2 = last.g;
      const us = g2.h === L.user ? g2.hs : g2.as, them = g2.h === L.user ? g2.as : g2.hs;
      const opp = g2.h === L.user ? g2.a : g2.h;
      lastHTML = `<div class="panel"><h2>LAST GAME</h2>
        <div class="pix" style="font-size:16px;margin:8px 0"><span class="${us > them ? 'good' : us < them ? 'bad' : ''}">${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}</span> ${g2.h === L.user ? 'vs' : '@'} ${esc(T(opp).name)}</div>
        <button class="btn sm" data-box="${g2.id}">VIEW BOX SCORE</button></div>`;
    }
    const out = [L.user, g ? (g.h === L.user ? g.a : g.h) : null].filter(has).map((tid) => [tid, League.roster(tid).filter((p) => p.inj).sort((a, b) => b.ovr - a.ovr)]).filter((x) => x[1].length);
    if (out.length) lastHTML += `<div class="panel"><h2>INJURIES</h2>${out.map(([tid, men]) => `<p>${logo(tid)}${men.map((p) => `${p.pos} ${plink(p, 1)} <small>${esc(p.inj.n)}, ${p.inj.w} wk</small>`).join(' · ')}</p>`).join('')}</div>`;
    const conf = T(L.user).conf, my = T(L.user).div;
    const cs = my ? League.divStandings(conf).divs[my] : League.confStandings(conf);
    const ministand = `<div class="panel"><h2>${conf} ${my ? my.toUpperCase() : 'STANDINGS'}</h2><table class="tbl"><tr><th>#</th><th>TEAM</th><th class="num">W-L-T</th><th class="num">PF</th><th class="num">PA</th></tr>
      ${cs.map((r, i) => `<tr class="${r.id === L.user ? 'me' : ''}"><td>${i + 1}</td><td>${logo(r.id)}${tlink(r.id)}</td><td class="num">${recStr(r)}</td><td class="num">${r.pf}</td><td class="num">${r.pa}</td></tr>`).join('')}</table></div>`;
    return `${main}${offersPanel()}${leadersMini()}<div class="row"><div class="col">${lastHTML}${results}${newsPanel()}</div><div class="col" style="flex:0 1 420px">${ministand}</div></div>`;
  }

  // a game you left before it was over: it can only be finished
  function liveHTML(g, lv, name, act) {
    const m = lv.m, line = (tid) => `<div class="side">${logo(tid, 'px')}<div class="tn">${esc(T(tid).name.toUpperCase())}</div><div class="pix" style="font-size:22px;margin-top:8px">${m.score[tid]}</div></div>`;
    return `<div class="panel center"><h2>${esc(name.toUpperCase())} — GAME IN PROGRESS</h2>
      <div class="matchup">${line(g.a)}<div class="vs">${m.over ? 'FINAL' : `${m.quarter > 4 ? 'OT' : 'Q' + m.quarter}<br>${U.fmtClock(m.time)}`}</div>${line(g.h)}</div>
      <button class="btn go big" data-act="${act}">▶ RESUME GAME</button>
      <p class="muted">This game is saved after every play.</p></div>`;
  }

  function resChip(g) {
    if (!g.done) return `<div class="res"><div class="ln"><span>${logo(g.a)}${esc(T(g.a).name)}</span><span>—</span></div><div class="ln"><span>${logo(g.h)}${esc(T(g.h).name)}</span><span>—</span></div></div>`;
    const aw = g.as > g.hs, hw = g.hs > g.as;
    return `<div class="res" data-box="${g.id}">
      <div class="ln ${aw ? 'w' : 'l'}"><span>${logo(g.a)}${esc(T(g.a).name)}</span><b>${g.as}</b></div>
      <div class="ln ${hw ? 'w' : 'l'}"><span>${logo(g.h)}${esc(T(g.h).name)}</span><b>${g.hs}</b></div>
      ${g.ot ? '<small>OT</small>' : ''}${g.label ? `<small> ${esc(g.label)}</small>` : ''}</div>`;
  }

  function newsPanel() {
    const L = LS();
    return `<div class="panel"><h2>LEAGUE NEWS</h2><ul class="news">${L.news.slice(0, 30).map((n) => `<li><span class="nw">${n.y}</span>${esc(n.text)}</li>`).join('')}</ul></div>`;
  }

  function leadersMini() {
    const L = LS();
    const cats = ['py', 'ry', 'rcy', 'sck', 'dint'];
    const cards = cats.map((k) => {
      const r = League.leaders(k, L.year, 'ALL').rows[0];
      const cat = League.STAT_CATS.find((c) => c.k === k);
      return r ? pcard(r.p, { cls: 'sm', team: r.s.t, slot: cat.label.toUpperCase(), line: `<b class="gold">${cat.f(r.v)}</b>` }) : '';
    }).join('');
    if (!cards) return '';
    return `<div class="panel"><h2>${L.year} LEAGUE LEADERS</h2><div class="card-row">${cards}</div>
      <button class="btn sm" data-nav="leaders">ALL LEADERBOARDS</button></div>`;
  }

  // ================================================================ Pro Bowl
  function proBowlScreen() {
    const L = LS();
    const pb = L.pb;
    const myConf = T(L.user).conf;
    const myPB = League.PB_OF[myConf];
    const side = st.pbSide || myPB;
    const g = pb.game;
    const mine = [];
    for (const pos in pb.rosters[myPB]) for (const id of pb.rosters[myPB][pos]) { const p = League.player(id); if (p && p.team === L.user) mine.push(p); }
    const pbt = T(side);
    const lv = League.liveGame(g);
    return `${lv ? liveHTML(g, lv, `${pb.y} Pro Bowl`, 'playpb') : ''}<div class="panel center" style="background:linear-gradient(90deg, ${T('PBW').c1} 0 50%, ${T('PBE').c1} 50% 100%)">
        <img class="px" src="${Sprites.iconURL('star', '#5aa0ff')}" style="width:56px">
        <div class="pix" style="font-size:20px;margin:10px 0;text-shadow:3px 3px 0 #000">${pb.y} PRO BOWL</div>
        <div class="pix" style="font-size:11px;text-shadow:2px 2px 0 #000">WFC ALL-STARS VS EFC ALL-STARS</div>
        <p style="text-shadow:2px 2px 0 #000">The ${DATA.bowlName} is over. The best players from each conference meet in a real game — the winning side earns a <b>Pro Bowl ring</b>. You coach the ${esc(T(myPB).name)}.</p>
        ${lv ? '' : `<button class="btn go big" data-act="playpb">▶ PLAY PRO BOWL</button>
        <button class="btn alt big" data-act="simpb">SIM PRO BOWL</button>`}
      </div>
      ${mine.length ? `<div class="panel own"><h2>YOUR PRO BOWLERS (${mine.length})</h2><div class="card-row">${mine.map((p) => pcard(p, { line: statShort(p, p.s[L.year]) })).join('')}</div></div>` : ''}
      <div class="tabs">${['PBW', 'PBE'].map((s) => `<button data-act="pbside" data-side="${s}" class="${side === s ? 'on' : ''}">${esc(T(s).name.toUpperCase())}</button>`).join('')}</div>
      <div class="panel" style="border-top:6px solid ${pbt.c1}"><h2>${esc(pbt.name.toUpperCase())} — STARTERS</h2>${lineup(League.depth(side), { ret: League.returner(side) })}
        <h3 class="lu-h">RESERVES</h3>${reserves(League.depth(side))}</div>
      <p class="muted center">Pro Bowl stats show in the box score but do not count toward season or career totals.${g ? '' : ''}</p>`;
  }

  // ================================================================ awards ceremony, draft, offseason
  function awardCard(k, label, y) {
    const aw = LS().awards[y] || {};
    const p = aw[k] ? League.player(aw[k]) : null;
    if (!p) return '';
    const s = (k === 'PBMVP' ? null : p.s[y]) || {};
    const m = awMeta(k === 'BMVP' ? AW.BMVP : AW[k]);
    return `<div class="award-big ${m.cls}">
      <div class="ab-h"><img class="px" src="${Sprites.iconURL(m.ic, m.t)}"><span>${label}</span></div>
      ${pcard(p, { team: has(s.t) ? s.t : undefined, line: k === 'PBMVP' || k === 'BMVP' ? 'GAME MVP' : statShort(p, s) })}
    </div>`;
  }

  function awardsCeremony() {
    const L = LS();
    const y = L.year;
    const ch = L.champs[L.champs.length - 1];
    const aw = L.awards[y] || {};
    const t = T(ch.t);
    const pbh = (L.pbHist || []).find((h) => h.y === y);
    const apIds = st.apTeam === 'AP2' ? aw.AP2 : (aw.AP1 || aw.ALL);
    return `<div class="panel center" style="background:${t.c1};${inkOn(t.c1)}">
        <img class="px" src="${Sprites.iconURL('trophy')}" style="width:72px">
        <div class="pix" style="font-size:20px;margin:10px 0;text-shadow:3px 3px 0 #000">${esc(t.city.toUpperCase())} ${esc(t.name.toUpperCase())}</div>
        <div class="pix" style="font-size:11px;text-shadow:2px 2px 0 #000">${y} ${DATA.bowlName.toUpperCase()} CHAMPIONS · ${ch.score} OVER THE ${esc(T(ch.ru).name.toUpperCase())}</div>
        ${pbh ? `<p style="text-shadow:2px 2px 0 #000">Pro Bowl: the ${esc(T(pbh.w).name)} won ${pbh.score}. <span class="clk" data-box="${pbh.gid}">Box score</span></p>` : ''}
      </div>
      <div class="panel"><h2>${y} ${DATA.leagueAbbr} AWARDS</h2><div class="award-grid">
        ${awardCard('MVP', 'MVP', y)}${awardCard('OPOY', 'OPOTY', y)}${awardCard('DPOY', 'DPOTY', y)}
        ${awardCard('ROY', 'ROTY', y)}${awardCard('OROY', 'OROTY', y)}${awardCard('DROY', 'DROTY', y)}
        ${awardCard('BMVP', 'BOWL MVP', y)}${awardCard('PBMVP', 'PRO BOWL MVP', y)}
      </div></div>
      <div class="panel"><h2>${y} ALL-PRO TEAM</h2>
        <div class="tabs">${[['AP1', '1ST TEAM'], ['AP2', '2ND TEAM']].map(([k, n]) => `<button data-act="apteam" data-k="${k}" class="${st.apTeam === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        ${apIds && apIds.length ? lineup(depthFromIds(apIds), { team: (p) => (p.s[y] ? p.s[y].t : undefined), line: (p) => statShort(p, p.s[y]) }) : '<p class="muted">—</p>'}</div>
      <div class="center"><button class="btn go big" data-act="todraft">GO TO THE ${y + 1} DRAFT ▶</button></div>`;
  }

  const sortSel = (key, now, opts) => `<select data-change="${key}" aria-label="Sort by">${opts.map(([v, n]) => `<option value="${v}" ${v === now ? 'selected' : ''}>SORT: ${n}</option>`).join('')}</select>`;
  function draftRoom() {
    const L = LS();
    const d = L.draft;
    const clock = League.onClock();
    const userOn = clock === L.user;
    const nTeams = L.teams.length;
    let avail = League.draftAvailable();
    if (st.draftPos !== 'ALL') avail = avail.filter((p) => p.pos === st.draftPos);
    // only what the scouts see, never his true rating
    const board = (p) => p.scout * 0.7 + p.spot * 0.3, by = { best: board, ovr: (p) => p.scout, pot: (p) => p.spot }[st.draftSort];
    avail.sort((a, b) => by(b) - by(a) || board(b) - board(a));
    const myPicks = d.order.map((t, i) => (t === L.user ? i + 1 : null)).filter((x) => x && x > d.pick);
    const cnt = {};
    for (const p of League.roster(L.user)) cnt[p.pos] = (cnt[p.pos] || 0) + 1;
    const needs = DATA.posOrder.filter((pos) => (cnt[pos] || 0) < DATA.positions[pos].roster).join(', ') || 'None';
    const ct = clock !== null ? T(clock) : null;
    const grade = (v) => v >= 85 ? 'A+' : v >= 79 ? 'A' : v >= 74 ? 'B+' : v >= 69 ? 'B' : v >= 64 ? 'C+' : v >= 59 ? 'C' : 'D';
    return `
      ${ct ? `<div class="clock-banner" style="background:${ct.c1}">ROUND ${Math.floor(d.pick / nTeams) + 1} · PICK ${d.pick + 1} · ON THE CLOCK: ${esc(ct.name.toUpperCase())}${userOn ? ' (YOU!)' : ''}${d.orig && d.orig[d.pick % nTeams] !== clock ? ` · FROM ${T(d.orig[d.pick % nTeams]).abbr}` : ''}</div>` : ''}
      ${offersPanel()}
      <div class="row">
        <div class="col" style="flex:3 1 600px">
          <div class="panel">
            <div class="filters">
              <h2 style="margin:0 12px 0 0">PROSPECTS</h2>
              <select data-change="draftPos">${['ALL', ...DATA.posOrder].map((p) => `<option ${p === st.draftPos ? 'selected' : ''}>${p}</option>`).join('')}</select>
              ${sortSel('draftSort', st.draftSort, [['best', 'BEST AVAILABLE'], ['ovr', 'OVERALL'], ['pot', 'POTENTIAL']])}
              ${!userOn ? '<button class="btn" data-act="draftsim">SIM TO MY PICK</button>' : ''}
              ${ct ? `<button class="btn" data-act="tradeasset" data-tid="${clock}" data-k="k${d.year}-${Math.floor(d.pick / nTeams) + 1}-${d.orig[d.pick % nTeams]}">${userOn ? 'TRADE THIS PICK' : 'TRADE FOR THIS PICK'}</button>` : ''}
              <button class="btn alt" data-act="draftauto">AUTO-DRAFT REST</button>
            </div>
            <p class="muted">Your picks: ${myPicks.length ? myPicks.map((x) => '#' + x).join(', ') : 'none left'} · Short on players at: ${needs}. The number on each card is the scouted overall; POT is the scouts' potential grade. Click a card for full college stats.</p>
            ${needsLine()}
            <div class="card-grid">${avail.slice(0, 60).map((p) => pcard(p, {
              cls: 'wide', line: `${esc(p.col.n)} · POT <b class="gold">${grade(p.spot)}</b><br><small>${collegeSummary(p)}</small>`,
              actions: userOn ? `<button class="btn sm go" data-act="draftpick" data-pid="${p.id}">DRAFT</button>` : '',
            })).join('')}</div>
          </div>
        </div>
        <div class="col" style="flex:1 1 280px">
          <div class="panel picklog"><h2>DRAFT BOARD</h2>
            <table class="tbl">${d.log.slice().reverse().map((x) => { const p = League.player(x.pid); return `<tr class="${x.t === L.user ? 'me' : ''}"><td>#${x.pk}</td><td>${logo(x.t)}</td><td>${p ? plink(p, true) : ''}</td><td>${p ? p.pos : ''}</td></tr>`; }).join('') || '<tr><td class="muted">No picks yet.</td></tr>'}</table>
          </div>
          ${tradeLog((L.trades || []).filter((x) => x.ph === 'draft' && x.y === L.year), 'DRAFT TRADES')}
        </div>
      </div>`;
  }

  function offseason() {
    const L = LS();
    const r = League.roster(L.user);
    const cnt = {};
    for (const p of r) cnt[p.pos] = (cnt[p.pos] || 0) + 1;
    const rows = DATA.posOrder.map((pos) => {
      const n = cnt[pos] || 0, need = DATA.positions[pos].roster, start = DATA.positions[pos].start;
      return `<tr><td>${pos}</td><td>${DATA.positions[pos].name}</td><td class="num ${n < start ? 'bad' : n < need ? 'gold' : 'good'}">${n}</td><td class="num">${need}</td></tr>`;
    }).join('');
    const rookies = r.filter((p) => p.dr && p.dr.y === L.year + 1 && !p.dr.und);
    return `<div class="panel center"><h2>${L.year} OFFSEASON</h2>
        <p>The draft is done. Sign free agents or release players, then begin the ${L.year + 1} season.<br>
        When the season starts, players age and develop, veterans may retire, and CPU teams fill out their rosters.</p>
        <button class="btn" data-nav="fa">FREE AGENTS</button> <button class="btn" data-nav="roster">MANAGE ROSTER</button>
        <button class="btn go big" data-act="newseason">BEGIN ${L.year + 1} SEASON ▶</button></div>
      ${offersPanel()}
      <div class="panel"><h2>YOUR DRAFT CLASS</h2>${rookies.length ? `<div class="card-row">${rookies.map((p) => pcard(p, { line: `RD ${p.dr.r} · PICK #${p.dr.pk}` })).join('')}</div>` : '<p class="muted">No picks.</p>'}</div>
      <div class="row">
        <div class="col"><div class="panel"><h2>ROSTER (${r.length}/${DATA.rosterMax})</h2><table class="tbl"><tr><th>POS</th><th></th><th class="num">HAVE</th><th class="num">TARGET</th></tr>${rows}</table>
          <p class="muted">Red = below the number of starters needed (empty slots are auto-filled with free agents).</p></div></div>
        <div class="col">${newsPanel()}</div>
      </div>`;
  }

  // ================================================================ team page / roster
  function keyAttrs(p) {
    const w = DATA.ovrWeights[p.pos];
    return Object.keys(w).sort((a, b) => w[b] - w[a]).slice(0, 3).map((k) => `<small>${k.toUpperCase()}</small> ${p.a[k]}`).join(' ');
  }
  function statSummary(p, s) {
    if (!s) return '';
    switch (p.pos) {
      case 'QB': return `${s.pc || 0}/${s.pa || 0}, ${s.py || 0} yds, ${s.ptd || 0} TD, ${s.pint || 0} INT`;
      case 'RB': return `${s.ry || 0} rush yds, ${(s.rtd || 0) + (s.rctd || 0)} TD, ${s.rec || 0} rec`;
      case 'WR': case 'TE': return `${s.rec || 0} rec, ${s.rcy || 0} yds, ${s.rctd || 0} TD`;
      case 'OL': return `${s.gp || 0} games`;
      case 'K': return `${s.fgm || 0}/${s.fga || 0} FG, ${s.xpm || 0}/${s.xpa || 0} XP`;
      case 'P': return `${s.pnt || 0} punts, ${s.pnt ? (s.pny / s.pnt).toFixed(1) : '0.0'} avg`;
      default: return `${s.tkl || 0} tkl, ${s.sck || 0} sck, ${s.dint || 0} INT`;
    }
  }

  function teamPage(tid) {
    const L = LS();
    const t = T(tid);
    const isUser = tid === L.user;
    const subs = [['lineup', 'DEPTH CHART'], ['list', 'FULL ROSTER'], ['needs', 'TEAM NEEDS'], ['hist', 'HISTORY'], ['franchise', 'FRANCHISE LEADERS']];
    const r = League.teamRating(tid);
    const rec = League.standings()[tid];
    let body = '';
    if (st.teamSub === 'hist') body = teamHistory(tid);
    else if (st.teamSub === 'franchise') body = franchiseLeaders(tid);
    else if (st.teamSub === 'needs') body = needsPage(tid);
    else if (st.teamSub === 'list') body = rosterTable(tid, isUser);
    else body = depthChart(tid, isUser);
    const titles = t.hist.filter((h) => /Champion$/.test(h.res)).map((h) => h.y);
    return `<div class="panel" style="background:${t.c1};${inkOn(t.c1)}">
        <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
          <img class="px" src="${Sprites.teamLogoURL(tid)}" style="width:96px">
          <div style="flex:1"><div class="pix" style="font-size:18px;text-shadow:2px 2px 0 #000">${esc(t.city.toUpperCase())} ${esc(t.name.toUpperCase())}</div>
            <div style="font-size:22px">${DATA.conferences[t.conf].name} · ${t.div ? t.div + ' · ' : ''}${recStr(rec)} · OVR ${r.ovr} (OFF ${r.off} / DEF ${r.def})</div>
            <div>${titles.map((y) => `<img class="px" src="${Sprites.iconURL('trophy')}" style="width:22px;vertical-align:middle" title="${y}"> ${y}`).join(' &nbsp; ') || ''}</div></div>
          ${!isUser ? `<button class="btn" data-act="tradewith" data-tid="${tid}">TRADE WITH THEM</button> <button class="btn alt" data-act="teamsback">◀ ALL TEAMS</button>` : ''}
        </div></div>
      <div class="tabs">${subs.map(([k, n]) => `<button data-act="teamsub" data-sub="${k}" class="${st.teamSub === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="panel ${isUser && st.teamSub !== 'franchise' ? 'own' : ''}">${body}</div>`;
  }

  const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // one line with your weakest positions; opens the full list
  function needsLine() {
    const need = League.teamNeeds(LS().user), rep = League.posReport(LS().user);
    return `<button class="needs" data-act="needs"><span>YOUR TEAM NEEDS</span>${need.map((q) => { const x = rep.find((r) => r.pos === q); return `<em><b>${q}</b> <small>${nth(x.rank)} of ${LS().teams.length}</small></em>`; }).join('') || '<small>none, every position is above average</small>'}<i>SEE ALL ▶</i></button>`;
  }
  function needsPage(tid) {
    const n = LS().teams.length, third = Math.ceil(n / 3), needs = League.teamNeeds(tid);
    const rows = League.posReport(tid).map((x) => {
      const P = DATA.positions[x.pos], low = x.men.length ? x.men.reduce((a, b) => (b.ovr < a.ovr ? b : a)) : null, d = -x.gap;
      return `<tr><td><b>${x.pos}</b>${needs.includes(x.pos) ? ' <span class="tag red">NEED</span>' : ''}</td><td class="num"><b>${x.me.toFixed(0)}</b></td><td class="num">${x.avg.toFixed(0)}</td>
        <td><div class="np-bar"><i class="${d < 0 ? 'lo' : 'hi'}" style="width:${Math.min(50, Math.abs(d) * 4)}%"></i></div></td><td class="num ${x.rank > n - third ? 'bad' : x.rank <= third ? 'good' : ''}">${nth(x.rank)}</td>
        <td class="num ${x.have < P.start ? 'bad' : x.have < P.roster ? 'gold' : ''}">${x.have}/${P.roster}</td><td>${low ? `${mini(low)}${plink(low, true)} ${low.ovr}${low.inj ? ` <span class="tag hurt">OUT ${low.inj.w}W</span>` : ''}` : '—'}</td></tr>`;
    }).join('');
    return `<p class="muted">Weakest first. Each position's starters are compared with the other teams' starters.</p>
      <div class="scroll-x"><table class="tbl"><tr><th>POS</th><th class="num">STARTERS</th><th class="num">LEAGUE</th><th>BELOW / ABOVE AVERAGE</th><th class="num">RANK</th><th class="num">PLAYERS</th><th>LOWEST STARTER</th></tr>${rows}</table></div>`;
  }
  // what a trade does to your ratings today
  function impactHTML(give, get) {
    const m = League.tradeImpact(LS().user, give, get);
    const one = (n, a, b) => { const d = +(b.toFixed(1) - a.toFixed(1)).toFixed(1); return `<span><small>${n}</small> ${a.toFixed(1)} → <b class="${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${b.toFixed(1)}${d ? ` (${d > 0 ? '+' : ''}${d.toFixed(1)})` : ''}</b></span>`; };
    if (!m.pos.length) return '<div class="tr-imp"><small>YOUR TEAM</small> <span>No change to your starters right now</span></div>';
    return `<div class="tr-imp"><small>YOUR TEAM</small> ${one('OVERALL', m.was.ovr, m.now.ovr)}${one('OFF', m.was.off, m.now.off)}${one('DEF', m.was.def, m.now.def)}
      <div>${m.pos.map((x) => one(x.pos, x.was, x.now)).join('')}</div></div>`;
  }

  function depthChart(tid, isUser) {
    const d = League.depth(tid);
    const edit = isUser && st.depthEdit, cut = isUser && st.cutMode;
    const sel = edit && st.depthSel ? League.player(st.depthSel) : null;
    const tools = isUser ? `<div class="filters">
        <button class="btn ${edit ? 'gold' : ''}" data-act="depthedit">${edit ? 'DONE EDITING' : 'EDIT DEPTH CHART'}</button>
        <button class="btn warn" data-act="cutmode">${cut ? 'DONE CUTTING' : 'CUT PLAYERS'}</button>
        <button class="btn sm alt" data-act="resetdepth">AUTO DEPTH CHART</button>
        <span class="muted">${League.roster(tid).length}/${DATA.rosterMax} players${edit ? (sel ? ` · Selected <b class="gold">${esc(sel.pos + ' ' + sel.ln)}</b> — click another ${sel.pos} to swap them.` : ' · Click a player, then another player at the same position to swap them.') : cut ? ' · Press CUT on a card to let him go.' : ' · Click any card for the full player card.'}</span></div>` : `<p class="muted">${League.roster(tid).length} players · Click any card for the full player card.</p>`;
    return `${tools}${isUser ? needsLine() : ''}${lineup(d, { edit, cut, ret: League.returner(tid, d), pickRet: isUser })}<h3 class="lu-h">RESERVES</h3>${reserves(d, { edit, cut })}`;
  }

  function rosterTable(tid, isUser) {
    const L = LS();
    const d = League.depth(tid);
    const year = L.year;
    let html = `<div class="scroll-x"><table class="tbl"><tr><th>#</th><th>PLAYER</th><th>POS</th><th class="num">AGE</th><th class="num">OVR</th><th></th><th>POT</th><th class="num">STA</th><th>KEY RATINGS</th><th>${year} STATS</th>${isUser ? '<th></th>' : ''}</tr>`;
    for (const pos of DATA.posOrder) {
      d[pos].forEach((p, i) => {
        const starter = i < DATA.positions[pos].start;
        html += `<tr class="${starter ? '' : 'muted'}"><td>${p.num}</td><td>${mini(p)}${plink(p)}${starter ? '<span class="tag grn">ST</span>' : ''}${p.exp === 0 ? '<span class="tag">R</span>' : ''}</td>
          <td>${p.pos}</td><td class="num">${p.age}</td><td class="num"><b>${p.ovr}</b></td><td>${starsHTML(p.ovr)}</td><td>${League.potGrade(p)}</td><td class="num">${p.a.sta}</td><td>${keyAttrs(p)}</td><td><small>${statSummary(p, p.s[year])}</small></td>
          ${isUser ? `<td>${cutBtn(p)}</td>` : ''}</tr>`;
      });
    }
    return html + '</table></div>';
  }

  function teamHistory(tid) {
    const t = T(tid);
    if (!t.hist.length) return '<p class="muted">No completed seasons yet.</p>';
    return `<table class="tbl"><tr><th>YEAR</th><th class="num">W-L-T</th><th class="num">PF</th><th class="num">PA</th><th>RESULT</th></tr>
      ${t.hist.slice().reverse().map((h) => `<tr><td>${h.y}</td><td class="num">${recStr(h)}</td><td class="num">${h.pf}</td><td class="num">${h.pa}</td><td class="${/Champion$/.test(h.res) ? 'gold' : ''}">${h.res}${h.pl === 1 ? ` <small class="gold">${T(tid).conf} ${T(tid).div} winner</small>` : ''}</td></tr>`).join('')}</table>`;
  }

  function franchiseLeaders(tid) {
    const cats = ['py', 'ptd', 'ry', 'rtd', 'rec', 'rcy', 'rctd', 'tkl', 'sck', 'dint', 'fgm', 'kry', 'pry'];
    const cards = cats.map((k) => {
      const res = League.leaders(k, 'career', String(tid));
      const r = res.rows[0];
      return r ? pcard(r.p, { cls: 'sm', slot: res.cat.label.toUpperCase(), team: tid, line: `<b class="gold">${res.cat.f(r.v)}</b>` }) : '';
    }).join('');
    return `<p class="muted">All-time ${esc(T(tid).name)} leaders (only stats recorded with this franchise).</p>
      ${cards ? `<div class="card-row">${cards}</div>` : '<p class="muted">No stats yet.</p>'}
      <button class="btn sm" data-act="franchiseboard" data-tid="${tid}">OPEN FULL LEADERBOARDS</button>`;
  }

  function teams() {
    if (st.teamView !== null) return teamPage(st.teamView);
    const L = LS();
    const rec = League.standings();
    const card = (t) => `<div class="team-card" data-team="${t.id}" style="background:${t.c1};${inkOn(t.c1)}">
        <img class="px" src="${Sprites.teamLogoURL(t.id)}"><div class="tn">${esc(t.name.toUpperCase())}</div>
        <div class="tc">${esc(t.city)} · ${recStr(rec[t.id])}</div><div class="tc">OVR ${League.teamRating(t.id).ovr}</div></div>`;
    return ['WFC', 'EFC'].map((c) => `<div class="panel"><h2>${DATA.conferences[c].name.toUpperCase()}</h2>${(League.hasDivs() ? DATA.divisions : [null]).map((d) => `${d ? `<h3 class="div-h">${c} ${d.toUpperCase()}</h3>` : ''}<div class="team-grid">${L.teams.filter((t) => t.conf === c && (!d || t.div === d)).map(card).join('')}</div>`).join('')}</div>`).join('');
  }

  // ================================================================ standings / schedule
  function standings() {
    const L = LS();
    const tbl = (conf) => {
      const cs = League.confStandings(conf);
      return `<div class="panel"><h2>${DATA.conferences[conf].name.toUpperCase()}</h2><div class="scroll-x"><table class="tbl">
        <tr><th>SEED</th><th>TEAM</th><th class="num">W</th><th class="num">L</th><th class="num">T</th><th class="num">PCT</th><th class="num">CONF</th><th class="num">PF</th><th class="num">PA</th><th class="num">DIFF</th><th class="num">STRK</th></tr>
        ${cs.map((r, i) => `<tr class="${r.id === L.user ? 'me' : ''}"><td>${i < League.poTeams() ? `<span class="tag ${i === 0 ? 'gold' : 'grn'}">${i + 1}</span>` : i + 1}</td><td>${logo(r.id)}${tlink(r.id, true)}</td>
          <td class="num">${r.w}</td><td class="num">${r.l}</td><td class="num">${r.t}</td><td class="num">${r.pct.toFixed(3).replace(/^0/, '')}</td>
          <td class="num">${r.cw}-${r.cl}${r.ct ? '-' + r.ct : ''}</td><td class="num">${r.pf}</td><td class="num">${r.pa}</td><td class="num ${r.pf - r.pa > 0 ? 'good' : r.pf - r.pa < 0 ? 'bad' : ''}">${r.pf - r.pa > 0 ? '+' : ''}${r.pf - r.pa}</td><td class="num">${r.strk}</td></tr>`).join('')}
        </table></div><p class="muted">Top ${League.poTeams()} in each conference make the playoffs. ${League.poTeams() === 4 ? '#1 hosts #4 and #2 hosts #3.' : 'The #1 seed gets a bye to the conference championship.'}</p></div>`;
    };
    // 32 teams: a table for each division, then the conference in playoff order
    const seedRow = (r, i) => `<tr class="${r.id === L.user ? 'me' : ''}${i === League.poTeams() ? ' cutline' : ''}"><td>${i < League.poTeams() ? `<span class="tag ${i === 0 ? 'gold' : 'grn'}">${i + 1}</span>` : i + 1}</td><td>${logo(r.id)}${tlink(r.id)}</td>
      <td class="num">${recStr(r)}</td><td class="num">${r.cw}-${r.cl}${r.ct ? '-' + r.ct : ''}</td><td><small class="muted">${r.first ? '1st ' + T(r.id).div : i < League.poTeams() ? 'Wild card' : ''}</small></td></tr>`;
    const divs = (conf) => {
      const ds = League.divStandings(conf);
      return `<div class="panel"><h2>${DATA.conferences[conf].name.toUpperCase()}</h2>${DATA.divisions.map((d) => `<div class="scroll-x"><table class="tbl div-t">
        <tr><th>${conf} ${d.toUpperCase()}</th><th class="num">W</th><th class="num">L</th><th class="num">T</th><th class="num">PCT</th><th class="num">DIV</th><th class="num">CONF</th><th class="num">PF</th><th class="num">PA</th><th class="num">STRK</th></tr>
        ${ds.divs[d].map((r) => `<tr class="${r.id === L.user ? 'me' : ''}"><td>${logo(r.id)}${tlink(r.id)}</td><td class="num">${r.w}</td><td class="num">${r.l}</td><td class="num">${r.t}</td><td class="num">${r.pct.toFixed(3).replace(/^0/, '')}</td>
          <td class="num">${r.dw}-${r.dl}${r.dt ? '-' + r.dt : ''}</td><td class="num">${r.cw}-${r.cl}${r.ct ? '-' + r.ct : ''}</td><td class="num">${r.pf}</td><td class="num">${r.pa}</td><td class="num">${r.strk}</td></tr>`).join('')}</table></div>`).join('')}</div>
        <div class="panel"><h2>${conf} PLAYOFF PICTURE</h2><div class="scroll-x"><table class="tbl"><tr><th>SEED</th><th>TEAM</th><th class="num">W-L-T</th><th class="num">CONF</th><th></th></tr>${ds.seeds.map(seedRow).join('')}</table></div>
        <p class="muted">The four division winners and three wild cards make the playoffs. #1 gets a bye. Ties are broken by head-to-head, division and conference records, common opponents, strength of victory, then points.</p></div>`;
    };
    let bracket = '';
    if (L.po) {
      bracket = `<div class="panel"><h2>${L.year} PLAYOFFS</h2><div class="bracket">${L.po.rounds.map((rd, i) => `<div class="rd"><h3>${L.po.names[i].toUpperCase()}</h3>${rd.map(resChip).join('')}</div>`).join('')}
        ${L.pb && L.pb.game && L.pb.game.done ? `<div class="rd"><h3>PRO BOWL</h3>${resChip(L.pb.game)}</div>` : ''}</div></div>`;
    }
    const show = League.hasDivs() ? divs : tbl;
    return bracket + `<div class="row"><div class="col">${show('WFC')}</div><div class="col">${show('EFC')}</div></div>`;
  }

  function offWeek(wk) {
    const L = LS(), busy = new Set((L.schedule[wk] || []).flatMap((g) => [g.h, g.a])), off = L.teams.filter((t) => !busy.has(t.id));
    return off.length ? `<p class="muted">Bye: ${off.map((t) => logo(t.id) + tlink(t.id)).join(' ')}</p>` : '';
  }
  function schedule() {
    const L = LS();
    const mine = [];
    L.schedule.forEach((wk, i) => { const g = wk.find((x) => x.h === L.user || x.a === L.user); mine.push({ g, label: 'WEEK ' + (i + 1) }); });
    if (L.po) L.po.rounds.forEach((rd) => rd.forEach((g) => { if (g.h === L.user || g.a === L.user) mine.push({ g, label: (g.label || '').toUpperCase() }); }));
    const rows = mine.map(({ g, label }) => {
      if (!g) return `<tr><td>${label}</td><td class="muted">BYE</td><td></td></tr>`;
      const home = g.h === L.user, opp = home ? g.a : g.h;
      let res = '<span class="muted">—</span>';
      if (g.done) {
        const us = home ? g.hs : g.as, them = home ? g.as : g.hs;
        res = `<span class="clk ${us > them ? 'good' : us < them ? 'bad' : ''}" data-box="${g.id}">${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}${g.ot ? ' (OT)' : ''}</span>`;
      }
      return `<tr><td>${label}</td><td>${home ? 'vs' : '@'} ${logo(opp)}${tlink(opp, true)}</td><td>${res}</td></tr>`;
    }).join('');
    const wk = st.schedWeek === null || st.schedWeek >= League.WEEKS ? Math.max(0, Math.min(L.week - (L.phase === 'regular' ? 1 : 0), League.WEEKS - 1)) : st.schedWeek;
    const opts = L.schedule.map((_, i) => `<option value="${i}" ${i === wk ? 'selected' : ''}>Week ${i + 1}</option>`).join('');
    return `<div class="row"><div class="col"><div class="panel"><h2>${esc(T(L.user).name.toUpperCase())} ${L.year} SCHEDULE</h2>
        <table class="tbl"><tr><th>WEEK</th><th>OPPONENT</th><th>RESULT</th></tr>${rows}</table></div></div>
      <div class="col"><div class="panel"><h2>LEAGUE SCOREBOARD</h2><div class="filters"><select data-change="schedWeek">${opts}</select></div>
        <div class="res-list">${(L.schedule[wk] || []).map(resChip).join('')}</div>${offWeek(wk)}</div></div></div>`;
  }

  // ================================================================ leaderboards
  function leaders() {
    const L = LS();
    const f = st.lead;
    if (f.season === null) f.season = String(L.year);
    const years = [];
    for (let y = L.year; y >= DATA.startYear; y--) years.push(y);
    const groups = {};
    League.STAT_CATS.forEach((c) => { (groups[c.group] = groups[c.group] || []).push(c); });
    const catSel = Object.keys(groups).map((g) => `<optgroup label="${g}">${groups[g].map((c) => `<option value="${c.k}" ${c.k === f.cat ? 'selected' : ''}>${c.label}</option>`).join('')}</optgroup>`).join('');
    const seasonSel = `<option value="career" ${f.season === 'career' ? 'selected' : ''}>Career</option>` + years.map((y) => `<option value="${y}" ${String(y) === f.season ? 'selected' : ''}>${y} Season</option>`).join('');
    const scopeSel = `<option value="ALL">Entire League</option><option value="WFC" ${f.scope === 'WFC' ? 'selected' : ''}>WFC</option><option value="EFC" ${f.scope === 'EFC' ? 'selected' : ''}>EFC</option>`
      + L.teams.map((t) => `<option value="${t.id}" ${String(t.id) === f.scope ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
    const res = League.leaders(f.cat, f.season === 'career' ? 'career' : +f.season, f.scope, { playoffs: f.po, activeOnly: f.active });
    const rows = res.rows.slice(0, f.limit);
    const teamOfRow = (r) => {
      if (f.season !== 'career') return r.s.t;
      if (f.scope !== 'ALL' && f.scope !== 'WFC' && f.scope !== 'EFC') return +f.scope;
      return teamOf(r.p);
    };
    const qual = res.cat.q ? `<p class="muted">Minimum ${f.season === 'career' ? res.cat.q[1] : res.cat.q[0] + ' per team game'} ${({ pa: 'pass attempts', ra: 'carries', rec: 'receptions', fga: 'FG attempts', pnt: 'punts' })[res.cat.q[2]]} to qualify.</p>` : '';
    const podium = rows.slice(0, 3).map((r, i) => `<div class="podium p${i + 1}"><div class="pd-rank">${i + 1}</div>${pcard(r.p, { team: teamOfRow(r), line: `<b class="gold big">${res.cat.f(r.v)}</b><br><small>${esc(res.cat.extra ? res.cat.extra(r.s) : '')}</small>` })}</div>`).join('');
    return `<div class="panel"><h2>LEADERBOARDS</h2>
      <div class="filters">
        <select data-change="leadCat">${catSel}</select>
        <select data-change="leadSeason">${seasonSel}</select>
        <select data-change="leadScope">${scopeSel}</select>
        <label><input type="checkbox" data-change="leadPo" ${f.po ? 'checked' : ''}> Playoffs</label>
        <label><input type="checkbox" data-change="leadActive" ${f.active ? 'checked' : ''}> Active players only</label>
      </div>${qual}
      ${podium ? `<div class="podium-row">${podium}</div>` : ''}
      <div class="scroll-x"><table class="tbl"><tr><th>#</th><th>PLAYER</th><th>POS</th><th>TEAM</th><th class="num">GP</th><th class="num">${esc(res.cat.label.toUpperCase())}</th><th>DETAIL</th></tr>
      ${rows.map((r, i) => {
        const tid = teamOfRow(r);
        const me = isMine(r.p);
        const status = r.p.st === 'R' ? (r.p.hof ? '<span class="tag gold">HOF</span>' : '<span class="tag">RET</span>') : r.p.st === 'FA' ? '<span class="tag">FA</span>' : '';
        return `<tr class="${me ? 'me' : ''}"><td>${i + 1}</td><td>${mini(r.p)}${plink(r.p)}${status}</td><td>${r.p.pos}</td>
          <td>${has(tid) ? logo(tid) + T(tid).abbr : '—'}</td><td class="num">${r.s.gp || 0}</td><td class="num gold"><b>${res.cat.f(r.v)}</b></td><td><small>${esc(res.cat.extra ? res.cat.extra(r.s) : '')}</small></td></tr>`;
      }).join('') || '<tr><td colspan="7" class="muted">No qualifying players yet.</td></tr>'}
      </table></div>
      ${res.rows.length > f.limit ? `<div class="center"><button class="btn sm alt" data-act="leadmore">SHOW MORE (${res.rows.length - f.limit} more)</button></div>` : ''}
      </div>`;
  }

  // ================================================================ history
  function history() {
    const L = LS();
    const champs = L.champs.slice().reverse().map((c) => {
      const m = c.mvp ? League.player(c.mvp) : null;
      return `<tr><td>${c.y}</td><td>${logo(c.t)}${tlink(c.t, true)}</td><td>${logo(c.ru)}${tlink(c.ru)}</td><td>${c.score}</td><td>${m ? plink(m) : '—'}</td></tr>`;
    }).join('');
    const pbRows = (L.pbHist || []).slice().reverse().map((h) => {
      const m = h.mvp ? League.player(h.mvp) : null;
      return `<tr><td>${h.y}</td><td>${logo(h.w)}${esc(T(h.w).name)}</td><td><span class="clk" data-box="${h.gid}">${h.score}</span></td><td>${m ? plink(m) : '—'}</td></tr>`;
    }).join('');
    const years = Object.keys(L.awards).sort((a, b) => b - a);
    const ap = (id) => { const p = id ? League.player(id) : null; return p ? `${plink(p, true)} <small>${p.pos}</small>` : '—'; };
    const awardRows = years.map((y) => { const a = L.awards[y]; return `<tr><td>${y}</td><td>${ap(a.MVP)}</td><td>${ap(a.OPOY)}</td><td>${ap(a.DPOY)}</td><td>${ap(a.ROY)}</td><td>${ap(a.OROY)}</td><td>${ap(a.DROY)}</td></tr>`; }).join('');
    const ay = st.allYear || years[0];
    const apIds = ay ? (st.apTeam === 'AP2' ? L.awards[ay].AP2 : (L.awards[ay].AP1 || L.awards[ay].ALL)) : null;
    const hof = Object.values(L.players).filter((p) => p.hof).sort((a, b) => a.hof - b.hof);
    const c = L.coach;
    return `<div class="panel"><h2>COACH ${esc(c.name.toUpperCase())}</h2>
        <p>Regular season: <b>${c.w}-${c.l}${c.t ? '-' + c.t : ''}</b> · Playoffs: <b>${c.pw}-${c.pl}</b> · Championships: <b class="gold">${c.titles.length ? c.titles.join(', ') : 'none yet'}</b></p></div>
      <div class="panel"><h2>${DATA.bowlName.toUpperCase()} CHAMPIONS</h2>${champs ? `<table class="tbl"><tr><th>YEAR</th><th>CHAMPION</th><th>RUNNER-UP</th><th>SCORE</th><th>BOWL MVP</th></tr>${champs}</table>` : '<p class="muted">The first champion will be crowned at the end of the season.</p>'}</div>
      <div class="panel"><h2>SEASON AWARDS</h2>${awardRows ? `<div class="scroll-x"><table class="tbl"><tr><th>YEAR</th><th>MVP</th><th>OPOTY</th><th>DPOTY</th><th>ROTY</th><th>OROTY</th><th>DROTY</th></tr>${awardRows}</table></div>` : '<p class="muted">No awards handed out yet.</p>'}</div>
      ${years.length ? `<div class="panel"><h2>ALL-PRO TEAMS</h2><div class="filters"><select data-change="allYear">${years.map((y) => `<option ${String(y) === String(ay) ? 'selected' : ''}>${y}</option>`).join('')}</select>
        ${[['AP1', '1ST TEAM'], ['AP2', '2ND TEAM']].map(([k, n]) => `<button class="btn sm ${st.apTeam === k ? 'gold' : 'alt'}" data-act="apteam" data-k="${k}">${n}</button>`).join('')}</div>
        ${apIds && apIds.length ? lineup(depthFromIds(apIds), { team: (p) => (p.s[ay] ? p.s[ay].t : undefined), line: (p) => statShort(p, p.s[ay]) }) : '<p class="muted">No team selected that year.</p>'}</div>` : ''}
      <div class="panel"><h2>PRO BOWL RESULTS</h2>${pbRows ? `<table class="tbl"><tr><th>YEAR</th><th>WINNER</th><th>SCORE</th><th>PRO BOWL MVP</th></tr>${pbRows}</table>` : '<p class="muted">The first Pro Bowl is played after the first ' + DATA.bowlName + '.</p>'}</div>
      <div class="panel"><h2>HALL OF FAME</h2>${hof.length ? `<div class="card-row">${hof.map((p) => pcard(p, { line: `CLASS OF ${p.hof}` })).join('')}</div>` : '<p class="muted">No Hall of Famers yet. Great careers are inducted when they retire.</p>'}</div>`;
  }

  // ================================================================ free agents & settings
  function freeAgents() {
    const L = LS();
    let fa = League.freeAgents();
    if (st.faPos !== 'ALL') fa = fa.filter((p) => p.pos === st.faPos);
    if (st.faSort === 'pot') fa.sort((a, b) => b.pot - a.pot || b.ovr - a.ovr); // they come sorted by overall
    const n = League.roster(L.user).length;
    return `<div class="panel"><h2>FREE AGENTS</h2>
      <div class="filters"><select data-change="faPos">${['ALL', ...DATA.posOrder].map((p) => `<option ${p === st.faPos ? 'selected' : ''}>${p}</option>`).join('')}</select>
      ${sortSel('faSort', st.faSort, [['ovr', 'OVERALL'], ['pot', 'POTENTIAL']])}
      <span class="muted">Your roster: ${n}/${DATA.rosterMax}. ${n >= DATA.rosterMax ? 'Cut someone to make room.' : 'Free agents can be signed at any time.'}</span>
      <button class="btn sm warn" data-act="gocut">CUT PLAYERS</button></div>
      ${needsLine()}
      <div class="card-grid">${fa.slice(0, 80).map((p) => pcard(p, {
        line: `AGE ${p.age} · POT <b class="gold">${League.potGrade(p)}</b><br>${keyAttrs(p)}`,
        actions: `<button class="btn sm go" data-act="sign" data-pid="${p.id}" ${n >= DATA.rosterMax ? 'disabled' : ''}>SIGN</button>`,
      })).join('') || '<p class="muted">No free agents available.</p>'}</div></div>`;
  }

  // ================================================================ trades
  const keyP = (p) => 'p' + p.id;
  // every deal made around the league, newest first
  function tradeLog(list, title) {
    const L = LS(), item = (x) => { const p = x.p !== undefined && League.player(x.p); return p ? `${p.pos} ${plink(p)}` : esc(x.n); };
    const when = (t) => (t.ph === 'regular' ? `${t.y} WEEK ${t.w + 1}` : t.ph === 'draft' ? `${t.y + 1} DRAFT` : `${t.y} OFFSEASON`);
    if (!list.length) return '';
    const half = (t, got) => `<div>${logo(t)}<b>${esc(T(t).name)}</b> get ${got.map(item).join(', ')}</div>`;
    return `<div class="panel"><h2>${title}</h2>${list.map((t) => `<div class="tr-log ${t.a === L.user || t.b === L.user ? 'me' : ''}"><small>${when(t)}</small>${half(t.a, t.gb)}${half(t.b, t.ga)}</div>`).join('')}</div>`;
  }
  // offers other teams have made you
  function offersPanel() {
    const list = League.offers();
    if (!list.length) return '';
    const item = (k) => {
      const p = k[0] === 'p' ? League.player(k.slice(1)) : null;
      return p ? `<button class="tr-chip ${isMine(p) ? 'mine' : ''}" data-player="${p.id}">${mini(p)}${p.pos} ${esc(p.fn[0] + '. ' + p.ln)} <b>${p.ovr}</b> <small>AGE ${p.age} · POT ${League.potGrade(p)}</small></button>`
        : `<span class="tr-chip still">${esc(League.assetName(k))}</span>`;
    };
    return `<div class="panel"><h2>TRADE OFFERS</h2>${list.map((o) => `<div class="offer" style="--c1:${T(o.t).c1}">
      <div class="of-h">${logo(o.t)}<b>${esc(T(o.t).name.toUpperCase())}</b><span class="muted">${o.why === 'pick' ? 'want to move up and take your pick' : `need help at ${o.why}`}</span></div>
      <div class="tr-deal"><div><div class="tr-h">YOU GIVE</div>${o.give.map(item).join('')}</div><div><div class="tr-h">YOU GET</div>${o.get.map(item).join('')}</div></div>${impactHTML(o.give, o.get)}
      <div><button class="btn go" data-act="ofyes" data-id="${o.id}">ACCEPT</button> <button class="btn" data-act="ofedit" data-id="${o.id}">COUNTER</button> <button class="btn alt" data-act="ofno" data-id="${o.id}">NO THANKS</button></div></div>`).join('')}</div>`;
  }
  function trades() {
    const L = LS(), tr = st.tr, closed = League.tradeClosed();
    if (tr.tid === null || tr.tid === L.user) tr.tid = L.teams.find((t) => t.id !== L.user).id;
    // drop anything that changed hands since (a used pick, a released player, another league)
    tr.give = tr.give.filter((k) => League.owns(L.user, k)); tr.get = tr.get.filter((k) => League.owns(tr.tid, k));
    const them = T(tr.tid), problem = League.tradeProblem(tr.tid, tr.give, tr.get);
    const chip = (side) => (k) => {
      const p = k[0] === 'p' ? League.player(k.slice(1)) : null;
      return `<button class="tr-chip" data-act="trpick" data-side="${side}" data-k="${k}">${p ? `${mini(p)}${p.pos} ${esc(p.fn[0] + '. ' + p.ln)} <b>${p.ovr}</b>` : esc(League.assetName(k))} <i>✕</i></button>`;
    };
    const box = (side, title, tid, list) => `<div class="tr-side" style="--c1:${T(tid).c1}"><div class="tr-h">${title}</div>${list.map(chip(side)).join('') || '<p class="muted">Nothing yet. Choose below.</p>'}</div>`;
    let mood = '';
    if (tr.give.length || tr.get.length) {
      const e = League.evalTrade(tr.tid, tr.give, tr.get), pc = Math.round(U.clamp(e.ratio, 0, 1.25) / 1.25 * 100);
      const word = !tr.get.length ? 'WHAT DO YOU WANT FOR IT?' : !tr.give.length ? 'WHAT ARE YOU OFFERING?' : e.ok ? 'THEY WILL ACCEPT' : e.ratio > 0.85 ? 'CLOSE. ADD A LITTLE MORE' : e.ratio > 0.5 ? 'NOT ENOUGH' : 'NOT INTERESTED';
      mood = `<div class="tr-meter"><div class="tr-word ${e.ok && tr.get.length ? 'good' : ''}">${word}</div>
        <div class="tr-bar"><i class="${e.ok ? 'ok' : ''}" style="width:${tr.get.length ? pc : 0}%"></i><u></u></div>
        <small>The ${esc(them.name)} say yes when the bar reaches the line.</small></div>`;
    }
    const e2 = tr.give.length && tr.get.length && League.evalTrade(tr.tid, tr.give, tr.get);
    const needs = League.teamNeeds(tr.tid);
    const col = (side, tid, title) => {
      const list = tr[side], pos = tr.pos[side], picks = League.teamPicks(tid), d = League.depth(tid);
      const ps = DATA.posOrder.filter((q) => pos === 'ALL' || pos === q).flatMap((q) => d[q]);
      if (pos === 'ALL') ps.sort((a, b) => b.ovr - a.ovr);
      return `<div class="col ${tr.side === side ? '' : 'tr-off'}"><div class="panel" style="border-top:6px solid ${T(tid).c1}"><h2>${title}</h2>
        <h3>DRAFT PICKS</h3><div class="tr-picks">${picks.map((x) => `<button class="tr-pick ${list.includes(x.key) ? 'on' : ''}" data-act="trpick" data-side="${side}" data-k="${x.key}"><b>${x.y} ${['', '1ST', '2ND', '3RD', '4TH'][x.r]}</b><small>${x.n ? 'PICK #' + x.n : 'ROUND ' + x.r}${x.t !== tid ? ' · FROM ' + T(x.t).abbr : ''}</small></button>`).join('') || '<p class="muted">No picks left.</p>'}</div>
        <h3>PLAYERS</h3><div class="filters"><select data-change="trPos" data-side="${side}">${['ALL', ...DATA.posOrder].map((q) => `<option ${q === pos ? 'selected' : ''}>${q}</option>`).join('')}</select><span class="muted">${League.roster(tid).length}/${DATA.rosterMax} players</span></div>
        <div class="card-row own">${ps.map((p) => pcard(p, { cls: 'sm', act: 'trplayer', sel: list.includes(keyP(p)), line: `AGE ${p.age} · POT ${League.potGrade(p)}`, actions: `<button class="btn sm alt" data-act="trinfo" data-pid="${p.id}">INFO</button>` })).join('')}</div></div></div>`;
    };
    return `${offersPanel()}<div class="panel" id="trBuild"><h2>TRADES</h2>
        <div class="filters"><label>Trade with <select data-change="trTeam">${L.teams.filter((t) => t.id !== L.user).map((t) => `<option value="${t.id}" ${t.id === tr.tid ? 'selected' : ''}>${esc(t.city + ' ' + t.name)}</option>`).join('')}</select></label>
          ${logo(tr.tid)}<span class="muted">OVR ${League.teamRating(tr.tid).ovr}${needs.length ? ` · Looking for help at <b class="gold">${needs.join(', ')}</b>` : ''}</span></div>
        ${needsLine()}
        ${closed ? `<p class="bad">${esc(closed)}</p>` : L.phase === 'regular' && League.hasDivs() ? `<p class="muted">The trade deadline is after week ${League.DEADLINE}.</p>` : ''}
        <div class="tr-deal">${box('give', 'YOU GIVE', L.user, tr.give)}${box('get', 'YOU GET', tr.tid, tr.get)}</div>${tr.give.length || tr.get.length ? impactHTML(tr.give, tr.get) : ''}${mood}
        ${tr.msg ? `<p class="center gold">${esc(tr.msg)}</p>` : problem && tr.give.length && tr.get.length && !closed ? `<p class="center bad">${esc(problem)}</p>` : ''}
        <div class="center"><button class="btn go big" data-act="trdo" ${problem || !e2 || !e2.ok ? 'disabled' : ''}>MAKE THE TRADE</button>
          <button class="btn" data-act="trask" ${closed || !tr.get.length || (e2 && e2.ok) ? 'disabled' : ''}>WHAT WOULD IT TAKE?</button>
          <button class="btn alt" data-act="trclear" ${tr.give.length || tr.get.length ? '' : 'disabled'}>CLEAR</button></div></div>
      <div class="tabs tr-tabs">${[['give', 'YOUR TEAM'], ['get', esc(them.name.toUpperCase())]].map(([k, n]) => `<button data-act="trside" data-side="${k}" class="${tr.side === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="row">${col('give', L.user, 'YOUR TEAM')}${col('get', tr.tid, esc(them.name.toUpperCase()))}</div>
      ${tradeLog((L.trades || []).slice(0, 20), 'TRADES AROUND THE LEAGUE')}`;
  }
  function toggleAsset(side, k) {
    const list = st.tr[side], i = list.indexOf(k);
    if (i >= 0) list.splice(i, 1); else list.push(k);
    st.tr.msg = '';
  }
  // open the trade screen with something already in the offer
  function openTrade(tid, side, k) {
    const tr = st.tr, mine = tid === LS().user;
    if (!mine && tr.tid !== tid) { tr.tid = tid; tr.get = []; }
    if (k && !tr[side].includes(k)) tr[side].push(k);
    tr.msg = ''; tab = 'trade'; closeModal(); render(); window.scrollTo(0, 0);
  }

  function settings() {
    const s = LS().settings;
    const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
    return `<div class="panel"><h2>SETTINGS</h2>
      <p><label>Quarter length: <select data-change="qlen">${[1, 2, 3, 4, 5, 6, 8, 10, 12, 15].map((m) => opt(m, s.qlen || 2, m + (m === 1 ? ' minute' : ' minutes'))).join('')}</select></label>
        <br><small>Applies to every game in the league (simulated and played) so stats stay comparable.</small></p>
      <p><label>Season length: <select data-change="season">${League.LENGTHS.map((n) => opt(n, s.season || 16, n + ' games')).join('')}</select></label>
        <br><small>${League.seasonStarted() ? `This season stays at ${League.GAMES} games. A change starts with the next season.` : 'No games have been played yet, so a change makes a new schedule for this season right away.'}</small></p>
      <p><label>Difficulty: <select data-change="diff">${opt('easy', s.diff, 'Easy')}${opt('normal', s.diff, 'Normal')}${opt('hard', s.diff, 'Hard')}</select></label></p>
      <p><label>Game speed: <select data-change="gameSpeed">${opt('slow', s.gameSpeed, 'Slow')}${opt('normal', s.gameSpeed || 'normal', 'Normal')}${opt('fast', s.gameSpeed, 'Fast')}</select></label>
        <br><small>How fast plays unfold on the field. The pace stays steady through the whole play.</small></p>
      <p><label>Player labels: <select data-change="labels">${opt('presnap', s.labels === 'all' || s.labels === 'off' ? s.labels : 'presnap', 'Numbers + stars before the snap')}${opt('all', s.labels, 'Numbers during plays too')}${opt('off', s.labels, 'Off')}</select></label></p>
      <p><label>Passing controls: <select data-change="aim">${opt('sling', s.aim || 'sling', 'Slingshot (pull back to aim)')}${opt('direct', s.aim, 'Direct (drag to the target)')}</select></label></p>
      <p><label>Field direction: <select data-change="sides">${opt('switch', s.sides || 'switch', 'Switch ends every quarter')}${opt('fixed', s.sides, 'I always go right')}</select></label>
        <br><small>Switching: you go right in quarters 1 and 3, left in 2 and 4. Your opponent always goes the other way.</small></p>
      <p><button class="btn alt" data-act="full">FULL SCREEN</button></p>
      <p><label>Movement: <select data-change="move">${opt('keys', s.move || 'keys', 'Arrow keys / WASD')}${opt('mouse', s.move, 'Follow the mouse')}</select></label>
        <br><small>Follow the mouse: your runner or defender heads toward the pointer. A quick click still jukes.</small></p>
      <p><label>Default pass: <select data-change="passType">${opt('lob', s.passType || 'lob', 'Lob')}${opt('bullet', s.passType, 'Bullet')}</select></label>
        <br><small>Before you throw, tap the screen, use the on-screen button or press Q to switch between a high lob and a flat bullet.</small></p>
      <p><label>Defense: <select data-change="defense">${opt('play', s.defense || 'play', 'Play defense (control a defender)')}${opt('sim', s.defense, 'Simulate opponent drives')}</select></label>
        <br><small>You can still sim any single drive with the SIM DRIVE button.</small></p>
      <p><label>Instant replays: <select data-change="replays">${opt('on', s.replays || 'on', 'Show after big plays')}${opt('off', s.replays, 'Off')}</select></label>
        <br><small>Touchdowns, interceptions and huge gains. With replays off they are still kept, to watch from the game menu, the box score or the Replays page.</small></p>
      <p><label>Injuries: <select data-change="injuries">${opt('on', s.injuries || 'on', 'On')}${opt('off', s.injuries, 'Off')}</select></label>
        <br><small>Very hard hits can hurt a player for a few plays, the game, or several weeks. His backup steps in by himself.</small></p>
    </div>
    <div class="panel"><h2>SAVE DATA</h2>
      <p>You are playing <b class="gold">save ${Slots.cur}</b> of ${Slots.N}. <button class="btn sm" data-act="saves">ALL SAVES</button></p>
      <p class="sync-note">${esc(Cloud.note)}</p>
      <p>Your league saves by itself, including a game you leave halfway. Export a backup file to keep a copy.</p>
      <button class="btn" data-act="exportsave">EXPORT SAVE FILE</button>
      <button class="btn alt" data-act="importsave">IMPORT SAVE FILE</button>
      <button class="btn warn" data-act="deletesave">DELETE THIS SAVE</button>
    </div>`;
  }

  // ================================================================ player card (full)
  function openCard(pid, tab_) {
    st.card.pid = pid;
    if (tab_) st.card.tab = tab_;
    const p = League.player(pid);
    if (!p) return;
    const L = LS();
    const tid = teamOf(p);
    const t = has(tid) ? T(tid) : FA_T;
    const status = p.st === 'A' ? `${esc(t.city || '')} ${esc(t.name)}` : p.st === 'FA' ? 'Free Agent' : p.st === 'P' ? 'Draft Prospect' : `Retired (${p.ret})${p.hof ? ' · Hall of Fame ' + p.hof : ''}`;
    const draft = p.dr ? (p.dr.fnd ? `${p.dr.y} Founding Allocation` : p.dr.und ? `Undrafted (${p.dr.y})` : `${p.dr.y} · Round ${p.dr.r}, Pick #${p.dr.pk} (${T(p.dr.t).name})`) : `${L.year + 1} Draft prospect`;
    // trophy case
    const rings = p.rings.map((y) => `<div class="ring"><img class="px" src="${ICON.ring()}"><div>${y}</div></div>`).join('');
    const pbRings = (p.pbRings || []).map((y) => `<div class="ring pb"><img class="px" src="${ICON.pbRing()}"><div>PB ${y}</div></div>`).join('');
    const plaques = awardGroups(p).map((g) => {
      const m = awMeta(g.n);
      return `<div class="plaque ${m.cls}"><img class="px" src="${Sprites.iconURL(m.ic, m.t)}"><div><div class="an">${g.ys.length > 1 ? g.ys.length + '× ' : ''}${esc(m.s)}</div><div class="af">${esc(g.n)}</div><div class="ay">${g.ys.join(', ')}</div></div></div>`;
    }).join('');
    const ctab = st.card.tab;
    let body = '';
    if (ctab === 'stats') body = statTables(p, false);
    else if (ctab === 'playoffs') body = statTables(p, true);
    else if (ctab === 'ratings') body = ratingsPanel(p);
    else body = collegePanel(p);
    const ovrShown = p.st === 'P' ? p.scout : p.ovr;
    $modal().innerHTML = `<div class="modal-box">
      <button class="btn sm warn modal-close" data-act="closemodal">✕</button>
      <div class="card-head" style="background:linear-gradient(135deg, ${t.c1} 0%, ${t.c1} 62%, ${t.c2} 100%)">
        <div class="bignum">${p.num || ''}</div>
        <div class="portrait"><img class="px" src="${Sprites.portraitURL(p)}"></div>
        <div class="who" style="${inkOn(t.c1)}">
          <div class="pfirst">${esc(p.fn.toUpperCase())}</div><div class="pname">${esc(p.ln.toUpperCase())}</div>
          <div class="pmeta">${p.num ? '#' + p.num + ' · ' : ''}${DATA.positions[p.pos].name} · ${has(tid) ? logo(tid) : ''}${esc(status)}</div>
          <div>${starsHTML(ovrShown)}</div>
        </div>
        <div class="ovr"><div class="n">${ovrShown}</div><div class="l">${p.st === 'P' ? 'SCOUTED' : 'OVERALL'}</div></div>
      </div>
      <div class="card-body">
        <div class="info-grid">
          ${p.inj ? `<div><span>Injury:</span> <b class="bad">${esc(p.inj.n)}, out ${p.inj.w} week${p.inj.w > 1 ? 's' : ''}</b></div>` : ''}<div><span>Age:</span> ${p.age}</div><div><span>Height:</span> ${fmtHt(p.ht)}</div><div><span>Weight:</span> ${p.wt} lbs</div>
          <div><span>Experience:</span> ${p.st === 'P' ? 'Prospect' : p.exp === 0 ? 'Rookie' : p.exp + ' yr' + (p.exp > 1 ? 's' : '')}</div>
          <div><span>Hometown:</span> ${esc(p.home)}</div><div><span>College:</span> ${esc(p.col ? p.col.n : '—')}</div>
          <div style="grid-column: span 2"><span>Drafted:</span> ${esc(draft)}</div>
          ${p.tr ? `<div style="grid-column: span 2"><span>Last trade:</span> from the ${esc(T(p.tr.f).name)} (${p.tr.y})</div>` : ''}
          <div><span>Potential:</span> ${p.st === 'P' ? '?' : League.potGrade(p)}</div>
          <div><span>Stamina:</span> ${p.st === 'P' ? '?' : p.a.sta}</div>
        </div>
        ${p.st === 'A' && (isMine(p) || !League.tradeClosed()) ? `<p>${League.tradeClosed() ? '' : `<button class="btn sm" data-act="tradeasset" data-tid="${p.team}" data-k="${keyP(p)}">${p.team === L.user ? 'OFFER IN A TRADE' : 'TRADE FOR HIM'}</button>`} ${isMine(p) ? '<button class="btn sm warn" data-act="release" data-pid="' + p.id + '">CUT PLAYER</button>' : ''}</p>` : ''}
        <h3>CHAMPIONSHIP RINGS</h3>
        <div class="trophy-case rings">${rings || `<span class="empty">No ${DATA.bowlName} rings yet.</span>`}${pbRings ? `<div class="ring-sep"></div>${pbRings}` : ''}</div>
        <h3>AWARDS</h3>
        <div class="trophy-case">${plaques || '<span class="empty">No awards yet.</span>'}</div>
        <div class="tabs">${[['stats', 'CAREER STATS'], ['playoffs', 'PLAYOFF STATS'], ['ratings', 'RATINGS'], ['college', 'COLLEGE']].map(([k, n]) => `<button data-act="cardtab" data-tab="${k}" class="${ctab === k ? 'on' : ''}">${n}</button>`).join('')}</div>
        <div class="scroll-x">${body}</div>
      </div></div>`;
    $modal().classList.remove('hidden');
  }

  const SECTIONS = [
    { name: 'PASSING', keys: ['pa'], cols: [['CMP', (s) => s.pc || 0], ['ATT', (s) => s.pa || 0], ['PCT', (s) => (s.pa ? ((s.pc / s.pa) * 100).toFixed(1) : '0.0')], ['YDS', (s) => s.py || 0], ['TD', (s) => s.ptd || 0], ['INT', (s) => s.pint || 0], ['LNG', (s) => s.plng || 0], ['SCK', (s) => s.sk || 0], ['RTG', (s) => League.passerRating(s).toFixed(1)]] },
    { name: 'RUSHING', keys: ['ra'], cols: [['ATT', (s) => s.ra || 0], ['YDS', (s) => s.ry || 0], ['AVG', (s) => (s.ra ? (s.ry / s.ra).toFixed(1) : '0.0')], ['TD', (s) => s.rtd || 0], ['LNG', (s) => s.rlng || 0], ['FUM', (s) => s.fum || 0]] },
    { name: 'RECEIVING', keys: ['rec', 'tgt'], cols: [['TGT', (s) => s.tgt || 0], ['REC', (s) => s.rec || 0], ['YDS', (s) => s.rcy || 0], ['AVG', (s) => (s.rec ? (s.rcy / s.rec).toFixed(1) : '0.0')], ['TD', (s) => s.rctd || 0], ['LNG', (s) => s.rclng || 0]] },
    { name: 'DEFENSE', keys: ['tkl', 'sck', 'dint', 'pd'], cols: [['TKL', (s) => s.tkl || 0], ['SCK', (s) => s.sck || 0], ['INT', (s) => s.dint || 0], ['PD', (s) => s.pd || 0], ['FF', (s) => s.ff || 0], ['TD', (s) => s.dtd || 0]] },
    { name: 'KICKING', keys: ['fga', 'xpa'], cols: [['FGM', (s) => s.fgm || 0], ['FGA', (s) => s.fga || 0], ['PCT', (s) => (s.fga ? ((s.fgm / s.fga) * 100).toFixed(1) : '0.0')], ['LNG', (s) => s.fglng || 0], ['XPM', (s) => s.xpm || 0], ['XPA', (s) => s.xpa || 0]] },
    { name: 'PUNTING', keys: ['pnt'], cols: [['PUNTS', (s) => s.pnt || 0], ['YDS', (s) => s.pny || 0], ['AVG', (s) => (s.pnt ? (s.pny / s.pnt).toFixed(1) : '0.0')]] },
    { name: 'RETURNS', keys: ['kr', 'pr'], cols: [['KR', (s) => s.kr || 0], ['YDS', (s) => s.kry || 0], ['AVG', (s) => (s.kr ? (s.kry / s.kr).toFixed(1) : '0.0')], ['LNG', (s) => s.krlng || 0], ['TD', (s) => s.krtd || 0],
      ['PR', (s) => s.pr || 0], ['YDS', (s) => s.pry || 0], ['AVG', (s) => (s.pr ? (s.pry / s.pr).toFixed(1) : '0.0')], ['LNG', (s) => s.prlng || 0], ['TD', (s) => s.prtd || 0]] },
  ];

  function statTables(p, po) {
    const src = po ? p.ps : p.s;
    const years = Object.keys(src).sort();
    if (!years.length) return `<p class="muted">${po ? 'No playoff games yet.' : 'No OFL stats yet.'}</p>`;
    const career = League.careerLine(p, po);
    let html = '';
    let any = false;
    const tcell = (s) => (s.by ? Object.keys(s.by).map((t) => logo(+t) + T(+t).abbr).join(' ') : has(s.t) ? logo(s.t) + T(s.t).abbr : '');
    for (const sec of SECTIONS) {
      if (!sec.keys.some((k) => career[k])) continue;
      any = true;
      html += `<h3>${sec.name}</h3><table class="tbl"><tr><th>YEAR</th><th>TEAM</th><th class="num">GP</th>${sec.cols.map((c) => `<th class="num">${c[0]}</th>`).join('')}</tr>
        ${years.map((y) => { const s = src[y]; return `<tr><td>${y}</td><td>${tcell(s)}</td><td class="num">${s.gp || 0}</td>${sec.cols.map((c) => `<td class="num">${c[1](s)}</td>`).join('')}</tr>`; }).join('')}
        <tr class="total"><td>CAREER</td><td></td><td class="num">${career.gp || 0}</td>${sec.cols.map((c) => `<td class="num">${c[1](career)}</td>`).join('')}</tr></table>`;
    }
    if (!any) {
      html = `<h3>GAMES</h3><table class="tbl"><tr><th>YEAR</th><th>TEAM</th><th class="num">GP</th></tr>${years.map((y) => `<tr><td>${y}</td><td>${tcell(src[y])}</td><td class="num">${src[y].gp || 0}</td></tr>`).join('')}
        <tr class="total"><td>CAREER</td><td></td><td class="num">${career.gp || 0}</td></tr></table>`;
    }
    return html;
  }

  function ratingsPanel(p) {
    if (p.st === 'P') return '<p class="muted">Detailed ratings are unknown until the player is drafted. Use the scouted overall and college production to judge.</p>';
    const w = DATA.ovrWeights[p.pos];
    const keys = Object.keys(DATA.attrNames).filter((k) => p.a[k] !== undefined).sort((a, b) => (w[b] || 0) - (w[a] || 0));
    return `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:6px 30px;margin-top:10px">${keys.map((k) => {
      const v = p.a[k];
      const col = v >= 85 ? '#4cd964' : v >= 70 ? '#ffd23f' : v >= 55 ? '#ff9f43' : '#ff5a5a';
      return `<div class="attr"><span>${DATA.attrNames[k]}${w[k] ? ' ★' : ''}</span><div class="bar"><i style="width:${v}%;background:${col}"></i></div><b>${v}</b></div>`;
    }).join('')}</div><p class="muted">★ = attributes that make up this position's overall rating. Stamina decides how quickly a player tires while sprinting.</p>`;
  }

  const COL_LABEL = { py: 'Passing Yards', ptd: 'Passing TDs', pint: 'Interceptions', pa: 'Pass Attempts', ry: 'Rushing Yards', rtd: 'Rushing TDs', ra: 'Carries',
    rec: 'Receptions', rcy: 'Receiving Yards', rctd: 'Receiving TDs', gs: 'Games Started', tkl: 'Tackles', sck: 'Sacks', dint: 'Interceptions', pd: 'Passes Defended',
    fga: 'FG Attempts', fgm: 'FG Made', pnt: 'Punts', pavg: 'Punting Average' };
  function collegeSummary(p) {
    if (!p.col) return '';
    const s = p.col.st;
    return Object.keys(s).slice(0, 3).map((k) => `${s[k]} ${({ py: 'pass yds', ptd: 'TD', pint: 'INT', pa: 'att', ry: 'rush yds', rtd: 'TD', ra: 'car', rec: 'rec', rcy: 'yds', rctd: 'TD', gs: 'starts', tkl: 'tkl', sck: 'sck', dint: 'INT', pd: 'PD', fga: 'FGA', fgm: 'FGM', pnt: 'punts', pavg: 'avg' })[k]}`).join(', ')
      + (p.col.aw.some((a) => a.startsWith('All-American')) ? ' · All-American' : '');
  }
  function collegePanel(p) {
    const c = p.col;
    if (!c) return '<p class="muted">No college record.</p>';
    return `<div class="row"><div class="col"><h3>${esc(c.n.toUpperCase())}</h3>
        <p>${esc(c.cf)} Conference · ${c.y1}–${c.y2} (${c.y2 - c.y1 + 1} seasons)</p>
        <table class="tbl">${Object.keys(c.st).map((k) => `<tr><td>${COL_LABEL[k] || k}</td><td class="num">${c.st[k]}</td></tr>`).join('')}</table></div>
      <div class="col"><h3>COLLEGE HONORS</h3>${c.aw.length ? `<ul class="college-aw">${c.aw.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</div></div>`;
  }

  // ================================================================ replays
  function replays() {
    const mine = `${LS().created}:`, kept = Replays.list((m) => m.saved), fresh = Replays.list((m) => !m.saved && m.g.startsWith(mine));
    return `<div class="panel"><h2>SAVED REPLAYS (${kept.length}/${Replays.SAVED})</h2>${Game.clipsHTML(kept, 'Nothing saved yet. Press SAVE on a highlight below, or SAVE REPLAY while one is showing in a game.')}</div>
      <div class="panel"><h2>RECENT HIGHLIGHTS</h2><p class="muted">Touchdowns, interceptions and huge gains from the games you play. The oldest ones make room for new ones, so save the ones you want to keep.</p>${fresh.length > 1 ? `<p><button class="btn sm warn" data-clip="${mine}" data-do="dropall">DISCARD ALL UNSAVED (${fresh.length})</button></p>` : ''}${Game.clipsHTML(fresh.slice(0, 40), 'Play a game and its highlights show up here.')}</div>`;
  }
  // watch, save or delete a clip on a page or in a box score
  function clipClick(b) {
    const box = b.closest('#modal') && +b.closest('[data-boxid]').dataset.boxid, y = window.scrollY, my = $modal().scrollTop;
    const back = () => { hideGame(); if (box) { openBox(box); $modal().scrollTop = my; } else { render(); window.scrollTo(0, y); } };
    Game.clipAct(b, back, () => { closeModal(); showGame(); });
  }

  // ================================================================ box score
  function openBox(gid) {
    const f = League.findGame(gid);
    if (!f) return;
    const g = f.g;
    const L = LS();
    const qn = Math.max(4, (g.q && g.q[g.h] ? g.q[g.h].length : 4));
    const qh = Array.from({ length: qn }, (_, i) => `<th class="num">${i < 4 ? 'Q' + (i + 1) : 'OT'}</th>`).join('');
    const line = (tid, sc) => `<tr><td>${logo(tid)}${esc(T(tid).name)}</td>${Array.from({ length: qn }, (_, i) => `<td class="num">${g.q && g.q[tid] ? g.q[tid][i] || 0 : ''}</td>`).join('')}<td class="num gold"><b>${sc}</b></td></tr>`;
    let body = '';
    if (g.box) {
      const byTeam = { [g.h]: [], [g.a]: [] };
      for (const pid in g.box) {
        const p = League.player(pid);
        if (!p) continue;
        const tid = has(g.box[pid].t) ? g.box[pid].t : p.team;
        if (byTeam[tid]) byTeam[tid].push({ p, s: g.box[pid] });
      }
      const sect = (list, ttl, hasF, cols, sort) => {
        const l = list.filter((x) => hasF(x.s)).sort((a, b) => sort(b.s) - sort(a.s));
        if (!l.length) return '';
        return `<h3>${ttl}</h3><table class="tbl"><tr><th>PLAYER</th>${cols.map((c) => `<th class="num">${c[0]}</th>`).join('')}</tr>${l.map((x) => `<tr><td>${plink(x.p, true)} <small>${x.p.pos}</small></td>${cols.map((c) => `<td class="num">${c[1](x.s)}</td>`).join('')}</tr>`).join('')}</table>`;
      };
      const teamBox = (tid) => {
        const list = byTeam[tid];
        return `<div class="col"><h2>${logo(tid)}${esc(T(tid).name.toUpperCase())}</h2>
          ${g.pen && g.pen[tid] ? `<p class="muted">Penalties: ${g.pen[tid].n} for ${g.pen[tid].y} yards</p>` : ''}
          ${sect(list, 'PASSING', (s) => s.pa, [['C/ATT', (s) => `${s.pc || 0}/${s.pa}`], ['YDS', (s) => s.py || 0], ['TD', (s) => s.ptd || 0], ['INT', (s) => s.pint || 0], ['RTG', (s) => League.passerRating(s).toFixed(1)]], (s) => s.pa)}
          ${sect(list, 'RUSHING', (s) => s.ra, [['CAR', (s) => s.ra], ['YDS', (s) => s.ry || 0], ['TD', (s) => s.rtd || 0], ['LNG', (s) => s.rlng || 0]], (s) => s.ry || 0)}
          ${sect(list, 'RECEIVING', (s) => s.rec || s.tgt, [['TGT', (s) => s.tgt || 0], ['REC', (s) => s.rec || 0], ['YDS', (s) => s.rcy || 0], ['TD', (s) => s.rctd || 0]], (s) => s.rcy || 0)}
          ${sect(list, 'DEFENSE', (s) => s.tkl || s.sck || s.dint || s.pd, [['TKL', (s) => s.tkl || 0], ['SCK', (s) => s.sck || 0], ['INT', (s) => s.dint || 0], ['PD', (s) => s.pd || 0], ['FF', (s) => s.ff || 0]], (s) => (s.tkl || 0) + (s.sck || 0) * 3 + (s.dint || 0) * 4)}
          ${sect(list, 'KICKING', (s) => s.fga || s.xpa || s.pnt, [['FG', (s) => `${s.fgm || 0}/${s.fga || 0}`], ['XP', (s) => `${s.xpm || 0}/${s.xpa || 0}`], ['PUNTS', (s) => s.pnt || 0], ['AVG', (s) => (s.pnt ? (s.pny / s.pnt).toFixed(1) : '-')]], () => 1)}
          ${sect(list, 'RETURNS', (s) => s.kr || s.pr, [['KR', (s) => s.kr || 0], ['YDS', (s) => s.kry || 0], ['PR', (s) => s.pr || 0], ['YDS', (s) => s.pry || 0], ['TD', (s) => (s.krtd || 0) + (s.prtd || 0)]], (s) => (s.kry || 0) + (s.pry || 0))}
        </div>`;
      };
      const scoring = (g.log || []).filter((x) => x.pts >= 2).map((x) => `<tr><td>${x.q > 4 ? 'OT' : 'Q' + x.q}</td><td>${U.fmtClock(x.tm)}</td><td>${logo(x.t)}${T(x.t).abbr}</td><td>${esc(x.d)}</td></tr>`).join('');
      body = `${scoring ? `<h3>SCORING SUMMARY</h3><table class="tbl">${scoring}</table>` : ''}<div class="row">${teamBox(g.a)}${teamBox(g.h)}</div>`;
    } else body = '<p class="muted">Detailed box scores are kept for the current season only.</p>';
    const clips = Replays.list((m) => m.g === Game.keyOf(gid)).reverse();
    $modal().innerHTML = `<div class="modal-box" data-boxid="${gid}"><button class="btn sm warn modal-close" data-act="closemodal">✕</button><div class="card-body">
      <h2>${g.label ? esc(g.label.toUpperCase()) : 'WEEK ' + (g.w + 1)} · ${f.probowl ? L.pb.y : L.year} BOX SCORE</h2>
      ${f.probowl ? '<p class="muted">Exhibition — these stats do not count toward season or career totals.</p>' : ''}
      <table class="tbl"><tr><th>TEAM</th>${qh}<th class="num">FINAL</th></tr>${line(g.a, g.as)}${line(g.h, g.hs)}</table>
      ${clips.length ? `<h3>HIGHLIGHTS</h3>${Game.clipsHTML(clips, '')}` : ''}
      ${body}</div></div>`;
    $modal().classList.remove('hidden');
  }

  function closeModal() { $modal().classList.add('hidden'); $modal().innerHTML = ''; }

  // ================================================================ actions
  function showGame() {
    $app().classList.add('hidden');
    document.getElementById('gameWrap').classList.remove('hidden');
  }
  function hideGame() {
    document.getElementById('gameWrap').classList.add('hidden');
    $app().classList.remove('hidden');
  }
  function playGame() {
    const L = LS();
    const g = League.userGame();
    if (!g) return;
    const playoff = L.phase === 'playoffs';
    showGame();
    Game.start(g, playoff, (m) => {
      League.recordGame(g, m, playoff);
      League.simRemainingCurrent();
      hideGame();
      tab = 'home';
      render();
      openBox(g.id);
    }, { resume: League.liveGame(g), onExit: leftGame });
  }
  function leftGame() { hideGame(); tab = 'home'; render(); }
  function playProBowl() {
    const L = LS();
    const g = L.pb.game;
    showGame();
    Game.start(g, true, (m) => {
      League.recordProBowl(m);
      hideGame();
      tab = 'home';
      render();
      openBox(g.id);
    }, { user: League.PB_OF[T(L.user).conf], resume: League.liveGame(g), onExit: leftGame });
  }

  async function download(name, text) {
    if (window.claude && window.claude.use) {
      const d = await window.claude.use('downloads');
      if (!d) { Dialog.tell('Saving files is not available here. Your league is still saved.'); return; }
      try { await d.save({ filename: name, data: text }); } catch (e) { if (e.code !== 'declined') Dialog.tell('The file could not be saved here. Try opening the game on a computer.'); }
      return;
    }
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importSave() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = () => {
      const f = inp.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        const n = Slots.empty();
        if (!n) return noRoom();
        try { League.importJSON(rd.result, n); st.teamView = null; tab = 'home'; render(); Dialog.tell(`Imported into save ${n}. Your other saves were not changed.`); }
        catch (e) { Dialog.tell('Could not import: ' + e.message); }
      };
      rd.readAsText(f);
    };
    inp.click();
  }

  const ACTIONS = {
    title: () => { closeModal(); title(); },
    continue: () => openSave(Slots.last()),
    saves: () => { closeModal(); Game.stop(); savesScreen(); },
    svplay: (el) => openSave(+el.dataset.n),
    svcopy: async (el) => {
      const a = +el.dataset.n, b = Slots.empty();
      if (!b) return noRoom();
      const ok = await Slots.copy(a, b);
      if (ok) Cloud.changed(b);
      savesScreen();
      Dialog.tell(ok ? `Save ${a} was copied to save ${b}.` : 'There is not enough browser storage for another copy. Export the save to a file instead.');
    },
    svexport: async (el) => { const n = +el.dataset.n, i = Slots.info(n); download(`overdrive-football-save${n}${i ? '-' + i.y : ''}.json`, await Slots.raw(n)); },
    svdelete: (el) => {
      const n = +el.dataset.n;
      Dialog.ask(`Delete save ${n} (${Slots.label(Slots.info(n))}) forever, on every device? This cannot be undone.`, () => { League.wipe(n); savesScreen(); }, 'DELETE', 'warn');
    },
    newgame: () => { if (!Slots.empty()) return noRoom(); pickTeam = U.randInt(0, DATA.teams.length - 1); newLen = 17; newOvr = League.preview(); newGameScreen(); },
    pickteam: (el) => { pickTeam = +el.dataset.i; const name = document.getElementById('coachName').value; newLen = +document.getElementById('seasonLen').value; newGameScreen(); document.getElementById('coachName').value = name; },
    startleague: () => {
      const name = (document.getElementById('coachName').value || 'Coach').trim(), len = +document.getElementById('seasonLen').value;
      const n = Slots.empty();
      if (!n) return noRoom();
      $app().innerHTML = '<div class="content center"><h2>BUILDING THE LEAGUE…</h2></div>';
      setTimeout(() => {
        Slots.use(n); // always an empty slot: no other franchise is touched
        League.newLeague(pickTeam, name, len); Slots.tidy();
        Object.assign(st.tr, { give: [], get: [], msg: '' }); st.teamView = null; st.schedWeek = null;
        tab = 'home'; render();
      }, 30);
    },
    play: () => playGame(),
    simgame: () => { const g = League.userGame(); if (League.liveGame(g)) return; League.simRemainingCurrent(); render(); if (g) openBox(g.id); },
    simround: () => { League.simRemainingCurrent(); render(); },
    simseason: () => {
      if (League.liveGame(League.userGame())) return;
      Dialog.ask('Simulate every remaining regular-season game, including yours?', () => { League.simToEndOfRegular(); render(); }, 'SIMULATE');
    },
    playpb: () => playProBowl(),
    simpb: () => { if (League.liveGame(LS().pb.game)) return; League.simProBowl(); render(); openBox(LS().pb.game.id); },
    pbside: (el) => { st.pbSide = el.dataset.side; render(); },
    apteam: (el) => { st.apTeam = el.dataset.k; render(); },
    todraft: () => { League.startDraft(); render(); },
    draftsim: () => { League.cpuDraftUntilUser(); render(); },
    draftauto: () => { Dialog.ask('Let the computer make the rest of the picks (including yours)?', () => { League.autoDraftAll(); render(); }, 'AUTO DRAFT'); },
    draftpick: (el) => { League.draftPlayer(+el.dataset.pid); League.cpuDraftUntilUser(); render(); },
    newseason: () => {
      $app().querySelector('#tabContent').innerHTML = '<div class="panel center"><h2>ADVANCING TO NEXT SEASON…</h2></div>';
      setTimeout(() => { League.startNewSeason(); tab = 'home'; render(); }, 30);
    },
    teamsub: (el) => { st.teamSub = el.dataset.sub; render(); },
    teamsback: () => { st.teamView = null; st.teamSub = 'lineup'; render(); },
    depthedit: () => { st.depthEdit = !st.depthEdit; st.cutMode = false; st.depthSel = null; render(); },
    depthpick: (el) => {
      const L = LS();
      const pid = +el.dataset.pid;
      const a = st.depthSel ? League.player(st.depthSel) : null, b = League.player(pid);
      if (a && a.id !== b.id && a.pos === b.pos) { League.swapDepth(L.user, a.id, b.id); League.save(); st.depthSel = null; }
      else st.depthSel = a && a.id === pid ? null : pid;
      render();
    },
    retpick: () => pickReturner(),
    setret: (el) => { League.setReturner(LS().user, +el.dataset.pid); League.save(); closeModal(); render(); },
    resetdepth: () => { League.resetDepth(LS().user); League.save(); st.depthSel = null; render(); },
    release: (el) => {
      const p = League.player(+el.dataset.pid);
      const { err, rep } = League.cutCheck(p.id);
      if (err) return Dialog.tell(err);
      const need = DATA.positions[p.pos].start;
      Dialog.ask(`Cut ${p.pos} ${pname(p)} (${p.ovr} overall, age ${p.age})? He becomes a free agent and any team can sign him.${rep ? ` You need at least ${need} ${p.pos}, so free agent ${pname(rep)} (${rep.ovr} overall) will be signed to replace him.` : ''}`, () => {
        const e = League.releasePlayer(p.id); if (e) Dialog.tell(e);
        st.depthSel = null; closeModal(); render();
      }, 'CUT', 'warn');
    },
    gocut: () => { tab = 'roster'; st.teamSub = 'lineup'; st.cutMode = true; st.depthEdit = false; st.depthSel = null; render(); window.scrollTo(0, 0); },
    needs: () => { tab = 'roster'; st.teamSub = 'needs'; st.depthSel = null; closeModal(); render(); window.scrollTo(0, 0); },
    cutmode: () => { st.cutMode = !st.cutMode; st.depthEdit = false; st.depthSel = null; render(); },
    sign: (el) => { const err = League.signFA(+el.dataset.pid, LS().user); if (err) Dialog.tell(err); render(); },
    trpick: (el) => { toggleAsset(el.dataset.side, el.dataset.k); render(); },
    trplayer: (el) => { const p = League.player(+el.dataset.pid); toggleAsset(p.team === LS().user ? 'give' : 'get', keyP(p)); render(); },
    trside: (el) => { st.tr.side = el.dataset.side; render(); },
    trinfo: (el) => openCard(+el.dataset.pid, 'stats'),
    trclear: () => { Object.assign(st.tr, { give: [], get: [], msg: '' }); render(); },
    trask: () => {
      const tr = st.tr, add = League.askFor(tr.tid, tr.give, tr.get);
      if (add) { tr.give.push(...add); tr.msg = `They want ${add.map(League.assetName).join(' and ')}. It has been added to your offer.`; }
      else tr.msg = 'Nothing you have would get this done.';
      render();
    },
    trdo: () => {
      const tr = st.tr;
      Dialog.ask(`You give: ${tr.give.map(League.assetName).join(', ')}. You get: ${tr.get.map(League.assetName).join(', ')}. Make this trade?`, () => {
        const name = T(tr.tid).name, err = League.makeTrade(tr.tid, tr.give, tr.get);
        if (err) tr.msg = err; else Object.assign(tr, { give: [], get: [], msg: `Trade complete with the ${name}.` });
        render();
      }, 'MAKE THE TRADE');
    },
    ofyes: (el) => {
      const o = League.offers().find((x) => x.id === el.dataset.id);
      if (!o) return render();
      Dialog.ask(`You give: ${o.give.map(League.assetName).join(', ')}. You get: ${o.get.map(League.assetName).join(', ')}. Make this trade?`, () => {
        const err = League.acceptOffer(o.id);
        render();
        if (err) Dialog.tell(err);
      }, 'MAKE THE TRADE');
    },
    ofno: (el) => { League.declineOffer(el.dataset.id); render(); },
    ofedit: (el) => {
      const o = League.offers().find((x) => x.id === el.dataset.id);
      if (!o) return render();
      Object.assign(st.tr, { tid: o.t, give: [...o.give], get: [...o.get], msg: 'Change the offer below. The bar shows if they still agree.' });
      tab = 'trade'; render();
      document.getElementById('trBuild').scrollIntoView();
    },
    tradewith: (el) => openTrade(+el.dataset.tid),
    tradeasset: (el) => { const tid = +el.dataset.tid; openTrade(tid, tid === LS().user ? 'give' : 'get', el.dataset.k); },
    leadmore: () => { st.lead.limit += 50; render(); },
    franchiseboard: (el) => { st.lead.scope = el.dataset.tid; st.lead.season = 'career'; tab = 'leaders'; render(); },
    cardtab: (el) => openCard(st.card.pid, el.dataset.tab),
    closemodal: () => closeModal(),
    full: () => Full.toggle(),
    exportsave: () => download(`overdrive-football-${LS().year}.json`, League.exportJSON()),
    importsave: () => importSave(),
    deletesave: () => { Dialog.ask('Delete this save forever, on every device? This cannot be undone (export a backup first if unsure).', () => { League.wipe(); title(); }, 'DELETE', 'warn'); },
  };

  function onChange(key, val, el) {
    const L = LS();
    switch (key) {
      case 'draftPos': st.draftPos = val; break;
      case 'faPos': st.faPos = val; break;
      case 'draftSort': st.draftSort = val; break;
      case 'faSort': st.faSort = val; break;
      case 'trPos': st.tr.pos[el.dataset.side] = val; break;
      case 'trTeam': Object.assign(st.tr, { tid: +val, get: [], msg: '' }); break;
      case 'schedWeek': st.schedWeek = +val; break;
      case 'allYear': st.allYear = val; break;
      case 'leadCat': st.lead.cat = val; st.lead.limit = 50; break;
      case 'leadSeason': st.lead.season = val; st.lead.limit = 50; break;
      case 'leadScope': st.lead.scope = val; st.lead.limit = 50; break;
      case 'leadPo': st.lead.po = el.checked; break;
      case 'leadActive': st.lead.active = el.checked; break;
      case 'qlen': L.settings.qlen = +val; League.save(); break;
      case 'season': League.setSeasonLength(+val); st.schedWeek = null; break;
      case 'diff': L.settings.diff = val; League.save(); break;
      case 'aim': L.settings.aim = val; League.save(); break;
      case 'sides': L.settings.sides = val; League.save(); break;
      case 'move': L.settings.move = val; League.save(); break;
      case 'passType': L.settings.passType = val; League.save(); break;
      case 'defense': L.settings.defense = val; League.save(); break;
      case 'gameSpeed': L.settings.gameSpeed = val; League.save(); break;
      case 'injuries': L.settings.injuries = val; League.save(); break;
      case 'replays': L.settings.replays = val; League.save(); break;
      case 'labels': L.settings.labels = val; League.save(); break;
    }
    render();
  }

  function onClick(e) {
    if (e.target.closest('#gameWrap')) return;
    if (e.target.id === 'modal') { closeModal(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { tab = nav.dataset.nav; if (tab === 'teams') st.teamView = null; st.teamSub = 'lineup'; st.depthSel = null; st.cutMode = false; closeModal(); render(); window.scrollTo(0, 0); return; }
    // actions win over the card/team links they sit inside (e.g. a SIGN button on a card)
    const clip = e.target.closest('[data-clip]');
    if (clip) { clipClick(clip); return; }
    const act = e.target.closest('[data-act]');
    if (act && ACTIONS[act.dataset.act]) { ACTIONS[act.dataset.act](act); return; }
    const pl = e.target.closest('[data-player]');
    if (pl) { openCard(+pl.dataset.player, 'stats'); return; }
    const tm = e.target.closest('[data-team]');
    if (tm) { closeModal(); tab = 'teams'; st.teamView = +tm.dataset.team; st.teamSub = 'lineup'; if (st.teamView === LS().user) tab = 'roster'; render(); window.scrollTo(0, 0); return; }
    const bx = e.target.closest('[data-box]');
    if (bx) { openBox(+bx.dataset.box); }
  }

  function init() {
    document.addEventListener('click', onClick);
    Replays.onChange(() => { if (tab === 'replays' && !Game.active && document.getElementById('tabContent') && !$app().classList.contains('hidden')) render(); });
    // when the cloud check finishes, redraw the title screen or a page that is now out of date
    const all = () => Slots.ids.map((n) => Store.get(Slots.key('info', n))).join();
    let shown = all();
    Cloud.onStatus((s) => {
      if (s !== 'ok' || Game.active) return;
      const now = all(), moved = now !== shown;
      shown = now;
      if (document.querySelector('.title-screen')) { if (moved) title(); }
      else if (document.querySelector('.saves-screen')) { if (moved) savesScreen(); }
      else if (League.state && !document.getElementById('coachName') && JSON.stringify(League.state) !== Store.get(Slots.key('save', Slots.cur))) { closeModal(); Slots.open(Slots.cur).then(() => { if (League.load()) render(); else title(); }); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !Game.active) closeModal(); });
  }

  return { init, title, render };
})();
