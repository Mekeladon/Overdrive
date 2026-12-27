// ===== Overdrive Football — pixel art: bitmap font, player sprites, portraits, icons =====
'use strict';

const Sprites = (() => {
  // ---------------------------------------------------------------- 5x7 bitmap font
  const G = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 10001 01010 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
    0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
    2: '01110 10001 00001 00010 00100 01000 11111', 3: '11111 00010 00100 00010 00001 10001 01110',
    4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
    6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
    8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
    '.': '00000 00000 00000 00000 00000 01100 01100', ',': '00000 00000 00000 00000 01100 00100 01000',
    ':': '00000 01100 01100 00000 01100 01100 00000', '-': '00000 00000 00000 11111 00000 00000 00000',
    '!': '00100 00100 00100 00100 00100 00000 00100', '?': '01110 10001 00001 00010 00100 00000 00100',
    "'": '00100 00100 01000 00000 00000 00000 00000', '/': '00000 00001 00010 00100 01000 10000 00000',
    '&': '01100 10010 10100 01000 10101 10010 01101', '#': '01010 01010 11111 01010 11111 01010 01010',
    '(': '00010 00100 01000 01000 01000 00100 00010', ')': '01000 00100 00010 00010 00010 00100 01000',
    '+': '00000 00100 00100 11111 00100 00100 00000', '>': '01000 00100 00010 00001 00010 00100 01000',
    '<': '00010 00100 01000 10000 01000 00100 00010', '%': '11000 11001 00010 00100 01000 10011 00011',
    ' ': '00000 00000 00000 00000 00000 00000 00000',
  };
  const FONT = {};
  for (const ch in G) FONT[ch] = G[ch].split(' ').map((r) => r.split('').map(Number));

  // 3x5 digits for on-field jersey numbers
  const TINY = {
    0: '111 101 101 101 111', 1: '010 110 010 010 111', 2: '111 001 111 100 111', 3: '111 001 011 001 111', 4: '101 101 111 001 001',
    5: '111 100 111 001 111', 6: '111 100 111 101 111', 7: '111 001 010 010 010', 8: '111 101 111 101 111', 9: '111 101 111 001 111',
  };
  function drawTiny(ctx, str, x, y, color, outline) {
    str = String(str);
    const w = str.length * 4 - 1;
    x = Math.round(x - w / 2); y = Math.round(y);
    // outline hugs the digits (no box behind them)
    for (const pass of outline ? [0, 1] : [1]) {
      ctx.fillStyle = pass ? color : outline;
      for (let i = 0; i < str.length; i++) {
        const g = TINY[str[i]];
        if (!g) continue;
        const rows = g.split(' ');
        for (let j = 0; j < 5; j++) for (let k = 0; k < 3; k++) if (rows[j][k] === '1') {
          if (pass) ctx.fillRect(x + i * 4 + k, y + j, 1, 1);
          else ctx.fillRect(x + i * 4 + k - 1, y + j - 1, 3, 3);
        }
      }
    }
  }

  function textWidth(str, scale = 1) { return String(str).length * 6 * scale - scale; }

  function drawText(ctx, str, x, y, opt = {}) {
    const scale = opt.scale || 1, color = opt.color || '#fff';
    str = String(str).toUpperCase();
    let w = textWidth(str, scale);
    if (opt.align === 'center') x -= Math.floor(w / 2);
    else if (opt.align === 'right') x -= w;
    x = Math.round(x); y = Math.round(y);
    const passes = opt.shadow ? [[opt.shadow, scale, scale], [color, 0, 0]] : [[color, 0, 0]];
    for (const [c, ox, oy] of passes) {
      ctx.fillStyle = c;
      let cx = x;
      for (const ch of str) {
        const g = FONT[ch] || FONT['?'];
        for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r][q]) ctx.fillRect(cx + q * scale + ox, y + r * scale + oy, scale, scale);
        cx += 6 * scale;
      }
    }
    return w;
  }

  // ---------------------------------------------------------------- pixel map renderer with auto outline
  function renderMap(rows, pal, outline = '#141414') {
    const h = rows.length, w = Math.max(...rows.map((r) => r.length));
    const c = document.createElement('canvas');
    c.width = w + 2; c.height = h + 2;
    const x = c.getContext('2d');
    const filled = (i, j) => j >= 0 && j < h && i >= 0 && i < w && rows[j][i] && rows[j][i] !== '.' && pal[rows[j][i]];
    if (outline) {
      x.fillStyle = outline;
      for (let j = -1; j <= h; j++) for (let i = -1; i <= w; i++) {
        if (filled(i, j)) continue;
        if (filled(i - 1, j) || filled(i + 1, j) || filled(i, j - 1) || filled(i, j + 1)) x.fillRect(i + 1, j + 1, 1, 1);
      }
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const ch = rows[j][i];
      if (ch && ch !== '.' && pal[ch]) { x.fillStyle = pal[ch]; x.fillRect(i + 1, j + 1, 1, 1); }
    }
    return c;
  }

  // ---------------------------------------------------------------- field player sprites (facing right)
  const BODY = [
    '.hhhh..',
    'hhhhHh.',
    'hhhhsm.',
    '.hhssm.',
    '.jjjj..',
    'jjnnjj.',
    'jjjjjjs',
    'sjjjj..',
    '.pppp..',
  ];
  const LEGS = [
    ['.pp.pp.', '.kk.kk.', '.bb.bb.'],
    ['pp..pp.', 'kk...kk', 'bb...bb'],
    ['..ppp..', '..kk...', '.bbb...'],
  ];
  const REACH = [
    's.....s.',
    'j.hhhh.j',
    'jhhhhHhj',
    '.hhhhsm.',
    '..hhssm.',
    '..jjjj..',
    '.jjnnjj.',
    '.jjjjjj.',
    '..jjjj..',
    '..pppp..',
  ];
  const SKIN = ['#f4d0b0', '#e3b08a', '#c88d63', '#a56c43', '#7d4e2d', '#55331d'];
  const HAIR = ['#1b1b1b', '#3b2416', '#6b4423', '#c9a25a', '#9c3d1c', '#8a8a8a'];
  const spriteCache = {};

  // kit: {helmet, jersey, trim, pants, socks}, and optionally stripe: a second helmet color, as on the team logo
  function playerSprite(kit, skin, frame) {
    const key = `${kit.helmet}${kit.jersey}${kit.trim}${kit.pants}${kit.socks}|${skin}|${frame}|${kit.stripes ? 1 : 0}|${kit.stripe || ''}`;
    if (spriteCache[key]) return spriteCache[key];
    const pal = {
      c: kit.stripe, h: kit.helmet, H: U.shade(kit.helmet, 0.45), m: '#d9d9d9', s: SKIN[skin] || SKIN[2],
      j: kit.jersey, n: kit.trim, p: kit.pants, k: kit.socks, b: '#151515',
    };
    // frame 3 = arms raised (catching, throwing, swatting at the ball); 4 and 5 = the same while running
    let rows = frame >= 3 ? REACH.concat(LEGS[frame - 3].map((r) => '.' + r)) : BODY.concat(LEGS[frame % 3]);
    if (kit.stripes) rows = rows.map((r) => [...r].map((ch, i) => (ch === 'n' || ch === 'j' ? (i % 2 ? 'n' : 'j') : ch)).join('')); // officials
    if (kit.stripe) rows = rows.map((r) => r.replace('hhhhHh', 'ccchHh'));
    const right = renderMap(rows, pal);
    const left = document.createElement('canvas');
    left.width = right.width; left.height = right.height;
    const lx = left.getContext('2d');
    lx.translate(right.width, 0); lx.scale(-1, 1); lx.drawImage(right, 0, 0);
    return (spriteCache[key] = { right, left });
  }

  // ---------------------------------------------------------------- portraits (24x24)
  const portraitCache = {};
  function portraitURL(p, teamOverride) {
    const tid = teamOverride !== undefined ? teamOverride : (p.team !== null && p.team !== undefined ? p.team : p.lastTeam);
    const t = tid !== null && tid !== undefined ? League.team(tid) : { c1: '#555b66', c2: '#cfd3d8' };
    const key = `${p.id}|${t.c1}|${p.age >= 33 ? 'o' : ''}`;
    if (portraitCache[key]) return portraitCache[key];
    const f = p.face || { skin: 2, hair: 1, hc: 0, beard: 0, eye: 0, brow: 0 };
    const S = 24;
    const grid = [];
    for (let j = 0; j < S; j++) grid.push(new Array(S).fill('.'));
    const set = (i, j, ch) => { if (i >= 0 && i < S && j >= 0 && j < S) grid[j][i] = ch; };
    const rect = (x0, y0, w, h, ch) => { for (let j = y0; j < y0 + h; j++) for (let i = x0; i < x0 + w; i++) set(i, j, ch); };
    // shoulders / jersey
    for (let j = 19; j < 24; j++) { const inset = Math.max(0, 21 - j); rect(1 + inset, j, 22 - inset * 2, 1, 'j'); }
    rect(9, 18, 6, 1, 'j');
    // collar V
    set(10, 19, 'c'); set(13, 19, 'c'); set(11, 20, 'c'); set(12, 20, 'c'); set(11, 19, 'S'); set(12, 19, 'S');
    rect(3, 21, 2, 3, 'J'); rect(19, 21, 2, 3, 'J');
    // neck
    rect(9, 15, 6, 4, 'S');
    // head
    rect(7, 4, 10, 12, 's');
    rect(6, 6, 12, 8, 's');
    set(7, 4, '.'); set(16, 4, '.');
    rect(8, 16, 8, 1, 's');
    // ears
    rect(5, 9, 1, 3, 's'); rect(18, 9, 1, 3, 's');
    set(5, 10, 'S'); set(18, 10, 'S');
    // jaw shading
    rect(7, 15, 1, 1, 'S'); rect(16, 15, 1, 1, 'S');
    // hair
    const hs = f.hair;
    if (hs === 0) { rect(7, 3, 10, 2, 'r'); rect(6, 5, 1, 2, 'r'); rect(17, 5, 1, 2, 'r'); }
    else if (hs === 1) { rect(7, 2, 10, 3, 'r'); rect(6, 4, 12, 2, 'r'); rect(6, 6, 1, 2, 'r'); rect(17, 6, 1, 2, 'r'); }
    else if (hs === 2) { rect(7, 0, 10, 5, 'r'); rect(6, 4, 1, 4, 'r'); rect(17, 4, 1, 4, 'r'); }
    else if (hs === 3) { rect(5, 1, 14, 5, 'r'); rect(4, 3, 16, 5, 'r'); rect(4, 8, 2, 3, 'r'); rect(18, 8, 2, 3, 'r'); set(5, 1, '.'); set(18, 1, '.'); }
    else if (hs === 4) { /* bald */ set(9, 5, 'L'); set(10, 5, 'L'); }
    else if (hs === 5) {
      rect(7, 2, 10, 3, 'r'); rect(6, 4, 12, 2, 'r');
      for (const i of [5, 7, 16, 18]) rect(i, 6, 1, i === 5 || i === 18 ? 9 : 2, 'r');
      for (const i of [6, 17]) rect(i, 6, 1, 6, 'r');
    }
    else if (hs === 6) { rect(7, 2, 10, 3, 'r'); rect(6, 4, 12, 2, 'r'); rect(12, 5, 6, 2, 'r'); rect(6, 6, 1, 2, 'r'); rect(17, 6, 1, 3, 'r'); }
    else { rect(7, 2, 10, 3, 'r'); rect(6, 5, 12, 2, 'c'); rect(6, 4, 12, 1, 'r'); }
    // brows
    const by = f.brow ? 8 : 9;
    rect(8, by, 3, 1, 'r'); rect(13, by, 3, 1, 'r');
    // eyes
    if (f.eye === 0) { set(9, 10, 'e'); set(10, 10, 'e'); set(13, 10, 'e'); set(14, 10, 'e'); set(8, 10, 'w'); set(15, 10, 'w'); }
    else if (f.eye === 1) { set(9, 10, 'e'); set(14, 10, 'e'); set(9, 11, 'e'); set(14, 11, 'e'); set(10, 10, 'w'); set(13, 10, 'w'); }
    else { rect(8, 10, 3, 1, 'e'); rect(13, 10, 3, 1, 'e'); set(9, 10, 'w'); set(14, 10, 'w'); }
    // nose
    set(11, 11, 'S'); set(12, 12, 'S'); set(11, 12, 'S'); set(11, 13, 'S'); set(12, 13, 'S');
    // mouth
    rect(10, 14, 4, 1, 'M');
    // beard
    if (f.beard === 1) { for (let i = 7; i <= 16; i += 2) set(i, 14, 'S'); for (let i = 8; i <= 15; i += 2) set(i, 15, 'S'); set(9, 16, 'S'); set(14, 16, 'S'); }
    else if (f.beard === 2) { rect(7, 13, 1, 3, 'r'); rect(16, 13, 1, 3, 'r'); rect(8, 15, 8, 2, 'r'); rect(9, 13, 6, 1, 'r'); rect(10, 14, 4, 1, 'M'); }
    else if (f.beard === 3) { rect(10, 15, 4, 2, 'r'); rect(10, 13, 4, 1, 'r'); }
    // grey hair for veterans
    const hairCol = p.age >= 33 && f.hc < 3 && f.hair !== 4 ? U.shade(HAIR[f.hc], 0.35) : HAIR[f.hc];
    const sk = SKIN[f.skin] || SKIN[2];
    const pal = {
      j: t.c1, J: U.shade(t.c1, -0.25), c: t.c2, s: sk, S: U.shade(sk, -0.18), L: U.shade(sk, 0.25),
      r: hairCol, e: '#1a1a1a', w: '#f4f4f4', M: U.shade(sk, -0.4),
    };
    const canvas = renderMap(grid.map((r) => r.join('')), pal, '#121212');
    return (portraitCache[key] = canvas.toDataURL());
  }

  // ---------------------------------------------------------------- icons
  const iconCache = {};
  const ICONS = {
    ring: [
      '...dd...',
      '..dwwd..',
      '...dd...',
      '.gGGGGg.',
      'gG....Gg',
      'g......g',
      'g......g',
      'gG....Gg',
      '.gGGGGg.',
    ],
    trophy: [
      'gggggggg',
      'gGGGGGGg',
      'GgGGGGgG',
      'G.gGGg.G',
      '..gGGg..',
      '...gg...',
      '...gg...',
      '..gggg..',
      '.bbbbbb.',
    ],
    star: [
      '...gg...',
      '...gg...',
      'gggGGggg',
      '.gGGGGg.',
      '..gGGg..',
      '.gGggGg.',
      '.gg..gg.',
    ],
    medal: [
      'rr....rr',
      '.rr..rr.',
      '..rrrr..',
      '..gggg..',
      '.gGGGGg.',
      '.gGwGGg.',
      '.gGGGGg.',
      '..gggg..',
    ],
    hof: [
      '..gggg..',
      '.gGGGGg.',
      'gGwGGwGg',
      'gGGGGGGg',
      '.gGwwGg.',
      '..gggg..',
      '.bbbbbb.',
      'bbbbbbbb',
    ],
    shield: [
      'gggggggg',
      'gGGGGGGg',
      'gGwGGGGg',
      'gGwGGGGg',
      'gGGGGGGg',
      '.gGGGGg.',
      '..gGGg..',
      '...gg...',
    ],
    fball: [
      '...gggg...',
      '.ggGwwGgg.',
      'gGGGwwGGGg',
      'gGGGwwGGGg',
      '.ggGwwGgg.',
      '...gggg...',
    ],
    badge: [
      '.gggggg.',
      'gGGGGGGg',
      'gGwwwGGg',
      'gGwGGwGg',
      'gGwwwGGg',
      'gGwGwGGg',
      'gGwGGwGg',
      '.gggggg.',
    ],
    ball: [
      '..bbbb..',
      '.bBwwBb.',
      'bBBwwBBb',
      '.bBwwBb.',
      '..bbbb..',
    ],
  };
  function iconURL(name, tint, gem) {
    const key = name + (tint || '') + (gem || '');
    if (iconCache[key]) return iconCache[key];
    const gold = tint || '#f2c230';
    const pal = { g: U.shade(gold, -0.25), G: gold, w: '#ffffff', d: gem || '#7fd7ff', b: '#6b4b2a', B: '#8a5d32', r: '#c8102e' };
    if (name === 'ball') { pal.b = '#5a3818'; pal.B = '#8b5a2b'; }
    return (iconCache[key] = renderMap(ICONS[name], pal, '#121212').toDataURL());
  }

  // team logo: helmet in team colors
  const logoCache = {};
  const HELMET = [
    '....hhhhhh....',
    '..hhhHHhhhhh..',
    '.hhhHHhhhhhhh.',
    'hhhhhhhhhhhhhh',
    'cccccccccccchh',
    'hhhhhhhhhhhhhh',
    'hhhhhhhhhh.mmm',
    'hhhhhhhhh..m.m',
    '.hhhhhhhh..mmm',
    '..hhhhhhh...m.',
    '...hhh.hh.....',
  ];
  // a checkered stripe, two rows high, for a team with `check`
  const CHECKED = HELMET.map((r, i) => (i === 4 ? 'chchchchchchhh' : i === 5 ? 'hchchchchchchh' : r));
  function teamLogoURL(tid) {
    const t = League.team(tid);
    if (logoCache[tid + t.c1]) return logoCache[tid + t.c1];
    const pal = { h: t.c1, H: U.shade(t.c1, 0.45), c: t.c2, m: '#d0d0d0' };
    return (logoCache[tid + t.c1] = renderMap(t.check ? CHECKED : HELMET, pal, '#101010').toDataURL());
  }
  function teamLogoCanvas(t) {
    const pal = { h: t.c1, H: U.shade(t.c1, 0.45), c: t.c2, m: '#d0d0d0' };
    return renderMap(t.check ? CHECKED : HELMET, pal, '#101010');
  }

  return { drawText, drawTiny, textWidth, playerSprite, portraitURL, iconURL, teamLogoURL, teamLogoCanvas, renderMap, SKIN };
})();
