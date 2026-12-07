// Cellbound — scenery: day/night, weather, ground detail and pets. Browser only (drawn by game.js and net.js).
// Everything here is cosmetic: it never changes the rules, so it is not part of the server engine.
'use strict';

// ---------- day and night ----------
// One in-game day lasts 24 real minutes, the same for everyone (it follows the real clock).
// Weather changes every 8 minutes: mostly clear, sometimes rain or fog.
const DAY_MS = 24 * 60 * 1000, WEATHER_MS = 8 * 60 * 1000;
const smoothStep = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
function skyState(t = Date.now()) {
  const ph = (t % DAY_MS) / DAY_MS; // 0 = midnight, 0.5 = noon
  const light = smoothStep(0.2, 0.3, ph) * (1 - smoothStep(0.72, 0.82, ph));
  const dusk = Math.min(1, Math.max(0, 1 - Math.abs(ph - 0.77) / 0.06) + Math.max(0, 1 - Math.abs(ph - 0.25) / 0.05));
  const name = light > 0.9 ? 'Day' : light < 0.1 ? 'Night' : ph < 0.5 ? 'Dawn' : 'Dusk';
  const slot = Math.floor(t / WEATHER_MS), roll = mulberry32(slot * 7919 + 13)();
  const weather = roll < 0.58 ? 'clear' : roll < 0.82 ? 'rain' : 'fog';
  const within = (t % WEATHER_MS) / WEATHER_MS, wk = Math.max(0, Math.min(1, within / 0.06, (1 - within) / 0.06));
  const h = Math.floor(ph * 24), m = Math.floor((ph * 24 - h) * 60);
  return { ph, light, dusk, name, weather, wk, clock: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}
const skyOn = () => settings.sky !== false;
let nightCv = null;
// Screen-space pass after the world is drawn. lights: [screenX, screenY, radius, warm]
function drawSky(g, sw, sh, t, lights) {
  if (!skyOn()) return;
  const S = skyState(), wet = S.weather === 'rain' ? S.wk : 0, fog = S.weather === 'fog' ? S.wk : 0;
  if (wet) { g.fillStyle = `rgba(30,40,60,${0.14 * wet})`; g.fillRect(0, 0, sw, sh); }
  if (S.dusk > 0) { g.fillStyle = `rgba(255,120,40,${0.12 * S.dusk})`; g.fillRect(0, 0, sw, sh); }
  const dark = (1 - S.light) * 0.68;
  if (dark > 0.02) {
    const q = 0.5, w = Math.ceil(sw * q), h = Math.ceil(sh * q);
    nightCv = nightCv || document.createElement('canvas');
    if (nightCv.width !== w || nightCv.height !== h) { nightCv.width = w; nightCv.height = h; }
    const n = nightCv.getContext('2d');
    n.globalCompositeOperation = 'source-over'; n.clearRect(0, 0, w, h);
    n.fillStyle = `rgba(8,12,36,${dark})`; n.fillRect(0, 0, w, h);
    n.globalCompositeOperation = 'destination-out';
    lights.forEach(([x, y, r]) => { const gr = n.createRadialGradient(x * q, y * q, 0, x * q, y * q, r * q); gr.addColorStop(0, 'rgba(0,0,0,.85)'); gr.addColorStop(0.45, 'rgba(0,0,0,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = gr; n.fillRect(x * q - r * q, y * q - r * q, r * q * 2, r * q * 2); });
    g.drawImage(nightCv, 0, 0, sw, sh);
    g.globalCompositeOperation = 'lighter';
    lights.forEach(([x, y, r, warm]) => { if (!warm) return; const gr = g.createRadialGradient(x, y, 0, x, y, r * 0.7); gr.addColorStop(0, `rgba(255,170,70,${0.22 * dark})`); gr.addColorStop(1, 'rgba(255,170,70,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); });
    g.globalCompositeOperation = 'source-over';
    // a few stars in the darkest hours, only where the vignette is
    if (S.light < 0.05 && fx() !== 'off') for (let i = 0; i < 18; i++) { const sx = (i * 197.3) % sw, sy = (i * 71.9) % (sh * 0.25); g.fillStyle = `rgba(255,255,230,${0.25 + 0.2 * Math.sin(t / 700 + i)})`; g.fillRect(sx, sy, 1.5, 1.5); }
  }
  if (fog) {
    for (let i = 0; i < 6; i++) { const fx0 = ((i * 271 + t / 90) % (sw + 400)) - 200, fy0 = (i * 157) % sh, R = 160 + (i % 3) * 60; const gr = g.createRadialGradient(fx0, fy0, 0, fx0, fy0, R); gr.addColorStop(0, `rgba(215,222,228,${0.22 * fog})`); gr.addColorStop(1, 'rgba(215,222,228,0)'); g.fillStyle = gr; g.fillRect(fx0 - R, fy0 - R, R * 2, R * 2); }
    g.fillStyle = `rgba(210,218,225,${0.12 * fog})`; g.fillRect(0, 0, sw, sh);
  }
  if (wet && fx() !== 'off' && !settings.reducedMotion) {
    const n = Math.round(220 * wet * Math.min(1.5, Math.max(0.7, sw * sh / 400000)));
    g.strokeStyle = 'rgba(200,215,240,.55)'; g.lineWidth = 1.4; g.beginPath();
    for (let i = 0; i < n; i++) { const y = ((i * 53.7 + t * 0.9) % (sh + 40)) - 20, x = ((i * 137.9 + t * 0.18) % (sw + 40)) - 20; g.moveTo(x, y); g.lineTo(x - 4, y + 15); }
    g.stroke();
  }
}

// ---------- ground detail ----------
// Lily pads, reeds by the water, bushes, grass tufts and stones. Built once from the map; purely visual.
let decor = null, shadeCv = null;
function buildDecor() {
  decor = []; const r = mulberry32(4242);
  const used = new Set([...nodes, ...objects, ...npcs, ...props].map((e) => e.x + ',' + e.y));
  const isWater = (x, y) => tileAt(x, y) === T.WATER;
  const nearWater = (x, y) => isWater(x + 1, y) || isWater(x - 1, y) || isWater(x, y + 1) || isWater(x, y - 1);
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    const t = tileAt(x, y), k = r(), s = r();
    if (used.has(x + ',' + y)) continue;
    if (t === T.WATER) { if (k < 0.05) decor.push({ x, y, k: 'lily', s }); continue; }
    if (t === T.GRASS) {
      if (nearWater(x, y) && k < 0.4) decor.push({ x, y, k: 'reeds', s });
      else if (k < 0.035) decor.push({ x, y, k: 'bush', s });
      else if (k < 0.11) decor.push({ x, y, k: 'tuft', s });
      else if (k < 0.125) decor.push({ x, y, k: 'stone', s });
    } else if (t === T.MUD || t === T.BOG) { if (k < 0.12) decor.push({ x, y, k: 'reeds', s, dark: true }); }
    else if (t === T.ROCKY || t === T.SAND || t === T.CAVE) { if (k < 0.07) decor.push({ x, y, k: 'pebbles', s }); }
    else if (t === T.ASH) { if (k < 0.08) decor.push({ x, y, k: 'ember', s }); }
  }
  // soft light and dark patches over grass, and deeper water away from the shore (one pixel per tile, smoothed when drawn)
  shadeCv = document.createElement('canvas'); shadeCv.width = MAP_W; shadeCv.height = MAP_H;
  const g = shadeCv.getContext('2d'), dist = (x, y) => { for (let d = 1; d <= 4; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) { const tt = tileAt(x + dx, y + dy); if (tt !== T.WATER && tt !== T.BRIDGE && tt !== undefined) return d; } return 5; };
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const t = tileAt(x, y);
    if (t === T.GRASS) { const n = Math.sin(x * 0.31 + Math.cos(y * 0.23) * 2) * Math.cos(y * 0.27 - Math.sin(x * 0.19)) ; g.fillStyle = n > 0 ? `rgba(255,250,190,${n * 0.09})` : `rgba(0,25,0,${-n * 0.18})`; g.fillRect(x, y, 1, 1); }
    else if (t === T.WATER) { g.fillStyle = `rgba(0,15,50,${Math.min(4, dist(x, y) - 1) * 0.09})`; g.fillRect(x, y, 1, 1); }
  }
}
function drawGroundDetail(g, ox, oy, x0, y0, x1, y1, t) {
  if (!decor) buildDecor();
  g.save(); g.imageSmoothingEnabled = true; g.drawImage(shadeCv, 0, 0, MAP_W, MAP_H, -ox, -oy, MAP_W * TILE, MAP_H * TILE); g.restore();
  for (const d of decor) { if (d.x < x0 - 1 || d.x > x1 || d.y < y0 - 1 || d.y > y1) continue; drawDecor(g, d, d.x * TILE - ox, d.y * TILE - oy, t); }
}
function drawDecor(g, d, X, Y, t) {
  const cx = X + 8 + d.s * 16, cy = Y + 10 + ((d.s * 7) % 1) * 14;
  switch (d.k) {
    case 'lily': g.fillStyle = '#3f8a3a'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 5, 0.5, Math.PI * 2); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(cx - 1.5, cy - 1.5, 2, 0, 7); g.fill(); if (d.s < 0.35) { g.fillStyle = '#f0b0d0'; g.beginPath(); g.arc(cx + 1, cy - 1, 2, 0, 7); g.fill(); } break;
    case 'reeds': { const sway = Math.sin(t / 700 + d.x) * 1.2; for (let i = 0; i < 4; i++) { const bx = cx - 5 + i * 3.4, h = 10 + ((d.s * 13 + i * 3) % 6); g.strokeStyle = d.dark ? '#4a5a2a' : '#5a8a3a'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(bx, cy + 8); g.quadraticCurveTo(bx, cy + 2, bx + sway, cy + 8 - h); g.stroke(); if (i % 2) { g.fillStyle = '#6a4424'; g.fillRect(bx + sway - 1.2, cy + 7 - h, 2.4, 4); } } break; }
    case 'bush': g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(cx + 2, cy + 7, 9, 3, 0, 0, 7); g.fill();
      [[-4, 2, 5.5], [4, 2, 5.5], [0, -2, 6.5]].forEach(([dx, dy, r]) => { g.fillStyle = '#2f5e2a'; g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, 7); g.fill(); });
      g.fillStyle = '#4a7e3a'; g.beginPath(); g.arc(cx - 2, cy - 4, 3, 0, 7); g.fill();
      if (d.s < 0.3) { g.fillStyle = '#c8303a'; [[-3, 1], [3, -1], [1, 3]].forEach(([dx, dy]) => { g.beginPath(); g.arc(cx + dx, cy + dy, 1.2, 0, 7); g.fill(); }); } break;
    case 'tuft': g.strokeStyle = d.s < 0.5 ? '#6aa04a' : '#3e6e2e'; g.lineWidth = 1.2; g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(cx + i * 1.5, cy + 4); g.lineTo(cx + i * 2.6, cy - 2 - (2 - Math.abs(i)) * 1.5); } g.stroke(); break;
    case 'stone': g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(cx + 1, cy + 3, 5, 2, 0, 0, 7); g.fill(); g.fillStyle = '#8a857c'; g.beginPath(); g.ellipse(cx, cy + 1, 4, 3, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(cx - 1, cy, 1.8, 1, 0, 0, 7); g.fill(); break;
    case 'pebbles': g.fillStyle = 'rgba(40,36,30,.45)'; [[0, 0, 2], [4, 2, 1.5], [-3, 3, 1.3]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, 7); g.fill(); }); break;
    case 'ember': { const f = 0.4 + 0.3 * Math.sin(t / 300 + d.x * 3); g.strokeStyle = `rgba(255,${110 + d.s * 60},40,${f})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - 5, cy); g.lineTo(cx - 1, cy + 2); g.lineTo(cx + 4, cy - 1); g.stroke(); break; }
  }
}

// ---------- pets ----------
// Draws a pet at tile pixel position (X, Y), facing right unless face < 0.
function drawPet(g, id, X, Y, t, face, moving) {
  const P = PETS[id]; if (!P) return;
  const hop = moving && !settings.reducedMotion ? Math.abs(Math.sin(t / 90)) * 3 : Math.sin(t / 500) * 0.5;
  const cx = X + 16, by = Y + 26;
  g.save(); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx, by + 1, 7, 2.5, 0, 0, 7); g.fill();
  g.translate(cx, by - hop); if (face < 0) g.scale(-1, 1);
  g.lineWidth = 1; g.strokeStyle = '#1a1208'; g.lineJoin = 'round'; g.lineCap = 'round';
  const c = P.c, lt = shadeHex(c, 0.35), dk = shadeHex(c, -0.35);
  const circ = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); };
  const ell = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); g.stroke(); };
  const eye = (x, y, col = '#111') => { g.fillStyle = col; g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6); };
  switch (P.kind) {
    case 'squirrel': g.strokeStyle = '#1a1208'; g.lineWidth = 5.5; g.beginPath(); g.moveTo(-3, -2); g.quadraticCurveTo(-11, -4, -8, -13); g.stroke(); g.strokeStyle = lt; g.lineWidth = 3.5; g.stroke(); g.lineWidth = 1;
      ell(0, -3, 5, 3.8, c); circ(4.5, -7, 3, c); eye(5.5, -7.5); g.fillStyle = c; g.beginPath(); g.moveTo(3, -9); g.lineTo(3.8, -12); g.lineTo(5, -9.5); g.fill(); break;
    case 'mole': ell(0, -3, 6, 4, c); g.fillStyle = '#f0a0a8'; g.beginPath(); g.arc(6, -3, 1.6, 0, 7); g.fill(); g.fillStyle = '#e8c8b0'; g.fillRect(2, -0.5, 2, 1.5); g.fillRect(-3, -0.5, 2, 1.5); eye(3.5, -4.5, '#000'); break;
    case 'otter': ell(-1, -3, 7, 3.2, c); g.strokeStyle = '#1a1208'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(-7, -3); g.quadraticCurveTo(-11, -1, -13, -3); g.stroke(); g.strokeStyle = c; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; circ(6, -6, 3, c); g.fillStyle = lt; g.beginPath(); g.arc(7, -5, 1.6, 0, 7); g.fill(); eye(6.5, -7); break;
    case 'chick': circ(0, -4, 4.8, c); circ(3, -8.5, 3, c); g.fillStyle = '#e86a20'; g.beginPath(); g.moveTo(5.5, -9); g.lineTo(8, -8); g.lineTo(5.5, -7); g.fill(); eye(4, -9.5); g.fillStyle = lt; g.beginPath(); g.ellipse(-1, -4, 2.5, 1.6, -0.4, 0, 7); g.fill(); break;
    case 'beetle': g.strokeStyle = '#1a1208'; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(i * 3, -1); g.lineTo(i * 3 - 1, 1.5); g.stroke(); } ell(0, -4, 5.5, 3.8, c); g.beginPath(); g.moveTo(-5, -4); g.lineTo(5, -4); g.stroke(); circ(5.8, -4, 1.8, dk); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(-3, -7, 3, 1.2); break;
    case 'hound': { const wag = Math.sin(t / 80) * 2; g.strokeStyle = '#1a1208'; g.lineWidth = 2; g.beginPath(); g.moveTo(-5, -5); g.lineTo(-8, -9 + wag); g.stroke(); g.lineWidth = 1; [-4, 3].forEach((lx) => { g.fillStyle = dk; g.fillRect(lx, -2, 2, 3); }); ell(0, -4, 6, 3.3, c); circ(5.5, -8, 3.2, c); g.fillStyle = dk; g.beginPath(); g.ellipse(4, -10, 1.4, 2.6, 0.4, 0, 7); g.fill(); eye(6.5, -8.5); g.fillStyle = '#111'; g.fillRect(8, -7.5, 1.4, 1.2); break; }
    case 'wyrm': for (let i = 4; i >= 0; i--) { const sx = -8 + i * 3.4, sy = -3 + Math.sin(t / 200 + i) * 1.5; circ(sx, sy, 1.8 + i * 0.45, i === 4 ? lt : c); } eye(7.5, -4.5, '#ffd34a'); break;
    case 'wisp': { const fl = Math.sin(t / 120) * 1.2, gy = -10 + Math.sin(t / 300) * 2; if (fx() !== 'off') { const gr = g.createRadialGradient(0, gy, 1, 0, gy, 10); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(184,160,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, gy, 10, 0, 7); g.fill(); } g.fillStyle = c; g.beginPath(); g.moveTo(-3, gy + 3); g.quadraticCurveTo(0, gy - 8 - fl, 3, gy + 3); g.closePath(); g.fill(); g.stroke(); eye(-1, gy, '#2a1a4a'); eye(1.5, gy, '#2a1a4a'); break; }
    case 'golem': [[-4, -3, 3.4], [3, -3, 3.4], [0, -8, 4.2]].forEach(([x, y, r]) => { g.fillStyle = '#5a4a44'; g.beginPath(); g.moveTo(x - r, y + r * 0.6); g.lineTo(x - r * 0.6, y - r); g.lineTo(x + r * 0.7, y - r * 0.8); g.lineTo(x + r, y + r * 0.6); g.closePath(); g.fill(); g.stroke(); }); g.fillStyle = `rgba(255,${140 + Math.sin(t / 150) * 50},40,1)`; g.fillRect(0.5, -9, 1.6, 1.6); g.fillRect(3, -9, 1.6, 1.6); break;
  }
  g.restore();
}
