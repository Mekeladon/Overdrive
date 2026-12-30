// ===== Overdrive Football — playable on-field game (offense AND defense) =====
'use strict';

const Game = (() => {
  // 12 px per yard across, 6 px per yard of depth (more depth, like a raised sideline camera), 6.4 px per yard
  // of height. The camera follows the ball both ways; the stands show when play is near the far sideline.
  // The picture is 480 x 300 on a computer; on a phone layout() reshapes it to fill the screen.
  let W = 480, H = 300, VCY = 160;
  const SX = 12, SY = 6, ZP = 6.4;
  const FW = 53.33, C = FW / 2;
  const HASH = [23.58, 29.75];
  const ELIG = ['WR1', 'WR2', 'WR3', 'TE', 'RB'];
  const GOOD = '#7dff7a', BAD = '#ff6b6b';
  // Contact boxes in yards. They match what you see: the field is drawn 12 px per yard across and 4 px per
  // yard deep, so two players touch when their shadows (drawn at exactly this size) overlap.
  const HB = { rx: 0.75, ry: 1.3 };        // tackles
  const BLK = { rx: 0.8, ry: 1.6 };        // blocks
  // A pass is only caught, tipped or picked off by a player the ball physically reaches: its ground spot inside
  // his body (about his shadow) while it is low enough to reach. Arms up (reach pose) and dives extend it.
  const REACH = { rx: 0.55, ry: 0.7, h: 2.6, hUp: 3.3 };
  const SPEEDS = { slow: 0.62, normal: 0.75, fast: 0.9 };
  const touching = (a, b, box) => Math.abs(a.x - b.x) < box.rx && Math.abs(a.y - b.y) < box.ry;

  // How squarely a moving body meets another: 0 = straight through the middle, 1 or more = off the edge.
  function offCenter(ax, ay, avx, avy, b, bvx, bvy, box) {
    const vx = avx - bvx, vy = avy - bvy;
    if (Math.hypot(vx, vy) < 1.2) return 0.3; // moving together: he is simply on him
    const dx = (b.x - ax) / box.rx, dy = (b.y - ay) / box.ry, ux = vx / box.rx, uy = vy / box.ry;
    return Math.abs(dx * uy - dy * ux) / (Math.hypot(ux, uy) || 1);
  }
  // speed at which two players run into each other (yards per second), from before the collision slowed them
  function closing(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    return ((a.pvx - b.pvx) * dx + (a.pvy - b.pvy) * dy) / l;
  }
  // Nobody takes a perfect line to a runner. Each time a defender sets out he is off by a little, less if he is a
  // good tackler, and that is what makes him hit square or slide off.
  function pursue(e, c, sp) {
    const ip = interceptPt(e, c, sp);
    if (e.off === undefined) e.off = U.gauss(0, 1.42 - ((e.p ? e.p.a.tkl || 45 : 50) - 60) * 0.009);
    const dx = ip.x - e.x, dy = ip.y - e.y, l = Math.hypot(dx, dy) || 1;
    return { x: ip.x - (dy / l) * e.off * 0.6, y: ip.y + (dx / l) * e.off };
  }
  const STRIP = 12.1;      // a hit this hard and this square on a passer in the pocket knocks the ball out
  const HARD_HIT = 4.5;   // a collision this fast knocks a man off his path
  const SHOVE = 5;      // before the throw it takes this much, most of it from the defender
  const LATE = 0.5;      // seconds after the throw when hitting the passer is a foul
  let LOG = null;         // contact log for tests

  let cv, ctx, overlay, hintEl, active = false, raf = 0, lastTs = 0;
  let M = null;      // Sim match object
  let S = null;      // controller state
  const keys = {};
  const ptr = { down: false, x: 0, y: 0, sx: 0, sy: 0, t0: 0, moved: 0, hx: 240, hy: 160, over: false, id: null, touch: false };
  let touchUI = false, portrait = false, hudIn = 4, tbKey = '';
  const mouseMove = () => { const st = League.state && League.state.settings; return !!(st && st.move === 'mouse') && ptr.over && !ptr.touch; };

  // ---------------------------------------------------------------- playbook
  // Route points are [downfield, lateral]; lateral > 0 = toward the middle of the field (for RBs: see play.rb)
  const ROUTES = {
    go: { pts: [[32, 0]] }, slant: { pts: [[3, 0], [16, 9]] }, out: { pts: [[9, 0], [9.5, -12]] }, in: { pts: [[8, 0], [8, 26]] },
    curl: { pts: [[11, 0], [9, 1]], stop: true }, post: { pts: [[9, 0], [27, 18]] }, corner: { pts: [[10, 0], [24, -12]] },
    hitch: { pts: [[6, 0], [5, 0]], stop: true }, drag: { pts: [[2, 0], [5, 22]] }, seam: { pts: [[28, 1]] },
    flat: { pts: [[1, -6], [5, -13]] }, wheel: { pts: [[1, -7], [5, -11], [30, -11]] }, check: { pts: [[2, -6], [6, -10]], delay: 1.1 },
    dig: { pts: [[11, 0], [11, 28]] }, comeback: { pts: [[15, 0], [12, -3]], stop: true }, fade: { pts: [[30, -4]] },
    stick: { pts: [[5, 0], [5, 2]], stop: true }, sluggo: { pts: [[4, 0], [7, 3.5], [30, 3.5]] }, cross: { pts: [[8, 0], [17, 26]] },
    angle: { pts: [[2, -4], [5, 3], [7, 6]] },
  };
  const PLAYS = {
    pass: [
      { id: 'slants', name: 'SLANTS', r: { WR1: 'slant', WR2: 'slant', WR3: 'hitch', TE: 'drag', RB: 'check' }, rb: 1 },
      { id: 'verts', name: 'FOUR VERTS', r: { WR1: 'go', WR2: 'go', WR3: 'seam', TE: 'seam', RB: 'flat' }, rb: -1 },
      { id: 'curls', name: 'CURL FLAT', r: { WR1: 'curl', WR2: 'curl', WR3: 'flat', TE: 'curl', RB: 'flat' }, rb: 1 },
      { id: 'postc', name: 'POST CORNER', r: { WR1: 'post', WR2: 'corner', WR3: 'corner', TE: 'in', RB: 'wheel' }, rb: 1 },
      { id: 'mesh', name: 'MESH', r: { WR1: 'in', WR2: 'in', WR3: 'drag', TE: 'drag', RB: 'flat' }, rb: -1 },
      { id: 'outs', name: 'QUICK OUTS', r: { WR1: 'out', WR2: 'out', WR3: 'hitch', TE: 'out', RB: 'check' }, rb: 1 },
      { id: 'shot', name: 'SHOT PLAY', r: { WR1: 'post', WR2: 'go', WR3: 'seam', TE: 'curl', RB: 'check' }, rb: -1 },
      { id: 'dig', name: 'DIG', r: { WR1: 'dig', WR2: 'go', WR3: 'drag', TE: 'seam', RB: 'check' }, rb: 1 },
      { id: 'smash', name: 'SMASH', r: { WR1: 'hitch', WR2: 'hitch', WR3: 'corner', TE: 'corner', RB: 'flat' }, rb: -1 },
      { id: 'flood', name: 'FLOOD', r: { WR1: 'go', WR2: 'post', WR3: 'out', TE: 'drag', RB: 'flat' }, rb: 1 },
      { id: 'stick', name: 'STICK', r: { WR1: 'go', WR2: 'slant', WR3: 'stick', TE: 'stick', RB: 'flat' }, rb: 1 },
      { id: 'comeback', name: 'COMEBACKS', r: { WR1: 'comeback', WR2: 'comeback', WR3: 'seam', TE: 'curl', RB: 'check' }, rb: -1 },
      { id: 'sluggo', name: 'SLUGGO', r: { WR1: 'sluggo', WR2: 'sluggo', WR3: 'drag', TE: 'curl', RB: 'check' }, rb: 1 },
      { id: 'cross', name: 'CROSSERS', r: { WR1: 'cross', WR2: 'dig', WR3: 'go', TE: 'out', RB: 'angle' }, rb: 1 },
      { id: 'fades', name: 'FADES', r: { WR1: 'fade', WR2: 'fade', WR3: 'slant', TE: 'stick', RB: 'flat' }, rb: -1 },
    ],
    run: [
      { id: 'iz', name: 'INSIDE ZONE', hole: 1.5, lead: 0.9 },
      { id: 'dive', name: 'DIVE', hole: 0.4, lead: 0.6 },
      { id: 'power', name: 'POWER', hole: 3.4, lead: 1.0 },
      { id: 'ot', name: 'OFF TACKLE', hole: 5.5, lead: 1.1 },
      { id: 'counter', name: 'COUNTER', hole: -4.5, lead: 1.2, hand: 0.15 },
      { id: 'stretch', name: 'STRETCH', hole: 9, lead: 1.35 },
      { id: 'sweep', name: 'SWEEP', hole: 12, lead: 1.6 },
      { id: 'draw', name: 'DRAW', hole: 1.8, lead: 0.8, hand: 0.55 },
    ],
  };
  PLAYS.pass.forEach((p) => { p.type = 'pass'; });
  PLAYS.run.forEach((p) => { p.type = 'run'; });
  // the quarterback goes under center: a knee keeps the clock running, a spike stops it
  const KNEEL = { id: 'kneel', type: 'kneel', name: 'SNAPS AT 1' }, SPIKE = { id: 'spike', type: 'spike', name: 'STOPS CLOCK' };
  const quick = (p) => !!p && (p.type === 'kneel' || p.type === 'spike');
  const DEF_CALLS = [
    { id: 'man', name: 'MAN', desc: 'LOCK ON' },
    { id: 'zone', name: 'ZONE', desc: 'COVER AREAS' },
    { id: 'blitz', name: 'BLITZ', desc: 'SEND LBS' },
  ];
  const ROUTE_COL = { WR1: '#ffe14d', WR2: '#4de1ff', WR3: '#ff7ae0', TE: '#ffa94d', RB: '#ffffff' };

  // Formations: where the same eleven men line up. [yards from the ball, yards from the middle]; + is the tight end's
  // usual side. The five linemen never move.
  const FORMS = {
    spread: { name: 'SPREAD', QB: [-4.5, 0], RB: [-5.5, 2.4], TE: [-1, 6.8], WR1: [-1, -18], WR2: [-1, 19], WR3: [-1.6, -10.5] },
    trips: { name: 'TRIPS', QB: [-4.5, 0], RB: [-5.5, -2.4], TE: [-1, 6.8], WR1: [-1, -19], WR2: [-1, 20], WR3: [-1.6, 13.5] },
    bunch: { name: 'BUNCH', QB: [-4.5, 0], RB: [-5.5, 2.4], TE: [-1, -13], WR1: [-2.2, -16], WR2: [-1, 18], WR3: [-2.2, -10] },
    empty: { name: 'EMPTY', QB: [-5, 0], RB: [-1.6, 13], TE: [-1, 6.8], WR1: [-1, -20], WR2: [-1, 20.5], WR3: [-1.6, -11.5] },
    pistol: { name: 'PISTOL', QB: [-4, 0], RB: [-6.3, 0], TE: [-1, 6.8], WR1: [-1, -18], WR2: [-1, 18], WR3: [-1.6, -10] },
    single: { name: 'SINGLEBACK', QB: [-1.9, 0], RB: [-6.4, 0], TE: [-1, 6.6], WR1: [-1, -17], WR2: [-1, 17], WR3: [-1.8, -8.5] },
    iform: { name: 'I-FORM', QB: [-1.9, 0], RB: [-6.5, 0], TE: [-4.2, 1.6], WR1: [-1, -16], WR2: [-1, 16], WR3: [-1.8, -7.2] },
    heavy: { name: 'HEAVY', QB: [-1.9, 0], RB: [-6.2, 0], TE: [-1, 6.4], WR1: [-1, -10.5], WR2: [-1, 11], WR3: [-1.8, -6.6] },
  };
  const SETS = {
    slants: 'spread trips single', verts: 'spread empty trips', curls: 'spread pistol single', postc: 'pistol single heavy', mesh: 'bunch empty spread',
    outs: 'trips spread empty', shot: 'single heavy pistol', dig: 'bunch trips spread', smash: 'bunch trips spread', flood: 'trips bunch single',
    stick: 'trips empty bunch', comeback: 'spread pistol single', sluggo: 'spread pistol trips', cross: 'bunch single spread', fades: 'heavy empty spread',
    iz: 'pistol single spread', dive: 'iform heavy', power: 'iform heavy single', ot: 'iform pistol single', counter: 'iform pistol trips',
    stretch: 'pistol single spread', sweep: 'spread trips iform', draw: 'spread trips',
  };
  // a formation the play is run from; the big ones are for short yardage
  function pickForm(play, not) {
    let l = (SETS[play.id] || 'spread').split(' ');
    if (S.togo <= 2 || S.los >= 96) { const big = l.filter((f) => f === 'iform' || f === 'heavy'); if (big.length) l = big; }
    const other = l.filter((f) => f !== not);
    return U.pick(other.length ? other : l);
  }
  // offsets from the line of scrimmage: [role, dx, y]
  function formation(flip, id = 'spread') {
    const m = (dy) => (flip ? C - dy : C + dy), F = FORMS[id];
    const f = [];
    for (let i = 0; i < 5; i++) f.push(['OL', -0.8, m(-4.2 + i * 2.1)]);
    for (const r of ['QB', 'RB', 'TE', 'WR1', 'WR2', 'WR3']) f.push([r, F[r][0], m(F[r][1])]);
    return f;
  }
  // backed up near the goal line the backfield lines up shallower
  const backX = (dx) => (S.los < 6 && dx < -3 ? dx * 0.5 : dx);
  // where the defense stands against a formation: corners and safeties over their receivers
  function defSpots(id) {
    const F = FORMS[id], m = (dy) => (S.flip ? C - dy : C + dy), at = (dx, dy) => ({ x: Math.min(S.los + dx, 109.4), y: U.clamp(m(dy), 1, FW - 1) });
    const wide = (r) => Math.abs(F[r][1]) > 8;
    return {
      CB1: at(5.5, F.WR1[1]), CB2: at(5.5, F.WR2[1]), S1: at(7, F.WR3[1] + 1), S2: at(14, 4),
      LB1: wide('TE') ? at(4.5, F.TE[1] + 0.6) : at(5, -6), LB2: wide('RB') ? at(5, F.RB[1] - 0.6) : at(5, 0), LB3: at(5, id === 'heavy' ? 7.6 : 6),
    };
  }
  // The offense shifts into another formation and the defense moves with it.
  function shiftTo(id) {
    if (S.form === id) return;
    S.form = id;
    const D = defSpots(id), to = {};
    for (const [r, dx, y] of formation(S.flip, id)) if (r !== 'OL') to[r] = { x: S.los + backX(dx), y };
    for (const e of S.ents) {
      const t = e.side === 'O' ? to[e.role] : D[e.role];
      if (!t || Math.hypot(t.x - e.hx, t.y - e.hy) < 0.05) continue;
      e.hx = t.x; e.hy = t.y; e.via = null; e.shift = true;
      if (e.role === 'QB') e.back = t.x;
      // a man changing sides goes in motion straight across, just behind the line and in front of the backfield
      if (e.side === 'O' && !['QB', 'RB'].includes(e.role) && (e.y - C) * (t.y - C) < 0 && e.x < S.los + 0.5 && e.x > S.los - 3) {
        const k = Math.sign(e.y - C), x = S.los - 3.1;
        e.via = [{ x, y: C + k * 5.5 }, { x, y: C - k * 5.5 }].filter((v) => (e.y - v.y) * k > 0);
      }
      e.wd = Math.hypot(e.hx - e.x, e.hy - e.y);
      if (e.side === 'D') e.react = U.rand(0.25, 0.7); // he has to see it first
      S.set = S.oset = false; S.lineT = 1.2; S.setT = S.oT = 0;
    }
  }
  function routeWps(role, sx, sy, play, flip) {
    const rn = play.r[role];
    if (!rn) return null;
    const r = ROUTES[rn];
    const inward = sy < C ? 1 : -1, back = role === 'RB' && Math.abs(sy - C) < 6; // a back split out wide runs his route like a receiver
    const rbDir = play.rb * (flip ? -1 : 1);
    return r.pts.map(([dx, dy]) => ({
      x: Math.min(sx + dx, 109),
      y: U.clamp(back ? sy - dy * rbDir : sy + dy * inward, 1.5, FW - 1.5),
    }));
  }

  // Small route diagram drawn for each play button
  const diagCache = {};
  function diagramURL(play, id = 'spread', flip = false) {
    const key = `${play.id}/${id}/${flip}`;
    if (diagCache[key]) return diagCache[key];
    const c = document.createElement('canvas');
    c.width = 64; c.height = 40;
    const x = c.getContext('2d');
    x.fillStyle = '#2f7d2d'; x.fillRect(0, 0, 64, 40);
    const look = play.type === 'form'; // only the men, close up
    const px = (dx) => Math.round(look ? 50 + dx * 5.5 : 4 + (dx + 7) * 1.45);
    const py = (y) => Math.round(2 + (y / FW) * 36);
    x.fillStyle = 'rgba(255,255,255,0.55)'; x.fillRect(px(0), 0, 1, 40);
    const form = formation(flip, id), side = flip ? -1 : 1;
    for (const [role, dx, y] of form) {
      if (play.type === 'pass' && ELIG.includes(role)) {
        const w = routeWps(role, dx, y, play, flip);
        if (w) plot(x, [{ x: dx, y }, ...w], px, py, ROUTE_COL[role]);
      }
    }
    if (play.type === 'run') {
      const rb = form.find((f) => f[0] === 'RB');
      plot(x, [{ x: rb[1], y: rb[2] }, { x: 0, y: C + play.hole * side }, { x: 7, y: C + play.hole * side }], px, py, '#ff5a5a');
    }
    for (const [role, dx, y] of form) {
      x.fillStyle = role === 'QB' ? '#ffe14d' : '#ffffff';
      if (look) x.fillRect(px(dx) - 2, py(y) - 1, 4, 3); else x.fillRect(px(dx) - 1, py(y) - 1, 2, 2);
    }
    return (diagCache[key] = c.toDataURL());
  }
  function plot(x, pts, px, py, color) {
    x.fillStyle = color;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const x0 = px(a.x), y0 = py(a.y), x1 = px(b.x), y1 = py(b.y);
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
      for (let k = 0; k <= n; k++) x.fillRect(Math.round(x0 + ((x1 - x0) * k) / n), Math.round(y0 + ((y1 - y0) * k) / n), 1, 1);
    }
    const e = pts[pts.length - 1];
    x.fillRect(px(e.x) - 1, py(e.y) - 1, 3, 3);
  }

  // ---------------------------------------------------------------- setup
  function init(canvas, overlayEl, hint) {
    // leaving the app in the middle of a game: write the clock down and hand the whole league to the cloud save
    const away = () => { if (active) touchLive(true); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    window.addEventListener('pagehide', away);
    cv = canvas; ctx = cv.getContext('2d'); overlay = overlayEl; hintEl = hint;
    touchUI = matchMedia('(hover: none) and (pointer: coarse)').matches;
    layout();
    window.addEventListener('resize', layout);
    Full.onChange(() => { layout(); if (active && S && S.paused) renderMenu(); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', (e) => {
      keys[e.key.toLowerCase()] = false;
      if (active && (e.key === ' ' || e.key === 'Enter') && e.target && e.target.tagName === 'BUTTON') e.preventDefault();
    });
    // the empty dock under the field works as a thumb pad too
    const stage = document.getElementById('gameStage');
    stage.addEventListener('pointerdown', (e) => { if (e.target === cv || e.target === stage) onPtrDown(e); });
    window.addEventListener('pointermove', onPtrMove);
    window.addEventListener('pointerup', onPtrUp);
    window.addEventListener('pointercancel', (e) => { if (e.pointerId === ptr.id) { ptr.down = false; if (S) S.aiming = false; } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && active && S && !S.paused && S.phase !== 'overlay' && S.phase !== 'final') togglePause(); });
    bindTouchButtons();
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'touch') return; hideTip(); ptr.over = false; });
  }

  // Fit the field to the screen. Phone upright: field on top, buttons in a dock under it. Phone sideways or
  // tablet: field fills the screen with buttons in the corners. Computer: a 16:10 picture.
  function layout() {
    const vw = window.innerWidth, vh = window.innerHeight, stage = document.getElementById('gameStage'), b = document.body;
    portrait = vh > vw && vw < 700;
    let cw, ch, w = 480, h = 300;
    // phones have rounded corners: upright, the game starts a little lower; sideways, the scores sit further in
    const pad = portrait ? 26 : 0;
    hudIn = !portrait && touchUI ? 34 : 4;
    if (portrait) {
      const dock = 172;
      cw = vw; ch = Math.max(220, Math.min(vh - dock - pad, vw * 1.4));
      w = 320; h = U.clamp(Math.round(w * ch / cw), 188, 448);
    } else if (touchUI) {
      cw = vw; ch = vh; w = U.clamp(Math.round(300 * vw / vh), 400, 700);
    } else { cw = Math.min(vw, (vh - 40) * 1.6); ch = cw / 1.6; }
    b.classList.toggle('g-touch', touchUI); b.classList.toggle('g-port', portrait); b.classList.toggle('g-full', touchUI && !portrait);
    stage.style.width = cw + 'px'; stage.style.height = (portrait ? vh - pad : ch) + 'px'; stage.style.marginTop = pad + 'px';
    cv.style.height = ch + 'px';
    stage.style.setProperty('--ch', ch + 'px'); stage.style.setProperty('--hud', (21 * ch / h) + 'px');
    // the picture is worked out in big retro pixels but painted finer, so things can sit at a true angle
    const k = U.clamp(Math.ceil((cw * (window.devicePixelRatio || 1)) / w), 3, touchUI ? 3 : 4);
    if (cv.width !== w * k || cv.height !== h * k) { cv.width = w * k; cv.height = h * k; }
    W = w; H = h; VCY = 20 + (H - 20) / 2;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (RP) drawReplay(); else if (active && S) draw();
  }

  // ---------------------------------------------------------------- touch
  // Thumb drag: a joystick that starts wherever the finger lands. Returns a direction, or null when idle.
  function stick() {
    if (!ptr.down || !ptr.touch || S.aiming) return null;
    const dx = ptr.x - ptr.sx, dy = ptr.y - ptr.sy, d = Math.hypot(dx, dy);
    if (d < 5) return null;
    if (d > 34) { ptr.sx = ptr.x - dx / d * 34; ptr.sy = ptr.y - dy / d * 34; } // the base follows, so reversing is quick
    return { x: (dx / d) * S.dir, y: dy / d };
  }
  const myQB = () => S.phase === 'live' && !S.fum && S.userOff && !S.ret && S.play && S.play.type === 'pass' && !S.thrown && !S.carrier;
  const myRunner = () => S.phase === 'live' && S.carrier && (S.ret ? !S.userOff : S.userOff);
  function bindTouchButtons() {
    const to = document.getElementById('toBtn');
    to.addEventListener('mousedown', (e) => e.preventDefault());
    to.addEventListener('click', () => { to.blur(); if (active) callTimeout(S.user); });
    const box = document.getElementById('touchBtns');
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    box.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-tb]');
      if (!b || !active || S.paused) return;
      e.preventDefault();
      const k = b.dataset.tb;
      if (k === 'juke') juke();
      else if (k === 'switch') switchDefender();
      else if (k === 'pass') switchPass();
      else if (k === 'run') { S.qbRun = !S.qbRun; S.aiming = false; }
      else if (k === 'kick') kickStop();
      drawTouchButtons();
    });
  }
  const switchPass = () => { S.passType = S.passType === 'lob' ? 'bullet' : 'lob'; };
  // each team has its own sideline all game: yours is the near one (bottom of the screen), theirs the far one
  const benchY = (e, d) => (e.user ? FW + d : -d);
  function drawTimeoutButton() {
    const el = document.getElementById('toBtn'), on = canTimeout(S.user), ice = on && canIce(S.user), key = on ? M.to[S.user] + (ice ? 10 : 0) : 0;
    if (el._k === key) return;
    el._k = key;
    el.classList.toggle('hidden', !on);
    if (on) el.innerHTML = `${ice ? 'ICE KICKER' : 'TIMEOUT'}${touchUI ? '' : ' [T]'}<small>${M.to[S.user]} LEFT</small>`;
  }
  function drawTouchButtons() {
    drawTimeoutButton();
    const list = [];
    if (touchUI && !S.paused) {
      if (myQB()) list.push(['run', S.qbRun ? 'THROW' : 'SCRAMBLE', 'alt'], ['pass', S.passType === 'lob' ? 'LOB' : 'BULLET', 'go']);
      else if (myRunner()) list.push(['juke', 'JUKE', 'go']);
      else if ((S.phase === 'live' && !S.userOff && !S.ret) || onsideLive() || puntRush()) list.push(['switch', 'SWITCH', 'go']);
      else if (S.phase === 'kick' && S.kick && !S.kick.cpu && S.kick.stage === 'hold') list.push(['kick', 'KICK', 'go']);
    }
    if (!touchUI && !S.paused && myQB()) list.push(['pass', S.passType === 'lob' ? 'LOB [Q]' : 'BULLET [Q]', 'go']);
    const key = list.join('|');
    if (key === tbKey) return;
    tbKey = key;
    document.getElementById('touchBtns').innerHTML = list.map(([k, n, c]) => `<button class="tb ${c}" data-tb="${k}">${n}</button>`).join('');
  }
  function drawStick() {
    if (!touchUI || !ptr.down || !ptr.touch || S.aiming || (S.phase !== 'live' && !(puntRush() && S.punt.stage !== 'set'))) return;
    ctx.save();
    ctx.globalAlpha = 0.45; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ptr.sx, ptr.sy, 22, 0, 7); ctx.stroke();
    const dx = ptr.x - ptr.sx, dy = ptr.y - ptr.sy, d = Math.hypot(dx, dy) || 1, k = Math.min(1, 22 / d);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ptr.sx + dx * k, ptr.sy + dy * k, 9, 0, 7); ctx.fill();
    ctx.restore();
  }
  // keyboard hints like [SPACE] mean nothing on a phone
  const forTouch = (html) => (touchUI ? html.replace(/\s*\[(SPACE|ESC|P|K|N|X|A|\d)\]/g, '') : html);

  function canvasPos(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  // Plays are always worked out with the offense moving toward +x. S.dir says which way that points on the
  // screen: 1 = right, -1 = left. Only drawing and controls look at it.
  const sxOf = (x) => Math.round((x - S.cam) * SX * S.dir + W / 2);
  // screen rectangle (left edge, width) covering the yards from a to b
  const spanX = (a, b) => { const p = sxOf(a), q = sxOf(b); return [Math.min(p, q), Math.abs(q - p)]; };
  function dirFor(team) {
    const mine = team === S.user ? 1 : -1;
    const st = League.state && League.state.settings;
    return st && st.sides === 'fixed' ? mine : mine * (M.quarter % 2 ? 1 : -1);
  }
  // Called whenever a team lines up. keep: extra points and 2-point tries stay at the end where the TD was scored.
  function setSides(keep) {
    if (keep && S.camTeam === S.offT) return;
    S.camTeam = S.offT;
    const d = dirFor(S.offT);
    if (d === S.dir) return;
    S.dir = d;
    // Same place in the stadium, measured from the other offense: everyone stays where he is on the screen.
    S.cam = 100 - S.cam; S.camV = -(S.camV || 0);
    for (const e of [...S.ents, ...S.off, ...S.refs]) { e.x = 100 - e.x; e.vx = -e.vx; e.face = -e.face; }
    if (S.ball) S.ball.x = 100 - S.ball.x;
  }
  const syOf = (y) => Math.round(VCY + (y - S.camY) * SY);
  const worldX = (px) => ((px - W / 2) / SX) * S.dir + S.cam;
  const worldY = (py) => (py - VCY) / SY + S.camY;

  // top speed in yards/sec (a 99-speed player is about 9.5): acceleration is unchanged, so it takes a while to get there
  function speedOf(p) { return 5.3 + (p ? p.a.spd : 50) * 0.043; }

  function colorDist(a, b) {
    const x = U.hexToRgb(a), y = U.hexToRgb(b);
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  }
  function makeKits(ut, ot) {
    const user = { helmet: ut.c1, jersey: ut.c1, trim: ut.c2, pants: '#ececec', socks: ut.c1 };
    const similar = colorDist(ut.c1, ot.c1) < 130;
    const opp = similar
      ? U.luminance(ut.c1) > 0.6 && U.luminance(ot.c2) < 0.5 // you are the light team: white would look the same, so they wear their dark color
        ? { helmet: ot.c1, jersey: ot.c2, trim: ot.c1, pants: ot.c1, socks: ot.c2 }
        : { helmet: ot.c1, jersey: '#f4f4f4', trim: ot.c1, pants: U.luminance(ot.c2) < 0.25 ? '#bdbdbd' : ot.c2, socks: ot.c1 }
      : { helmet: ot.c1, jersey: ot.c1, trim: ot.c2, pants: U.luminance(ot.c2) < 0.2 ? '#c9c9c9' : ot.c2, socks: ot.c2 };
    return { user, opp };
  }

  // ---------------------------------------------------------------- match flow
  // In the Pro Bowl everyone wears his conference's uniform and his own team's helmet.
  function kitOf(p, userSide) {
    const kit = userSide ? S.kits.user : S.kits.opp, own = p && League.isPB(userSide ? S.user : S.opp) ? League.team(p.team) : null;
    if (!own) return kit;
    const lids = S.lids || (S.lids = {}), key = `${userSide}${p.team}`;
    return lids[key] || (lids[key] = { ...kit, helmet: own.c1, stripe: own.c2 });
  }
  // opts.user: which team the human coaches (used by the Pro Bowl)
  function start(gameRec, playoff, onFinish, opts = {}) {
    const LS = League.state;
    const user = opts.user !== undefined ? opts.user : LS.user;
    const opp = gameRec.h === user ? gameRec.a : gameRec.h;
    const lv = opts.resume;
    M = Sim.newMatch(gameRec.h, gameRec.a, { playoff });
    if (lv) Object.assign(M, JSON.parse(JSON.stringify(lv.m)));
    M.human = user;
    const ut = League.team(user), ot = League.team(opp);
    const diffMul = { easy: 0.9, normal: 1.0, hard: 1.08 }[LS.settings.diff || 'normal'];
    S = {
      user, opp, ut, ot, rec: gameRec, onFinish, onExit: opts.onExit, kits: makeKits(ut, ot), diff: diffMul,
      phase: 'overlay', cam: 25, camY: 26.67, camVY: 0, ents: [], ball: null, t: 0, banner: null, firstRecv: null,
      los: 25, down: 1, togo: 10, conv: false, aiming: false, aim: null,
      slingshot: (LS.settings.aim || 'sling') === 'sling', timeScale: 1, paused: false,
      defMode: LS.settings.defense || 'play', fat: {}, flip: false, call: null, defCall: 'man', lastDef: 'man',
      hurts: [], ctrlRole: 'LB2', userOff: true, offT: user, defT: opp, passMenu: [], fx: [], camV: 0, dir: 1,
      off: [], refs: [], cut: true, set: true, pc: 20, clk: false, flag: null, fd: null,
    };
    Feats.begin(M, opts.user !== undefined ? 'exhibition' : playoff ? 'playoff' : 'regular', lv && lv.f);
    hideTell();
    active = true;
    lastTs = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    S.cp = lv || { n: 0 };
    if (lv) return resume(lv);
    const userRecv = U.chance(0.5);
    S.firstRecv = userRecv ? user : opp;
    checkpoint({ k: 'ko', team: S.firstRecv }, true); // from here on this game can only be continued, never started over
    showOverlay(`
      <div class="ov-title">${U.esc(ot.name.toUpperCase())} ${gameRec.h === user ? '@' : 'VS'} ${U.esc(ut.name.toUpperCase())}</div>
      <div class="ov-sub">${gameRec.label ? U.esc(gameRec.label.toUpperCase()) : 'WEEK ' + (gameRec.w + 1)}</div>
      <p>Coin toss: the <b>${U.esc((userRecv ? ut : ot).name)}</b> will receive.</p>
      <div class="ov-help">${touchUI ? touchHelp() + '</div><div class="hidden">' : ''}
        <b>OFFENSE:</b> choose <b>RUN [1]</b> or <b>PASS [2]</b> (the play's routes appear on the field), then press <b>SPACE</b> or <b>SNAP</b>. <b>AUDIBLE [A]</b> lets you pick the formation or the play yourself.<br>
        <b>PASS:</b> ${S.slingshot ? 'press anywhere and pull BACK like a slingshot, release to throw' : 'press and drag to the target, release to throw'}. Arrow keys / WASD scramble.<br>
        <b>RUNNING:</b> ↑/↓ or W/S (or hold the mouse above/below the runner; with <i>Movement: Follow the mouse</i> he runs toward the pointer) to steer, ← to cut back, SPACE or a quick tap to juke.<br>
        <b>DEFENSE:</b> click a defender (or press TAB) to pick who you control, then choose MAN, ZONE or BLITZ to see everyone's job, and press SPACE or READY. Move with arrows / WASD or hold the mouse where you want to go. SPACE switches to the defender nearest the ball.${S.defMode === 'sim' ? ' (Defense is set to SIM in Settings.)' : ''}<br>
        <b>STAMINA:</b> players tire as they sprint, so long runs slow down and tired players start the next play slower. <b>ESC</b> pauses.
      </div>
      <button class="btn big" data-act="kick">KICKOFF ▶</button>`, {
      kick: () => { hideOverlay(); receiveKick(S.firstRecv); },
    });
  }

  // ---------------------------------------------------------------- saving a game in progress
  // After every play the game writes down exactly where it stands (score, clock, stats, and what comes next), so
  // closing the app never starts it over. A play that is still going when the app closes is run again, except
  // that a kick, a return or an interception that already happened stays happened.
  const KEEP = ['iced', 'firstRecv', 'los', 'down', 'togo', 'conv', 'untimed', 'clk', 'pc', 'offT', 'defT', 'userOff', 'lastDef', 'ctrlRole', 'fat', 'otRecv', 'toSeen', 'roll'];
  function checkpoint(what, full, over) {
    if (!active || !S) return;
    const { units, human, _picker, ...m } = M, s = {};
    for (const k of KEEP) s[k] = S[k];
    S.cp = JSON.parse(JSON.stringify({ gid: S.rec.id, y: League.state.year, id: S.cp.id || Date.now() + '-' + U.randInt(0, 1e6), n: S.cp.n + 1, m, s: { ...s, ...over }, f: Feats.state(), what }));
    League.setLive(S.cp, full);
  }
  // the clock and the timeouts can change between plays
  function touchLive(full) {
    if (!active || !S || !S.cp.what) return;
    if (['presnap', 'dead'].includes(S.phase) || (S.kick && S.phase === 'kick' && S.kick.stage === 'set') || (S.punt && S.phase === 'punt' && S.punt.stage === 'set')) {
      const c = S.cp;
      c.n++; c.m.time = M.time; c.m.to = { ...M.to }; c.s.clk = S.clk; c.s.pc = S.pc; c.s.toSeen = S.toSeen; c.s.iced = S.iced;
    }
    League.setLive(S.cp, full);
  }
  // a finished play (or a flag before the snap): who was where, and the result that is about to be applied
  function savePlay(k, r, over) {
    const ix = (e) => (e ? S.ents.indexOf(e) : -1), F = S.fum, f = S.flag;
    checkpoint({
      k, ents: S.ents.map((e) => [e.p ? e.p.id : null, e.side, e.role, +e.x.toFixed(2), +e.y.toFixed(2), e.down > 0 ? 1 : 0]),
      ball: S.ball ? [S.ball.x, S.ball.y] : [S.los, C],
      r: r && { ...r, car: ix(r.car), tackler: ix(r.tackler), rec: ix(r.rec) },
      fum: F ? { x: F.x, side: F.side, rec: ix(F.rec) } : null,
      flag: f ? { ...f, e: ix(f.e), p: null } : null,
      caught: ix(S.caught), qb: ix(S.qb), retMan: ix(S.retMan), thrown: S.thrown, ret: S.ret, retKind: S.retKind, retFrom: S.retFrom, box0: S.box0,
    }, false, over);
  }
  function loadPlay(w) {
    S.ents = w.ents.map(([id, side, role, x, y, down]) => { const e = blankEnt(id === null ? null : League.player(id) || null, side, role, x, y); if (down) e.down = 9; return e; });
    const at = (i) => (i >= 0 ? S.ents[i] : null);
    Object.assign(S, { caught: at(w.caught), qb: at(w.qb), retMan: at(w.retMan), thrown: w.thrown, ret: w.ret, retKind: w.retKind, retFrom: w.retFrom, box0: w.box0, off: [], refs: [], carrier: null, ctrl: null });
    S.fum = w.fum ? { ...w.fum, rec: at(w.fum.rec) } : null;
    S.result = w.r ? { ...w.r, car: at(w.r.car), tackler: at(w.r.tackler), rec: at(w.r.rec) } : null;
    S.flag = w.flag ? { ...w.flag, e: at(w.flag.e) } : null;
    if (S.flag && S.flag.e) S.flag.p = S.flag.e.p;
    S.ball = { state: 'dead', x: w.ball[0], y: w.ball[1], z: 0 };
    S.cam = U.clamp(w.ball[0] + 4, 8, 92); S.cut = false;
  }
  function resume(lv) {
    Object.assign(S, JSON.parse(JSON.stringify(lv.s)));
    const w = lv.what;
    if (w.k === 'final') return finish();
    const go = {
      ko: () => receiveKick(w.team, w.on),
      snap: () => presnap(),
      dead: () => { setSides(); loadPlay(w); S.phase = 'dead'; S.deadT = 0.5; },
      foul: () => { setSides(); loadPlay(w); enforce(); },
      try: () => (S.userOff ? conversionChoice() : cpuConversion()),
      kicked: () => kickCounts(w),
      poss: () => nextUp(() => nextPossession(w.team, w.yard), { rest: { poss: w.team, yard: w.yard } }),
      clk: () => handleClock(w.clk, w.team, w.yard),
    }[w.k];
    const where = w.k === 'snap' ? `${League.team(S.offT).name} ball, ${S.conv ? '2-point try' : situationTxt(S)}` : '';
    S.phase = 'overlay';
    S.pending = () => { S.pending = null; hideOverlay(); go(); };
    showOverlay(`<div class="ov-sub">GAME IN PROGRESS</div>
      <div class="ov-title">${U.esc(S.ot.name.toUpperCase())} ${S.rec.h === S.user ? '@' : 'VS'} ${U.esc(S.ut.name.toUpperCase())}</div>${scoreHTML()}
      <p>${U.esc(where)}</p><button class="btn big" data-act="go">CONTINUE ▶</button>`, { go: () => S.pending() });
  }
  const between = () => ['presnap', 'dead', 'choice', 'overlay', 'flag', 'fade'].includes(S.phase) || (S.phase === 'kick' && S.kick.stage === 'set');
  function exitGame() {
    touchLive(false);
    const out = S.onExit;
    S.paused = false;
    stop();
    League.save();
    if (out) out();
  }

  function stop() {
    active = false;
    if (RP) endReplay(true);
    REC = null;
    hideTip(); hideTell();
    const tb = document.getElementById('toBtn'); tb.classList.add('hidden'); tb._k = 0;
    const pm = document.getElementById('pauseMenu');
    if (pm) { pm.classList.add('hidden'); pm.innerHTML = ''; }
    cancelAnimationFrame(raf);
    hideOverlay();
    hideBar();
  }

  function nextPossession(team, yard) {
    if (M.over) return finish();
    if (team === S.user) startDrive(yard, true);
    else if (S.defMode === 'sim') oppDrive(yard);
    else startDrive(yard, false);
  }

  function handleClock(clk, thenTeam, thenYard) {
    if (M.over || clk === 'end') return finish();
    if (clk === 'half') {
      checkpoint({ k: 'clk', clk }, true);
      S.phase = 'overlay';
      showOverlay(`<div class="ov-title">HALFTIME</div>${scoreHTML()}<button class="btn big" data-act="go">START 2ND HALF ▶</button>`, {
        go: () => { hideOverlay(); S.fat = {}; receiveKick(S.firstRecv === S.user ? S.opp : S.user); },
      });
      return;
    }
    if (clk === 'ot') {
      S.phase = 'overlay';
      const recv = S.otRecv || (S.otRecv = U.chance(0.5) ? S.user : S.opp);
      checkpoint({ k: 'clk', clk }, true);
      showOverlay(`<div class="ov-title">OVERTIME</div>${scoreHTML()}<p>Sudden death — next score wins.${M.playoff ? '' : ' (If nobody scores in 10:00, it ends in a tie.)'}</p>
        <p>The <b>${U.esc(League.team(recv).name)}</b> win the toss and will receive.</p><button class="btn big" data-act="go">CONTINUE ▶</button>`, {
        go: () => { hideOverlay(); S.otRecv = null; receiveKick(recv); },
      });
      return;
    }
    nextPossession(thenTeam, thenYard);
  }

  // The clock is real, so a period ends only when it has ticked down to 0:00. Everything that starts after a
  // play goes through here: end the period if time is up, otherwise carry on.
  function nextUp(fn, o = {}) {
    if (M.over) return finish();
    const clk = Sim.advance(M, 0);
    if (clk === 'half' || clk === 'end' || clk === 'ot') return handleClock(clk);
    if (clk === 'quarter') return fadeTo(() => { S.cut = true; fn(); }, `END OF ${U.ordinal(M.quarter - 1)} QUARTER`, o.rest);
    return o.fade ? fadeTo(fn, '', o.rest) : fn();
  }
  // a short fade for the moments when both teams move to another part of the field
  function fadeTo(fn, text, rest) {
    hideBar(); setHint('');
    S.phase = 'fade'; S.clk = false;
    S.fd = { t: 0, fn, text, rest: rest || { poss: S.offT, yard: S.los }, hold: text ? 1.2 : 0.05 };
  }
  function updateFade(dt) {
    const F = S.fd;
    F.t += dt;
    if (F.fn && F.t >= 0.35 + F.hold) { const fn = F.fn; F.fn = null; fn(); }
    if (!F.fn && F.t >= 0.75 + F.hold && S.fd === F) S.fd = null;
  }

  // Game clock and play clock, in real seconds whatever the game speed is.
  function tickClock(dt) {
    const ph = S.phase, kickSet = ph === 'kick' && S.kick.stage === 'set', puntSet = ph === 'punt' && S.punt.stage === 'set';
    if (ph === 'dead' || ph === 'presnap' || ph === 'choice' || kickSet || puntSet) S.pc = Math.max(0, S.pc - dt);
    if (S.clk && ['presnap', 'live', 'dead', 'kick', 'punt', 'kickoff'].includes(ph)) {
      M.time = Math.max(0, M.time - dt);
      if (M.time <= 0 && !S.untimed && (ph === 'presnap' || puntSet || (kickSet && S.kick.type === 'FG'))) { hideBar(); setHint(''); return nextUp(() => presnap()); }
    }
    if (!S.toSeen && S.pc < 18.4 && (ph === 'dead' || ph === 'presnap')) cpuTimeout();
    if (S.pc > 0) return;
    if (ph === 'choice') clickAct('xp');
    else if (ph === 'presnap' && S.userOff && S.oset) {
      throwFlag('DG', 'O', S.qb); deadFoul();
    }
  }

  // ---------------------------------------------------------------- lining up
  // Players walk from where the last play left them to their next spot. Substitutes jog on and off.
  function lineUp(E) {
    const old = S.cut ? [] : S.ents;
    S.cut = false; S.q = false; S.lineT = 0; S.setT = S.oT = 0; S.set = S.oset = !old.length; S.off = [];
    const byP = new Map(), used = new Set();
    for (const o of old) if (o.p) byP.set(o.p.id, o);
    for (const e of E) {
      e.hx = e.x; e.hy = e.y;
      if (S.set) continue;
      const o = e.p && byP.get(e.p.id);
      if (o) {
        used.add(o);
        Object.assign(e, { x: o.x, y: o.y, vx: o.vx * 0.5, vy: o.vy * 0.5, face: o.face, anim: o.anim });
        if (o.down > 0) { e.down = 9; e.up = U.rand(0.15, 0.6); }
      } else { e.y = benchY(e, 5); e.x = U.clamp(e.hx + U.rand(-4, 4), -5, 105); }
      e.wd = Math.hypot(e.hx - e.x, e.hy - e.y);
      if (e.side === 'D') e.react = U.rand(0, 0.8); // the defense waits to see the offense break
    }
    for (const o of old) if (!used.has(o)) { S.off.push(o); o.engBy = null; o.diveT = 0; if (o.down > 0) o.up = U.rand(0.15, 0.6); o.hy = benchY(o, 6); o.run = U.clamp(Math.abs(o.hy - o.y) / 3, 7.5, 13); if (o.hurt) { o.up = 1; o.run = U.clamp(Math.abs(o.hy - o.y) / 4.5, 3.5, 6); } }
    S.ents = E;
  }
  // men leaving the field jog to their own sideline
  function jogOff(dt) {
    for (const o of S.off) {
      if (o.up > 0) { o.up -= dt; if (o.up <= 0) o.down = 0; continue; }
      moveToward(o, o.x, o.hy, o.run, dt);
    }
    S.off = S.off.filter((o) => Math.abs(o.y - o.hy) > 0.6);
  }
  // S.oset: the offense is lined up and may snap the ball. S.set: the defense is ready too.
  function walkUp(dt) {
    jogOff(dt);
    if (S.oset) S.oT += dt;
    if (S.set) { S.setT += dt; return; }
    S.lineT += dt;
    let all = true, off = true;
    const wait = (e) => { all = false; if (e.side === 'O') off = false; };
    for (const e of S.ents) {
      if (e.up > 0) { e.up -= dt; wait(e); if (e.up <= 0) e.down = 0; continue; }
      if (e.react > 0) { e.react -= dt; wait(e); continue; }
      if (e.via && e.via.length) {
        wait(e);
        if (Math.hypot(e.via[0].x - e.x, e.via[0].y - e.y) < 1) e.via.shift();
        else { moveToward(e, e.via[0].x, e.via[0].y, 13, dt, 60); continue; }
      }
      const d = Math.hypot(e.hx - e.x, e.hy - e.y);
      if (d < 0.18) { e.x = e.hx; e.y = e.hy; e.vx = e.vy = 0; e.face = e.side === 'O' ? 1 : -1; continue; }
      wait(e);
      moveToward(e, e.hx, e.hy, e.shift ? U.clamp(e.wd / 0.9, 6, 13) : U.clamp(e.wd / (e.side === 'O' ? 2.3 : 2.8), 4.5, 13), dt, e.shift ? 60 : 30, true);
    }
    if (S.lineT < 2.4) separate(); // later stragglers slip through instead of getting stuck
    if (off && !S.off.some((o) => o.side === 'O') && !(S.ball && S.ball.state === 'spot' && S.ball.k < 1)) S.oset = true;
    if ((!all || S.off.length) && S.lineT < 7) return; // everyone gets off before the snap
    for (const e of S.ents) { e.x = e.hx; e.y = e.hy; e.vx = e.vy = 0; e.down = 0; e.face = e.side === 'O' ? 1 : -1; }
    S.set = S.oset = true;
  }
  // the ball goes from wherever the play ended back to the line of scrimmage
  function spotBall(x, cut) {
    const b = S.ball, from = b && !cut ? { x: b.x, y: b.y, z: b.z || 0 } : { x, y: C, z: 0 };
    S.ball = { state: 'spot', x: from.x, y: from.y, z: from.z, from, tx: x, k: 0, T: 0.35 + Math.hypot(from.x - x, from.y - C) / 26 };
  }
  function moveSpotBall(dt) {
    const b = S.ball;
    if (!b || b.state !== 'spot' || b.k >= 1) return;
    b.k = Math.min(1, b.k + dt / b.T);
    b.x = U.lerp(b.from.x, b.tx, b.k); b.y = U.lerp(b.from.y, C, b.k);
    b.z = b.from.z * (1 - b.k) + Math.sin(b.k * Math.PI) * Math.min(3, b.T * 2);
  }
  // Officials: one behind the offense and one on each sideline. They follow the ball and throw the flags.
  function updateRefs(dt) {
    const b = S.ball, bx = b && S.phase !== 'presnap' ? b.x : S.los;
    if (!S.refs.length) {
      for (const [ox, y] of [[-14, C + 9], [0, -1.8], [2, FW + 1.8]]) {
        const r = blankEnt(null, 'O', 'REF', bx + ox, y);
        Object.assign(r, { ref: true, ox, ry: y, skin: S.refs.length + 1, kit: { helmet: '#16161a', jersey: '#f4f4f4', trim: '#16161a', pants: '#16161a', socks: '#16161a', stripes: true } });
        S.refs.push(r);
      }
    }
    for (const r of S.refs) {
      const tx = U.clamp(bx + (S.ret ? -r.ox : r.ox), -9, 109);
      if (Math.abs(tx - r.x) > 1.5 || S.set === false) moveToward(r, tx, r.ry, 7.5, dt, 14, true); else { r.vx *= 0.8; r.vy = 0; r.x += r.vx * dt; }
      if (Math.abs(r.vx) < 0.4 && b) r.face = b.x >= r.x ? 1 : -1;
    }
  }

  // ---------------------------------------------------------------- penalties
  // What you see is what you get: there is no roll that turns ordinary contact into a foul. A foul is something a
  // player does, it looks different from a legal play, and it is flagged every time:
  //   pass interference   a hard hit on the receiver before the ball gets there (he is knocked off his path)
  //   illegal contact     a defender drives hard into a receiver more than 5 yards downfield before the throw
  //   offside             a defender is still on the wrong side of the ball when it is snapped (the play goes on)
  //   roughing            a defender keeps driving into the passer after the ball has been gone for LATE seconds
  //   holding             a beaten blocker grabs the rusher and hangs on
  //   face mask           a tackler who is slipping off grabs the runner's helmet and twists him down
  //   block in the back   a blocker shoves a man from behind and he goes down
  //   before the snap     a lineman moves early, or the play clock reads 00
  const PEN = {
    FS: { n: 'FALSE START', y: 5, dead: true }, EN: { n: 'ENCROACHMENT', y: 5, dead: true }, DG: { n: 'DELAY OF GAME', y: 5, dead: true }, OF: { n: 'OFFSIDE', y: 5 },
    OH: { n: 'HOLDING', y: 10 }, IC: { n: 'ILLEGAL CONTACT', y: 5, auto: true }, PI: { n: 'PASS INTERFERENCE', spot: true, auto: true },
    FM: { n: 'FACE MASK', y: 15, auto: true, tack: true }, RP: { n: 'ROUGHING THE PASSER', y: 15, auto: true, tack: true }, IB: { n: 'BLOCK IN THE BACK', y: 10, ret: true },
  };
  function throwFlag(kind, side, e) {
    if (S.flag) return false;
    const x = U.clamp(e.x, -5, 105), y = U.clamp(e.y, 1, FW - 1);
    S.flag = { kind, side, team: side === 'O' ? S.offT : S.defT, p: e.p, e, x, y, ...PEN[kind] };
    let from = null, fd = 1e9;
    for (const r of S.refs) { const d = Math.hypot(r.x - x, r.y - y); if (d < fd) { fd = d; from = r; } }
    if (from) pose(from, 'reach', 0.6);
    S.flagFx = { fx: from ? from.x : x, fy: from ? from.y : y, x, y: y + 1, k: 0 };
    return true;
  }
  function preSnapFoul() {
    const r = Math.random();
    const e = r < 0.011 ? U.pick(S.ents.filter((q) => q.role === 'OL')) : r < 0.019 ? U.pick(S.ents.filter((q) => q.role === 'DL')) : null;
    if (!e) return false;
    e.vx = e.side === 'O' ? 4 : -5.5; // he jumps before the ball moves
    throwFlag(e.side === 'O' ? 'FS' : 'EN', e.side, e);
    deadFoul();
    return true;
  }
  function deadFoul() { hideBar(); setHint(''); S.aiming = false; S.result = null; S.phase = 'flag'; S.clk = false; S.flagT = 2.2; S.flagDo = () => enforce(); savePlay('foul', null); }

  // where things stand if the play counts
  function outcome(r) {
    const X = r.at !== undefined ? r.at : r.car ? r.car.x : S.los;
    if (r.type === 'td') return { td: true };
    if (S.conv) return { cf: true };
    if (r.type === 'safety') return { sf: true };
    if (r.type === 'int' || r.type === 'fum') return X <= 0 ? { to: true, dtd: true, los: 99 } : { to: true, los: X >= 100 ? 20 : Math.round(U.clamp(100 - X, 1, 99)) };
    if (r.type === 'back') { const los = Math.round(U.clamp(X, 1, 99)); return { los, down: 1, togo: Math.min(10, 100 - los) }; }
    const spot = r.type === 'inc' ? S.los : Math.round(U.clamp(X, 1, 99)), got = spot - S.los;
    if (got >= S.togo) return { los: spot, down: 1, togo: Math.min(10, 100 - spot) };
    return S.down >= 4 ? { to: true, los: 100 - spot } : { los: spot, down: S.down + 1, togo: S.togo - got };
  }
  // where things stand if the penalty is accepted
  function penalized(f, r) {
    const half = (y, room) => Math.min(y, Math.floor(room / 2));
    const first = (los, y) => ({ los, down: 1, togo: Math.min(10, 100 - los), y });
    if (f.kind === 'FM' && S.ret) { const base = outcome(r).los, y = half(15, 100 - base); return { to: true, los: base + y, y }; }
    if (f.ret) { const base = Math.max(1, Math.round(Math.min(outcome(r).los, 100 - f.x))), y = half(f.y, base); return { to: true, los: base - y, y }; }
    if (f.side === 'O') { const y = half(f.y, S.los); return { los: S.los - y, down: S.down, togo: S.togo + y, y }; }
    if (f.spot) { const los = Math.round(U.clamp(f.x, S.los + 1, 99)); return first(los, los - S.los); }
    const stands = f.tack && r && ['tackle', 'oob', 'sack'].includes(r.type);
    const base = stands ? Math.round(U.clamp(r.at !== undefined ? r.at : r.car.x, 1, 99)) : S.los, y = half(f.y, 100 - base);
    if (f.auto || y >= S.togo) return first(base + y, y);
    return { los: base + y, down: S.down, togo: S.togo - y, y };
  }
  // rough worth of a situation to the offense, so the CPU knows when to decline
  function worth(o) {
    if (o.td) return 7;
    if (o.cf) return -3;
    if (o.sf || o.dtd) return -7;
    if (o.to) return 0.4 - o.los * 0.06;
    return o.los * 0.06 - 0.4 - (o.down === 4 ? 2.6 : (o.down - 1) * 0.6) - Math.max(0, o.togo - 5) * 0.08 + Math.max(0, 5 - o.togo) * 0.08;
  }
  function spotTxt(los) { return los === 50 ? 'MIDFIELD' : los < 50 ? `OWN ${los}` : `OPP ${100 - los}`; }
  function situationTxt(o) {
    if (o.td) return S.conv ? 'TRY IS GOOD' : 'TOUCHDOWN COUNTS';
    if (o.cf) return 'TRY FAILS';
    if (o.sf) return 'SAFETY COUNTS';
    if (o.to) return S.ret ? (o.dtd ? 'RETURN TD COUNTS' : `${S.retKind === 'int' ? 'INTERCEPTION' : 'RETURN'} TO ${spotTxt(o.los)}`) : 'TURNOVER COUNTS';
    return `${U.ordinal(o.down)} & ${o.los + o.togo >= 100 ? 'GOAL' : o.togo}, ${spotTxt(o.los)}`.toUpperCase();
  }
  function judgeFlag(r) {
    const f = S.flag, yes = penalized(f, r), no = outcome(r);
    const offended = f.team === S.offT ? S.defT : S.offT;
    const better = (worth(yes) - worth(no)) * (offended === S.offT ? 1 : -1) >= 0;
    S.phase = 'flag'; S.clk = false; S.pc = 20;
    const decline = () => { S.flag = null; hideBar(); if (M.human === null || !instantReplay()) return afterPlay(); S.phase = 'dead'; S.deadT = 0; };
    if (offended !== S.user) { S.flagT = 2.4; S.flagDo = better ? enforce : decline; if (!better) f.declined = true; return; }
    S.flagT = Infinity;
    showBar(`<div class="pc-row"><button class="pcall big2 ${better ? 'on' : ''}" data-act="accept"><span>ACCEPT${touchUI ? '' : ' [1]'}</span><small>${situationTxt(yes)}</small></button><button class="pcall big2 ${better ? '' : 'on'}" data-act="decline"><span>DECLINE${touchUI ? '' : ' [2]'}</span><small>${situationTxt(no)}</small></button></div>`, { accept: () => { hideBar(); enforce(); }, decline });
  }
  function enforce() {
    const f = S.flag, r = S.result, o = penalized(f, r);
    if (r && f.tack && !f.ret) keepClip(r); // the play stands and the yards are added to it
    S.flag = null; S.result = null;
    const t = M.pen[f.team]; t.n++; t.y += o.y;
    say(`${o.y} YARD PENALTY`, !o.to && o.down === 1 && f.side === 'D' && r ? 'FIRST DOWN' : '');
    // a play wiped out by a penalty leaves no stats; a foul tacked onto the end of a play does
    if (r && !f.ret && !(f.kind === 'FM' && S.ret) && !(f.tack && ['tackle', 'oob', 'sack', 'inc'].includes(r.type))) M.box = JSON.parse(S.box0);
    if (r && S.ret && (f.ret || f.kind === 'FM')) returnStat(r, true, f.ret ? f.x : undefined);
    tellStats();
    S.pc = 20; S.clk = false;
    if (o.to) { const D = S.defT; return nextUp(() => nextPossession(D, o.los), { rest: { poss: D, yard: o.los } }); }
    S.los = o.los; S.down = o.down; S.togo = o.togo;
    if (M.time <= 0 && (f.side === 'D' || S.conv)) { S.untimed = true; return presnap(); } // a period can't end on a defensive foul
    nextUp(() => presnap());
  }

  // simulated opponent possession (used when defense is set to SIM, or SIM DRIVE)
  function oppDrive(yard) {
    S.phase = 'overlay';
    S.ents = []; S.off = []; S.ball = null; S.cut = true; S.flag = null; S.flagFx = null; hideTell();
    const before = { os: M.score[S.opp] };
    const r = Sim.simDrive(M, S.opp, yard);
    Feats.flush(M); // a simulated drive has its own summary
    checkpoint({ k: 'clk', clk: r.clock, team: r.nextPoss, yard: r.next }, true);
    const pts = M.score[S.opp] - before.os;
    const resTxt = {
      TD: 'TOUCHDOWN', FG: 'FIELD GOAL', MISSFG: 'MISSED FIELD GOAL', PUNT: 'PUNT', INT: 'INTERCEPTED!', FUM: 'FUMBLE — YOUR BALL!',
      DOWNS: 'STOPPED ON DOWNS!', SAFETY: 'SAFETY!', PICK6: 'PICK SIX!', PUNTTD: 'PUNT RETURN TOUCHDOWN!', CLOCK: r.clock === 'half' ? 'END OF HALF' : 'END OF QUARTER', END: 'GAME OVER',
    }[r.res] || r.res;
    const good = ['INT', 'FUM', 'DOWNS', 'SAFETY', 'MISSFG', 'PUNT', 'PICK6', 'PUNTTD'].includes(r.res);
    const nextYard = r.nextPoss === S.user ? r.next : 25;
    showOverlay(`
      <div class="ov-sub">${U.esc(S.ot.name.toUpperCase())} POSSESSION (SIMULATED)</div>
      <div class="ov-title ${good ? 'good' : pts ? 'bad' : ''}">${resTxt}</div>
      <p>${r.plays} plays · ${r.yds} yards · ${U.fmtClock(r.elapsed)} · started at their ${yardTxt(yard)}</p>
      <p class="ov-detail">${U.esc(r.detail || '')}</p>
      ${scoreHTML()}
      ${!M.over && r.clock !== 'half' && r.clock !== 'end' && r.clock !== 'ot' ? `<p>Your ball at ${nextYard <= 50 ? 'your' : 'their'} ${nextYard <= 50 ? nextYard : 100 - nextYard}.</p>` : ''}
      <button class="btn big" data-act="go">CONTINUE ▶</button>`, {
      go: () => { hideOverlay(); handleClock(r.clock, r.nextPoss, r.next); },
    });
  }

  function yardTxt(y) { return y === 50 ? '50' : y < 50 ? `own ${y}` : `opp ${100 - y}`; }

  function scoreHTML() {
    const q = M.quarter > 4 ? 'OT' : 'Q' + M.quarter;
    return `<div class="ov-score">
      <span style="background:${S.ut.c1}">${S.ut.abbr} ${M.score[S.user]}</span>
      <span class="ov-clock">${q} ${U.fmtClock(M.time)}</span>
      <span style="background:${S.ot.c1}">${S.ot.abbr} ${M.score[S.opp]}</span></div>`;
  }

  function finish() {
    S.phase = 'final'; hideTell();
    setHint('');
    hideBar();
    S.ents = []; S.off = []; S.ball = null; S.fd = null; S.flag = null; S.flagFx = null;
    M.over = true;
    checkpoint({ k: 'final' }, true);
    const us = M.score[S.user], them = M.score[S.opp];
    const res = us > them ? 'VICTORY!' : us < them ? 'DEFEAT' : 'TIE GAME';
    showOverlay(`<div class="ov-sub">FINAL${M.quarter > 4 ? ' / OT' : ''}</div><div class="ov-title ${us > them ? 'good' : us < them ? 'bad' : ''}">${res}</div>${scoreHTML()}
      <button class="btn big" data-act="go">BOX SCORE ▶</button>`, {
      go: () => { stop(); S.onFinish(M); },
    });
  }

  function simRest() {
    if (RP) endReplay(true);
    M.human = null; // the computer finishes the game for both teams, timeouts included
    if (S.pending) S.pending();
    hideOverlay();
    // what already happened on the field counts before the rest is simulated
    if (S.phase === 'dead') afterPlay();
    if (S.phase === 'flag') { if (S.flagT === Infinity) enforce(); else S.flagDo(); }
    if (S.phase === 'final') return;
    if (S.phase === 'choice') Sim.tryXP(M, S.offT);
    hideOverlay(); hideBar();
    let poss = S.offT, yard = Math.round(U.clamp(S.los, 1, 99));
    if (S.fd && S.phase === 'fade') { poss = S.fd.rest.poss; yard = S.fd.rest.yard; }
    S.fd = null;
    if (S.phase === 'overlay' || S.phase === 'final') { poss = S.opp; yard = 25; }
    if (S.phase === 'kick' || S.phase === 'choice' || S.phase === 'wait' || S.phase === 'kickoff') { poss = S.defT; yard = 25; }
    if (S.phase === 'kickoff' && S.ko && S.ko.next) { poss = S.ko.next.team; yard = S.ko.next.yard; }
    if (S.phase === 'punt' && S.punt) { poss = S.punt.recv; yard = S.punt.next || (S.punt.r || Sim.punt(M, S.offT, S.punt.recv, S.los)).next; S.punt.done = true; }
    for (let g = 0; g < 300 && !M.over; g++) {
      const r = Sim.simDrive(M, poss, yard);
      if (M.over || r.clock === 'end') break;
      if (r.clock === 'half') { ({ poss, yard } = Sim.kickoff(M, S.firstRecv === S.user ? S.opp : S.user)); continue; }
      if (r.clock === 'ot') { ({ poss, yard } = Sim.kickoff(M, U.chance(0.5) ? S.user : S.opp)); continue; }
      poss = r.nextPoss; yard = r.next;
      if (Sim.KICKS.includes(r.res)) ({ poss, yard } = Sim.kickoff(M, poss));
    }
    finish();
  }

  // ---------------------------------------------------------------- drives
  function startDrive(yard, userOff) {
    S.userOff = userOff;
    S.offT = userOff ? S.user : S.opp;
    S.defT = userOff ? S.opp : S.user;
    for (const k in S.fat) S.fat[k] *= 0.4; // rest on the sideline during the change of possession
    S.los = yard; S.down = 1; S.togo = Math.min(10, 100 - yard); S.conv = false;
    // After a kick or a punt the clock keeps running into the next drive. After anything else it starts again with the snap.
    S.clk = !!(S.roll && S.clk); S.roll = false; S.toSeen = false; S.pc = 20; S.untimed = false;
    presnap(true);
  }

  function presnap(newDrive) {
    S.phase = 'presnap';
    checkpoint({ k: 'snap' }, newDrive === true);
    S.banner = null; S.aiming = false; S.aim = null; S.timeScale = 1; S.call = null; S.aud = null; S.fx = []; S.ret = false;
    S.flag = null; S.flagFx = null; S.defReady = false; S.carrier = null; S.result = null;
    setSides(S.conv);
    if (S.cut) { S.cam = S.los + 6; S.camV = 0; S.refs = []; }
    M.pl = (M.pl || 0) + 1; S.hurts = [];
    S.ou = Sim.unit(S.offT, M); S.du = Sim.unit(S.defT, M);
    const wasCut = S.cut;
    if (S.userOff) {
      S.flip = U.chance(0.5);
      // the coordinator has a run and a pass ready for this down; you decide which one to run
      S.rolled = { run: U.pick(PLAYS.run), pass: U.pick(PLAYS.pass) };
      S.forms = { run: pickForm(S.rolled.run) }; S.forms.pass = pickForm(S.rolled.pass, S.forms.run); // each has its own look
      S.form = S.forms[U.pick(['run', 'pass'])];
      S.defCall = cpuDefCall();
      setupFormation();
      spotBall(S.los, wasCut);
      offenseBar();
      setHint('RUN [1] OR PASS [2]');
    } else {
      S.cpuAt = U.rand(5, 8);
      const sp = cpuSpecial();
      if (sp === 'FG') return cpuFieldGoal();
      if (sp === 'PUNT') return cpuPunt();
      S.flip = U.chance(0.5);
      S.call = cpuCall();
      S.form = quick(S.call) ? 'heavy' : pickForm(S.call);
      setupFormation();
      spotBall(S.los, wasCut);
      assignRoutes(S.call); placeQB();
      S.defCall = S.lastDef; applyDefCall(S.defCall);
      defenseBar();
      setHint('PICK A DEFENSE · CLICK A DEFENDER TO CONTROL HIM · SPACE WHEN READY');
    }
  }

  // Kneel to protect a lead late, or to let a half run out. Backed up on the goal line it would be a safety.
  function canKneel() {
    if (S.conv || S.los < 4 || M.time <= 0 || (S.down === 4 && M.time > 2)) return false;
    const lead = M.score[S.offT] - M.score[S.defT], q = M.quarter;
    return (q >= 4 && lead > 0 && M.time <= Math.min(80, M.qlen * 0.67)) || ((q === 2 || (q >= 4 && lead >= 0)) && M.time <= 30);
  }
  // Spike to stop a running clock late in a half. On 4th down it would give the ball away.
  function canSpike() {
    return !S.conv && S.clk && S.down < 4 && M.time > 1 && M.time <= 60 && (M.quarter === 2 || (M.quarter >= 4 && M.score[S.offT] <= M.score[S.defT]));
  }
  // for kneels and spikes the quarterback walks up under center; for anything else he goes back to his spot
  function placeQB() {
    const q = S.qb;
    if (!q) return;
    const x = quick(S.call) ? S.los - 1.9 : q.back;
    if (Math.abs(x - q.hx) < 0.01) return;
    q.hx = x; q.wd = Math.hypot(q.hx - q.x, q.hy - q.y);
    S.set = S.oset = false; S.lineT = 0; S.setT = S.oT = 0;
  }
  function offenseBar() {
    if (S.aud) return audibleBar();
    const opts = {};
    let html = '<div class="pc-row">';
    S.barKey = `${canKneel()}${canSpike()}`;
    for (const [t, key] of [['run', 1], ['pass', 2]]) {
      html += `<button class="pcall big2 ${t} ${S.call && S.call.type === t ? 'on' : ''}" data-act="${t}"><span>${t.toUpperCase()}</span><small>${S.call && S.call.type === t ? S.call.name : `[${key}]`}</small><small class="fm">${FORMS[S.forms[t]].name}</small></button>`;
      opts[t] = () => selectType(t);
    }
    for (const [t, key, ok, run] of [['kneel', 'N', canKneel(), () => selectCall(KNEEL)], ['spike', 'X', canSpike(), () => { selectCall(SPIKE); snap(); }]]) {
      if (!ok) continue;
      html += `<button class="pcall big2 ${S.call && S.call.type === t ? 'on' : ''}" data-act="${t}"><span>${t.toUpperCase()}</span><small>${S.call && S.call.type === t ? S.call.name : `[${key}]`}</small></button>`;
      opts[t] = run;
    }
    if (!S.conv && S.down === 4) {
      const k = S.ou.k;
      const dist = 100 - S.los + 17;
      html += `<button class="btn alt" data-act="punt">PUNT [P]</button>`;
      opts.punt = () => doPunt();
      if (dist <= Sim.maxFG(k) + 8) {
        html += `<button class="btn alt" data-act="fg">FIELD GOAL [K]</button>`;
        opts.fg = () => startKick('FG', dist);
      }
    } else if (!S.conv && 100 - S.los + 17 <= 60 && (M.quarter === 2 || M.quarter >= 4) && M.time <= 30) {
      const dist = 100 - S.los + 17;
      html += `<button class="btn alt" data-act="fg">FIELD GOAL [K]</button>`;
      opts.fg = () => startKick('FG', dist);
    }
    html += `<button class="btn alt" data-act="aud">AUDIBLE [A]</button>`;
    opts.aud = () => audible();
    html += `<button class="btn go big" data-act="snap" ${S.call ? '' : 'disabled'}>SNAP ▶ [SPACE]</button></div>`;
    opts.snap = () => snap();
    showBar(html, opts);
  }

  // ---- audibles: change the formation or the play yourself while the play clock runs
  const fits = (play, form) => (SETS[play.id] || 'spread').split(' ').includes(form);
  function audible(tab) {
    if (S.phase !== 'presnap' || !S.userOff) return;
    S.aud = tab || (S.aud ? null : 'form');
    offenseBar();
    if (S.aud) setHint('PICK A FORMATION OR A PLAY · THE PLAY CLOCK IS RUNNING');
    else setHint(S.call ? 'SPACE TO SNAP' : 'RUN [1] OR PASS [2]');
  }
  // the formation whose plays are listed: the one on the field, unless it has no runs (or passes)
  const audForm = (t) => (PLAYS[t].some((p) => fits(p, S.form)) ? S.form : S.forms[t]);
  const audList = () => (S.aud === 'form' ? Object.keys(FORMS) : PLAYS[S.aud].filter((p) => fits(p, audForm(S.aud))));
  function audPick(x) {
    if (!x) return;
    if (S.aud === 'form') {
      for (const t of ['run', 'pass']) {
        const l = PLAYS[t].filter((p) => fits(p, x));
        if (!l.length) continue; // no runs from Empty, no passes from the I
        S.forms[t] = x;
        if (!fits(S.rolled[t], x)) S.rolled[t] = U.pick(l);
      }
      const now = S.call && !quick(S.call) ? S.call.type : null;
      S.aud = now === 'run' || x === 'iform' ? 'run' : 'pass';
      if (S.forms[S.aud] !== x) S.aud = S.aud === 'run' ? 'pass' : 'run';
      if (S.call) selectCall(S.rolled[S.aud], true); // the play called has to fit the new look
      else { clearCards(); shiftTo(x); offenseBar(); }
      return;
    }
    S.forms[x.type] = audForm(x.type); S.rolled[x.type] = x;
    selectCall(x);
  }
  function audibleBar() {
    const opts = { back: () => audible(), snap: () => snap() }, list = audList();
    let html = '<div class="aud"><div class="aud-tabs">';
    for (const [t, n] of [['form', 'FORMATION'], ['run', 'RUNS'], ['pass', 'PASSES']]) {
      html += `<button class="btn ${S.aud === t ? '' : 'alt'}" data-act="t-${t}">${n}</button>`;
      opts['t-' + t] = () => audible(t);
    }
    html += `<button class="btn warn" data-act="back">CLOSE [A]</button><button class="btn go" data-act="snap" ${S.call ? '' : 'disabled'}>SNAP ▶</button></div><div class="aud-row">`;
    list.forEach((x, i) => {
      const f = S.aud === 'form', on = f ? S.form === x : S.call === x;
      const url = f ? diagramURL({ id: 'form', type: 'form' }, x, S.flip) : diagramURL(x, audForm(S.aud), S.flip);
      html += `<button class="pcall ${f ? '' : S.aud} ${on ? 'on' : ''}" data-act="a${i}"><img src="${url}" alt="" ${S.dir < 0 ? 'style="transform:scaleX(-1)"' : ''}><small>${f ? FORMS[x].name : x.name}${i < 9 ? ` [${i + 1}]` : ''}</small></button>`;
      opts['a' + i] = () => audPick(x);
    });
    const old = document.querySelector('#playBar .aud-row'), at = old && audibleBar.tab === S.aud ? old.scrollLeft : 0;
    showBar(html + '</div></div>', opts);
    audibleBar.tab = S.aud;
    document.querySelector('#playBar .aud-row').scrollLeft = at;
  }

  function selectType(t) {
    if (S.phase !== 'presnap' || !S.userOff) return;
    selectCall(S.rolled[t]);
  }
  function clearCards() { const el = document.getElementById('statCards'); if (el) { el.classList.add('hidden'); el.innerHTML = ''; } } // on to the next play
  function selectCall(pl, stay) {
    clearCards();
    if (!stay) S.aud = null;
    if (S.call && S.call.type === 'spike') S.q = false;
    S.call = pl;
    if (!quick(pl)) shiftTo(S.forms[pl.type]);
    assignRoutes(pl);
    placeQB();
    offenseBar();
    setHint(pl.type === 'kneel' ? 'LET THE PLAY CLOCK RUN, OR SPACE TO SNAP' : 'SPACE TO SNAP');
  }

  function defenseBar() {
    const opts = {};
    let html = '<div class="pc-row">';
    DEF_CALLS.forEach((d, i) => {
      html += `<button class="pcall def ${S.lastDef === d.id ? 'on' : ''}" data-act="d${i}"><span>${d.name}</span><small>${d.desc} [${i + 1}]</small></button>`;
      opts['d' + i] = () => defSnap(d.id);
    });
    html += `<button class="btn go big" data-act="ready" ${S.defReady ? 'disabled' : ''}>READY ▶ [SPACE]</button>`;
    opts.ready = () => defGo();
    html += `<button class="btn alt" data-act="simdrive">SIM DRIVE</button></div>`;
    opts.simdrive = () => { hideBar(); setHint(''); oppDrive(S.los); };
    showBar(html, opts);
  }

  function defSnap(call) {
    if (S.phase !== 'presnap' || S.userOff) return;
    S.defCall = call; S.lastDef = call;
    clearCards();
    applyDefCall(call); // the field shows everyone's job right away
    defenseBar();
  }
  // tell the offense you are set: it snaps as soon as both teams are lined up
  function defGo() {
    if (S.phase !== 'presnap' || S.userOff) return;
    S.defReady = true; clearCards();
    defenseBar();
    setHint('DEFENSE SET');
  }
  // The offense decides when the ball is snapped: soon after you are set, or with the play clock nearly gone when
  // it is protecting a lead. If you don't pick a defense in time, your last one is used.
  function cpuTempo() {
    if (!S.oset || S.oT < 0.5) return;
    const lead = M.score[S.offT] - M.score[S.defT], late = M.quarter >= 4 && M.time < Math.min(150, M.qlen * 0.5);
    const hurry = (M.quarter === 2 || (M.quarter >= 4 && lead <= 0)) && M.time < Math.min(60, M.qlen * 0.35);
    // in a hurry with the clock running it goes as soon as it is lined up, whether you are or not
    if (!(S.set && S.setT >= 0.5) && !(hurry && S.clk && !S.defReady && S.pc <= 16)) return;
    const at = S.call.type === 'spike' ? 99 : late && lead > 0 && S.clk ? 2 : S.defReady ? 99 : hurry ? (S.clk ? 16 : 13) : S.cpuAt;
    if (S.pc > at) return;
    if (!S.defReady) S.defCall = S.lastDef;
    snap();
  }

  // ---------------------------------------------------------------- formation & assignments
  function blankEnt(p, side, role, x, y) {
    const userSide = (side === 'O') === S.userOff;
    const fat = p ? S.fat[p.id] || 0 : 0;
    const sp0 = speedOf(p) * (userSide ? 1 : S.diff);
    const acc = 9.5 + (p ? p.a.agi : 50) * 0.075 + (p ? p.a.spd : 50) * 0.015;
    return {
      p, side, role, x, y, vx: 0, vy: 0, sp0, sp: sp0, acc, en: U.clamp(1 - fat, 0.4, 1), sta: p && p.a.sta ? p.a.sta : 65,
      kit: kitOf(p, userSide), skin: p && p.face ? p.face.skin : 2, user: userSide,
      face: side === 'O' ? 1 : -1, anim: 0, down: 0, stun: 0, engBy: null, engUntil: 0, immune: 0,
    };
  }

  function setupFormation() {
    const ou = S.ou, du = S.du;
    const x0 = S.los, E = [];
    const cx = (x) => Math.min(x, 109.4);
    const m = (y) => (S.flip ? FW - y : y);
    let oi = 0;
    for (const [role, dx, y] of formation(S.flip, S.form)) {
      let p = null;
      if (role === 'OL') p = ou.ol[oi++];
      else if (role === 'QB') p = ou.qb;
      else if (role === 'RB') p = ou.rbs[0];
      else if (role === 'TE') p = ou.te;
      else p = ou.wrs[+role[2] - 1];
      if (!p && role !== 'OL') continue;
      E.push(blankEnt(p, 'O', role, x0 + backX(dx), y));
    }
    const D = defSpots(S.form), put = (p, r) => { if (p) E.push(blankEnt(p, 'D', r, D[r].x, D[r].y)); };
    du.dl.forEach((p, i) => E.push(blankEnt(p, 'D', 'DL', cx(x0 + 1), m(C - 5.2 + [0, 3.4, 6.8, 10.4][i]))));
    du.lb.forEach((p, i) => put(p, 'LB' + (i + 1)));
    put(du.cb[0], 'CB1'); put(du.cb[1], 'CB2'); put(du.s[0], 'S1'); put(du.s[1], 'S2');
    lineUp(E);
    const by = (r) => E.find((e) => e.role === r);
    S.qb = by('QB'); S.rb = by('RB');
    if (S.qb) S.qb.back = S.qb.hx;
    if (!S.userOff) S.ctrl = by(S.ctrlRole) || by('LB2') || E.find((e) => e.side === 'D');
    else S.ctrl = null;
  }

  function assignRoutes(play) {
    for (const e of S.ents) {
      e.wps = null; e.route = null;
      if (e.side !== 'O' || !ELIG.includes(e.role)) continue;
      if (play.type === 'run' || quick(play)) continue;
      const w = routeWps(e.role, e.hx, e.hy, play, S.flip);
      if (!w) continue;
      const r = ROUTES[play.r[e.role]];
      e.route = play.r[e.role]; e.wps = w; e.stopEnd = !!r.stop; e.delay = e.role === 'RB' && Math.abs(e.hy - C) > 6 ? 0 : r.delay || 0; e.ri = 0;
    }
  }

  function applyDefCall(call) {
    const by = (r) => S.ents.find((e) => e.role === r);
    const m = (y) => (S.flip ? FW - y : y);
    const L0 = S.los;
    const zx = (d) => Math.min(L0 + d, 108);
    const man = { CB1: 'WR1', CB2: 'WR2', S1: 'WR3', LB1: 'TE', LB2: 'RB' };
    for (const e of S.ents) {
      if (e.side !== 'D') continue;
      e.cover = null; e.zone = null; e.zp = null; e.rush = e.role === 'DL';
      if (call === 'zone') {
        const z = {
          CB1: [13, C - 17], CB2: [13, C + 17], S2: [17, C], S1: [7, C - 11],
          LB1: [6, C - 4], LB2: [6, C + 4], LB3: [5, C + 13],
        }[e.role];
        if (z) e.zp = { x: zx(z[0]), y: m(z[1]) };
      } else {
        if (man[e.role]) e.cover = by(man[e.role]) || null;
        e.zone = e.role === 'S2' ? 'deep' : e.role === 'LB3' ? 'under' : null;
        if (call === 'blitz') {
          if (e.role === 'LB1' || e.role === 'LB3') { e.rush = true; e.cover = null; e.zone = null; }
          if (e.role === 'LB2') e.cover = by('TE') || null;
        }
      }
    }
  }

  // ---------------------------------------------------------------- CPU coaching
  function cpuDefCall() {
    const long = S.down >= 3 && S.togo >= 7;
    return U.weighted([['man', 0.45], ['zone', 0.35], ['blitz', long ? 0.3 : 0.15]], (x) => x[1])[0];
  }
  function cpuCall() {
    const late = M.quarter >= 4 && M.time < Math.min(150, M.qlen * 0.5);
    const diff = M.score[S.offT] - M.score[S.defT];
    // three knees and the play clock can finish the game (each of your timeouts takes one of them back)
    if (M.quarter >= 4 && diff > 0 && S.down < 4 && canKneel() && M.time <= (4 - S.down - M.to[S.defT]) * 17 + (S.clk ? S.pc - 2 : 0)) return KNEEL;
    if (canSpike() && M.time <= 25 && !M.to[S.offT] && S.down < 3) return SPIKE;
    let pp = 0.55;
    if (S.down === 1) pp = 0.48;
    if (S.down >= 3 && S.togo >= 6) pp = 0.82;
    if (S.down >= 3 && S.togo <= 2) pp = 0.38;
    if (late && diff < 0) pp = 0.78;
    if (late && diff > 0) pp = 0.3;
    return Math.random() < pp ? U.pick(PLAYS.pass) : U.pick(PLAYS.run);
  }
  function cpuSpecial() {
    const late = M.quarter >= 4 && M.time < Math.min(150, M.qlen * 0.5);
    const diff = M.score[S.offT] - M.score[S.defT];
    if (S.conv) return null;
    const halfEnd = (M.quarter === 2 || M.quarter >= 4) && M.time < 22;
    const fgDist = 100 - S.los + 17;
    const inRange = fgDist <= Sim.maxFG(S.ou.k);
    if (halfEnd && inRange && !(M.quarter >= 4 && diff > 3)) return 'FG';
    if (S.down !== 4) return null;
    if (late && diff < 0 && (diff < -3 || !inRange)) return 'GO';
    if (inRange && !(S.togo <= 1 && fgDist <= 22 && U.chance(0.4))) return 'FG';
    if (S.togo <= 1 && S.los >= 42 && U.chance(0.55)) return 'GO';
    if (S.togo <= 3 && S.los >= 60 && !inRange && U.chance(0.5)) return 'GO';
    return 'PUNT';
  }
  function cpuFieldGoal() { startKick('FG', 100 - S.los + 17, true); }
  function cpuPunt() { startPunt(); }
  function cpuConversion() {
    const O = S.offT, D = S.defT;
    checkpoint({ k: 'try' }, true);
    const needTwo = M.quarter >= 4 && M.time < Math.min(180, M.qlen * 0.6) && [-2, -5, -10].includes(M.score[O] - M.score[D]);
    if (needTwo) { S.conv = true; S.los = 98; S.down = 1; S.togo = 2; return presnap(); }
    startKick('XP', 33, true);
  }

  // ---------------------------------------------------------------- snap
  function snap() {
    if (!S.call || S.phase !== 'presnap') return;
    if (!S.oset) { S.q = true; setHint('SNAP WHEN THE OFFENSE IS SET'); return; } // not lined up yet: snap as soon as they are
    const ready = S.set; // the defense may still be getting lined up
    if (!quick(S.call) && preSnapFoul()) return;
    hideBar();
    S.box0 = JSON.stringify(M.box);
    S.clk = !S.conv; S.untimed = false; S.fum = null; S.say = null; hideTell();
    S.set = S.oset = true;
    S.play = S.call;
    S.phase = 'live';
    S.t = 0; S.result = null;
    S.carrier = null; S.thrown = false; S.scramble = false; S.handoffDone = false; S.caught = null; S.ret = false; S.pdDone = false;
    S.readT = U.rand(1.4, 2.6); S.nextRead = 0; S.nextRun = 0; S.lane = null; S.qbRun = false;
    S.passType = League.state.settings.passType === 'bullet' ? 'bullet' : 'lob';
    if (S.play.type === 'run') S.runHoleY = U.clamp(C + S.play.hole * (S.flip ? -1 : 1), 3, FW - 3);
    S.ball = { state: 'held', holder: S.qb, x: S.qb.x, y: S.qb.y, z: 0, snapX: S.los, age: 0 };
    if (S.play.type === 'run') {
      // receivers release on short decoy routes, then block
      for (const e of S.ents) {
        if (e.side !== 'O' || !['WR1', 'WR2', 'WR3', 'TE'].includes(e.role)) continue;
        const r = ROUTES[U.pick(['hitch', 'curl', 'go'])];
        const inward = e.y < C ? 1 : -1;
        e.wps = r.pts.map(([dx, dy]) => ({ x: Math.min(e.x + dx, 109), y: U.clamp(e.y + dy * inward, 1.5, FW - 1.5) }));
        e.stopEnd = !!r.stop; e.delay = 0; e.ri = 0;
        if (e.role === 'TE' && e.hx < S.los - 1.7) e.wps = [{ x: S.los - 1.2, y: S.runHoleY }, { x: S.los + 3, y: S.runHoleY }]; // the fullback leads through the hole
      }
    }
    // OL assignments
    const dls = S.ents.filter((e) => e.role === 'DL');
    for (const e of S.ents) if (e.role === 'OL') {
      let best = null, bd = 1e9;
      for (const d of dls) { const dd = Math.abs(d.y - e.y); if (dd < bd) { bd = dd; best = d; } }
      e.assign = best;
    }
    applyDefCall(S.defCall);
    for (const e of S.ents) if (e.side === 'D') { e.engBy = null; e.immune = 0; e.late = 0; }
    if (!ready) caughtOut();
    setHint('');
  }

  // The ball is snapped before the defense is lined up. Everyone plays from where he stands: men on the ground still have
  // to get up, the others finish getting into position first, and a man on the wrong side of the ball is offside and
  // has to get back before he can play.
  function caughtOut() {
    let worst = null;
    for (const e of S.ents) {
      if (e.side !== 'D') continue;
      if (e.down > 0) e.down = Math.max(0.15, e.up || 0);
      e.up = 0; e.react = 0; e.via = null;
      if (Math.hypot(e.hx - e.x, e.hy - e.y) < 0.6) continue;
      const over = e.x < S.los - 0.1;
      e.late = over ? 1.5 : U.rand(0.15, 0.4);
      if (over && (!worst || e.x < worst.x)) worst = e;
    }
    if (worst) throwFlag('OF', 'D', worst);
  }

  // ---------------------------------------------------------------- per-frame update
  // Players have momentum: how fast they can speed up, stop and change direction comes from agility (and wears
  // down with fatigue), so cuts take real time and nobody turns on a dime.
  function accOf(e, accel) { return Math.min(accel, (e.acc || accel) * (0.8 + 0.2 * (e.en == null ? 1 : e.en))) * (e.juke > 0 ? 2.2 : e.cut && S.phase === 'live' && S.ball.state === 'held' && e !== S.carrier ? CUT : e.shift && S.phase === 'presnap' ? 1.8 : 1); }
  // brake = ease into a fixed spot; chasing a moving target never brakes
  function moveToward(e, tx, ty, speed, dt, accel = 30, brake = false) {
    const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy);
    const A = accOf(e, accel);
    let dvx = 0, dvy = 0;
    if (d > 0.05) { const s = Math.min(speed, brake ? Math.sqrt(2 * A * d) * 0.85 : d / dt); dvx = (dx / d) * s; dvy = (dy / d) * s; }
    const ax = dvx - e.vx, ay = dvy - e.vy, a = Math.hypot(ax, ay), maxA = A * dt;
    if (a > maxA) { e.vx += (ax / a) * maxA; e.vy += (ay / a) * maxA; } else { e.vx = dvx; e.vy = dvy; }
    e.x += e.vx * dt; e.y += e.vy * dt;
  }
  function steer(e, tx, ty, dt, accel = 28) {
    const ax = tx - e.vx, ay = ty - e.vy, a = Math.hypot(ax, ay), maxA = accOf(e, accel) * 1.12 * dt;
    if (a > maxA) { e.vx += (ax / a) * maxA; e.vy += (ay / a) * maxA; } else { e.vx = tx; e.vy = ty; }
    e.x += e.vx * dt; e.y += e.vy * dt;
  }

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  // where a chaser at speed sp can meet a runner: pursuit angles cut runners off instead of trailing them
  function interceptPt(e, c, sp) {
    const rx = c.x - e.x, ry = c.y - e.y;
    const a = c.vx * c.vx + c.vy * c.vy - sp * sp, b = 2 * (rx * c.vx + ry * c.vy), q = rx * rx + ry * ry;
    let t;
    if (Math.abs(a) < 1e-6) t = b < 0 ? -q / b : 2.5;
    else { const disc = b * b - 4 * a * q; if (disc < 0) t = 2.5; else { const r1 = (-b - Math.sqrt(disc)) / (2 * a), r2 = (-b + Math.sqrt(disc)) / (2 * a); t = Math.min(...[r1, r2].filter((v) => v > 0), 2.5); } }
    t = U.clamp(t, 0, 2.5);
    return { x: c.x + c.vx * t, y: U.clamp(c.y + c.vy * t, -1, FW + 1) };
  }

  // Bodies: players can't pass through each other. Overlaps are pushed apart (heavier players move less)
  // and their closing speed is absorbed, so collisions read as bumps.
  const BODY = { rx: 0.62, ry: 1.25 };
  function separate() {
    const E = S.ents;
    for (const e of E) { e.pvx = e.vx; e.pvy = e.vy; }
    if (S.noSep) return;
    const waiting = S.phase === 'live' && S.ball && S.ball.state === 'air' && !S.ball.away ? S.ball.target : null;
    const handoff = S.phase === 'live' && S.play && S.play.type === 'run' && !S.handoffDone;
    for (let i = 0; i < E.length; i++) {
      const a = E[i];
      if (a.down > 0 || a.diveT > 0) continue;
      for (let j = i + 1; j < E.length; j++) {
        const b = E[j];
        if (b.down > 0 || b.diveT > 0) continue;
        if (handoff && ((a === S.qb && b === S.rb) || (a === S.rb && b === S.qb))) continue;
        // teammates slide past each other; rushers can work around linemen; opponents collide fully
        let k = 1;
        const car = S.carrier;
        if (car && (a === car || b === car)) {
          const o = a === car ? b : a;
          if (o.side === car.side || S.t < o.slipT) continue; // the runner squeezes through his own blockers
          if (o.engBy) k = 0.45;                       // and slides off defenders who are tied up in blocks
        } else if (a.side === b.side) k = 0.55;
        else if ((a.role === 'OL' && b.side === 'D') || (b.role === 'OL' && a.side === 'D')) k = 0.45;
        let dx = (b.x - a.x) / (BODY.rx * k), dy = (b.y - a.y) / (BODY.ry * k);
        let d = Math.hypot(dx, dy);
        if (d >= 1) continue;
        const over = 1 - d;
        if (d < 1e-4) { dx = 0; dy = a.y < C ? 1 : -1; d = 1; } // on the very same spot: part sideways, one body's width
        let px = (dx / d) * over * BODY.rx * k, py = (dy / d) * over * BODY.ry * k;
        const wa = a.p ? a.p.wt : 220, wb = b.p ? b.p.wt : 220;
        let sa = wb / (wa + wb), sb = wa / (wa + wb);
        if (waiting) { // going up for a pass: the defender is the one who gives way. Moving the receiver off his spot is a foul (passContact)
          if (a === waiting && b.side === 'D') { sa = 0; sb = 1; } else if (b === waiting && a.side === 'D') { sa = 1; sb = 0; }
        }
        a.x -= px * sa; a.y -= py * sa; b.x += px * sb; b.y += py * sb;
        const l = Math.hypot(px, py) || 1, nx = px / l, ny = py / l;
        const close = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (close < 0) {
          const imp = -close * 0.8;
          a.vx -= nx * imp * sa; a.vy -= ny * imp * sa; b.vx += nx * imp * sb; b.vy += ny * imp * sb;
          if (-close > 2.5) { a.bump = b.bump = 0.12; }
        }
      }
    }
  }

  function update(dt) {
    if (RP) return stepReplay(dt); // the game stands still, clocks and all, while a replay runs
    if (S.fd) updateFade(dt);
    if (S.say) { S.say.T += dt; if (S.say.T > S.say.t) S.say = null; }
    if (S.tell && (S.tell -= dt / speedMul()) <= 0) hideTell();
    tickClock(dt / speedMul());
    if (S.ball && S.ball.age != null) S.ball.age += dt;
    if (S.flagFx && S.flagFx.k < 1) S.flagFx.k = Math.min(1, S.flagFx.k + dt / 0.6);
    if (S.phase !== 'overlay' && S.phase !== 'final') updateRefs(dt);
    updateAir(S.phase === 'live' ? dt * S.timeScale : dt);
    if (S.phase === 'presnap') {
      walkUp(dt); moveSpotBall(dt);
      if (S.userOff) { if (S.oset && ((S.q && S.oT > 0.25) || (S.call && S.call.type === 'kneel' && S.pc <= 1))) snap(); else if (S.barKey !== `${canKneel()}${canSpike()}`) offenseBar(); } else cpuTempo();
    } else if (S.phase === 'live') updateLive(dt * S.timeScale);
    else if (S.phase === 'dead') {
      S.deadT -= dt;
      const fr = Math.pow(0.12, dt);
      for (const e of S.ents) {
        if (e.diveT > 0) { e.diveT -= dt; if (e.diveT <= 0 && !e.down) e.down = 9; }
        if (e.twist > 0) { e.twist -= dt; if (e.twist <= 0) e.down = 9; }
        e.vx *= fr; e.vy *= fr; e.x += e.vx * dt; e.y += e.vy * dt;
      }
      updateLooseBall(dt);
      if (S.deadT <= 0 && !instantReplay()) afterPlay();
    } else if (S.phase === 'kick') updateKick(dt);
    else if (S.phase === 'wait' || S.phase === 'choice' || S.phase === 'flag' || S.phase === 'fade') {
      const fr = Math.pow(0.12, dt);
      for (const e of S.ents) { e.vx *= fr; e.vy *= fr; e.x += e.vx * dt; e.y += e.vy * dt; }
      updateLooseBall(dt);
      if (S.phase === 'wait') { S.waitT -= dt; if (S.waitT <= 0) { S.phase = 'x'; S.waitFn(); } }
      else if (S.phase === 'flag') { S.flagT -= dt; if (S.flagT <= 0) { S.phase = 'x'; S.flagDo(); } }
    }
    else if (S.phase === 'punt') updatePunt(dt);
    else if (S.phase === 'kickoff') updateKickoff(dt);
    for (const e of S.ents) {
      if (e.poseT > 0) { e.poseT -= dt; if (e.poseT <= 0) e.pose = null; }
      if (e.bump > 0) e.bump -= dt;
    }
    for (const e of S.refs) if (e.poseT > 0) { e.poseT -= dt; if (e.poseT <= 0) e.pose = null; }
    if (S.phase === 'punt' && S.punt.stage !== 'set') separate();
    updateFx(dt);
    film(dt);
    for (const e of [...S.ents, ...S.off, ...S.refs]) {
      const sp = Math.hypot(e.vx, e.vy);
      e.anim += sp * dt * 1.3;
      if (Math.abs(e.vx) > 0.4) e.face = e.vx > 0 ? 1 : -1;
    }
    // camera: a damped spring, so it glides instead of lurching when the ball changes hands
    let target = S.cam;
    if (S.phase === 'kick' && S.kick && ['set', 'snap', 'hold', 'approach'].includes(S.kick.stage)) target = kickCam(S.kick);
    else if (S.phase === 'punt' && ['set', 'snap', 'hold'].includes(S.punt.stage)) target = S.los - 4; // the rush and the punter both in the picture
    else if (S.ball && ['live', 'dead', 'kick', 'punt', 'kickoff'].includes(S.phase)) target = S.ball.x + (S.phase === 'live' && S.ball.state === 'held' && !S.carrier ? 7 : S.ret ? -3 : 4);
    else if (S.phase === 'presnap') target = S.los + 6;
    let tY = S.phase === 'presnap' && !portrait ? C + 3.5 : C; // the play-call bar sits over the bottom of the field before the snap
    if (S.ball && ['live', 'dead', 'kick', 'punt', 'kickoff'].includes(S.phase)) tY = S.ball.y;
    if (S.aiming && S.phase === 'live' && S.qb) {
      // Retro style: the farther you pull back to throw, the farther downfield the camera looks
      const t = aimTarget(), k = S.slingshot ? 0.75 : 0.4;
      target = S.qb.x + 7 + Math.max(0, t.x - S.qb.x - 7) * k;
      tY = S.qb.y + (t.y - S.qb.y) * k;
    }
    target = U.clamp(target, 8, 92);
    const kicking = S.phase === 'kick' && S.kick, seeKick = kicking && ['fly', 'done'].includes(S.kick.stage) && !S.kick.blocked;
    if (kicking && !S.kick.blocked) target = seeKick ? 115.5 - W / 2 / SX : kickCam(S.kick); // follow the ball to the posts and stay there
    S.camV = (S.camV || 0) + ((target - S.cam) * (seeKick ? 13 : 7) - S.camV * (seeKick ? 7 : 5.3)) * dt;
    S.cam += S.camV * dt;
    const half = (H - 20) / 2 / SY, yLo = Math.min(C, half - 10.6), yHi = Math.max(C, FW - half + 4.3);
    tY = U.clamp(tY, yLo, yHi);
    S.camVY = (S.camVY || 0) + ((tY - S.camY) * 6 - S.camVY * 5) * dt;
    S.camY = U.clamp(S.camY + S.camVY * dt, yLo - 2.7, yHi + 2.7);
    if (S.banner) {
      if (S.banner.wait > 0) S.banner.wait -= dt;
      else { S.banner.t -= dt; if (S.banner.t <= 0 && S.phase !== 'dead') S.banner = null; }
    }
  }

  // Stamina: sprinting drains energy (faster with the ball, slower with high STA); tired players lose top speed.
  function updateStamina(dt) {
    for (const e of S.ents) {
      const v = Math.hypot(e.vx, e.vy);
      if (v > e.sp0 * 0.55) {
        const drain = (0.045 + (100 - e.sta) * 0.0016) * (e === S.carrier ? 1.9 : 1) * (v / e.sp0);
        e.en = Math.max(0, e.en - drain * dt);
      } else e.en = Math.min(1, e.en + dt * 0.06);
      e.sp = e.sp0 * (0.72 + 0.28 * e.en);
    }
  }

  function persistFatigue() {
    for (const k in S.fat) S.fat[k] *= 0.8;
    for (const e of S.ents) if (e.p) S.fat[e.p.id] = U.clamp((S.fat[e.p.id] || 0) + (1 - e.en) * 0.3, 0, 0.6);
  }

  // under center: the lines stand each other up while the quarterback takes a knee or throws the ball at the ground
  function updateQuick(dt) {
    const q = S.qb;
    for (const e of S.ents) if (e.role === 'OL' || e.role === 'DL') moveToward(e, e.hx + (e.side === 'O' ? 0.5 : -0.3), e.hy, 2, dt, 14, true);
    separate();
    S.ball.x = q.x + 0.5; S.ball.y = q.y; S.ball.z = 0.6;
    if (S.t < 0.45) return;
    if (S.play.type === 'kneel') { pose(q, 'kneel', 9); q.vx = q.vy = 0; return endPlay('tackle', q); }
    pose(q, 'reach', 0.3);
    S.thrown = true; Sim.st(M, q.p, 'pa');
    S.ball = { state: 'loose', x: q.x + 0.5, y: q.y, z: 1.8, vx: 1.2, vy: 0.4, vz: -9, spin: 0 };
    endPlay('inc', null, null, 'SPIKE');
  }

  function updateLive(dt) {
    S.t += dt;
    const ball = S.ball;
    if (S.off.length) jogOff(dt);
    updateStamina(dt);
    if (S.fum) return updateFumble(dt);
    if (S.ret) return updateReturn(dt);
    if (quick(S.play)) return updateQuick(dt);
    // ---- handoff on run plays
    if (S.play.type === 'run' && !S.handoffDone) {
      const rb = S.rb, dir = S.flip ? -1 : 1, hand = S.play.hand || 0;
      const qbX = hand > 0.3 ? Math.max(S.los - 5.5, -9) : Math.max(S.los - 4.2, S.los < 6 ? S.los - 2.5 : -9);
      const under = S.qb.back > S.los - 3; // he starts under center and turns to meet the back
      moveToward(S.qb, qbX, C + 0.6 * dir, hand > 0.3 ? 4.5 : under ? 4.2 : 3, dt);
      if (S.t > hand) moveToward(rb, S.qb.x + 0.6, S.qb.y + 0.8 * dir, rb.sp, dt);
      else moveToward(rb, rb.x - 0.3, rb.y - (S.play.hole < 0 ? -dir : dir) * 0.6, 2, dt);
      if (S.t > 0.45 + hand || (S.t > hand && dist(rb, S.qb) < 1.1)) {
        S.handoffDone = true;
        ball.holder = rb; S.carrier = rb;
        if (dist(rb, S.qb) > 1.3) { ball.snapX = S.qb.x + 0.5; ball.snapY = S.qb.y; ball.age = 0; } // too far apart to hand it over: a short toss
        S.runHoleY = U.clamp(C + S.play.hole * dir + U.rand(-0.8, 0.8), 3, FW - 3);
        S.runLead = S.play.lead;
      }
    }
    // ---- offense
    for (const e of S.ents) {
      if (e.side !== 'O' || e.down > 0) continue;
      if (e.stun > 0) { e.stun -= dt; const f = Math.pow(0.02, dt); e.vx *= f; e.vy *= f; e.x += e.vx * dt; e.y += e.vy * dt; continue; }
      if (e.jz > 0) { e.x += e.vx * dt; e.y += e.vy * dt; continue; } // in the air he can't change direction
      if (e === S.carrier) {
        if (S.userOff && !S.autoCtrl) controlCarrier(e, dt); else carrierAI(e, dt);
        continue;
      }
      if (e.role === 'QB') {
        if (S.play.type === 'pass' && !S.thrown && !S.carrier) { if (S.userOff) controlQB(e, dt); else qbAI(e, dt); }
        else if (S.carrier) blockerAI(e, dt, 0.6);
        else moveToward(e, e.x, e.y, 1, dt);
        continue;
      }
      if (e.role === 'OL') { lineAI(e, dt); continue; }
      if (S.carrier) { blockerAI(e, dt, 1); continue; }
      receiverAI(e, dt);
    }
    if (S.phase !== 'live') return; // the QB may have thrown it away / been sacked
    // ---- defense
    for (const e of S.ents) {
      if (e.side !== 'D') continue;
      if (e.diveT > 0) { e.diveT -= dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.diveT <= 0) { e.down = e.hurt ? 9 : 0.8; e.vx = e.vy = 0; } continue; }
      if (e.down > 0) { e.down -= dt; if (e.down <= 0) e.down = 0; continue; }
      if (e.jz > 0) { e.x += e.vx * dt; e.y += e.vy * dt; continue; }
      if (slips(e, dt)) continue;
      if (e.stun > 0) { e.stun -= dt; const f = Math.pow(0.0001, dt); e.vx *= f; e.vy *= f; e.x += e.vx * dt; e.y += e.vy * dt; continue; }
      if (e.engBy) {
        if (S.t >= e.engUntil && !e.held && grabs(e)) continue;
        if (slipped(e, dt)) { e.engBy = null; e.immune = S.t + 0.3; } // he is past him: nobody is held back by a man behind him
        else if (S.t >= e.engUntil || e.engBy.down) { if (e.held) { e.held.holding = null; e.held = null; } e.engBy = null; e.immune = S.t + 1.4; }
        else {
          const tgt = S.carrier || S.qb;
          if (e.held) { moveToward(e, tgt.x, tgt.y, e.sp * 0.38, dt, 24); continue; } // he is past him, dragging the blocker along
          const w = heading(e);
          moveToward(e, e.x + w.x * 3, e.y + w.y * 3, e.sp * (e === S.ctrl ? 0.2 : 0.12), dt, 10);
          continue;
        }
      }
      if (e.late > 0 && (e !== S.ctrl || S.userOff || S.autoCtrl)) {
        const over = e.x < S.los + 0.4;
        e.late = over || e.late < 0.4 ? e.late - dt : 0;
        moveToward(e, over ? S.los + 1.5 : e.hx, over ? e.y : e.hy, e.sp, dt, 24);
        continue;
      }
      if (e === S.ctrl && !S.userOff && !S.autoCtrl) { controlDefender(e, dt); if (S.thrown && !wish(e)) pullUp(e, dt); }
      else { defenseAI(e, dt); pullUp(e, dt); }
    }
    separate();
    if (S.play.type === 'pass' && !S.ret) passContact(ball);
    // ---- ball
    if (ball.state === 'held') { ball.x = ball.holder.x + 0.5 * ball.holder.face; ball.y = ball.holder.y; ball.z = 0.6; }
    else if (ball.state === 'air') updateBallFlight(dt);
    else if (ball.state === 'tip') updateTip(dt);
    if (S.phase !== 'live' || S.ret) return;
    // ---- engagements: blockers touching defenders
    for (const b of S.ents) {
      if (b.side !== 'O' || b === S.carrier || b.down || (b.role === 'QB' && !S.carrier)) continue;
      if (b.role !== 'OL' && !S.carrier) continue;
      for (const d of S.ents) {
        if (d.side !== 'D' || d.engBy || d.stun > 0 || S.t < d.immune) continue;
        // in pass protection the line only picks up rushers — cover men never get stuck on a lineman
        if (S.play.type === 'pass' && !S.carrier && !(d.rush || d.role === 'DL')) continue;
        if (touching(d, b, BLK)) {
          if (facing(b, d) < 0 || (b.role !== 'OL' && fromBehind(b, d))) continue; // he has to be in his way, never at his back
          const blk = b.p ? b.p.a.blk : 40, str = d.p ? d.p.a.str : 60;
          const ratio = U.clamp((blk + 30) / (str + 30), 0.6, 1.5);
          let dur;
          if (b.role === 'OL') dur = (S.play.type === 'pass' && !S.carrier ? (S.userOff ? U.rand(1.9, 4.2) : U.rand(1.55, 3.5)) : S.caught ? U.rand(0.35, 0.9) : U.rand(2.3, 4.3)) * ratio;
          else dur = (S.caught ? U.rand(0.25, 0.6) : U.rand(1, 2)) * ratio;
          dur = S.userOff ? dur / S.diff : dur * S.diff;
          if (d === S.ctrl && !S.userOff) dur *= 0.6;
          d.engBy = b; d.engUntil = S.t + dur; d.pastT = 0;
          d.vx *= 0.25; d.vy *= 0.25; // the block stops his charge
          break;
        }
      }
    }
    // ---- tackles & bounds
    const car = S.carrier || (ball.state === 'held' ? ball.holder : null);
    if (car && !S.result) {
      if (car.airC && !(car.jz > 0)) { // he comes down with it: it only counts in bounds
        car.airC = false;
        if (car.y < 0 || car.y > FW || car.x > 110) { S.carrier = null; S.caught = null; return looseBall('OUT OF BOUNDS', car.vx * 0.4, car.vy * 0.4, 1); }
      }
      if (!car.airC) {
        if (car.x + 0.4 >= 100) return endPlay('td', car); // the ball breaks the plane
        if (car.y < 0 || car.y > FW || car.x <= -10) return endPlay('oob', car);
      }
      for (const d of S.ents) {
        if (d.side !== 'D' || d.engBy || d.stun > 0 || d.down || d.diveT > 0 || S.t < d.graspT) continue;
        if (touching(d, car, HB)) {
          if (tackled(d, car)) return bringDown(car.role === 'QB' && !S.thrown && S.play.type === 'pass' && car.x < S.los ? 'sack' : 'tackle', car, d);
          if (!d.graspT && grabsMask(d, car)) return; // only the first grab at him can catch the helmet
          missTackle(d, car);
        }
      }
    }
    for (const e of S.ents) if (e.juke > 0) e.juke -= dt;
    if (S.jukeCd > 0) S.jukeCd -= dt;
  }

  // Contact on pass plays, judged only by what happens: how hard, where, and when.
  function passContact(b) {
    const inAir = b.state === 'air' && !b.away;
    const rem = inAir ? spotOf(b).t - b.t : 0;
    for (const d of S.ents) {
      if (d.side !== 'D' || d.down || d.diveT > 0 || d.engBy) continue;
      // the passer: any hit knocks him down, a late one is a foul
      const q = S.qb;
      const late = S.t - S.throwT;
      if (S.thrown && !S.carrier && !q.down && touching(d, q, HB) && closing(d, q) > 2.5 && (late <= LATE || drives(d, q))) {
        slam(d, q);
        q.down = 9; q.vx = d.pvx * 0.4; q.vy = d.pvy * 0.4; fxDust(q.x, q.y);
        if (LOG) LOG.push({ k: 'qb', late, was: !!S.flag });
        if (late > LATE) throwFlag('RP', 'D', d);
      }
      for (const r of S.ents) {
        if (r.side !== 'O' || !r.wps || r.down || r.stun > 0 || !touching(d, r, HB)) continue;
        if (inAir ? !(r === b.target && rem > 0.15 && r.x > S.los + 1) : !(!S.thrown && !S.carrier && r.x > S.los + 5)) continue;
        const hit = closing(d, r);
        if (LOG) LOG.push({ k: inAir ? 'recv' : 'pre', hit, was: !!S.flag });
        if (hit < HARD_HIT) continue; // running with him or hand-fighting is fine
        if (!inAir) {
          // before the throw it takes a defender driving into him; a receiver running into a man in his way is just a bump
          const l = Math.hypot(r.x - d.x, r.y - d.y) || 1, drive = (d.pvx * (r.x - d.x) + d.pvy * (r.y - d.y)) / l;
          if (hit < SHOVE || drive < SHOVE * 0.5) continue;
        }
        r.vx = r.vx * 0.2 + d.pvx * 0.3; r.vy = r.vy * 0.2 + d.pvy * 0.3; r.stun = 0.5; r.bump = d.bump = 0.3;
        fxDust(r.x, r.y);
        throwFlag(inAir ? 'PI' : 'IC', 'D', d);
      }
    }
  }
  // Late contact is only a foul when the defender runs through the passer. Drifting into him while pulling up, or the
  // passer backing into a man who has stopped, is just a bump.
  function drives(d, q) {
    const dx = q.x - d.x, dy = q.y - d.y, l = Math.hypot(dx, dy) || 1;
    if ((d.pvx * dx + d.pvy * dy) / l < 4) return false;
    if (!driven(d)) return true;
    const w = wish(d);
    return !!w && (w.x * dx + w.y * dy) / (l * (Math.hypot(w.x, w.y) || 1)) > 0.3;
  }
  // Computer defenders see an early or late hit coming and pull up. They can still be going too fast to stop.
  function pullUp(e, dt) {
    if (S.play.type !== 'pass' || S.carrier) return;
    const b = S.ball, inAir = b.state === 'air' && !b.away;
    for (const r of S.ents) {
      if (r.side !== 'O' || r.down) continue;
      const mine = r === S.qb ? S.thrown && S.t - S.throwT > 0.12 : r.wps && (inAir ? r === b.target && spotOf(b).t - b.t > 0.1 : !S.thrown && r.x > S.los + 4.5);
      if (!mine) continue;
      const dx = r.x - e.x, dy = r.y - e.y, l = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx) > (inAir ? 2.2 : 2.5) || Math.abs(dy) > (inAir ? 2.8 : 3)) continue;
      const nx = dx / l, ny = dy / l, c = (e.vx - r.vx) * nx + (e.vy - r.vy) * ny;
      const ok = inAir && r !== S.qb ? 3 : 2;
      if (c > ok) { const k = Math.min(c - ok, (ok > 2 ? 38 : 42) * dt); e.vx -= nx * k; e.vy -= ny * k; }
    }
  }
  // A beaten blocker decides to grab. The rusher is dragged until he tears loose, and it is always called.
  function grabs(d) {
    const b = d.engBy;
    if (S.flag || !b || b.role !== 'OL' || b.down || Math.random() > 0.004 + (80 - (b.p ? b.p.a.blk : 60)) * 0.0001) return false;
    d.held = b; b.holding = d; d.engUntil = S.t + 1.1; pose(d, 'reach', 1.1);
    throwFlag('OH', 'O', b);
    return true;
  }
  // A tackler sliding off the runner reaches back and gets the helmet: the runner is twisted down by it.
  function grabsMask(d, car) {
    if (S.flag || (d === S.ctrl && !S.autoCtrl) || Math.random() > 0.03) return false;
    throwFlag('FM', S.ret ? 'O' : 'D', d);
    endPlay(S.ret ? 'int' : 'tackle', car, d);
    d.diveT = 0; d.down = 0; d.vx = d.vy = 0; pose(d, 'reach', 1.2);
    car.down = 0; car.twist = 0.7; car.twistBy = d; car.vx *= 0.3; car.vy *= 0.3;
    return true;
  }
  // Which way a defender is trying to go: where you steer him, otherwise at the ball.
  const driven = (e) => e === S.ctrl && !S.userOff && !S.autoCtrl && !S.ret;
  function heading(e) {
    const w = driven(e) && wish(e), t = S.carrier || S.qb;
    const x = w ? w.x : t.x - e.x, y = w ? w.y : t.y - e.y, l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }
  // 1 = the blocker is squarely in his way, 0 = beside him, -1 = behind him
  function facing(b, d) {
    const h = heading(d), dx = b.x - d.x, dy = b.y - d.y;
    return (dx * h.x + dy * h.y) / (Math.hypot(dx, dy) || 1);
  }
  // Past his blocker for a moment, he is free. The blocker has that long to work back in front of him.
  function slipped(d, dt) {
    if (d.held || !d.engBy) return false;
    d.pastT = facing(d.engBy, d) < -0.15 ? (d.pastT || 0) + dt : 0;
    return d.pastT > (driven(d) ? 0.1 : S.play.type === 'run' ? 0.35 : 0.25);
  }
  const fromBehind = (b, d) => {
    const v = Math.hypot(d.vx, d.vy), dx = d.x - b.x, dy = d.y - b.y, l = Math.hypot(dx, dy) || 1;
    return v > 2.5 && (d.vx * dx + d.vy * dy) / (v * l) > 0.55;
  };

  // ---------------------------------------------------------------- user control
  function controlQB(e, dt) {
    let mx = 0, my = 0;
    if (keys['arrowup'] || keys['w']) my -= 1;
    if (keys['arrowdown'] || keys['s']) my += 1;
    if (keys['arrowleft'] || keys['a']) mx -= S.dir;
    if (keys['arrowright'] || keys['d']) mx += S.dir;
    const j = stick();
    if (j) { mx = j.x; my = j.y; }
    if (mx || my) {
      const l = Math.hypot(mx, my);
      moveToward(e, e.x + (mx / l) * 3, e.y + (my / l) * 3, e.sp * 0.92, dt, 25);
    } else {
      const dropX = S.los < 6 ? S.los - 3.5 : S.los - 6.5;
      moveToward(e, S.t < 0.8 ? dropX : e.x, e.y, S.t < 0.8 ? 4.5 : 0, dt, 20, true);
    }
    if (e.x > S.los + 0.3) {
      S.scramble = true; S.carrier = e; S.aiming = false; S.aim = null; S.timeScale = 1;

    }
  }

  function controlCarrier(e, dt, dir = 1) {
    let vy = 0, slow = false;
    const sp = e.sp * 0.95;
    if (ptr.down && ptr.touch && !S.aiming) {
      const j = stick();
      if (j) return steer(e, j.x * sp, j.y * sp + (e.juke > 0 ? e.jukeDir * sp * 1.1 : 0), dt);
    }
    if (mouseMove() && !S.aiming) {
      // run toward the mouse pointer (any direction); a quick click still jukes
      const mx = worldX(ptr.hx) - e.x, my = worldY(ptr.hy) - e.y, d = Math.hypot(mx, my);
      let tx = d > 0.4 ? (mx / d) * sp : e.vx * 0.9, ty = d > 0.4 ? (my / d) * sp : e.vy * 0.9;
      if (e.juke > 0) ty += e.jukeDir * sp * 1.1;
      return steer(e, tx, ty, dt);
    }
    if (keys['arrowup'] || keys['w']) vy -= 1;
    if (keys['arrowdown'] || keys['s']) vy += 1;
    if (dir * S.dir > 0 ? (keys['arrowleft'] || keys['a']) : (keys['arrowright'] || keys['d'])) slow = true;
    let ty;
    if (ptr.down && !ptr.touch && !S.aiming && performance.now() - ptr.t0 > 160) {
      ty = U.clamp((worldY(ptr.y) - e.y) * 1.6, -sp * 0.85, sp * 0.85);
      if ((worldX(ptr.x) - e.x) * dir < -1) slow = true;
    } else ty = vy * sp * 0.85;
    if (!S.ret && S.play.type === 'run' && S.t < S.runLead && !vy && !ptr.down && e === S.rb) ty = U.clamp((S.runHoleY - e.y) * 2.2, -sp * 0.8, sp * 0.8);
    let tx = Math.sqrt(Math.max(0, sp * sp - ty * ty)) * dir;
    if (slow) tx = (dir > 0 ? e.x > 0.5 : e.x < 99.5) ? -dir * sp * 0.35 : 0;
    if (e.juke > 0) ty += e.jukeDir * sp * 1.1;
    steer(e, tx, ty, dt);
  }

  // the direction you are steering your man in, or null when you let go
  function wish(e) {
    const to = (x, y) => (Math.hypot(x - e.x, y - e.y) > 0.5 ? { x: x - e.x, y: y - e.y } : null);
    if (ptr.down && ptr.touch) { const j = stick(); if (j) return j.x || j.y ? j : null; } else if (ptr.down) return to(worldX(ptr.x), worldY(ptr.y));
    let mx = 0, my = 0;
    if (keys['arrowup'] || keys['w']) my -= 1;
    if (keys['arrowdown'] || keys['s']) my += 1;
    if (keys['arrowleft'] || keys['a']) mx -= S.dir;
    if (keys['arrowright'] || keys['d']) mx += S.dir;
    if (mx || my) return { x: mx, y: my };
    return mouseMove() ? to(worldX(ptr.hx), worldY(ptr.hy)) : null;
  }
  function controlDefender(e, dt) {
    if (ptr.down && ptr.touch) {
      const j = stick();
      if (j) { moveToward(e, e.x + j.x * 3, e.y + j.y * 3, e.sp, dt, 30); return; }
    } else if (ptr.down) { moveToward(e, worldX(ptr.x), worldY(ptr.y), e.sp, dt, 30); return; }
    if (mouseMove() && !(keys['arrowup'] || keys['arrowdown'] || keys['arrowleft'] || keys['arrowright'] || keys['w'] || keys['a'] || keys['s'] || keys['d'])) {
      moveToward(e, worldX(ptr.hx), worldY(ptr.hy), e.sp, dt, 30, true);
      return;
    }
    let mx = 0, my = 0;
    if (keys['arrowup'] || keys['w']) my -= 1;
    if (keys['arrowdown'] || keys['s']) my += 1;
    if (keys['arrowleft'] || keys['a']) mx -= S.dir;
    if (keys['arrowright'] || keys['d']) mx += S.dir;
    if (mx || my) { const l = Math.hypot(mx, my); moveToward(e, e.x + (mx / l) * 3, e.y + (my / l) * 3, e.sp, dt, 30); }
    else moveToward(e, e.x, e.y, 0, dt, 18);
  }

  function juke() {
    const c = S.carrier;
    if (!c || S.phase !== 'live' || (S.jukeCd || 0) > 0) return;
    c.juke = 0.35;
    c.ghost = [];
    c.jukeDir = c.vy > 0.5 ? 1 : c.vy < -0.5 ? -1 : (U.chance(0.5) ? 1 : -1);
    S.jukeCd = 1.0;
  }

  const onsideLive = () => S.phase === 'kickoff' && !!S.ko.on && S.ko.stage === 'loose';
  function switchDefender() {
    if (onsideLive()) return switchOnside();
    if (S.userOff || !S.ents.length) return;
    if (S.phase === 'punt') { const l = S.punt.box.filter((e) => !e.engBy).sort((p, q) => p.y - q.y); if (l.length) S.ctrl = l[(l.indexOf(S.ctrl) + 1) % l.length]; return; } // the next man along the line
    const b = S.ball;
    const fx = b ? (b.state === 'air' ? b.tx : b.x) : S.los, fy = b ? (b.state === 'air' ? b.ty : b.y) : C;
    if (!isFinite(fx) || !isFinite(fy)) return;
    let best = null, bd = 1e9;
    for (const d of S.ents) {
      if (d.side !== 'D' || d === S.ctrl || d.down) continue;
      const dd = Math.hypot(d.x - fx, d.y - fy) + (d.engBy ? 4 : 0);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) S.ctrl = best;
  }
  function cycleDefender() {
    const ds = S.ents.filter((e) => e.side === 'D');
    if (!ds.length) return;
    const i = ds.indexOf(S.ctrl);
    S.ctrl = ds[(i + 1) % ds.length];
    S.ctrlRole = S.ctrl.role;
  }

  // ---------------------------------------------------------------- AI
  function qbAI(e, dt) {
    if (S.t < 0.8) { moveToward(e, S.los < 6 ? S.los - 3.5 : S.los - 6.5, e.y, 4.5, dt, 20, true); return; }
    const rush = nearestDef(e, 5, true), legs = U.clamp(((e.p ? (e.p.a.spd + e.p.a.agi) / 2 : 50) - 45) / 40, 0, 1);
    if (rush) escape(e, dt, legs); else moveToward(e, e.x, e.y, 0, dt);
    const pressured = rush && dist(rush, e) < 2.6;
    // nobody between him and open grass, and the rush is on him or nobody is open: he tucks it and goes
    if (S.t > 1.3 && S.t >= (S.nextRun || 0)) {
      S.nextRun = S.t + 0.25;
      const lane = runLane(e), need = pressured ? -2 : 1;
      if (lane.gain > need && (pressured || S.t > 2.2) && U.chance((pressured ? 0.4 : 0.15) + legs * (pressured ? 0.5 : 0.3))) { tuck(); S.lane = { a: lane.a, t: S.t + 0.9 }; return; }
    }
    if (S.t < S.readT || S.t < (S.nextRead || 0)) return;
    S.nextRead = S.t + 0.3;
    const best = bestTarget(e);
    if (!best) { if (S.t > 3.6 || pressured) throwAway(); return; }
    if (pressured && best.open < 1.8 && U.chance(0.45)) return throwAway();
    if (best.open > 3.0 || (pressured && best.open > 1.8) || S.t > 3.0) {
      if (best.open < 1.4 && U.chance(0.75)) return throwAway();
      throwAt(best.tx, best.ty, false, best.type);
    }
  }
  // He slides or rolls away from the rush, quicker if he can move, and keeps looking downfield.
  function escape(e, dt, legs) {
    let bx = 0, by = 0, bs = -1e9;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = e.x + Math.cos(a) * 2.5, y = e.y + Math.sin(a) * 2.5;
      if (y < 3 || y > FW - 3 || x < -8 || x > S.los - 1.5) continue;
      let near = 6;
      for (const d of S.ents) if (d.side === 'D' && !d.down) near = Math.min(near, Math.hypot(d.x + d.vx * 0.3 - x, d.y + d.vy * 0.3 - y) + (d.engBy ? 1.2 : 0));
      const s = near + Math.cos(a) * 0.5 + (Math.cos(a) * e.vx + Math.sin(a) * e.vy) * 0.12;
      if (s > bs) { bs = s; bx = x; by = y; }
    }
    if (bs > -1e9) moveToward(e, bx, by, e.sp * (0.35 + legs * 0.5), dt, 20); else moveToward(e, e.x, e.y, 0, dt);
  }
  // The best lane to run in: which way, and how many yards downfield he gets before the first man can meet him.
  function runLane(e) {
    let best = { gain: -99, a: 0 };
    const v = e.sp * 0.9;
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.33, c = { x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v };
      let far = c.vy > 0 ? (FW - 1 - e.y) / Math.sin(a) : c.vy < 0 ? (1 - e.y) / Math.sin(a) : 20;
      for (const d of S.ents) {
        if (d.side !== 'D' || d.down) continue;
        const p = interceptPt(d, c, d.sp);
        far = Math.min(far, Math.hypot(p.x - e.x, p.y - e.y) + v * (d.engBy ? 0.6 : d.rush ? 0 : 0.3)); // tied up, or has to see it and turn
      }
      const gain = e.x + Math.min(far, 20) * Math.cos(a) - S.los;
      if (gain > best.gain) best = { gain, a };
    }
    return best;
  }
  function bestTarget(qb) {
    const base = 17 + (qb.p ? qb.p.a.thp : 60) * 0.1;
    const maxD = 26 + (qb.p ? qb.p.a.thp : 60) * 0.34;
    let best = null;
    for (const r of S.ents) {
      if (r.side !== 'O' || !ELIG.includes(r.role) || !r.wps || r.down) continue;
      if (r.delay > 0 && S.t < r.delay) continue;
      const type = dist(qb, r) > 20 ? 'lob' : 'bullet';
      const T = Math.max(0.3, dist(qb, r) / (base * PASS[type].v));
      const tx = U.clamp(r.x + r.vx * T, 0.5, 109), ty = U.clamp(r.y + r.vy * T, 1.5, FW - 1.5);
      if (Math.hypot(tx - qb.x, ty - qb.y) > maxD) continue;
      let open = 9;
      for (const d of S.ents) {
        if (d.side !== 'D' || d.down || d.stun > 0) continue;
        const dd = Math.hypot(d.x + d.vx * T - tx, d.y + d.vy * T - ty) + (d.engBy ? 3 : 0);
        // a defender sitting in the throwing lane is as dangerous as one at the catch point
        const lx = tx - qb.x, ly = ty - qb.y, L = lx * lx + ly * ly || 1;
        const u = U.clamp(((d.x - qb.x) * lx + (d.y - qb.y) * ly) / L, 0.25, 0.95);
        const lane = Math.hypot(qb.x + lx * u - d.x, qb.y + ly * u - d.y) * 1.4;
        if (lane < open) open = lane;
        if (dd < open) open = dd;
      }
      open += U.gauss(0, 0.8) * (1.2 - (qb.p ? qb.p.a.tha : 60) / 100); // reads are imperfect
      const depth = tx - S.los;
      const score = Math.min(open, 4.5) * 0.8 + U.clamp(depth, -3, 25) * 0.08 + (depth >= S.togo ? 0.8 : 0) - (S.down >= 3 && depth < S.togo ? 1 : 0);
      if (!best || score > best.score) best = { target: r, tx, ty, open, score, type };
    }
    return best;
  }

  function carrierAI(e, dt, dir = 1) {
    const sp = e.sp * 0.93;
    const foe = e.side === 'O' ? 'D' : 'O';
    let dx = dir, dy = 0;
    if (!S.ret && S.play.type === 'run' && e === S.rb && S.t < S.runLead) {
      dy = U.clamp((S.runHoleY - e.y) * 0.35, -1.3, 1.3);
    } else if (S.lane && e === S.qb && S.t < S.lane.t) {
      dy = Math.tan(S.lane.a);
    } else {
      for (const d of S.ents) {
        if (d.side !== foe || d.down || d.stun > 0) continue;
        const ox = d.x - e.x, oy = d.y - e.y, dd = Math.hypot(ox, oy);
        if (dd > 6 || ox * dir < -0.5) continue;
        const w = ((6 - dd) / 6) * (d.engBy ? 0.3 : 1);
        dy -= (oy >= 0 ? 1 : -1) * w * 0.75;
      }
      if (e.y < 5) dy += (5 - e.y) * 0.35;
      if (e.y > FW - 5) dy -= (e.y - (FW - 5)) * 0.35;
      if (dir > 0 ? e.x > 94 : e.x < 6) dy *= 0.3;
    }
    const l = Math.hypot(dx, dy);
    let tx = (dx / l) * sp, ty = (dy / l) * sp;
    if (!(S.jukeCd > 0)) {
      const n = nearestDef(e, 1.9, !S.ret, foe);
      if (n && (n.x - e.x) * dir > -0.3 && Math.random() < dt * (0.25 + (e.p ? e.p.a.agi : 60) / 220)) juke();
    }
    if (e.juke > 0) ty += e.jukeDir * sp * 1.1;
    steer(e, tx, ty, dt);
  }

  function lineAI(e, dt) {
    if (e.holding && e.holding.held === e) {
      // hanging on to the jersey from behind, arms stretched
      const d = e.holding, q = S.carrier || S.qb, dx = d.x - q.x, dy = d.y - q.y, l = Math.hypot(dx, dy) || 1;
      moveToward(e, d.x + (dx / l) * 1.5, d.y + (dy / l) * 1.5, e.sp, dt, 60);
      return;
    }
    if (S.carrier && shield(e, dt)) return;
    if (S.play.type === 'run' && S.carrier !== S.qb) {
      // run blocking fires off the ball at the snap; if a teammate already has his man, climb to a linebacker
      let d = e.assign && !e.assign.down ? e.assign : null;
      if (!d || (d.engBy && d.engBy !== e)) {
        let best = null, bd = 9;
        for (const o of S.ents) {
          if (o.side !== 'D' || o.down || (o.engBy && o.engBy !== e) || o.x < S.los - 2) continue;
          const dd = dist(e, o) + (o.role === 'DL' ? 0 : -1);
          if (dd < bd) { bd = dd; best = o; }
        }
        d = best;
      }
      if (d && d.role !== 'DL' && S.carrier) { // cut him off: get to where he is going, on the runner's side of him
        const h = heading(d), t = Math.min(0.5, dist(e, d) / 9);
        moveToward(e, d.x + d.vx * t + h.x * 0.8, d.y + d.vy * t + h.y * 0.8, e.sp, dt);
      } else if (d) moveToward(e, d.x - 0.7, d.y + (d.y > S.runHoleY ? 0.3 : -0.3), e.sp * 0.85, dt);
      else moveToward(e, e.x + 2, e.y, e.sp * 0.6, dt);
      return;
    }
    if (S.carrier) { blockerAI(e, dt, 0.7); return; }
    let d = e.assign;
    if (!d || (d.engBy && d.engBy !== e) || S.t < d.immune) d = nearestDef(e, 5, true) || d;
    if (!d) { moveToward(e, S.los - 1.5, e.y, 2, dt); return; }
    const q = S.qb;
    const dx = q.x - d.x, dy = q.y - d.y, l = Math.hypot(dx, dy) || 1;
    moveToward(e, d.x + (dx / l) * 0.9, d.y + (dy / l) * 0.9, e.sp * 0.85, dt, 18);
  }

  function nearestDef(e, maxD, free, side = 'D') {
    let best = null, bd = maxD;
    for (const d of S.ents) {
      if (d.side !== side || d.down) continue;
      if (free && (d.engBy || S.t < d.immune)) continue;
      const dd = dist(e, d);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  // a man with a defender locked up works to stay between him and the runner
  function shield(e, dt) {
    const d = S.ents.find((q) => q.engBy === e);
    if (!d) return false;
    const h = heading(d);
    moveToward(e, d.x + h.x * 0.9, d.y + h.y * 1.3, e.sp * 1.05, dt, 38);
    return true;
  }
  function blockerAI(e, dt, mult) {
    const c = S.carrier;
    if (shield(e, dt)) return;
    let best = null, bd = 9;
    for (const d of S.ents) {
      if (d.side !== 'D' || d.engBy || d.down || S.t < d.immune) continue;
      if (d.x < c.x - 3) continue;
      const dd = dist(e, d);
      if (dd < bd) { bd = dd; best = d; }
    }
    if (best) moveToward(e, (best.x + c.x) / 2 + 0.3, best.y, e.sp * 0.85 * mult, dt);
    else moveToward(e, c.x + 3, e.y, e.sp * 0.6 * mult, dt);
  }

  const CUT = 1.7; // planting a foot turns him this much faster than running does
  function receiverAI(e, dt) {
    if (S.ball.state !== 'held') e.cut = false;
    const b = S.ball;
    if (b.state === 'air' && b.target === e && !b.away) {
      // He judges where it will come down, better hands meaning a better read, so some balls arrive off his body.
      if (e.read !== b) { const sd = Math.max(0.08, 0.26 - ((e.p ? e.p.a.cat : 50) - 60) * 0.004); e.read = b; e.rx = U.gauss(0, sd * 0.7); e.ry = U.gauss(0, sd); }
      highPoint(e, b);
      if (leaves(b)) { moveToward(e, spotOf(b).x, spotOf(b).y, e.sp, dt, 40, true); keepIn(e); return; }
      const at = spotOf(b), tx = at.x + e.rx, ty = at.y + e.ry;
      // Run through the catch: hold the pace that meets the ball on time and keep going. Only a ball that is
      // short, behind him or on a stopping route makes him pull up and wait for it.
      const rem = at.t - b.t, dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy), v = Math.hypot(e.vx, e.vy);
      const need = d / Math.max(rem, 0.05);
      if (e.stride !== b && need >= e.sp * 0.45) e.stride = b;
      if (e.stride === b) {
        if ((rem < 0.12 || d < 0.5) && v > 2) { steer(e, e.vx, e.vy, dt); return; }
        if (need >= e.sp * 0.3) { moveToward(e, tx, ty, Math.min(e.sp, need), dt, 30); return; }
      }
      moveToward(e, tx, ty, e.sp, dt, 30, true);
      return;
    }
    if (b.state === 'tip' && Math.hypot(b.x - e.x, b.y - e.y) < 7) { moveToward(e, b.x + b.vx * 0.25, b.y + b.vy * 0.25, e.sp, dt, 30); return; }
    if (!e.wps) { moveToward(e, e.x, e.y, 0, dt); return; }
    if (e.delay > 0 && S.t < e.delay) {
      const d = nearestDef(e, 3, true);
      moveToward(e, d ? d.x - 0.8 : e.x, d ? d.y : e.y, e.sp * 0.5, dt);
      return;
    }
    if (routeOver(e)) scrambleDrill(e, dt); else runRoute(e, dt);
    keepIn(e);
  }
  // Scramble drill: he has finished his route, kept going the same way for a second, and the quarterback still has the
  // ball. Then he works to get open. He only breaks off early when the quarterback has clearly left the pocket and the
  // rest of his route doesn't lead to that side.
  const DRILL = 1, LONG = 6.5, NEAR = 5;
  function routeOver(e) {
    const q = S.qb;
    if (S.play.type !== 'pass' || S.carrier || !q) return false;
    if (e.drill) return true; // and he keeps at it while the ball is in the air to someone else
    if (S.thrown || S.ball.state !== 'held') return false;
    const n = e.wps.length, end = e.wps[n - 1], prev = n > 1 ? e.wps[n - 2] : e.from || e;
    const l = Math.hypot(end.x - prev.x, end.y - prev.y) || 1;
    const past = ((e.x - end.x) * (end.x - prev.x) + (e.y - end.y) * (end.y - prev.y)) / l; // how far beyond the end of the drawn route
    const across = (end.y - prev.y) / l; // how much of the last leg goes sideways, and which way
    const edge = across < 0 ? e.y < NEAR : across > 0 && e.y > FW - NEAR;
    const wall = e.x > 107 || (!e.stopEnd && e.ri >= n - 1 && Math.abs(across) > 0.4 && edge); // no field left to run his route in
    if (e.doneT === undefined && e.ri >= n - 1 && (past > -0.8 || wall)) e.doneT = S.t;
    if (Math.abs(q.y - C) <= 7) e.outT = undefined; else if (e.outT === undefined) e.outT = S.t;
    const out = e.outT !== undefined && S.t - e.outT > 0.6 && S.t > 2.6 && !(Math.abs(across) > 0.4 && across * (q.y - C) > 0);
    if (!(out || S.t > LONG || (e.doneT !== undefined && S.t - e.doneT > (wall ? 0.1 : e.stopEnd ? 1.2 : DRILL)))) return false;
    e.way = e.stopEnd || Math.abs(across) < 0.4 ? 0 : Math.sign(across); // a man running across the field keeps going across it
    // short men go deep, deep men come back short
    const room = 108 - S.los, deep = Math.min(24, room), low = Math.min(8, room * 0.35);
    e.depth = e.x - S.los < Math.min(13, (deep + low) / 2) ? deep : low;
    return (e.drill = true);
  }
  // He heads for that depth through open grass: away from defenders and teammates, on the side the quarterback is on.
  // Once he is there he keeps moving around to stay open.
  function scrambleDrill(e, dt) {
    const q = S.qb;
    if (e.way) {
      const away = Math.abs(q.y - C) > 7 && (q.y - C) * e.way < 0; // the quarterback went the other way
      if (away || (e.way < 0 ? e.y < NEAR : e.y > FW - NEAR)) e.way = 0;
      else { // same direction at full speed, drifting up or back toward his new depth
        moveToward(e, e.x + U.clamp((S.los + e.depth - e.x) * 0.3, -2, 2), e.y + e.way * 6, e.sp, dt, 34);
        return;
      }
    }
    if (!e.spot || S.t > e.spotT || Math.hypot(e.spot.x - e.x, e.spot.y - e.y) < 0.6) {
      const lead = U.clamp(q.y + (q.vy || 0) * 1.2, 5, FW - 5);
      let best = null, bs = -1e9;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, r = 8;
        const x = U.clamp(e.x + Math.cos(a) * r, S.los + 1.5, 108), y = U.clamp(e.y + Math.sin(a) * r, 2.5, FW - 2.5);
        const go = Math.hypot(x - e.x, y - e.y);
        if (go < 3) continue; // up against the edge of the field: that is standing still
        let open = 9, mate = 9;
        for (const o of S.ents) {
          if (o === e || o.down) continue;
          const d = Math.hypot(o.x + o.vx * 0.4 - x, o.y + o.vy * 0.4 - y);
          if (o.side === 'D') open = Math.min(open, d);
          else if (o.wps) mate = Math.min(mate, Math.hypot((o.spot || o).x - x, (o.spot || o).y - y));
        }
        const turn = ((x - e.x) * e.vx + (y - e.y) * e.vy) / (go * (e.sp || 1)); // he would rather not turn right around
        const s = open * 0.8 + Math.min(mate, 8) * 0.6 - Math.abs(x - S.los - e.depth) * 0.9 - Math.abs(y - lead) * 0.1 + turn * 1.5;
        if (s > bs) { bs = s; best = { x, y }; }
      }
      e.spot = best || { x: e.x, y: C }; e.spotT = S.t + 0.9;
      e.cut = true;
    }
    if (e.cut) { const l = Math.hypot(e.spot.x - e.x, e.spot.y - e.y) || 1, v = Math.hypot(e.vx, e.vy); if (v > 2 && (e.vx * (e.spot.x - e.x) + e.vy * (e.spot.y - e.y)) / l > 0.95 * v) e.cut = false; }
    moveToward(e, e.spot.x, e.spot.y, e.sp * 0.92, dt, 34);
  }
  // He runs the route that is drawn. Before each corner he plants and cuts, early enough to come out of the turn on the
  // next line at speed (how early depends on how fast he is going and how sharp the corner is), and then stays on it.
  function runRoute(e, dt) {
    if (!e.from) e.from = { x: e.x, y: e.y };
    const n = e.wps.length, last = e.ri >= n - 1, i = Math.min(e.ri, n - 1), b = e.wps[i], a = i ? e.wps[i - 1] : e.from;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
    if (last && e.stopEnd) { e.cut = Math.hypot(e.vx, e.vy) > 2 && e.vx * ux + e.vy * uy < 0; moveToward(e, b.x, b.y, e.sp, dt, 40, true); return; } // settle on the spot and face the ball
    const along = (e.x - a.x) * ux + (e.y - a.y) * uy, v = Math.hypot(e.vx, e.vy);
    if (!last) {
      const c = e.wps[i + 1], l2 = Math.hypot(c.x - b.x, c.y - b.y) || 1, wx = (c.x - b.x) / l2, wy = (c.y - b.y) / l2;
      const turn = Math.min(len * 0.8, (v * v * Math.hypot(wx - ux, wy - uy)) / (2 * accOf(e, 60) * (e.cut ? 1 : CUT)));
      if (len - along <= Math.max(turn, 0.15)) { e.ri++; e.cut = true; return runRoute(e, dt); }
    }
    if (e.cut) {
      if (e.vx * ux + e.vy * uy > 0.96 * v && v > 2) e.cut = false;
      else { steer(e, ux * e.sp, uy * e.sp, dt, 60); keepIn(e); return; }
    }
    // along the line, a few yards ahead of him; past its end he keeps going the same way
    const k = Math.max(along, 0) + 4;
    let tx = a.x + ux * k, ty = a.y + uy * k;
    if (tx > 109) tx = 109;
    moveToward(e, tx, U.clamp(ty, 1, FW - 1), e.sp, dt, 34);
  }
  const keepIn = (e) => {
    if (e.y < 0.8 || e.y > FW - 0.8) { e.y = U.clamp(e.y, 0.8, FW - 0.8); if ((e.y < C) === (e.vy < 0)) e.vy = 0; }
    if (e.x > 109.3) { e.x = 109.3; e.vx = Math.min(e.vx, 0); }
  };

  function defenseAI(e, dt) {
    const b = S.ball;
    const c = S.carrier;
    if (c && (S.play.type === 'run' ? S.t > 0.42 + (e.role.startsWith('LB') ? 0.5 : 0.8) || e.role === 'DL' : true)) {
      const chase = S.play.type === 'pass' ? (c === S.caught ? 1.24 : 1.09) : 0.95; // a man carrying the ball is slower than one chasing him
      const ip = pursue(e, c, e.sp * chase);
      moveToward(e, ip.x, ip.y, e.sp * chase, dt, 30);
      return;
    }
    if (c) { moveToward(e, e.x, e.y, 0, dt); return; }
    if (b.state === 'tip' && Math.hypot(b.x - e.x, b.y - e.y) < 7) { moveToward(e, b.x + b.vx * 0.25, b.y + b.vy * 0.25, e.sp, dt, 30); return; }
    if (b.state === 'air') {
      const at = spotOf(b), rem = at.t - b.t;
      const d = Math.hypot(at.x - e.x, at.y - e.y);
      if (!b.away && d < 14 && d / e.sp < rem + 0.35 && S.t - b.t0 > 0.12 + (e.p ? (100 - e.p.a.cov) / 400 : 0.15)) {
        moveToward(e, at.x, at.y, e.sp, dt, 24);
        return;
      }
      // everyone else in coverage rallies: get between the catch and the end zone while the ball is in the air
      if (!b.away && !e.rush && e.role !== 'DL' && d < 28 && S.t - b.t0 > 0.2) {
        const over = e.x > at.x ? Math.min(4, (e.x - at.x) * 0.5) : 2.5;
        // a receiver catching it on the run won't be standing there when he arrives: cut off where he is going
        const r = b.target;
        if (r && Math.hypot(r.vx, r.vy) > 3) {
          const ip = interceptPt(e, { x: at.x - r.vx * rem, y: at.y - r.vy * rem, vx: r.vx, vy: r.vy }, e.sp);
          if (Math.hypot(ip.x - e.x, ip.y - e.y) / e.sp > rem) { moveToward(e, Math.min(ip.x + 0.8, 109.5), U.clamp(ip.y, 1, FW - 1), e.sp, dt, 24); return; }
        }
        moveToward(e, Math.min(at.x + over, 109.5), at.y, e.sp, dt, 24);
        return;
      }
    }
    const qb = S.qb;
    if (e.rush && S.thrown) { moveToward(e, e.x, e.y, 0, dt, 26); return; } // the ball is gone: pull up
    if (e.rush) {
      moveToward(e, qb.x, qb.y, e.sp * (S.t < e.immune ? 1.05 : 0.95), dt, 20);
      return;
    }
    if (e.zp) {
      const zp = e.zp;
      let tgt = null, bd = 7.5;
      for (const o of S.ents) {
        if (o.side !== 'O' || !o.wps || o.down) continue;
        const dz = Math.hypot(o.x - zp.x, o.y - zp.y);
        if (dz < bd) { bd = dz; tgt = o; }
      }
      if (tgt) {
        const deep = zp.x - S.los > 10;
        moveToward(e, Math.min(tgt.x + (deep ? 2 : 0.8), 109.5), tgt.y + (tgt.y < zp.y ? 0.5 : -0.5), e.sp * 0.92, dt, 18);
      } else moveToward(e, zp.x, zp.y, e.sp * 0.8, dt, 16, true);
      return;
    }
    if (e.cover && !e.cover.down) {
      const r = e.cover;
      if (r.role === 'RB' && !r.wps) {
        moveToward(e, Math.max(S.los + 3, qb.x + 6), qb.y, e.sp * 0.8, dt, 18);
        return;
      }
      const covF = 0.97 + (e.p ? e.p.a.cov : 60) / 600;
      // trail in the receiver's hip pocket (inside shoulder), not in front of him where the pass is led
      const deep = r.x - S.los > 14;
      const tx = r.x + r.vx * 0.25 + (deep ? 0.6 : 0.1), ty = r.y + r.vy * 0.2 + (r.y < C ? 0.75 : -0.75);
      moveToward(e, Math.min(tx, 109.5), ty, e.sp * covF, dt, 28 + (e.p ? e.p.a.agi / 20 : 3));
      return;
    }
    if (e.zone === 'deep') {
      let deepest = S.los + 10, sumY = 0, n = 0;
      for (const o of S.ents) if (o.side === 'O' && o.wps) { if (o.x > deepest - 3) { sumY += o.y; n++; } deepest = Math.max(deepest, o.x); }
      moveToward(e, Math.min(Math.max(deepest + 5, S.los + 13), 109), n ? sumY / n : C, e.sp * 0.95, dt, 14);
      return;
    }
    let near = null, nd = 9;
    for (const o of S.ents) if (o.side === 'O' && o.wps) { const dd = dist(e, o); if (dd < nd && o.x > S.los) { nd = dd; near = o; } }
    if (near) moveToward(e, near.x + 1, near.y, e.sp * 0.85, dt, 16);
    else moveToward(e, S.los + 6, qb.y + (e.y < qb.y ? -4 : 4), e.sp * 0.6, dt, 14);
  }

  // ---------------------------------------------------------------- passing
  function aimTarget() {
    const qb = S.qb;
    let tx, ty;
    if (S.slingshot) {
      const dx = (ptr.sx - ptr.x) * 0.32 * S.dir, dy = (ptr.sy - ptr.y) * 0.32;
      tx = qb.x + dx; ty = qb.y + dy;
    } else { tx = worldX(ptr.x); ty = worldY(ptr.y); }
    const maxD = 26 + (qb.p ? qb.p.a.thp : 60) * 0.34;
    const d = Math.hypot(tx - qb.x, ty - qb.y);
    if (d > maxD) { tx = qb.x + ((tx - qb.x) / d) * maxD; ty = qb.y + ((ty - qb.y) / d) * maxD; }
    return { x: tx, y: ty, d: Math.min(d, maxD) };
  }

  function throwBall() {
    const t = aimTarget();
    S.aiming = false; S.timeScale = 1;
    if (t.d < 2.5) return;
    if (tucks(t)) return tuck(); // nobody throws it backwards: he tucks it and takes off
    throwAt(t.x, t.y);
  }
  const tucks = (t) => t.x < S.qb.x - 1;
  function tuck() {
    S.scramble = true; S.carrier = S.qb; S.aiming = false; S.aim = null; S.timeScale = 1;
    setHint('');
  }

  // Bullet: fast and flat (a defender underneath can get a hand on it). Lob: floats over coverage, but hangs
  // in the air longer so defenders can close, and it is a little less accurate.
  const CPU_ERR = 4;   // the CPU passer misses by more, so his bad throws are visibly off target
  const PASS = { bullet: { v: 1.22, err: 0.85 }, lob: { v: 0.96, err: 1.15 } };
  function passPeak(type, d0) { return type === 'lob' ? Math.min(10.5, 2 + d0 * 0.24) : type === 'bullet' ? Math.min(3.4, 1.3 + d0 * 0.06) : Math.min(11, 1.2 + d0 * 0.2); }
  function throwAt(ax, ay, away, typeIn) {
    const qb = S.qb, p = qb.p;
    const d0 = Math.hypot(ax - qb.x, ay - qb.y);
    const type = away ? 'bullet' : typeIn || (S.userOff ? S.passType || 'bullet' : (d0 > 20 && U.chance(0.75) ? 'lob' : 'bullet'));
    const PT = PASS[type];
    const pressure = S.ents.some((d) => d.side === 'D' && !d.engBy && dist(d, qb) < 2.2) ? 1.9 : 1;
    // the CPU passer gets extra spray so it can't drop every ball into a perfect window
    const err = away ? 0 : d0 * U.clamp(0.1 - (p ? p.a.tha : 60) * 0.00085, 0.012, 0.09) * pressure * (S.userOff ? 1 : CPU_ERR) * PT.err;
    const ang = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * err;
    const tx = ax + Math.cos(ang) * r, ty = ay + Math.sin(ang) * r;
    const speed = (17 + (p ? p.a.thp : 60) * 0.1) * PT.v;
    const T = Math.max(0.3, d0 / speed);
    let tgt = null, bd = 7;
    if (!away) {
      for (const e of S.ents) {
        if (e.side !== 'O' || !ELIG.includes(e.role)) continue;
        const proj = { x: e.x + e.vx * T * 0.6, y: e.y + e.vy * T * 0.6 };
        const dd = Math.hypot(proj.x - tx, proj.y - ty);
        if (dd < bd) { bd = dd; tgt = e; }
      }
    }
    S.thrown = true; S.throwT = S.t;
    S.passTarget = tgt;
    pose(qb, 'reach', 0.3);
    Sim.st(M, qb.p, 'pa');
    if (tgt) Sim.st(M, tgt.p, 'tgt');
    S.ball = { state: 'air', fx: qb.x + 0.4, fy: qb.y, tx, ty, x: qb.x, y: qb.y, z: RELEASE, t: 0, T, t0: S.t, peak: passPeak(type, d0), target: tgt, away: !!away, type };
    if (S.userOff) setHint('');
    // a rusher close by may get his hands up in time; if the ball then hits them, it is batted
    if (!away) for (const d of S.ents) if (d.side === 'D' && (d.rush || d.engBy) && !d.down && dist(d, qb) < 7 && Math.random() < 0.12) pose(d, 'reach', 0.6);
  }
  function throwAway() {
    const qb = S.qb;
    throwAt(qb.x + 10, qb.y < C ? -4 : FW + 4, true);
  }

  // The pass is a real projectile. Its ground spot moves in a straight line while its height follows the arc;
  // it reaches chest height (z = 1) at the aim point and keeps dropping past it until it hits the turf.
  // It leaves the passer's hand above his helmet, so it clears the linemen in front of him.
  const RELEASE = 2.5;
  function ballZ(b, k) { return 1 + (RELEASE - 1) * Math.max(0, 1 - k) + Math.sin(Math.min(k, 1.5) * Math.PI) * b.peak; }
  function ballAt(b, t) {
    const k = t / b.T;
    return { x: b.fx + (b.tx - b.fx) * k, y: b.fy + (b.ty - b.fy) * k, z: ballZ(b, k) };
  }
  // 0 = no contact; otherwise how centred the ball is on him (smaller = cleaner)
  function ballContact(e, b) {
    if (e.down > 0) return 0;
    const diving = e.diveT > 0, up = e.pose === 'reach';
    const rx = REACH.rx + (up ? 0.12 : 0) + (diving ? 0.35 : 0);
    const ry = REACH.ry + (diving ? 0.25 : 0);
    const h = diving ? 2.3 : up ? REACH.hUp : REACH.h, air = e.jz || 0; // off his feet, everything is that much higher
    if (b.z > h + air || b.z < 0.12 + air) return 0;
    const n = Math.hypot((b.x - e.x) / rx, (b.y - e.y) / ry);
    return n <= 1 ? Math.max(0.01, n) : 0;
  }
  // How much of an arm a defender next to the receiver has in there as the ball arrives: 0 = none, 1 = right on it.
  const ARM_K = 0.9;
  const ARM = { rx: 1.25, ry: 1.7 };
  const CLEAR = 1.6; // a receiver with no defender this close (yards) has an easy catch
  function armIn(d, b) {
    if (d.side !== 'D' || d.engBy || d.diveT > 0 || !canPlayBall(d, b) || b.z > REACH.hUp + (d.jz || 0)) return 0;
    return Math.max(0, 1 - Math.hypot((b.x - d.x) / ARM.rx, (b.y - d.y) / ARM.ry));
  }
  function canPlayBall(e, b) {
    if (e.down > 0 || e.stun > 0) return false;
    if (b.touched && b.touched.has(e)) return false;
    if (e.side === 'O') return ELIG.includes(e.role) && e !== S.qb;
    return e.side === 'D';
  }
  // Players whose spot the ball is about to cross get their hands up. Defenders stay on their feet: they get an arm in
  // or go up with the receiver, and are there to make the tackle.
  function anticipate(b, look) {
    const f = b.state === 'air' ? ballAt(b, b.t + look) : { x: b.x + b.vx * look, y: b.y + b.vy * look, z: b.z + b.vz * look - 11 * look * look };
    if (f.z > 4.2) return;
    for (const e of S.ents) {
      if (!canPlayBall(e, b) || e.diveT > 0 || e.antic === b) continue;
      // rushers and men in blocks have their hands full (see throwAt for the ones who jump at the pass)
      if (e.side === 'D' && (e.rush || e.engBy) && b.state === 'air') continue;
      const dx = f.x - e.x, dy = f.y - e.y, d = Math.hypot(dx, dy * 0.8);
      if (d > 2.2) continue;
      e.antic = b;
      pose(e, 'reach', 0.7);
    }
  }
  // A receiver leaves his feet for a ball that is going to sail over his head: he times it so his hands meet the ball
  // at the top. How high he gets comes from agility and height. If he can simply run under it, he does.
  const HOP_G = 16;
  const leapOf = (e) => U.clamp(1.25 + ((e.p ? e.p.a.agi : 60) - 70) * 0.012 + ((e.p && e.p.ht ? e.p.ht : 72) - 73) * 0.03, 0.9, 1.9);
  // Going up to get it: with a defender around, a floating pass is taken at the top of a jump instead of waiting for it to
  // come down to the chest. So is one he stands under, and one that would otherwise go over his head. This picks the
  // place and the moment; everyone going for the ball then heads there.
  function highPoint(e, b) {
    if (b.hi || b.noHi || b.away || b.t < 0.1 || b.T - b.t > 0.9) return b.hi;
    const z = REACH.hUp + leapOf(e) * 0.7;
    let t = b.T;
    while (t > b.t && ballAt(b, t).z < z) t -= 1 / 60;
    if (t < b.t + 0.25) return null;
    if (leaves(b)) return null;
    const p = ballAt(b, t), land = Math.hypot(b.tx - e.x, b.ty - e.y);
    if (Math.hypot(p.x - e.x, p.y - e.y) / (t - b.t) > e.sp * 0.98) return null; // he can't get there in time
    const over = land / (b.T - b.t) > e.sp * 1.02, floats = b.peak > 3.5;
    const fight = S.ents.some((d) => d.side === 'D' && !d.down && !d.engBy && !d.rush && dist(d, e) < 2.4);
    if (!over && !(floats && (fight || (land < 3 && Math.hypot(e.vx, e.vy) < 3.5)))) return null;
    return (b.hi = { x: p.x, y: p.y, z: p.z, t });
  }
  const jump = (e, h) => { e.jv = Math.sqrt(2 * HOP_G * h); e.jz = 0.01; pose(e, 'reach', 0.9); };
  // where the pass will be caught, and when
  // (a ball on its way out of bounds is played from just inside the line; nobody chases it off the field)
  const EDGE = 0.7;
  const leaves = (b) => b.ty < EDGE || b.ty > FW - EDGE || b.tx > 109.3;
  const spotOf = (b) => b.hi || { x: Math.min(b.tx, 109.3), y: U.clamp(b.ty, EDGE, FW - EDGE), t: b.T };
  function goUp(b) {
    if (b.t < 0.1) return;
    const rem = b.T - b.t;
    // defenders next to a receiver who goes up go up with him, a little later if they cover less well
    for (const d of S.ents) if (d.hopAt && S.t >= d.hopAt) { d.hopAt = 0; if (!d.down && !(d.diveT > 0) && !(d.jz > 0)) jump(d, leapOf(d)); }
    if (b.hi) {
      const e = b.target, h = b.hi, left = h.t - b.t, up = Math.min(leapOf(e), h.z - REACH.hUp + 0.3);
      if (e.hop !== b && left <= Math.sqrt((2 * up) / HOP_G)) {
        const wx = (h.x + (e.rx || 0) - e.x) / Math.max(left, 0.1), wy = (h.y + (e.ry || 0) - e.y) / Math.max(left, 0.1);
        if (e.down > 0 || e.stun > 0 || Math.hypot(wx, wy) > e.sp * 1.4) { b.hi = null; b.noHi = true; } // he won't make it
        else {
          e.hop = b; jump(e, up);
          e.vx += U.clamp(wx - e.vx, -3, 3); e.vy += U.clamp(wy - e.vy, -3, 3);
          for (const d of S.ents) if (d.side === 'D' && !d.down && !d.engBy && !d.rush && dist(d, e) < 2.2) d.hopAt = S.t + (100 - (d.p ? d.p.a.cov : 60)) / 900;
        }
      }
    }
    for (const e of S.ents) {
      if (e.side !== 'O' || e.jz > 0 || e.hop === b || (b.hi && e === b.target) || e.stun > 0 || !canPlayBall(e, b)) continue;
      const land = Math.hypot(b.tx - e.x, b.ty - e.y);
      if (b.target === e && rem > 0.08 && land / rem <= e.sp * 0.82 && !S.ents.some((d) => d.side === 'D' && !d.down && Math.hypot(d.x - b.tx, d.y - b.ty) < land - 0.4)) continue;
      let c = null, low = false;
      for (let t = 0.03; t < 0.8 && !low; t += 0.03) {
        const f = ballAt(b, b.t + t), dx = f.x - e.x - e.vx * t, dy = f.y - e.y - e.vy * t;
        if (f.z < 0.12) break;
        if (Math.hypot(dx / 0.7, dy / 0.85) > 1) continue;
        if (f.z <= REACH.hUp) low = true;
        else if (f.z < REACH.hUp + leapOf(e) && (!c || f.z < c.z)) c = { t, z: f.z, dx, dy };
      }
      if (low || !c) continue;
      const v = Math.sqrt(2 * HOP_G * Math.min(leapOf(e), c.z - REACH.hUp + 0.3));
      if (c.t > v / HOP_G) continue; // not yet
      e.hop = b; e.jv = v; e.jz = 0.01;
      e.vx += U.clamp(c.dx / c.t, -1.5, 1.5); e.vy += U.clamp(c.dy / c.t, -1.5, 1.5);
      pose(e, 'reach', 0.9);
    }
  }
  function updateAir(dt) {
    for (const e of S.ents) {
      if (!(e.jz > 0)) continue;
      e.jv -= HOP_G * dt; e.jz += e.jv * dt;
      if (e.jz <= 0) { e.jz = 0; e.jv = 0; fxDust(e.x, e.y, 3); }
    }
  }
  function updateBallFlight(dt) {
    const b = S.ball;
    b.t += dt;
    const p = ballAt(b, b.t);
    b.x = p.x; b.y = p.y; b.z = p.z;
    if (b.away) { if (b.z <= 0) return looseBall('THROWN AWAY', (b.tx - b.fx) / b.T * 0.5, (b.ty - b.fy) / b.T * 0.5, -2); return; }
    anticipate(b, 0.3); goUp(b);
    if (b.t > 0.05 && touchCheck(b)) return;
    if (b.z <= 0) return looseBall('INCOMPLETE', (b.tx - b.fx) / b.T * 0.5, (b.ty - b.fy) / b.T * 0.5, -1.5);
  }
  // a tipped or bobbled ball is still live until it hits the ground
  function updateTip(dt) {
    const b = S.ball;
    b.t += dt;
    b.vz -= 22 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    b.spin += dt * 12;
    anticipate(b, 0.2);
    if (b.t > 0.12 && touchCheck(b)) return;
    if (b.z <= 0) return looseBall('INCOMPLETE', b.vx * 0.6, b.vy * 0.6, b.vz);
  }
  function touchCheck(b) {
    let best = null, bn = 2;
    for (const e of S.ents) {
      if (!canPlayBall(e, b)) continue;
      const n = ballContact(e, b);
      if (n && n < bn) { bn = n; best = e; }
    }
    if (!best) return false;
    ballTouch(best, b, bn);
    return true;
  }
  function tip(b, from, vx, vy, vz) {
    const touched = b.touched || new Set();
    touched.add(from);
    S.ball = { state: 'tip', x: b.x, y: b.y, z: Math.max(0.5, b.z), vx, vy, vz, spin: 0, t: 0, touched, last: from };
  }
  const ballOff = (e, b, bvx, bvy) => offCenter(b.x, b.y, bvx, bvy, e, e.vx, e.vy, REACH);
  function ballTouch(e, b) {
    if (!b.touched) b.touched = new Set();
    const tipped = b.state === 'tip';
    const bvx = tipped ? b.vx : (b.tx - b.fx) / b.T, bvy = tipped ? b.vy : (b.ty - b.fy) / b.T;
    const inb = e.y > 0 && e.y < FW && e.x < 110;
    if (e.side === 'O') {
      // a defender whose body is also on the ball fights for it; one draped on the receiver gets a hand in
      let dOn = null;
      for (const d of S.ents) {
        if (d.side !== 'D' || d.down) continue;
        if (canPlayBall(d, b) && ballContact(d, b)) dOn = d;
      }
      // The catch is decided by where the ball meets him: in the hands or on the fingertips. How far out he can
      // still hold it comes from his catching rating. If a defender is on the ball too, whoever is better placed gets it.
      const off = ballOff(e, b, bvx, bvy);
      let hands = 0.5 + (e.p ? e.p.a.cat : 50) * 0.0035 - (tipped ? 0.15 : 0);
      if (dOn) {
        const dOff = ballOff(dOn, b, bvx, bvy);
        if (LOG) LOG.push({ k: 'contest', off, dOff });
        if (dOff - (dOn.p ? dOn.p.a.cov : 60) * 0.003 < off - (e.p ? e.p.a.cat : 50) * 0.003) {
          Sim.st(M, dOn.p, 'pd');
          swat(dOn, b);
          tip(b, dOn, U.rand(-2, 2) + bvx * 0.1, U.rand(-3, 3), U.rand(-6, -3)); // batted down
          S.ball.touched.add(e);
          return;
        }
      }
      // A defender beside him with an arm in makes it harder to hold: only a ball that is well placed in his hands is
      // still a catch, the rest is knocked out. The closer the defender and the better he covers, the more it takes.
      if (!dOn && !tipped && !S.ents.some((d) => d.side === 'D' && !d.down && dist(d, e) < CLEAR)) hands += 0.2; // nobody near him: a ball that hits him is caught
      let arm = 0, by = null;
      for (const d of S.ents) { const a = armIn(d, b); if (a > arm) { arm = a; by = d; } }
      if (by && !tipped) {
        const left = hands - arm * (ARM_K + (by.p ? by.p.a.cov : 60) * 0.006);
        if (LOG) LOG.push({ k: 'arm', off, left, arm });
        if (off <= hands && off > left) {
          Sim.st(M, by.p, 'pd');
          swat(by, b);
          tip(b, by, U.rand(-2, 2) + bvx * 0.1, U.rand(-3, 3), U.rand(-6, -3));
          S.ball.touched.add(e);
          return;
        }
      }
      if (LOG) LOG.push({ k: 'catch', off, hands });
      if (off <= hands) {
        if (!inb) return looseBall('OUT OF BOUNDS', bvx * 0.2, bvy * 0.2, 1);
        return catchBall(e);
      }
      // off his hands: it falls. Only a ball that was all but caught bounces up and stays alive.
      pose(e, 'reach', 0.6);
      fxPop(b.x, b.y, b.z);
      tip(b, e, bvx * 0.12 + U.rand(-1, 1), U.rand(-1.5, 1.5), off - hands < 0.04 ? U.rand(2, 4) : U.rand(-4, -1.5));
      return;
    }
    // the ball hit a defender: right in the hands is an interception, anything else is knocked away
    const off = ballOff(e, b, bvx, bvy), hands = (e.role === 'DL' ? 0.12 : 0.14 + (e.p ? e.p.a.cov : 60) * 0.0038) - (e.diveT > 0 ? 0.15 : 0)
      - (S.ents.some((o) => o.side === 'O' && !o.down && ELIG.includes(o.role) && Math.hypot(b.x - o.x, (b.y - o.y) * 0.8) < 1.5) ? 0.17 : 0); // hard to pick cleanly with the receiver fighting for it
    if (LOG) LOG.push({ k: 'dcatch', off, hands });
    if (inb && off <= hands) return interception(e);
    if (!S.pdDone) { Sim.st(M, e.p, 'pd'); S.pdDone = true; }
    swat(e, b);
    tip(b, e, U.rand(-2.5, 2.5) + bvx * 0.15, U.rand(-3.5, 3.5), inb && off - hands < 0.05 ? U.rand(2.5, 4.5) : U.rand(-6, -3));
  }

  // ---------------------------------------------------------------- animation helpers
  function pose(e, name, t) { if (e) { e.pose = name; e.poseT = t; } }
  function swat(d, b) {
    // he swings an arm through the ball and knocks it away, and stays on his feet
    d.pose = 'reach'; d.poseT = 0.9;
    fxPop(b.x, b.y, b.z);
  }
  // A tackle is decided by the hit you see: square contact brings him down, a glancing one slides off. Better
  // tacklers can be further off line, stronger and quicker runners less, and a juke takes away most of the target.
  function tackled(d, car) {
    const off = offCenter(d.x, d.y, d.pvx, d.pvy, car, car.pvx, car.pvy, HB);
    const tkl = d.p ? d.p.a.tkl || 45 : 50, avoid = car.p ? (car.p.a.agi + car.p.a.str) / 2 : 50;
    let reach = 0.8 + (tkl - avoid) / 160 + (1 - car.en) * 0.12;
    if (car.role === 'QB' && !S.thrown && !S.scramble) reach += 0.2; // standing in the pocket
    if (car.juke > 0) reach *= 0.45;
    if (LOG) LOG.push({ k: 'tackle', off, reach, hit: closing(d, car) });
    return off <= reach;
  }
  // The ball comes loose when the hit is violent enough for how strong the runner is.
  // The ball only comes out on a big hit through the middle of him. A runner making a cut has it tucked away, and a
  // tackler who gets a piece of him takes him down without it.
  // A passer hit in the pocket is holding it out in one hand, so a solid shot is enough. Once he tucks it and runs he is
  // a runner like any other.
  const pocket = (car) => car === S.qb && !S.thrown && !S.scramble && !S.ret && S.play.type === 'pass';
  function jarred(d, car) {
    if (pocket(car)) {
      const off = offCenter(d.x, d.y, d.pvx, d.pvy, car, car.pvx, car.pvy, HB);
      const hit = closing(d, car) * Math.sqrt((d.p ? d.p.wt : 220) / 220) * (1.15 - 0.5 * off) - ((car.p ? car.p.a.str : 60) - 60) * 0.03;
      if (LOG) LOG.push({ k: 'strip', hit });
      return hit > STRIP;
    }
    const cutting = car.juke > 0 || S.jukeCd > 0.45;
    if (offCenter(d.x, d.y, d.pvx, d.pvy, car, car.pvx, car.pvy, HB) > (cutting ? 0.3 : 0.7)) return false;
    const force = closing(d, car) * Math.sqrt((d.p ? d.p.wt : 220) / 220) * (cutting ? 0.77 : 1);
    return force > 14.6 + (S.ret && S.retKind === 'punt' ? 3 : 0) + // the return man sees them coming and has both arms around it
       (car === S.caught ? (S.t - S.catchT < 0.8 ? 3 : 2) : 0) + ((car.p ? car.p.a.str : 60) - 60) * 0.04;
  }
  function bringDown(type, car, d) {
    if (type === 'tackle' && car.airC && car.x + 0.4 >= 100) return endPlay('td', car); // he held on through the hit in the end zone
    if (jarred(d, car)) return fumble(car, d, type === 'sack');
    endPlay(type, car, d);
  }
  function fumble(car, d, sack) {
    const imp = 0.35;
    S.fum = { car, d, sack, side: car.side, x: car.x, t: 0 };
    S.ball = { state: 'loose', x: car.x, y: car.y, z: 1.2, vx: car.vx * 0.4 + d.pvx * imp, vy: car.vy * 0.4 + d.pvy * imp + U.rand(-2, 2), vz: 5.5, spin: 0 };
    S.carrier = null; S.aiming = false; slam(d, car);
    car.vx *= 0.3; car.vy *= 0.3; car.down = car.hurt ? 9 : 1.6; car.juke = 0;
    tackleAnim(d, car); d.gotUp = true;
    fxPop(car.x, car.y, 1.2);
  }
  // A fumble is a live ball: everybody goes for it and whoever gets there first has it.
  function updateFumble(dt) {
    const F = S.fum, b = S.ball;
    F.t += dt;
    updateLooseBall(dt);
    for (const e of S.ents) {
      e.engBy = null;
      if (e.diveT > 0) { e.diveT -= dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.diveT <= 0) { e.down = e.hurt ? 9 : 0.8; e.vx = e.vy = 0; } continue; }
      if (e.down > 0) { e.down = Math.max(0, e.down - dt); continue; }
      if (e === S.ctrl && !S.userOff && !S.autoCtrl) { if (S.ret) controlCarrier(e, dt, -1); else controlDefender(e, dt); } else moveToward(e, b.x + b.vx * 0.2, b.y + b.vy * 0.2, e.sp, dt, 30);
    }
    separate();
    if (b.y < 0 || b.y > FW || b.x < -10 || b.x > 110) return endPlay('fumble', F.car, null);
    if (F.t < 0.3 || b.z > 1.5) return;
    let best = null, bd = 0.9;
    for (const e of S.ents) { if (e.down > 0 || e.diveT > 0) continue; const d = Math.hypot(e.x - b.x, (e.y - b.y) * 0.8); if (d < bd) { bd = d; best = e; } }
    if (!best) return;
    if (F.blk && best.side === 'D') return beginReturn(best, 'block'); // scooped up on the run
    F.rec = best;
    S.ball = { state: 'held', holder: best, x: best.x, y: best.y, z: 0.3 };
    best.vx *= 0.3; best.vy *= 0.3; best.down = 9; // he falls on it
    endPlay('fumble', F.car, null);
  }
  // ---- injuries. They come from the hits you see: the harder the collision and the more tired the man, the likelier he
  // stays down. He limps off, his backup comes in, and he may miss the next few plays, the game, or weeks.
  const HURT = 14.5;
  const AILS = [['Bruised ribs', 'Sore shoulder', 'Twisted ankle'], ['Ankle sprain', 'Bruised thigh', 'Shoulder sprain'], ['Hamstring strain', 'Knee sprain', 'Cracked ribs'], ['Broken hand', 'Torn knee ligament', 'Broken collarbone']];
  function slam(d, car) {
    const c = closing(d, car), wt = (e) => Math.sqrt((e.p ? e.p.wt : 220) / 220);
    hurt(car, c * wt(d)); hurt(d, c * wt(car) * 0.9);
  }
  function hurt(e, force) {
    if (LOG) LOG.push({ k: 'slam', force });
    if (!e.p || e.hurt || S.conv && S.hurts.length || League.state.settings.injuries === 'off') return;
    const over = force - (HURT + (e.p.a.str - 65) * 0.03 - (1 - e.en) * 1.5);
    if (over <= 0) return;
    const r = Math.random() + Math.min(0.3, over * 0.08), lv = r < 0.55 ? -1 : r < 0.75 ? 0 : r < 0.95 ? 1 : r < 1.15 ? 2 : 3;
    const h = lv < 0 ? { n: 'Shaken up', w: 0, back: (M.pl || 0) + U.randInt(4, 8) } : { n: U.pick(AILS[lv]), w: lv ? U.randInt([1, 3, 6][lv - 1], [2, 5, 10][lv - 1]) : 0 };
    e.hurt = true; M.inj[e.p.id] = h; S.hurts.push(e.p);
  }
  const hurtTxt = (h) => (h.back ? 'OUT A FEW PLAYS' : h.w ? `${h.n.toUpperCase()} · OUT ${h.w} WEEK${h.w > 1 ? 'S' : ''}` : `${h.n.toUpperCase()} · OUT FOR THE GAME`);
  // A missed tackle never puts the tackler on the ground: only a man who makes the tackle goes down, with the runner.
  function missTackle(d, car) {
    d.off = undefined;
    if (car === S.caught && !S.ret && !(car.juke > 0)) {
      // he gets a hand on the receiver, which slows him down, and has another go
      const early = S.t - S.catchT < 1, k = early ? 0.8 : 0.93;
      d.graspT = S.t + (early ? 0.35 : 0.6); pose(d, 'reach', 0.35);
      car.vx *= k; car.vy *= k; car.bump = 0.15;
      return;
    }
    // he slides off: his own speed carries him past the runner before he can turn and chase
    d.slipT = S.t + (car.juke > 0 ? SLIP.juke : SLIP.miss); d.graspT = d.slipT + 0.1;
    pose(d, 'reach', 0.3);
    const v = Math.hypot(d.pvx, d.pvy) || 1, m = Math.max(5, Math.min(v, 9)) / v;
    d.vx = d.pvx * m; d.vy = d.pvy * m; d.stun = 0;
    car.vx *= 0.93; car.vy *= 0.93;
  }
  const SLIP = { juke: 1.1, miss: 1 };
  function slips(e, dt) {
    if (!(S.t < e.slipT)) return false;
    const f = Math.pow(0.12, dt);
    e.vx *= f; e.vy *= f; e.x += e.vx * dt; e.y += e.vy * dt;
    return true;
  }
  function tackleAnim(t, car) {
    t.diveT = 0.22; t.down = 0;
    t.vx = (car.x - t.x) / 0.22; t.vy = (car.y - t.y) / 0.22;
    fxDust(car.x, car.y);
  }
  function looseBall(why, vx, vy, vz) {
    const b = S.ball;
    S.ball = { state: 'loose', x: b.x, y: b.y, z: Math.max(0.6, b.z || 0.6), vx, vy, vz, spin: 0 };
    endPlay('inc', null, null, why);
  }
  function updateLooseBall(dt) {
    const b = S.ball;
    if (!b || b.state !== 'loose') return;
    b.vz -= 22 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    const v = Math.abs(b.vx) + Math.abs(b.vy);
    if (b.z > 0.05 || v > 1) b.spin += dt * (v + 2) * 1.6;
    else { const a = b._a0 || 0, w = a + b.spin * S.dir; b.spin += (Math.round(w / Math.PI) * Math.PI - w) * S.dir * Math.min(1, dt * 9); } // comes to rest on its side
    if (b.z <= 0) {
      b.z = 0;
      if (b.hops && b.hops.length) { b.vz = b.hops.shift(); b.vx *= 0.85; b.vy *= 0.85; fxDust(b.x, b.y, 2); }
      else if (b.vz < -1.5) { b.vz = -b.vz * 0.45; b.vx *= 0.6; b.vy *= 0.6; fxDust(b.x, b.y, 2); }
      else { b.vz = 0; const f = Math.pow(0.04, dt); b.vx *= f; b.vy *= f; }
    }
  }
  function fxText() { /* no captions: the play itself shows what happened */ }
  function fxDust(x, y, n = 6) {
    for (let i = 0; i < n; i++) S.fx.push({ k: 'dust', x, y, vx: U.rand(-2.5, 2.5), vy: U.rand(-1.5, 1.5), t: 0.45, T: 0.45 });
  }
  function fxPop(x, y, z) { S.fx.push({ k: 'pop', x, y, z: z || 1, t: 0.35, T: 0.35 }); }
  function updateFx(dt) {
    if (!S.fx || !S.fx.length) return;
    for (const f of S.fx) { f.t -= dt; if (f.k === 'dust') { f.x += f.vx * dt; f.y += f.vy * dt; } }
    S.fx = S.fx.filter((f) => f.t > 0);
  }

  // ---------------------------------------------------------------- interception returns (played live)
  const CHASE = 1.05; // the closing burst the coverage team gets, as defenders do on any other play
  function updateReturn(dt) {
    const c = S.carrier, ball = S.ball, kicked = S.retKind === 'ko' || S.retKind === 'punt';
    // on kickoff returns every blocker takes his own man: the most dangerous free tackler first, blocked by whoever is closest
    const job = new Map();
    if (kicked) {
      const bl = S.ents.filter((e) => e.side === 'D' && e !== c && !e.down && !S.ents.some((d) => d.engBy === e));
      const th = S.ents.filter((d) => d.side === 'O' && !d.down && !d.engBy && d.x < c.x + 1).sort((a, b) => dist(a, c) - dist(b, c));
      for (const d of th) {
        let best = null, bd = 16;
        for (const e of bl) { const dd = dist(e, d); if (!job.has(e) && dd < bd) { bd = dd; best = e; } }
        if (best) job.set(best, d);
      }
    }
    for (const e of S.ents) {
      if (e.diveT > 0) { e.diveT -= dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.diveT <= 0) { e.down = e.hurt ? 9 : 0.8; e.vx = e.vy = 0; } continue; }
      if (e.down > 0) { e.down -= dt; if (e.down <= 0) e.down = 0; continue; }
      if (slips(e, dt)) continue;
      if (e === c) { if (!S.userOff && !S.autoCtrl) controlCarrier(e, dt, -1); else carrierAI(e, dt, -1); continue; }
      if (e.side === 'O') {
        if (e.engBy) {
          if (S.t >= e.engUntil || e.engBy.down || slipped(e, dt)) { e.engBy = null; e.immune = S.t + 1.0; }
          else { moveToward(e, c.x, c.y, e.sp * 0.15, dt, 10); continue; }
        }
        const gap = dist(e, c), front = c.x - e.x;
        if (kicked && (e.deep || e.role === 'K') && front > 0 && gap > 9) {
          // the last line stays between him and the end zone and lets him come
          moveToward(e, Math.max(c.x - 17, 1), U.lerp(e.lane === undefined ? C : e.lane, c.y, 0.7), e.sp * 0.85, dt, 26, true);
          continue;
        }
        const ip = pursue(e, c, e.sp * (kicked ? CHASE : 1));
        // from a distance each man keeps his lane, so there is somebody wherever the runner cuts
        const keep = kicked && e.lane !== undefined && front > 0 ? U.clamp((gap - 5) / 14, 0, 1) * 0.4 : 0;
        moveToward(e, ip.x, U.lerp(ip.y, e.lane === undefined ? ip.y : e.lane, keep), e.sp * (kicked ? CHASE : 1), dt, 30);
      } else {
        // teammates get between the returner and the closest chaser
        const mine = job.get(e), th = kicked ? null : nearestDef(c, 9, false, 'O');
        if (mine) moveToward(e, U.lerp(mine.x, c.x, 0.2), U.lerp(mine.y, c.y, 0.2), e.sp * 0.9, dt);
        else if (th) moveToward(e, (th.x + c.x) / 2, (th.y + c.y) / 2, e.sp * 0.85, dt);
        else moveToward(e, c.x - 3, e.y, e.sp * 0.6, dt);
      }
    }
    separate();
    for (const b of S.ents) {
      if (b.side !== 'D' || b === c || b.down) continue;
      for (const d of S.ents) {
        if (d.side !== 'O' || d.engBy || d.down || S.t < (d.immune || 0)) continue;
        if (!touching(d, b, BLK)) continue;
        if (fromBehind(b, d)) {
          // he should let him go; now and then he shoves him in the back anyway
          if (!S.flag && !(b.saw && b.saw.has(d))) {
            (b.saw = b.saw || new Set()).add(d);
            if (Math.random() < 0.05) { d.vx *= 1.1; d.vy *= 1.1; d.diveT = 0.3; pose(b, 'reach', 0.6); fxDust(d.x, d.y); throwFlag('IB', 'D', b); }
          }
          continue;
        }
        if (facing(b, d) < 0.1) continue;
        const blk = b.p ? b.p.a.blk || 45 : 45, str = d.p ? d.p.a.str : 55;
        d.pastT = 0; d.vx *= 0.25; d.vy *= 0.25;
        d.engBy = b; d.engUntil = S.t + (S.retKind === 'ko' ? U.rand(0.8, 2) : U.rand(0.5, 1.2)) * U.clamp((blk + 30) / (str + 30), 0.6, 1.4);
        break;
      }
    }
    ball.x = c.x + 0.5 * c.face; ball.y = c.y; ball.z = 0.6;
    for (const e of S.ents) if (e.juke > 0) e.juke -= dt;
    if (S.jukeCd > 0) S.jukeCd -= dt;
    if (c.x <= 0 || c.y < 0 || c.y > FW) return endPlay('int', c, null);
    for (const d of S.ents) {
      if (d.side !== 'O' || d.down || d.diveT > 0 || d.engBy || S.t < d.graspT) continue;
      if (touching(d, c, HB)) {
        if (tackled(d, c)) return bringDown('int', c, d);
        if (!d.graspT && grabsMask(d, c)) return;
        missTackle(d, c);
      }
    }
  }

  function catchBall(e) {
    S.ball = { state: 'held', holder: e, x: e.x, y: e.y, z: 0.6 };
    S.carrier = e;
    S.caught = e; S.catchT = S.t; keyMoment('catch'); e.airC = e.jz > 0;
    pose(e, 'reach', 0.12);
    // pass-rush engagements break up quickly once the ball is caught downfield
    for (const d of S.ents) if (d.side === 'D' && d.engBy) d.engUntil = Math.min(d.engUntil, S.t + U.rand(0.15, 0.5));
    fxText('CATCH', e, S.userOff ? '#ffffff' : BAD);

  }

  function incomplete(why) {
    S.ball.state = 'dead';
    endPlay('inc', null, null, why);
  }
  function interception(d) {
    Sim.st(M, S.qb.p, 'pint');
    Sim.st(M, d.p, 'dint'); Sim.st(M, d.p, 'pd');
    pose(d, 'reach', 0.4);
    S.ball = { state: 'held', holder: d, x: d.x, y: d.y, z: 0.6 };
    // the play stays live: the defender runs it back the other way
    S.carrier = d; S.ret = true; S.retFrom = d.x; S.retKind = 'int'; S.picker = d; keyMoment('int');
    for (const e of S.ents) { e.engBy = null; e.stun = 0; }
    fxText('INTERCEPTED!', d, S.userOff ? BAD : GOOD);
    if (!S.userOff) S.ctrl = d;
    savePlay('dead', { type: 'int', gain: 0, at: d.x, car: d, tackler: null, playT: S.t }, { clk: false, pc: 20 }); // closing the app does not undo it
  }

  // ---------------------------------------------------------------- end of play
  function endPlay(type, car, tackler, why) {
    if (S.result) return;
    S.phase = 'dead';
    S.deadT = type === 'td' ? 2 : 1.2;
    S.aiming = false; S.timeScale = 1;
    hideBar();
    persistFatigue();
    const uo = S.userOff;
    const los = S.los;
    const F = type === 'fumble' ? S.fum : null;
    const spot = F ? U.clamp(F.x, -1, 100) : car ? U.clamp(car.x, -1, 100) : los;
    let gain = Math.round(spot - los);
    if (type === 'td') gain = 100 - los;
    if (car) { car.vx *= 0.55; car.vy *= 0.55; }
    if (tackler) { slam(tackler, car); tackleAnim(tackler, car); }
    const r = { type, gain, why, car, tackler, playT: S.t };
    if (car && !F) r.at = car.x; // the ball is spotted where he went down, not where he slides to
    S.result = r; keyMoment('end');
    const conv = S.conv;
    const stat = (p, k, v) => { if (!conv) Sim.st(M, p, k, v); };
    const statMax = (p, k, v) => { if (!conv) Sim.stMax(M, p, k, v); };
    if (F) {
      // where it was recovered and by whom decides everything
      const own = !F.rec || F.rec.side === F.side;
      r.at = F.rec ? F.rec.x : own ? (F.side === 'O' ? Math.min(F.x, S.ball.x) : Math.max(F.x, S.ball.x)) : F.x;
      r.rec = F.rec;
      if (!F.blk) { stat(F.d.p, 'ff'); stat(car.p, 'fum'); }
      if (F.side === 'O') {
        if (F.blk) gain = r.gain = 0;
        else if (F.sack) { stat(car.p, 'sk'); stat(F.d.p, 'sck'); }
        else if (S.thrown && car === S.caught) { stat(S.qb.p, 'pc'); stat(S.qb.p, 'py', gain); statMax(S.qb.p, 'plng', gain); stat(car.p, 'rec'); stat(car.p, 'rcy', gain); statMax(car.p, 'rclng', gain); }
        else { stat(car.p, 'ra'); stat(car.p, 'ry', gain); statMax(car.p, 'rlng', gain); }
        r.type = own ? (r.at >= 100 ? 'td' : r.at < 0 ? 'safety' : 'tackle') : 'fum';
        if (r.type === 'td') r.recTD = true;
      } else r.type = own ? 'int' : r.at >= 100 ? 'td' : 'back';
      if (r.type === 'td') r.recTD = true;
      S.banner = { text: 'FUMBLE', t: 9, color: '#ffffff' };
    } else if (type === 'sack') {
      stat(S.qb.p, 'sk'); stat(tackler.p, 'sck'); stat(tackler.p, 'tkl');
      car.down = 9;
      S.banner = { text: 'SACKED!', t: 9, color: uo ? BAD : GOOD };
    } else if (type === 'int') {
      if (tackler) car.down = 9;
      const back = Math.round((S.retFrom || car.x) - car.x);
      if (car.x <= 0) S.banner = { text: 'PICK SIX!', t: 9, color: uo ? BAD : GOOD, big: true };
      else S.banner = { text: 'INTERCEPTED!', t: 9, color: uo ? BAD : GOOD, sub: back > 0 ? `RETURNED ${back} YDS` : '' };
    } else if (type === 'inc') {
      S.banner = { text: why || 'INCOMPLETE', t: 9, color: uo ? '#dddddd' : GOOD, wait: 0.35 };
    } else {
      const isPass = S.thrown && car === S.caught;
      if (isPass) {
        stat(S.qb.p, 'pc'); stat(S.qb.p, 'py', gain); statMax(S.qb.p, 'plng', gain);
        stat(car.p, 'rec'); stat(car.p, 'rcy', gain); statMax(car.p, 'rclng', gain);
        if (type === 'td') { stat(S.qb.p, 'ptd'); stat(car.p, 'rctd'); }
      } else {
        stat(car.p, 'ra'); stat(car.p, 'ry', gain); statMax(car.p, 'rlng', gain);
        if (type === 'td') stat(car.p, 'rtd');
      }
      if (type === 'tackle' && tackler) {
        stat(tackler.p, 'tkl');
        car.down = 9;
      }
      if (r.type === 'td') pose(car, 'reach', 3);
      if (r.type === 'td') S.banner = { text: conv ? '2-POINT GOOD!' : 'TOUCHDOWN!', t: 9, color: uo ? '#ffe14d' : BAD, big: true };
      else if (r.type === 'oob' && car.x < 0) { r.type = 'safety'; S.banner = { text: 'SAFETY!', t: 9, color: uo ? BAD : GOOD, sub: 'OUT OF BOUNDS IN THE END ZONE' }; }
      else if (r.type === 'oob') S.banner = { text: `OUT OF BOUNDS ${gain >= 0 ? '+' : ''}${gain}`, t: 9, color: '#ffffff' };
      else if (r.type === 'tackle') {
        if (car.x < 0) { r.type = 'safety'; S.banner = { text: 'SAFETY!', t: 9, color: uo ? BAD : GOOD }; }
        else S.banner = { text: `${gain >= 0 ? '+' : ''}${gain} YDS`, t: 9, color: (gain > 0) === uo ? '#ffffff' : '#ffb0b0' };
      }
    }
    if (conv && r.type !== 'td') S.banner = { text: '2-POINT TRY FAILS', t: 9, color: BAD };
    else if (!conv && ['tackle', 'oob', 'sack', 'inc'].includes(r.type)) {
      const newSpot = r.type === 'inc' ? los : Math.round(U.clamp(spot, 1, 99));
      if (newSpot - los >= S.togo) S.banner.sub = 'FIRST DOWN!';
      else if (S.down === 4) S.banner.sub = uo ? 'TURNOVER ON DOWNS' : 'STOPPED ON DOWNS!';
    }
    // The clock keeps running after a tackle in bounds, on kick and punt returns too. Out of bounds, incomplete passes,
    // scores, turnovers and penalties stop it until the next snap.
    S.roll = S.ret && (S.retKind === 'ko' || S.retKind === 'punt') && r.type === 'int' && !outcome(r).dtd && car.y >= 0 && car.y <= FW;
    S.clk = (S.roll || (['tackle', 'sack'].includes(r.type) && !S.ret && !(S.down === 4 && outcome(r).to))) && !conv && !S.flag && !S.hurts.length; // play also stops for an injured man
    S.pc = 20;
    S.toSeen = false;
    callPlay(r);
    if (conv) M.box = JSON.parse(S.box0); // 2-point tries do not count in the stats
    if (!S.flag) settle(r); // with a flag down, nothing counts until it is accepted or declined
    savePlay('dead', r);
    setHint('');
  }

  // The call at the end of a play, like a TV graphic: what happened, and what it means if that matters.
  function say(text, sub = '', big = false) { S.say = { text, sub, big, t: big ? 3 : 2.6, T: 0 }; }
  function yardsTxt(n) { return n > 0 ? `GAIN OF ${n}` : n < 0 ? `LOSS OF ${-n}` : 'NO GAIN'; }
  function callPlay(r) {
    const abbr = (tid) => League.team(tid).abbr;
    if (r.type === 'td') return say(S.conv ? '2-POINT TRY IS GOOD' : 'TOUCHDOWN', '', true);
    if (S.conv) return say('2-POINT TRY FAILS');
    if (r.type === 'safety') return say('SAFETY', '', true);
    const o = outcome(r);
    if (o.dtd) return say('TOUCHDOWN', r.type === 'fum' ? 'FUMBLE RETURN' : S.retKind === 'int' ? 'INTERCEPTION RETURN' : S.retKind === 'ko' ? 'KICKOFF RETURN' : S.retKind === 'block' ? 'BLOCKED PUNT' : 'PUNT RETURN', true);
    if (S.fum) {
      const keeps = r.type === 'tackle' || r.type === 'int', had = S.fum.side === 'O' ? S.offT : S.defT;
      if (S.fum.blk) return say('BLOCKED PUNT', r.rec ? `${abbr(o.to ? S.defT : S.offT)} BALL` : 'OUT OF BOUNDS', true);
      return say('FUMBLE', `${abbr(keeps ? had : had === S.offT ? S.defT : S.offT)} BALL`, true);
    }
    if (r.type === 'int') {
      const back = Math.max(0, Math.round(S.retFrom - r.car.x));
      if (S.retKind === 'int') return say('INTERCEPTION', r.car.x >= 100 ? 'TOUCHBACK' : back > 0 ? `RETURNED ${back}` : '', true);
      if (S.retKind === 'block') return say('BLOCKED PUNT', back > 0 ? `RETURNED ${back}` : `${abbr(S.defT)} BALL`, true);
      return say(r.car.x >= 100 ? 'TOUCHBACK' : `RETURN OF ${back}`);
    }
    const sub = o.to ? 'TURNOVER ON DOWNS' : r.type !== 'inc' && o.down === 1 ? 'FIRST DOWN' : r.type === 'oob' ? 'OUT OF BOUNDS' : '';
    if (S.play.type === 'kneel') return say('QB KNEEL', o.to ? sub : `LOSS OF ${-r.gain}`);
    if (r.type === 'inc') return say(r.why === 'SPIKE' ? 'SPIKE' : r.why === 'THROWN AWAY' ? 'THROWN AWAY' : r.why === 'OUT OF BOUNDS' ? 'CAUGHT OUT OF BOUNDS' : 'INCOMPLETE', sub);
    if (r.type === 'sack') return say('SACK', r.gain < 0 ? `LOSS OF ${-r.gain}` : sub, true);
    say(yardsTxt(r.gain), sub);
  }

  // The play counts: finish its stats and show whose totals changed.
  function settle(r) {
    if (r.settled) return;
    r.settled = true;
    if (outcome(r).dtd && !S.conv && (r.type === 'fum' || S.retKind === 'int' || S.retKind === 'block')) Sim.st(M, (r.rec || r.car).p, 'dtd');
    returnStat(r);
    tellStats();
  }
  // Kick and punt returns count for the return man, from where he caught it to where he went down. A penalty
  // walked off from the spot of the foul (foulX) takes away whatever came after it.
  function returnStat(r, enforced, foulX) {
    if (!S.ret || S.conv || !['ko', 'punt'].includes(S.retKind) || !S.retMan) return;
    let x = S.fum ? S.fum.x : r.at;
    if (!S.fum && x >= 100) return; // touchback
    const td = !enforced && !S.fum && !!outcome(r).dtd;
    if (foulX !== undefined) x = Math.max(x, foulX);
    Sim.retStat(M, S.retMan.p, S.retKind === 'ko' ? 'k' : 'p', Math.max(0, Math.round(S.retFrom - Math.max(0, x))), td);
  }

  // ---------------------------------------------------------------- timeouts
  // A timeout only stops the clock, so it can only be called while the clock is running between plays.
  // Icing the kicker: the team defending a field goal calls time just before the snap, even with the clock stopped. He
  // has to walk off, wait and start over, and the next try is harder. Once per kick.
  const canIce = (tid) => S.phase === 'kick' && S.kick.stage === 'set' && S.kick.type === 'FG' && S.defT === tid && !S.kick.iced;
  const iceKey = () => [M.quarter, S.offT, S.los, S.down, S.togo].join();
  // How much it gets to him: more on long kicks, less for an accurate kicker. 0.2 to 1.
  function iceKicker(K) {
    const n = U.clamp(0.5 + (K.d - 35) * 0.018 - ((K.k ? K.k.a.kac : 50) - 70) * 0.012, 0.2, 1);
    K.iced = n;
    K.zone *= 1 - 0.28 * n; K.speed *= 1 + 0.4 * n; // your kicker: a smaller green zone and a quicker marker
    K.p -= 0.22 * n;                                // theirs: he misses more
  }
  // the other coach ices your kicker when the kick would tie it or put you ahead late, or as the half runs out
  function cpuIce() {
    const lead = M.score[S.user] - M.score[S.opp];
    if (canIce(S.opp) && M.to[S.opp] > 0 && ((M.quarter >= 4 && lead <= 0 && lead >= -3 && M.time < 30) || (M.quarter === 2 && M.time < 6))) callTimeout(S.opp);
  }
  function canTimeout(tid) {
    if (!active || !S || !M || S.paused || M.over || S.flag || !(M.to[tid] > 0)) return false;
    if (canIce(tid)) return true;
    if (!S.clk || M.time <= 0) return false;
    return S.phase === 'dead' || S.phase === 'presnap' || (S.phase === 'kick' && S.kick.stage === 'set') || (S.phase === 'punt' && S.punt.stage === 'set');
  }
  function callTimeout(tid) {
    if (!canTimeout(tid)) return;
    const ice = canIce(tid);
    M.to[tid]--;
    S.clk = false; S.pc = 20; // it starts again with the snap
    say('TIMEOUT', ice ? `${League.team(tid).abbr} ICE THE KICKER - ${M.to[tid]} LEFT` : `${League.team(tid).abbr} - ${M.to[tid]} LEFT`);
    if (ice) { iceKicker(S.kick); S.kick.wait = 3; S.iced = iceKey(); }
    if (S.phase === 'presnap' && S.userOff) { if (S.call && S.call.type === 'spike') { S.call = null; S.q = false; placeQB(); } offenseBar(); }
    touchLive();
  }
  // the other coach saves time when he is behind late, or driving at the end of a half
  function cpuTimeout() {
    S.toSeen = true;
    const t = M.time, lead = M.score[S.opp] - M.score[S.user], has = S.offT === S.opp;
    const want = M.quarter >= 4
      ? (lead < 0 && t < Math.min(has ? 60 : 100, M.qlen * 0.6)) || (lead === 0 && has && t < 40)
      : M.quarter === 2 && has && t < Math.min(45, M.qlen * 0.4);
    if (want && t > 2) callTimeout(S.opp);
  }

  // Player cards with what each man just did and his line for the game, plus any milestone or record.
  function tellStats() {
    const { cards, notes } = Feats.flush(M);
    for (const p of S.hurts) { const i = cards.findIndex((c) => c.p === p); if (i >= 0) cards.splice(i, 1); } // one card per man: the injury matters more
    cards.unshift(...S.hurts.filter((p) => M.inj[p.id]).map((p) => ({ p, bad: true, did: M.inj[p.id].back ? 'SHAKEN UP' : 'INJURED', total: hurtTxt(M.inj[p.id]) })));
    S.hurts = [];
    const el = document.getElementById('statCards'), nl = document.getElementById('feats');
    if (!el || !nl || (!cards.length && !notes.length)) return;
    const face = (p) => {
      const home = side(p.id), t = League.team(home !== null ? home : p.team);
      return { t, css: `--c1:${t.c1};--c2:${t.c2};--tx:${U.luminance(t.c1) > 0.62 ? '#111' : '#fff'}` };
    };
    const stars = (p) => { const n = League.stars(p.ovr); return '★'.repeat(Math.floor(n)) + (n % 1 ? '½' : ''); };
    const name = (p) => U.esc(`${p.fn[0]}. ${p.ln}`);
    el.innerHTML = cards.slice(0, 4).map(({ p, did, total, bad }) => {
      const f = face(p);
      return `<div class="sc" style="${f.css}"><div class="sc-top"><span>${p.pos}</span><span>${U.esc(f.t.abbr)}</span><span>#${p.num}</span></div>
        <div class="sc-b"><div class="sc-por"><img src="${Sprites.portraitURL(p)}" alt=""><b>${p.ovr}</b></div>
        <div class="sc-t"><div class="sc-n">${name(p)}</div><div class="sc-s">${stars(p)}</div><div class="sc-d ${bad ? 'bad' : ''}">${did}</div><div class="sc-g">${total}</div></div></div></div>`;
    }).join('');
    nl.innerHTML = notes.slice(0, 3).map(({ p, rec, items }) => {
      const f = face(p);
      return `<div class="ft ${rec ? 'rec' : ''}" style="${f.css}"><img src="${Sprites.portraitURL(p)}" alt=""><div><div class="ft-h">${rec ? 'NEW OFL RECORD' : 'MILESTONE'} · ${name(p)}</div>
        ${items.map((x) => `<div class="ft-l">${x.text}<small>${U.esc(x.sub)}</small></div>`).join('')}</div></div>`;
    }).join('');
    el.classList.toggle('hidden', !cards.length); nl.classList.toggle('hidden', !notes.length);
    S.tell = notes.length ? 7 : 5.5; // real seconds; the next snap clears them sooner
  }
  function hideTell() {
    if (S) S.tell = 0;
    for (const id of ['statCards', 'feats']) { const el = document.getElementById(id); if (el) { el.classList.add('hidden'); el.innerHTML = ''; } }
  }

  function afterPlay() {
    const r = S.result;
    const O = S.offT, D = S.defT;
    S.banner = null;
    if (S.flag) return judgeFlag(r);
    settle(r);

    if (S.conv) {
      S.conv = false;
      if (r.type === 'td') Sim.addScore(M, O, 2, '2-pt conversion');
      return kickoffTo(D);
    }
    if (r.type === 'td') {
      Sim.addScore(M, O, 6, tdDesc(r));
      if (M.over) return finish();
      return S.userOff ? conversionChoice() : cpuConversion();
    }
    if (r.type === 'safety') {
      Sim.addScore(M, D, 2, 'Safety');
      return nextUp(() => nextPossession(D, 35), { fade: true, rest: { poss: D, yard: 35 } });
    }
    const o = outcome(r);
    if (o.dtd) {
      const d = r.rec || r.car, kind = r.type === 'fum' ? 'fumble' : S.retKind || 'int';
      Sim.addScore(M, D, 6, `${Sim.nm(d.p)} ${kind === 'ko' ? 'kickoff' : kind === 'punt' ? 'punt' : kind === 'block' ? 'blocked punt' : kind === 'fumble' ? 'fumble' : 'interception'} return TD`);
      if (M.over) return finish();
      // the team that scored now kicks the extra point at that end
      S.offT = D; S.defT = O; S.userOff = D === S.user; S.ret = false; S.los = 85;
      return S.userOff ? conversionChoice() : cpuConversion();
    }
    if (o.to) return nextUp(() => nextPossession(D, o.los), { rest: { poss: D, yard: o.los } });
    S.los = o.los; S.down = o.down; S.togo = o.togo;
    nextUp(() => presnap());
  }

  function tdDesc(r) {
    if (r.recTD) return `${Sim.nm(r.rec.p)} fumble recovery`;
    if (S.thrown && r.car === S.caught) return `${Sim.nm(r.car.p)} ${r.gain} yd pass from ${Sim.nm(S.qb.p)}`;
    return `${Sim.nm(r.car.p)} ${r.gain} yd run`;
  }

  // short beat on the field, then move on (no message box)
  function pauseThen(sec, then) {
    S.phase = 'wait'; S.waitT = sec; S.waitFn = then;
  }

  function kickoffTo(team) { nextUp(() => receiveKick(team), { fade: true, rest: { poss: team, yard: 25 } }); }

  function conversionChoice() {
    S.phase = 'choice'; S.pc = 20; S.clk = false;
    checkpoint({ k: 'try' }, true);
    setHint('');
    showBar(`<div class="pc-row"><button class="btn big" data-act="xp">EXTRA POINT [1]</button> <button class="btn big alt" data-act="two">GO FOR 2 [2]</button></div>`, {
      xp: () => { hideBar(); S.los = 85; startKick('XP', 33); },
      two: () => { hideBar(); S.conv = true; S.los = 98; S.down = 1; S.togo = 2; presnap(); },
    });
  }

  function doPunt() { startPunt(); }

  // ---------------------------------------------------------------- kickoffs (played live)
  // on: true = onside kick, false = kick deep, undefined = not decided yet
  function receiveKick(team, on) {
    if (M.over) return finish();
    S.clk = false;
    if (on === undefined && team === S.user) on = Sim.onsideTime(M, S.opp);
    checkpoint({ k: 'ko', team, on }, true);
    if (on === undefined && Sim.mayOnside(M, S.user)) {
      startKickoff(team, false);
      S.ko.stage = 'ask';
      return showBar(`<div class="pc-row"><button class="btn big" data-act="deep">KICK DEEP [1]</button> <button class="btn big alt" data-act="onside">ONSIDE KICK [2]</button></div>`, {
        deep: () => {
          hideBar(); checkpoint({ k: 'ko', team, on: false }, true);
          if (S.defMode === 'sim') receiveKick(team, false); else { S.ko.stage = 'set'; S.ko.t = 0; }
        },
        onside: () => { hideBar(); checkpoint({ k: 'ko', team, on: true }, true); setOnside(); S.ko.stage = 'shift'; S.ko.t = 0; },
      });
    }
    if (on) { startKickoff(team, true); return; }
    if (team !== S.user && S.defMode === 'sim') { const k = Sim.kickoff(M, team, true); Feats.flush(M); return nextPossession(team, k.yard); }
    startKickoff(team);
  }
  function startKickoff(recv, onside) {
    hideBar(); setHint('');
    const kick = recv === S.user ? S.opp : S.user;
    S.offT = kick; S.defT = recv; S.userOff = kick === S.user;
    setSides();
    S.conv = false; S.los = 35; S.down = 1; S.togo = 10; S.clk = S.roll = false; S.off = []; S.refs = []; S.flag = null; S.flagFx = null; S.cut = false; S.set = true;
    S.hurts = [];
    const ku = Sim.unit(kick, M), ru = Sim.unit(recv, M);
    S.ou = ku; S.du = ru;
    const E = [];
    const kent = blankEnt(ku.k, 'O', 'K', 29, C - 1);
    E.push(kent);
    const cov = [...new Set([...ku.lb, ...ku.s, ...ku.cb, ...ku.wrs.slice(1), ku.te, ...ku.rbs, ...ku.dl].filter(Boolean))].slice(0, 10);
    const lanes = [4, 9, 14, 19, 23.5, 30, 34.5, 39.5, 44.5, 49.5];
    cov.forEach((p, i) => { const e = blankEnt(p, 'O', 'G', 34.2, lanes[i]); e.lane = lanes[i]; e.deep = i === 3 || i === 6; E.push(e); }); // two safeties stay back
    const kpw = ku.k ? ku.k.a.kpw : 60;
    const land = U.clamp(35 + U.gauss(61 + (kpw - 70) * 0.25, 4), 84, 108);
    const ly = U.clamp(C + U.rand(-10, 10), 7, FW - 7);
    const rp = ru.ret;
    const ret = blankEnt(rp, 'D', 'KR', Math.min(land, 103), ly);
    E.push(ret);
    const bl = [...new Set([...ru.ol, ru.te, ...ru.lb, ...ru.rbs, ...ru.s, ...ru.dl].filter((p) => p && p !== rp))].slice(0, 10);
    const spots = [[46, 9], [46, 20], [46, 33], [46, 44], [57, 6], [57, 18], [57, 35], [57, 47], [72, 22], [72, 31]];
    bl.forEach((p, i) => E.push(blankEnt(p, 'D', 'B', spots[i][0], spots[i][1])));
    for (const e of E) e.face = e.side === 'O' ? 1 : -1;
    S.ents = E; S.fx = []; S.carrier = null; S.ret = false; S.result = null; S.ctrl = null; S.qb = null;
    S.ball = { state: 'tee', x: 35, y: C, z: 0 };
    S.ko = { stage: 'set', t: 0, kent, ret, land, ly, T: 2.6 + (land - 35) * 0.012, kneel: land >= 100 && (land >= 103 || Math.random() < 0.5) };
    S.phase = 'kickoff';
    S.cam = 47; S.camV = 0;
    if (onside) { setOnside(); for (const e of E) { e.x = e.hx; e.y = e.hy; } S.cam = 41; }
  }

  // ---- onside kick: the ball is bounced along the ground and belongs to whoever gets on it. The kicking team may
  // not touch it until it has gone 10 yards (the yellow line) or a man on the other team has touched it.
  const ONSIDE_LINE = 45;
  const MUFF = 2.5;
  function setOnside() {
    const K = S.ko, side = U.pick([-1, 1]), g = [], b = [];
    K.on = { side, live: false, t: 0 }; K.kneel = false;
    for (const e of S.ents) if (e.role === 'G') g.push(e); else if (e.role === 'B') b.push(e);
    const put = (e, x, y) => { e.hx = x; e.hy = U.clamp(y, 1.5, FW - 1.5); };
    g.sort((p, q) => q.sp0 - p.sp0); // the fastest men line up where the kick is going
    g.forEach((e, i) => put(e, 34.2, C + (i < 5 ? side * (4 + i * 3.6) : -side * (3.5 + (i - 5) * 3.8))));
    const spots = [[46.8, 4], [46.8, 8], [46.8, 12], [46.8, 16], [46.8, 20.5], [46.8, -3], [46.8, -10], [52, 7], [52, 14], [52, -5]];
    b.sort((p, q) => q.p.a.cat - p.p.a.cat); // and the best hands wait for it
    const rank = [2, 1, 3, 7, 8, 0, 4, 5, 9, 6];
    b.forEach((e, i) => put(e, spots[rank[i]][0], C + side * spots[rank[i]][1]));
    put(K.kent, 29, C - 1); put(K.ret, 60, C + side * 9);
  }
  function kickOnside() {
    const O = S.ko.on;
    S.ball = { state: 'loose', x: 35, y: C, z: 0.4, vx: U.rand(10.5, 13), vy: O.side * U.rand(5, 9.5), vz: U.rand(1.5, 3), spin: 0, hops: [U.rand(3, 5), U.rand(8.5, 13)] };
    fxDust(35, C, 3);
    switchOnside();
  }
  const steering = () => ptr.down || mouseMove() || ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].some((k) => keys[k]);
  // your man nearest to where the ball is going
  function switchOnside() {
    const b = S.ball, mine = S.ents.filter((e) => e.user && !e.down), last = S.ctrl;
    const d = (e) => Math.hypot(e.x - Math.max(ONSIDE_LINE, b.x + b.vx * 0.4), e.y - (b.y + b.vy * 0.4));
    mine.sort((p, q) => d(p) - d(q));
    S.ctrl = mine.find((e) => e !== last) && last && mine[0] === last ? mine[1] : mine[0];
  }
  function onsideOver(team, yard, text) {
    const K = S.ko;
    K.stage = 'end'; K.t = 0; S.clk = S.roll = text !== 'OUT OF BOUNDS';
    K.next = { team, yard: Math.round(U.clamp(yard, 1, 99)) };
    setHint('');
    say(text, `${League.team(team).name.toUpperCase()} BALL`);
    checkpoint({ k: 'poss', team, yard: K.next.yard });
  }
  function updateOnside(dt) {
    const K = S.ko, O = K.on, b = S.ball;
    if (K.stage === 'shift') {
      let far = 0;
      for (const e of S.ents) { moveToward(e, e.hx, e.hy, e.sp, dt, 30, true); far = Math.max(far, Math.hypot(e.x - e.hx, e.y - e.hy)); }
      if (far < 0.8 || K.t > 5) { K.stage = 'set'; K.t = 0; }
      return;
    }
    if (K.stage === 'end') {
      const fr = Math.pow(0.08, dt);
      for (const e of S.ents) { e.vx *= fr; e.vy *= fr; e.x += e.vx * dt; e.y += e.vy * dt; }
      separate(); updateLooseBall(dt);
      if (b.state === 'held') { b.x = b.holder.x; b.y = b.holder.y; }
      return;
    }
    O.t += dt;
    updateLooseBall(dt);
    if (b.x >= ONSIDE_LINE) O.live = true;
    const near = { O: [], D: [] };
    for (const e of S.ents) { if (e.down > 0) { e.down = Math.max(0, e.down - dt); continue; } near[e.side].push(e); }
    // the receiving team lets it come to them, and only goes up to get it once it has slowed down
    const wait = !O.live && Math.hypot(b.vx, b.vy) > 4.5;
    const px = b.x + b.vx * 0.3, py = b.y + b.vy * 0.3;
    for (const sd of ['O', 'D']) {
      near[sd].sort((p, q) => Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py));
      near[sd].forEach((e, i) => {
        if (e === S.ctrl && !S.autoCtrl && steering()) return controlDefender(e, dt);
        const tx = sd === 'O' && !O.live ? Math.max(ONSIDE_LINE, px) : sd === 'D' && wait ? Math.max(px, ONSIDE_LINE + 0.8) : px;
        if (i < 4 || e === S.ctrl) return moveToward(e, tx, py, e.sp, dt, 30, sd === 'D' && wait);
        const dx = e.x - px, dy = e.y - py, l = Math.hypot(dx, dy) || 1; // the rest close in around it
        moveToward(e, tx + (dx / l) * 3, py + (dy / l) * 3, e.sp, dt, 30, true);
      });
    }
    separate();
    if (b.y < 0 || b.y > FW) return onsideOver(S.defT, 100 - b.x, 'OUT OF BOUNDS');
    if (b.z > 2.3) return;
    let best = null, bd = 0.95;
    for (const e of S.ents) {
      if (e.down > 0 || (e.muffT || 0) > O.t) continue;
      const d = Math.hypot(e.x - b.x, (e.y - b.y) * 0.8);
      if (d < bd && (O.live || e.side === 'D' || (e === S.ctrl && !S.autoCtrl && steering() && O.t > 0.25))) { bd = d; best = e; }
    }
    if (!best) return;
    if (!O.live && best.side === 'O') return onsideOver(S.defT, 100 - b.x, 'TOUCHED TOO EARLY');
    // a ball that comes at him harder than his hands can take bounces off him
    const hard = Math.hypot(b.vx - best.vx, b.vy - best.vy, b.vz * 0.6);
    pose(best, 'reach', 0.35);
    O.live = true; S.clk = true;
    if (hard > MUFF + best.p.a.cat * 0.085) {
      best.muffT = O.t + 0.45;
      const dx = b.x - best.x, dy = b.y - best.y, l = Math.hypot(dx, dy) || 1;
      b.vx = (dx / l) * hard * 0.25 + best.vx * 0.4 + b.vx * 0.15; b.vy = (dy / l) * hard * 0.25 + best.vy * 0.4 + b.vy * 0.2; b.vz = 4 + hard * 0.15; b.hops = null;
      fxDust(b.x, b.y, 2);
      return;
    }
    S.ball = { state: 'held', holder: best, x: best.x, y: best.y, z: 0.3 };
    best.vx *= 0.3; best.vy *= 0.3; best.down = 9; // he falls on it
    const kicked = best.side === 'O';
    onsideOver(kicked ? S.offT : S.defT, kicked ? best.x : 100 - best.x, 'RECOVERED');
  }
  function updateKickoff(dt) {
    const K = S.ko;
    K.t += dt;
    if (K.stage === 'ask') return;
    if (K.on && !['set', 'run'].includes(K.stage)) { updateOnside(dt); if (K.stage !== 'end') return; }
    if (K.stage === 'end' && K.next) { if (K.t > 1.8 && !K.done) { K.done = true; const N = K.next; nextUp(() => nextPossession(N.team, N.yard), { rest: { poss: N.team, yard: N.yard } }); } return; }
    if (K.stage === 'set') { if (K.t > (K.on ? 1.2 : 0.7)) { K.stage = 'run'; K.t = 0; } return; }
    if (K.stage === 'run') {
      moveToward(K.kent, 34.5, C - 0.2, 6, dt, 40);
      for (const e of S.ents) if (e.role === 'G') moveToward(e, 34.8, e.y, 3, dt, 20, true);
      if (K.t > 0.6) {
        pose(K.kent, 'reach', 0.3);
        S.clk = true; S.untimed = false; // it runs from the kick on
        if (K.on) { K.stage = 'loose'; K.t = 0; kickOnside(); return; }
        K.stage = 'fly'; K.t = 0;
        S.ball = { state: 'air', fx: 35, fy: C, tx: K.land, ty: K.ly, x: 35, y: C, z: 0.3, t: 0, T: K.T, peak: 15, away: true, tumble: true };
      }
      return;
    }
    // coverage sprints down in its lanes, squeezing toward the ball as a wall; the return team drops back to set up blocks
    for (const e of S.ents) {
      if (e.role === 'G') moveToward(e, K.land - (e.deep ? 24 : 2), U.lerp(e.lane, K.ly, 0.5), e.sp * (e.deep ? 0.8 : 1), dt);
      else if (e.role === 'K') moveToward(e, K.land - 2, e.y + (K.ly - e.y) * 0.45, e.sp * 0.7, dt);
      else if (e.role === 'B') moveToward(e, K.land - 13 - (72 - Math.min(72, e.x)) * 0.15, e.y + (K.ly - e.y) * 0.35, e.sp * 0.85, dt);
      else if (e.role === 'KR') moveToward(e, Math.min(K.land, 103), K.ly, e.sp, dt, 30, true);
    }
    separate();
    const b = S.ball;
    if (K.stage === 'fly') {
      b.t += dt;
      const k = Math.min(1, b.t / b.T);
      b.x = U.lerp(b.fx, b.tx, k); b.y = U.lerp(b.fy, b.ty, k);
      b.z = 0.3 + Math.sin(k * Math.PI) * b.peak;
      if (k > 0.85) pose(K.ret, 'reach', 0.4);
      if (k >= 1) {
        if (K.kneel) {
          S.ball = { state: 'held', holder: K.ret, x: K.ret.x, y: K.ret.y, z: 0.6 };
          K.ret.down = 9; K.ret.vx = K.ret.vy = 0; // takes a knee: touchback
          K.stage = 'end'; K.t = 0; S.roll = true; say('TOUCHBACK'); checkpoint({ k: 'poss', team: S.defT, yard: 25 });
        } else beginReturn(K.ret, 'ko');
      }
      return;
    }
    if (K.stage === 'end' && K.t > 1.3 && !K.done) { K.done = true; const D = S.defT; nextUp(() => nextPossession(D, 25), { rest: { poss: D, yard: 25 } }); }
  }
  // the returner has the ball: a live play he (or you) runs back toward the left
  function beginReturn(car, kind) {
    S.phase = 'live'; S.t = 0; S.result = null; S.ret = true; S.clk = true; S.fum = null; S.say = null; hideTell(); S.box0 = JSON.stringify(M.box); S.retKind = kind; S.retFrom = car.x; S.retMan = car;
    S.carrier = car; S.thrown = false; S.caught = null; S.conv = false; S.scramble = false;
    S.play = { type: kind, id: kind };
    S.ball = { state: 'held', holder: car, x: car.x, y: car.y, z: 0.6 };
    pose(car, 'reach', 0.25);
    for (const e of S.ents) { e.engBy = null; e.immune = 0; e.stun = 0; }
    if (!S.userOff) S.ctrl = car;
  }

  // ---------------------------------------------------------------- punts (played live, eleven against eleven)
  // The ball is snapped back to the punter, who steps into the kick. The line, two wings and a man in front of him hold
  // off the rush. A rusher who reaches him first tackles him; one with a hand in the ball's path blocks it.
  const PUNT_AT = 1.47; // seconds from the catch to the kick
  function startPunt() {
    hideBar(); setHint('');
    setSides();
    const kick = S.offT, recv = S.defT, los = S.los;
    S.hurts = []; S.flag = null; S.flagFx = null; S.ret = false; S.result = null; S.carrier = null; S.fum = null;
    const ou = Sim.unit(kick, M), du = Sim.unit(recv, M);
    S.ou = ou; S.du = du;
    const used = new Set([ou.p, du.ret]);
    const take = (...l) => { const p = l.flat().find((q) => q && !used.has(q)) || null; if (p) used.add(p); return p; };
    const E = [], add = (p, sd, role, x, y) => { const e = blankEnt(p, sd, role, x, y); E.push(e); return e; };
    // ---- the punting team
    const P = add(ou.p, 'O', 'P', Math.max(los - 13, -8.2), C); // backed up, he stands just inside the end line
    let ls = null;
    const rest = [ou.te, ou.lb, ou.s, ou.rbs, ou.dl, ou.wrs, ou.cb];
    [0, -2.1, 2.1, -4.2, 4.2].forEach((dy, i) => { const e = add(take(ou.ol[[2, 1, 3, 0, 4][i]], ou.d.OL, ...rest), 'O', dy ? 'OL' : 'LS', los - 0.8, C + dy); if (!dy) ls = e; });
    const gun = [4, FW - 4].map((y) => add(take(ou.cb[1], ou.wrs[2], ou.d.CB, ou.wrs[1], ou.d.S, ou.d.WR), 'O', 'G', los - 0.6, y));
    for (const dy of [-6.3, 6.3]) add(take(ou.te, ou.lb, ou.d.LB, ou.d.TE, ou.rbs, ou.dl), 'O', 'W', los - 1.9, C + dy);
    add(take(ou.s, ou.lb, ou.d.S, ou.rbs, ou.dl), 'O', 'PP', Math.max(los - 5, P.x + 4), C + 1.9);
    // ---- the return team: eight at the line, a man on each gunner, and the return man deep
    const kpw = ou.p ? ou.p.a.kpw : 50;
    const ret = add(du.ret, 'D', 'PR', Math.min(los + 44 + (kpw - 70) * 0.25, 92), C);
    const jam = gun.map((g) => add(take(du.cb, du.d.CB, du.d.S, du.wrs), 'D', 'J', los + 1.3, g.y + (g.y < C ? 0.9 : -0.9)));
    const box = [1.05, -1.05, 3.15, -3.15, 5.25, -5.25, 7.5, -7.5].map((dy, i) => add(i < 4 ? take(du.dl, du.d.DL, du.lb, du.d.LB) : take(du.lb, du.d.LB, du.s, du.d.S, du.te, du.rbs, du.wrs), 'D', 'R', los + 0.9 + (i > 5 ? 0.5 : 0), C + dy));
    // usually two of them drop off to block for the return; now and then everybody comes
    if (U.chance(0.75)) for (const e of box.slice(0, 2)) e.drop = true;
    const lanes = [4, 9.5, 15, 20, C, 33.5, 38.5, 44, 49.5];
    E.filter((e) => e.side === 'O' && e !== P).sort((a, b) => a.y - b.y).forEach((e, i) => { e.lane = lanes[Math.min(i, 8)]; });
    P.lane = C; P.deep = true; E.find((e) => e.role === 'PP').deep = true; // two stay back
    const cut = S.cut;
    lineUp(E); S.fx = [];
    S.phase = 'punt'; S.banner = null; S.qb = null;
    S.ctrl = S.userOff ? null : box[6];
    if (!S.userOff) setHint('CLICK A RUSHER TO CONTROL HIM · GO AROUND THE BLOCKS TO GET TO THE KICK');
    spotBall(los, cut);
    S.punt = { recv, stage: 'set', t: 0, t2: 0, P, ls, gun, jam, box, ret, at: PUNT_AT + U.rand(-0.1, 0.15) };
  }
  const puntRush = () => S.phase === 'punt' && !S.userOff && ['set', 'snap', 'hold'].includes(S.punt.stage);
  function puntUnits(dt) {
    const K = S.punt, P = K.P, b = S.ball, before = K.stage === 'snap' || K.stage === 'hold';
    const spot = K.stage === 'roll' ? { x: b.x, y: b.y } : { x: K.land, y: K.ly };
    const free = (e) => {
      if (e.diveT > 0) { e.diveT -= dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.diveT <= 0) { e.down = 0.9; e.vx = e.vy = 0; } return false; }
      if (e.down > 0) { e.down = Math.max(0, e.down - dt); return false; }
      return true;
    };
    for (const e of S.ents) {
      if (!free(e) || e === P || e === K.ret) continue;
      if (e.engBy) {
        if (K.t2 >= e.engUntil || e.engBy.down) { e.engBy = null; e.immune = K.t2 + 1.2; }
        else { const f = e.side === 'O' ? 0.2 : 0.1; moveToward(e, e.side === 'O' ? e.x + 3 : P.x, e.side === 'O' ? e.y : P.y, e.sp * f, dt, 10); continue; }
      }
      if (e.role === 'G') { // the gunners are gone at the snap
        const j = K.jam[K.gun.indexOf(e)], by = j.x > e.x - 0.3 && j.x < e.x + 2 && Math.abs(j.y - e.y) < 1.6 ? (e.hy < C ? -1 : 1) * 3 : 0; // around the man in his face
        if (before) moveToward(e, e.x + 6, U.clamp(e.y + by + (C - e.y) * 0.05, 1, FW - 1), e.sp, dt, 30);
        else moveToward(e, spot.x - 1.2, spot.y + by + (e.hy < C ? -1.4 : 1.4), e.sp, dt, 30, true);
      } else if (e.role === 'J') {
        const g = K.gun[K.jam.indexOf(e)];
        if (K.t2 < 1.2 && e.x > g.x) moveToward(e, g.x + 0.7, g.y, e.sp, dt, 30); // in his face at the line, then run with him
        else moveToward(e, U.lerp(g.x, K.ret.x, 0.25), U.lerp(g.y, K.ret.y, 0.25), e.sp, dt, 30);
      } else if (e.side === 'O') {
        if (before) {
          // hold the line: step in front of the nearest free rusher
          const back = e.role === 'PP', reach = back ? 5 : 2.1;
          let thr = null, td = 1e9;
          for (const d of K.box) {
            if (d.engBy || d.down > 0 || d.x < e.x - 0.4 || Math.abs(d.y - e.hy) > reach || d.x > e.x + (back ? 6 : 3)) continue;
            const v = Math.hypot(d.x - P.x, d.y - P.y); if (v < td) { td = v; thr = d; }
          }
          if (thr) moveToward(e, Math.min(thr.x - 0.5, e.hx + 0.6), U.clamp(U.lerp(thr.y, P.y, back ? 0.25 : 0.08), e.hy - reach * 0.6, e.hy + reach * 0.6), e.sp * 0.75, dt, 20);
          else moveToward(e, e.hx - (back ? 0 : 0.8), e.hy, 2.5, dt, 14, true);
        } else moveToward(e, e.deep ? spot.x - 22 : spot.x - 2, U.lerp(e.lane, spot.y, 0.45), e.sp * (e.deep ? 0.8 : 1), dt, 30, true);
      } else if (before && e === S.ctrl && !S.autoCtrl && steering()) controlDefender(e, dt);
      else if (before && !e.drop) {
        moveToward(e, P.x + 2.6, C + (e.y - C) * 0.12, e.sp, dt, 28); // for the spot where the ball comes off his foot
        if (dist(e, P) < 4.5) pose(e, 'reach', 0.4);
      } else if (before) moveToward(e, S.los + 7, e.y, e.sp * 0.6, dt, 20, true);
      else moveToward(e, K.land - 11 - (e.drop ? 4 : 0), U.lerp(e.y, K.ly, 0.4), e.sp * 0.9, dt, 28, true); // back to block for the return man
    }
    // blocks: a rusher who runs into a blocker is held up, unless he beats him clean
    const hold = (d, o, lo, hi) => {
      const blk = o.p ? o.p.a.blk || 45 : 45, str = d.p ? d.p.a.str : 60;
      d.engBy = o; d.engUntil = K.t2 + U.rand(lo, hi) * U.clamp((blk + 30) / (str + 30), 0.7, 1.4);
      d.vx *= 0.25; d.vy *= 0.25;
    };
    if (before) for (const d of K.box) {
      if (d.engBy || d.down > 0 || K.t2 < d.immune) continue;
      for (const o of S.ents) {
        if (o.side !== 'O' || o === P || o.role === 'G' || o.down > 0 || (d.beat && d.beat.has(o)) || !touching(d, o, BLK)) continue;
        if (d.x < o.x - 0.35) continue; // already past him
        const p = U.clamp(0.022 + ((d.p ? (d.p.a.str + d.p.a.agi) / 2 : 60) - (o.p ? o.p.a.blk || 45 : 45)) * 0.0012, 0.006, 0.06);
        if (Math.random() < p) { (d.beat = d.beat || new Set()).add(o); d.bump = o.bump = 0.2; o.stun = 0.4; continue; }
        hold(d, o, ...(d === S.ctrl && !S.autoCtrl ? [0.35, 1.1] : [1.1, 2.4])); break; // the man you control works free sooner
      }
    }
    K.gun.forEach((g, i) => { const j = K.jam[i]; if (!g.engBy && !g.jam && !(g.down > 0) && !(j.down > 0) && j.x > g.x - 0.2 && touching(g, j, BLK)) { hold(g, j, 0.3, 0.9); g.jam = true; } });
  }
  // The ball is loose behind the line. The punting team can only fall on it; the others may pick it up and run.
  function puntBlocked(d) {
    const K = S.punt, b = S.ball, P = K.P, box = M.box[P.p && P.p.id];
    if (box) { box.pnt--; box.pny -= K.r.dist; } // it never became a punt
    Sim.st(M, d.p, 'blk');
    swat(d, b); fxDust(b.x, b.y, 4);
    goLive('block');
    S.ball = { state: 'loose', x: b.x, y: b.y, z: Math.max(0.6, b.z), vx: U.rand(-9, -2), vy: U.rand(-5, 5), vz: U.rand(3, 6), spin: 0 };
    S.fum = { car: P, d, side: 'O', x: P.x, t: 0, blk: true };
    say('BLOCKED', '', true);
    savePlay('dead', { type: 'fum', gain: 0, at: Math.max(1, b.x), car: P, tackler: null, playT: 0 }); // closing the app does not undo it
  }
  function goLive(id) {
    S.phase = 'live'; S.t = 0; S.result = null; S.ret = false; S.thrown = false; S.caught = null; S.conv = false; S.scramble = false; S.carrier = null; S.say = null; S.fum = null;
    S.play = { type: id, id };
    for (const e of S.ents) { e.engBy = null; e.immune = 0; e.stun = 0; }
  }
  function puntOver(text, x, sub) {
    const K = S.punt;
    K.stage = 'end'; K.t = 0; K.next = x >= 100 ? 20 : Math.round(U.clamp(100 - x, 1, 99));
    S.clk = text !== 'OUT OF BOUNDS'; S.roll = true;
    say(text, sub || `PUNT OF ${K.r.dist}`); tellStats();
    checkpoint({ k: 'poss', team: K.recv, yard: K.next });
  }
  // the punt went x yards from the line: what the ball really did, not what was planned
  function puntWent(x) {
    const K = S.punt, box = M.box[K.P.p && K.P.p.id], d = Math.round(Math.min(x, 100) - S.los);
    if (box) box.pny += d - K.r.dist;
    K.r.dist = d;
  }
  function updatePunt(dt) {
    const K = S.punt, b = S.ball, ret = K.ret, P = K.P;
    if (K.stage === 'set') {
      walkUp(dt); moveSpotBall(dt);
      if (S.set && S.setT > (S.userOff ? 0.4 : 1.2)) {
        K.stage = 'snap'; K.t = K.t2 = 0; S.clk = true; S.untimed = false; S.off = []; S.box0 = JSON.stringify(M.box); setHint(''); hideTell();
        K.snapT = 0.2 + (K.ls.x - P.x) / 26;
        S.ball = { state: 'snap', x: K.ls.x, y: K.ls.y, z: 0.4 };
      }
      return;
    }
    K.t += dt; K.t2 += dt;
    if (K.stage === 'end') {
      const fr = Math.pow(0.1, dt);
      for (const e of S.ents) { e.vx *= fr; e.vy *= fr; e.x += e.vx * dt; e.y += e.vy * dt; }
      updateLooseBall(dt);
      if (b.state === 'held') { b.x = b.holder.x; b.y = b.holder.y; }
      if (K.t > 1.5 && !K.done) { K.done = true; nextUp(() => nextPossession(K.recv, K.next), { rest: { poss: K.recv, yard: K.next } }); }
      return;
    }
    puntUnits(dt);
    if (K.stage === 'snap') {
      const k = Math.min(1, K.t / K.snapT);
      b.x = U.lerp(K.ls.hx, P.x + 0.4, k); b.y = U.lerp(K.ls.hy, P.y, k); b.z = 0.4 + k * 0.7 + Math.sin(k * Math.PI) * 0.7;
      if (k > 0.7) pose(P, 'reach', 0.2);
      if (k >= 1) { K.stage = 'hold'; K.t = 0; S.ball = { state: 'held', holder: P, x: P.x, y: P.y, z: 0.6 }; }
      return;
    }
    if (K.stage === 'hold') {
      if (K.t > K.at - 0.6) moveToward(P, P.hx + 2.2, C, 4.5, dt, 24, true); // two steps into it
      b.x = P.x + 0.5; b.y = P.y; b.z = 0.6;
      for (const d of K.box) if (!d.engBy && !(d.down > 0) && touching(d, P, HB)) { goLive('punt'); return bringDown('tackle', P, d); } // they got to him with the ball in his hands
      if (K.t < K.at) return;
      const r = K.r = Sim.punt(M, S.offT, K.recv, S.los), fall = S.los + r.dist;
      K.land = Math.min(fall, 106); K.ly = U.clamp(C + U.rand(-10, 10), 6, FW - 6); K.tb = fall >= 100;
      pose(P, 'reach', 0.4);
      K.stage = 'fly'; K.t = 0; K.T = 3.2 + r.dist * 0.022;
      S.ball = { state: 'air', fx: P.x + 0.7, fy: P.y, tx: K.land, ty: K.ly, x: P.x + 0.7, y: P.y, z: 0.6, t: 0, T: K.T, peak: 14, punt: true };
      return;
    }
    if (K.stage === 'fly') {
      b.t += dt;
      const k = Math.min(1, b.t / b.T);
      b.x = U.lerp(b.fx, b.tx, k); b.y = U.lerp(b.fy, b.ty, k);
      b.z = 0.6 + Math.sin(k * Math.PI) * b.peak;
      if (!K.away) {
        if (b.z < 3.6) { for (const d of K.box) if (!d.engBy && !(d.down > 0) && ballContact(d, b)) return puntBlocked(d); return; }
        // it is away: the rush turns around and everybody else runs down the field
        K.away = true; S.ctrl = null;
        for (const e of S.ents) if (e.role !== 'G') { e.engBy = null; e.pose = null; }
        checkpoint({ k: 'poss', team: K.recv, yard: K.tb ? 20 : Math.round(U.clamp(100 - K.land, 1, 99)) });
      }
      if (!(ret.down > 0)) moveToward(ret, K.tb ? Math.min(K.land, 98) : K.land, K.ly + (K.tb ? 2.5 : 0), ret.sp, dt, 30, true);
      if (k > 0.85 && !K.tb && dist(ret, b) < 3) pose(ret, 'reach', 0.4);
      if (k < 1) return;
      K.t = 0;
      if (!K.tb && Math.hypot(ret.x - K.land, ret.y - K.ly) < 1.2) {
        S.ball = { state: 'held', holder: ret, x: ret.x, y: ret.y, z: 0.6 };
        // somebody is right on top of him: fair catch
        if (S.ents.some((e) => e.side === 'O' && !(e.down > 0) && dist(e, ret) < 5.5)) { pose(ret, 'reach', 1.2); return puntOver('FAIR CATCH', ret.x); }
        return beginReturn(ret, 'punt');
      }
      S.ball = { state: 'loose', x: b.x, y: b.y, z: 0.6, vx: U.rand(3, 8), vy: U.rand(-2, 2), vz: 5, spin: 0 }; // nobody under it: it bounces
      K.stage = 'roll';
      return;
    }
    if (K.stage === 'roll') {
      updateLooseBall(dt);
      if (!(ret.down > 0)) moveToward(ret, b.x - 3, b.y + 4, ret.sp * 0.5, dt, 20, true); // he keeps away from it
      if (b.x >= 100) { puntWent(100); return puntOver('TOUCHBACK', 100); }
      if (b.y < 0 || b.y > FW) { puntWent(b.x); return puntOver('OUT OF BOUNDS', b.x); }
      const e = b.z < 1.6 && S.ents.find((q) => q.side === 'O' && !(q.down > 0) && Math.hypot(q.x - b.x, (q.y - b.y) * 0.8) < 0.9);
      if (e) { S.ball = { state: 'held', holder: e, x: e.x, y: e.y, z: 0.3 }; pose(e, 'reach', 0.6); }
      if (e || K.t > 6 || (b.z === 0 && Math.hypot(b.vx, b.vy) < 0.3)) { puntWent(b.x); return puntOver('DOWNED', b.x); }
    }
  }

  // ---------------------------------------------------------------- kicking minigame
  // Field goals and extra points: full units on the field. The snap goes to the holder, the line holds up the
  // rush, and a rusher who gets a hand into the ball's path really blocks it.
  function startKick(type, d, cpu) {
    hideBar(); setHint('');
    if (!cpu) { S.offT = S.user; S.defT = S.opp; S.userOff = true; }
    setSides(type === 'XP');
    const ou = Sim.unit(S.offT, M), du = Sim.unit(S.defT, M);
    S.ou = ou; S.du = du;
    const k = ou.k;
    const spotX = 100 - d + 10, lineX = spotX + 7;
    const E = [];
    const pool = [ou.ol[0], ou.ol[1], ou.ol[2], ou.ol[3], ou.ol[4], ou.te, ...(ou.rbs || []), ...(ou.wrs || [])].filter(Boolean);
    const lineYs = [-4.2, -2.1, 0, 2.1, 4.2];
    let ls = null;
    lineYs.forEach((dy, i) => { const e = blankEnt(pool[i] || null, 'O', dy === 0 ? 'LS' : 'OL', lineX - 0.8, C + dy); E.push(e); if (dy === 0) ls = e; });
    const extra = pool.slice(5);
    [[-6.3, -0.9], [6.3, -0.9], [-7.6, -2.0], [7.6, -2.0]].forEach(([dy, dx], i) => E.push(blankEnt(extra[i] || null, 'O', i < 2 ? 'OL' : 'W', lineX + dx, C + dy)));
    const holder = blankEnt(ou.qb, 'O', 'H', spotX + 0.2, C + 0.5);
    const kent = blankEnt(k, 'O', 'K', spotX - 2.4, C - 1.6);
    E.push(holder, kent);
    const rushers = [...du.dl, ...du.lb, du.cb[0], du.cb[1]].filter(Boolean).slice(0, 9);
    const rys = [-1.05, 1.05, -3.15, 3.15, -5.2, 5.2, -7.3, 7.3, 0];
    rushers.forEach((p, i) => { const e = blankEnt(p, 'D', 'R', lineX + 0.9 + (i >= 6 && i < 8 ? 0.6 : 0), C + rys[i]); e.face = -1; E.push(e); });
    [du.s[0], du.s[1]].filter(Boolean).forEach((p, i) => { const e = blankEnt(p, 'D', 'S', lineX + 9, C + (i ? 5 : -5)); e.face = -1; E.push(e); });
    for (const e of E) if (e.side === 'O') e.face = 1;
    const cut = S.cut;
    lineUp(E); S.fx = []; S.carrier = null; S.ctrl = null; S.ret = false; S.flag = null; S.flagFx = null;
    S.phase = 'kick';
    if (type === 'XP') { S.clk = false; S.pc = 20; }
    if (cut) { S.cam = kickCam({ spotX }); S.camV = 0; }
    spotBall(lineX, cut);
    const kac = k ? k.a.kac : 50;
    const zone = U.clamp(0.3 + (kac - 70) * 0.004 - Math.max(0, d - 25) * 0.0035, 0.06, 0.34);
    S.kick = { type, d, k, kent, holder, ls, spotX, lineX, stage: 'set', t: 0, m: -1, dir: 1, speed: 1.4 + d / 40, zone, stopped: false, max: Sim.maxFG(k) + 4, cpu: !!cpu };
    S.kick.p = type === 'XP' ? Sim.xpProb(k) : Sim.fgProb(d, k);
    if (type === 'FG' && S.iced === iceKey()) iceKicker(S.kick); // the game was closed after the timeout: he is still iced
    S.kick.cpuAt = U.rand(0.3, 0.55);
  }
  const POST = 4.4; // half the distance between the uprights
  const KICK_H = 9.5; // top of the arc
  function kickStop(auto) {
    const K = S.kick;
    if (!K || K.stopped || K.stage !== 'hold' || (K.cpu && !auto)) return;
    K.stopped = true;
    const long = K.d > K.max;
    // the green zone is exactly the width of the posts; the kick goes where the marker stopped
    if (K.cpu) K.m = K.zone * (Math.random() < K.p ? U.rand(-0.85, 0.85) : U.pick([-1, 1]) * U.rand(1.1, 2));
    K.good = false;
    // Aim: how far from the middle the ball is when it reaches the posts. Height: one natural arc that drops lower at the
    // posts the closer the kick is to the end of his range, and out of range it comes down under the bar.
    const L = K.L = 110 - K.spotX, D = U.clamp((K.m / K.zone) * POST, -14, 14);
    K.side = (D * L) / (L + GSK * D);
    const zc = long ? BAR - 0.6 - (K.d - K.max) * 0.45 : Math.min(7.5, BAR + 0.6 + (K.max - K.d) * 0.16);
    K.u0 = 2 / (1 + Math.sqrt(1 - zc / KICK_H)); // where the arc meets the ground (1 = the goal line of posts)
    K.T = 1.15 + L * 0.008; K.u = 0;
    K.stage = 'approach'; K.t = 0;
  }
  function kickUnits(dt) {
    const K = S.kick;
    const bx = K.spotX + (K.stage === 'hold' || K.stage === 'approach' ? 0.3 : 1.2), by = C; // go for the ball while it is on the tee
    for (const e of S.ents) {
      if (e.diveT > 0) { e.diveT -= dt; e.x += e.vx * dt; e.y += e.vy * dt; if (e.diveT <= 0) { e.down = 0.9; e.vx = e.vy = 0; } continue; }
      if (e.down > 0) { e.down -= dt; if (e.down < 0) e.down = 0; continue; }
      if (e.role === 'K' || e.role === 'H') continue;
      if (e.side === 'O') {
        // the line sets and holds its ground; wings kick out to the edge
        const hold = e.role === 'W' ? { x: K.lineX - 2.2, y: e.y < C ? C - 8.6 : C + 8.6 } : { x: K.lineX - 1.4, y: e.y };
        if (!e.home) e.home = hold;
        const thr = S.ents.find((d) => d.side === 'D' && d.role === 'R' && !d.engBy && Math.abs(d.y - e.y) < 2.2 && d.x > e.x - 1 && d.x < e.x + 2.5);
        if (thr) moveToward(e, thr.x - 0.6, U.clamp(thr.y, e.home.y - 0.8, e.home.y + 0.8), e.sp * 0.7, dt, 18);
        else moveToward(e, e.home.x, e.home.y, 2.5, dt, 14, true);
      } else if (e.role === 'R') {
        if (e.engBy) {
          if (K.t2 >= e.engUntil || e.engBy.down) { e.engBy = null; }
          else { moveToward(e, bx, by, e.sp * 0.1, dt, 8); continue; }
        }
        const near = Math.hypot(bx - e.x, by - e.y);
        moveToward(e, bx, by + (e.y - C) * 0.25, e.sp, dt, 24);
        if (near < 3.2) pose(e, 'reach', 0.4);
        // touching a blocker ties him up for a while (blocking vs strength)
        for (const b of S.ents) {
          if (b.side !== 'O' || b.role === 'K' || b.role === 'H' || b.down || e.engBy || K.t2 < (e.free || 0)) continue;
          if (!touching(e, b, BLK)) continue;
          const blk = b.p ? b.p.a.blk : 45, str = e.p ? e.p.a.str : 60;
          e.engBy = b; e.engUntil = K.t2 + U.rand(1.1, 2.6) * U.clamp((blk + 30) / (str + 30), 0.7, 1.4);
          e.free = K.t2 + 99;
          break;
        }
      } else moveToward(e, K.lineX + 6, e.y, 2, dt, 10);
    }
    separate();
  }
  // The ball in flight. It is good only if it goes over the bar between the uprights; it can also hit them.
  function flyKick(dt) {
    const K = S.kick, b = S.ball;
    K.u += dt / K.T;
    b.x = K.spotX + K.L * K.u; b.y = C + K.side * K.u;
    b.z = Math.max(0, 0.2 + 4 * KICK_H * (K.u / K.u0) * (1 - K.u / K.u0));
    b.spin += dt * 12;
    const over = () => { K.over = true; K.stage = 'done'; K.t = 0; };
    const loose = (vx, vy, vz) => { S.ball = { state: 'loose', x: b.x, y: b.y, z: b.z, vx, vy, vz, spin: 0 }; };
    if (!K.over && b.x >= goalX(110, b.y)) {
      const dy = b.y - C, a = Math.abs(dy), out = Math.sign(dy) || 1;
      over();
      K.good = a < POST && b.z > BAR;
      if (Math.abs(a - POST) < 0.22 && b.z > BAR && b.z < UP) { fxPop(b.x, b.y, b.z); K.behind = K.good; loose(K.good ? 7 : -5, out * (K.good ? -4 : 5), 1); }
      else if (a < POST + 0.2 && Math.abs(b.z - BAR) < 0.25) { fxPop(b.x, b.y, b.z); K.behind = K.good; loose(K.good ? 5 : -6, 0, K.good ? 4 : 2); }
      else K.behind = true;
      return;
    }
    if (K.u >= K.u0) { if (!K.over) over(); b.z = 0; loose((K.L / K.T) * 0.55, (K.side / K.T) * 0.55, -9); }
  }
  // Before the kick the picture shows the whole kick if it fits: the kicker on one side, the posts on the other
  const kickCam = (K) => { const h = W / 2 / SX; return U.clamp(Math.min(K.spotX + h - 5, 114.5 - h), 8, 104); };
  function updateKick(dt) {
    const K = S.kick;
    K.t += dt;
    if (K.stage === 'set') {
      walkUp(dt); moveSpotBall(dt);
      if (K.wait > 0) {
        // iced: he walks away from the spot, then comes back and lines it up again
        K.wait -= dt;
        if (S.set) { const e = K.kent, back = K.wait > 1.4; moveToward(e, e.hx - (back ? 3.5 : 0), e.hy - (back ? 2.5 : 0), 3.6, dt, 14, true); e.face = back ? -1 : 1; if (K.wait <= 0) { e.x = e.hx; e.y = e.hy; e.vx = e.vy = 0; e.face = 1; } }
        return;
      }
      if (!K.cpu && S.set && S.setT > 0.3) { cpuIce(); if (K.wait > 0) return; }
      // their snap comes a moment later when you still have a timeout to ice him with
      if (S.set && S.setT > (K.cpu && canIce(S.user) && M.to[S.user] > 0 ? 2.2 : 0.6)) {
        S.clk = K.type === 'FG'; S.off = [];
        K.stage = 'snap'; K.t = 0; K.t2 = 0; S.ball = { state: 'snap', x: K.ls.x, y: K.ls.y, z: 0.4 };
        // once in a while a rusher times the snap perfectly and shoots a gap nobody picks up
        if (Math.random() < 0.03) { const r = U.pick(S.ents.filter((e) => e.role === 'R' && Math.abs(e.y - C) < 4)); if (r) { r.free = 99; r.sp *= 1.08; } }
      }
      return;
    }
    K.t2 += dt;
    kickUnits(dt);
    const b = S.ball;
    // the rush gets home before the kick is away: it is smothered, however long the kicker waits
    if (K.stage === 'hold' || K.stage === 'approach') {
      const e = S.ents.find((q) => q.side === 'D' && !q.down && !q.engBy && (touching(q, K.holder, HB) || Math.hypot(q.x - K.spotX, q.y - C) < 1));
      if (e) {
        K.blocked = true; K.good = false; K.stopped = true; Sim.st(M, e.p, 'blk');
        pose(e, 'reach', 0.6);
        K.holder.down = 9;
        S.ball = { state: 'loose', x: K.spotX, y: C, z: 0.4, vx: U.rand(-7, -3), vy: U.rand(-4, 4), vz: U.rand(2, 4), spin: 0 };
        K.stage = 'done'; K.t = 0;
        return;
      }
    }
    if (K.stage === 'snap') {
      const k = Math.min(1, K.t / 0.32);
      b.x = U.lerp(K.ls.x, K.spotX + 0.1, k); b.y = U.lerp(K.ls.y, C, k); b.z = 0.4 + Math.sin(k * Math.PI) * 0.6;
      if (k >= 1) { K.stage = 'hold'; K.t = 0; S.ball = { state: 'tee', x: K.spotX, y: C, z: 0 }; }
      return;
    }
    if (K.stage === 'hold') {
      if (K.cpu) { if (K.t > K.cpuAt) kickStop(true); return; }
      K.m += K.dir * K.speed * dt;
      if (K.m > 1) { K.m = 1; K.dir = -1; } else if (K.m < -1) { K.m = -1; K.dir = 1; }
      return;
    }
    if (K.stage === 'approach') {
      moveToward(K.kent, K.spotX - 0.5, C - 0.3, 7, dt, 60);
      if (K.t > 0.24) {
        pose(K.kent, 'reach', 0.3);
        K.stage = 'fly'; K.t = 0;
        K.fx = K.spotX; K.fy = C;
        S.ball = { state: 'kick', x: K.spotX, y: C, z: 0.2, spin: 0 };
      }
      return;
    }
    if (K.stage === 'fly') {
      flyKick(dt);
      if (K.stage !== 'fly') return;
      // a rusher whose hands are in the ball's path blocks it
      for (const e of S.ents) {
        if (e.side !== 'D' || e.down > 0) continue;
        if (ballContact(e, b)) {
          K.blocked = true; K.good = false; Sim.st(M, e.p, 'blk');
          swat(e, b);
          S.ball = { state: 'loose', x: b.x, y: b.y, z: b.z, vx: U.rand(-6, -2), vy: U.rand(-4, 4), vz: U.rand(3, 6), spin: 0 };
          K.stage = 'done'; K.t = 0;
          return;
        }
      }
      return;
    }
    if (K.stage === 'done') {
      if (K.good || K.type === 'XP') S.clk = false; else S.roll = true; // a miss does not stop the clock
      if (b.state === 'kick') flyKick(dt); // it keeps going after the posts
      if (!K.said) { K.said = true; if (K.good) for (const r of S.refs) pose(r, 'reach', 1.4); const n = K.type === 'XP' ? 'EXTRA POINT' : `${K.d} YARD FIELD GOAL`; say(K.blocked ? 'BLOCKED' : K.good ? 'GOOD' : 'NO GOOD', n, true);
        const kp = K.k;
        if (K.type === 'XP') { Sim.st(M, kp, 'xpa'); if (K.good) Sim.st(M, kp, 'xpm'); }
        else { Sim.st(M, kp, 'fga'); if (K.good) { Sim.st(M, kp, 'fgm'); Sim.stMax(M, kp, 'fglng', K.d); } }
        tellStats();
        checkpoint({ k: 'kicked', type: K.type, good: K.good, d: K.d });
      }
      updateLooseBall(dt);
      if (K.t > 1.6 && !K.done) {
        K.done = true;
        kickCounts({ type: K.type, good: K.good, d: K.d });
      }
    }
  }
  function kickCounts({ type, good, d }) {
    const kOff = S.offT, kDef = S.defT, next = U.clamp(100 - (S.los - 7), 20, 99);
    if (good) Sim.addScore(M, kOff, type === 'XP' ? 1 : 3, type === 'XP' ? 'XP' : `${Sim.nm(M.units[kOff].k)} ${d} yd field goal`);
    if (good || type === 'XP') kickoffTo(kDef); else nextUp(() => nextPossession(kDef, next), { rest: { poss: kDef, yard: next } });
  }

  // ---------------------------------------------------------------- input
  function onKey(e) {
    if (RP && !(active && S.paused && !RP.view)) return replayKey(e);
    if (!active) return;
    const k = e.key.toLowerCase();
    // while the menu is closed, no button or dropdown may swallow game keys
    const ae = document.activeElement;
    if (!S.paused && ae && ae !== document.body && /^(BUTTON|SELECT|INPUT)$/.test(ae.tagName)) ae.blur();
    keys[k] = true;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) e.preventDefault();
    if (k === 'escape') { togglePause(); return; }
    if (k === 't' && !e.repeat && canTimeout(S.user)) { callTimeout(S.user); return; }
    if (k === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey) { Full.toggle(); return; }
    if (S.paused) return;
    if (S.phase === 'presnap') {
      if (S.userOff) {
        if (k === 'a' && !e.repeat) return audible();
        if (S.aud) {
          const n = parseInt(k, 10), T = ['form', 'run', 'pass'];
          if (n >= 1 && n <= 9) return audPick(audList()[n - 1]);
          if (k === 'arrowleft' || k === 'arrowright') return audible(T[(T.indexOf(S.aud) + (k === 'arrowright' ? 1 : 2)) % 3]);
        }
        if (k === '1' || k === 'r') return selectType('run');
        if (k === '2') return selectType('pass');
        if (k === 'p') return clickAct('punt');
        if (k === 'k') return clickAct('fg');
        if (k === 'n') return clickAct('kneel');
        if (k === 'x') return clickAct('spike');
        if ((k === ' ' || k === 'enter') && S.call) return snap();
      } else {
        const n = parseInt(k, 10);
        if (n >= 1 && n <= DEF_CALLS.length) return defSnap(DEF_CALLS[n - 1].id);
        if (k === 'tab') return cycleDefender();
        if (k === ' ' || k === 'enter') return defGo();
      }
      return;
    }
    if (S.phase === 'flag') { if (k === '1') clickAct('accept'); else if (k === '2') clickAct('decline'); return; }
    if (S.phase === 'kickoff') { if (k === '1') clickAct('deep'); else if (k === '2') clickAct('onside'); else if (k === ' ' || k === 'tab') { if (onsideLive()) switchOnside(); } return; }
    if (S.phase === 'choice') { if (k === '1') clickAct('xp'); else if (k === '2') clickAct('two'); return; }
    if (S.phase === 'overlay' || S.phase === 'final') {
      const map = { 1: ['xp'], 2: ['two'], enter: ['go', 'kick'], ' ': ['go', 'kick'] };
      for (const a of map[k] || []) if (clickAct(a)) { e.preventDefault(); return; }
    }
    if (S.phase === 'kick' && (k === ' ' || k === 'enter')) { kickStop(); return; }
    if (S.phase === 'kick') return;
    if (S.phase === 'punt') { if (puntRush() && (k === ' ' || k === 'tab')) switchDefender(); return; }
    if (S.phase === 'live' && k === 'q' && S.userOff && !S.thrown && S.play && S.play.type === 'pass') { switchPass(); return; }
    if (S.phase === 'live') {
      if (S.ret ? (!S.userOff && k === ' ') : (S.userOff && k === ' ')) juke();
      else if (!S.ret && !S.userOff && (k === ' ' || k === 'tab')) switchDefender();
    }
  }
  function clickAct(a) {
    const b = document.querySelector(`#gameWrap [data-act="${a}"]`);
    if (b && !b.disabled) { b.click(); return true; }
    return false;
  }

  function onPtrDown(e) {
    if (RP && (RP.view || !S.paused)) { if (RP.view) replayToggle(); else if (RP.age > 0.6) endReplay(); return; }
    if (!active || S.paused) return;
    if (e.pointerType === 'touch' && !touchUI) { touchUI = true; layout(); }
    if (ptr.down) return; // a second finger never takes over the first
    ptr.id = e.pointerId; ptr.touch = e.pointerType === 'touch';
    const p = canvasPos(e);
    hideTip();
    if (e.button === 2) {
      if (S.phase === 'live' && S.userOff && !S.thrown && S.play && S.play.type === 'pass') switchPass();
      return;
    }
    ptr.down = true; ptr.x = ptr.sx = p.x; ptr.y = ptr.sy = p.y; ptr.t0 = performance.now(); ptr.moved = 0;
    if (S.phase === 'kick') { kickStop(); return; }
    if ((S.phase === 'presnap' || (S.phase === 'punt' && S.punt.stage === 'set')) && !S.userOff) {
      const wx = worldX(p.x), wy = worldY(p.y);
      let best = null, bd = 3.5;
      for (const d of S.ents) { if (d.side !== 'D' || (S.phase === 'punt' && d.role !== 'R')) continue; const dd = Math.hypot(d.x - wx, (d.y - wy) * 0.8); if (dd < bd) { bd = dd; best = d; } }
      if (best) { S.ctrl = best; if (S.phase === 'presnap') S.ctrlRole = best.role; }
      if (ptr.touch) { const h = hoverEnt(p, 16); if (h) showTip(h, p); }
      return;
    }
    if (S.phase === 'presnap' && ptr.touch) { const h = hoverEnt(p, 16); if (h) showTip(h, p); return; }
    if (S.phase === 'live' && S.userOff && S.play.type === 'pass' && !S.thrown && !S.carrier && S.ball && S.ball.state === 'held' && !(ptr.touch && S.qbRun)) {
      S.aiming = true;
    }
  }
  function onPtrMove(e) {
    if (!active) return;
    if (ptr.down && e.pointerId !== ptr.id) return;
    if (e.pointerType !== 'touch' && (e.target === cv || ptr.down)) { const hp = canvasPos(e); ptr.hx = hp.x; ptr.hy = hp.y; ptr.over = true; }
    if (!ptr.down) {
      if (e.pointerType === 'touch') return;
      if (e.target !== cv || S.paused || !['presnap', 'live', 'dead', 'punt', 'kick', 'kickoff'].includes(S.phase)) { hideTip(); return; }
      const p = canvasPos(e);
      const h = hoverEnt(p);
      if (h) showTip(h, p); else hideTip();
      return;
    }
    const p = canvasPos(e);
    if (S.phase !== 'presnap') hideTip();
    ptr.moved += Math.hypot(p.x - ptr.x, p.y - ptr.y);
    ptr.x = p.x; ptr.y = p.y;
  }
  function onPtrUp(e) {
    if (!ptr.down || (e && e.pointerId !== ptr.id)) return;
    if (!active) { ptr.down = false; return; }
    ptr.down = false;
    if (myQB() && performance.now() - ptr.t0 < 250 && ptr.moved < 8) { // a quick tap switches between lob and bullet
      S.aiming = false; S.timeScale = 1;
      return switchPass();
    }
    if (S.aiming) {
      if (S.phase === 'live' && !S.thrown && !S.carrier) throwBall();
      S.aiming = false; S.timeScale = 1;
      return;
    }
    if (S.phase === 'live' && (S.ret ? !S.userOff : S.userOff) && S.carrier && performance.now() - ptr.t0 < 200 && ptr.moved < 8) juke();
  }

  // ---------------------------------------------------------------- in-game menu (Esc / MENU button)
  let menuTab = 'game';
  function togglePause() {
    if (!active || S.phase === 'final') return;
    const pm = document.getElementById('pauseMenu');
    if (S.paused) { S.paused = false; pm.classList.add('hidden'); pm.innerHTML = ''; return; }
    S.paused = true;
    menuTab = 'game';
    ptr.down = false; S.aiming = false;
    for (const k in keys) keys[k] = false;
    hideTip();
    renderMenu();
    pm.classList.remove('hidden');
  }
  function renderMenu() {
    const pm = document.getElementById('pauseMenu');
    const tabs = [['game', 'GAME'], ['stats', 'PLAYER STATS'], ['replays', 'REPLAYS'], ['settings', 'SETTINGS'], ['controls', 'CONTROLS']];
    let body = '';
    if (menuTab === 'stats') body = statsHTML();
    else if (menuTab === 'settings') body = settingsHTML();
    else if (menuTab === 'controls') body = controlsHTML();
    else if (menuTab === 'replays') body = clipsHTML(Replays.list((m) => m.g === gameKey()), 'Touchdowns, interceptions and huge gains from this game show up here.');
    else body = gameHTML();
    pm.innerHTML = `<div class="ov-box gm-menu"><div class="ov-title">MENU</div>${scoreHTML()}
      <div class="gm-tabs">${tabs.map(([k, n]) => `<button class="${menuTab === k ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
      <div class="gm-body">${body}</div>
      <div class="gm-foot"><button class="btn go big" data-act="resume">RESUME${touchUI ? '' : ' [ESC]'}</button>
      <button class="btn alt" data-act="full">${Full.on() ? 'EXIT FULL SCREEN' : 'FULL SCREEN'}</button>
      <button class="btn alt" data-act="exit" ${between() ? '' : 'disabled'}>${between() ? 'SAVE & EXIT' : 'EXIT AFTER THE PLAY'}</button>
      <button class="btn alt" data-act="simrest">SIM REST OF GAME</button></div></div>`;
    pm.querySelectorAll('[data-tab]').forEach((b) => { b.onmousedown = (ev) => ev.preventDefault(); b.onclick = (ev) => { ev.stopPropagation(); menuTab = b.dataset.tab; renderMenu(); }; });
    pm.querySelectorAll('[data-clip]').forEach((b) => { b.onclick = (ev) => { ev.stopPropagation(); clipAct(b, renderMenu, () => {}); }; });
    bindActs(pm, {
      resume: () => togglePause(),
      full: () => Full.toggle(),
      exit: () => exitGame(),
      simrest: () => { S.paused = false; pm.classList.add('hidden'); pm.innerHTML = ''; hideBar(); simRest(); },
    });
    pm.querySelectorAll('[data-set]').forEach((el) => {
      el.onchange = () => {
        const st = League.state.settings;
        st[el.dataset.set] = el.value;
        el.blur();
        if (el.dataset.set === 'aim') S.slingshot = el.value === 'sling';
        if (el.dataset.set === 'defense') S.defMode = el.value;
        if (el.dataset.set === 'sides' && S.phase === 'presnap') S.dir = dirFor(S.offT);
        League.save();
        renderMenu();
      };
    });
  }
  function gameHTML() {
    const q = (tid) => (M.qs[tid] || []);
    const n = Math.max(4, q(S.user).length);
    const row = (tid) => `<tr><td>${U.esc(League.team(tid).name)}</td>${Array.from({ length: n }, (_, i) => `<td class="num">${q(tid)[i] || 0}</td>`).join('')}<td class="num gold"><b>${M.score[tid]}</b></td></tr>`;
    const tot = (tid) => {
      let py = 0, ry = 0, tos = 0;
      for (const pid in M.box) { if (side(pid) !== tid) continue; const b = M.box[pid]; py += b.py || 0; ry += b.ry || 0; tos += b.pint || 0; }
      return { py, ry, tos };
    };
    const a = tot(S.user), b = tot(S.opp);
    const situation = S.phase === 'presnap' || S.phase === 'live' || S.phase === 'dead'
      ? `${S.userOff ? 'You have the ball' : 'You are on defense'} · ${S.conv ? '2-point try' : U.ordinal(S.down) + ' & ' + (S.los + S.togo >= 100 ? 'goal' : S.togo)}` : '';
    return `<p class="muted">${situation}</p>
      <table class="tbl"><tr><th>TEAM</th>${Array.from({ length: n }, (_, i) => `<th class="num">${i < 4 ? 'Q' + (i + 1) : 'OT'}</th>`).join('')}<th class="num">T</th></tr>${row(S.opp)}${row(S.user)}</table>
      <table class="tbl" style="margin-top:10px"><tr><th></th><th class="num">${U.esc(S.ut.abbr)}</th><th class="num">${U.esc(S.ot.abbr)}</th></tr>
        <tr><td>Passing yards</td><td class="num">${a.py}</td><td class="num">${b.py}</td></tr>
        <tr><td>Rushing yards</td><td class="num">${a.ry}</td><td class="num">${b.ry}</td></tr>
        <tr><td>Total yards</td><td class="num">${a.py + a.ry}</td><td class="num">${b.py + b.ry}</td></tr>
        <tr><td>Interceptions thrown</td><td class="num">${a.tos}</td><td class="num">${b.tos}</td></tr>
        <tr><td>Penalties (yards)</td><td class="num">${M.pen[S.user].n} (${M.pen[S.user].y})</td><td class="num">${M.pen[S.opp].n} (${M.pen[S.opp].y})</td></tr></table>${hurtList()}`;
  }
  function hurtList() {
    const out = Object.keys(M.inj).filter((id) => !(M.inj[id].back <= M.pl)).map((id) => ({ p: League.player(id), h: M.inj[id] })).filter((x) => x.p);
    if (!out.length) return '';
    return `<h3>INJURIES</h3><table class="tbl">${out.map(({ p, h }) => `<tr class="${p.team === League.state.user ? 'me' : ''}"><td>${U.esc(League.team(side(p.id) === null ? p.team : side(p.id)).abbr)}</td><td>${p.pos} ${U.esc(p.fn[0] + '. ' + p.ln)}</td><td>${hurtTxt(h)}</td></tr>`).join('')}</table>`;
  }
  // which side of this game a player is on
  const sideCache = {};
  function side(pid) {
    if (sideCache[pid] !== undefined && sideCache._g === M) return sideCache[pid];
    if (sideCache._g !== M) { for (const k in sideCache) delete sideCache[k]; sideCache._g = M; }
    let r = null;
    for (const tid of [S.user, S.opp]) {
      const d = League.depth(tid);
      for (const pos in d) if (d[pos].some((p) => String(p.id) === String(pid))) r = tid;
    }
    return (sideCache[pid] = r);
  }
  function statsHTML() {
    const teamTbl = (tid) => {
      const rows = [];
      for (const pid in M.box) {
        if (side(pid) !== tid) continue;
        const p = League.player(pid), b = M.box[pid];
        if (!p) continue;
        const parts = [];
        if (b.pa) parts.push(`${b.pc || 0}/${b.pa} ${b.py || 0} yds${b.ptd ? ', ' + b.ptd + ' TD' : ''}${b.pint ? ', ' + b.pint + ' INT' : ''}`);
        if (b.ra) parts.push(`${b.ra} car ${b.ry || 0} yds${b.rtd ? ', ' + b.rtd + ' TD' : ''}`);
        if (b.rec || b.tgt) parts.push(`${b.rec || 0} rec ${b.rcy || 0} yds${b.rctd ? ', ' + b.rctd + ' TD' : ''}`);
        if (b.tkl || b.sck || b.dint || b.pd) parts.push(`${b.tkl || 0} tkl${b.sck ? ', ' + b.sck + ' sck' : ''}${b.dint ? ', ' + b.dint + ' INT' : ''}${b.pd ? ', ' + b.pd + ' PD' : ''}`);
        if (b.fga || b.xpa) parts.push(`FG ${b.fgm || 0}/${b.fga || 0}, XP ${b.xpm || 0}/${b.xpa || 0}`);
        if (b.kr) parts.push(`${b.kr} kick ret ${b.kry || 0} yds${b.krtd ? ', ' + b.krtd + ' TD' : ''}`);
        if (b.pr) parts.push(`${b.pr} punt ret ${b.pry || 0} yds${b.prtd ? ', ' + b.prtd + ' TD' : ''}`);
        if (b.pnt) parts.push(`${b.pnt} punts, ${(b.pny / b.pnt).toFixed(1)} avg`);
        if (!parts.length) continue;
        const w = (b.py || 0) + (b.ry || 0) + (b.rcy || 0) + ((b.tkl || 0) + (b.sck || 0) * 3 + (b.dint || 0) * 5) * 8;
        rows.push({ w, html: `<tr class="${p.team === League.state.user ? 'me' : ''}"><td>#${p.num} ${U.esc(p.fn[0] + '. ' + p.ln)}</td><td>${p.pos}</td><td class="stars">${'★'.repeat(Math.floor(League.stars(p.ovr)))}</td><td>${parts.join(' · ')}</td></tr>` });
      }
      rows.sort((a, b) => b.w - a.w);
      const t = League.team(tid);
      return `<h3 style="color:${t.c1 === '#000000' ? '#fff' : ''}">${U.esc(t.name.toUpperCase())}</h3><table class="tbl">${rows.map((r) => r.html).join('') || '<tr><td class="muted">No stats yet.</td></tr>'}</table>`;
    };
    return teamTbl(S.user) + teamTbl(S.opp);
  }
  function settingsHTML() {
    const st = League.state.settings;
    const sel = (key, cur, opts) => `<select data-set="${key}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    return `<div class="gm-settings">
      <label>Game speed ${sel('gameSpeed', st.gameSpeed || 'normal', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])}</label>
      <label>Passing controls ${sel('aim', st.aim || 'sling', [['sling', 'Slingshot (pull back)'], ['direct', 'Direct (drag to target)']])}</label>
      <label>Movement ${sel('move', st.move || 'keys', [['keys', 'Arrow keys / WASD'], ['mouse', 'Follow the mouse']])}</label>
      <label>Instant replays ${sel('replays', st.replays || 'on', [['on', 'Show after big plays'], ['off', 'Off (still kept to watch later)']])}</label>
      <label>Default pass ${sel('passType', st.passType || 'lob', [['lob', 'Lob'], ['bullet', 'Bullet']])}</label>
      <label>Field direction ${sel('sides', st.sides || 'switch', [['switch', 'Switch ends every quarter'], ['fixed', 'I always go right']])}</label>
      <label>Player labels ${sel('labels', st.labels === 'all' || st.labels === 'off' ? st.labels : 'presnap', [['presnap', 'Numbers + stars before the snap'], ['all', 'Numbers during plays too'], ['off', 'Off']])}</label>
      <label>Defense ${sel('defense', st.defense || 'play', [['play', 'Play defense'], ['sim', 'Simulate opponent drives']])}</label>
      <p class="muted">Difficulty (${U.esc(st.diff || 'normal')}) and quarter length (${st.qlen} min) apply from the next game; change them on the main Settings page.</p></div>`;
  }
  function touchHelp() {
    return `<b>OFFENSE:</b> tap RUN or PASS, then SNAP.<br>
      <b>PASS:</b> ${S.slingshot ? 'touch the field and pull BACK like a slingshot, let go to throw' : 'touch and drag to the target, let go to throw'}. Throws are lobs. Tap the screen or the LOB button to switch to a bullet. Aim behind the QB and let go to tuck the ball and run. SCRAMBLE lets you move the QB and still throw.<br>
      <b>RUNNING AND RETURNS:</b> he runs forward by himself. Drag a thumb anywhere on the field to steer. Tap or press JUKE to juke.<br>
      <b>DEFENSE:</b> tap a defender to control him, pick MAN, ZONE or BLITZ to see everyone's job, then READY. Drag to move, SWITCH to change to the nearest man.<br>
      <b>TIMEOUTS:</b> three each half. Tap TIMEOUT between plays while the clock is running to stop it.<br>
      <b>KNEEL AND SPIKE:</b> KNEEL shows up when you can run out the clock with a lead or at the end of a half. SPIKE shows up when the clock is running late and you need to stop it.<br>
      <b>KICKS:</b> tap when the marker is in the green.<br>
      <b>ONSIDE KICK:</b> offered when you kick off while behind in the second half. The ball must cross the yellow line before your team can touch it. Drag to steer your man, SWITCH to change.<br>
      <b>PLAYERS:</b> tap anyone before the snap to see who he is.<br>
      <b>ENDS:</b> teams switch ends every quarter. The arrow on the scoreboard shows which way the offense is going.<br>`;
  }
  function controlsHTML() {
    if (touchUI) return `<div class="ov-help">${touchHelp()}</div>`;
    return `<div class="ov-help">
      <b>BEFORE THE SNAP (OFFENSE):</b> RUN [1] or PASS [2] · P punt · K field goal · SPACE / ENTER snaps.<br>
      <b>PASSING:</b> ${S.slingshot ? 'press anywhere and pull BACK like a slingshot, release to throw' : 'press and drag to the target, release to throw'}. Throws are high <b>LOBS</b>; click once, press <b>Q</b> or use the LOB button to switch to a flat <b>BULLET</b>. Only a player the ball actually reaches can catch it, tip it or pick it off. Arrow keys / WASD scramble.<br>
      <b>SCRAMBLE:</b> aim behind the QB and release: he tucks the ball and becomes a runner.<br>
      <b>RUNNING:</b> ↑/↓ or W/S (or hold the mouse above/below the runner; with <i>Movement: Follow the mouse</i> he runs toward the pointer) to steer · ← to slow / cut back (→ when you are going left) · SPACE or a quick tap to juke.<br>
      <b>DEFENSE:</b> click a defender or press TAB to pick who you control, then MAN / ZONE / BLITZ (1/2/3) to see the jobs (red = rush, orange = man, blue = zone, yellow = yours) and SPACE when ready. Move with arrows / WASD or hold the mouse. SPACE switches to the defender nearest the ball. After an interception you run it back the other way.<br>
      <b>CONTACT:</b> every player's shadow is his contact area — a tackle or block happens when shadows touch.<br>
      <b>PLAYERS:</b> hover over any player to see who he is, his stars and his stats this game.<br>
      <b>TIMEOUTS:</b> three each half. Press T between plays while the clock is running to stop it.<br>
      <b>KNEEL [N] AND SPIKE [X]:</b> KNEEL shows up when you can run out the clock with a lead or at the end of a half. SPIKE shows up when the clock is running late and you need to stop it.<br>
      <b>KICKS:</b> click / SPACE when the marker is in the green. On kickoffs and punts you control your return man once he has the ball. When they punt, click a rusher (or SPACE to switch) and go for the block.<br>
      <b>ONSIDE KICK [2]:</b> offered when you kick off while behind in the second half. The ball must cross the yellow line before your team can touch it. Steer your man to it; SPACE switches men.<br>
      <b>ENDS:</b> teams switch ends every quarter (change it under Settings). The arrow on the scoreboard shows which way the offense is going.<br>
      <b>ESC</b> opens this menu · <b>F</b> full screen.</div>`;
  }

  // ---------------------------------------------------------------- hover card
  function hoverEnt(p, reach = 9) {
    if (!S || !S.ents) return null;
    let best = null, bd = reach;
    for (const e of S.ents) {
      if (!e.p) continue;
      const d = Math.hypot(sxOf(e.x) - p.x, (syOf(e.y) - 7 - p.y) * 0.7);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function hideTip() { const t = document.getElementById('playerTip'); if (t) t.classList.add('hidden'); }
  function showTip(e, p) {
    const t = document.getElementById('playerTip');
    if (!t) return;
    const pl = e.p, b = M.box[pl.id] || {};
    const team = League.team(side(pl.id) !== null ? side(pl.id) : (e.user ? S.user : S.opp));
    const bits = [];
    if (b.pa) bits.push(`${b.pc || 0}/${b.pa}, ${b.py || 0} yds`);
    if (b.ra) bits.push(`${b.ra} car, ${b.ry || 0} yds`);
    if (b.rec || b.tgt) bits.push(`${b.rec || 0} rec, ${b.rcy || 0} yds`);
    if (b.tkl || b.sck || b.dint) bits.push(`${b.tkl || 0} tkl${b.sck ? ', ' + b.sck + ' sck' : ''}${b.dint ? ', ' + b.dint + ' INT' : ''}`);
    const stars = League.stars(pl.ovr);
    t.innerHTML = `<img src="${Sprites.portraitURL(pl)}"><div><div class="pt-n">#${pl.num} ${U.esc(pl.fn)} ${U.esc(pl.ln)}</div>
      <div class="pt-m" style="color:${team.c1 && U.luminance(team.c1) > 0.15 ? team.c1 : '#ccc'}">${pl.pos} · ${U.esc(team.abbr)} · OVR ${pl.ovr}</div>
      <div class="pt-s">${'★'.repeat(Math.floor(stars))}${stars % 1 ? '½' : ''}</div>
      <div class="pt-g">${bits.join(' · ') || 'No stats yet this game'}</div>
      <div class="pt-e">STAMINA <i style="width:${Math.round(e.en * 100)}%;background:${e.en > 0.6 ? '#4cd964' : e.en > 0.3 ? '#ffd23f' : '#ff5a5a'}"></i></div></div>`;
    const left = (p.x / W) * 100, top = (p.y / H) * 100 * (cv.clientHeight / (cv.parentElement.clientHeight || 1));
    t.style.left = left > 60 ? '' : `calc(${left}% + 14px)`;
    t.style.right = left > 60 ? `calc(${100 - left}% + 14px)` : '';
    t.style.top = `calc(${Math.min(top, 70)}% + 6px)`;
    t.classList.remove('hidden');
  }

  // ---------------------------------------------------------------- overlay helpers
  function showOverlay(html, handlers) {
    overlay.innerHTML = `<div class="ov-box">${forTouch(html)}</div>`;
    setHint('');
    overlay.classList.remove('hidden');
    hideBar();
    bindActs(overlay, handlers);
  }
  function hideOverlay() { overlay.classList.add('hidden'); overlay.innerHTML = ''; }
  function showBar(html, handlers) {
    const bar = document.getElementById('playBar');
    bar.innerHTML = forTouch(html);
    bar.classList.remove('hidden');
    bindActs(bar, handlers);
  }
  function hideBar() { const bar = document.getElementById('playBar'); bar.classList.add('hidden'); bar.innerHTML = ''; }
  function bindActs(root, handlers) {
    root.querySelectorAll('[data-act]').forEach((b) => {
      const fn = handlers[b.dataset.act];
      if (fn) {
        b.onmousedown = (ev) => ev.preventDefault();
        b.onclick = (ev) => { ev.stopPropagation(); b.blur(); fn(); };
      }
    });
  }
  function setHint(t) { if (hintEl) hintEl.textContent = t; }

  // ---------------------------------------------------------------- replays
  // While a play runs, the place, pose and ball are written down FPS times a second (film). A touchdown, an
  // interception or a huge gain is cut into a clip, shown right away and kept in the replay library. Playing a clip
  // draws those same positions with the same code as the game itself, so a replay always shows what really happened.
  const FPS = 30, HUGE = 25, HUGE_RET = 40;
  const PH = ['live', 'dead', 'punt', 'kickoff'], BS = ['none', 'held', 'air', 'loose', 'tip', 'tee', 'kick', 'snap', 'spot', 'dead'];
  const BIT = { face: 1, down: 2, reach: 4, kneel: 8, juke: 16, dive: 32, stun: 64, bump: 128, opR: 256, opL: 512, hurt: 1024, twist: 2048, held: 4096, move: 8192 };
  let REC = null, RP = null;

  const rolling = () => S.phase === 'live' || S.phase === 'dead' || (S.phase === 'punt' && S.punt.stage !== 'set') || (S.phase === 'kickoff' && ['run', 'fly', 'loose', 'end'].includes(S.ko.stage));
  function film(dt) {
    if (!rolling()) { if (REC) REC.done = true; return; }
    if (!REC || REC.done) REC = { n: 0, acc: 1, men: [], ix: new Map(), ph: [], ret: [], ball: [[], [], [], [], [], [], []], fx: [], flag: null, keys: [], los: S.los, togo: S.togo, dir: S.dir, q: M.quarter, tm: M.time, off: S.offT, live: false };
    REC.acc += dt;
    if (REC.acc < 1 / FPS) return;
    REC.acc = REC.acc > 1 ? 0 : REC.acc - 1 / FPS;
    if (REC.n > FPS * 45) return;
    const n = REC.n++;
    if (S.phase === 'live') REC.live = true;
    const all = [...S.ents, ...S.off, ...S.refs], num = (e) => {
      if (!REC.ix.has(e)) { REC.ix.set(e, REC.men.length); REC.men.push({ e, s: n, x: [], y: [], z: [], b: [], h: [] }); }
      return REC.ix.get(e);
    };
    for (const e of all) num(e);
    for (const e of all) {
      const m = REC.men[num(e)];
      if (m.s + m.x.length !== n) continue; // he left the picture
      const op = e.engBy || (e.side === 'O' && S.ents.find((d) => d.engBy === e));
      let b = 0, h = 0;
      if (e.face > 0) b |= BIT.face;
      if (e.down > 0) b |= BIT.down;
      if (e.pose === 'reach') b |= BIT.reach; else if (e.pose === 'kneel') b |= BIT.kneel;
      if (e.juke > 0) b |= BIT.juke;
      if (e.diveT > 0) b |= BIT.dive;
      if (e.stun > 0) b |= BIT.stun;
      if (e.bump > 0) b |= BIT.bump;
      if (op) b |= op.x > e.x ? BIT.opR : BIT.opL;
      if (e.hurt) b |= BIT.hurt;
      if (Math.hypot(e.vx, e.vy) > 0.5) b |= BIT.move;
      if (e.twist > 0) { b |= BIT.twist; h = e.twistBy && REC.ix.has(e.twistBy) ? REC.ix.get(e.twistBy) + 1 : 0; }
      else if (e.held && e.engBy) { b |= BIT.held; h = REC.ix.has(e.held) ? REC.ix.get(e.held) + 1 : 0; }
      m.x.push(Math.round(e.x * 100)); m.y.push(Math.round(e.y * 100)); m.z.push(Math.round((e.jz || 0) * 100)); m.b.push(b); m.h.push(h);
    }
    const b = S.ball;
    [b ? Math.max(0, BS.indexOf(b.state)) : 0, b ? Math.round(b.x * 100) : 0, b ? Math.round(b.y * 100) : 0, b ? Math.round((b.z || 0) * 100) : 0,
      b && b.holder && REC.ix.has(b.holder) ? REC.ix.get(b.holder) : -1, b ? Math.round((b.spin || 0) * 100) : 0,
      b && b.state === 'held' && b.snapX != null && b.age < 0.25 ? Math.round(b.age * 100) : -1].forEach((v, i) => REC.ball[i].push(v));
    if (b && b.snapX != null) REC.snap = [b.snapX, b.snapY == null ? C : b.snapY];
    REC.ph.push(PH.indexOf(S.phase)); REC.ret.push(S.ret ? 1 : 0);
    for (const f of S.fx) if (!f.cut && f.k !== 'text') { f.cut = true; REC.fx.push([n, f.k === 'dust' ? 0 : 1, Math.round(f.x * 100), Math.round(f.y * 100), Math.round((f.z || 0) * 100), Math.round((f.vx || 0) * 100), Math.round((f.vy || 0) * 100)]); }
    if (S.flagFx && !REC.flag) REC.flag = [n, S.flagFx.fx, S.flagFx.fy, S.flagFx.x, S.flagFx.y].map((v) => +v.toFixed(2));
  }
  const keyMoment = (k) => { if (REC && !REC.done) REC.keys.push([k, REC.n]); };
  const gameKey = () => `${League.state.created}:${S.rec.id}`;

  // is this play worth a replay? Touchdowns, interceptions, 25+ yards from scrimmage, 40+ on a return
  function bigPlay(r) {
    if (!r || S.conv || !REC || !REC.live) return null;
    const o = outcome(r), who = (e) => Sim.nm(e && e.p);
    if (r.type === 'td') return { title: 'TOUCHDOWN', sub: tdDesc(r), tid: S.offT };
    if (o.dtd) {
      const kind = r.type === 'fum' ? 'fumble return' : { ko: 'kickoff return', punt: 'punt return', block: 'blocked punt return', int: 'interception return' }[S.retKind];
      const e = r.rec || r.car, yds = r.type === 'fum' ? '' : `${Math.max(0, Math.round(S.retFrom - e.x))} yd `;
      return { title: S.retKind === 'int' && r.type !== 'fum' ? 'PICK SIX' : 'TOUCHDOWN', sub: `${who(e)} ${yds}${kind}`, tid: S.defT };
    }
    if (r.type === 'int' && S.retKind === 'int' && S.ret) return { title: 'INTERCEPTION', sub: `${who(S.picker || r.car)} picks off ${who(S.qb)}`, tid: S.defT };
    if (S.fum) return null;
    if (!S.ret && r.gain >= HUGE && ['tackle', 'oob'].includes(r.type)) return { title: `GAIN OF ${r.gain}`, sub: tdDesc(r), tid: S.offT };
    if (S.ret && r.type === 'int' && r.car && S.retKind !== 'block') { const back = Math.round(S.retFrom - r.car.x); if (back >= HUGE_RET) return { title: `RETURN OF ${back}`, sub: `${who(r.car)} ${S.retKind === 'punt' ? 'punt' : 'kickoff'} return`, tid: S.defT }; }
    return null;
  }
  // cut the film of this play into a clip and put it in the library
  function keepClip(r) {
    if (r.clip !== undefined) return r.clip;
    const k = bigPlay(r);
    if (!k) return (r.clip = null);
    const team = (tid) => { const t = League.team(tid); return { id: tid, name: t.name, abbr: t.abbr, c1: t.c1, c2: t.c2, check: !!t.check }; };
    const d = (a) => a.map((v, i) => (i ? v - a[i - 1] : v)); // differences pack far better than positions
    const kits = [], kitNo = (kit) => { const s = JSON.stringify(kit); let i = kits.findIndex((q) => JSON.stringify(q) === s); if (i < 0) i = kits.push(kit) - 1; return i; };
    const at = (n) => { const q = REC.keys.filter((x) => x[0] === n); return q.length ? q[q.length - 1][1] : -1; };
    const tape = {
      v: 1, n: REC.n, los: REC.los, togo: REC.togo, dir: REC.dir, userOff: S.userOff, ut: team(S.user), ot: team(S.opp), ph: d(REC.ph), ret: d(REC.ret), ball: REC.ball.map(d), snap: REC.snap || null,
      fx: REC.fx, flag: REC.flag, keys: { catch: S.thrown || S.retKind === 'int' ? at('catch') : -1, int: at('int'), end: at('end') }, kits,
      men: REC.men.map((m) => ({ s: m.s, o: m.e.side === 'O' ? 1 : 0, k: kitNo(m.e.kit), sk: m.e.skin, n: m.e.p ? m.e.p.num : null, x: d(m.x), y: d(m.y), z: m.z.some(Boolean) ? d(m.z) : 0, b: d(m.b), h: m.h.some(Boolean) ? d(m.h) : 0 })),
    };
    const meta = {
      id: `${Date.now().toString(36)}${U.randInt(1e5, 1e6 - 1).toString(36)}`, at: Date.now(), saved: 0, g: gameKey(), y: League.state.year, lab: S.rec.label || `Week ${S.rec.w + 1}`,
      q: REC.q, tm: Math.ceil(REC.tm), title: k.title, sub: k.sub, us: team(S.user), them: team(S.opp), by: k.tid === S.user ? 'us' : 'them',
    };
    Replays.add(meta, tape);
    return (r.clip = { meta, tape });
  }
  // called once a big play is over: true when a replay has started (the game goes on when it ends)
  function instantReplay() {
    const r = S.result;
    if (!r || S.flag || r.shown) return false;
    r.shown = true;
    const c = keepClip(r), st = League.state.settings;
    if (!c || M.human === null || st.replays === 'off') return false;
    openReplay(c, null);
    return true;
  }

  const undo = (a) => { let v = 0; return a.map((q) => (v += q)); };
  function openReplay(clip, view) {
    const T = clip.tape, P = { ...T, ph: undo(T.ph), ret: undo(T.ret), ball: T.ball.map(undo) };
    P.men = T.men.map((m) => {
      const o = { ...m, x: undo(m.x), y: undo(m.y), z: m.z ? undo(m.z) : null, b: undo(m.b), h: m.h ? undo(m.h) : null, an: [0] };
      for (let i = 1; i < o.x.length; i++) o.an.push(o.an[i - 1] + (o.b[i] & BIT.move ? Math.min(12, Math.hypot(o.x[i] - o.x[i - 1], o.y[i] - o.y[i - 1]) / 100 * FPS) * 1.3 / FPS : 0));
      o.ent = { ref: m.n == null, side: m.o ? 'O' : 'D', kit: T.kits[m.k], skin: m.sk, p: m.n == null ? null : { num: m.n, ln: '' }, en: 1 };
      return o;
    });
    P.end = (P.n - 1) / FPS;
    // instant replays pick a pass up just before the catch or interception; the slow motion is around that moment
    const key = P.keys.int >= 0 ? P.keys.int : P.keys.catch, fin = P.keys.end >= 0 ? P.keys.end / FPS : P.end;
    P.key = key >= 0 ? key / FPS : -1;
    P.stop = view ? P.end : Math.min(P.end, fin + 0.8);
    P.start = view || P.key < 0 ? 0 : Math.max(0, P.key - 1.7);
    RP = { clip, P, view, t: P.start, age: 0, rate: 1, on: true, ball: {}, s: null };
    RP.s = { phase: 'live', cam: 50, camY: C, dir: P.dir, los: P.los, togo: P.togo, conv: false, ents: [], off: [], refs: [], ball: null, fx: [], flagFx: null, flag: null, ut: P.ut, ot: P.ot,
      user: 0, opp: 1, offT: P.userOff ? 0 : 1, defT: P.userOff ? 1 : 0, userOff: P.userOff, ret: false, carrier: null, ctrl: null, ko: {} };
    seek(P.start);
    const stage = document.getElementById('gameStage');
    stage.classList.add('g-replay'); stage.classList.toggle('g-view', !!view);
    hideTip();
    replayBar();
  }
  function endReplay(quiet) {
    if (!RP) return;
    const v = RP.view;
    RP = null;
    document.getElementById('gameStage').classList.remove('g-replay', 'g-view');
    const bar = document.getElementById('replayBar'); bar.classList.add('hidden'); bar.innerHTML = '';
    for (const k in keys) keys[k] = false;
    ptr.down = false;
    if (v && !quiet) v.close();
  }
  function stepReplay(dt) {
    const R = RP, P = R.P;
    R.age += dt / speedMul();
    if (!R.on) return;
    const slow = P.key >= 0 && R.t > P.key - 0.5 && R.t < P.key + 0.25 ? 0.4 : 1;
    const h = dt * slow * R.rate;
    R.t += h;
    if (R.t >= P.stop) {
      R.t = P.stop;
      if (!R.view) return endReplay();
      R.on = false; pose4(R.t); replayBar(); return;
    }
    pose4(R.t); follow(h);
    const sl = R.slider; if (sl && !R.drag) sl.value = R.t;
  }
  // jump to a moment, with the camera already on the ball
  function seek(t) {
    RP.t = U.clamp(t, 0, RP.P.end); RP.ball = {};
    pose4(RP.t);
    const s = RP.s; s.camV = s.camVY = 0; follow(0, true);
  }
  // the camera is run again rather than recorded, so a clip fits any screen
  function follow(dt, cut) {
    const s = RP.s, b = s.ball;
    const half = (H - 20) / 2 / SY, yLo = Math.min(C, half - 10.6), yHi = Math.max(C, FW - half + 4.3);
    const tx = U.clamp((b ? b.x : s.los) + (s.ret ? -3 : 4), 8, 92), ty = U.clamp(b ? b.y : C, yLo, yHi);
    if (cut) { s.cam = tx; s.camY = ty; return; }
    s.camV += ((tx - s.cam) * 7 - s.camV * 5.3) * dt; s.cam += s.camV * dt;
    s.camVY += ((ty - s.camY) * 6 - s.camVY * 5) * dt; s.camY = U.clamp(s.camY + s.camVY * dt, yLo - 2.7, yHi + 2.7);
  }
  // put everybody where he was at time t
  function pose4(t) {
    const { P, s } = RP, f = U.clamp(t * FPS, 0, P.n - 1), i = Math.floor(f), k = f - i;
    s.phase = PH[P.ph[i]]; s.ret = !!P.ret[i]; s.ents = []; s.refs = [];
    for (const m of P.men) {
      const j = i - m.s, e = m.ent;
      if (j < 0 || j >= m.x.length) continue;
      const j2 = Math.min(j + 1, m.x.length - 1), dx = (m.x[j2] - m.x[j]) / 100, dy = (m.y[j2] - m.y[j]) / 100, b = m.b[j], on = Math.hypot(dx, dy) < 2 ? k : 0, mv = b & BIT.move;
      e.x = m.x[j] / 100 + dx * on; e.y = m.y[j] / 100 + dy * on; e.vx = mv ? dx * FPS || 0.6 : 0; e.vy = mv ? dy * FPS : 0;
      if (mv && Math.hypot(e.vx, e.vy) <= 0.5) e.vx = e.vx < 0 ? -0.6 : 0.6;
      e.jz = m.z ? U.lerp(m.z[j], m.z[j2], k) / 100 : 0; e.anim = U.lerp(m.an[j], m.an[j2], k);
      e.face = b & BIT.face ? 1 : -1; e.down = b & BIT.down ? 1 : 0; e.pose = b & BIT.reach ? 'reach' : b & BIT.kneel ? 'kneel' : null;
      e.juke = b & BIT.juke ? 1 : 0; e.diveT = b & BIT.dive ? 1 : 0; e.stun = b & BIT.stun ? 1 : 0; e.bump = b & BIT.bump ? t : 0; e.hurt = !!(b & BIT.hurt);
      e.engBy = b & BIT.opR ? { x: e.x + 1 } : b & BIT.opL ? { x: e.x - 1 } : null;
      const h = m.h && m.h[j] ? P.men[m.h[j] - 1].ent : null;
      e.held = b & BIT.held ? h : null; e.twistBy = null; e.twist = 0;
      if (b & BIT.twist) { let a = j; while (a > 0 && m.b[a - 1] & BIT.twist) a--; e.twist = Math.max(0.02, 0.7 - (j - a + k) / FPS); e.twistBy = h; }
      (e.ref ? s.refs : s.ents).push(e);
    }
    const [st, bx, by, bz, bh, sp, ag] = P.ball, i2 = Math.min(i + 1, P.n - 1), same = st[i] === st[i2] && Math.abs(bx[i2] - bx[i]) < 300 ? k : 0, B = RP.ball;
    if (!st[i]) s.ball = null;
    else {
      Object.assign(B, { state: BS[st[i]], x: U.lerp(bx[i], bx[i2], same) / 100, y: U.lerp(by[i], by[i2], same) / 100, z: U.lerp(bz[i], bz[i2], same) / 100, holder: bh[i] >= 0 ? P.men[bh[i]].ent : null,
        spin: U.lerp(sp[i], sp[i2], same) / 100, snapX: ag[i] >= 0 && P.snap ? P.snap[0] : null, snapY: P.snap ? P.snap[1] : C, age: ag[i] >= 0 ? ag[i] / 100 + k / FPS : 9 });
      if (B.state === 'held' && B.holder) { B.x = B.holder.x; B.y = B.holder.y; }
      if (B.state === 'spot') B.k = 1;
      s.ball = B;
    }
    s.fx = [];
    for (const [n, kind, x, y, z, vx, vy] of P.fx) {
      const a = t - n / FPS, L = kind ? 0.35 : 0.45;
      if (a >= 0 && a < L) s.fx.push({ k: kind ? 'pop' : 'dust', x: (x + vx * a) / 100, y: (y + vy * a) / 100, z: z / 100, t: L - a, T: L });
    }
    const F = P.flag;
    s.flagFx = F && t >= F[0] / FPS ? { fx: F[1], fy: F[2], x: F[3], y: F[4], k: Math.min(1, (t - F[0] / FPS) / 0.6) } : null;
  }

  function drawReplay() {
    const real = S, R = RP, m = R.clip.meta;
    S = R.s;
    try {
      ctx.fillStyle = '#1d4a22'; ctx.fillRect(0, 0, W, H);
      drawStands(); drawField(); drawMarkers(); drawEntities(); drawFx();
    } finally { S = real; }
    ctx.fillStyle = '#111118'; ctx.fillRect(0, 0, W, 20); ctx.fillStyle = '#c22626'; ctx.fillRect(0, 20, W, 1);
    if (Math.floor(R.age * 1.6) % 2 === 0 || !R.on) { ctx.fillStyle = '#ff3b3b'; ctx.fillRect(hudIn + 4, 7, 6, 6); }
    Sprites.drawText(ctx, 'REPLAY', hudIn + 14, 6, { color: '#ffffff', scale: 1 });
    Sprites.drawText(ctx, m.title, W - hudIn - 4, 3, { color: '#ffe14d', scale: 1, align: 'right' });
    const sub = m.sub.length * 6 > W - hudIn * 2 - 66 ? m.sub.replace(/ (from|picks off) .*/, '') : m.sub; // long names on a narrow phone
    Sprites.drawText(ctx, sub.toUpperCase(), W - hudIn - 4, 12, { color: '#ffffff', scale: 1, align: 'right' });
    // a quick cut in and out
    const left = (R.P.stop - R.t) / 0.15, a = Math.max(1 - R.age / 0.25, R.view ? 0 : 1 - left);
    if (a > 0) { ctx.fillStyle = `rgba(6,7,12,${Math.min(1, a).toFixed(2)})`; ctx.fillRect(0, 21, W, H - 21); }
  }
  function replayBar() {
    const bar = document.getElementById('replayBar'), m = RP.clip.meta, k = (t) => (touchUI ? '' : ` [${t}]`);
    const sv = `<button class="btn ${m.saved ? 'alt' : 'go'}" data-rp="save" ${m.saved ? 'disabled' : ''}>${m.saved ? 'SAVED ✓' : 'SAVE REPLAY' + k('R')}</button>`;
    bar.innerHTML = RP.view ? `<input type="range" id="rpSeek" min="0" max="${RP.P.end}" step="0.01" value="${RP.t}" aria-label="Replay position">
      <div class="rp-row"><button class="btn" data-rp="play">${RP.on ? 'PAUSE' : RP.t >= RP.P.end - 0.02 ? 'AGAIN' : 'PLAY'}</button><button class="btn ${RP.rate < 1 ? '' : 'alt'}" data-rp="slow">SLOW</button>${sv}<button class="btn alt" data-rp="close">CLOSE</button></div>`
      : `<div class="rp-row">${sv}<button class="btn alt" data-rp="close">SKIP${k('SPACE')}</button></div>`;
    bar.classList.remove('hidden');
    bar.querySelectorAll('[data-rp]').forEach((b) => { b.onmousedown = (e) => e.preventDefault(); b.onclick = (e) => { e.stopPropagation(); b.blur(); replayAct(b.dataset.rp); }; });
    const sl = RP.slider = document.getElementById('rpSeek');
    if (sl) sl.oninput = () => { const on = RP.on; RP.on = false; seek(+sl.value); if (on) replayBar(); };
  }
  function replayToggle() {
    if (!RP.on && RP.t >= RP.P.end - 0.02) seek(0);
    RP.on = !RP.on; replayBar();
  }
  function saveClip(id) {
    const ok = Replays.save(id);
    if (!ok) Dialog.tell(`You have ${Replays.SAVED} saved replays, which is the most the game keeps. Delete one on the Replays page first.`);
    return ok;
  }
  function replayAct(a) {
    if (!RP) return;
    if (a === 'save') { if (saveClip(RP.clip.meta.id)) { RP.clip.meta.saved = RP.clip.meta.saved || 1; replayBar(); } }
    else if (a === 'close') endReplay();
    else if (a === 'play') replayToggle();
    else if (a === 'slow') { RP.rate = RP.rate < 1 ? 1 : 0.4; replayBar(); }
  }
  function replayKey(e) {
    const k = e.key.toLowerCase();
    if ([' ', 'tab', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'enter'].includes(k)) e.preventDefault();
    if (k === 'escape') { e.stopImmediatePropagation(); return endReplay(); }
    if (e.repeat) return;
    if (k === 'r') return replayAct('save');
    if (RP.view) {
      if (k === ' ' || k === 'enter') replayToggle();
      else if (k === 's') replayAct('slow');
      else if (k === 'arrowleft' || k === 'arrowright') { seek(RP.t + (k === 'arrowleft' ? -0.5 : 0.5)); if (RP.slider) RP.slider.value = RP.t; }
    } else if ((k === ' ' || k === 'enter') && RP.age > 0.6) endReplay(); // not a juke that came a moment too late
  }
  // Watch a clip from the library, inside a game (from the menu) or outside one.
  async function watch(id, close) {
    let c = null;
    try { c = await Replays.load(id); } catch (e) { console.warn('replay', e); }
    if (!c) { Dialog.tell('That replay could not be opened. If it was saved on another device, check your connection and try again.'); close(); return false; }
    if (RP) endReplay(true);
    openReplay(c, { close });
    if (!active) {
      let last = performance.now();
      const spin = (ts) => {
        if (!RP || active) return;
        const real = U.clamp((ts - last) / 1000, 0, 0.1); last = ts;
        stepReplay(real * speedMul());
        if (RP) drawReplay();
        requestAnimationFrame(spin);
      };
      requestAnimationFrame(spin);
    }
    return true;
  }
  // a list of clips with their buttons, used by the game menu, the box score and the Replays page
  function clipsHTML(list, none) {
    const face = (t) => `<img class="px" src="${Sprites.teamLogoCanvas(t).toDataURL()}" alt="">`;
    return list.length ? list.map((m) => `<div class="save-row clip" style="--c1:${m[m.by].c1}">${face(m[m.by])}
      <div class="sv-t"><b class="${m.by === 'us' ? 'gold' : ''}">${U.esc(m.title)}</b><span>${U.esc(m.sub)}</span><small>${U.esc(m.us.name)} vs ${U.esc(m.them.name)} · ${m.y} ${U.esc(m.lab)} · ${m.q > 4 ? 'OT' : 'Q' + m.q} ${U.fmtClock(m.tm)}</small></div>
      <div class="sv-b"><button class="btn sm go" data-clip="${m.id}" data-do="watch">WATCH</button>${m.saved ? `<button class="btn sm warn" data-clip="${m.id}" data-do="del">DELETE</button>` : `<button class="btn sm" data-clip="${m.id}" data-do="save">SAVE</button><button class="btn sm warn" data-clip="${m.id}" data-do="drop">DISCARD</button>`}</div></div>`).join('') : `<p class="muted">${none}</p>`;
  }
  function clipAct(b, redraw, before) {
    const id = b.dataset.clip, a = b.dataset.do;
    if (a === 'save') { if (saveClip(id)) redraw(); }
    else if (a === 'del') Dialog.ask('Delete this saved replay? This cannot be undone.', () => { Replays.del(id); redraw(); }, 'DELETE', 'warn');
    else if (a === 'drop') { Replays.del(id); redraw(); } // an unsaved highlight just goes
    else if (a === 'dropall') {
      const l = Replays.list((m) => !m.saved && m.g.startsWith(id));
      Dialog.ask(`Discard ${l.length === 1 ? 'the unsaved highlight' : `all ${l.length} unsaved highlights`}? Saved replays stay. This cannot be undone.`, () => { for (const m of l) if (!m.saved) Replays.del(m.id); redraw(); }, 'DISCARD', 'warn');
    } else { before(); watch(id, redraw); }
  }

  // ---------------------------------------------------------------- rendering
  function speedMul() { const st = League.state && League.state.settings; return SPEEDS[(st && st.gameSpeed) || 'normal'] || SPEEDS.normal; }
  // The game always runs at the same pace: real time x the chosen game speed, split into small even steps.
  function loop(ts) {
    if (!active) return;
    const real = U.clamp((ts - lastTs) / 1000, 0, 0.1);
    lastTs = ts;
    if (!S.paused || (RP && RP.view)) {
      let sim = real * speedMul();
      while (sim > 1e-6) { const h = Math.min(sim, 1 / 120); update(h); sim -= h; }
    }
    if (RP) drawReplay(); else { draw(); drawTouchButtons(); }
    raf = requestAnimationFrame(loop);
  }

  const crowdRng = U.seeded(1234);
  const CROWD = Array.from({ length: 400 }, () => [Math.floor(crowdRng() * 6), crowdRng()]);

  function draw() {
    ctx.fillStyle = '#1d4a22';
    ctx.fillRect(0, 0, W, H);
    drawStands();
    drawField();
    if (S.phase !== 'overlay' && S.phase !== 'final') drawMarkers();
    if (S.phase === 'presnap' && S.userOff && S.call) drawRoutes();
    if (S.phase === 'presnap' && !S.userOff) drawJobs();
    drawLanding();
    drawEntities();
    drawFx();
    drawAim();
    drawSay();
    if (S.fd) {
      const F = S.fd, a = F.fn ? Math.min(1, F.t / 0.35) : U.clamp((0.75 + F.hold - F.t) / 0.35, 0, 1);
      ctx.fillStyle = `rgba(6,7,12,${a.toFixed(2)})`; ctx.fillRect(0, 0, W, H);
      if (F.text && a > 0.6) Sprites.drawText(ctx, F.text, W / 2, Math.round(H / 2) - 6, { color: '#ffe14d', scale: 2, align: 'center', shadow: '#000' });
    }
    drawHUD();
    drawFlagStrip();
    if (S.phase === 'kick' && !S.kick.cpu && S.kick.stage === 'hold') drawKickMeter();
    drawBanner();
  }

  function drawStands() {
    const pal = ['#c8c8c8', S.ut.c1, S.ut.c2, '#8a8a8a', S.ot.c1, '#5a5a5a'];
    ctx.fillStyle = '#2a2a33';
    const T = syOf(0);
    if (T - 20 <= 0) return;
    ctx.fillRect(0, 0, W, T - 20);
    const off = Math.floor(S.cam * SX * 0.5 * S.dir);
    const tt = performance.now() / 300;
    for (let i = 0; i < 400; i++) {
      const cx = ((i * 7 - off) % (W + 20) + W + 20) % (W + 20) - 10;
      const row = i % 5;
      const bob = Math.sin(tt + i) > 0.8 ? -1 : 0;
      ctx.fillStyle = pal[CROWD[i][0]];
      ctx.fillRect(cx, T - 42 + row * 4 + bob, 2, 2);
    }
    // sideline area (out of bounds)
    ctx.fillStyle = '#2c6b2a';
    ctx.fillRect(0, T - 20, W, 20);
    ctx.fillStyle = '#255c24';
    ctx.fillRect(0, T - 20, W, 4);
  }

  function drawField() {
    const left = S.cam - W / 2 / SX, right = S.cam + W / 2 / SX;
    const top = syOf(0), bot = syOf(FW);
    for (let x = Math.floor(left / 5) * 5; x < right + 5; x += 5) {
      if (x < -10 || x >= 110) continue;
      const k = Math.floor(x / 5), [px, pw] = spanX(x, x + 5);
      ctx.fillStyle = ((S.dir > 0 ? k : 19 - k) % 2 === 0) ? '#47a644' : '#3b8f38';
      ctx.fillRect(px, top, pw, bot - top);
    }
    const ez = (x0, t, flip) => {
      const [a, ew] = spanX(x0, x0 + 10), b = a + ew;
      ctx.fillStyle = t.c1;
      ctx.fillRect(a, top, b - a, bot - top);
      ctx.save();
      const name = t.name.toUpperCase();
      const scale = name.length > 8 ? 2 : 3;
      ctx.translate((a + b) / 2, (top + bot) / 2);
      ctx.rotate(flip === S.dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      Sprites.drawText(ctx, name, 0, -3.5 * scale, { color: U.luminance(t.c1) > 0.6 ? '#222' : '#fff', scale, align: 'center', shadow: t.c2 });
      ctx.restore();
    };
    // the offense drives toward x = 100: the end zone behind it is its own, the other belongs to the defense
    const lt = S.offT === S.opp ? S.ot : S.ut, rt = lt === S.ut ? S.ot : S.ut;
    if (left < 0) ez(-10, lt, false);
    if (right > 100) ez(100, rt, true);
    ctx.fillStyle = '#f4f4f4';
    for (let x = Math.ceil(left / 5) * 5; x <= right; x += 5) {
      if (x < 0 || x > 100) continue;
      ctx.fillRect(sxOf(x), top, x === 0 || x === 100 ? 2 : 1, bot - top);
    }
    for (let x = Math.ceil(left); x <= right; x++) {
      if (x <= 0 || x >= 100 || x % 5 === 0) continue;
      const sx = sxOf(x);
      for (const hy of [0.6, HASH[0], HASH[1], FW - 0.6]) ctx.fillRect(sx, syOf(hy) - 1, 1, 2);
    }
    for (let x = 10; x <= 90; x += 10) {
      if (x < left - 3 || x > right + 3) continue;
      const n = x <= 50 ? x : 100 - x;
      for (const ny of [8, FW - 10]) Sprites.drawText(ctx, String(n), sxOf(x), syOf(ny) - 7, { color: '#f4f4f4', scale: 2, align: 'center' });
    }
    const [fx0, fw] = spanX(Math.max(-10, left), Math.min(110, right));
    ctx.fillRect(fx0, top - 2, fw, 2);
    ctx.fillRect(fx0, bot, fw, 2);
    for (const gx of [-10, 110]) if (gx > left && gx < right) ctx.fillRect(sxOf(gx) - 1, top - 2, 2, bot - top + 4);
    // bottom sideline area (out of bounds) with the coaches' restraining line
    ctx.fillStyle = '#2c6b2a';
    ctx.fillRect(0, bot + 2, W, H - bot - 2);
    if (top - 2 > 0) { ctx.fillRect(0, Math.max(0, top - 20), W, Math.min(18, top - 2)); }
    ctx.fillStyle = '#ffd92e';
    const dash = ((Math.floor(S.cam * SX * S.dir) % 8) + 8) % 8;
    for (let x = 0; x < W + 8; x += 8) { ctx.fillRect(x - dash, bot + 14, 4, 1); ctx.fillRect(x - dash, top - 14, 4, 1); }
    // beyond the end lines
    ctx.fillStyle = '#2c6b2a';
    for (const [a, b] of [[left - 1, -10.15], [110.15, right + 1]]) {
      if (b <= a) continue;
      const [ox, ow] = spanX(a, b);
      ctx.fillRect(ox, top - 2, ow, bot - top + 4);
    }
  }

  function drawMarkers() {
    if (S.phase === 'kickoff' && S.ko.on) { ctx.fillStyle = '#ffd92e'; ctx.fillRect(sxOf(ONSIDE_LINE), syOf(0), 2, syOf(FW) - syOf(0)); }
    if (S.phase === 'kick' || S.phase === 'kickoff' || S.phase === 'punt' || S.ret) return;
    const top = syOf(0), bot = syOf(FW);
    ctx.fillStyle = '#3d7dff';
    ctx.fillRect(sxOf(S.los), top, 2, bot - top);
    if (!S.conv && S.los + S.togo < 100) {
      ctx.fillStyle = '#ffd92e';
      ctx.fillRect(sxOf(S.los + S.togo), top, 2, bot - top);
    }
  }

  // Goalposts, a little wider than real ones, with the crossbar 10 feet up. They are turned a little toward the camera so the opening
  // can be seen, and the kick is judged against exactly these posts: gx + GSK for every yard toward the camera.
  const GSK = 0.45, BAR = 3.33, UP = 14;
  const goalX = (gx, y) => gx + Math.sign(gx) * GSK * (y - C);
  function drawGoal(gx, part) {
    const px = (x) => Math.round((x - S.cam) * SX * S.dir + W / 2);
    const lite = '#ffe45c', mid = '#f7c81e', dark = '#b98a0c';
    const post = (x, y0, y1, w) => { ctx.fillStyle = mid; ctx.fillRect(x, y1, w, y0 - y1); ctx.fillStyle = lite; ctx.fillRect(x, y1, 1, y0 - y1); ctx.fillStyle = dark; ctx.fillRect(x + w - 1, y1, 1, y0 - y1); };
    const line = (x0, y0, x1, y1, w, h, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); ctx.fillStyle = c; for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(U.lerp(x0, x1, i / n)), Math.round(U.lerp(y0, y1, i / n)), w, h); };
    const bar = Math.round(BAR * ZP), top = Math.round(UP * ZP);
    if (part === 'mid') {
      const bx = px(gx + Math.sign(gx) * 0.7), cx = px(gx), y = syOf(C);
      ellipse(bx + 1, y, 5, 2, 'rgba(0,0,0,0.35)');
      post(bx - 2, y + 1, y - bar + 3, 5);
      ctx.fillStyle = S.offT === S.user ? S.ot.c1 : S.ut.c1; ctx.fillRect(bx - 3, y - 12, 7, 14); // padding
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(bx - 3, y - 12, 1, 14);
      line(bx - 1, y - bar + 3, cx - 1, y - bar + 1, 4, 3, mid);
      const xa = px(goalX(gx, C - POST)), ya = syOf(C - POST) - bar, xb = px(goalX(gx, C + POST)), yb = syOf(C + POST) - bar;
      line(xa, ya + 1, xb, yb + 1, 4, 4, dark); line(xa, ya, xb, yb, 4, 3, mid); line(xa, ya, xb, yb, 3, 1, lite);
      return;
    }
    const y = part === 'far' ? C - POST : C + POST, x = px(goalX(gx, y)), b = syOf(y);
    ellipse(x + 1, b, 2, 1, 'rgba(0,0,0,0.25)');
    post(x, b - bar + 3, b - top, 4);
    // the ribbon that shows the wind
    const f = Math.floor(performance.now() / 180) % 2;
    ctx.fillStyle = '#ff5a3c'; ctx.fillRect(x + 4, b - top, 3, 2); ctx.fillRect(x + 7, b - top + (f ? 1 : -1), 3, 2);
  }

  // dashed route lines with an arrow tip, Retro style
  function drawPath(pts, color) {
    const blink = Math.floor(performance.now() / 120);
    for (let i = 0; i < pts.length - 1; i++) {
      const x0 = sxOf(pts[i].x), y0 = syOf(pts[i].y) - 4, x1 = sxOf(pts[i + 1].x), y1 = syOf(pts[i + 1].y) - 4;
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 2));
      for (let k = 0; k <= n; k++) {
        if ((k + blink) % 4 === 3) continue;
        ctx.fillStyle = '#000';
        const x = Math.round(x0 + ((x1 - x0) * k) / n), y = Math.round(y0 + ((y1 - y0) * k) / n);
        ctx.fillRect(x, y + 1, 2, 2);
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 2, 2);
      }
    }
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    const ang = Math.atan2((syOf(b.y) - syOf(a.y)), (sxOf(b.x) - sxOf(a.x)));
    const bx = sxOf(b.x), by = syOf(b.y) - 4;
    ctx.fillStyle = color;
    for (let k = 1; k <= 4; k++) {
      for (const s of [-1, 1]) {
        const x = Math.round(bx - Math.cos(ang + s * 0.6) * k * 1.5), y = Math.round(by - Math.sin(ang + s * 0.6) * k * 1.5);
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  function drawRoutes() {
    if (quick(S.call)) return;
    if (S.call.type === 'run') {
      const rb = S.rb, dir = S.flip ? -1 : 1;
      if (!rb) return;
      const hy = C + S.call.hole * dir;
      drawPath([{ x: rb.hx, y: rb.hy }, { x: S.los, y: hy }, { x: S.los + 6, y: hy }], '#ff5a5a');
      return;
    }
    for (const e of S.ents) if (e.wps) drawPath([{ x: e.hx, y: e.hy }, ...e.wps], ROUTE_COL[e.role] || '#fff');
  }

  // Your defense before the snap: red arrows rush the passer, orange lines are man coverage, blue areas are zones
  // (as big as the ground that man really covers). The job of the defender you control is drawn in yellow.
  function drawJobs() {
    const D = S.ents.filter((e) => e.side === 'D' && e.hx !== undefined), qb = S.ents.find((e) => e.role === 'QB');
    if (!qb) return;
    const col = (e, c) => (e === S.ctrl ? '#ffe14d' : c);
    const area = (e, x, y, r) => {
      const X = sxOf(x), Y = syOf(y), rx = Math.round(r * SX), ry = Math.round(r * SY);
      ellipse(X, Y, rx, ry, e === S.ctrl ? 'rgba(255,225,77,0.20)' : 'rgba(70,170,255,0.20)');
      ellipse(X, Y, rx, ry, col(e, '#7cc8ff'), true);
      drawPath([{ x: e.hx, y: e.hy }, { x, y }], col(e, '#7cc8ff'));
    };
    for (const e of D) {
      if (e.zp) area(e, e.zp.x, e.zp.y, 7.5);
      else if (e.zone === 'deep') area(e, Math.min(S.los + 15, 108), C, 7.5);
      else if (e.zone === 'under') area(e, Math.min(S.los + 6, 108), e.hy, 6);
    }
    for (const e of D) {
      if (e.rush) { const k = e.role === 'DL' ? 0.45 : 0.7; drawPath([{ x: e.hx, y: e.hy }, { x: U.lerp(e.hx, qb.hx, k), y: U.lerp(e.hy, qb.hy, k) }], col(e, '#ff5a5a')); }
      else if (e.cover) drawPath([{ x: e.hx, y: e.hy }, { x: e.cover.hx, y: e.cover.hy }], col(e, '#ffa94d'));
    }
  }

  // pixel ellipse (filled, or just the outline)
  function ellipse(cx, cy, rx, ry, color, ring) {
    ctx.fillStyle = color;
    cx = Math.round(cx); cy = Math.round(cy);
    let pw = 0;
    for (let j = -ry; j <= ry; j++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry))));
      if (!ring) ctx.fillRect(cx - w, cy + j, 2 * w + 1, 1);
      else if (j === -ry || j === ry) ctx.fillRect(cx - w, cy + j, 2 * w + 1, 1);
      else {
        const nw = Math.round(rx * Math.sqrt(Math.max(0, 1 - ((j + 1) * (j + 1)) / (ry * ry))));
        const a = Math.min(w, j < 0 ? pw : nw), seg = Math.max(1, w - a);
        ctx.fillRect(cx - w, cy + j, seg, 1); ctx.fillRect(cx + w - seg + 1, cy + j, seg, 1);
      }
      pw = w;
    }
  }
  const SHADOW_RX = Math.round((HB.rx / 2) * SX), SHADOW_RY = Math.round((HB.ry / 2) * SY);
  function labelsMode() { const st = League.state && League.state.settings; const m = st && st.labels; return m === 'all' || m === 'off' ? m : 'presnap'; }

  function drawEntities() {
    const list = [...S.ents, ...S.off, ...S.refs].sort((a, b) => a.y - b.y);
    const b = S.ball;
    const live = S.phase === 'live';
    const userCarrier = live && S.carrier && (S.ret ? !S.userOff : S.userOff) ? S.carrier : null;
    const focus = userCarrier || (!S.userOff ? S.ctrl : null);
    // 1) ground layer: every player's shadow is his contact box; two shadows touching = contact
    for (const e of list) {
      const sx = sxOf(e.x), sy = syOf(e.y);
      if (sx < -20 || sx > W + 20) continue;
      if (e.down > 0) { ellipse(sx, sy, SHADOW_RX + 3, SHADOW_RY - 1, 'rgba(0,0,0,0.3)'); continue; }
      ellipse(sx, sy, SHADOW_RX, SHADOW_RY, 'rgba(0,0,0,0.32)');
      const holds = b && b.state === 'held' && b.holder === e && ['live', 'dead', 'punt', 'kickoff'].includes(S.phase);
      if (holds) {
        const mine = (e.side === 'O') === S.userOff;
        const pulse = Math.floor(performance.now() / 260) % 2;
        ellipse(sx, sy, SHADOW_RX + 5 + pulse, SHADOW_RY + 3, mine ? '#ffe14d' : '#ffffff', true);
      } else if (e === S.ctrl && ((!S.userOff && (S.phase === 'presnap' || live)) || onsideLive() || puntRush())) ellipse(sx, sy, SHADOW_RX + 1, SHADOW_RY + 1, '#ffe14d', true);
    }
    // 2) players and goalposts, back to front
    const parts = [];
    for (const gx of [-10, 110]) if (Math.abs(gx - S.cam) * SX < W / 2 + 50) parts.push([C - POST, gx, 'far'], [C, gx, 'mid'], [C + POST, gx, 'near']);
    parts.sort((a, c) => a[0] - c[0]);
    const postsTo = (y) => { while (parts.length && parts[0][0] <= y) { const p = parts.shift(); drawGoal(p[1], p[2]); } };
    for (const e of list) {
      postsTo(e.y);
      const sx = sxOf(e.x), sy = syOf(e.y) - Math.round((e.jz || 0) * ZP);
      if (sx < -20 || sx > W + 20) continue;
      const moving = Math.hypot(e.vx, e.vy) > 0.5;
      const frame = e.pose === 'reach' ? (moving ? 4 + (Math.floor(e.anim) % 2) : 3) : moving ? 1 + (Math.floor(e.anim) % 2) : 0;
      const spr = Sprites.playerSprite(e.kit, e.skin, frame);
      const f = e.face * S.dir; // which way he faces on the screen
      const img = f > 0 ? spr.right : spr.left;
      // juke afterimages
      if (e.juke > 0) {
        for (const [k, a] of [[0.07, 0.35], [0.14, 0.18]]) {
          ctx.globalAlpha = a;
          ctx.drawImage(img, Math.round(sx - e.vx * S.dir * k * SX) - Math.floor(img.width / 2), Math.round(sy - e.vy * k * SY) - img.height + 1);
        }
        ctx.globalAlpha = 1;
      }
      let ox = 0;
      if (e.bump > 0) ox = Math.floor(e.bump * 60) % 2 ? 1 : -1;
      const opp = e.engBy || (e.side === 'O' && S.ents.find((d) => d.engBy === e));
      if (opp && !(e.down > 0)) ox += (opp.x > e.x ? 1 : -1) * S.dir;
      let ang = 0;
      if (e.twist > 0) ang = f * (0.35 + Math.sin(e.twist * 22) * 0.3) + (0.7 - e.twist) * f;
      else if (e.stun > 0 && e.side === 'O') ang = -f * 0.8; // knocked off balance
      else if (e.held) ang = -f * 0.35; // yanked back
      else if (e.down > 0) ang = f * Math.PI / 2;
      else if (e.diveT > 0) ang = (e.vx >= 0 ? 1 : -1) * S.dir * 1.1;
      else if (e.hurt && moving) ang = Math.sin(e.anim * 1.6) * 0.16; // limping off
      if (ang) {
        ctx.save();
        ctx.translate(sx + ox, sy - (e.down > 0 ? 3 : 6));
        ctx.rotate(ang);
        ctx.drawImage(img, -Math.floor(img.width / 2), -Math.floor(img.height / 2));
        ctx.restore();
      } else if (e.pose === 'kneel') ctx.drawImage(img, 0, 0, img.width, img.height - 4, sx + ox - Math.floor(img.width / 2), sy - img.height + 5, img.width, img.height - 4);
      else ctx.drawImage(img, sx + ox - Math.floor(img.width / 2), sy - img.height + 1);
      if (b && b.state === 'held' && b.holder === e && b.snapX != null && b.age < 0.2) {
        const k = b.age / 0.2; // the snap travels from the center to him
        drawFootball(U.lerp(sxOf(b.snapX), sx, k), U.lerp(syOf(b.snapY == null ? C : b.snapY), sy, k) - 4 - Math.sin(k * Math.PI) * 4, 0);
      } else if (b && b.state === 'held' && b.holder === e) {
        if (e.down > 0) drawFootball(sx + ox + f * 2, sy - 3, 0);
        else if (e.pose === 'reach') drawFootball(sx + ox + f, sy - img.height + 2, 0);
        else drawFootball(sx + ox + f * 2, sy - Math.round(img.height * 0.5), -0.55 * f);
      }
    }
    postsTo(1e9);
    // a hold: the blocker's arms wrapped around the man who beat him
    for (const e of S.ents) {
      const h = e.held;
      if (!h || !e.engBy) continue;
      const ax = sxOf(h.x), ay = syOf(h.y) - 9, bx = sxOf(e.x), by = syOf(e.y) - 9, n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay)));
      for (const o of [0, 3]) for (let i = 0; i <= n; i++) { ctx.fillStyle = i > n - 3 ? '#e3b08a' : h.kit.jersey; ctx.fillRect(Math.round(U.lerp(ax, bx, i / n)), Math.round(U.lerp(ay, by, i / n)) + o, 2, 2); }
    }
    // a face mask: the tackler's arm is on the runner's helmet while he is twisted down
    for (const e of S.ents) {
      const h = e.twist > 0 && e.twistBy;
      if (!h) continue;
      const ax = sxOf(h.x), ay = syOf(h.y) - 10, bx = sxOf(e.x), by = syOf(e.y) - 14, n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay)));
      for (let i = 0; i <= n; i++) { ctx.fillStyle = i > n - 3 ? '#e3b08a' : h.kit.jersey; ctx.fillRect(Math.round(U.lerp(ax, bx, i / n)), Math.round(U.lerp(ay, by, i / n)), 2, 2); }
    }
    // a hurt man: a small red cross over him until he is off the field
    for (const e of list) {
      if (!e.hurt) continue;
      const x = sxOf(e.x), y = syOf(e.y) - (e.down > 0 ? 17 : 30);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 4, y - 4, 9, 9);
      ctx.fillStyle = '#e0202c'; ctx.fillRect(x - 1, y - 3, 3, 7); ctx.fillRect(x - 3, y - 1, 7, 3);
    }
    // the man the flag is on
    if (S.flag && S.flag.e && S.flag.kind !== 'DG' && (S.phase === 'flag' || S.phase === 'dead')) {
      const x = sxOf(S.flag.e.x), y = syOf(S.flag.e.y);
      ellipse(x, y, SHADOW_RX + 4, SHADOW_RY + 2, '#ffd91f', true);
    }
    // 3) labels: jersey numbers and star ratings before the snap (or all the time, if chosen in settings)
    const mode = labelsMode();
    const pre = S.phase === 'presnap' || (S.phase === 'kick' && S.kick && S.kick.stage === 'set');
    for (const e of list) {
      if (!e.p || mode === 'off') continue;
      const sx = sxOf(e.x), sy = syOf(e.y);
      if (sx < -20 || sx > W + 20) continue;
      if (pre || mode === 'all') {
        const dark = U.luminance(e.kit.jersey) < 0.5;
        Sprites.drawTiny(ctx, e.p.num, sx, sy - 22, dark ? '#ffffff' : '#111111', e.kit.jersey);
      }
      if (S.phase === 'presnap' && e.hx !== undefined && !S.off.includes(e)) drawStars(sx, sy + 5, League.stars(e.p.ovr));
    }
    if (mode !== 'off' && (S.phase === 'presnap' || (live && mode === 'all'))) {
      const named = new Set([focus, live ? S.carrier : null].filter(Boolean));
      for (const e of named) {
        if (!e.p) continue;
        Sprites.drawText(ctx, e.p.ln, sxOf(e.x), syOf(e.y) - 31, { color: '#ffffff', scale: 1, align: 'center', shadow: '#000' });
      }
    }
    // markers: arrow over the defender you control, stamina bar under your focus player
    for (const e of list) {
      const sx = sxOf(e.x), sy = syOf(e.y);
      if (e === S.ctrl && ((!S.userOff && !S.ret && (S.phase === 'presnap' || live)) || onsideLive() || puntRush())) {
        ctx.fillStyle = '#ffe14d'; ctx.fillRect(sx - 2, sy - 40, 5, 2); ctx.fillRect(sx - 1, sy - 38, 3, 1); ctx.fillRect(sx, sy - 37, 1, 1);
      }
      if (e === focus && live) {
        const w = 12;
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(sx - w / 2, sy + 5, w, 2);
        ctx.fillStyle = e.en > 0.6 ? '#4cd964' : e.en > 0.3 ? '#ffd23f' : '#ff5a5a';
        ctx.fillRect(sx - w / 2, sy + 5, Math.max(1, Math.round(w * e.en)), 2);
      }
    }
    // 4) the ball, on top of the players, with its shadow on the ground
    if (b && b.state !== 'dead') {
      const bx = sxOf(b.x), by = syOf(b.y);
      const flying = b.state === 'air' || b.state === 'loose' || b.state === 'tip' || b.state === 'tee' || b.state === 'kick' || b.state === 'snap' || b.state === 'spot';
      const z = b.z || 0;
      if (flying) {
        const sr = Math.max(1, Math.round(4 - z * 0.22));
        ellipse(bx, by, sr, sr > 2 ? 2 : 1, `rgba(0,0,0,${Math.max(0.25, 0.55 - z * 0.025).toFixed(2)})`);
      }
      if (b.state !== 'held') {
        const fx = (b.x - S.cam) * SX * S.dir + W / 2, fz = VCY + (b.y - S.camY) * SY - z * ZP - 3;
        let ang = b._ang == null ? ballAng : b._ang;
        if (b._st !== b.state) { b._st = b.state; b._a0 = ang; } // carry on from the angle it already had
        if (b.state === 'loose' || b.state === 'tip' || b.state === 'kick') ang = b._a0 + (b.spin || 0) * S.dir;
        else if (b.state === 'spot') ang = b.k < 1 ? b.k * Math.PI * 2 : 0;
        else if (b.state === 'tee') ang = Math.PI / 2;
        else if (b.state === 'snap') ang = 0;
        else if (b._x != null) {
          // the nose follows the ball's path over the field
          const dx = (b.x - b._x) * SX * S.dir, dy = (b.y - b._y) * SY - (z - b._z) * ZP;
          if (Math.abs(dx) + Math.abs(dy) > 0.1) {
            let diff = Math.atan2(dy, dx) - ang;
            diff -= Math.round(diff / Math.PI) * Math.PI; // either nose may lead, so it never flips over
            ang += b._led ? diff * 0.3 : diff; b._led = true;
          }
        }
        b._ang = ballAng = ang; b._x = b.x; b._y = b.y; b._z = z;
        drawFootball(fx, fz, ang);
        if (S.phase === 'kick' && S.kick.behind) for (const p of ['far', 'mid', 'near']) drawGoal(110, p); // through the posts: now they are in front of it
      }
    }
  }

  // The football is pixel art drawn once to a tiny canvas, then rotated to any angle when it is drawn.
  let ballAng = 0;
  const FB_COL = { o: '#2a160a', b: '#8a4b1e', h: '#b3692e', w: '#f4f4f4' };
  // the one picture of the ball: it is only ever turned, never swapped
  const FB = ['...ooooo...', '.oohhhhhoo.', 'obwbwwwbwbo', 'obwbbbbbwbo', '.oobbbbboo.', '...ooooo...'];
  let fbImg = null;
  function drawFootball(cx, cy, ang) {
    if (!fbImg) {
      fbImg = document.createElement('canvas'); fbImg.width = FB[0].length; fbImg.height = FB.length;
      const x = fbImg.getContext('2d');
      FB.forEach((row, r) => [...row].forEach((ch, k) => { if (ch !== '.') { x.fillStyle = FB_COL[ch]; x.fillRect(k, r, 1, 1); } }));
    }
    ctx.save();
    ctx.translate(cx, cy);
    if (ang) ctx.rotate(ang);
    ctx.drawImage(fbImg, -fbImg.width / 2, -fbImg.height / 2);
    ctx.restore();
  }

  function drawStars(cx, y, stars) {
    const x0 = Math.round(cx - 7);
    for (let i = 0; i < 5; i++) {
      const x = x0 + i * 3;
      ctx.fillStyle = '#3b3f4a'; ctx.fillRect(x, y, 2, 2);
      if (stars >= i + 1) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(x, y, 2, 2); }
      else if (stars >= i + 0.5) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(x, y, 1, 2); }
    }
  }

  // the ball's flight: dotted ground track, the arc still to come, and the catch ring where it comes down
  function drawLanding() { /* like a TV shot: you read the throw from the ball and its shadow */ }

  function drawFlag() {
    const f = S.flagFx;
    if (!f) return;
    const x = sxOf(U.lerp(f.fx, f.x, f.k)), g = syOf(U.lerp(f.fy, f.y, f.k)), y = g - Math.round(Math.sin(f.k * Math.PI) * 26);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x - 2, g, 6, 1);
    ctx.fillStyle = '#ffd91f'; ctx.fillRect(x - 2, y - 4, 5, 4); ctx.fillRect(x + 2, y - 2, 3, 3);
    ctx.fillStyle = '#c99a00'; ctx.fillRect(x - 2, y - 1, 5, 1);
  }
  // the penalty, on a small strip under the scoreboard
  function drawFlagStrip() {
    const f = S.flag;
    if (!f) return;
    const text = S.phase === 'flag' ? `${f.n} - ${League.team(f.team).abbr}${f.p && f.kind !== 'DG' ? ' ' + f.p.num : ''}${f.declined ? ' - DECLINED' : ''}` : 'FLAG';
    const w = text.length * 6 + 10;
    ctx.fillStyle = '#ffd91f'; ctx.fillRect(Math.round(W / 2 - w / 2), 22, w, 12);
    Sprites.drawText(ctx, text, W / 2, 25, { color: '#111111', scale: 1, align: 'center' });
  }

  function drawFx() {
    drawFlag();
    for (const f of S.fx || []) {
      const a = f.t / f.T;
      const sx = sxOf(f.x), sy = syOf(f.y);
      if (f.k === 'dust') {
        ctx.fillStyle = `rgba(214,196,150,${(a * 0.9).toFixed(2)})`;
        ctx.fillRect(sx, sy - Math.round((1 - a) * 4), 2, 2);
      } else if (f.k === 'pop') {
        const r = Math.round((1 - a) * 7) + 2, cy = sy - Math.round(f.z * ZP) - 2;
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) ctx.fillRect(Math.round(sx + dx * r), Math.round(cy + dy * r), 2, 2);
      } else if (f.k === 'text') {
        Sprites.drawText(ctx, f.text, sx, sy - 34 - Math.round((1 - a) * 10), { color: f.color, scale: 1, align: 'center', shadow: '#000' });
      }
    }
  }

  function drawAim() {
    drawStick();
    if (!S.aiming || S.phase !== 'live') return;
    const t = aimTarget();
    const qb = S.qb;
    const x0 = sxOf(qb.x), y0 = syOf(qb.y) - 10;
    if (tucks(t) && t.d >= 2.5) { // pointing behind him means run
      Sprites.drawText(ctx, 'SCRAMBLE', x0, y0 - 26, { color: '#ffe14d', scale: 1, align: 'center', shadow: '#000' });
      return;
    }
    const x1 = sxOf(t.x), y1 = syOf(t.y);
    const n = 14;
    ctx.fillStyle = '#ffffff';
    for (let i = 1; i < n; i++) {
      const k = i / n;
      const arc = S.passType === 'lob' ? Math.min(60, t.d * 1.5) : Math.min(14, t.d * 0.3);
      const x = U.lerp(x0, x1, k), y = U.lerp(y0, y1, k) - Math.sin(k * Math.PI) * arc;
      ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
    }
    Sprites.drawText(ctx, S.passType === 'lob' ? 'LOB' : 'BULLET', x1, y1 + 6, { color: '#ffe14d', scale: 1, align: 'center', shadow: '#000' });
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(x1 - 5, y1, 3, 1); ctx.fillRect(x1 + 3, y1, 3, 1);
    ctx.fillRect(x1, y1 - 4, 1, 3); ctx.fillRect(x1, y1 + 2, 1, 3);
    if (S.slingshot) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(Math.round(ptr.sx) - 1, Math.round(ptr.sy) - 1, 3, 3);
      ctx.fillRect(Math.round(ptr.x) - 1, Math.round(ptr.y) - 1, 3, 3);
    }
  }

  function drawHUD() {
    const u = S.ut, o = S.ot;
    ctx.fillStyle = '#111118';
    ctx.fillRect(0, 0, W, 20);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 20, W, 1);
    const box = (x, t, sc, hasBall, to) => {
      ctx.fillStyle = t.c1; ctx.fillRect(x, 2, 92, 16);
      ctx.fillStyle = t.c2; ctx.fillRect(x, 16, 92, 2);
      const tc = U.luminance(t.c1) > 0.6 ? '#111' : '#fff';
      Sprites.drawText(ctx, t.abbr, x + 5, 4, { color: tc, scale: 1 });
      for (let i = 0; i < to; i++) { ctx.fillStyle = tc; ctx.fillRect(x + 5 + i * 6, 13, 4, 2); } // timeouts left
      Sprites.drawText(ctx, sc, x + 87, 3, { color: tc, scale: 2, align: 'right' });
      if (hasBall) {
        drawFootball(x + 36, 9, 0);
        ctx.fillStyle = tc;
        for (let i = 0; i < 4; i++) ctx.fillRect(S.dir > 0 ? x + 45 + i : x + 48 - i, 6 + i, 1, 7 - 2 * i);
      }
    };
    const live = S.phase === 'presnap' || S.phase === 'live' || S.phase === 'dead' || S.phase === 'punt' || S.phase === 'flag';
    box(hudIn, u, M ? M.score[S.user] : 0, live && S.userOff, M ? M.to[S.user] : 0);
    box(W - 92 - hudIn, o, M ? M.score[S.opp] : 0, live && !S.userOff, M ? M.to[S.opp] : 0);
    if (M) {
      const q = M.quarter > 4 ? 'OT' : 'Q' + M.quarter;
      const pcOn = ['presnap', 'dead', 'choice', 'flag'].includes(S.phase) || (S.phase === 'kick' && S.kick.stage === 'set') || (S.phase === 'punt' && S.punt.stage === 'set');
      Sprites.drawText(ctx, `${q}  ${U.fmtClock(M.time)}`, W / 2 - 12, 3, { color: S.clk ? '#ffe14d' : '#ffffff', scale: 1, align: 'center' });
      const pc = Math.ceil(S.pc), px = Math.round(W / 2 + 28);
      ctx.fillStyle = '#000'; ctx.fillRect(px - 9, 1, 19, 10);
      ctx.fillStyle = pcOn && pc <= 5 ? '#c22626' : '#2c2f3a'; ctx.fillRect(px - 8, 2, 17, 8);
      Sprites.drawText(ctx, pcOn ? String(pc).padStart(2, '0') : '--', px + 1, 3, { color: pcOn ? '#ffffff' : '#6d7280', scale: 1, align: 'center' });
      let dd = '';
      if (live) {
        if (S.conv) dd = '2-PT TRY';
        else {
          const tg = S.los + S.togo >= 100 ? 'GOAL' : S.togo;
          const spot = S.los === 50 ? 'MIDFIELD' : S.userOff
            ? (S.los < 50 ? 'OWN ' + S.los : 'OPP ' + (100 - S.los))
            : (S.los < 50 ? 'OPP ' + S.los : 'OWN ' + (100 - S.los));
          dd = `${S.userOff ? '' : 'DEF  '}${U.ordinal(S.down)} & ${tg}  -  ${spot}`;
        }
      } else if (S.phase === 'kick') dd = S.kick.type === 'XP' ? 'EXTRA POINT' : `${S.kick.d} YD FIELD GOAL`;
      else if (S.phase === 'kickoff') dd = S.ko.on ? 'ONSIDE KICK' : 'KICKOFF';
      if (S.ret && (S.phase === 'live' || S.phase === 'dead')) dd = S.retKind === 'ko' ? 'KICKOFF' : S.retKind === 'punt' ? 'PUNT' : dd;
      Sprites.drawText(ctx, dd, W / 2, 12, { color: S.userOff ? '#ffffff' : '#ffb0b0', scale: 1, align: 'center' });
    }
  }

  function drawKickMeter() {
    const K = S.kick;
    const w = 160, x = W / 2 - w / 2, y = H - 26;
    ctx.fillStyle = '#000'; ctx.fillRect(x - 3, y - 3, w + 6, 16);
    ctx.fillStyle = '#7a1f1f'; ctx.fillRect(x, y, w, 10);
    const zw = Math.max(4, Math.round(K.zone * w));
    ctx.fillStyle = '#3fbf4a'; ctx.fillRect(W / 2 - zw / 2, y, zw, 10);
    ctx.fillStyle = '#9df59d'; ctx.fillRect(W / 2 - 1, y, 2, 10);
    const mx = Math.round(W / 2 + K.m * (w / 2));
    ctx.fillStyle = '#fff'; ctx.fillRect(mx - 1, y - 4, 3, 18);
    if (K.iced && K.d <= K.max) Sprites.drawText(ctx, 'ICED', W / 2, y - 14, { color: '#9fe8ff', align: 'center', shadow: '#000' });
    if (K.d > K.max) Sprites.drawText(ctx, 'OUT OF RANGE!', W / 2, y - 14, { color: '#ff8080', align: 'center', shadow: '#000' });
  }

  function drawSay() {
    const m = S.say;
    if (!m || S.phase === 'overlay' || S.phase === 'final') return;
    const sc = m.big ? 3 : 2, w = Math.max(m.text.length * 6 * sc, m.sub.length * 6) + 16, h = 7 * sc + 8 + (m.sub ? 11 : 0);
    const x = Math.round(W / 2 - w / 2), y = portrait ? 62 : 38;
    ctx.save();
    ctx.globalAlpha = Math.min(1, m.T / 0.12, (m.t - m.T) / 0.3);
    ctx.fillStyle = 'rgba(10,12,20,0.82)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = m.big ? '#ffd91f' : '#ffffff'; ctx.fillRect(x, y + h, w, 1);
    Sprites.drawText(ctx, m.text, W / 2, y + 5, { color: m.big ? '#ffe14d' : '#ffffff', scale: sc, align: 'center' });
    if (m.sub) Sprites.drawText(ctx, m.sub, W / 2, y + 7 * sc + 9, { color: m.big ? '#ffffff' : '#ffe14d', scale: 1, align: 'center' });
    ctx.restore();
  }

  function drawBanner() {
    const b = S.banner;
    if (!b || !b.show) return;
    const scale = b.big ? 4 : b.small ? 2 : 3;
    const y = b.small ? 64 : 92;
    Sprites.drawText(ctx, b.text, W / 2, y, { color: b.color, scale, align: 'center', shadow: '#000' });
    if (b.sub) Sprites.drawText(ctx, b.sub, W / 2, y + scale * 9 + 4, { color: '#ffe14d', scale: 2, align: 'center', shadow: '#000' });
  }

  return {
    watch, clipsHTML, clipAct, keyOf: (gid) => `${League.state.created}:${gid}`, init, start, stop, get active() { return active; }, PLAYS, diagramURL,
    _debug: { get RP() { return RP; }, get REC() { return REC; }, drawReplay, stepReplay, endReplay, instantReplay, audible, audPick, audList, exitGame, FORMS, PLAYS, shiftTo, selectCall, startPunt, get form() { return S.form; }, checkpoint, canKneel, canSpike, simRest, togglePause, HB, REACH, BODY, selectType, get S() { return S; }, get M() { return M; }, startKick, conversionChoice, startDrive, snap, selectCall, defSnap, defGo, startKickoff, receiveKick, tuck, startPunt, tellStats, callTimeout, canTimeout, step: (dt) => update(dt), throwFlag, draw, nextUp, set LOG(v) { LOG = v; }, get LOG() { return LOG; }, HARD_HIT, LATE, throwAt, keys, ptr, layout, get size() { return { W, H, touchUI, portrait }; } },
  };
})();
