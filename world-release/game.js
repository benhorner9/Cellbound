// Cellbound — browser UI: rendering, input, panels, dialogue and local saves.
// Game rules live in core.js and auto.js; this file draws them and turns taps into actions.
'use strict';
const $ = (id) => document.getElementById(id);
// Environments: any host not listed here is treated as development and shows a DEV badge.
// Add the production domain once hosting is chosen (see docs/ENVIRONMENTS.md).
const PROD_HOSTS = ['playcellbound.com', 'www.playcellbound.com'];
const IS_DEV = !PROD_HOSTS.includes(location.hostname);

// ---------- chat / UI helpers ----------
ui.chat = (text, color, kind) => {
  const el = $('chat'); const d = document.createElement('div'); d.style.color = color; d.textContent = text; d.dataset.t = Date.now(); d.dataset.k = kind || 'game'; el.appendChild(d);
  if (!el.classList.contains('big')) $('chatBtn').classList.add('unread');
  while (el.children.length > 81) el.removeChild(el.querySelector(':scope > :not(.cnote)'));
  el.scrollTop = el.scrollHeight;
};
ui.banner = (text) => {
  if (settings.levelCard !== false && / level \d+!$/.test(text)) return; // the level-up card says it instead
  const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); };
ui.reset = () => { hideMenu(); closeDialog(); if (openModal) closeModal(); };
ui.autoStarted = () => { if (isCompact()) $('side').classList.add('collapsed'); };
ui.bankChanged = () => { if (bankRedraw && openModal === 'bank') bankRedraw(); };
ui.persist = () => save();
// ---------- settings, sound and rare-drop feedback ----------
const SETTINGS_KEY = 'mireholt_settings';
const settings = Object.assign({ sound: true, shareRare: true, effects: 'full', reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches }, (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { return {}; } })());
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ } }
let audioCtx = null;
// Short synthesized chimes (no audio files). kind: 'log' (new collection entry) or a rarity name.
function chime(kind) {
  if (!settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const notes = { log: [660, 880], uncommon: [523, 659], rare: [523, 659, 784], 'very rare': [523, 659, 784, 1047], legendary: [392, 523, 659, 784, 1047] }[kind] || [660, 880];
    const t0 = audioCtx.currentTime;
    notes.forEach((f, i) => {
      const o = audioCtx.createOscillator(), gn = audioCtx.createGain(); o.type = 'triangle'; o.frequency.value = f;
      gn.gain.setValueAtTime(0.0001, t0 + i * 0.09); gn.gain.exponentialRampToValueAtTime(0.12, t0 + i * 0.09 + 0.02); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.09 + 0.35);
      o.connect(gn).connect(sfxDest()); o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.4);
    });
  } catch (e) { /* sound is optional */ }
}
// Combat sounds: short synthesized thuds, whooshes and clangs.
function sfx(kind) {
  if (!settings.sound) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audioCtx.currentTime, o = audioCtx.createOscillator(), gn = audioCtx.createGain();
    const P = { hit: ['square', 160, 70, 0.06, 0.09], crit: ['sawtooth', 220, 60, 0.08, 0.16], miss: ['sine', 500, 260, 0.03, 0.12], block: ['triangle', 900, 700, 0.06, 0.12], hurt: ['square', 120, 60, 0.05, 0.12], slam: ['sawtooth', 90, 40, 0.1, 0.3] }[kind] || ['sine', 400, 300, 0.03, 0.1];
    o.type = P[0]; o.frequency.setValueAtTime(P[1], t0); o.frequency.exponentialRampToValueAtTime(P[2], t0 + P[4]);
    gn.gain.setValueAtTime(P[3], t0); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + P[4]);
    o.connect(gn).connect(sfxDest()); o.start(t0); o.stop(t0 + P[4] + 0.02);
  } catch (e) { /* optional */ }
}
const fx = () => settings.effects; // 'full' | 'reduced' | 'off'
const particles = []; let shakeUntil = 0, shakeAmp = 0;
function burst(x, y, color, n) { if (fx() !== 'full' || settings.reducedMotion) return; for (let i = 0; i < n; i++) { const a = Math.random() * 7, v = 0.04 + Math.random() * 0.08; particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.05, t: performance.now(), c: color }); } }
let lastDropChime = 0;
ui.collection = () => { if (performance.now() - lastDropChime > 400) chime('log'); };
// Rare drops: sound now; with multiplayer (Block 08) they will also be shared in public chat when settings.shareRare is on.
ui.rareDrop = (d) => { lastDropChime = performance.now(); chime(d.rarity); };
ui.interact = (e) => {
  if (e.kind === 'npc') return talk(e);
  if (e.kind === 'lore') return showDialog(loreSpotDialog(e));
  if (e.kind === 'qspot') return showDialog(qspotDialog(e));
  if (STATIONS[e.type]) return openStation(e.type);
  ({ bank: openBank, board: readBoard, sign: readSign }[e.type] || (() => {}))();
};


// procedural item icons
const iconCache = {};
function iconURL(id) {
  if (iconCache[id]) return iconCache[id];
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  drawIcon(g, ITEMS[id]); return (iconCache[id] = c.toDataURL());
}
function shadeHex(hex, f) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, gg = n >> 8 & 255, b = n & 255; const m = (v) => clamp(Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f), 0, 255); return `rgb(${m(r)},${m(gg)},${m(b)})`; }
function hexA(hex, a) { const n = parseInt(hex.slice(1, 7), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; }
function drawIcon(g, it) {
  const c = it.c, dk = shadeHex(c, -0.4), lt = shadeHex(c, 0.35);
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5;
  switch (it.icon) {
    case 'coins': for (let i = 0; i < 3; i++) { g.fillStyle = i % 2 ? lt : c; g.beginPath(); g.ellipse(16, 22 - i * 5, 9, 4, 0, 0, 7); g.fill(); g.stroke(); } break;
    case 'log': g.save(); g.translate(16, 16); g.rotate(-0.6); g.fillStyle = c; g.fillRect(-12, -5, 22, 10); g.strokeRect(-12, -5, 22, 10); g.fillStyle = lt; g.beginPath(); g.ellipse(10, 0, 3, 5, 0, 0, 7); g.fill(); g.stroke(); g.strokeStyle = dk; g.beginPath(); g.moveTo(-9, -1); g.lineTo(5, -1); g.stroke(); g.restore(); break;
    case 'ore': g.fillStyle = '#6a625a'; g.beginPath(); g.moveTo(6, 22); g.lineTo(9, 10); g.lineTo(18, 6); g.lineTo(26, 12); g.lineTo(27, 23); g.lineTo(16, 27); g.closePath(); g.fill(); g.stroke(); g.fillStyle = c; [[12, 14], [19, 12], [21, 20], [13, 21]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }); break;
    case 'bar': g.fillStyle = c; g.beginPath(); g.moveTo(5, 22); g.lineTo(10, 12); g.lineTo(27, 12); g.lineTo(27, 18); g.lineTo(22, 26); g.lineTo(5, 26); g.closePath(); g.fill(); g.stroke(); g.fillStyle = lt; g.beginPath(); g.moveTo(5, 22); g.lineTo(10, 12); g.lineTo(27, 12); g.lineTo(22, 22); g.closePath(); g.fill(); g.stroke(); break;
    case 'fish': g.fillStyle = c; g.beginPath(); g.ellipse(14, 16, 10, 5.5, -0.3, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(23, 13); g.lineTo(29, 8); g.lineTo(28, 20); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#111'; g.beginPath(); g.arc(9, 15, 1.3, 0, 7); g.fill(); break;
    case 'sword': case 'dagger': { const L = it.icon === 'dagger' ? 13 : 19; g.save(); g.translate(16, 16); g.rotate(Math.PI / 4); g.fillStyle = c; g.fillRect(-2.5, -L + 4, 5, L); g.strokeRect(-2.5, -L + 4, 5, L); g.fillStyle = '#7a5a2a'; g.fillRect(-7, 4, 14, 3); g.strokeRect(-7, 4, 14, 3); g.fillStyle = '#4a3420'; g.fillRect(-1.5, 7, 3, 7); g.restore(); break; }
    case 'plate': g.fillStyle = c; g.beginPath(); g.moveTo(8, 6); g.lineTo(13, 8); g.lineTo(19, 8); g.lineTo(24, 6); g.lineTo(29, 12); g.lineTo(25, 15); g.lineTo(24, 27); g.lineTo(8, 27); g.lineTo(7, 15); g.lineTo(3, 12); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = dk; g.beginPath(); g.moveTo(16, 10); g.lineTo(16, 25); g.stroke(); break;
    case 'axe': g.strokeStyle = '#6a4a2a'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(8, 28); g.lineTo(22, 6); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(18, 8); g.quadraticCurveTo(30, 6, 28, 18); g.lineTo(20, 13); g.closePath(); g.fill(); g.stroke(); break;
    case 'pick': g.strokeStyle = '#6a4a2a'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(9, 28); g.lineTo(20, 8); g.stroke(); g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(8, 9); g.quadraticCurveTo(19, 2, 30, 12); g.stroke(); break;
    case 'net': g.strokeStyle = c; g.lineWidth = 1.5; g.beginPath(); g.arc(16, 13, 9, 0, 7); g.stroke(); for (let i = -6; i <= 6; i += 4) { g.beginPath(); g.moveTo(16 + i, 5); g.lineTo(16 + i, 21); g.moveTo(8, 13 + i); g.lineTo(24, 13 + i); g.stroke(); } g.strokeStyle = '#6a4a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(16, 22); g.lineTo(16, 30); g.stroke(); break;
    case 'amulet': g.strokeStyle = '#d8c070'; g.lineWidth = 1.5; g.beginPath(); g.arc(16, 11, 9, Math.PI * 0.1, Math.PI * 0.9, true); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.beginPath(); g.moveTo(16, 16); g.lineTo(22, 22); g.lineTo(16, 29); g.lineTo(10, 22); g.closePath(); g.fill(); g.stroke(); g.fillStyle = lt; g.fillRect(14, 20, 3, 3); break;
    case 'meat': g.fillStyle = c; g.beginPath(); g.ellipse(14, 18, 10, 8, -0.5, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#f0e8d8'; g.fillRect(21, 7, 4, 8); g.beginPath(); g.arc(25, 7, 2.5, 0, 7); g.arc(21, 6, 2.5, 0, 7); g.fill(); g.fillStyle = lt; g.beginPath(); g.ellipse(11, 15, 4, 2.5, -0.5, 0, 7); g.fill(); break;
    case 'tusk': g.fillStyle = c; g.beginPath(); g.moveTo(6, 26); g.quadraticCurveTo(10, 8, 26, 5); g.quadraticCurveTo(16, 14, 12, 27); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = dk; g.beginPath(); g.moveTo(9, 22); g.quadraticCurveTo(13, 12, 22, 8); g.stroke(); break;
    case 'tail': g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.moveTo(6, 24); g.bezierCurveTo(14, 4, 22, 30, 28, 8); g.stroke(); break;
    case 'hide': g.fillStyle = c; g.beginPath(); g.moveTo(6, 8); g.lineTo(12, 11); g.lineTo(20, 11); g.lineTo(26, 7); g.lineTo(24, 16); g.lineTo(27, 26); g.lineTo(18, 23); g.lineTo(10, 25); g.lineTo(5, 26); g.lineTo(8, 16); g.closePath(); g.fill(); g.stroke(); break;
    case 'scale': g.fillStyle = c; g.beginPath(); g.moveTo(16, 5); g.quadraticCurveTo(28, 18, 16, 28); g.quadraticCurveTo(4, 18, 16, 5); g.fill(); g.stroke(); g.strokeStyle = lt; g.beginPath(); g.moveTo(16, 9); g.lineTo(16, 24); g.stroke(); break;
    case 'eye': g.fillStyle = '#f0f0e0'; g.beginPath(); g.arc(16, 16, 10, 0, 7); g.fill(); g.stroke(); g.fillStyle = c; g.beginPath(); g.arc(16, 16, 6, 0, 7); g.fill(); g.fillStyle = '#111'; g.fillRect(15, 10, 2.5, 12); break;
    case 'core': { const gr = g.createRadialGradient(16, 16, 2, 16, 16, 12); gr.addColorStop(0, '#fff2a0'); gr.addColorStop(0.5, c); gr.addColorStop(1, '#5a1a0a'); g.fillStyle = gr; g.beginPath(); g.arc(16, 16, 11, 0, 7); g.fill(); g.stroke(); break; }
    case 'gem': g.fillStyle = c; g.beginPath(); g.moveTo(16, 5); g.lineTo(26, 13); g.lineTo(16, 28); g.lineTo(6, 13); g.closePath(); g.fill(); g.stroke(); g.fillStyle = lt; g.beginPath(); g.moveTo(16, 5); g.lineTo(21, 13); g.lineTo(11, 13); g.closePath(); g.fill(); g.strokeStyle = dk; g.beginPath(); g.moveTo(6, 13); g.lineTo(26, 13); g.stroke(); break;
    case 'bark': for (let i = 0; i < 3; i++) { g.fillStyle = i % 2 ? lt : c; g.beginPath(); g.roundRect(6 + i * 2, 8 + i * 6, 20, 5, 2); g.fill(); g.stroke(); } break;
    case 'resin': g.fillStyle = c; g.beginPath(); g.moveTo(16, 5); g.quadraticCurveTo(26, 18, 22, 24); g.quadraticCurveTo(16, 30, 10, 24); g.quadraticCurveTo(6, 18, 16, 5); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(13, 19, 2.5, 0, 7); g.fill(); break;
    case 'mushroom': g.fillStyle = '#e8dcc0'; g.fillRect(13, 15, 6, 12); g.strokeRect(13, 15, 6, 12); g.fillStyle = c; g.beginPath(); g.arc(16, 16, 11, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillStyle = lt; [[11, 11], [19, 9], [22, 13]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); }); break;
    case 'herb': g.strokeStyle = c; g.lineWidth = 3; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(16, 28); g.quadraticCurveTo(16 + i * 10, 16, 16 + i * 6, 5); g.stroke(); } break;
    case 'shell': g.fillStyle = c; g.beginPath(); g.moveTo(16, 26); g.lineTo(5, 12); g.quadraticCurveTo(16, 2, 27, 12); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = dk; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(16, 26); g.lineTo(16 + i * 5, 7 + Math.abs(i) * 2); g.stroke(); } break;
    case 'scroll': g.fillStyle = c; g.fillRect(8, 7, 16, 18); g.strokeRect(8, 7, 16, 18); g.fillStyle = shadeHex(c, -0.15); [[8, 6], [8, 25]].forEach(([x, y]) => { g.beginPath(); g.ellipse(16, y, 10, 2.6, 0, 0, 7); g.fill(); g.stroke(); }); g.strokeStyle = '#8a6a3a'; g.lineWidth = 1; for (let y = 11; y < 23; y += 3) { g.beginPath(); g.moveTo(11, y); g.lineTo(21 - (y % 2) * 3, y); g.stroke(); } g.fillStyle = '#c83a2a'; g.beginPath(); g.arc(20, 21, 2.2, 0, 7); g.fill(); break;
    case 'casket': g.fillStyle = c; g.fillRect(5, 12, 22, 14); g.strokeRect(5, 12, 22, 14); g.fillStyle = lt; g.beginPath(); g.moveTo(5, 12); g.quadraticCurveTo(16, 3, 27, 12); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#e8c440'; g.fillRect(14, 15, 4, 5); break;
    case 'bowl': g.fillStyle = '#8a6a4a'; g.beginPath(); g.arc(16, 15, 11, 0, Math.PI); g.closePath(); g.fill(); g.stroke(); g.fillStyle = c; g.beginPath(); g.ellipse(16, 15, 11, 3.5, 0, 0, 7); g.fill(); g.stroke(); break;
    case 'pie': g.fillStyle = '#c8a060'; g.beginPath(); g.ellipse(16, 18, 12, 7, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = c; g.beginPath(); g.ellipse(16, 16, 10, 5, 0, 0, 7); g.fill(); g.strokeStyle = dk; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(12 + i * 4, 14); g.lineTo(14 + i * 4, 18); g.stroke(); } break;
    case 'skewer': g.strokeStyle = '#8a6a4a'; g.lineWidth = 2; g.beginPath(); g.moveTo(5, 27); g.lineTo(27, 5); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; [[11, 21], [16, 16], [21, 11]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.stroke(); }); break;
    case 'rod': g.strokeStyle = c; g.lineWidth = 2.5; g.beginPath(); g.moveTo(6, 28); g.lineTo(26, 5); g.stroke(); g.strokeStyle = '#d8d8d8'; g.lineWidth = 1; g.beginPath(); g.moveTo(26, 5); g.quadraticCurveTo(30, 18, 24, 26); g.stroke(); break;
    case 'harpoon': g.strokeStyle = '#6a4a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(6, 28); g.lineTo(22, 10); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(28, 4); g.lineTo(18, 9); g.lineTo(23, 14); g.closePath(); g.fill(); g.stroke(); break;
    case 'mace': g.strokeStyle = '#6a4a2a'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(8, 28); g.lineTo(19, 13); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; g.beginPath(); g.arc(21, 10, 6.5, 0, 7); g.fill(); g.stroke(); g.fillStyle = lt; [[21, 3], [28, 10], [21, 17], [14, 10]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }); break;
    case 'spear': g.strokeStyle = '#6a4a2a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(4, 29); g.lineTo(23, 10); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(29, 3); g.lineTo(20, 9); g.lineTo(23, 12); g.closePath(); g.fill(); g.stroke(); break;
    case 'waraxe': g.strokeStyle = '#6a4a2a'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(8, 29); g.lineTo(20, 5); g.stroke(); g.fillStyle = c; g.strokeStyle = '#1a1410'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(18, 6); g.quadraticCurveTo(31, 4, 29, 20); g.quadraticCurveTo(22, 16, 15, 14); g.closePath(); g.fill(); g.stroke(); break;
    case 'greatsword': g.save(); g.translate(16, 16); g.rotate(Math.PI / 4); g.fillStyle = c; g.fillRect(-3, -15, 6, 22); g.strokeRect(-3, -15, 6, 22); g.fillStyle = '#7a5a2a'; g.fillRect(-8, 6, 16, 3); g.strokeRect(-8, 6, 16, 3); g.fillStyle = '#4a3420'; g.fillRect(-1.5, 9, 3, 6); g.restore(); break;
    case 'helm': g.fillStyle = c; g.beginPath(); g.arc(16, 17, 10, Math.PI, 0); g.lineTo(26, 24); g.lineTo(6, 24); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#1a1410'; g.fillRect(10, 17, 12, 3); break;
    case 'legs': g.fillStyle = c; g.beginPath(); g.moveTo(8, 5); g.lineTo(24, 5); g.lineTo(25, 28); g.lineTo(18, 28); g.lineTo(16, 13); g.lineTo(14, 28); g.lineTo(7, 28); g.closePath(); g.fill(); g.stroke(); break;
    case 'gloves': g.fillStyle = c; g.beginPath(); g.roundRect(9, 10, 14, 16, 4); g.fill(); g.stroke(); for (let i = 0; i < 3; i++) { g.beginPath(); g.roundRect(10 + i * 4.5, 4, 4, 9, 2); g.fill(); g.stroke(); } break;
    case 'boots': g.fillStyle = c; g.beginPath(); g.moveTo(9, 4); g.lineTo(18, 4); g.lineTo(18, 20); g.lineTo(27, 22); g.lineTo(27, 28); g.lineTo(9, 28); g.closePath(); g.fill(); g.stroke(); break;
    case 'shield': g.fillStyle = c; g.beginPath(); g.moveTo(16, 4); g.lineTo(27, 8); g.quadraticCurveTo(27, 22, 16, 29); g.quadraticCurveTo(5, 22, 5, 8); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = lt; g.beginPath(); g.moveTo(16, 7); g.lineTo(16, 25); g.moveTo(9, 13); g.lineTo(23, 13); g.stroke(); break;
    case 'ring': g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.arc(16, 19, 8, 0, 7); g.stroke(); g.fillStyle = lt; g.strokeStyle = '#1a1410'; g.lineWidth = 1.2; g.beginPath(); g.arc(16, 10, 4, 0, 7); g.fill(); g.stroke(); break;
    case 'cape': g.fillStyle = c; g.beginPath(); g.moveTo(10, 5); g.lineTo(22, 5); g.lineTo(27, 28); g.quadraticCurveTo(16, 24, 5, 28); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#d8c070'; g.fillRect(10, 5, 12, 3); break;
  }
}

// ---------- DOM UI ----------
let openModal = null; // 'bank' | 'shop' | 'craft'
let selectedTab = 'inv';

function renderInv() {
  const el = $('inv'); const used = player.inv.filter(Boolean).length, coins = invCount('coins');
  el.innerHTML = '';
  const grid = document.createElement('div'); grid.className = 'grid';
  player.inv.forEach((s, i) => {
    const d = document.createElement('div'); d.className = 'slot';
    if (s) {
      const it = ITEMS[s.id];
      d.innerHTML = `<img src="${iconURL(s.id)}" alt="">` + (it.stack ? `<span class="qty">${fmtQty(s.qty)}</span>` : '');
      d.title = itemTooltip(s.id);
      press(d, (e) => invClick(i, e), (e) => invMenu(i, e));
    }
    grid.appendChild(d);
  });
  el.appendChild(grid);
  const foot = document.createElement('div'); foot.className = 'packfoot';
  foot.innerHTML = `<span>🪙 <b>${coins.toLocaleString()}</b> coins</span><span title="Slots used">🎒 <b>${used}</b> / ${player.inv.length}</span>`; el.appendChild(foot);
  const tip = document.createElement('div'); tip.className = 'qj'; tip.style.textAlign = 'center'; tip.style.marginTop = '8px';
  tip.textContent = openModal === 'bank' ? 'Tap an item to bank it.' : openModal === 'shop' ? 'Tap an item to sell it.' : 'Tap an item to use it. Press and hold for more options.';
  el.appendChild(tip);
  dirty.inv = false;
}
const fmtQty = (n) => n >= 1e6 ? Math.floor(n / 1e6) + 'M' : n >= 1e5 ? Math.floor(n / 1e3) + 'K' : String(n);

function invPrimary(i) {
  const s = player.inv[i]; if (!s) return null; const it = ITEMS[s.id];
  if (openModal === 'bank') return ['Deposit', () => deposit(s.id)];
  if (openModal === 'shop') return [`Sell (${sellPrice(s.id)}c)`, () => sell(i)];
  if (it.heal) return ['Eat', () => eat(i)];
  if (it.open === 'casket') return ['Open', () => openCasket(i)];
  if (it.open === 'cluecasket') return ['Open', () => openClueCasket(i)];
  if (it.open === 'clue') return ['Read', () => showClue()];
  if (it.reads) return ['Read', () => showDialog(readQuestItem(s.id))];
  if (it.slot) return [ITEMS[s.id].slot === 'weapon' ? 'Wield' : 'Wear', () => equipItem(i)];
  return null;
}
function invClick(i, e) {
  if (e.shiftKey && !openModal) return dropItem(i);
  const p = invPrimary(i); if (p) p[1](); else examineItem(player.inv[i].id);
}
function invMenu(i, e) {
  const s = player.inv[i]; if (!s) return; const it = ITEMS[s.id]; const opts = [];
  const p = invPrimary(i); if (p) opts.push([p[0], p[1]]);
  if (openModal === 'bank' && it.stack === undefined && invCount(s.id) > 1) opts.push(['Deposit 1', () => deposit(s.id, 1)]);
  if (!openModal) opts.push(['Drop', () => dropItem(i)]);
  if (!openModal && !it.stack && invCount(s.id) > 1) opts.push([`Drop all (${invCount(s.id)})`, () => { for (let k = player.inv.length - 1; k >= 0; k--) if (player.inv[k] && player.inv[k].id === s.id) dropItem(k); }]);
  opts.push(['Examine', () => examineItem(s.id)]);
  if (it.slot) opts.push(['Compare', () => chat(compareText(s.id), '#c8e0ff')], ['Try on', () => previewGear(s.id)]);
  showMenu(e.clientX, e.clientY, it.name, opts);
}
// Tooltip text: what it is, stats, requirements, value; for gear, a comparison with what you're wearing.
function itemStats(it) {
  const parts = [];
  if (it.acc || it.str || it.def) parts.push(`Accuracy +${it.acc || 0}, Strength +${it.str || 0}, Defence +${it.def || 0}`);
  if (it.family) parts.push(`${it.family === 'waraxe' ? 'War axe' : it.family[0].toUpperCase() + it.family.slice(1)}, ${(it.speed * 0.6).toFixed(1)}s per attack${it.twoHanded ? ', two-handed' : ''}${it.pierce ? `, ignores ${Math.round(it.pierce * 100)}% defence` : ''}${it.family === 'spear' ? ', reach 2' : ''}${CRIT[it.family] ? `, ${Math.round(CRIT[it.family] * 100)}% crit` : ''}`);
  if (it.res) parts.push('Resists ' + Object.entries(it.res).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', '));
  if (it.regen) parts.push(`Regeneration +${it.regen}`);
  if (it.heal) parts.push(`Heals ${it.heal}${it.buff ? ` and ${BUFF_TEXT[it.buff.type].toLowerCase()}` : ''}`);
  if (it.tool) parts.push(`Tool tier ${it.tier}`);
  return parts;
}
function compareText(id) {
  const it = ITEMS[id], cur = player.equip[it.slot] ? ITEMS[player.equip[it.slot]] : null;
  if (!cur) return `${it.name}: nothing is worn in that slot, so this is all gain.`;
  if (player.equip[it.slot] === id) return `You're already wearing ${it.name}.`;
  const d = (k) => (it[k] || 0) - (cur[k] || 0), f = (n) => (n > 0 ? '+' : '') + n;
  return `${it.name} vs your ${cur.name}: Accuracy ${f(d('acc'))}, Strength ${f(d('str'))}, Defence ${f(d('def'))}${it.speed && cur.speed && it.speed !== cur.speed ? `, ${it.speed < cur.speed ? 'faster' : 'slower'} attacks` : ''}.`;
}
function itemTooltip(id) {
  const it = ITEMS[id], lines = [it.name, ...itemStats(it)];
  if (it.req) lines.push('Requires ' + Object.entries(it.req).map(([s, l]) => `${SKILL_INFO[s].name} ${l}${lvl(s) < l ? ' ✗' : ''}`).join(', '));
  if (it.quest) lines.push(`Quest: ${it.quest === 'all' ? `every quest in every expansion (${CAPE_QUESTS.filter(questDone).length}/${CAPE_QUESTS.length})` : QUESTS[it.quest].name}${questGate(it.quest) ? '' : ' ✗'}`);
  if (it.set && SETS[it.set]) { const S = SETS[it.set]; lines.push(`${S.name} set (${setWorn(it.set)}/4 worn): ${S.effect}. ${S.desc}`); }
  if (it.slot) lines.push(compareText(id));
  if (it.value) lines.push(`Value ${it.value} coins`);
  return lines.join('\n');
}
function examineItem(id) { const it = ITEMS[id]; let t = it.ex; if (it.slot) t += ` [Acc +${it.acc || 0}, Str +${it.str || 0}, Def +${it.def || 0}]`; if (it.req) t += ' Requires ' + Object.entries(it.req).map(([s, l]) => `${SKILL_INFO[s].name} ${l}`).join(', ') + '.'; chat(t, '#c8c0a8'); }

function renderSkills() {
  const el = $('skills'); let total = 0, maxed = 0; let html = '';
  let grid = '<div class="stiles">';
  SKILLS.forEach((s) => {
    const l = lvl(s); total += l; if (l >= MAX_LEVEL) maxed++; const xp = player.skills[s]; const nx = xpForLevel(l + 1);
    const pct = l >= MAX_LEVEL ? 100 : Math.floor(100 * (xp - xpForLevel(l)) / (nx - xpForLevel(l)));
    const left = l >= MAX_LEVEL ? 'Mastered' : `${fmtK(nx - Math.floor(xp))} XP to ${l + 1}`;
    grid += `<button class="stile ${xpFollow() === s ? 'on' : ''}" title="${Math.floor(xp).toLocaleString()} XP" data-s="${s}"><span class="slv">${l}</span><span class="si">${skillIcon(s)}</span><span class="sn">${SKILL_INFO[s].name}</span><div class="sbar"><i style="width:${pct}%;background:${SKILL_INFO[s].color}"></i></div><span class="sx">${s === 'vitality' ? `${player.hp}/${maxHp()} health · ` : ''}${left}</span></button>`;
  });
  grid += '</div>';
  html += `<div class="chips"><span class="chip">Total level <b>${total}</b></span><span class="chip">Combat <b>${combatLevel()}</b></span><span class="chip">Rank <b>${esc(player.title || rankTitle())}</b></span>${maxed ? `<span class="chip">Mastered <b>${maxed}/${SKILLS.length}</b></span>` : ''}</div>`;
  html += grid + '<div class="qj" style="text-align:center;margin-top:8px">Tap a skill to see what it unlocks and the best way to train it.</div>';
  el.innerHTML = html;
  el.querySelectorAll('.stile').forEach((d) => (d.onclick = () => openGuide(d.dataset.s)));
  dirty.skills = false;
}
const SKILL_ICON = { attack: 'bronze_sword', strength: 'bronze_greatsword', defence: 'bronze_shield', woodcutting: 'bronze_axe', mining: 'bronze_pickaxe', fishing: 'fishing_net', cooking: 'trout', smithing: 'bronze_bar' };
const skillIcon = (s) => SKILL_ICON[s] && ITEMS[SKILL_ICON[s]] ? `<img src="${iconURL(SKILL_ICON[s])}" alt="">` : `<span style="color:${SKILL_INFO[s].color}">${s === 'vitality' ? '❤' : SKILL_INFO[s].glyph}</span>`;
function questStageText(q) {
  const st = player.quests[q]; const d = QUESTS[q];
  return d.journal[st].replace(/\{(\w+)\}/g, (_, k) => { const kill = (d.kills || []).find((x) => x.key === k); return Math.min(kill ? kill.n : 99, player.qdata[k] || 0); });
}
let questView = 'quests', areaOpen = 'brackenford', loreCat = 'all', loreOpen = null;
// Read the clue scroll: a parchment card with the current step (online, the server starts the trail first).
function showClue(retry) {
  const r = readClue();
  if (!r) { if (!retry && typeof mireholtNet !== 'undefined' && mireholtNet.on) setTimeout(() => showClue(true), 500); return; }
  const body = document.createElement('div'); body.innerHTML = `<div class="jstory"><p class="jnow">${esc(r.hint)}</p></div><div class="qj" style="margin-top:8px">Step ${r.step} of ${r.of}. Places: stand on the spot. People: talk to them. Creatures: defeat one with the scroll in your pack.</div>`;
  showModal('clue', '📜 Clue scroll', body); dirty.quests = true;
}
const segHtml = (cur, opts) => `<div class="seg${opts.length > 5 ? ' many' : ''}" role="tablist">${opts.map(([k, label]) => `<button data-v="${k}" class="${cur === k ? 'on' : ''}" role="tab" aria-selected="${cur === k}">${label}</button>`).join('')}</div>`;
function questTarget(q) {
  const d = QUESTS[q], st = player.quests[q];
  const kill = (d.kills || []).find((k) => k.stage === st && (player.qdata[k.key] || 0) < k.n);
  return tileOf(kill ? questKillTarget(kill.monster) : (d.series && typeof pactTarget === 'function' && pactTarget(q)) || scriptTarget(q) || npcById(d.npc));
}
// ---------- quest list (shared by the Quests tab and the journal) ----------
const qlist = { q: '', filter: 'all', sort: 'cat' };
const QFILTERS = [['all', 'All'], ['available', 'Not started'], ['now', 'In progress'], ['done', 'Completed'], ['locked', 'Locked']];
const QSORTS = [['cat', 'Type'], ['region', 'Region'], ['diff', 'Difficulty'], ['name', 'A–Z']];
const qStateClass = (st) => (st === 'now' ? 'now' : st === 'done' ? 'done' : 'new');
function questShown() {
  const term = qlist.q.trim().toLowerCase();
  return Object.keys(QUESTS).filter((k) => questEnabled(k) && questStatus(k) !== 'undiscovered')
    .filter((k) => qlist.filter === 'all' || questStatus(k) === qlist.filter)
    .filter((k) => !term || [QUESTS[k].name, QUESTS[k].region, (QCATS[questCat(k)] || {}).name, QUESTS[k].difficulty].join(' ').toLowerCase().includes(term));
}
function questGroups(keys) {
  const dIdx = (k) => QDIFF.findIndex(([d]) => d === QUESTS[k].difficulty);
  const by = {
    cat: (k) => { const S = QUESTS[k].series && SERIES_INFO[QUESTS[k].series]; return S ? `${S.icon} ${S.name}` : `${QCATS[questCat(k)].icon} ${QCATS[questCat(k)].name}`; },
    region: (k) => `🗺️ ${QUESTS[k].region}`, diff: (k) => `${QDIFF[dIdx(k)][1]} ${QUESTS[k].difficulty}`, name: () => 'A–Z',
  }[qlist.sort];
  const order = (a, b) => (qlist.sort === 'cat' && QUESTS[a].series && QUESTS[a].series === QUESTS[b].series ? QUESTS[a].chapter - QUESTS[b].chapter : dIdx(a) - dIdx(b) || QUESTS[a].name.localeCompare(QUESTS[b].name));
  const groups = {}; keys.slice().sort(qlist.sort === 'name' ? (a, b) => QUESTS[a].name.localeCompare(QUESTS[b].name) : order).forEach((k) => (groups[by(k)] || (groups[by(k)] = [])).push(k));
  return groups;
}
function questRowHtml(k, sel) {
  const st = questStatus(k), q = QUESTS[k], locked = st === 'locked';
  return `<button class="qrow qs-${qStateClass(st)} ${locked ? 'locked' : ''} ${k === sel ? 'on' : ''}" data-j="${k}" title="${QSTATUS[st]}"><i class="qdot"></i><span class="qn">${settings.trackQuest === k ? '📌 ' : ''}${esc(q.name)}</span>${locked ? '<span class="qlock">🔒</span>' : ''}<span class="qqp">${q.qp ? `${q.qp}★` : QCATS.mini.icon}</span></button>`;
}
function questListHtml(sel) {
  const keys = questShown(), groups = questGroups(keys);
  let h = `<div class="qtools"><input type="search" id="qSearch" placeholder="Search quests" value="${esc(qlist.q)}" aria-label="Search quests">`
    + `<select id="qSort" aria-label="Sort quests">${QSORTS.map(([v, l]) => `<option value="${v}" ${qlist.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`
    + `<div class="chips qfilt">${QFILTERS.map(([v, l]) => `<button class="chip ${qlist.filter === v ? 'on' : ''}" data-qf="${v}">${l}</button>`).join('')}</div>`;
  Object.entries(groups).forEach(([g, ks]) => { h += `<div class="qgroup">${esc(g)} <small>(${ks.filter(questDone).length}/${ks.length})</small></div><div class="qlist">${ks.map((k) => questRowHtml(k, sel)).join('')}</div>`; });
  if (!keys.length) h += '<div class="qj" style="text-align:center;margin:10px 0">No quests match.</div>';
  const hidden = Object.keys(QUESTS).filter((k) => questEnabled(k) && questStatus(k) === 'undiscovered');
  if (hidden.length) h += `<div class="qj qhidden">❔ ${hidden.length} more ${hidden.length > 1 ? 'stories wait' : 'story waits'} to be found. Talk to people, ask for news and explore.</div>`;
  return h;
}
function bindQuestList(el, redraw) {
  const s = el.querySelector('#qSearch'); if (!s) return;
  s.oninput = () => { qlist.q = s.value; const pos = s.selectionStart; redraw(); const s2 = el.querySelector('#qSearch'); if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); } };
  el.querySelector('#qSort').onchange = (e) => { qlist.sort = e.target.value; redraw(); };
  el.querySelectorAll('[data-qf]').forEach((b) => (b.onclick = () => { qlist.filter = b.dataset.qf; redraw(); }));
}
function renderQuests() {
  const el = $('quests'); const n = Object.keys(QUESTS).length;
  const qp = Object.entries(QUESTS).filter(([k, q]) => player.quests[k] >= q.done).length;
  const got = MILESTONES.filter((m) => player.achieved[m.id]).length;
  let h = segHtml(questView, [['quests', 'Quests'], ['chronicle', 'Chronicle'], ['areas', 'Areas'], ['tasks', 'Tasks'], ['bounty', 'Bounty'], ['milestones', 'Goals']]); void n; void qp;
  if (questView === 'quests') {
    // the sandbox quest list (docs/QUEST_FRAMEWORK.md): only quests you've heard of, searchable, filtered and sorted;
    // undiscovered stories are only counted, never named
    const qp = questPoints();
    h += `<div class="qphead"><div><b>Renown</b><span>${qp} / ${QP_MAX} · ${esc(renownTitle(qp))}</span></div><div class="pbar"><i style="width:${Math.round(100 * qp / QP_MAX)}%"></i></div></div>`;
    h += `<div class="capecard"><b>Cape of Deeds</b>${capeProgress().map((p) => `<span class="${p.done === p.total ? 'ok' : ''}">${p.done === p.total ? '✔' : '○'} ${esc(p.name)} ${p.done}/${p.total}</span>`).join('')}</div>`;
    h += questListHtml();
    h += '<div class="qkey"><span class="qs-new"><i class="qdot"></i>Not started</span><span class="qs-now"><i class="qdot"></i>In progress</span><span class="qs-done"><i class="qdot"></i>Completed</span><span>🔒 Locked</span></div>';
    h += '<div class="qj" style="text-align:center">Every quest in Mireholt is listed here. Tap one to see where it starts and what it needs.</div>';
  } else if (questView === 'chronicle') {
    h += chronicleHtml();
  } else if (questView === 'areas') {
    // area task lists: each area has easy, medium and hard; claim a finished list for coins and a keepsake
    h += '<div class="qj" style="margin-bottom:8px">Finish every task in a list, then claim its reward: coins and a keepsake that gets better each tier. Tasks count from now on; levels and quests count straight away.</div>';
    Object.entries(AREA_TASKS).forEach(([a, A]) => {
      const C = (player.deeds && player.deeds.areas[a]) || {};
      const open = areaOpen === a, doneTiers = AREA_TIERS.filter((t) => C[t]).length;
      h += `<div class="card area ${open ? 'open' : ''}"><button class="ahead" data-area="${a}"><span class="aicon"><img src="${iconURL(areaItem(a, AREA_TIERS[Math.min(2, doneTiers)]))}" alt=""></span><span class="atxt"><b>${A.name}</b><small>${A.where}</small></span><span class="apips">${AREA_TIERS.map((t) => `<i class="${C[t] ? 'got' : areaTierDone(a, t) ? 'ready' : ''}" title="${t}"></i>`).join('')}</span></button>`;
      if (open) AREA_TIERS.forEach((t) => {
        const ready = areaTierDone(a, t), got = !!C[t];
        h += `<div class="atier"><div class="ath"><b>${t[0].toUpperCase() + t.slice(1)}</b><span>${got ? 'Claimed ✓' : `${AREA_TASKS[a].tiers[t].filter(taskDone).length}/${AREA_TASKS[a].tiers[t].length}`}</span></div>`
          + AREA_TASKS[a].tiers[t].map((x) => `<div class="atask ${taskDone(x) ? 'ok' : ''}">${taskDone(x) ? '✔' : '○'} ${esc(x.t)}${x.k ? ` <small>(${taskCount(x)}/${x.n})</small>` : ''}</div>`).join('')
          + `<div class="arw"><img src="${iconURL(areaItem(a, t))}" alt=""> ${esc(ITEMS[areaItem(a, t)].name)} · ${AREA_COINS[t].toLocaleString()} coins${ready && !got ? `<button class="gbtn pri" data-claim="${a}:${t}">Claim</button>` : ''}</div></div>`;
      });
      h += '</div>';
    });
  } else if (questView === 'tasks') {
    ensureTasks();
    const D = player.deeds, left = (ms) => { const h2 = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000); return h2 >= 24 ? `${Math.floor(h2 / 24)}d ${h2 % 24}h` : `${h2}h ${m}m`; };
    const set = (title, S, ends, bonus) => `<div class="card"><h4 style="margin:0 0 6px">${title}<span class="tleft">New in ${left(ends - Date.now())}</span></h4>` + S.tasks.map((x) => {
      const got = x.n - taskLeft(x); return `<div class="dtask ${x.done ? 'ok' : ''}"><div><b>${x.done ? '✔ ' : ''}${esc(x.t)}</b><small>${x.coins.toLocaleString()} coins · ${x.xp.toLocaleString()} ${SKILL_INFO[x.skill] ? SKILL_INFO[x.skill].name : ''} XP</small></div><span>${Math.min(got, x.n)}/${x.n}</span><div class="pbar"><i style="width:${Math.round(100 * Math.min(1, got / x.n))}%"></i></div></div>`;
    }).join('') + `<div class="qj">${S.bonus ? '✔ Bonus claimed.' : bonus}</div></div>`;
    h += `<div class="chips"><span class="chip">Daily streak <b>${D.streak && D.lastDay >= dayNo() - 1 ? D.streak : 0}</b></span><span class="chip">Clue trails <b>${D.clues || 0}</b></span></div>`;
    h += set('Daily tasks', D.daily, (dayNo() + 1) * TASK_DAY_MS, `Finish all three for a streak bonus (${(300 * Math.min(7, (D.lastDay === dayNo() - 1 ? D.streak : 0) + 1)).toLocaleString()} coins today).`);
    h += set('Weekly tasks', D.weekly, WEEK0 + (weekNo() + 1) * WEEK_MS, 'Finish all three for 4,000 coins and a clue scroll.');
    const C = D.clue;
    h += `<div class="card"><h4 style="margin:0 0 4px">Treasure trail</h4><div class="qj">${hasClue() ? (invCount('clue_casket') ? 'You have a treasure casket. Open it from your pack!' : C ? `Step ${C.i + 1} of ${C.steps.length}: ${esc(C.steps[C.i].hint)}` : 'You have a clue scroll. Read it to begin.') : 'No clue right now. Creatures sometimes drop clue scrolls (bosses more often), and gathering can turn one up too.'}</div>${invCount('clue_scroll') ? '<div class="btnrow"><button class="gbtn pri" id="qClue">Read clue</button></div>' : ''}</div>`;
  } else if (questView === 'bounty') {
    const b = player.bounty;
    if (b) {
      const tn = b.kind === 'kill' ? MONSTERS[b.target].name : ITEMS[b.target].name;
      h += `<div class="card qcard"><span class="qstate s1">${b.progress}/${b.n}</span><h4>${b.kind === 'kill' ? 'Defeat' : 'Gather'} ${b.n} × ${esc(tn)}</h4><div class="qj">Reward: ${b.coins.toLocaleString()} coins and ${b.xp.toLocaleString()} ${SKILL_INFO[b.skill].name} XP.</div><div class="pbar"><i style="width:${Math.round(100 * b.progress / b.n)}%"></i></div><div class="btnrow"><button class="gbtn" id="qBoard">Go to the board</button></div></div>`;
    } else h += '<div class="card"><h4 style="margin:0 0 4px">No bounty right now</h4><div class="qj">The Bounty board in Brackenford hands out quick jobs for coins and XP. Finish them in a row to build a streak.</div><div class="btnrow"><button class="gbtn pri" id="qBoard">Go to the board</button></div></div>';
    h += `<div class="chips"><span class="chip">Streak <b>${player.streak}</b></span><span class="chip">Completed <b>${player.bountiesDone}</b></span></div>`;
  } else {
    h += `<div class="chips"><span class="chip">Rank <b>${rankTitle()}</b></span><span class="chip">Reached <b>${got}/${MILESTONES.length}</b></span></div>`;
    const ms = MILESTONES.slice().sort((a, b) => !!player.achieved[a.id] - !!player.achieved[b.id]);
    ms.forEach((m) => { const done = !!player.achieved[m.id]; h += `<div class="card qcard ${done ? 'done' : ''}"><span class="qstate ${done ? 's2' : 'sl'}">${done ? 'Done ✓' : 'Not yet'}</span><h4>${m.name}</h4><div class="qj">${m.desc}${m.coins ? ` · ${m.coins.toLocaleString()} coins` : ''}</div></div>`; });
  }
  el.innerHTML = h;
  el.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => { questView = b.dataset.v; renderQuests(); }));
  el.querySelectorAll('[data-j]').forEach((b) => (b.onclick = () => openJournal(b.dataset.j)));
  bindQuestList(el, renderQuests);
  el.querySelectorAll('[data-area]').forEach((b) => (b.onclick = () => { areaOpen = areaOpen === b.dataset.area ? null : b.dataset.area; renderQuests(); }));
  el.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = () => { const [a, t] = b.dataset.claim.split(':'); claimArea(a, t); setTimeout(renderQuests, 300); renderQuests(); }));
  el.querySelectorAll('[data-lcat]').forEach((b) => (b.onclick = () => { loreCat = b.dataset.lcat; renderQuests(); }));
  el.querySelectorAll('[data-lore]').forEach((b) => (b.onclick = () => { loreOpen = loreOpen === b.dataset.lore ? null : b.dataset.lore; renderQuests(); }));
  el.querySelectorAll('canvas[data-civ]').forEach(paintCivMark);
  if ($('qClue')) $('qClue').onclick = () => showClue();
  el.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { const t = questTarget(b.dataset.q); if (t) { doGoal({ id: 'quest:' + b.dataset.q, target: t }); if (isCompact()) $('side').classList.add('collapsed'); } }));
  if ($('qBoard')) $('qBoard').onclick = () => { const o = objOf('board'); if (o) { doGoal({ id: 'board', target: tileOf(o) }); if (isCompact()) $('side').classList.add('collapsed'); } };
  dirty.quests = false;
}
// The Chronicle (The Broken Pact): everything learned about the old days, by category. Locked entries show only
// a hint of where to look. Newest discoveries first inside each category; "new" marks entries not yet opened.
function chronicleHtml() {
  const known = Object.keys(LORE).filter(loreKnown), total = Object.keys(LORE).length;
  let h = `<div class="qphead"><div><b>Chronicle</b><span>${known.length} / ${total}</span></div><div class="pbar"><i style="width:${Math.round(100 * known.length / total)}%"></i></div></div>`;
  h += '<div class="lcats">' + [['all', 'All'], ...LORE_CATS].map(([k, n]) => {
    const c = k === 'all' ? known.length : known.filter((id) => LORE[id].cat === k).length;
    return `<button class="${loreCat === k ? 'on' : ''}" data-lcat="${k}">${esc(n)} <small>${c}</small></button>`;
  }).join('') + '</div>';
  const seen = settings.loreSeen || {};
  LORE_CATS.filter(([k]) => loreCat === 'all' || loreCat === k).forEach(([k, name]) => {
    const ids = Object.keys(LORE).filter((id) => LORE[id].cat === k); if (!ids.length) return;
    ids.sort((a, b) => (loreKnown(b) - loreKnown(a)) || ((player.lore[b] || 0) - (player.lore[a] || 0)));
    h += `<div class="qgroup">${esc(name)} <small>(${ids.filter(loreKnown).length}/${ids.length})</small></div>`;
    ids.forEach((id) => {
      const L = LORE[id], ok = loreKnown(id), open = ok && loreOpen === id, fresh = ok && !seen[id];
      const civ = L.civ && CIVS[L.civ] ? L.civ : '';
      h += ok
        ? `<button class="lore ${open ? 'open' : ''}" data-lore="${id}"><canvas width="56" height="56" data-civ="${civ || 'all'}"></canvas><span><b>${esc(L.title)}${fresh ? ' <em>new</em>' : ''}</b>${open ? `<span class="ltxt">${L.text}</span><small>${civ ? esc(CIVS[civ].name) + ' · ' : ''}Learned ${new Date(player.lore[id]).toLocaleDateString()}</small>` : `<small>${esc(L.text.replace(/<[^>]+>/g, '').slice(0, 70))}…</small>`}</span></button>`
        : `<div class="lore locked"><span class="lq">?</span><span><b>???</b><small>${esc(L.hint || 'Keep exploring.')}</small></span></div>`;
    });
  });
  if (loreOpen && !seen[loreOpen]) { settings.loreSeen = { ...seen, [loreOpen]: 1 }; saveSettings(); }
  return h;
}
function paintCivMark(cv) {
  const g2 = cv.getContext('2d'), civ = cv.dataset.civ, C = CIVS[civ], s = cv.width;
  g2.clearRect(0, 0, s, s); g2.fillStyle = '#1a140c'; g2.beginPath(); g2.arc(s / 2, s / 2, s / 2 - 1, 0, 7); g2.fill();
  g2.strokeStyle = C ? C.alt : '#c8b0ff'; g2.lineWidth = 1.5; g2.stroke();
  if (typeof drawCivSymbol === 'function') drawCivSymbol(g2, C ? civ : 'all', s / 2, s / 2, s * 0.3, C ? C.color : '#c8b0ff', 2);
}
function openChronicle(id) { questView = 'chronicle'; loreCat = 'all'; loreOpen = id || null; selectTab('quests', true); renderQuests(); }
ui.lore = (id) => { if (settings.loreCards !== false) queueCard({ kind: 'lore', id }); else chime('log'); };

// Quest journal: every quest on the left (in progress, not started, completed); the chosen one on the right with
// its story so far, objectives, reward, and buttons to track it or be shown the way.
const questState = (k) => { const st = player.quests[k]; return st >= QUESTS[k].done ? 'done' : st > 0 ? 'now' : 'new'; };
const QDIFF = [['Novice', '◆'], ['Intermediate', '◆◆'], ['Experienced', '◆◆◆'], ['Elite', '★']];
const questLine = (q, i) => QUESTS[q].journal[i].replace(/\{(\w+)\}/g, (_, k) => { const kill = (QUESTS[q].kills || []).find((x) => x.key === k); return Math.min(kill ? kill.n : 99, player.qdata[k] || 0); });
function openJournal(sel) {
  const seen = () => Object.keys(QUESTS).filter((k) => questEnabled(k) && questStatus(k) !== 'undiscovered');
  sel = sel && QUESTS[sel] && questStatus(sel) !== 'undiscovered' ? sel : seen().find((k) => questStatus(k) === 'now') || seen()[0];
  const body = document.createElement('div');
  const draw = () => {
    if (!sel) { body.innerHTML = '<div class="qj">You haven\'t heard of any quests yet. Talk to people around Brackenford and ask for news.</div>'; return; }
    const L = `<div class="jqp">Renown <b>${questPoints()} / ${QP_MAX}</b> · ${esc(renownTitle())}</div>` + questListHtml(sel);
    const q = QUESTS[sel], st = questStatus(sel), n = player.quests[sel] || 0, giver = npcById(q.npc), tracked = settings.trackQuest === sel, reqs = questReqs(sel);
    const diff = (QDIFF.find(([d]) => d === q.difficulty) || ['', ''])[1], cat = QCATS[questCat(sel)], series = q.series && SERIES_INFO[q.series];
    // the journal reads like a diary: what you've done is crossed out, the current step is in full
    let story = '';
    if (n === 0) story = `<p>${esc(questLine(sel, 0))}</p><p class="jnow"><b>Where to start:</b> ${esc(q.start || (giver ? giver.name : 'Unknown'))}</p>`;
    else { for (let i = 0; i < n; i++) story += `<p class="jdone">${esc(questLine(sel, i))}</p>`; story += `<p class="${st === 'done' ? 'jfin' : 'jnow'}">${esc(questLine(sel, n))}</p>`; }
    const objs = st === 'now' ? (q.kills || []).filter((x) => x.stage === n).map((x) => `<div class="obj ${(player.qdata[x.key] || 0) >= x.n ? 'ok' : ''}">${esc(MONSTERS[x.monster].name)}: ${Math.min(x.n, player.qdata[x.key] || 0)} / ${x.n}</div>`).join('') : '';
    body.innerHTML = `<div class="jrn"><div class="jlist">${L}</div><div class="jdet"><h4>${esc(q.name)}</h4>`
      + `<div class="jmeta"><span>${cat.icon} ${cat.name}${series ? ` · ${esc(series.name)}${q.chapter ? ` ${q.chapter}` : ''}` : ''}</span><span>${diff} ${esc(q.difficulty || '')}</span><span>⏱ ${esc(q.length)}</span><span>🗺️ ${esc(q.region)}</span><span class="qs-${qStateClass(st)}">${QSTATUS[st]}</span></div>`
      + (reqs.length ? `<div class="jh">Requirements</div>${reqs.map((r) => `<div class="jreq ${r.ok ? 'ok' : ''}">${r.ok ? '✔' : '✘'} ${esc(r.text)}</div>`).join('')}` : '<div class="jh">Requirements</div><div class="jreq ok">None. Anyone can help.</div>')
      + `<div class="jh">Journal</div><div class="jstory">${story}</div>${objs}`
      + `<div class="jh">Rewards</div><div class="rw">🎁 ${esc(q.reward)}</div>${q.qp ? `<div class="rw">⭐ ${q.qp} renown</div>` : ''}`
      + (st === 'now' || st === 'available' ? '<div class="btnrow"><button class="gbtn pri" id="jGo">Give me a hint</button></div>' : '') + '</div></div>';
    body.querySelectorAll('.jlist [data-j]').forEach((b) => (b.onclick = () => { sel = b.dataset.j; draw(); }));
    bindQuestList(body, draw);
    if (body.querySelector('#jTrack')) body.querySelector('#jTrack').onclick = () => { settings.trackQuest = tracked ? null : sel; saveSettings(); trackerKey = ''; dirty.quests = true; draw(); };
    if (body.querySelector('#jGo')) body.querySelector('#jGo').onclick = () => { const t = questTarget(sel); closeModal(); if (t) { doGoal({ id: 'quest:' + sel, target: t }); if (isCompact()) $('side').classList.add('collapsed'); } };
  };
  if (isCompact()) $('side').classList.add('collapsed'); // on phones the journal gets the whole screen
  draw(); showModal('journal', '📜 Quest journal', body); $('modal').classList.add('wide');
}
function renderEquip() {
  const el = $('equip'); const b = bonuses(); const w = weapon(); let html = '<div class="dollrow"><canvas class="figure" width="192" height="262" title="How you look"></canvas><div class="doll">';
  SLOTS.forEach((slot) => {
    const id = player.equip[slot];
    html += `<div class="eqslot ${id ? 'has' : ''}" style="grid-area:${slot}" data-slot="${slot}" title="${id ? ITEMS[id].name + ' (tap to take off)' : SLOT_NAMES[slot]}">${id ? `<img src="${iconURL(id)}" alt="">` : ''}<small>${SLOT_NAMES[slot]}</small></div>`;
  });
  html += '</div></div>';
  const res = [b.res.poison && `Venom −${Math.round(b.res.poison * 100)}%`, b.res.fire && `Fire −${Math.round(b.res.fire * 100)}%`].filter(Boolean);
  html += `<div class="chips" style="justify-content:center"><span class="chip">Accuracy <b>+${b.acc}</b></span><span class="chip">Strength <b>+${b.str}</b></span><span class="chip">Defence <b>+${b.def}</b></span><span class="chip">Max hit <b>${maxHitNow(b)}</b></span>${blockChance() ? `<span class="chip">Block <b>${Math.round(blockChance() * 100)}%</b></span>` : ''}${res.map((r) => `<span class="chip">${r}</span>`).join('')}</div>`;
  html += `<div class="card"><h4 style="margin:0 0 2px">${esc(w.name)}</h4><div class="qj">${w.family && w.family !== 'fists' ? `${w.family === 'waraxe' ? 'War axe' : w.family[0].toUpperCase() + w.family.slice(1)} · attacks every ${(w.speed * TICK_MS / 1000).toFixed(1)}s${w.pierce ? ` · ignores ${Math.round(w.pierce * 100)}% defence` : ''}${w.twoHanded ? ' · two-handed' : ''}` : 'No weapon. Smith or buy one, then tap it in your pack to wield it.'}</div>${buffLabel() ? `<div class="qj">Meal: ${esc(buffLabel())}</div>` : ''}</div>`;
  html += '<div class="qj" style="text-align:center">Tap a worn item to take it off. Tap gear in your pack to wear it.</div>';
  const sets = Object.entries(SETS).filter(([k]) => setOwned(k));
  if (sets.length) {
    html += '<div class="sect">Gear sets</div>';
    sets.forEach(([k, S]) => { const w = setWorn(k), on = w === 4; html += `<div class="card ${on ? 'trial' : ''}"><h4 style="margin:0 0 2px">${S.name} set <span style="float:right;color:${on ? 'var(--gold)' : 'var(--muted)'};font-size:13px">${on ? 'Active ✓' : `${w}/4 worn · ${setOwned(k)}/4 owned`}</span></h4><div class="qj"><b>${S.effect}:</b> ${S.desc}</div><button class="gbtn" data-tryset="${k}" style="float:right">Try on set</button><div class="setp">${S.pieces.map((p) => `<span class="${Object.values(player.equip).includes(p) ? 'on' : invCount(p) || player.bank[p] ? 'own' : ''}" title="${esc(ITEMS[p].name)}"><img src="${iconURL(p)}" alt=""></span>`).join('')}</div></div>`; });
  }
  const owned = Object.keys(player.pets || {}).length;
  html += `<div class="sect">Pets ${owned}/${Object.keys(PETS).length}</div><div class="petgrid">` + Object.entries(PETS).map(([id, P]) => {
    const has = !!player.pets[id], on = player.pet === id, from = SKILLS.includes(P.from) ? SKILL_INFO[P.from].name : P.from === 'combat' ? 'Any fight' : P.from === 'vigil' ? 'Vigil reliquary' : MONSTERS[P.from].name;
    return `<button class="petc ${on ? 'on' : ''} ${has ? '' : 'locked'}" data-pet="${id}" title="${esc(P.desc)}"><canvas width="64" height="48" data-draw="${id}"></canvas><b>${has ? esc(P.name) : '???'}</b><small>${has ? (on ? 'Following you' : 'Tap to bring along') : `${from} · 1 in ${Math.round(1 / petChance(id)).toLocaleString()}`}</small></button>`;
  }).join('') + '</div>';
  el.innerHTML = html;
  el.querySelectorAll('.eqslot').forEach((d) => (d.onclick = () => { if (player.equip[d.dataset.slot]) unequip(d.dataset.slot); else selectTab('inv', true); }));
  el.querySelectorAll('canvas[data-draw]').forEach((c) => paintPet(c, c.dataset.draw, !!player.pets[c.dataset.draw]));
  el.querySelectorAll('[data-tryset]').forEach((bt) => (bt.onclick = () => previewGear(SETS[bt.dataset.tryset].pieces, SETS[bt.dataset.tryset].name + ' set')));
  paintFigure(el.querySelector('canvas.figure'), player.equip);
  el.querySelectorAll('[data-pet]').forEach((b) => (b.onclick = () => { const id = b.dataset.pet; if (!player.pets[id]) { chat(PETS[id].desc, '#c8c0a8'); return; } setPet(player.pet === id ? null : id); renderEquip(); }));
  dirty.equip = false;
}
const STYLES = [
  ['attack', 'Precise', 'Accurate strikes. Trains Attack.'],
  ['strength', 'Heavy', 'Harder hits. Trains Strength.'],
  ['defence', 'Guarded', 'Safer stance. Trains Defence.'],
];
function quickEat() {
  if (player.dead) return; const i = bestFoodSlot();
  if (i < 0) { chat('You have no food. Cook some fish at the range.', '#ff8a7a'); return; }
  if (player.hp >= maxHp()) { chat('You are already at full health.', '#c8c0a8'); return; }
  eat(i);
}
const trow = (id, on, label, sub) => `<button class="trow" id="${id}" aria-pressed="${on}"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><i class="sw2 ${on ? 'on' : ''}"></i></button>`;
// Combat tab, three segments: Fight (your level, stance, target and the switches), Trial (the weekly boss trial)
// and Records (boss kills, medals and the collection log). One job per screen instead of one long scroll.
let combatView = 'fight';
const STYLE_ICON = { attack: 'bronze_sword', strength: 'bronze_greatsword', defence: 'bronze_shield' };
function renderCombat() {
  const el = $('combat'); const b = bonuses(); const c = player.combat;
  const food = player.inv.filter((s) => s && ITEMS[s.id].heal).length;
  let html = segHtml(combatView, [['fight', 'Fight'], ['trial', 'Weekly trial'], ['records', 'Records']]);
  if (combatView === 'fight') {
    const sk = (s) => `<div class="cbsk" title="${SKILL_INFO[s].name}"><span class="si">${skillIcon(s)}</span><b>${lvl(s)}</b><small>${SKILL_INFO[s].name}</small></div>`;
    html += `<div class="cbcard"><div class="lv" title="Combat level">${combatLevel()}<small>Combat</small></div><div class="cbsks">${['attack', 'strength', 'defence', 'vitality'].map(sk).join('')}</div></div>`;
    html += `<div class="cbstats"><span>Max hit <b>${maxHitNow()}</b></span><span>Accuracy <b>+${b.acc}</b></span><span>Armour <b>+${b.def}</b></span></div>`;
    if (c && !c.dead) html += `<div class="tgt"><b>Fighting: ${esc(c.def.name)}</b> (level ${c.def.level})<div class="tb"><i style="width:${100 * c.hp / c.def.hp}%"></i></div></div>`;
    html += '<div class="sect">Stance <small>(which skill your hits train)</small></div><div class="cbstyles">';
    STYLES.forEach(([s, n, d]) => (html += `<button class="cbstyle ${player.style === s ? 'on' : ''}" data-s="${s}" aria-pressed="${player.style === s}"><img src="${iconURL(STYLE_ICON[s])}" alt=""><b>${n}</b><small>+ ${SKILL_INFO[s].name} XP</small></button>`));
    html += '</div>';
    html += `<div class="btnrow"><button class="gbtn pri" id="btnFight">⚔ Find a fight</button><button class="gbtn" id="btnEat">🍖 Eat (${food})</button></div>`;
    html += '<div class="sect">While fighting</div>';
    html += trow('btnRet', player.autoRetaliate, 'Fight back when attacked', '');
    html += trow('btnAutoEat', player.autoEat, 'Eat when health is low', 'Below 45% health');
    html += trow('btnLoot', player.autoLoot !== false, 'Pick up loot', 'Drops go straight into your pack');
  } else if (combatView === 'trial') {
    html += trialCardHtml();
  } else {
    const cp = collectionProgress(), medals = player.trialMedals || {};
    html += '<div class="sect">Boss kills</div><div class="chips">' + Object.entries(MONSTERS).filter(([, m]) => m.boss).map(([k, m]) => `<span class="chip">${esc(m.name)} <b>${player.kc[k] || 0}</b></span>`).join('') + '</div>';
    html += `<div class="sect">Trial medals</div><div class="chips"><span class="chip">🥇 <b>${medals[3] || 0}</b></span><span class="chip">🥈 <b>${medals[2] || 0}</b></span><span class="chip">🥉 <b>${medals[1] || 0}</b></span></div>`;
    html += `<div class="sect">Collection log</div><button class="gbtn" style="width:100%" id="btnLog">Open the collection log · ${cp.got}/${cp.total}</button><div class="pbar"><i style="width:${Math.round(100 * cp.share)}%"></i></div>`;
  }
  el.innerHTML = html;
  el.querySelectorAll('.seg button').forEach((bt) => (bt.onclick = () => { combatView = bt.dataset.v; renderCombat(); }));
  if ($('btnLog')) $('btnLog').onclick = openCollectionLog;
  if (combatView === 'fight') {
    $('btnFight').onclick = () => { autoView = 'combat'; selectTab('auto', true); };
    el.querySelectorAll('.cbstyle').forEach((bt) => (bt.onclick = () => { player.style = bt.dataset.s; renderCombat(); }));
    $('btnRet').onclick = () => { player.autoRetaliate = !player.autoRetaliate; renderCombat(); };
    $('btnEat').onclick = () => { quickEat(); renderCombat(); };
    $('btnAutoEat').onclick = () => { player.autoEat = !player.autoEat; renderCombat(); };
    $('btnLoot').onclick = () => { player.autoLoot = player.autoLoot === false; renderCombat(); };
  }
  if (combatView === 'trial') bindTrialCard();
  combatSig = combatSignature();
}
let combatSig = '';
const combatSignature = () => { const c = player.combat; return [c && !c.dead ? c.hp : '-', Object.values(player.equip).join(), player.inv.filter((s) => s && ITEMS[s.id].heal).length, combatLevel(), player.style, JSON.stringify(player.trial), player.autoLoot].join('|'); };
function renderSettings() {
  const el = $('settings');
  el.innerHTML = `<div class="sect">Screen</div>
  <div class="btnrow"><button class="gbtn" id="sZo">− Zoom out</button><button class="gbtn" id="sZi">+ Zoom in</button></div>
  ${trow('sGoal', settings.goals !== false, 'Goal card and arrows', 'Shows what to do next and points the way')}
  ${player.tut === -1 ? '<button class="gbtn" style="width:100%;margin-top:6px" id="sGuide">Replay Firstlight Isle (the beginner island)</button>' : ''}
  ${trow('s3d', !!settings.view3d, '3D view', 'Prototype. Uses more battery')}
  ${trow('sSky', settings.sky !== false, 'Day, night and weather', 'A day lasts 24 minutes; rain and fog come and go')}
  ${trow('sLvl', settings.levelCard !== false, 'Level-up cards', 'Show what each new level unlocks')}
  ${trow('sLore', settings.loreCards !== false, 'Chronicle pop-ups', 'Show a card when you learn something about the old days')}
  ${trow('sPlace', settings.placeNames !== false, 'Place names on the map', 'Area names over the world, like Brackenford')}
  ${trow('sRoofs', settings.roofs !== false, 'Roofs', 'Buildings show roofs, lifted when you go inside')}
  <div class="sect">Your character</div>
  <div class="card">${Object.keys(LOOKS).map((k) => `<div class="looks"><span>${{ skin: 'Skin', hair: 'Hair', shirt: 'Clothes' }[k]}</span>${LOOKS[k].map((c, i) => `<button class="sw ${player.look[k] === i ? 'on' : ''}" data-k="${k}" data-i="${i}" style="background:${c}" aria-label="${k} colour ${i + 1}"></button>`).join('')}</div>`).join('')}
  <div class="qj">Clothes colour shows when you're not wearing body armour.</div></div>
  <div class="sect">Effects, sound and music</div>
  <button class="trow" id="sFx"><span>Combat effects<small>Sparks, shakes and hit flashes</small></span><b style="color:var(--gold)">${{ full: 'Full', reduced: 'Reduced', off: 'Minimal' }[settings.effects]}</b></button>
  ${trow('sMotion', !!settings.reducedMotion, 'Reduced motion', 'Calmer camera and fewer animations')}
  ${trow('sSound', !!settings.sound, 'Sound effects', 'Skilling, combat, loot and level-ups')}
  <label class="slrow"><span>Effects volume</span><input type="range" id="sSfxVol" min="0" max="100" value="${Math.round((settings.sfxVol ?? 0.8) * 100)}"></label>
  ${trow('sMusic', settings.music !== false, 'Music', typeof musicNow === 'function' && musicNow() ? `Now playing: ${musicNow()}` : 'A theme for each area, made as you play')}
  <label class="slrow"><span>Music volume</span><input type="range" id="sMusVol" min="0" max="100" value="${Math.round((settings.musicVol ?? 0.45) * 100)}"></label>
  ${trow('sShare', !!settings.shareRare, 'Share my rare drops', 'In public chat once multiplayer arrives')}
  <div class="sect">Save</div>
  <div class="qj">Progress saves automatically on this device. Export a copy now and then so you never lose it.</div>
  <div class="btnrow"><button class="gbtn" id="btnSave">Save now</button><button class="gbtn" id="btnExport">Export</button><button class="gbtn" id="btnImport">Import</button></div>
  <button class="gbtn" style="width:100%;margin-top:6px" id="btnRestore">Restore backup</button>
  <button class="gbtn danger" style="width:100%;margin-top:6px" id="btnReset">Start a new character</button>
  <input type="file" id="importFile" accept=".json,application/json" style="display:none">
  <div class="sect">How to play</div>
  <div class="card qj" style="margin-top:4px">Tap the ground to walk. Tap trees, rocks, fishing spots, people and creatures to use them. Press and hold (or right-click) for more options. Tap the health bar to eat. A yellow ! means someone has a quest; a blue ? means one is in progress. Drag the bar above this panel to make it bigger or smaller.</div>`;
  $('sZo').onclick = () => setZoom(zoom / 1.15); $('sZi').onclick = () => setZoom(zoom * 1.15);
  $('sMusic').onclick = () => { settings.music = settings.music === false; saveSettings(); if (typeof audioReady === 'function') audioReady(); renderSettings(); };
  $('sSfxVol').onchange = (e) => { settings.sfxVol = +e.target.value / 100; saveSettings(); if (typeof blip === 'function') blip('pickup'); };
  $('sMusVol').oninput = (e) => { settings.musicVol = +e.target.value / 100; }; $('sMusVol').onchange = () => saveSettings();
  $('sSound').onclick = () => { settings.sound = !settings.sound; saveSettings(); if (settings.sound) chime('log'); renderSettings(); };
  el.querySelectorAll('.looks .sw').forEach((b) => (b.onclick = () => { player.look[b.dataset.k] = +b.dataset.i; save(); renderSettings(); }));
  $('s3d').onclick = () => { setView3D(!settings.view3d); renderSettings(); };
  $('sGoal').onclick = () => { settings.goals = settings.goals === false; saveSettings(); goalKey = ''; updateGoal(); renderSettings(); };
  if ($('sGuide')) $('sGuide').onclick = () => { restartTutorial(); goalKey = ''; updateGoal(); renderSettings(); };
  $('sFx').onclick = () => { settings.effects = { full: 'reduced', reduced: 'off', off: 'full' }[settings.effects]; saveSettings(); renderSettings(); };
  $('sSky').onclick = () => { settings.sky = settings.sky === false; saveSettings(); renderSettings(); };
  $('sLvl').onclick = () => { settings.levelCard = settings.levelCard === false; saveSettings(); renderSettings(); };
  $('sLore').onclick = () => { settings.loreCards = settings.loreCards === false; saveSettings(); renderSettings(); };
  $('sPlace').onclick = () => { settings.placeNames = settings.placeNames === false; saveSettings(); renderSettings(); };
  $('sRoofs').onclick = () => { settings.roofs = settings.roofs === false; saveSettings(); renderSettings(); };
  $('sMotion').onclick = () => { settings.reducedMotion = !settings.reducedMotion; saveSettings(); renderSettings(); };
  $('sShare').onclick = () => { settings.shareRare = !settings.shareRare; saveSettings(); renderSettings(); };
  $('btnSave').onclick = () => { save(); chat('Game saved.', '#8ad08a'); };
  $('btnExport').onclick = exportSave;
  $('btnImport').onclick = () => $('importFile').click();
  $('importFile').onchange = (e) => { const f = e.target.files[0]; if (f) f.text().then(importSaveText); };
  $('btnRestore').onclick = () => { if ($('btnRestore').dataset.armed) restoreBackup(); else { $('btnRestore').dataset.armed = 1; $('btnRestore').textContent = 'Tap again to replace your progress with the backup'; } };
  $('btnReset').onclick = () => { if ($('btnReset').dataset.armed) { save(); backupSave(store.get(SAVE_KEY), 'before new character'); saveBlocked = true; store.del(SAVE_KEY); store.del(SAVE_KEY_V1); location.reload(); } else { $('btnReset').dataset.armed = 1; $('btnReset').textContent = 'Tap again to confirm (old save kept as a backup)'; } };
  const v = document.createElement('div'); v.className = 'qj'; v.style.textAlign = 'center'; v.textContent = `Cellbound ${GAME_VERSION}${IS_DEV ? ' (development build)' : ''}`; el.appendChild(v);
}
const isCompact = () => matchMedia('(max-width: 899px)').matches;
function selectTab(t, forceOpen) {
  const side = $('side');
  if (t === selectedTab && !forceOpen && !side.classList.contains('collapsed')) { side.classList.add('collapsed'); return; }
  side.classList.remove('collapsed');
  selectedTab = t;
  const tb = document.querySelector(`.tab[data-t="${t}"]`);
  if (tb) { $('phicon').innerHTML = tb.querySelector('svg').outerHTML; $('phtitle').textContent = tb.textContent.trim(); }
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  document.querySelectorAll('.pane').forEach((p) => (p.style.display = p.id === t ? '' : 'none'));
  if (t === 'combat') renderCombat(); if (t === 'settings') renderSettings(); if (t === 'auto') renderAuto();
}

// context menu
function showMenu(x, y, title, opts) {
  const m = $('menu'); m.innerHTML = `<div class="mt">${esc(title)}</div>`;
  opts.forEach(([label, fn]) => { const d = document.createElement('div'); d.className = 'mi'; d.innerHTML = label; d.onclick = () => { hideMenu(); fn(); }; m.appendChild(d); });
  const c = document.createElement('div'); c.className = 'mi'; c.textContent = 'Cancel'; c.onclick = hideMenu; m.appendChild(c);
  m.style.display = 'block';
  m.style.left = Math.min(x - 10, innerWidth - m.offsetWidth - 4) + 'px'; m.style.top = Math.min(y - 8, innerHeight - m.offsetHeight - 4) + 'px';
}
function hideMenu() { $('menu').style.display = 'none'; }

// dialog
function dialog(who, text, options) {
  const d = $('dialog'); d.style.display = 'block';
  d.innerHTML = `<div class="who">${esc(who)}</div><div class="say">${text}</div><div class="opts"></div>`;
  const o = d.querySelector('.opts');
  (options && options.length ? options : [['Continue', null]]).forEach(([label, fn]) => {
    const b = document.createElement('button'); b.textContent = label; b.onclick = () => { closeDialog(); if (fn) fn(); }; o.appendChild(b);
  });
}
function closeDialog() { $('dialog').style.display = 'none'; }

// modals: bank, shop, crafting
function showModal(kind, title, body) {
  openModal = kind; const m = $('modal'); m.style.display = 'block'; m.classList.remove('wide');
  m.innerHTML = `<div class="mh"><span>${title}</span><button class="x">✕</button></div><div class="mb"></div>`;
  m.querySelector('.x').onclick = closeModal; m.querySelector('.mb').appendChild(body); dirty.inv = true;
  if (kind === 'bank' || kind === 'shop') selectTab('inv', true);
}
function closeModal() { openModal = null; $('modal').style.display = 'none'; $('modal').classList.remove('wide'); dirty.inv = true; }

function openBank() {
  const body = document.createElement('div');
  const draw = () => {
    body.innerHTML = '<div class="hint">Click an item to withdraw 1, shift-click for all. Click inventory items to deposit.</div>';
    const grid = document.createElement('div'); grid.className = 'grid';
    Object.entries(player.bank).forEach(([id, qty]) => {
      const d = document.createElement('div'); d.className = 'slot'; d.title = ITEMS[id].name;
      d.innerHTML = `<img src="${iconURL(id)}"><span class="qty">${fmtQty(qty)}</span>`;
      press(d, (e) => { withdraw(id, e.shiftKey ? qty : 1); draw(); }, (e) => { showMenu(e.clientX, e.clientY, ITEMS[id].name, [['Withdraw 1', () => { withdraw(id, 1); draw(); }], ['Withdraw 5', () => { withdraw(id, 5); draw(); }], ['Withdraw all', () => { withdraw(id, qty); draw(); }]]); });
      grid.appendChild(d);
    });
    if (!Object.keys(player.bank).length) grid.innerHTML = '<div class="hint">Your bank is empty.</div>';
    body.appendChild(grid);
    const row = document.createElement('div'); row.className = 'btnrow';
    row.innerHTML = '<button class="gbtn pri">Deposit all but tools</button><button class="gbtn">Deposit everything</button>';
    row.children[0].onclick = () => { [...new Set(player.inv.filter((s) => s && !ITEMS[s.id].tool).map((s) => s.id))].forEach((id) => deposit(id)); draw(); };
    row.children[1].onclick = () => { [...new Set(player.inv.filter(Boolean).map((s) => s.id))].forEach((id) => deposit(id)); draw(); };
    body.appendChild(row);
  };
  bankRedraw = draw; draw(); showModal('bank', 'Bank chest', body);
}
let bankRedraw = null;

let shopOpen = 'pell';
function openShop(id = 'pell') {
  shopOpen = SHOPS[id] ? id : 'pell';
  const body = document.createElement('div');
  body.innerHTML = '<div class="hint">Click to buy. Click items in your inventory to sell them.</div>';
  const grid = document.createElement('div'); grid.className = 'grid';
  shopStock(shopOpen).forEach((id) => {
    const d = document.createElement('div'); d.className = 'slot'; d.title = `${ITEMS[id].name} — ${buyPrice(id, shopOpen)} coins`;
    d.innerHTML = `<img src="${iconURL(id)}"><span class="qty">${buyPrice(id, shopOpen)}c</span>`;
    d.onclick = (e) => (ITEMS[id].slot ? showMenu(e.clientX, e.clientY, ITEMS[id].name, [[`Buy (${buyPrice(id, shopOpen)} coins)`, () => buy(id, shopOpen)], ['Try on', () => previewGear(id)], ['Examine', () => examineItem(id)]]) : buy(id)); grid.appendChild(d);
  });
  body.appendChild(grid); showModal('shop', SHOPS[shopOpen].name, body);
}

function openCraft(title, recipes, describe, start) {
  const body = document.createElement('div'); body.innerHTML = '<div class="hint">Choose what to make.</div>';
  recipes.forEach((r) => {
    const row = document.createElement('div'); row.className = 'recipe';
    const { ok, text } = describe(r);
    row.innerHTML = `<img src="${iconURL(r.out)}"><div class="rt"><b>${ITEMS[r.out].name}</b><small>${text}</small></div>`;
    if (!ok) row.classList.add('no');
    [['1', 1], ['5', 5], ['All', 999]].forEach(([l, n]) => { const b = document.createElement('button'); b.textContent = l; b.disabled = !ok; b.onclick = () => { closeModal(); start(r, n); }; row.appendChild(b); });
    body.appendChild(row);
  });
  showModal('craft', title, body);
}
const needsText = (needs) => Object.entries(needs).map(([id, n]) => `${n} ${ITEMS[id].name}`).join(' + ');
// One crafting panel for every station (range, furnace, anvil, workbench). Locked recipes stay visible.
function openStation(st) {
  const S = STATIONS[st], skill = S.skill, mode = STATION_MODE[st];
  const recipes = S.recipes.filter((r) => r.level <= lvl(skill) + 10 || hasNeeds(r));
  openCraft(S.name, recipes, (r) => {
    const lv = lvl(skill) >= r.level, has = hasNeeds(r), known = !r.quest || questDone(r.quest);
    const extra = st === 'range' && lv ? ` · burn ${Math.round(burnChance(r) * 100)}%` : '';
    const learn = known ? '' : `🔒 Learnt in ${QUESTS[r.quest].name} · `;
    return { ok: lv && has && known, text: `${learn}${lv ? '' : '🔒 '}Lvl ${r.level} ${SKILL_INFO[skill].name} · ${needsText(r.needs)} · ${r.xp} XP${extra}` };
  }, (r, n) => (player.action = { type: 'craft', mode, r, left: n, next: tick + 2 }));
}
const STAGES = [[1, 'Beginner'], [10, 'Apprentice'], [20, 'Experienced'], [30, 'Specialist'], [40, 'Expert'], [50, 'Master']];
const stageName = (l) => STAGES.filter(([n]) => l >= n).pop()[1];
// ---------- loot tables and the collection log ----------
function lootKey(en) {
  if (en.kind === 'monster') return 'monster:' + en.type;
  if (en.kind === 'node' && LOOT['node:' + en.type]) return 'node:' + en.type;
  if (en.kind === 'ground' && LOOT['treasure:' + en.id]) return 'treasure:' + en.id;
  return null;
}
const logMark = (id) => player.collection[id] !== undefined;
function lootRowsHtml(key) {
  return publishedLoot(key).map((r) => {
    const col = r.rarity === 'always' ? '#e8e0c8' : RARITY_COLOUR[r.rarity];
    const star = r.log ? (logMark(r.id) ? ' <span title="In your collection log" style="color:#8ad08a">★</span>' : ' <span title="Not collected yet" style="color:#6a6050">☆</span>') : '';
    return `<div class="grow"><span style="color:${col}">${esc(ITEMS[r.id].name)}${star}</span><span class="qj">× ${r.qty}</span><b style="margin-left:auto;color:${col}">${r.chance}</b>${r.pool || r.note || r.rarity !== 'always' ? `<small>${[r.rarity !== 'always' ? r.rarity : '', r.pool ? `one of the ${r.pool.toLowerCase()} (pool)` : '', r.note].filter(Boolean).join(' · ')}</small>` : ''}</div>`;
  }).join('');
}
function openLootTable(key, back) {
  const t = LOOT[key], body = document.createElement('div'), [src, id] = key.split(':');
  let h = '';
  if (src === 'monster') h += `<div class="qj">Level ${MONSTERS[id].level}${t.boss ? ' boss' : ''} · you have defeated ${(player.kc[id] || 0).toLocaleString()}</div>`;
  if (src === 'node') h += `<div class="qj">Extra finds per successful gather, on top of the ${esc(ITEMS[NODES[id].item].name.toLowerCase())}.</div>`;
  h += lootRowsHtml(key);
  h += '<div class="qj" style="margin-top:6px">Independent drops can come together. Pool items are one-of: you get exactly one. ★ marks collection log items.</div>';
  if (back) h += '<button class="wide" id="lootBack">Back to collection log</button>';
  body.innerHTML = h; showModal('loot', esc(t.name) + ' · drops', body);
  if (back) $('lootBack').onclick = openCollectionLog;
}
function openCollectionLog() {
  const body = document.createElement('div'), cp = collectionProgress();
  let h = `<div class="sbar big"><i style="width:${Math.round(cp.share * 100)}%;background:#ffd34a"></i></div><div class="qj">${cp.got} of ${cp.total} collected (${Math.round(cp.share * 100)}%)</div>`;
  h += '<div class="qj">Milestones: ' + COLLECTION_MILESTONES.map(([p, t]) => `<span style="color:${cp.share >= p ? '#ffd34a' : '#8a8070'}">${Math.round(p * 100)}% ${t}</span>`).join(' · ') + '</div>';
  collectionLog().forEach((gp) => {
    h += `<h3 style="margin-top:10px">${gp.group} <small class="qj">${gp.items.filter(logMark).length}/${gp.items.length}</small></h3>`;
    if (gp.kcKeys.length) h += '<div class="qj">' + gp.kcKeys.map((k) => `${esc(LOOT[k].name)}: ${(player.kc[k.split(':')[1]] || 0).toLocaleString()} kill${player.kc[k.split(':')[1]] === 1 ? '' : 's'}`).join(' · ') + '</div>';
    h += '<div class="loggrid">' + gp.items.map((id) => {
      const t = player.collection[id];
      return `<div class="logi ${t !== undefined ? 'got' : ''}" data-id="${id}"><canvas width="32" height="32"></canvas><span>${t !== undefined ? esc(ITEMS[id].name) : '???'}</span><small>${t === undefined ? 'Missing' : t === 0 ? 'Before the log' : new Date(t).toLocaleDateString()}</small></div>`;
    }).join('') + '</div>';
    const srcs = (gp.kcKeys.length ? gp.kcKeys : []).concat(gp.group === 'Treasure' ? ['treasure:sunken_casket'] : []);
    if (srcs.length) h += '<div class="row2">' + srcs.map((k) => `<button class="wide lootbtn" data-k="${k}">${esc(LOOT[k].name)} drops</button>`).join('') + '</div>';
  });
  body.innerHTML = h; showModal('log', 'Collection log', body);
  body.querySelectorAll('.logi').forEach((d) => {
    const it = ITEMS[d.dataset.id], c = d.querySelector('canvas').getContext('2d');
    if (logMark(d.dataset.id)) drawIcon(c, it); else { c.globalAlpha = 0.25; drawIcon(c, { ...it, c: '#555' }); }
    d.onclick = () => chat(logMark(d.dataset.id) ? it.ex : 'Not collected yet. Check the drop tables to see where it comes from.', '#c8c0a8');
  });
  body.querySelectorAll('.lootbtn').forEach((b) => (b.onclick = () => openLootTable(b.dataset.k, true)));
}
function openGuide(skill) {
  const l = lvl(skill), xp = player.skills[skill], nx = xpForLevel(Math.min(MAX_LEVEL, l + 1)), I = SKILL_INFO[skill];
  const rows = skillGuide(skill), body = document.createElement('div');
  const pct50 = Math.min(100, Math.floor(100 * xp / xpForLevel(MAX_LEVEL)));
  let h = `<div class="ghead"><span class="badge big" style="background:${I.color}">${SKILL_ABBR[skill]}</span><div><b>Level ${l}</b> · ${stageName(l)}<br><small>${Math.floor(xp).toLocaleString()} XP${l < MAX_LEVEL ? ` · ${(nx - Math.floor(xp)).toLocaleString()} to level ${l + 1}` : ' · maximum level'}</small></div></div>`;
  h += `<div class="sbar big"><i style="width:${pct50}%;background:${I.color}"></i></div><div class="qj">${pct50}% of the way to level 50</div>`;
  const m = MASTERY[skill];
  if (l >= MAX_LEVEL && !player.mastery[skill]) h += `<button class="wide on" id="claimM">Claim mastery: ${ITEMS[m.item].name} and the title "${m.title}"</button>`;
  else if (player.mastery[skill]) h += `<div class="quest q2"><b>Mastered</b><div class="qj">${ITEMS[m.item].name} · title "${m.title}"</div></div>`;
  const train = rows.filter((r) => r.xpHr && r.level <= l && !r.danger).sort((a, b) => b.xpHr - a.xpHr).slice(0, 3);
  if (train.length) { h += '<h3>Best training now</h3>'; train.forEach((r) => (h += `<div class="grow"><b>${esc(r.name)}</b> <small>~${r.xpHr.toLocaleString()} XP/h${r.valueHr ? ` · ~${r.valueHr.toLocaleString()} coins/h of goods` : ''}${r.where ? ` · ${esc(r.where)}` : ''}</small>${r.act ? `<button data-a="${r.act}">Auto</button>` : ''}</div>`)); }
  const next = rows.filter((r) => r.level > l).slice(0, 3);
  if (next.length) { h += '<h3>Coming up</h3>'; next.forEach((r) => (h += `<div class="grow lock"><b>Lvl ${r.level}: ${esc(r.name)}</b> <small>${esc(r.detail)}</small></div>`)); }
  h += '<h3>Every unlock, 1 to 50</h3>';
  rows.forEach((r) => (h += `<div class="grow ${r.level > l ? 'lock' : ''}"><span class="lv">${r.level}</span><b>${esc(r.name)}</b> <small>${r.kind} · ${esc(r.detail)}${r.where ? ` · ${esc(r.where)}` : ''}${r.danger ? ' · dangerous' : ''}${r.xpHr && r.level <= l ? ` · ~${r.xpHr.toLocaleString()} XP/h` : ''}</small></div>`));
  body.innerHTML = h;
  body.querySelectorAll('button[data-a]').forEach((b) => (b.onclick = () => { closeModal(); startAuto(b.dataset.a); }));
  if (body.querySelector('#claimM')) body.querySelector('#claimM').onclick = () => { claimMastery(skill); openGuide(skill); };
  showModal('guide', `${I.name} guide`, body);
}
// Dialogue content lives in dialogue.js; this shows a node and runs the chosen option.
function showDialog(n) {
  if (!n) return;
  dialog(n.who, n.text, n.opts.map(([label, next]) => [label, next && typeof next === 'object' ? () => openUi(next.ui, next.shop) : typeof next === 'function' ? () => showDialog(next()) : null]));
}
function openUi(kind, shop) { if (kind === 'shop') openShop(shop); }
function talk(npc) { showDialog(dialogFor(npc)); }
function readBoard() { showDialog(boardDialog()); }
function readSign() { showDialog(signDialog()); }

// ---------- world interaction (UI) ----------
function entityName(e) {
  switch (e.kind) {
    case 'monster': return `${e.def.name} <span style="color:${lvlColor(e.def.level)}">(level ${e.def.level})</span>`;
    case 'npc': return e.name; case 'obj': return e.name; case 'qspot': return `<span style="color:#ffe08a">${e.name}</span>`; case 'lore': return `<span style="color:#c8b0ff">${e.name}</span>`;
    case 'node': return NODES[e.type].name + (tick < e.depletedUntil ? ' (depleted)' : '');
    case 'ground': return ITEMS[e.id].name + (e.qty > 1 ? ` (${e.qty})` : '');
  }
}
function lvlColor(l) { const d = l - combatLevel(); return d > 6 ? '#ff4a3a' : d > 2 ? '#ff9a3a' : d >= -2 ? '#ffff4a' : '#7aff4a'; }
function primaryVerb(e) {
  switch (e.kind) { case 'monster': return 'Attack'; case 'npc': return 'Talk-to'; case 'qspot': return 'Search'; case 'lore': return 'Read'; case 'obj': return e.verb; case 'node': return NODES[e.type].verb; case 'ground': return 'Take'; }
}
function examine(e) {
  const t = { monster: { briar_boar: 'Bristling with thorns caught in its hide. It does not look friendly.', gnarltusk: 'The oldest boar in the Thornwood. One tusk is cracked, the other is not.', rat: 'A plump field rat.', thornling: 'A little bramble-creature with a nasty temper.', wolf: 'Lean and hungry.', crawler: 'Many legs, too many eyes.', mirewyrm: 'A vast serpent of mud and scales. Its kind were gentle, once.', golem: 'Durnakai stone around a Vaelthar fire. Still guarding the Delve.', varkh: 'A forge-lord kept alive by the fire he feeds.', grove_warden: 'Sylvaren-shaped timber that has forgotten how to tend.', mist_wraith: 'The mist remembers a face.' }[e.type],
    npc: { corin: 'Tamsin\'s brother, a hunter with a bandaged leg.', tamsin: 'Brackenford\'s bridge warden.', wren: 'An old woman, shivering.', ysolde: 'A ranger with an ash-grey cloak and a watchful eye.', doran: 'An old miner. His lamp is cold.', ilsa: 'The keeper of the Elder Grove. She smells of rain.', halric: 'A grey-haired warden-captain nursing a mug of cider.', archivist: 'Brackenford\'s historian, buried in books and dust.', brannoc: 'The village smith.', pell: 'A cheerful shopkeeper.', maeve: 'The village elder.' }[e.id],
    obj: { brazier: 'Cold iron, full of ash. Something stirs beneath it.', furnace: 'Hot enough to melt ore.', anvil: 'For hammering bars into shape.', range: 'For cooking food.', board: 'Odd jobs for coin.', bank: 'Your belongings are safe here.', bench: 'For leather, wood and fishing gear.', sign: 'Directions to the eastern lands.' }[e.type],
    qspot: 'Something here is worth a closer look.',
    lore: e.kind === 'lore' ? `${CIVS[e.civ] ? `${CIVS[e.civ].name} work. ` : e.civ === 'all' ? 'Marked by all three of the old peoples. ' : 'Human work. '}Read it to learn more.` : '',
    node: e.kind === 'node' ? `Requires ${SKILL_INFO[NODES[e.type].skill].name} level ${NODES[e.type].level}.` : '', ground: e.kind === 'ground' ? ITEMS[e.id].ex : '' }[e.kind];
  chat(t, '#c8c0a8');
}
function setTarget(e) { hideMenu(); targetEntity(e); }
function walkHere(x, y) { moveTo(x, y); clickMark = { x, y, t: performance.now() }; }
let clickMark = null;


// ---------- rendering ----------
const cv = $('view'), ctx = cv.getContext('2d');
const mm = $('minimap'), mctx = mm.getContext('2d');
let cam = { x: 0, y: 0 };
let zoom = Math.min(innerWidth, innerHeight) < 600 ? 1.3 : 1.5, dpr = 1;
function setZoom(z) { zoom = clamp(z, 0.7, 2.2); }
const TC = ['#4f7f3a', '#2f5f9a', '#9b8058', '#5a4a3a', '#8a6a44', '#d8c690', '#4b4a2f', '#7a5a34', '#7d776d', '#3a3433', '#2c4a22', '#2f4a3a', '#4a3a36', '#4a8aa0', '#8a8478'];
const GRASS_C = ['#4c7d37', '#518339', '#4a7a35', '#558a3c'];
const tileVariant = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 4;
const tileCache = {}; let tileCacheS = 0;
function tileImg(t, v, S) {
  if (S !== tileCacheS) { for (const k in tileCache) delete tileCache[k]; tileCacheS = S; }
  const key = t * 4 + v; if (tileCache[key]) return tileCache[key];
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(TILE * S); const g = c.getContext('2d'); g.scale(c.width / TILE, c.height / TILE);
  drawTile(g, t, v); return (tileCache[key] = c);
}
function drawTile(g, t, v) {
  const r = mulberry32(t * 17 + v + 3);
  const fill = (c) => { g.fillStyle = c; g.fillRect(0, 0, TILE, TILE); };
  const specks = (n, cols, w = 2, h = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect(r() * (TILE - w), r() * (TILE - h), w, h); } };
  switch (t) {
    case T.GRASS:
      fill(GRASS_C[v]);
      for (let i = 0; i < 7; i++) { const x = 2 + r() * 28, y = 4 + r() * 26; g.strokeStyle = i % 2 ? '#3c6a2b' : '#68994a'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 2, y - 3); g.lineTo(x, y); g.lineTo(x + 2, y - 3); g.stroke(); }
      if (v === 3) { [['#f4ecb0', 8, 9], ['#e8a8c8', 22, 20]].forEach(([c, x, y]) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }); }
      break;
    case T.WATER: fill('#2c5e9c'); specks(4, ['#3a6eac', '#2a5590'], 6, 2); break;
    case T.BOG: fill('#2a4535'); specks(5, ['#35523f', '#223a2c'], 5, 2);
      if (v === 0) { g.fillStyle = '#4f8a3e'; g.beginPath(); g.moveTo(16, 16); g.arc(16, 16, 6, 0.4, Math.PI * 2); g.closePath(); g.fill(); }
      break;
    case T.PATH: fill('#a28558'); for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#8c7049' : '#b99c6c'; g.beginPath(); g.ellipse(r() * 30 + 1, r() * 30 + 1, 1.5 + r() * 1.5, 1 + r(), 0, 0, 7); g.fill(); } break;
    case T.SAND: fill('#dccb92'); specks(10, ['#c8b47a', '#ece0b0'], 1.5, 1.5); break;
    case T.MUD: fill('#4b4930'); for (let i = 0; i < 3; i++) { g.fillStyle = '#3e3c26'; g.beginPath(); g.ellipse(r() * 28 + 2, r() * 28 + 2, 4 + r() * 3, 2 + r() * 2, 0, 0, 7); g.fill(); }
      g.strokeStyle = '#66703a'; g.beginPath(); const tx = 6 + r() * 20, ty = 8 + r() * 18; g.moveTo(tx - 2, ty - 3); g.lineTo(tx, ty); g.lineTo(tx + 2, ty - 4); g.stroke(); break;
    case T.ROCKY: fill('#7f796f'); specks(12, ['#6c665d', '#948e84', '#716b62'], 2.5, 2); break;
    case T.CAVE: fill('#36302d'); specks(10, ['#2a2422', '#443c39'], 2.5, 2); break;
    case T.ASH: fill('#4a3a36'); specks(10, ['#5a4440', '#3a2c2a', '#6a3a2a'], 2.5, 2); if (v === 1) { g.fillStyle = 'rgba(255,120,40,.5)'; g.fillRect(8 + r() * 14, 10 + r() * 12, 3, 2); } break;
    case T.SPRING: fill('#3a7a90'); specks(6, ['#5aa0b0', '#8ac8d0'], 4, 2); break;
    case T.COBBLE: { // rounded setts in staggered rows, each a slightly different grey-brown
      fill('#5e5850');
      for (let row = 0; row < 4; row++) for (let col = -1; col < 4; col++) {
        const x = col * 9 + (row % 2) * 4.5 + 1, y = row * 8 + 1, c = ['#8f887b', '#857e72', '#9a9384', '#7e786c', '#958c7c'][Math.floor(r() * 5)];
        g.fillStyle = c; g.beginPath(); g.roundRect(x, y, 7.5, 6.5, 2.2); g.fill();
        g.fillStyle = 'rgba(255,250,230,.18)'; g.fillRect(x + 1.5, y + 1, 4, 1.2);
      }
      break;
    }
    case T.WALL: {
      fill('#3e3328');
      for (let row = 0; row < 4; row++) for (let col = -1; col < 3; col++) { const x = col * 14 + (row % 2) * 7 + 1, y = row * 8 + 1; g.fillStyle = ['#75644f', '#6c5c48', '#7d6b55'][(row + col + v + 3) % 3]; g.fillRect(x, y, 12, 6); }
      g.fillStyle = 'rgba(255,240,200,.15)'; g.fillRect(0, 0, TILE, 2); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, TILE - 3, TILE, 3); break;
    }
    case T.FLOOR:
      for (let row = 0; row < 4; row++) { g.fillStyle = ['#8f6c45', '#866440', '#94714a', '#8a6842'][(row + v) % 4]; g.fillRect(0, row * 8, TILE, 8); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, row * 8 + 7, TILE, 1); g.fillRect(((row * 11 + v * 7) % 24) + 4, row * 8, 1, 7); }
      g.strokeStyle = 'rgba(60,40,20,.25)'; g.beginPath(); g.moveTo(3, 4); g.quadraticCurveTo(14, 2, 26, 5); g.stroke(); break;
    case T.BRIDGE:
      fill('#7d5b34'); g.fillStyle = 'rgba(0,0,0,.28)'; for (let x = 5; x < TILE; x += 6) g.fillRect(x, 0, 1, TILE);
      g.fillStyle = '#4a321a'; g.fillRect(0, 0, TILE, 3); g.fillRect(0, TILE - 3, TILE, 3); break;
    case T.HEDGE:
      fill('#1f3818'); [[6, 10, 9], [20, 8, 10], [12, 22, 10], [27, 24, 8]].forEach(([x, y, rr]) => { g.fillStyle = '#2d5222'; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); g.fillStyle = '#3d6a2c'; g.beginPath(); g.arc(x - 2, y - 3, rr * 0.45, 0, 7); g.fill(); }); break;
  }
}
let edges = [];
function buildEdges() {
  edges = [];
  const isW = (t) => t === T.WATER || t === T.BOG;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const t = tileAt(x, y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = tileAt(x + dx, y + dy);
      if (isW(t) && !isW(n) && n !== T.BRIDGE && n !== T.HEDGE) edges.push({ x, y, dx, dy, k: 'foam', bog: t === T.BOG });
      else if ((t === T.PATH || t === T.COBBLE || t === T.SAND || t === T.ROCKY || t === T.MUD) && n === T.GRASS) edges.push({ x, y, dx, dy, k: 'grass', c: GRASS_C[tileVariant(x + dx, y + dy)] });
      else if (dy === -1 && t !== T.WALL && n === T.WALL) edges.push({ x, y, dx, dy, k: 'shadow' });
    }
  }
}
function drawEdge(e, ox, oy, t) {
  const X = e.x * TILE - ox, Y = e.y * TILE - oy;
  if (e.k === 'foam') {
    const w = Math.sin(t / 500 + e.x + e.y) * 1.2;
    ctx.strokeStyle = e.bog ? 'rgba(150,190,120,.35)' : 'rgba(225,240,255,.5)'; ctx.lineWidth = 2; ctx.beginPath();
    if (e.dx) { const ex = e.dx > 0 ? X + TILE - 2 + w * 0.5 : X + 2 - w * 0.5; ctx.moveTo(ex, Y); ctx.lineTo(ex, Y + TILE); }
    else { const ey = e.dy > 0 ? Y + TILE - 2 + w * 0.5 : Y + 2 - w * 0.5; ctx.moveTo(X, ey); ctx.lineTo(X + TILE, ey); }
    ctx.stroke();
  } else if (e.k === 'grass') {
    ctx.fillStyle = e.c;
    for (const p of [5, 16, 27]) { ctx.beginPath(); if (e.dx) ctx.arc(e.dx > 0 ? X + TILE : X, Y + p, 4, 0, 7); else ctx.arc(X + p, e.dy > 0 ? Y + TILE : Y, 4, 0, 7); ctx.fill(); }
  } else {
    const gr = ctx.createLinearGradient(0, Y, 0, Y + 10); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(X, Y, TILE, 10);
  }
}
function resize() { dpr = window.devicePixelRatio || 1; cv.width = Math.max(1, Math.round(cv.clientWidth * dpr)); cv.height = Math.max(1, Math.round(cv.clientHeight * dpr)); mm.width = MM_N * 3; mm.height = MM_N * 3; }

function drawTree(g, x, y, type, stump, t) {
  const cx = x + 16, cy = y + 16;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx + 3, cy + 10, 12, 5, 0, 0, 7); g.fill();
  if (stump) { g.fillStyle = '#6a4a2a'; g.beginPath(); g.ellipse(cx, cy + 6, 7, 5, 0, 0, 7); g.fill(); g.fillStyle = '#b08a5a'; g.beginPath(); g.ellipse(cx, cy + 4, 6, 3.5, 0, 0, 7); g.fill(); return; }
  const nd = NODES[type];
  g.fillStyle = nd.trunk || '#5a3a1a'; g.fillRect(cx - 3, cy - 2, 6, 14);
  const sway = Math.sin(t / 900 + x * 0.1) * 1.2;
  if (nd.pine) {
    g.fillStyle = nd.leaf; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(cx + sway, cy - 24 + i * 7); g.lineTo(cx - 11 + i * 1.5, cy - 6 + i * 5); g.lineTo(cx + 11 - i * 1.5, cy - 6 + i * 5); g.closePath(); g.fill(); }
  } else if (nd.leaf && type !== 'tree') {
    const R = nd.big ? 16 : 12;
    g.fillStyle = shadeHex(nd.leaf, -0.25); g.beginPath(); g.arc(cx + sway + 3, cy - 7, R * 0.8, 0, 7); g.fill();
    g.fillStyle = nd.leaf; g.beginPath(); g.arc(cx + sway - 2, cy - 10, R, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,220,.15)'; g.beginPath(); g.arc(cx - 6 + sway, cy - 15, R * 0.4, 0, 7); g.fill();
    if (nd.big || type === 'emberwood') { g.fillStyle = type === 'emberwood' ? 'rgba(255,200,80,.6)' : 'rgba(255,240,160,.7)'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx + Math.sin(t / 500 + i * 2) * R * 0.6, cy - 10 + Math.cos(t / 600 + i) * R * 0.5, 1.4, 0, 7); g.fill(); } }
  } else if (type === 'willow') {
    g.fillStyle = '#7a9a4a'; g.beginPath(); g.arc(cx + sway, cy - 10, 14, 0, 7); g.fill();
    g.strokeStyle = '#8aaa5a'; g.lineWidth = 2; for (let i = -10; i <= 10; i += 5) { g.beginPath(); g.moveTo(cx + i + sway, cy - 8); g.quadraticCurveTo(cx + i * 1.3 + sway * 2, cy + 2, cx + i * 1.2, cy + 10); g.stroke(); }
  } else if (type === 'oak') {
    g.fillStyle = '#3a6a2a'; [[-8, -8, 11], [8, -8, 11], [0, -16, 12], [0, -6, 12]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx + sway, cy + dy, r, 0, 7); g.fill(); });
    g.fillStyle = 'rgba(255,255,200,.12)'; g.beginPath(); g.arc(cx - 4 + sway, cy - 16, 6, 0, 7); g.fill();
  } else {
    g.fillStyle = '#2f6a34'; g.beginPath(); g.arc(cx + sway, cy - 9, 12, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,200,.12)'; g.beginPath(); g.arc(cx - 4 + sway, cy - 13, 5, 0, 7); g.fill();
  }
}
function drawRock(g, x, y, type, dep, t) {
  const cx = x + 16, cy = y + 18;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx + 2, cy + 8, 13, 4, 0, 0, 7); g.fill();
  g.fillStyle = dep ? '#5a554e' : '#7a726a'; g.beginPath(); g.moveTo(cx - 13, cy + 7); g.lineTo(cx - 10, cy - 6); g.lineTo(cx - 1, cy - 12); g.lineTo(cx + 10, cy - 7); g.lineTo(cx + 13, cy + 7); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(cx - 10, cy - 6); g.lineTo(cx - 1, cy - 12); g.lineTo(cx + 2, cy - 2); g.closePath(); g.fill();
  if (!dep) {
    const nd = NODES[type]; g.fillStyle = nd.ore; if (nd.glow) { g.shadowColor = nd.ore; g.shadowBlur = 8 + Math.sin(t / 300) * 4; }
    [[-5, -2], [3, -5], [5, 3], [-4, 4]].forEach(([dx, dy]) => { g.beginPath(); g.arc(cx + dx, cy + dy, 2.6, 0, 7); g.fill(); });
    g.shadowBlur = 0;
  }
}
function drawFishSpot(g, x, y, type, t) {
  const cx = x + 16, cy = y + 16;
  g.strokeStyle = type === 'eel_spot' ? 'rgba(160,220,120,.7)' : type === 'emberfin_spot' ? 'rgba(255,200,150,.8)' : NODES[type].level >= 40 ? 'rgba(220,200,255,.8)' : 'rgba(220,240,255,.75)'; g.lineWidth = 1.5;
  for (let i = 0; i < 2; i++) { const r = ((t / 600 + i * 0.5) % 1) * 11 + 2; g.globalAlpha = 1 - r / 13; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
  if (type === 'trout_spot') { g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(cx + Math.sin(t / 250) * 5, cy + Math.cos(t / 330) * 4, 1.5, 0, 7); g.fill(); }
}
// Decorative props and ambient life (purely visual).
// A place a quest sends you to search: a faint glint so it can be spotted, drawn per look.
function drawQuestSpot(g, s, x, y, t) {
  const cx = x + 16, p = 0.5 + 0.5 * Math.sin(t / 300 + s.x);
  if (s.look === 'hay') { g.fillStyle = '#d8b860'; g.beginPath(); g.ellipse(cx, y + 22, 13, 8, 0, 0, 7); g.fill(); g.strokeStyle = '#a88a3a'; g.lineWidth = 1.5; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(cx + i * 4, y + 16); g.lineTo(cx + i * 5, y + 26); g.stroke(); } }
  else if (s.look === 'stones') { g.fillStyle = '#8a8a84'; g.beginPath(); g.ellipse(cx - 5, y + 23, 8, 4, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 6, y + 21, 7, 4, -0.2, 0, 7); g.fill(); }
  else { g.fillStyle = '#5a4030'; [[-6, 20], [0, 24], [6, 19], [11, 23]].forEach(([dx, dy]) => { g.beginPath(); g.ellipse(cx + dx, y + dy, 2.5, 1.6, 0, 0, 7); g.fill(); }); g.fillStyle = '#e8dcc0'; g.fillRect(cx - 9, y + 14, 6, 4); }
  if (fx() !== 'off') { g.fillStyle = `rgba(255,240,170,${0.35 + 0.5 * p})`; g.beginPath(); g.arc(cx + 8, y + 10 - p * 3, 2, 0, 7); g.fill(); g.beginPath(); g.arc(cx - 7, y + 13 - p * 2, 1.4, 0, 7); g.fill(); }
}
function drawProp(g, p, x, y, t) {
  const cx = x + 16;
  if (p.type === 'lantern') { g.fillStyle = '#3a2a1a'; g.fillRect(cx - 1.5, y + 6, 3, 22); g.fillStyle = '#2a2018'; g.fillRect(cx - 5, y + 2, 10, 8); const f = 0.75 + Math.sin(t / 180 + p.x) * 0.15; g.fillStyle = `rgba(255,210,110,${f})`; g.fillRect(cx - 3.5, y + 3.5, 7, 5); if (fx() !== 'off') { const gr = g.createRadialGradient(cx, y + 6, 1, cx, y + 6, 18); gr.addColorStop(0, `rgba(255,200,90,${0.25 * f})`); gr.addColorStop(1, 'rgba(255,200,90,0)'); g.fillStyle = gr; g.fillRect(cx - 18, y - 12, 36, 36); } }
  else if (p.type === 'fence') { g.fillStyle = '#7a5a34'; g.fillRect(x + 2, y + 12, 3, 14); g.fillRect(x + 27, y + 12, 3, 14); g.fillRect(x, y + 15, 32, 3); g.fillRect(x, y + 21, 32, 3); }
  else if (p.type === 'crate') { g.fillStyle = '#9a7040'; g.fillRect(x + 8, y + 12, 16, 14); g.strokeStyle = '#5a3a1a'; g.lineWidth = 1.5; g.strokeRect(x + 8, y + 12, 16, 14); g.beginPath(); g.moveTo(x + 8, y + 12); g.lineTo(x + 24, y + 26); g.stroke(); }
  else if (p.type === 'stall') { g.fillStyle = '#7a5a34'; g.fillRect(x + 3, y + 14, 26, 12); g.fillStyle = '#c8402a'; g.fillRect(x + 1, y + 4, 30, 7); g.fillStyle = '#e8d8b0'; for (let i = 0; i < 5; i += 2) g.fillRect(x + 1 + i * 6, y + 4, 6, 7); g.fillStyle = '#d8a030'; g.beginPath(); g.arc(x + 10, y + 14, 3, 0, 7); g.arc(x + 20, y + 14, 3, 0, 7); g.fill(); }
  else if (p.type === 'flowers') { [[8, 20, '#f0e060'], [14, 24, '#e870a0'], [20, 19, '#ffffff'], [24, 25, '#a0a0ff']].forEach(([dx, dy, c]) => { g.fillStyle = '#3a6a2a'; g.fillRect(x + dx, y + dy, 1, 4); g.fillStyle = c; g.beginPath(); g.arc(x + dx + 0.5, y + dy, 1.8, 0, 7); g.fill(); }); }
  else if (p.type === 'log') { g.save(); g.translate(cx, y + 22); g.rotate(-0.3); g.fillStyle = '#6a4a2a'; g.fillRect(-11, -3, 22, 6); g.fillStyle = '#a07a4a'; g.beginPath(); g.ellipse(11, 0, 2, 3, 0, 0, 7); g.fill(); g.restore(); }
  else if (p.type === 'mushrooms') { [[10, 22], [16, 25], [21, 21]].forEach(([dx, dy]) => { g.fillStyle = '#e8e0d0'; g.fillRect(x + dx - 1, y + dy, 2, 4); g.fillStyle = '#c84a3a'; g.beginPath(); g.arc(x + dx, y + dy, 3, Math.PI, 0); g.fill(); }); }
  else if (p.type === 'well') {
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx, y + 27, 14, 4.5, 0, 0, 7); g.fill();
    g.fillStyle = '#6e675c'; g.beginPath(); g.ellipse(cx, y + 22, 12, 6, 0, 0, 7); g.fill(); g.fillRect(cx - 12, y + 16, 24, 6);
    g.fillStyle = '#8f887b'; g.beginPath(); g.ellipse(cx, y + 16, 12, 6, 0, 0, 7); g.fill(); g.strokeStyle = '#3a342c'; g.lineWidth = 1; g.stroke();
    g.fillStyle = '#1f3a5a'; g.beginPath(); g.ellipse(cx, y + 16, 8.5, 3.8, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(160,200,255,.35)'; g.fillRect(cx - 4, y + 15, 5, 1.2);
    g.strokeStyle = '#3a342c'; g.lineWidth = 0.8; for (let i = -9; i <= 9; i += 6) { g.beginPath(); g.moveTo(cx + i, y + 19); g.lineTo(cx + i, y + 25); g.stroke(); }
    g.fillStyle = '#5a3a1a'; g.fillRect(cx - 12, y - 2, 2.5, 18); g.fillRect(cx + 9.5, y - 2, 2.5, 18);
    g.fillStyle = '#8a3a2a'; g.beginPath(); g.moveTo(cx - 15, y + 1); g.lineTo(cx, y - 8); g.lineTo(cx + 15, y + 1); g.closePath(); g.fill(); g.strokeStyle = '#3a1a10'; g.stroke();
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 10, y + 3); g.lineTo(cx + 10, y + 3); g.stroke();
    g.strokeStyle = '#c8b890'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(cx + 2, y + 3); g.lineTo(cx + 2, y + 10); g.stroke(); g.fillStyle = '#7a5a34'; g.fillRect(cx, y + 9, 4, 4);
  }
  else if (p.type === 'stone') { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx + 2, y + 28, 9, 3, 0, 0, 7); g.fill(); g.fillStyle = '#5a524c'; g.beginPath(); g.moveTo(cx - 7, y + 28); g.lineTo(cx - 6, y + 2); g.lineTo(cx + 1, y - 3); g.lineTo(cx + 7, y + 3); g.lineTo(cx + 7, y + 28); g.closePath(); g.fill(); g.strokeStyle = '#1a1410'; g.lineWidth = 1; g.stroke(); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(cx - 5, y + 3, 3, 22); g.strokeStyle = `rgba(255,${130 + Math.sin(t / 200 + p.x) * 40},40,.8)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 2, y + 8); g.lineTo(cx + 2, y + 13); g.lineTo(cx - 1, y + 18); g.stroke(); }
  else if (p.type === 'seat') { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 4, y + 24, 25, 3); g.fillStyle = '#5a3a1a'; g.fillRect(x + 6, y + 18, 3, 8); g.fillRect(x + 23, y + 18, 3, 8); g.fillStyle = '#9a7040'; g.fillRect(x + 3, y + 16, 26, 4); g.fillRect(x + 3, y + 9, 26, 3); g.strokeStyle = '#4a2a10'; g.lineWidth = 1; g.strokeRect(x + 3, y + 16, 26, 4); g.strokeRect(x + 3, y + 9, 26, 3); }
  else if (p.type === 'barrel') { g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx, y + 27, 9, 3, 0, 0, 7); g.fill(); g.fillStyle = '#8a5a30'; g.beginPath(); g.roundRect(cx - 8, y + 9, 16, 18, 4); g.fill(); g.strokeStyle = '#3a2410'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#4a4a4e'; g.fillRect(cx - 8, y + 13, 16, 2); g.fillRect(cx - 8, y + 22, 16, 2); g.fillStyle = '#a87a48'; g.beginPath(); g.ellipse(cx, y + 9.5, 7.5, 2.5, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(cx - 5, y + 11, 2.5, 14); }
  else if (p.type === 'tub') { g.fillStyle = '#6a4a2a'; g.beginPath(); g.roundRect(cx - 9, y + 17, 18, 10, 3); g.fill(); g.strokeStyle = '#3a2410'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#3a6a2a'; g.beginPath(); g.ellipse(cx, y + 16, 9, 5, 0, 0, 7); g.fill(); [[-5, 14, '#f0e060'], [0, 12, '#e870a0'], [5, 15, '#ffffff'], [-2, 17, '#e87040'], [4, 11, '#a0a0ff']].forEach(([dx, dy, c]) => { g.fillStyle = c; g.beginPath(); g.arc(cx + dx, y + dy, 2, 0, 7); g.fill(); }); }
  else if (p.type === 'crops') { for (let i = 0; i < 3; i++) { const yy = y + 8 + i * 9; g.fillStyle = '#5a4026'; g.fillRect(x + 1, yy + 3, 30, 3); for (let k = 0; k < 4; k++) { const xx = x + 4 + k * 8 + (i % 2) * 2, sw = Math.sin(t / 900 + p.x + k) * 0.8; g.fillStyle = '#4a8a2a'; g.beginPath(); g.ellipse(xx + sw, yy + 1, 3, 3.5, 0, 0, 7); g.fill(); g.fillStyle = (p.x + p.y + i) % 3 === 0 ? '#e88a2a' : '#6ab040'; g.beginPath(); g.arc(xx + sw, yy, 1.5, 0, 7); g.fill(); } } }
  else if (p.type === 'hay') { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx, y + 27, 12, 3.5, 0, 0, 7); g.fill(); g.fillStyle = '#d8b050'; g.beginPath(); g.roundRect(cx - 11, y + 11, 22, 16, 5); g.fill(); g.strokeStyle = '#8a6a20'; g.lineWidth = 1; g.stroke(); g.strokeStyle = '#a88a30'; for (let i = -7; i <= 7; i += 4) { g.beginPath(); g.moveTo(cx + i, y + 13); g.lineTo(cx + i + 1, y + 25); g.stroke(); } g.strokeStyle = '#6a4a1a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 11, y + 19); g.lineTo(cx + 11, y + 19); g.stroke(); }
  else if (p.type === 'cart') { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 2, y + 24, 28, 4); g.fillStyle = '#8a6036'; g.fillRect(x + 2, y + 10, 24, 11); g.strokeStyle = '#3a2410'; g.lineWidth = 1; g.strokeRect(x + 2, y + 10, 24, 11); g.fillStyle = '#d8b050'; g.beginPath(); g.ellipse(x + 14, y + 10, 11, 3.5, 0, Math.PI, 0); g.fill(); g.strokeStyle = '#5a3a1a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 26, y + 18); g.lineTo(x + 32, y + 20); g.stroke(); g.fillStyle = '#5a3a1a'; g.beginPath(); g.arc(x + 9, y + 23, 5, 0, 7); g.fill(); g.fillStyle = '#a07a4a'; g.beginPath(); g.arc(x + 9, y + 23, 2, 0, 7); g.fill(); }
  else if (p.type === 'rug') { g.fillStyle = '#8a2a2a'; g.fillRect(x - 10, y + 4, 52, 26); g.strokeStyle = '#d8a040'; g.lineWidth = 2; g.strokeRect(x - 7, y + 7, 46, 20); g.fillStyle = '#d8a040'; g.beginPath(); g.moveTo(cx, y + 10); g.lineTo(cx + 9, y + 17); g.lineTo(cx, y + 24); g.lineTo(cx - 9, y + 17); g.closePath(); g.fill(); }
  else if (p.type === 'table') { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x + 5, y + 22, 24, 4); g.fillStyle = '#5a3a1a'; g.fillRect(x + 6, y + 16, 3, 9); g.fillRect(x + 23, y + 16, 3, 9); g.fillStyle = '#a07a4a'; g.fillRect(x + 4, y + 9, 24, 9); g.strokeStyle = '#4a2a10'; g.lineWidth = 1; g.strokeRect(x + 4, y + 9, 24, 9); g.fillStyle = '#e8e0d0'; g.beginPath(); g.ellipse(x + 11, y + 12, 3, 1.6, 0, 0, 7); g.fill(); g.fillStyle = '#c8a060'; g.fillRect(x + 19, y + 10, 4, 5); }
  else if (p.type === 'tent') { // canvas tent with a dark doorway and guy ropes
    const col = ['#c8b088', '#a87a5a', '#8a9a6a'][(p.x + p.y) % 3];
    g.strokeStyle = '#5a4a30'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 2, y + 30); g.lineTo(x + 6, y + 10); g.moveTo(x + 34, y + 30); g.lineTo(x + 26, y + 10); g.stroke();
    g.fillStyle = col; g.strokeStyle = '#3a2a18'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x + 1, y + 29); g.lineTo(cx, y - 2); g.lineTo(x + 31, y + 29); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(cx, y - 2); g.lineTo(x + 31, y + 29); g.lineTo(cx + 4, y + 29); g.closePath(); g.fill();
    g.fillStyle = '#2a1e12'; g.beginPath(); g.moveTo(cx - 5, y + 29); g.lineTo(cx, y + 13); g.lineTo(cx + 5, y + 29); g.closePath(); g.fill();
    g.fillStyle = '#6a4a2a'; g.fillRect(cx - 1, y - 5, 2, 5); g.fillStyle = '#c83a2a'; g.fillRect(cx + 1, y - 5, 6, 3);
  }
  else if (p.type === 'campfire') { // ring of stones, crossed logs and a flickering flame
    g.fillStyle = '#7a7470'; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.beginPath(); g.arc(cx + Math.cos(a) * 10, y + 22 + Math.sin(a) * 5, 2.6, 0, 7); g.fill(); }
    g.strokeStyle = '#5a3a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 7, y + 25); g.lineTo(cx + 7, y + 19); g.moveTo(cx - 7, y + 19); g.lineTo(cx + 7, y + 25); g.stroke();
    const f = Math.sin(t / 90 + p.x) * 1.5, h = 12 + Math.sin(t / 130) * 2;
    g.fillStyle = '#e8501a'; g.beginPath(); g.moveTo(cx - 6, y + 22); g.quadraticCurveTo(cx - 4 + f, y + 22 - h, cx + f, y + 22 - h - 4); g.quadraticCurveTo(cx + 4, y + 22 - h * 0.6, cx + 6, y + 22); g.closePath(); g.fill();
    g.fillStyle = '#ffc040'; g.beginPath(); g.moveTo(cx - 3, y + 22); g.quadraticCurveTo(cx - 1 + f, y + 22 - h * 0.6, cx + f * 0.5, y + 22 - h * 0.8); g.quadraticCurveTo(cx + 2, y + 22 - h * 0.3, cx + 3, y + 22); g.closePath(); g.fill();
    if (fx() !== 'off') { const gr = g.createRadialGradient(cx, y + 16, 2, cx, y + 16, 30); gr.addColorStop(0, 'rgba(255,170,70,.28)'); gr.addColorStop(1, 'rgba(255,170,70,0)'); g.fillStyle = gr; g.fillRect(cx - 30, y - 14, 60, 60); }
  }
  else if (p.type === 'bed') { g.fillStyle = '#5a3a1a'; g.fillRect(x + 5, y + 3, 22, 26); g.fillStyle = '#e8e0d0'; g.fillRect(x + 7, y + 5, 18, 6); g.fillStyle = '#3a6a9a'; g.fillRect(x + 7, y + 12, 18, 15); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x + 7, y + 12, 18, 2); }
  else if (p.type === 'signpost') { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx, y + 28, 5, 2, 0, 0, 7); g.fill(); g.fillStyle = '#5a3a1a'; g.fillRect(cx - 1.5, y + 2, 3, 26); [[y + 5, 1], [y + 12, -1]].forEach(([yy, d]) => { g.fillStyle = '#b08a52'; g.beginPath(); g.moveTo(cx, yy); g.lineTo(cx + d * 11, yy); g.lineTo(cx + d * 14, yy + 2.5); g.lineTo(cx + d * 11, yy + 5); g.lineTo(cx, yy + 5); g.closePath(); g.fill(); g.strokeStyle = '#3a2410'; g.lineWidth = 0.8; g.stroke(); }); }
}
// ---------- roofs ----------
// Every building wears a roof (thatch, clay tile or slate) with a timber-framed front wall, windows and a door.
// The roof lifts away when you're inside or right next to the building, or heading for someone in it.
const ROOFS = { thatch: ['#c8a050', '#a8823a', '#7a5a24'], tile: ['#b85a3a', '#9a4430', '#5a2418'], slate: ['#6a7480', '#56606c', '#2e343c'] };
function roofOpen(b) {
  if (settings.roofs === false) return true;
  const inR = (x, y, m) => x >= b.x0 - m && x <= b.x1 + m && y >= b.y0 - m && y <= b.y1 + m;
  if (inR(player.x, player.y, 1) || inR(Math.round(player.px), Math.round(player.py), 1)) return true;
  const tg = player.target; if (tg && tg.x !== undefined && inR(tg.x, tg.y, 0)) return true;
  return false;
}
function drawRoof(g, b, ox, oy, t) {
  const target = roofOpen(b) ? 0 : 1; b.fade = b.fade === undefined ? target : b.fade + (target - b.fade) * 0.18;
  if (b.fade < 0.02) return;
  const [c0, c1, c2] = ROOFS[b.roof] || ROOFS.thatch, X0 = b.x0 * TILE - ox - 5, X1 = (b.x1 + 1) * TILE - ox + 5;
  const top = b.y0 * TILE - oy - 18, eave = (b.y1 + 1) * TILE - oy - 13, base = (b.y1 + 1) * TILE - oy, ridge = top + (eave - top) * 0.38, w = X1 - X0;
  g.save(); g.globalAlpha = b.fade;
  // shadow cast to the south-east
  g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(X0 + 8, eave + 4, w, base - eave + 4);
  // front wall: plaster between dark timbers, with windows and the door
  g.fillStyle = '#d8c8a0'; g.fillRect(X0 + 4, eave, w - 8, base - eave);
  g.fillStyle = '#4a3018'; g.fillRect(X0 + 4, base - 3, w - 8, 3);
  for (let x = b.x0; x <= b.x1 + 1; x++) g.fillRect(Math.min(X1 - 7, Math.max(X0 + 4, x * TILE - ox - 1.5)), eave, 3, base - eave);
  const doorX = (b.doors || []).filter(([, y]) => y === b.y1).map(([x]) => x);
  for (let x = b.x0 + 1; x < b.x1; x++) {
    const X = x * TILE - ox;
    if (doorX.includes(x)) { g.fillStyle = '#5a3a1a'; g.fillRect(X + 8, eave + 1, 16, base - eave - 1); g.fillStyle = '#3a2410'; g.fillRect(X + 15.5, eave + 1, 1, base - eave - 1); g.fillStyle = '#d8b050'; g.fillRect(X + 19, eave + 6, 2, 2); continue; }
    if ((x - b.x0) % 2 === 1) { const lit = skyOn() && skyState().light < 0.5; g.fillStyle = lit ? '#ffd27a' : '#2a3a4a'; g.fillRect(X + 9, eave + 2, 14, 7); g.strokeStyle = '#4a3018'; g.lineWidth = 1.5; g.strokeRect(X + 9, eave + 2, 14, 7); g.beginPath(); g.moveTo(X + 16, eave + 2); g.lineTo(X + 16, eave + 9); g.stroke(); }
  }
  // facets: back slope (catches the light), front slope, and hipped ends on thatch and tile roofs
  const hr = b.roof === 'slate' ? 0 : Math.min(w * 0.18, 24), RL = X0 + hr, RR = X1 - hr;
  const face = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill(); };
  face([[X0, top], [X1, top], [RR, ridge], [RL, ridge]], c0);
  const fg = g.createLinearGradient(0, ridge, 0, eave); fg.addColorStop(0, shadeHex(c1, 0.08)); fg.addColorStop(1, shadeHex(c1, -0.18));
  face([[RL, ridge], [RR, ridge], [X1, eave], [X0, eave]], fg);
  if (hr) { face([[X0, top], [RL, ridge], [X0, eave]], shadeHex(c1, -0.08)); face([[X1, top], [X1, eave], [RR, ridge]], shadeHex(c1, -0.26)); }
  // texture: thatch strokes, or courses of tiles and slates
  g.save(); g.beginPath(); g.rect(X0, top, w, eave - top); g.clip();
  if (b.roof === 'thatch') {
    g.strokeStyle = 'rgba(90,60,20,.4)'; g.lineWidth = 1;
    for (let y = top + 3; y < eave; y += 5) for (let x = X0 + ((y * 7) % 6); x < X1; x += 6) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1.5, y + 4); g.stroke(); }
    g.fillStyle = 'rgba(255,240,180,.16)'; for (let y = top + 2; y < eave; y += 5) g.fillRect(X0, y, w, 1);
  } else {
    const row = b.roof === 'slate' ? 5 : 6, cell = b.roof === 'slate' ? 10 : 7;
    for (let y = top, i = 0; y < eave; y += row, i++) {
      g.fillStyle = 'rgba(0,0,0,.26)'; g.fillRect(X0, y + row - 1, w, 1);
      g.fillStyle = 'rgba(0,0,0,.14)'; for (let x = X0 + (i % 2) * cell / 2; x < X1; x += cell) g.fillRect(x, y, 1, row - 1);
      if (b.roof === 'tile') { g.fillStyle = 'rgba(255,220,190,.12)'; for (let x = X0 + (i % 2) * cell / 2; x < X1; x += cell) g.fillRect(x + 1.5, y + 1, cell - 3, 1.2); }
    }
  }
  g.restore();
  // ridge and hip lines, outline and the shadow under the eaves
  g.strokeStyle = c2; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(RL, ridge); g.lineTo(RR, ridge); if (hr) { g.moveTo(X0, top); g.lineTo(RL, ridge); g.lineTo(X0, eave); g.moveTo(X1, top); g.lineTo(RR, ridge); g.lineTo(X1, eave); } g.stroke();
  g.lineWidth = 1.5; g.strokeRect(X0, top, w, eave - top);
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X0, eave, w, 3);
  // chimney (with smoke) on the back slope
  if (b.chimney) {
    const cx = b.chimney * TILE - ox + 10; g.fillStyle = '#7a5a4a'; g.fillRect(cx, top - 10, 12, ridge - top + 4); g.fillStyle = '#4a3428'; g.fillRect(cx - 1.5, top - 12, 15, 4);
    g.fillStyle = 'rgba(0,0,0,.2)'; for (let yy = top - 6; yy < ridge; yy += 5) g.fillRect(cx, yy, 12, 1);
    if (fx() !== 'off' && !settings.reducedMotion) for (let k = 0; k < 3; k++) { const ph = (t / 2600 + k / 3 + b.x0 * 0.13) % 1; g.fillStyle = `rgba(210,210,210,${0.3 * (1 - ph)})`; g.beginPath(); g.arc(cx + 6 + Math.sin(ph * 5 + k) * 4, top - 14 - ph * 36, 3 + ph * 7, 0, 7); g.fill(); }
  }
  // a hanging sign says what the building is for
  if (b.sign) {
    const dx = doorX.length ? doorX[0] : Math.round((b.x0 + b.x1) / 2), sx = dx * TILE - ox + (doorX.length ? 34 : 16), sy = eave - 4;
    g.strokeStyle = '#2a1a0a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(sx - 6, sy - 6); g.lineTo(sx + 8, sy - 6); g.stroke(); g.beginPath(); g.moveTo(sx - 4, sy - 6); g.lineTo(sx - 4, sy); g.moveTo(sx + 6, sy - 6); g.lineTo(sx + 6, sy); g.stroke();
    g.fillStyle = '#7a5434'; g.strokeStyle = '#2a1a0a'; g.lineWidth = 1; g.beginPath(); g.roundRect(sx - 8, sy, 16, 13, 2); g.fill(); g.stroke();
    const ix = sx, iy = sy + 6.5;
    if (b.sign === 'anvil') { g.fillStyle = '#c8c8d0'; g.fillRect(ix - 5, iy - 3, 10, 3); g.fillRect(ix - 2, iy, 4, 2.5); g.fillRect(ix - 4, iy + 2.5, 8, 1.5); }
    else if (b.sign === 'coin') { g.fillStyle = '#f0c040'; g.beginPath(); g.arc(ix, iy, 4, 0, 7); g.fill(); g.strokeStyle = '#8a6010'; g.stroke(); }
    else if (b.sign === 'bag') { g.fillStyle = '#c8a060'; g.beginPath(); g.ellipse(ix, iy + 1, 4.5, 4, 0, 0, 7); g.fill(); g.fillRect(ix - 2, iy - 5, 4, 3); g.strokeStyle = '#6a4a20'; g.lineWidth = 1; g.beginPath(); g.moveTo(ix - 2.5, iy - 2); g.lineTo(ix + 2.5, iy - 2); g.stroke(); }
    else if (b.sign === 'mug') { g.fillStyle = '#e8d8b0'; g.fillRect(ix - 4, iy - 3, 7, 7); g.strokeStyle = '#e8d8b0'; g.lineWidth = 1.5; g.beginPath(); g.arc(ix + 3.5, iy + 0.5, 2.2, -1.4, 1.4); g.stroke(); g.fillStyle = '#fff'; g.fillRect(ix - 4, iy - 4, 7, 2); }
    else { g.fillStyle = '#ffe08a'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2 : 5; g.lineTo(ix + Math.cos(a) * r, iy + Math.sin(a) * r); } g.closePath(); g.fill(); }
  }
  g.restore();
}
// Butterflies over meadows and smoke from the forge and range chimneys.
function ambient(g, t, ox, oy, x0, y0, x1, y1) {
  if (fx() === 'off' || settings.reducedMotion) return;
  for (let i = 0; i < 6; i++) { const bx = 20 + (i * 7) % 30 + Math.sin(t / 2300 + i * 2) * 3, by = 28 + (i * 5) % 14 + Math.cos(t / 1900 + i) * 2; if (bx < x0 - 1 || bx > x1 || by < y0 - 1 || by > y1) continue; const X = bx * TILE - ox, Y = by * TILE - oy, w = Math.abs(Math.sin(t / 90 + i)) * 3 + 0.5; g.fillStyle = ['#f0e060', '#ffffff', '#f0a0d0'][i % 3]; g.fillRect(X - w, Y, w, 2.5); g.fillRect(X + 0.5, Y, w, 2.5); }
  objects.forEach((o) => { if (o.type !== 'furnace' && o.type !== 'range') return; if (o.x < x0 - 1 || o.x > x1 || o.y < y0 - 2 || o.y > y1) return; for (let k = 0; k < 4; k++) { const ph = ((t / 2400 + k / 4 + o.x * 0.1) % 1); g.fillStyle = `rgba(200,200,200,${0.28 * (1 - ph)})`; g.beginPath(); g.arc(o.x * TILE - ox + 22 + Math.sin(ph * 6 + k) * 4, o.y * TILE - oy - ph * 40, 3 + ph * 7, 0, 7); g.fill(); } });
}
function drawObj(g, o, x, y, t) {
  const cx = x + 16, cy = y + 16;
  g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(cx + 2, cy + 10, 13, 4, 0, 0, 7); g.fill();
  if (o.type === 'furnace') { g.fillStyle = '#6a5a52'; g.fillRect(x + 3, y + 2, 26, 26); g.fillStyle = '#2a1a14'; g.fillRect(x + 9, y + 12, 14, 12); g.fillStyle = `rgba(255,${120 + Math.sin(t / 150) * 40},30,.9)`; g.fillRect(x + 11, y + 16, 10, 8); }
  else if (o.type === 'anvil') { g.fillStyle = '#3a3a42'; g.fillRect(x + 6, y + 10, 22, 7); g.beginPath(); g.moveTo(x + 6, y + 10); g.lineTo(x + 1, y + 12); g.lineTo(x + 6, y + 15); g.fill(); g.fillRect(x + 12, y + 17, 9, 6); g.fillRect(x + 8, y + 23, 17, 5); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x + 6, y + 10, 22, 2); }
  else if (o.type === 'range') { g.fillStyle = '#4a4440'; g.fillRect(x + 3, y + 6, 26, 22); g.fillStyle = '#222'; g.fillRect(x + 6, y + 9, 20, 6); g.fillStyle = `rgba(255,${100 + Math.sin(t / 120) * 50},20,.9)`; g.beginPath(); g.arc(cx, y + 22, 5 + Math.sin(t / 90), 0, 7); g.fill(); }
  else if (o.type === 'board') { g.fillStyle = '#5a3a1a'; g.fillRect(x + 6, y + 14, 3, 15); g.fillRect(x + 23, y + 14, 3, 15); g.fillStyle = '#8a6a3a'; g.fillRect(x + 3, y + 2, 26, 16); g.fillStyle = '#e8e0c8'; g.fillRect(x + 6, y + 5, 8, 9); g.fillRect(x + 17, y + 4, 9, 7); g.fillStyle = '#c84a3a'; g.fillRect(x + 9, y + 5, 2, 2); }
  else if (o.type === 'bank') { g.fillStyle = '#6a4a2a'; g.fillRect(x + 4, y + 10, 24, 17); g.fillStyle = '#8a5a2a'; g.beginPath(); g.moveTo(x + 4, y + 12); g.quadraticCurveTo(cx, y, x + 28, y + 12); g.fill(); g.fillStyle = '#e8c440'; g.fillRect(x + 4, y + 12, 24, 2); g.fillRect(cx - 2, y + 13, 4, 5); }
  else if (o.type === 'bench') { g.fillStyle = '#7a5a34'; g.fillRect(x + 2, y + 10, 28, 6); g.fillStyle = '#5a3a1a'; g.fillRect(x + 4, y + 16, 3, 12); g.fillRect(x + 25, y + 16, 3, 12); g.fillStyle = '#8a8a90'; g.fillRect(x + 8, y + 6, 6, 4); g.fillStyle = '#6a8a3a'; g.fillRect(x + 17, y + 7, 9, 3); }
  else if (o.type === 'shrine') {
    const v = player.vigil || { slain: {}, active: null }, awake = monsters.some((m) => !m.dead && m.type === o.sister), rest = v.slain[o.sister];
    g.fillStyle = '#6a6672'; g.fillRect(x + 6, y + 14, 20, 14); g.fillStyle = '#8a8694'; g.fillRect(x + 4, y + 10, 24, 5); g.fillRect(x + 8, y + 26, 16, 3);
    g.fillStyle = MONSTERS[o.sister].color; g.beginPath(); g.arc(cx, y + 20, 3.5, 0, 7); g.fill();
    g.fillStyle = '#e8e0c8'; g.fillRect(cx - 2, y + 3, 4, 8);
    if (awake || rest) { const f = 0.8 + Math.sin(t / 90) * 0.2, col = rest ? '120,170,255' : '255,150,60'; g.fillStyle = `rgba(${col},${f})`; g.beginPath(); g.ellipse(cx, y + 1, 2.5, 4.5, 0, 0, 7); g.fill(); if (fx() !== 'off') { const gr = g.createRadialGradient(cx, y + 2, 1, cx, y + 2, 16); gr.addColorStop(0, `rgba(${col},.4)`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(cx - 16, y - 14, 32, 32); } }
  }
  else if (o.type === 'brazier') {
    const lit = typeof varkh === 'function' && varkh(), cx = x + 16, f = Math.sin(t / 90) * 1.5;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx, y + 28, 11, 3.5, 0, 0, 7); g.fill();
    g.fillStyle = '#3a3030'; g.fillRect(cx - 2, y + 16, 4, 12); g.fillRect(cx - 8, y + 26, 16, 3);
    g.fillStyle = '#5a4a40'; g.beginPath(); g.moveTo(cx - 11, y + 10); g.lineTo(cx + 11, y + 10); g.lineTo(cx + 7, y + 18); g.lineTo(cx - 7, y + 18); g.closePath(); g.fill(); g.strokeStyle = '#1a1008'; g.lineWidth = 1; g.stroke();
    g.fillStyle = lit ? '#ffe08a' : '#ff6a2a'; g.beginPath(); g.moveTo(cx - 7, y + 10); g.quadraticCurveTo(cx - 4, y - (lit ? 8 : 0) + f, cx, y + 2 + f); g.quadraticCurveTo(cx + 4, y - (lit ? 10 : 2) - f, cx + 7, y + 10); g.closePath(); g.fill();
    if (fx() !== 'off') { const gr = g.createRadialGradient(cx, y + 6, 1, cx, y + 6, lit ? 30 : 18); gr.addColorStop(0, 'rgba(255,160,60,.45)'); gr.addColorStop(1, 'rgba(255,160,60,0)'); g.fillStyle = gr; g.fillRect(cx - 30, y - 24, 60, 60); }
  }
  else if (o.type === 'reliquary') {
    const open = typeof vigilDone === 'function' && player.vigil && vigilDone();
    g.fillStyle = '#4a4650'; g.fillRect(x + 3, y + 14, 26, 14); g.fillStyle = '#6a6672'; g.fillRect(x + 3, y + 14, 26, 3);
    g.fillStyle = open ? '#d8c890' : '#5a5664'; g.save(); if (open) { g.translate(x + 3, y + 14); g.rotate(-0.5); g.fillRect(0, -6, 26, 6); g.restore(); } else { g.fillRect(x + 2, y + 8, 28, 6); g.restore(); }
    [[9, '#9a3a2a'], [16, '#3a7a4a'], [23, '#6a4aa8']].forEach(([dx, c]) => { g.fillStyle = (player.vigil && player.vigil.slain[{ 9: 'maren', 16: 'sable', 23: 'isolde' }[dx]]) ? c : '#3a3640'; g.beginPath(); g.arc(x + dx, y + 21, 2.5, 0, 7); g.fill(); });
    if (open && fx() !== 'off') { const gr = g.createRadialGradient(cx, y + 12, 1, cx, y + 12, 22); gr.addColorStop(0, 'rgba(255,230,150,.55)'); gr.addColorStop(1, 'rgba(255,230,150,0)'); g.fillStyle = gr; g.fillRect(cx - 22, y - 10, 44, 44); }
  }
  else if (o.type === 'sign') { g.fillStyle = '#5a3a1a'; g.fillRect(cx - 1.5, y + 8, 3, 21); g.fillStyle = '#9a7a4a'; g.beginPath(); g.moveTo(x + 4, y + 6); g.lineTo(x + 24, y + 6); g.lineTo(x + 29, y + 10); g.lineTo(x + 24, y + 14); g.lineTo(x + 4, y + 14); g.closePath(); g.fill(); g.strokeStyle = '#3a2a1a'; g.stroke(); }
}
// People are drawn a third larger than a tile's art grid, scaled up around their feet, so they read clearly at a glance.
const CHAR_SCALE = 1.32, MON_SCALE = 1.18;
// World scale, measured against the player (who stands about 1.3 tiles tall). Scenery art is drawn on a
// one-tile grid; these factors grow it around its base so a tree towers over you, a market stall is
// wider than a person and a barrel comes up to your waist. Things missing from the table stay at 1.
const WORLD_SCALE = {
  node: { tree: 1.75, oak: 1.9, willow: 1.85, pine: 1.95, yew: 2.05, emberwood: 1.95, rock: 1.3 },
  prop: { stall: 1.5, well: 1.45, tent: 1.6, cart: 1.45, lantern: 1.5, signpost: 1.35, hay: 1.3, barrel: 1.2, crate: 1.25, campfire: 1.15, table: 1.1, seat: 1.1, tub: 1.15, log: 1.2, stone: 1.25 },
  obj: { furnace: 1.3, anvil: 1.15, range: 1.3, bank: 1.25, board: 1.35, brazier: 1.4, bench: 1.2, shrine: 1.5, reliquary: 1.4, sign: 1.3 },
  ruin: 1.2,
  qspot: { hay: 1.3, stones: 1.25 },
};
// Creatures whose art came out small next to the new trees: the walking-tree warden should stand as tall
// as a tree, and the bosses (Gnarltusk, the mirewyrm, the golem) should clearly outsize what's around them.
const MON_EXTRA = { grove_warden: 1.7, gnarltusk: 1.3, mirewyrm: 1.45, golem: 1.2 };
function worldScale(kind, type) {
  const t = WORLD_SCALE[kind]; if (typeof t === 'number') return t;
  if (!t) return 1;
  if (t[type]) return t[type];
  if (kind === 'node') { const nd = NODES[type] || {}; if (nd.skill === 'mining') return t.rock; if (nd.skill === 'woodcutting') return nd.pine ? t.pine : nd.big ? 2.05 : t.tree; }
  return 1;
}
// Draw fn() grown by k around the base point (cx, fy); alpha < 1 lets the player show through a canopy.
function drawScaled(g, cx, fy, k, fn, alpha) {
  if (k === 1 && !(alpha < 1)) { fn(); return; }
  g.save(); if (alpha < 1) g.globalAlpha *= alpha; scaleAtFeet(g, cx, fy, k); fn(); g.restore();
}
// A tree's canopy fades while the player stands just behind (north of) it, so you never lose your character.
function canopyAlpha(n) {
  if (player.dead) return 1;
  const dx = Math.abs(player.px - n.x), dy = n.y - player.py;
  return dx <= 1.1 && dy > 0 && dy <= 2.2 ? 0.55 : 1;
}
function scaleAtFeet(g, cx, fy, k) { g.translate(cx, fy); g.scale(k, k); g.translate(-cx, -fy); }
function drawHuman(g, x, y, o) {
  g.save(); scaleAtFeet(g, x + 16, y + 29, CHAR_SCALE); drawHumanBody(g, x, y, o); g.restore();
}
function drawHumanBody(g, x, y, o) {
  const t = o.t, cx = x + 16, by = y + 18 + (o.moving ? -Math.abs(Math.sin(t / 80)) * 2 : 0);
  g.lineWidth = 1.2; g.strokeStyle = '#1a1208';
  g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx, y + 28, 9, 3.5, 0, 0, 7); g.fill();
  const leg = o.moving ? Math.sin(t / 80) * 3 : 0;
  g.fillStyle = o.legs || '#3a2a1a'; g.fillRect(cx - 5, by + 4, 4, 7 + leg * 0.4); g.strokeRect(cx - 5, by + 4, 4, 7 + leg * 0.4); g.fillRect(cx + 1, by + 4, 4, 7 - leg * 0.4); g.strokeRect(cx + 1, by + 4, 4, 7 - leg * 0.4);
  // back arm
  g.fillStyle = shadeHex(o.body, -0.25); g.beginPath(); g.roundRect(cx - 10, by - 5 - leg * 0.3, 4, 10, 2); g.fill(); g.stroke();
  g.fillStyle = o.body; g.beginPath(); g.roundRect(cx - 7, by - 7, 14, 13, 4); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(cx - 5, by - 6, 4, 10);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(cx - 7, by + 2, 14, 2);
  if (o.amulet) { g.fillStyle = o.amulet; g.beginPath(); g.arc(cx, by - 3, 2, 0, 7); g.fill(); }
  // head
  g.fillStyle = o.skin || '#f0c8a0'; g.beginPath(); g.arc(cx, by - 12, 5.5, 0, 7); g.fill(); g.stroke();
  g.fillStyle = o.hair; g.beginPath(); g.arc(cx, by - 13.5, 5.8, Math.PI * 1.05, Math.PI * 1.95); g.fill();
  g.fillStyle = '#2a1a10'; g.fillRect(cx - 2.5, by - 12, 1.5, 1.5); g.fillRect(cx + 1.5, by - 12, 1.5, 1.5);
  // weapon arm
  // Each weapon family moves differently: daggers and spears thrust, axes and maces chop, greatswords sweep wide.
  const SW = { dagger: [-0.4, 0.2, 9, 5], spear: [-0.5, 0.3, 18, 7], sword: [-2.2, 0.4, 14, 0], waraxe: [-2.9, 1.0, 14, 0], mace: [-2.7, 1.1, 13, 0], greatsword: [-3.1, 1.1, 20, 0] }[o.family] || [-2.2, 0.4, o.dagger ? 9 : 14, 0];
  const ease = o.swing ? (o.family === 'waraxe' || o.family === 'mace' || o.family === 'greatsword' ? (o.swing < 0.35 ? -o.swing * 0.4 : (o.swing - 0.35) / 0.65) : Math.sin(o.swing * Math.PI / 2)) : 0;
  const a = o.swing ? SW[0] + Math.max(0, ease) * (SW[1] - SW[0]) + Math.min(0, ease) : -0.9;
  const thrust = o.swing && SW[3] ? Math.sin(o.swing * Math.PI) * SW[3] : 0;
  const hx = cx + 8, hy = by - 1;
  if (o.weapon) {
    const L = SW[2] + thrust;
    if (o.trail && o.swing > 0.15 && o.swing < 0.9 && !SW[3]) { g.strokeStyle = 'rgba(255,255,240,.35)'; g.lineWidth = 3; g.beginPath(); g.arc(hx, hy, L - 1, Math.min(SW[0], a), a); g.stroke(); }
    g.strokeStyle = '#1a1208'; g.lineWidth = 4; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(a) * L, hy + Math.sin(a) * L); g.stroke();
    g.strokeStyle = o.weapon; g.lineWidth = 2.4; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(a) * L, hy + Math.sin(a) * L); g.stroke();
    g.strokeStyle = '#6a4a2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx - Math.sin(a) * 3, hy + Math.cos(a) * 3); g.lineTo(hx + Math.sin(a) * 3, hy - Math.cos(a) * 3); g.stroke();
  }
  g.lineWidth = 1.2; g.strokeStyle = '#1a1208'; g.fillStyle = shadeHex(o.body, -0.1); g.beginPath(); g.arc(hx, hy, 2.8, 0, 7); g.fill(); g.stroke();
}
// Colours of everything worn, for drawing a character (yours and other players').
// Gear tier: the highest level an item asks for, in steps of ten (0 = starter, 4 = level 40+). Higher tiers show on
// the character: trim at 10+, shoulder plates and a nose guard at 20+, a gold crest and plume at 30+, a glow at 40+.
const TIER_TRIM = [null, '#b08050', '#c8ccd4', '#e8b840', '#ffe9a0'];
function gearTier(id) { const it = id && ITEMS[id]; if (!it || !it.req) return 0; return Math.min(4, Math.floor(Math.max(...Object.values(it.req)) / 10)); }
// Colours of everything worn, for drawing a character (yours and other players'). A full gear set adds an aura.
function gearLook(eq, look) {
  const c = (slot) => (eq && eq[slot] && ITEMS[eq[slot]] ? ITEMS[eq[slot]].c : null);
  const worn = Object.values(eq || {}), full = Object.values(SETS).find((S) => S.pieces.every((p) => worn.includes(p)));
  return { body: c('body') || LOOKS.shirt[(look || {}).shirt || 0], legs: c('legs') || '#4a3a2a', helm: c('head'), cape: c('cape'), boots: c('feet'), gloves: c('hands'), amulet: c('amulet'), shield: c('offhand'),
    tb: gearTier(eq && eq.body), th: gearTier(eq && eq.head), tl: gearTier(eq && eq.legs), ts: gearTier(eq && eq.offhand), aura: full ? ITEMS[full.pieces[1]].c : null };
}
const petPos = {};
// ---------- posed characters (anim.js gives the pose; this draws it) ----------
// Draws a person doing an activity: crouch, lean, both arms and the tool in hand. Faces right unless o.face < 0.
function drawPosed(g, x, y, o) {
  const P = o.pose, t = o.t, cx = x + 16, c = P.crouch || 0, face = o.face < 0 ? -1 : 1;
  g.save(); scaleAtFeet(g, cx, y + 29, o.scale || CHAR_SCALE);
  if (face < 0) { g.translate(2 * cx, 0); g.scale(-1, 1); }
  const K = o.scale || CHAR_SCALE, rt = o.target ? { x: cx + (o.target.x - cx) / K, y: y + 29 + (o.target.y - y - 29) / K } : null; // the target, in the scaled frame
  const tgt = rt ? { x: face < 0 ? 2 * cx - rt.x : rt.x, y: rt.y } : null;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx, y + 28, 9, 3.5, 0, 0, 7); g.fill();
  const glow = o.aura || (o.tb >= 4 ? TIER_TRIM[4] : null);
  if (glow) { // a soft pulse behind top-tier gear and full sets
    const pu = 0.5 + 0.5 * Math.sin(t / 450), gr = g.createRadialGradient(cx, y + 14, 2, cx, y + 14, 19);
    gr.addColorStop(0, hexA(glow, 0.32 + pu * 0.18)); gr.addColorStop(1, hexA(glow, 0));
    g.fillStyle = gr; g.beginPath(); g.ellipse(cx, y + 14, 15, 19, 0, 0, 7); g.fill();
    if (o.aura) { g.strokeStyle = hexA(o.aura, 0.55 + pu * 0.3); g.lineWidth = 1.2; g.beginPath(); g.ellipse(cx, y + 28, 11, 4.2, 0, 0, 7); g.stroke(); }
  }
  // legs: hips drop and knees push forward as the body crouches; a stride when walking
  const hipY = y + 21 + c * 4, foot = y + 29, w = P.walk || 0;
  const leg = (hx, stride, col) => {
    const fx = hx + stride * 3, kx = hx + c * 4 + stride * 1.5, ky = (hipY + foot) / 2 - c * 1;
    g.strokeStyle = '#1a1208'; g.lineWidth = 5; g.beginPath(); g.moveTo(hx, hipY); g.lineTo(kx, ky); g.lineTo(fx, foot); g.stroke();
    g.strokeStyle = col; g.lineWidth = 3.2; g.beginPath(); g.moveTo(hx, hipY); g.lineTo(kx, ky); g.lineTo(fx, foot); g.stroke();
    if (o.boots) { g.fillStyle = o.boots; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.roundRect(fx - 2.5, foot - 3, 6, 4, 1.5); g.fill(); g.stroke(); }
    if (o.tl >= 2) { g.fillStyle = TIER_TRIM[Math.min(o.tl, 3)]; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.arc(kx, ky, 1.9, 0, 7); g.fill(); g.stroke(); } // knee guard
  };
  leg(cx - 2.5, -w, shadeHex(o.legs || '#3a2a1a', -0.15)); leg(cx + 2.5, w, o.legs || '#3a2a1a');
  // upper body pivots at the hips
  g.translate(cx, hipY); g.rotate(P.lean || 0);
  const SH = { f: [4, -9], b: [-4, -9] }, AL = 9;
  const handOf = (sh, a) => { const th = Math.PI / 2 - a; return [sh[0] + Math.cos(th) * AL, sh[1] + Math.sin(th) * AL, th]; };
  const local = tgt ? (() => { // target in the rotated body frame
    const dx = tgt.x - cx, dy = tgt.y - hipY, r = -(P.lean || 0); return { x: dx * Math.cos(r) - dy * Math.sin(r), y: dx * Math.sin(r) + dy * Math.cos(r) }; })() : null;
  const limb = (sh, hand, col) => {
    g.strokeStyle = '#1a1208'; g.lineWidth = 5.2; g.beginPath(); g.moveTo(sh[0], sh[1]); g.lineTo(hand[0], hand[1]); g.stroke();
    g.strokeStyle = col; g.lineWidth = 3.4; g.beginPath(); g.moveTo(sh[0], sh[1]); g.lineTo(hand[0], hand[1]); g.stroke();
    g.fillStyle = o.gloves || o.skin || '#f0c8a0'; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.arc(hand[0], hand[1], o.gloves ? 2.5 : 2.1, 0, 7); g.fill(); g.stroke();
  };
  if (o.cape) { const fl = Math.sin(t / (w ? 110 : 600)) * (w ? 1.6 : 0.6); g.fillStyle = o.cape; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, -11); g.lineTo(3, -11); g.lineTo(-1 + fl, 8); g.lineTo(-11 + fl * 1.6, 6); g.closePath(); g.fill(); g.stroke(); g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.moveTo(-4, -10); g.lineTo(-9 + fl, 5); g.lineTo(-6 + fl, 6); g.closePath(); g.fill(); }
  // back arm (behind the body): bellows hand, stirring hand, tongs, guard or the second hand on a two-handed tool
  const hb = handOf(SH.b, P.armL);
  limb(SH.b, hb, shadeHex(o.body, -0.28));
  if (o.kind === 'hammer') drawTool(g, 'tongs', hb[0], hb[1], hb[2] + 0.5, o, local, P);
  if (o.kind === 'bench') { g.fillStyle = '#9a7040'; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.fillRect(hb[0] - 3, hb[1] - 2, 6, 4); g.strokeRect(hb[0] - 3, hb[1] - 2, 6, 4); }
  if (o.shield) { g.fillStyle = o.shield; g.strokeStyle = '#1a1208'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(hb[0] - 4, hb[1] - 6, 8, 12, 3); g.fill(); g.stroke(); if (o.ts >= 1) { g.strokeStyle = TIER_TRIM[o.ts]; g.lineWidth = 1; g.beginPath(); g.roundRect(hb[0] - 2.8, hb[1] - 4.8, 5.6, 9.6, 2); g.stroke(); } if (o.ts >= 3) { g.fillStyle = TIER_TRIM[3]; g.beginPath(); g.arc(hb[0], hb[1], 1.5, 0, 7); g.fill(); } }
  // torso and head
  g.lineWidth = 1.2; g.strokeStyle = '#1a1208';
  g.fillStyle = o.body; g.beginPath(); g.roundRect(-7, -12, 14, 14, 4); g.fill(); g.stroke();
  g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(-5, -11, 4, 10);
  g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-7, -3, 14, 2);
  if (o.tb >= 1) { // armour trim at the collar and belt
    g.fillStyle = TIER_TRIM[o.tb]; g.fillRect(-7, -12.5, 14, 1.6); g.fillRect(-7, -3.2, 14, 1.6);
    if (o.tb >= 2) { g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.fillStyle = shadeHex(o.body, 0.15); g.beginPath(); g.ellipse(-6, -11, 3.6, 2.6, -0.3, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.ellipse(6, -11, 3.6, 2.6, 0.3, 0, 7); g.fill(); g.stroke(); g.fillStyle = TIER_TRIM[o.tb]; g.fillRect(-7.5, -12, 2, 1.2); g.fillRect(5.5, -12, 2, 1.2); }
    if (o.tb >= 3) { g.fillStyle = TIER_TRIM[3]; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -10); g.lineTo(2.6, -7); g.lineTo(0, -4.4); g.lineTo(-2.6, -7); g.closePath(); g.fill(); g.stroke(); } // crest
  }
  if (o.amulet) { g.fillStyle = o.amulet; g.beginPath(); g.arc(0, -8, 2, 0, 7); g.fill(); }
  const chew = o.kind === 'eat' && P.phase > 0.35 && P.phase < 0.65 ? Math.sin(t / 50) * 0.6 : 0;
  g.fillStyle = o.skin || '#f0c8a0'; g.beginPath(); g.arc(1, -17 + chew * 0.3, 5.5, 0, 7); g.fill(); g.stroke();
  g.fillStyle = o.hair; g.beginPath(); g.arc(1, -18.5, 5.8, Math.PI * 1.05, Math.PI * 1.95); g.fill();
  g.fillStyle = '#2a1a10'; g.fillRect(2.5, -18, 1.5, 1.5); // eye, looking at the work
  if (o.helm) { g.fillStyle = o.helm; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.arc(1, -19, 6.4, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillRect(-5.6, -19.8, 13.2, 1.8); g.strokeRect(-5.6, -19.8, 13.2, 1.8); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(-2, -24, 3, 2.5);
    if (o.th >= 1) { g.fillStyle = TIER_TRIM[o.th]; g.fillRect(-5.6, -19.8, 13.2, 1.2); }
    if (o.th >= 2) { g.fillStyle = shadeHex(o.helm, -0.2); g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.fillRect(3.2, -18.6, 1.6, 4.5); g.strokeRect(3.2, -18.6, 1.6, 4.5); } // nose guard
    if (o.th >= 3) { const sw = Math.sin(t / 300) * 0.8; g.fillStyle = o.th >= 4 ? TIER_TRIM[4] : '#b83a2a'; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-1, -25); g.quadraticCurveTo(-5 + sw, -29, -9 + sw, -24); g.quadraticCurveTo(-5, -25.5, 0, -23.5); g.closePath(); g.fill(); g.stroke(); } // plume
  }
  // front arm and the tool in hand
  const hf = handOf(SH.f, P.arm);
  drawTool(g, P.tool, hf[0], hf[1], hf[2] - (P.bend || 0), o, local, P);
  limb(SH.f, hf, shadeHex(o.body, -0.1));
  g.restore();
}
// One tool, drawn from the hand (hx, hy) pointing along angle a (canvas radians).
function drawTool(g, tool, hx, hy, a, o, tgt, P) {
  if (!tool) return;
  const dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx; // along the tool, and across it
  const seg = (L, col, wd, from = 0) => { g.strokeStyle = '#1a1208'; g.lineWidth = wd + 1.6; g.beginPath(); g.moveTo(hx + dx * from, hy + dy * from); g.lineTo(hx + dx * L, hy + dy * L); g.stroke(); g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); g.moveTo(hx + dx * from, hy + dy * from); g.lineTo(hx + dx * L, hy + dy * L); g.stroke(); };
  const at = (L, s = 0) => [hx + dx * L + nx * s, hy + dy * L + ny * s];
  const poly = (pts, col) => { g.fillStyle = col; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.fill(); g.stroke(); };
  const metal = o.toolColor || '#b8b8c0', wood = '#7a5a34';
  switch (tool) {
    case 'axe': seg(15, wood, 2.2, -3); poly([at(11, 0), at(10, 6), at(16, 6.5), at(15, 0)], metal); break;
    case 'pickaxe': {
      seg(14, wood, 2.2, -3);
      const [ex, ey] = at(14), [p1x, p1y] = at(11, 8), [p2x, p2y] = at(11, -8), [qx, qy] = at(16.5);
      g.strokeStyle = '#1a1208'; g.lineWidth = 4.2; g.beginPath(); g.moveTo(p1x, p1y); g.quadraticCurveTo(qx, qy, p2x, p2y); g.stroke();
      g.strokeStyle = metal; g.lineWidth = 2.6; g.beginPath(); g.moveTo(p1x, p1y); g.quadraticCurveTo(qx, qy, p2x, p2y); g.stroke(); void ex; void ey; break;
    }
    case 'hammer': seg(10, wood, 2, -2); poly([at(9, -3.5), at(9, 3.5), at(13, 3.5), at(13, -3.5)], '#8a8a92'); break;
    case 'harpoon': seg(21, metal, 1.8, -5); poly([at(21, 0), at(18, 2.5), at(25, 0), at(18, -2.5)], metal); break;
    case 'net': {
      seg(11, wood, 2, -2); const [ex, ey] = at(15);
      g.strokeStyle = '#1a1208'; g.lineWidth = 2.6; g.beginPath(); g.ellipse(ex, ey, 5, 3.2, a, 0, 7); g.stroke();
      g.strokeStyle = '#c8b88a'; g.lineWidth = 1.4; g.beginPath(); g.ellipse(ex, ey, 5, 3.2, a, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(200,184,138,.7)'; g.lineWidth = 0.7; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(ex + nx * i * 2.5 - dx * 3, ey + ny * i * 2.5 - dy * 3); g.lineTo(ex + nx * i * 2.5 + dx * 4 + nx * 2, ey + ny * i * 2.5 + dy * 4 + ny * 2); g.stroke(); }
      if (P.phase > 0.6 && P.phase < 0.95) { g.fillStyle = 'rgba(160,210,255,.8)'; for (let i = 0; i < 3; i++) g.fillRect(ex + (i - 1) * 2, ey + 4 + ((o.t / 3 + i * 7) % 8), 1.2, 2); }
      break;
    }
    case 'rod': {
      seg(22, '#a07a4a', 1.4, -3); const [tx, ty] = at(22);
      // the line runs to the water (with a little sag) and a bobber that dips while waiting
      const bob = tgt ? { x: tgt.x, y: tgt.y + (P.phase > 0.2 && P.phase < 0.88 ? Math.sin(o.t / 160) * 1.2 + (P.phase > 0.5 && P.phase < 0.58 ? 2 : 0) : 0) } : { x: tx + 4, y: ty + 12 };
      if (P.phase > 0.12 && P.phase < 0.9) {
        g.strokeStyle = 'rgba(240,240,240,.75)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo((tx + bob.x) / 2, Math.max(ty, bob.y) + 6, bob.x, bob.y); g.stroke();
        g.fillStyle = '#e84a3a'; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.arc(bob.x, bob.y, 2, 0, 7); g.fill(); g.stroke();
      }
      break;
    }
    case 'pan': {
      seg(6, '#3a3430', 2, -1); const [ex, ey] = at(11);
      g.fillStyle = '#3a3a3e'; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.ellipse(ex, ey, 6, 2.6, a + Math.PI / 2, 0, 7); g.fill(); g.stroke();
      const hop = P.phase > 0.45 && P.phase < 0.6 ? -Math.sin((P.phase - 0.45) / 0.15 * Math.PI) * 6 : 0;
      g.fillStyle = o.toolColor || '#e0904a'; g.beginPath(); g.ellipse(ex, ey - 1.5 + hop, 3.2, 1.6, 0, 0, 7); g.fill(); g.stroke();
      break;
    }
    case 'tongs': {
      g.strokeStyle = '#1a1208'; g.lineWidth = 2.2; [-1, 1].forEach((s) => { g.beginPath(); g.moveTo(hx, hy); g.lineTo(...at(12, s * 1.6)); g.stroke(); });
      g.strokeStyle = '#7a7a82'; g.lineWidth = 1.1; [-1, 1].forEach((s) => { g.beginPath(); g.moveTo(hx, hy); g.lineTo(...at(12, s * 1.6)); g.stroke(); });
      const [ex, ey] = at(13); g.fillStyle = `rgba(255,${130 + Math.sin(o.t / 90) * 40},40,1)`; g.fillRect(ex - 2.5, ey - 1.5, 5, 3);
      break;
    }
    case 'knife': seg(3, '#5a3a1a', 2, -1); poly([at(3, -1), at(3, 1), at(9, 0)], '#d0d0d8'); break;
    case 'food': { g.fillStyle = o.toolColor || '#e0904a'; g.strokeStyle = '#1a1208'; g.lineWidth = 1; const [ex, ey] = at(2); g.beginPath(); g.ellipse(ex, ey, 3.5, 2.2, a, 0, 7); g.fill(); g.stroke(); break; }
    case 'weapon': {
      if (!o.weaponColor) break; // fists
      const L = { dagger: 9, spear: 22, greatsword: 21, sword: 15, waraxe: 15, mace: 13 }[o.family] || 14;
      if (o.trail && P.phase > 0.2 && P.phase < 0.75 && o.family !== 'spear' && o.family !== 'dagger') { g.strokeStyle = 'rgba(255,255,240,.3)'; g.lineWidth = 3; g.beginPath(); g.arc(hx, hy, L - 1, a - 0.9, a); g.stroke(); }
      if (o.family === 'waraxe') { seg(L, wood, 2.2, -3); poly([at(L - 5, 0), at(L - 6, 7), at(L + 1, 7.5), at(L, 0)], o.weaponColor); }
      else if (o.family === 'mace') { seg(L - 2, wood, 2.2, -2); const [ex, ey] = at(L); g.fillStyle = o.weaponColor; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.arc(ex, ey, 3.6, 0, 7); g.fill(); g.stroke(); }
      else if (o.family === 'spear') { seg(L, wood, 1.8, -6); poly([at(L, -2), at(L + 6, 0), at(L, 2)], o.weaponColor); }
      else { seg(L, o.weaponColor, o.family === 'greatsword' ? 3.2 : 2.4, 1); g.strokeStyle = '#6a4a2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(...at(1, -3)); g.lineTo(...at(1, 3)); g.stroke(); }
      break;
    }
  }
}
// Which activity the player is doing (online, the server says), and when its current stroke began.
function currentActivity() { return typeof mireholtNet !== 'undefined' && mireholtNet.on ? mireholtNet.anim : activityOf(); }
function animStart(A) {
  if (A.kind === 'eat') return player.ateAt || 0;
  const cyc = Math.max(300, A.cycle || 1200);
  if (A.kind === 'attack') { const fam = SWINGS[A.family] ? A.family : 'fists'; return player.swing - SWING_IMPACT[fam] * Math.min(cyc, 700); }
  return player.swing - ((ANIMS[A.kind] || {}).impact || 0) * cyc;
}
let playerFace = 1, animPrev = { kind: null, phase: 0 };
// The player's pose this frame, plus chips, sparks and splashes when a stroke lands.
function playerPose(t, moving) {
  const A = moving ? null : currentActivity(), e = player.equip;
  if (A && A.at && A.at[0] !== player.x) playerFace = A.at[0] < player.x ? -1 : 1;
  else if (moving && player.path.length && player.path[0][0] !== player.x) playerFace = player.path[0][0] < player.x ? -1 : 1;
  let pose;
  if (A) pose = poseFor(A, t, animStart(A));
  else { pose = idlePose(t, moving); if (e.weapon) { pose.tool = 'weapon'; pose.arm = Math.max(pose.arm, 0.5); pose.bend = 0.9; pose.family = weapon().family; } }
  if (A && A.at && animPrev.kind === A.kind && impactBetween(pose, animPrev.phase) && ANIM_FX[A.kind]) {
    const [col, n] = ANIM_FX[A.kind]; burst(A.at[0] * TILE + 16, A.at[1] * TILE + (A.kind === 'cook' ? 6 : 16), col, n);
  }
  animPrev = { kind: A ? A.kind : null, phase: pose.phase };
  return { A, pose };
}
function drawMonster(g, m, x, y, t) {
  // reactions: recoil when hit, lunge when attacking, fade and sink when dying
  const hitAge = t - (m.hitAt || 0), swAge = t - (m.swingAt || 0), dieAge = m.dead ? t - (m.diedAt || 0) : 0;
  const calm = settings.reducedMotion || fx() === 'off';
  let ox = 0, oy = 0;
  if (!calm && hitAge < 160) { const dx = Math.sign(m.px - player.px) || 1; ox += dx * 2 * (1 - hitAge / 160); }
  if (!calm && swAge < 220) { ox += Math.sign(player.px - m.px) * 3 * Math.sin(swAge / 220 * Math.PI); oy += Math.sign(player.py - m.py) * 3 * Math.sin(swAge / 220 * Math.PI); }
  g.save();
  if (m.dead) { g.globalAlpha = Math.max(0, 1 - dieAge / 600); oy += dieAge / 60; }
  if (!m.def.vigil) scaleAtFeet(g, x + 16, y + 28, MON_SCALE * (MON_EXTRA[m.type] || 1));
  if (m.windupAt && t - m.windupAt < 1800) { const p = 0.5 + 0.5 * Math.sin(t / 90); g.strokeStyle = `rgba(255,80,40,${0.35 + 0.4 * p})`; g.lineWidth = 3; g.beginPath(); g.ellipse(x + 16, y + 26, 20 * m.def.size, 7 * m.def.size, 0, 0, 7); g.stroke(); }
  drawMonsterBody(g, m, x + ox, y + oy, t);
  if (hitAge < 120 && fx() !== 'off') { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35 * (1 - hitAge / 120); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x + 16 + ox, y + 18 + oy, 13 * m.def.size, 11 * m.def.size, 0, 0, 7); g.fill(); }
  g.restore();
}
// The Vigil Sisters: pale, glowing figures in their set colours, each with her weapon; hexmotes are small sigil-lights.
const SISTER_LOOK = { maren: { hair: '#2a1a14', fam: 'sword', w: '#c8c8d0', helm: '#9a3a2a' }, sable: { hair: '#c8a060', fam: 'spear', w: '#8ac08a', cape: '#2a5a3a' }, isolde: { hair: '#e8e0f0', fam: 'spear', w: '#c8a8ff', cape: '#3a2a6a' } };
function drawSister(g, m, x, y, t) {
  const d = m.def;
  if (m.type === 'hexmote') {
    const iso = monsters.find((o) => !o.dead && o.type === 'isolde'), cx = x + 16, cy = y + 12 + Math.sin(t / 180 + m.sx) * 3;
    if (iso && fx() !== 'off') { g.strokeStyle = `rgba(200,168,255,${0.35 + 0.25 * Math.sin(t / 120)})`; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.lineDashOffset = -t / 40; g.beginPath(); g.moveTo(cx, cy); g.lineTo((iso.px - m.px) * TILE + cx, (iso.py - m.py) * TILE + cy - 6); g.stroke(); g.setLineDash([]); }
    const gr = g.createRadialGradient(cx, cy, 1, cx, cy, 11); gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, d.color); gr.addColorStop(1, 'rgba(160,120,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 11, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 3; i++) { const a = t / 300 + i * 2.1; g.moveTo(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3); g.lineTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7); } g.stroke();
    return;
  }
  const L = SISTER_LOOK[m.type], moving = Math.abs(m.x - m.px) + Math.abs(m.y - m.py) > 0.05;
  const pose = idlePose(t, moving); pose.tool = 'weapon'; pose.arm = Math.max(pose.arm, 0.5); pose.bend = 0.9; pose.family = L.fam;
  const swAge = t - (m.swingAt || 0); if (swAge < 300) { pose.arm = 1.2 - swAge / 300; }
  g.save(); g.globalAlpha *= 0.92;
  if (fx() !== 'off') { const gr = g.createRadialGradient(x + 16, y + 16, 2, x + 16, y + 16, 24); gr.addColorStop(0, shadeHex(d.color, 0.4).replace('rgb', 'rgba').replace(')', ',.45)')); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - 10, y - 10, 52, 52); }
  drawPosed(g, x, y - Math.sin(t / 400) * 1.2, { pose, kind: null, face: player.px < m.px ? -1 : 1, t, body: d.color, legs: shadeHex(d.color, -0.3), helm: L.helm || null, cape: L.cape || null, hair: L.hair, skin: '#e8e0f0', weaponColor: L.w, family: L.fam });
  g.restore();
  if (m.guardUntil > tick) { g.strokeStyle = `rgba(255,220,140,${0.5 + 0.3 * Math.sin(t / 80)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(x + 16, y + 14, 16, 0, 7); g.stroke(); }
}
// Varkh, the Cinder-Thane: a towering figure in charred armour with a burning crown and a great maul.
function drawVarkh(g, m, x, y, t) {
  const moving = Math.abs(m.x - m.px) + Math.abs(m.y - m.py) > 0.05, pose = idlePose(t, moving); pose.tool = 'weapon'; pose.arm = Math.max(pose.arm, 0.5); pose.bend = 0.9; pose.family = 'mace';
  const swAge = t - (m.swingAt || 0); if (swAge < 300) pose.arm = 1.3 - swAge / 300;
  if (fx() !== 'off') { const gr = g.createRadialGradient(x + 16, y + 10, 2, x + 16, y + 10, 34); gr.addColorStop(0, m.enraged ? 'rgba(255,240,160,.5)' : 'rgba(255,120,40,.4)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.fillRect(x - 20, y - 26, 72, 72); }
  drawPosed(g, x, y, { pose, kind: null, face: player.px < m.px ? -1 : 1, t, body: '#3a2a26', legs: '#2a1e1a', helm: '#5a3a2a', cape: '#8a2a14', hair: '#1a1008', skin: '#6a3a2a', weaponColor: '#ff7a2a', family: 'mace', boots: '#2a1e1a', gloves: '#c8502a', scale: 1.75 });
  // the burning crown
  const cx = x + 17, cy = y + 29 - 1.75 * 25, fl = Math.sin(t / 80) * 1.5;
  g.fillStyle = m.enraged ? '#fff0b0' : '#ffb03a'; g.beginPath(); for (let i = 0; i <= 4; i++) { const px = cx - 9 + i * 4.5; g.lineTo(px, cy - (i % 2 ? 4 : 10) + (i % 2 ? 0 : fl)); g.lineTo(px + 2.2, cy); } g.lineTo(cx + 9, cy + 2); g.lineTo(cx - 9, cy + 2); g.closePath(); g.fill();
  g.fillStyle = m.enraged ? '#ffffff' : '#ffe08a'; g.fillRect(cx - 4, cy - 23 + 1.75 * 9.5, 2.5, 2); g.fillRect(cx + 2, cy - 23 + 1.75 * 9.5, 2.5, 2);
}
function drawMonsterBody(g, m, x, y, t) {
  const d = m.def, cx = x + 16, cy = y + 16, s = d.size;
  if (d.vigil) return drawSister(g, m, x, y, t);
  if (m.type === 'varkh') return drawVarkh(g, m, x, y, t);
  g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(cx, y + 26, 13 * s, 4.5 * s, 0, 0, 7); g.fill();
  const bob = Math.sin(t / 200 + m.sx) * 1.5;
  if (m.type === 'rat') { g.fillStyle = d.color; g.beginPath(); g.ellipse(cx, cy + 6 + bob * .3, 9, 6, 0, 0, 7); g.fill(); g.beginPath(); g.arc(cx + 8, cy + 3, 4, 0, 7); g.fill(); g.strokeStyle = '#d89a9a'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 8, cy + 7); g.quadraticCurveTo(cx - 16, cy, cx - 14, cy + 12); g.stroke(); g.fillStyle = '#111'; g.fillRect(cx + 9, cy + 2, 1.5, 1.5); }
  else if (m.type === 'thornling') { g.fillStyle = d.color; g.beginPath(); g.arc(cx, cy + 4 + bob, 9, 0, 7); g.fill(); g.strokeStyle = '#3a5a1a'; g.lineWidth = 2; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(cx + Math.cos(a) * 8, cy + 4 + bob + Math.sin(a) * 8); g.lineTo(cx + Math.cos(a) * 13, cy + 4 + bob + Math.sin(a) * 13); g.stroke(); } g.fillStyle = '#ffeb6a'; g.fillRect(cx - 4, cy + 1 + bob, 2.5, 2.5); g.fillRect(cx + 2, cy + 1 + bob, 2.5, 2.5); }
  else if (m.type === 'wolf') { g.fillStyle = d.color; g.beginPath(); g.ellipse(cx - 2, cy + 6, 12, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 10, cy + 1 + bob * .5, 6, 5, 0.3, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + 8, cy - 3); g.lineTo(cx + 10, cy - 9); g.lineTo(cx + 12, cy - 3); g.fill(); g.fillStyle = '#5a5a60'; g.beginPath(); g.moveTo(cx - 13, cy + 4); g.lineTo(cx - 20, cy - 2); g.lineTo(cx - 13, cy + 8); g.fill(); g.fillStyle = '#ffcc3a'; g.fillRect(cx + 12, cy - 1, 2, 2); }
  else if (m.type === 'crawler') { g.strokeStyle = '#1a3a2a'; g.lineWidth = 2; for (let i = -1; i <= 1; i++) { const l = Math.sin(t / 100 + i) * 2; g.beginPath(); g.moveTo(cx + i * 5, cy + 6); g.lineTo(cx + i * 7 - 4, cy + 14 + l); g.moveTo(cx + i * 5, cy + 6); g.lineTo(cx + i * 7 + 4, cy - 2 - l); g.stroke(); } g.fillStyle = d.color; g.beginPath(); g.ellipse(cx, cy + 6, 10, 7, 0, 0, 7); g.fill(); g.fillStyle = '#e84a3a'; [[-3, 3], [0, 1], [3, 3]].forEach(([dx, dy]) => g.fillRect(cx + dx - 1, cy + dy, 2, 2)); }
  else if (m.type === 'mirewyrm') {
    const segs = 6; for (let i = segs; i >= 0; i--) { const a = t / 400 + i * 0.7; const sx = cx - 14 + i * 5 + Math.sin(a) * 4, sy = cy + 10 - i * 3.5 + Math.cos(a) * 2; g.fillStyle = i % 2 ? '#2f8a4a' : '#3a9a5a'; g.beginPath(); g.arc(sx, sy, 10 - i * 0.6, 0, 7); g.fill(); }
    const hx = cx + 16, hy = cy - 14 + bob; g.fillStyle = '#2a7a3a'; g.beginPath(); g.ellipse(hx, hy, 12, 9, -0.4, 0, 7); g.fill(); g.fillStyle = '#e8d040'; g.beginPath(); g.arc(hx + 3, hy - 3, 2.5, 0, 7); g.fill(); g.fillStyle = '#f0f0e0'; g.beginPath(); g.moveTo(hx + 8, hy + 3); g.lineTo(hx + 10, hy + 9); g.lineTo(hx + 12, hy + 2); g.fill();
  } else if (m.type === 'briar_boar' || m.type === 'gnarltusk') {
    // stocky boar: body, snout, tusks, bristle ridge (Gnarltusk is bigger, greyer and scarred)
    const big = m.type === 'gnarltusk', k = big ? 1.25 : 1;
    g.fillStyle = '#2a2018'; for (let i = 0; i < 4; i++) g.fillRect(cx - 9 * k + i * 5 * k, cy + 9, 3, 7);
    g.fillStyle = d.color; g.beginPath(); g.ellipse(cx - 2, cy + 5, 13 * k, 8 * k, 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(cx + 11 * k, cy + 3 + bob * .4, 7 * k, 6 * k, 0.2, 0, 7); g.fill();
    g.fillStyle = shadeHex(d.color, -0.35); g.fillRect(cx + 16 * k, cy + 2 + bob * .4, 4 * k, 4 * k);
    g.strokeStyle = big ? '#f0e4c8' : '#e8dcc0'; g.lineWidth = big ? 3 : 2; g.beginPath(); g.moveTo(cx + 15 * k, cy + 6); g.quadraticCurveTo(cx + 20 * k, cy + 4, cx + 19 * k, cy - 2 * k); g.stroke();
    g.strokeStyle = big ? '#8a8078' : '#3a2a1a'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { const x = cx - 10 * k + i * 4 * k; g.beginPath(); g.moveTo(x, cy - 2 * k); g.lineTo(x + 1, cy - 6 * k - (i % 2) * 2); g.stroke(); }
    g.fillStyle = big ? '#ff5a3a' : '#1a1410'; g.fillRect(cx + 12 * k, cy, 2, 2);
    if (big) { g.strokeStyle = '#c8a8a0'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 4, cy + 1); g.lineTo(cx + 2, cy + 8); g.stroke(); }
  } else if (m.type === 'ashhound') {
    g.fillStyle = d.color; g.beginPath(); g.ellipse(cx - 2, cy + 6, 12, 6, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 10, cy + bob * .5, 6, 5, 0.3, 0, 7); g.fill();
    g.fillStyle = '#3a302a'; for (let i = 0; i < 4; i++) g.fillRect(cx - 9 + i * 5, cy + 9, 2.5, 7);
    g.fillStyle = `rgba(255,${120 + Math.sin(t / 120) * 40},40,.8)`; g.beginPath(); g.moveTo(cx - 12, cy + 2); g.quadraticCurveTo(cx - 20, cy - 6 + Math.sin(t / 100) * 3, cx - 16, cy - 10); g.lineTo(cx - 10, cy + 4); g.fill();
    g.fillStyle = '#ff6a2a'; g.fillRect(cx + 12, cy - 2, 2, 2);
  } else if (m.type === 'shale_beetle') {
    g.strokeStyle = '#2a3038'; g.lineWidth = 2; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(cx + i * 6, cy + 8); g.lineTo(cx + i * 9, cy + 16); g.stroke(); }
    g.fillStyle = d.color; g.beginPath(); g.ellipse(cx, cy + 5, 13, 10, 0, 0, 7); g.fill(); g.strokeStyle = '#8a94a0'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy - 5); g.lineTo(cx, cy + 15); g.stroke();
    g.strokeStyle = '#3a424a'; [[-6, 0], [6, 2], [-4, 9], [5, 10]].forEach(([dx, dy]) => { g.beginPath(); g.arc(cx + dx, cy + dy, 3, 0, 7); g.stroke(); });
    g.fillStyle = '#2a3038'; g.beginPath(); g.ellipse(cx + 12, cy + 3, 4, 3, 0, 0, 7); g.fill();
  } else if (m.type === 'pine_stalker') {
    g.fillStyle = d.color; g.beginPath(); g.ellipse(cx - 2, cy + 7, 13, 5.5, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 11, cy + 1 + bob * .4, 5.5, 5, 0, 0, 7); g.fill();
    g.beginPath(); g.moveTo(cx + 8, cy - 3); g.lineTo(cx + 9, cy - 10); g.lineTo(cx + 11, cy - 3); g.moveTo(cx + 12, cy - 3); g.lineTo(cx + 14, cy - 10); g.lineTo(cx + 15, cy - 2); g.fill();
    g.fillStyle = '#5a4a30'; [[-6, 5], [0, 8], [4, 4]].forEach(([dx, dy]) => g.fillRect(cx + dx, cy + dy, 3, 2));
    g.strokeStyle = d.color; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 14, cy + 6); g.quadraticCurveTo(cx - 22, cy, cx - 18, cy - 4 + Math.sin(t / 300) * 2); g.stroke();
    g.fillStyle = '#c8ff6a'; g.fillRect(cx + 13, cy, 2, 1.5);
  } else if (m.type === 'cave_lurker') {
    g.strokeStyle = '#2a1a3a'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { const l = Math.sin(t / 90 + i) * 2; [-1, 1].forEach((sd) => { g.beginPath(); g.moveTo(cx, cy + 6); g.quadraticCurveTo(cx + sd * (10 + i * 2), cy - 4 + i * 4 + l, cx + sd * (16 + i), cy + 4 + i * 4); g.stroke(); }); }
    g.fillStyle = d.color; g.beginPath(); g.ellipse(cx, cy + 6, 9, 8, 0, 0, 7); g.fill(); g.beginPath(); g.arc(cx, cy - 2 + bob * .5, 6, 0, 7); g.fill();
    g.fillStyle = '#c070ff'; [[-3, -3], [0, -4], [3, -3], [-1.5, -1], [1.5, -1]].forEach(([dx, dy]) => g.fillRect(cx + dx - 0.8, cy + dy + bob * .5, 1.6, 1.6));
    g.fillStyle = '#8ad04a'; g.beginPath(); g.arc(cx, cy + 3, 1.5 + Math.abs(Math.sin(t / 200)), 0, 7); g.fill();
  } else if (m.type === 'cinderling' || m.type === 'cinder_imp') {
    const fl = Math.sin(t / 70) * 2;
    g.shadowColor = '#ff8a2a'; g.shadowBlur = 12; g.fillStyle = '#ff5a1a'; g.beginPath(); g.moveTo(cx - 9, cy + 12); g.quadraticCurveTo(cx - 12, cy - 2, cx - 2, cy - 12 + fl); g.quadraticCurveTo(cx + 2, cy - 4, cx + 6, cy - 10 - fl); g.quadraticCurveTo(cx + 13, cy, cx + 9, cy + 12); g.closePath(); g.fill();
    g.fillStyle = '#ffd04a'; g.beginPath(); g.ellipse(cx, cy + 4, 5, 7, 0, 0, 7); g.fill(); g.shadowBlur = 0;
    g.fillStyle = '#2a1008'; g.fillRect(cx - 3, cy + 1, 2, 2); g.fillRect(cx + 1, cy + 1, 2, 2);
  } else if (m.type === 'grove_warden') {
    g.fillStyle = '#4a3a22'; g.fillRect(cx - 7, cy - 4 + bob * .3, 14, 26); g.fillRect(cx - 14, cy + 16, 8, 6); g.fillRect(cx + 6, cy + 16, 8, 6);
    g.strokeStyle = '#4a3a22'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 6, cy + 2); g.lineTo(cx - 16, cy - 6 + Math.sin(t / 400) * 2); g.moveTo(cx + 6, cy + 2); g.lineTo(cx + 16, cy - 8 - Math.sin(t / 400) * 2); g.stroke();
    g.fillStyle = '#5a8a3a'; [[0, -16, 13], [-12, -10, 8], [12, -12, 8]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx, cy + dy + bob * .3, r, 0, 7); g.fill(); });
    g.fillStyle = '#e8f07a'; g.fillRect(cx - 4, cy + 2, 2.5, 2.5); g.fillRect(cx + 2, cy + 2, 2.5, 2.5);
  } else if (m.type === 'mist_wraith') {
    const blink = m.blinkAt && t - m.blinkAt < 400 ? (t - m.blinkAt) / 400 : 1;
    g.globalAlpha *= 0.55 + 0.35 * blink;
    const gr = g.createRadialGradient(cx, cy, 2, cx, cy + 4, 16); gr.addColorStop(0, '#f0f8ff'); gr.addColorStop(1, 'rgba(184,200,216,0)'); g.fillStyle = gr;
    g.beginPath(); g.moveTo(cx - 10, cy - 4 + bob); g.quadraticCurveTo(cx, cy - 18 + bob, cx + 10, cy - 4 + bob); for (let i = 0; i <= 4; i++) g.lineTo(cx + 10 - i * 5, cy + 16 + Math.sin(t / 120 + i) * 3); g.closePath(); g.fill();
    g.fillStyle = '#2a3a5a'; g.fillRect(cx - 4, cy - 6 + bob, 2.5, 3.5); g.fillRect(cx + 2, cy - 6 + bob, 2.5, 3.5);
  } else if (m.type === 'golem') {
    const glow = m.enraged ? '#fff0a0' : '#ff7a2a';
    g.fillStyle = d.color; g.fillRect(cx - 18, cy - 6 + bob, 36, 30); g.fillRect(cx - 26, cy - 2 + bob, 9, 22); g.fillRect(cx + 17, cy - 2 + bob, 9, 22); g.fillRect(cx - 10, cy - 20 + bob, 20, 15);
    g.strokeStyle = glow; g.lineWidth = 2; g.shadowColor = glow; g.shadowBlur = 10; g.beginPath(); g.moveTo(cx - 12, cy); g.lineTo(cx - 3, cy + 8); g.lineTo(cx - 8, cy + 18); g.moveTo(cx + 10, cy - 2); g.lineTo(cx + 4, cy + 10); g.stroke();
    g.fillStyle = glow; g.fillRect(cx - 6, cy - 15 + bob, 4, 3); g.fillRect(cx + 3, cy - 15 + bob, 4, 3); g.shadowBlur = 0;
  }
}
function drawHpBar(g, x, y, hp, max, w = 26) {
  g.fillStyle = '#c0201a'; g.fillRect(x - w / 2, y, w, 4); g.fillStyle = '#2ad02a'; g.fillRect(x - w / 2, y, w * hp / max, 4);
}

// Damage, miss, crit, block and heal numbers. pos(s, age) gives the screen position (2D map or projected 3D).
function drawSplats(ctx, t, pos) {
  for (let i = splats.length - 1; i >= 0; i--) {
    const s = splats[i], age = t - s.t; if (age > 900) { splats.splice(i, 1); continue; }
    const { x: X, y: Y } = pos(s, age);
    ctx.globalAlpha = 1 - Math.max(0, age - 600) / 300;
    if (!s.seen) { s.seen = true; const wx = s.x * TILE + 16, wy = s.y * TILE + 14;
      if (s.kind === 'miss' || (!s.dmg && !s.p)) sfx('miss'); else if (s.blocked) { sfx('block'); burst(wx, wy, '#d0d0e0', 6); } else if (s.kind === 'crit') { sfx('crit'); burst(wx, wy, '#ffb03a', 14); } else if (s.kind === 'heal') { /* quiet */ } else if (s.dmg) { sfx(s.p ? 'hurt' : 'hit'); burst(wx, wy, s.kind === 'poison' ? '#8ad04a' : s.kind === 'fire' ? '#ff8a2a' : '#e04030', 7); if (s.p && s.dmg >= maxHp() * 0.2 && fx() === 'full' && !settings.reducedMotion) { shakeUntil = performance.now() + 220; shakeAmp = 3; } } }
    const K = { crit: ['#e8701a', 12, s.dmg + '!'], heal: ['#2a9a3a', 9, '+' + s.dmg], thorn: ['#7a4a1a', 9, s.dmg], poison: ['#4a8a2a', 9, s.dmg], fire: ['#d0601a', 9, s.dmg], miss: ['#2a5ad0', 9, 'miss'] }[s.kind] || [s.blocked ? '#8a8a9a' : s.dmg ? '#b81a1a' : '#2a5ad0', 9, s.dmg];
    const rad = K[1] + (s.kind === 'crit' && age < 150 ? (150 - age) / 30 : 0);
    ctx.fillStyle = K[0]; ctx.beginPath(); if (s.kind === 'miss') ctx.roundRect(X - 13, Y - 7, 26, 14, 7); else ctx.arc(X, Y, rad, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
    if (s.blocked) { ctx.strokeStyle = '#e0e0f0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(X, Y, rad + 3, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
    ctx.fillStyle = '#fff'; ctx.font = `bold ${s.kind === 'crit' ? 12 : s.kind === 'miss' ? 10 : 11}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(K[2], X, Y + 1); ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1;
  }
}
let hoverTile = null, lastTime = performance.now();
// ---------- 3D view (Block 06 prototype): three.js renders the world, this 2D canvas becomes a transparent overlay ----------
let r3d = null;
function render3DFrame(t) {
  r3d.render(t);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
  const P = (x, y, h) => r3d.project(x, y, h);
  monsters.forEach((m) => { if (m.dead || !(m.hp < m.def.hp || m.target)) return; const p = P(m.px, m.py, m.def.boss ? 2.4 : 1.1 * Math.max(0.6, m.def.size)); if (!p.behind) drawHpBar(ctx, p.x, p.y, m.hp, m.def.hp, m.def.boss ? 50 : 26); });
  if (!player.dead && (player.hp < maxHp() || player.combat)) { const p = P(player.px, player.py, 1.35); drawHpBar(ctx, p.x, p.y, player.hp, maxHp()); }
  drawSplats(ctx, t, (sp, age) => { const p = P(sp.x, sp.y, 0.9); return { x: p.x + sp.off, y: p.y - age / 40 }; });
  for (let i = floaters.length - 1; i >= 0; i--) { const f = floaters[i], age = t - f.t; if (age > 1600) { floaters.splice(i, 1); continue; } const p = P(player.px, player.py, 1.6); ctx.globalAlpha = 1 - age / 1600; ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; const fy = p.y - i * 13 - age / 50; ctx.strokeText(f.text, p.x, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, p.x, fy); ctx.globalAlpha = 1; }
  // chips, sparks and splashes from skilling strokes, placed in the 3D scene
  for (let i = particles.length - 1; i >= 0; i--) { const q = particles[i], age = t - q.t; if (age > 450) { particles.splice(i, 1); continue; } const p = P((q.x + q.vx * age) / TILE - 0.5, (q.y + q.vy * age) / TILE - 0.5, 0.5 - age * age * 0.000004 + age * 0.0015); if (p.behind) continue; ctx.globalAlpha = 1 - age / 450; ctx.fillStyle = q.c; ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); }
  ctx.globalAlpha = 1;
  const vw = 26 / zoom, vh = vw * cv.clientHeight / Math.max(1, cv.clientWidth); cam.x = (player.px + 0.5 - vw / 2) * TILE; cam.y = (player.py + 0.5 - vh / 2) * TILE;
  { const gt = goalTile(); if (gt) goalArrow(gt.x, gt.y, (x, y) => { const p = P(x, y, 1.4); return p.behind ? { x: -1e4, y: -1e4 } : p; }, t, cv.clientWidth, cv.clientHeight); }
  drawMinimap(t, vw * TILE, vh * TILE);
}
function setView3D(on) {
  settings.view3d = on; saveSettings();
  document.body.classList.toggle('v3d', on);
  if (!on) { if (r3d) { r3d.dispose(); r3d = null; } return; }
  import('./render3d.js').then((mod) => { r3d = mod.createRenderer3D($('view3d')); chat('3D view on (prototype). Rotate with the ⟲ ⟳ buttons or Q and E.', '#8ad08a'); })
    .catch((e) => { document.body.classList.remove('v3d'); settings.view3d = false; saveSettings(); chat('3D view could not start on this device, so the 2D view stays on.', '#ff8a7a'); console.warn(e); });
}

function render(t) {
  if (r3d) return render3DFrame(t);
  // the camera stays inside the area you're in: the mainland, or Firstlight Isle out at sea
  const isle = onIsle(player.x), R0 = isle ? ISLE_X0 : 0, R1 = isle ? MAP_W : WORLD_W;
  const S = dpr * zoom, W = cv.clientWidth / zoom, H = cv.clientHeight / zoom, mw = (R1 - R0) * TILE, mh = MAP_H * TILE;
  cam.x = mw <= W ? R0 * TILE + (mw - W) / 2 : clamp(player.px * TILE + 16 - W / 2, R0 * TILE, R1 * TILE - W);
  cam.y = mh <= H ? (mh - H) / 2 : clamp(player.py * TILE + 16 - H / 2, 0, mh - H);
  const ox = Math.round(cam.x * S) / S, oy = Math.round(cam.y * S) / S;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = isle ? '#24548e' : '#0d0b08'; ctx.fillRect(0, 0, cv.width, cv.height);
  const shk = performance.now() < shakeUntil ? shakeAmp * S : 0;
  ctx.setTransform(S, 0, 0, S, shk ? (Math.random() - 0.5) * shk : 0, shk ? (Math.random() - 0.5) * shk : 0); ctx.imageSmoothingEnabled = true;
  const x0 = Math.max(R0, Math.floor(ox / TILE)), y0 = Math.max(0, Math.floor(oy / TILE)), x1 = Math.min(R1, Math.ceil((ox + W) / TILE)), y1 = Math.min(MAP_H, Math.ceil((oy + H) / TILE));
  const pad = 1 / S;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) ctx.drawImage(tileImg(tileAt(x, y), tileVariant(x, y), S), x * TILE - ox, y * TILE - oy, TILE + pad, TILE + pad);
  // water shimmer
  ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 1;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const tt = tileAt(x, y); if (tt === T.WATER || tt === T.BOG) { const ph = Math.sin(t / 700 + x * 0.9 + y * 1.3); ctx.beginPath(); ctx.moveTo(x * TILE - ox + 6 + ph * 4, y * TILE - oy + 12); ctx.lineTo(x * TILE - ox + 16 + ph * 4, y * TILE - oy + 12); ctx.stroke(); } }
  edges.forEach((e) => { if (e.x >= x0 - 1 && e.x <= x1 && e.y >= y0 - 1 && e.y <= y1) drawEdge(e, ox, oy, t); });
  drawGroundDetail(ctx, ox, oy, x0, y0, x1, y1, t);
  // hazards
  hazards.forEach((h) => { const left = (h.at - tick) - (t - lastTickTime) / TICK_MS; const a = 0.25 + 0.35 * (1 - clamp(left / 3, 0, 1)) + Math.sin(t / 80) * 0.1; h.tiles.forEach(([x, y]) => { ctx.fillStyle = `rgba(${h.color},${a})`; ctx.fillRect(x * TILE - ox + 1, y * TILE - oy + 1, TILE - 2, TILE - 2); ctx.strokeStyle = `rgba(${h.color},.9)`; ctx.lineWidth = 1.5; ctx.strokeRect(x * TILE - ox + 3, y * TILE - oy + 3, TILE - 6, TILE - 6); }); });
  // click marker
  if (clickMark && t - clickMark.t < 500) { const k = (t - clickMark.t) / 500; ctx.strokeStyle = `rgba(255,230,60,${1 - k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(clickMark.x * TILE - ox + 16, clickMark.y * TILE - oy + 16, 4 + k * 8, 0, 7); ctx.stroke(); }
  // target ring
  const tg = player.combat || player.target;
  if (tg && !(tg.kind === 'monster' && tg.dead)) { const tx = (tg.px ?? tg.x) * TILE - ox + 16, ty = (tg.py ?? tg.y) * TILE - oy + 26; ctx.strokeStyle = tg.kind === 'monster' ? 'rgba(255,80,60,.85)' : 'rgba(255,230,90,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(tx, ty, 13, 5, 0, 0, 7); ctx.stroke(); }
  // ground items
  groundItems.forEach((gi) => { if (gi.x < x0 - 1 || gi.x > x1 || gi.y < y0 - 1 || gi.y > y1) return; const img = iconImg(gi.id); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(gi.x * TILE - ox + 16, gi.y * TILE - oy + 25, 8, 3, 0, 0, 7); ctx.fill(); if (img.complete) ctx.drawImage(img, gi.x * TILE - ox + 6, gi.y * TILE - oy + 6 + Math.sin(t / 400 + gi.x) * 1.5, 20, 20); });
  // sortable drawables
  const list = [];
  const vis = (x, y) => x >= x0 - 2 && x <= x1 + 1 && y >= y0 - 2 && y <= y1 + 2 && x >= R0 && x < R1;
  nodes.forEach((n) => vis(n.x, n.y) && list.push([n.y, () => {
    const X = n.x * TILE - ox, Y = n.y * TILE - oy, dep = tick < n.depletedUntil;
    if (n.type.endsWith('_spot')) drawFishSpot(ctx, X, Y, n.type, t);
    else if (NODES[n.type].skill === 'woodcutting') drawScaled(ctx, X + 16, Y + 28, dep ? 1.3 : worldScale('node', n.type), () => drawTree(ctx, X, Y, n.type, dep, t), dep ? 1 : canopyAlpha(n));
    else drawScaled(ctx, X + 16, Y + 26, worldScale('node', n.type), () => drawRock(ctx, X, Y, n.type, dep, t));
  }]));
  objects.forEach((o) => vis(o.x, o.y) && list.push([o.y, () => { const X = o.x * TILE - ox, Y = o.y * TILE - oy; drawScaled(ctx, X + 16, Y + 28, worldScale('obj', o.type), () => drawObj(ctx, o, X, Y, t)); }]));
  props.forEach((p) => vis(p.x, p.y) && list.push([p.y - 0.4, () => { const X = p.x * TILE - ox, Y = p.y * TILE - oy; drawScaled(ctx, X + 16, Y + 28, worldScale('prop', p.type), () => drawProp(ctx, p, X, Y, t)); }]));
  loreSpots.forEach((s) => vis(s.x, s.y) && list.push([s.y - 0.2, () => { const X = s.x * TILE - ox, Y = s.y * TILE - oy; drawScaled(ctx, X + 16, Y + 28, worldScale('ruin'), () => drawLoreSpot(ctx, s, X, Y, t)); }]));
  if (typeof questSpots !== 'undefined') questSpots.forEach((s) => vis(s.x, s.y) && qspotVisible(s) && list.push([s.y - 0.2, () => { const X = s.x * TILE - ox, Y = s.y * TILE - oy; drawScaled(ctx, X + 16, Y + 28, worldScale('qspot', s.look), () => drawQuestSpot(ctx, s, X, Y, t)); }]));
  ambient(ctx, t, ox, oy, x0, y0, x1, y1);
  npcs.forEach((n) => vis(n.x, n.y) && list.push([n.y + 0.1, () => {
    drawHuman(ctx, n.x * TILE - ox, n.y * TILE - oy, { body: n.color, hair: n.hair, t, legs: shadeHex(n.color, -0.5) });
  }]));
  // target indicator under the creature you're fighting or heading for
  const tgt = player.combat && !player.combat.dead ? player.combat : player.target && player.target.kind === 'monster' && !player.target.dead ? player.target : null;
  if (tgt && vis(tgt.x, tgt.y)) { const rx = tgt.px * TILE - ox + 16, ry = tgt.py * TILE - oy + 26, rs = Math.max(1, tgt.def.size); ctx.save(); ctx.strokeStyle = 'rgba(255,220,80,.85)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.lineDashOffset = settings.reducedMotion ? 0 : -t / 60; ctx.beginPath(); ctx.ellipse(rx, ry, 15 * rs, 6 * rs, 0, 0, 7); ctx.stroke(); ctx.restore(); }
  monsters.forEach((m) => { if (m.dead && m.diedAt && performance.now() - m.diedAt < 600 && vis(m.x, m.y)) list.push([m.py + 0.2, () => drawMonster(ctx, m, m.px * TILE - ox, m.py * TILE - oy, t)]); });
  monsters.forEach((m) => { if (m.dead || !vis(m.x, m.y)) return; list.push([m.py + 0.2, () => { drawMonster(ctx, m, m.px * TILE - ox, m.py * TILE - oy, t); if (m.hp < m.def.hp || m.target) drawHpBar(ctx, m.px * TILE - ox + 16, m.py * TILE - oy - 14 - (m.def.size > 1 ? 20 : 0), m.hp, m.def.hp, m.def.boss ? 50 : 26); }]); });
  if (!player.dead) list.push([player.py + 0.3, () => {
    const e = player.equip, moving = player.px !== player.x || player.py !== player.y || player.path.length > 0, { A, pose } = playerPose(t, moving);
    const toolItem = A && A.tool && ITEMS[A.tool];
    drawPosed(ctx, player.px * TILE - ox, player.py * TILE - oy, { pose, kind: A ? A.kind : null, face: playerFace, t, ...gearLook(e, player.look), hair: LOOKS.hair[player.look.hair], skin: LOOKS.skin[player.look.skin],
      weaponColor: e.weapon ? ITEMS[e.weapon].c : null, family: pose.family, trail: fx() === 'full' && !settings.reducedMotion,
      toolColor: toolItem ? toolItem.c : null, target: A && A.at ? { x: A.at[0] * TILE - ox + 16, y: A.at[1] * TILE - oy + 18 } : null });
    if (player.hp < maxHp() || player.combat) drawHpBar(ctx, player.px * TILE - ox + 16, player.py * TILE - oy - 13, player.hp, maxHp());
  }]);
  if (player.pet && !player.dead) {
    const moving = player.px !== player.x || player.py !== player.y || player.path.length > 0, k = Math.min(1, (t - (petPos.t || t)) / 1000 * 3); petPos.t = t;
    const tx = player.px - (playerFace < 0 ? -0.75 : 0.75), ty = player.py + 0.3;
    if (petPos.x === undefined || Math.hypot(tx - petPos.x, ty - petPos.y) > 6) { petPos.x = tx; petPos.y = ty; }
    petPos.x += (tx - petPos.x) * k; petPos.y += (ty - petPos.y) * k;
    const pm = Math.hypot(tx - petPos.x, ty - petPos.y) > 0.05 || moving;
    list.push([petPos.y + 0.25, () => drawPet(ctx, player.pet, petPos.x * TILE - ox, petPos.y * TILE - oy, t, tx >= petPos.x ? 1 : -1, pm)]);
  }
  if (typeof drawOthers === 'function') drawOthers(list, vis, ox, oy, t); // other players (net.js, online only)
  buildings.forEach((b) => { if (b.x1 >= x0 - 1 && b.x0 <= x1 + 1 && b.y1 >= y0 - 1 && b.y0 <= y1 + 2) list.push([b.y1 + 0.45, () => drawRoof(ctx, b, ox, oy, t)]); });
  list.sort((a, b) => a[0] - b[0]).forEach((d) => d[1]());
  // quest marks float above roofs so you can always find who has something for you
  npcs.forEach((n) => { if (!vis(n.x, n.y)) return; const q = npcQuestMark(n); if (!q) return; ctx.font = 'bold 18px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = q === '!' ? '#ffd34a' : '#8ae8ff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; const yy = n.y * TILE - oy - 16 + Math.sin(t / 250) * 2; ctx.strokeText(q, n.x * TILE - ox + 16, yy); ctx.fillText(q, n.x * TILE - ox + 16, yy); });
  // swamp mist
  if (x1 > 42 && y1 > 30) { for (let i = 0; i < 7; i++) { const mx = (44 + i * 3 + Math.sin(t / 4000 + i) * 2) * TILE - ox, my = (32 + (i * 5) % 14 + Math.cos(t / 5000 + i * 2) * 1.5) * TILE - oy; const gr = ctx.createRadialGradient(mx, my, 0, mx, my, 90); gr.addColorStop(0, 'rgba(190,210,170,.16)'); gr.addColorStop(1, 'rgba(190,210,170,0)'); ctx.fillStyle = gr; ctx.fillRect(mx - 90, my - 90, 180, 180); } }
  // ranged and magic attacks fly from the sister to you
  monsters.forEach((m) => {
    const age = t - (m.shotAt || -1e9); if (age > 320 || m.dead) return; const k = age / 320;
    const sx = m.px * TILE - ox + 16, sy = m.py * TILE - oy + 10, ex = player.px * TILE - ox + 16, ey = player.py * TILE - oy + 12, px = sx + (ex - sx) * k, py = sy + (ey - sy) * k - Math.sin(k * Math.PI) * 10;
    if (m.def.vigil === 'magic') { const gr = ctx.createRadialGradient(px, py, 1, px, py, 7); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(170,120,255,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(px, py, 7, 0, 7); ctx.fill(); }
    else { const a = Math.atan2(ey - sy, ex - sx); ctx.strokeStyle = '#e8e0c0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px - Math.cos(a) * 8, py - Math.sin(a) * 8); ctx.lineTo(px, py); ctx.stroke(); }
  });
  drawSplats(ctx, t, (sp, age) => ({ x: sp.x * TILE - ox + 16 + sp.off, y: sp.y * TILE - oy + 8 - age / 60 }));
  // impact particles
  for (let i = particles.length - 1; i >= 0; i--) { const p = particles[i], age = t - p.t; if (age > 450) { particles.splice(i, 1); continue; } ctx.globalAlpha = 1 - age / 450; ctx.fillStyle = p.c; ctx.fillRect(p.x + p.vx * age - ox - 1.5, p.y + p.vy * age + age * age * 0.0004 - oy - 1.5, 3, 3); }
  ctx.globalAlpha = 1;
  // xp drops rise above the player
  for (let i = floaters.length - 1; i >= 0; i--) { const f = floaters[i], age = t - f.t; if (age > 1600) { floaters.splice(i, 1); continue; } ctx.globalAlpha = 1 - age / 1600; ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center'; const fx = player.px * TILE - ox + 16, fy = player.py * TILE - oy - 22 - i * 13 - age / 50; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(f.text, fx, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx, fy); ctx.globalAlpha = 1; }
  if (hoverTile) { ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1; ctx.strokeRect(hoverTile.x * TILE - ox + .5, hoverTile.y * TILE - oy + .5, TILE - 1, TILE - 1); }
  // screen-space lighting
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sw = cv.clientWidth, sh = cv.clientHeight, psx = (player.px * TILE + 16 - ox) * zoom, psy = (player.py * TILE + 16 - oy) * zoom;
  if (tileAt(player.x, player.y) === T.CAVE) { const gr = ctx.createRadialGradient(psx, psy, 40 * zoom, psx, psy, 230 * zoom); gr.addColorStop(0, 'rgba(10,5,0,0)'); gr.addColorStop(1, 'rgba(10,5,0,.72)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, sw, sh); }
  if (skyOn()) {
    const L = [], toS = (x, y) => [(x * TILE + 16 - ox) * zoom, (y * TILE + 12 - oy) * zoom];
    L.push([...toS(player.px, player.py), 75 * zoom, false]);
    props.forEach((p) => { if ((p.type === 'lantern' || p.type === 'campfire') && vis(p.x, p.y)) L.push([...toS(p.x, p.y), (p.type === 'campfire' ? 130 : 95) * zoom, true]); });
    objects.forEach((o) => { if ((o.type === 'furnace' || o.type === 'range' || o.type === 'shrine' || o.type === 'reliquary' || o.type === 'brazier') && vis(o.x, o.y)) L.push([...toS(o.x, o.y), 85 * zoom, true]); });
    hazards.forEach((h) => { if (h.element === 'fire') h.tiles.forEach(([x, y]) => L.push([...toS(x, y), 50 * zoom, true])); });
    nodes.forEach((n) => { if (vis(n.x, n.y) && (n.type === 'emberwood' || NODES[n.type].glow)) L.push([...toS(n.x, n.y), 70 * zoom, true]); });
    drawSky(ctx, sw, sh, t, L);
  }
  // place names float over each area
  if (settings.placeNames !== false) {
    ctx.textAlign = 'center'; ctx.font = `bold ${Math.round(15 + 5 * zoom)}px Georgia, serif`; ctx.lineJoin = 'round';
    placeLabels().forEach((p) => {
      if (onIsle(p.x) !== isle) return; const lx = (p.x * TILE + 16 - ox) * zoom, ly = (p.y * TILE - oy) * zoom; if (lx < -200 || lx > sw + 200 || ly < -40 || ly > sh + 40) return;
      ctx.globalAlpha = 0.9; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,12,4,.9)'; ctx.strokeText(p.name, lx, ly); ctx.fillStyle = '#ffd96a'; ctx.fillText(p.name, lx, ly); ctx.globalAlpha = 1;
    });
  }
  const vg = ctx.createRadialGradient(sw / 2, sh / 2, Math.min(sw, sh) * 0.45, sw / 2, sh / 2, Math.max(sw, sh) * 0.75); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, sw, sh);
  goalArrow((goalTile() || {}).x, (goalTile() || {}).y, (x, y) => ({ x: (x * TILE + 16 - ox) * zoom, y: (y * TILE - oy) * zoom }), t, sw, sh);
  drawMinimap(t, W, H);
}
const iconImgs = {};
function iconImg(id) { if (!iconImgs[id]) { const i = new Image(); i.src = iconURL(id); iconImgs[id] = i; } return iconImgs[id]; }
function npcQuestMark(n) {
  const ts = tutorialStep(); if (ts && ts.talk === n.id) return '!'; // the island guide you should talk to next
  const Q = player.quests;
  if (typeof pactActive === 'function') { const pq = pactActive(), ps = pq && PACT_STEPS[pq][Q[pq]]; if (ps && ps.npc === n.id) return '?'; }
  const qs = Object.keys(QUESTS).filter((k) => QUESTS[k].npc === n.id); if (!qs.length) return null;
  if (qs.some((q) => Q[q] > 0 && Q[q] < QUESTS[q].done)) return '?';
  const next = qs.find((q) => Q[q] === 0); // a quest giver with a series offers one chapter at a time
  if (next && questOpen(next) && (!QUESTS[next].series || qs.every((q) => q === next || Q[q] === 0 || Q[q] >= QUESTS[q].done))) return '!';
  return null;
}
function minimapBase() { const s = 3; if (!drawMinimap.base) { const c = document.createElement('canvas'); c.width = MAP_W * s; c.height = MAP_H * s; const g = c.getContext('2d'); for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { g.fillStyle = TC[tileAt(x, y)]; g.fillRect(x * s, y * s, s, s); } drawMinimap.base = c; } }
const MM_N = 44; // tiles across the round minimap, centred on you
let mmPlace = null;
function drawMinimap(t, W, H) {
  const s = 3, isle = onIsle(player.x), x0 = player.px - MM_N / 2 + 0.5, y0 = player.py - MM_N / 2 + 0.5;
  mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.fillStyle = isle ? '#24548e' : '#1a1610'; mctx.fillRect(0, 0, mm.width, mm.height); mctx.save(); mctx.translate(-x0 * s, -y0 * s);
  minimapBase();
  mctx.drawImage(drawMinimap.base, 0, 0);
  nodes.forEach((n) => { if (!n.type.endsWith('_spot') && NODES[n.type].skill === 'woodcutting') { mctx.fillStyle = '#1f4a1a'; mctx.fillRect(n.x * s, n.y * s, s, s); } });
  const dot = (x, y, c, r = 2) => { mctx.fillStyle = c; mctx.fillRect(x * s + 1.5 - r / 2, y * s + 1.5 - r / 2, r, r); };
  nodes.forEach((n) => { if (n.type.endsWith('_spot')) dot(n.x, n.y, '#9ad8ff'); else if (NODES[n.type].skill === 'mining') dot(n.x, n.y, NODES[n.type].ore); });
  monsters.forEach((m) => !m.dead && dot(m.px, m.py, m.def.boss ? '#ff3a3a' : '#ffe03a', m.def.boss ? 4 : 2));
  npcs.forEach((n) => dot(n.x, n.y, npcQuestMark(n) ? '#ffd34a' : '#e8e8e8', 3));
  objects.forEach((o) => dot(o.x, o.y, '#c08aff', 3));
  if (typeof loreSpots !== 'undefined') loreSpots.forEach((s) => { const cur = typeof pactSpotGlow === 'function' && pactSpotGlow(s.id); if (cur || (LORE_INDEX['spot:' + s.id] || []).every(loreKnown)) dot(s.x, s.y, cur ? '#ffd34a' : '#b89ae8', cur ? 4 : 2); });
  if (isle) { mctx.fillStyle = '#24548e'; mctx.fillRect(-MM_N * s, -MM_N * s, (ISLE_X0 + MM_N) * s, (MAP_H + 2 * MM_N) * s); } else { mctx.fillStyle = '#1a1610'; mctx.fillRect(WORLD_W * s, -MM_N * s, MM_N * 2 * s, (MAP_H + 2 * MM_N) * s); }
  const gt = goalTile(); if (gt && onIsle(gt.x) === isle) { const pulse = settings.reducedMotion ? 4 : 3 + Math.sin(t / 250) * 1.5; mctx.fillStyle = '#ff9a3a'; mctx.beginPath(); mctx.arc(gt.x * s + 1.5, gt.y * s + 1.5, pulse, 0, 7); mctx.fill(); }
  dot(player.px, player.py, '#ffffff', 4);
  mctx.strokeStyle = 'rgba(255,255,255,.5)'; mctx.lineWidth = 1.5; mctx.strokeRect(cam.x / TILE * s, cam.y / TILE * s, W / TILE * s, H / TILE * s);
  mctx.restore();
  const ph = placeHere(), pn = ph ? ph.name : ''; if (pn !== mmPlace) { mmPlace = pn; $('mmplace').textContent = pn; }
}

// ---------- input (mouse + touch) ----------
function press(el, onTap, onLong) {
  let timer = null, fired = false, sx = 0, sy = 0, down = false;
  el.addEventListener('pointerdown', (e) => { if (e.button === 2) return; down = true; fired = false; sx = e.clientX; sy = e.clientY; clearTimeout(timer); timer = setTimeout(() => { fired = true; onLong({ clientX: sx, clientY: sy }); }, 480); });
  el.addEventListener('pointermove', (e) => { if (down && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) { clearTimeout(timer); down = false; } });
  el.addEventListener('pointerup', (e) => { clearTimeout(timer); if (down && !fired && e.button !== 2) onTap(e); down = false; });
  el.addEventListener('pointercancel', () => { clearTimeout(timer); down = false; });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); clearTimeout(timer); if (!fired) { fired = true; down = false; onLong(e); } });
}
// Trees now stand about two tiles tall, so a tap on the canopy (the tile above the trunk) picks the tree.
function canopyNode(x, y) { if (r3d) return null; const n = nodes.find((n) => n.x === x && n.y === y + 1 && NODES[n.type].skill === 'woodcutting'); return n && tick >= n.depletedUntil ? n : null; }
function tapEntity(x, y) { return entityAt(x, y) || canopyNode(x, y); }
function tileFromEvent(e) { if (r3d) return r3d.pick(e.clientX, e.clientY); const r = cv.getBoundingClientRect(); return { x: Math.floor(((e.clientX - r.left) / zoom + cam.x) / TILE), y: Math.floor(((e.clientY - r.top) / zoom + cam.y) / TILE) }; }
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  hoverTile = tileFromEvent(e); const ent = tapEntity(hoverTile.x, hoverTile.y);
  $('hover').innerHTML = ent ? `${primaryVerb(ent)} <span class="hn">${entityName(ent)}</span>` : 'Walk here';
  cv.style.cursor = ent ? 'pointer' : 'default';
});
cv.addEventListener('pointerleave', () => { hoverTile = null; $('hover').textContent = ''; });
function worldMenu(e) {
  if (player.dead) return;
  const { x, y } = tileFromEvent(e); const opts = []; const seen = new Set();
  const ents = [...monsters.filter((m) => !m.dead && (m.x === x && m.y === y || (m.def.boss && cheb(m.x, m.y, x, y) <= 1))), ...npcs.filter((n) => n.x === x && n.y === y), ...objects.filter((o) => o.x === x && o.y === y), ...nodes.filter((n) => n.x === x && n.y === y), ...(entityAt(x, y) ? [] : [canopyNode(x, y)].filter(Boolean)), ...groundItems.filter((g) => g.x === x && g.y === y)];
  ents.forEach((en) => { if (seen.has(en)) return; seen.add(en); opts.push([`${primaryVerb(en)} <span class="hn">${entityName(en)}</span>`, () => setTarget(en)]); });
  opts.push(['Walk here', () => walkHere(x, y)]);
  ents.forEach((en) => opts.push([`Examine <span class="hn">${entityName(en)}</span>`, () => (en.kind === 'ground' ? chat(ITEMS[en.id].ex, '#c8c0a8') : examine(en))]));
  ents.forEach((en) => { const k = lootKey(en); if (k && publishedLoot(k).length) opts.push([`Drops <span class="hn">${entityName(en)}</span>`, () => openLootTable(k)]); });
  showMenu(e.clientX, e.clientY, 'Choose option', opts);
}
press(cv, (e) => {
  if (player.dead) return; hideMenu();
  const { x, y } = tileFromEvent(e); const ent = tapEntity(x, y);
  if (ent) setTarget(ent); else walkHere(x, y);
}, worldMenu);
cv.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1)); }, { passive: false });
mm.addEventListener('click', (e) => { const r = mm.getBoundingClientRect(); const x = Math.floor(player.px - MM_N / 2 + 0.5 + (e.clientX - r.left) / r.width * MM_N), y = Math.floor(player.py - MM_N / 2 + 0.5 + (e.clientY - r.top) / r.height * MM_N); walkHere(clamp(x, onIsle(player.x) ? ISLE_X0 : 0, (onIsle(player.x) ? MAP_W : WORLD_W) - 1), clamp(y, 0, MAP_H - 1)); });
$('zin').onclick = () => setZoom(zoom * 1.15); $('zout').onclick = () => setZoom(zoom / 1.15);
$('rotl').onclick = () => r3d && r3d.rotate(-Math.PI / 4); $('rotr').onclick = () => r3d && r3d.rotate(Math.PI / 4);
$('hpbar').onclick = quickEat;
// Chat: on wide screens the box toggles bigger; on phones recent lines pop up briefly and the 💬 button opens the full log.
function toggleChatLog() { if (!isCompact()) return; const c = $('chat'); c.classList.toggle('big'); $('chatwrap').classList.toggle('big', c.classList.contains('big')); $('chatBtn').classList.remove('unread'); c.scrollTop = c.scrollHeight; }
$('chat').onclick = toggleChatLog;
$('chatBtn').onclick = (e) => { e.stopPropagation(); toggleChatLog(); };
setInterval(() => { const now = Date.now(); for (const d of $('chat').children) if (!d.classList.contains('old') && now - (+d.dataset.t || 0) > 6000) d.classList.add('old'); }, 1000);
// Phone panel: drag the grip to resize; it snaps to closed, half or nearly full. Tap the grip to switch half/full.
(function sheetDrag() {
  const side = $('side'), grip = $('grip'), panes = $('panes'); const H = { half: 0.44, full: 0.8 };
  const apply = (k) => { settings.sheet = k; side.style.setProperty('--sheet', H[k] * 100 + 'dvh'); };
  if (settings.sheet === 'full') apply('full');
  let y0 = 0, h0 = 0, moved = 0, dragging = false;
  grip.addEventListener('pointerdown', (e) => { dragging = true; moved = 0; y0 = e.clientY; h0 = panes.offsetHeight; grip.setPointerCapture(e.pointerId); side.classList.add('dragging'); });
  grip.addEventListener('pointermove', (e) => { if (!dragging) return; moved = Math.max(moved, Math.abs(e.clientY - y0)); side.style.setProperty('--sheet', clamp(h0 + y0 - e.clientY, 60, innerHeight * 0.88) + 'px'); });
  const end = () => {
    if (!dragging) return; dragging = false; side.classList.remove('dragging');
    const frac = panes.offsetHeight / innerHeight;
    if (moved < 6) apply(settings.sheet === 'full' ? 'half' : 'full');
    else if (frac < 0.22) { apply(settings.sheet || 'half'); side.classList.add('collapsed'); }
    else apply(Math.abs(frac - H.half) < Math.abs(frac - H.full) ? 'half' : 'full');
    saveSettings();
  };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp') { apply('full'); saveSettings(); } else if (e.key === 'ArrowDown') { if (settings.sheet === 'full') apply('half'); else side.classList.add('collapsed'); saveSettings(); } });
})();
document.addEventListener('pointerdown', (e) => { if (!$('menu').contains(e.target)) hideMenu(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { hideMenu(); closeDialog(); closeModal(); } if (r3d && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { if (e.key === 'q' || e.key === 'Q') r3d.rotate(-Math.PI / 8); if (e.key === 'e' || e.key === 'E') r3d.rotate(Math.PI / 8); } });
document.querySelectorAll('.tab').forEach((b) => (b.onclick = () => selectTab(b.dataset.t)));
window.addEventListener('resize', resize);
new ResizeObserver(resize).observe(cv);

// ---------- Auto tab, away summary ----------
function showAway(g) {
  if (typeof snapSkills === 'function') snapSkills(); // gains while away are summarised here, not as level-up cards
  if (!g) return;
  const mins = Math.round(g.ms / 60000), t = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const body = document.createElement('div');
  let h = `<div class="hint">Your character kept at it for ${t} (${Math.round(OFFLINE_RATE * 100)}% speed while away, up to 8 hours). Items went to your bank.</div>`;
  if (g.note) h += `<div class="qj">${g.note}</div>`;
  Object.entries(g.xp).forEach(([s, n]) => (h += `<div class="recipe"><span class="badge" style="background:${SKILL_INFO[s].color}">${SKILL_ABBR[s]}</span><div class="rt"><b>+${Math.round(n).toLocaleString()} XP</b><small>${SKILL_INFO[s].name} · now level ${lvl(s)}</small></div></div>`));
  Object.entries(g.levels || {}).forEach(([s, n]) => (h += `<div class="qj">⬆ ${SKILL_INFO[s].name} +${n} level${n > 1 ? 's' : ''}</div>`));
  Object.entries(g.items).forEach(([id, n]) => (h += `<div class="recipe"><img src="${iconURL(id)}"><div class="rt"><b>${n.toLocaleString()} × ${ITEMS[id].name}</b></div></div>`));
  if ((g.logged || []).length) h += `<div class="qj" style="color:#ffd34a">★ New in your collection log: ${g.logged.map((id) => ITEMS[id].name).join(', ')}</div>`;
  if (Object.keys(g.used || {}).length) h += `<div class="qj">Used from your bank: ${Object.entries(g.used).map(([id, n]) => `${n.toLocaleString()} ${ITEMS[id].name}`).join(', ')}.</div>`;
  if (g.kills) h += `<div class="qj">${g.kills} ${MONSTERS[ACTS[player.auto.id].monster].name} defeated.</div>`;
  if (!Object.keys(g.xp).length && !g.note) h += '<div class="qj">Nothing was gained this time (out of materials or too low level).</div>';
  body.innerHTML = h; showModal('away', 'While you were away', body);
}

let autoView = null; const autoOpen = {};
const fmtK = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.round(n));
// Picture for an activity: the item it makes, or a level badge for a creature.
const sisterPic = () => `<img src="${iconURL('thornblade')}" alt="" style="width:40px">`;
function actPic(id) {
  const a = ACTS[id];
  if (a.kind === 'vigil') return `<span class="pic">${sisterPic()}</span>`;
  if (a.kind === 'fight') return `<span class="lvbadge" style="background:${lvlColor(a.level)}">${a.level}</span>`;
  let item = null;
  if (a.kind === 'gather') item = NODES[(a.types || bestTypes(a.skill, a.best))[0]].item;
  else if (a.recipe) item = a.recipe.out;
  else { const rs = STATIONS[a.station].recipes.filter((r) => !a.only || a.only.includes(r)); const ok = rs.filter((r) => r.level <= lvl(a.skill)); item = (ok[ok.length - 1] || rs[0]).out; }
  return `<span class="pic"><img src="${iconURL(item)}" alt=""></span>`;
}
function renderAuto() {
  const el = $('auto'); const au = player.auto;
  if (!autoView) autoView = au ? { gather: 'gather', craft: 'craft', fight: 'combat', vigil: 'combat' }[ACTS[au.id].kind] : 'gather';
  let h = '';
  if (au) h += `<div class="now">${actPic(au.id)}<div><small>${au.trip ? 'Banking' : 'Now doing'}</small><b>${ACTS[au.id].name}</b>${au.status ? `<small style="text-transform:none">${esc(au.status)}</small>` : ''}</div><button class="gbtn" id="autoStop">Stop</button></div>`;
  else h += '<div class="hint">Pick something to do. Your adventurer walks there, works, banks when the pack is full, eats when hurt and picks up loot. It keeps going while you\'re away too, more slowly, for up to 8 hours.</div>';
  h += segHtml(autoView, [['gather', 'Gathering'], ['craft', 'Crafting'], ['combat', 'Combat']]);
  const mini = (id) => {
    const a = ACTS[id]; const locked = lvl(a.skill || 'attack') < a.level && a.kind !== 'fight';
    const sub = a.kind === 'fight' ? `${MONSTERS[a.monster].boss ? 'Boss · ' : ''}${esc(a.where)}` : locked ? `🔒 Level ${a.level}` : a.kind === 'craft' ? `Level ${a.level} · ~${fmtK(craftRate(a.recipe, a.station))} XP/h` : `Level ${a.level} · ~${fmtK(gatherRate(a.types[0]).xp)} XP/h`;
    return `<button class="act mini ${au && au.id === id ? 'on' : ''} ${locked ? 'locked' : ''}" data-a="${id}" ${locked ? 'disabled' : ''}>${actPic(id)}<span><b>${a.name}</b><small>${sub}</small></span></button>`;
  };
  if (autoView === 'gather') {
    GATHER_SKILLS.forEach((s) => {
      const t = bestTypes(s, 'xp')[0], r = gatherRate(t), on = au && ACTS[au.id].skill === s && ACTS[au.id].kind === 'gather';
      const spots = Object.keys(NODES).filter((n) => NODES[n].skill === s);
      const rate = r.xp ? `~${fmtK(r.xp)} XP/h · ~${fmtK(r.value)} coins/h at ${NODES[t].name.toLowerCase()}` : `Needs ${toolName(NODES[t].tool)}`;
      h += `<div class="card ${on ? 'on' : ''}" style="${on ? 'border-color:var(--gold)' : ''}"><div class="acard">${actPic('best_' + s)}<div><h4>${SKILL_INFO[s].name}<span class="lv">Lv ${lvl(s)}</span></h4><div class="rate">${rate}</div><div class="sub">${spots.filter((n) => NODES[n].level <= lvl(s)).length} of ${spots.length} spots unlocked</div></div></div>`;
      h += `<div class="btnrow"><button class="gbtn pri" data-a="best_${s}">Train</button><button class="gbtn" data-a="profit_${s}">Earn coins</button><button class="gbtn" data-open="${s}" aria-expanded="${!!autoOpen[s]}">Spots ${autoOpen[s] ? '▴' : '▾'}</button></div>`;
      if (autoOpen[s]) h += `<div class="minis">${spots.map((n) => mini('g_' + n)).join('')}</div>`;
      h += '</div>';
    });
    h += '<div class="qj" style="text-align:center">Train picks the best spot for your level and upgrades as you go. Earn coins picks the most valuable one.</div>';
  } else if (autoView === 'craft') {
    h += `<div class="card"><div class="acard">${actPic('cook')}<div><h4>Cooking<span class="lv">Lv ${lvl('cooking')}</span></h4><div class="sub">Cooks the best fish in your bank at the range.</div></div></div><div class="btnrow"><button class="gbtn pri" data-a="cook">Cook the best I can</button></div></div>`;
    h += `<div class="card"><div class="acard">${actPic('smelt')}<div><h4>Smithing<span class="lv">Lv ${lvl('smithing')}</span></h4><div class="sub">Smelts the best bars you have ore for in your bank.</div></div></div><div class="btnrow"><button class="gbtn pri" data-a="smelt">Smelt the best I can</button></div></div>`;
    Object.entries(STATIONS).forEach(([st, S]) => {
      const rs = S.recipes.filter((r) => r.level <= lvl(S.skill) + 5); if (!rs.length) return;
      const open = st in autoOpen ? autoOpen[st] : !!(au && ACTS[au.id].station === st && ACTS[au.id].recipe);
      h += `<button class="trow" data-open="${st}" aria-expanded="${!!open}"><span>Make something at the ${S.name.toLowerCase()}<small>${rs.length} recipe${rs.length > 1 ? 's' : ''} · uses items from your bank</small></span><b>${open ? '▴' : '▾'}</b></button>`;
      if (open) h += `<div class="minis">${rs.map((r) => mini(`c_${st}_${r.out}`)).join('')}</div>`;
    });
  } else {
    h += '<div class="hint">The badge shows a creature\'s level, coloured by danger for you: green is easy, red is deadly. Bosses dodge-fight automatically, but only while you watch.</div>';
    h += `<div class="card trial"><div class="acard"><div class="pic">${sisterPic()}</div><div><h4>The Vigil Sisters<span class="lv">${player.vigils || 0} done</span></h4><div class="sub">Boss run in Vigil Glade, south of Brackenford. Wakes each sister, kills Isolde's hexmotes first, opens the reliquary and restocks food between vigils. Best from combat 25.</div></div></div><div class="btnrow"><button class="gbtn pri" data-a="vigil">${au && au.id === 'vigil' ? 'Running ✓' : 'Keep the vigil'}</button><button class="gbtn" id="vigilLoot">Rewards</button></div></div>`;
    h += `<div class="minis">${Object.keys(MONSTER_WHERE).sort((a, b) => MONSTERS[a].level - MONSTERS[b].level).map((m) => mini('f_' + m)).join('')}</div>`;
  }
  el.innerHTML = h;
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { settings.lastAuto = b.dataset.a; saveSettings(); startAuto(b.dataset.a); }));
  el.querySelectorAll('.seg button').forEach((b) => (b.onclick = () => { autoView = b.dataset.v; renderAuto(); }));
  el.querySelectorAll('[data-open]').forEach((b) => (b.onclick = () => { autoOpen[b.dataset.open] = !b.getAttribute('aria-expanded').startsWith('t'); renderAuto(); }));
  if ($('autoStop')) $('autoStop').onclick = () => stopAuto('Auto stopped.');
  if ($('vigilLoot')) $('vigilLoot').onclick = () => openLootTable('treasure:vigil_reliquary');
  dirty.auto = false;
}
function updateAutoBar() {
  const au = player.auto, el = $('autobar');
  const txt = au ? ACTS[au.id].name + (au.trip ? ' · banking' : au.status ? ` · ${au.status}` : '') : '';
  if (el.dataset.t === txt) return; el.dataset.t = txt;
  if (!au) { el.style.display = 'none'; return; }
  el.style.display = 'flex'; el.innerHTML = `<span><small>AUTO</small> ${esc(txt)}</span><button id="autoBarStop">Stop</button>`;
  $('autoBarStop').onclick = () => stopAuto('Auto stopped.');
}

// ---------- save / load (browser-local; versioned, validated, backed up) ----------
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
let saveBlocked = false; // set while importing/resetting so the unload save can't undo it
function save() { if (player && !saveBlocked) store.set(SAVE_KEY, JSON.stringify(serializeSave({ zoom }))); }
// Keep one copy of the previous save so a bad session or bad migration can be undone.
function backupSave(raw, why) { if (raw) store.set(BACKUP_KEY, JSON.stringify({ why, at: Date.now(), raw })); }
let awayMs = 0;
function readSave() {
  const v2 = store.get(SAVE_KEY), v1 = store.get(SAVE_KEY_V1);
  const raw = v2 || v1; if (!raw) return null;
  let parsed = null; try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
  const { save: s, issues } = validateSave(parsed);
  if (!s) { backupSave(raw, 'unreadable save set aside'); chat('Your save could not be read. A copy was kept (Settings, Restore backup).', '#ff8a7a'); return null; }
  if (issues.length) console.warn('Cellbound save repaired:', issues);
  backupSave(raw, v2 ? 'start of session' : 'before v1 to v2 migration'); // the v1 key is left untouched too
  return s;
}
function load() {
  const s = readSave();
  applySave(s);
  if (!s) return false;
  awayMs = awayTime(s.savedAt);
  if (s.zoom) zoom = clamp(s.zoom, 0.7, 2.2);
  return true;
}
function exportSave() {
  save();
  const text = JSON.stringify(serializeSave(), null, 1);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = `cellbound-save-${new Date().toISOString().slice(0, 10)}.json`; document.body.appendChild(a); a.click(); a.remove();
  chat('Save exported. Keep the file somewhere safe.', '#8ad08a');
}
function importSaveText(text) {
  let parsed = null; try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
  const { save: s, issues } = validateSave(parsed);
  if (!s) { chat('That file is not a Cellbound save.', '#ff8a7a'); return; }
  backupSave(store.get(SAVE_KEY), 'before import');
  saveBlocked = true; store.set(SAVE_KEY, JSON.stringify(s));
  if (issues.length) console.warn('Imported save repaired:', issues);
  location.reload();
}
function restoreBackup() {
  const b = store.get(BACKUP_KEY); if (!b) { chat('There is no backup on this device yet.', '#c8c0a8'); return; }
  let raw = null; try { raw = JSON.parse(b).raw; } catch (e) { raw = null; }
  if (raw) importSaveText(raw);
}

// ---------- HUD: XP bar, level-up and pet cards, sky chip, quick buttons, tab badges ----------
// Works offline and online: it watches player state for changes rather than hooking the rules.
let xpSnap = null, petSnap = null, xpSkill = null, xpShownAt = 0;
function snapSkills() { xpSnap = { ...player.skills }; petSnap = Object.keys(player.pets || {}); }
const cardQueue = []; let cardShowing = false;
function queueCard(c) { cardQueue.push(c); if (!cardShowing) nextCard(); }
function nextCard() {
  const el = $('lvlup'), c = cardQueue.shift(); clearTimeout(nextCard.timer);
  if (!c) { cardShowing = false; el.classList.remove('show'); return; }
  cardShowing = true;
  if (c.kind === 'level') {
    const { s, a, b } = c, I = SKILL_INFO[s];
    const un = skillGuide(s).filter((r) => r.level > b && r.level <= a).slice(0, 4), perks = (PERKS[s] || []).filter(([l]) => l > b && l <= a);
    const list = perks.map(([, , n, d]) => `<li><b>Perk: ${esc(n)}.</b> ${esc(d)}</li>`).join('') + un.map((r) => `<li>${esc(r.name)} <small>${esc(r.kind)}</small></li>`).join('');
    el.innerHTML = `<div class="lvh"><span class="badge big" style="background:${I.color}">${SKILL_ABBR[s]}</span><div><small>Level up!</small><div class="big">${I.name} ${a}</div></div></div>${list ? `<div class="qj">Unlocked:</div><ul>${list}</ul>` : `<div class="qj">${a < MAX_LEVEL ? `${fmtK(xpForLevel(a + 1) - Math.floor(player.skills[s]))} XP to level ${a + 1}.` : 'Maximum level! Claim your mastery in the skill guide.'}</div>`}<div class="btnrow"><button class="gbtn" id="lvGuide">See guide</button><button class="gbtn pri" id="lvOk">Nice!</button></div>`;
    $('lvGuide').onclick = () => { nextCard(); openGuide(s); };
    chime('rare'); burst(player.px * TILE + 16, player.py * TILE + 4, I.color, 24); burst(player.px * TILE + 16, player.py * TILE + 4, '#ffd34a', 16);
  } else if (c.kind === 'lore') {
    const L = LORE[c.id], civ = L.civ && CIVS[L.civ] ? L.civ : 'all';
    el.innerHTML = `<div class="lvh"><canvas width="64" height="64" data-civ="${civ}" id="lvLore"></canvas><div><small>New Chronicle entry</small><div class="big" style="font-size:20px">${esc(L.title)}</div></div></div><div class="qj">${esc(L.text.replace(/<[^>]+>/g, '').slice(0, 140))}…</div><div class="btnrow"><button class="gbtn" id="lvRead">Read</button><button class="gbtn pri" id="lvOk">Got it</button></div>`;
    paintCivMark($('lvLore')); chime('log');
    $('lvRead').onclick = () => { nextCard(); openChronicle(c.id); };
  } else {
    const P = PETS[c.id];
    el.innerHTML = `<div class="lvh"><canvas width="96" height="72" id="lvPet"></canvas><div><small>New pet!</small><div class="big">${esc(P.name)}</div></div></div><div class="qj">${esc(P.desc)} It follows you now. Change pets in the Gear tab.</div><div class="btnrow"><button class="gbtn pri" id="lvOk">Hello, ${esc(P.name)}!</button></div>`;
    paintPet($('lvPet'), c.id, true); chime('legendary');
  }
  $('lvOk').onclick = nextCard; el.classList.add('show');
  nextCard.timer = setTimeout(nextCard, c.kind === 'pet' || c.kind === 'lore' ? 9000 : 6000);
}
function paintPet(cv2, id, owned) {
  const g = cv2.getContext('2d'), k = cv2.width / 32; g.clearRect(0, 0, cv2.width, cv2.height); g.save(); g.scale(k, k);
  drawPet(g, id, 0, cv2.height / k - 31, performance.now(), 1, false); g.restore();
  if (!owned) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#16110b'; g.fillRect(0, 0, cv2.width, cv2.height); g.globalCompositeOperation = 'source-over'; }
}
function hudTick(t) {
  if (!xpSnap) snapSkills();
  for (const s of SKILLS) {
    if (player.skills[s] > (xpSnap[s] || 0)) {
      xpSkill = s; xpShownAt = t;
      const b = levelForXp(xpSnap[s] || 0), a = lvl(s);
      if (a > b && a - b <= 3 && settings.levelCard !== false) queueCard({ kind: 'level', s, a, b });
    }
  }
  Object.keys(player.pets || {}).forEach((id) => { if (!petSnap.includes(id) && PETS[id]) queueCard({ kind: 'pet', id }); });
  snapSkills();
  if (xpSkill && settings.xpSkill !== xpSkill) { settings.xpSkill = xpSkill; saveSettings(); dirty.skills = true; }
  const el = $('xpbar'), s = xpFollow(), l = lvl(s), x = player.skills[s], lo = xpForLevel(l), hi = xpForLevel(l + 1), pct = l >= MAX_LEVEL ? 100 : Math.floor(100 * (x - lo) / (hi - lo));
  el.firstChild.style.width = pct + '%';
  const xt = l >= MAX_LEVEL ? `${SKILL_INFO[s].name} ${l} · mastered` : isCompact() ? `${SKILL_INFO[s].name} ${l} · ${pct}%` : `${SKILL_INFO[s].name} ${l} · ${fmtK(x - lo)} / ${fmtK(hi - lo)} XP`;
  if (el.lastChild.textContent !== xt) el.lastChild.textContent = xt;
  paintPortrait(t);
  const sk = $('sky');
  if (skyOn()) { const S = skyState(), txt = `${S.light > 0.5 ? '☀️' : '🌙'} ${S.name} ${S.clock}${S.weather !== 'clear' && S.wk > 0.3 ? (S.weather === 'rain' ? ' · 🌧️ Rain' : ' · 🌫️ Fog') : ''}`; if (sk.textContent !== txt) sk.textContent = txt; sk.style.display = ''; }
  else sk.style.display = 'none';
  const food = String(player.inv.filter((x) => x && ITEMS[x.id].heal).length), qe = $('qEat').querySelector('small'); if (qe.textContent !== food) qe.textContent = food;
  $('qResume').style.display = !player.auto && settings.lastAuto && ACTS[settings.lastAuto] ? '' : 'none';
  $('qResume').title = settings.lastAuto && ACTS[settings.lastAuto] ? 'Resume: ' + ACTS[settings.lastAuto].name : '';
  document.querySelector('.tab[data-t="inv"]').classList.toggle('full', !freeSlots());
  document.querySelector('.tab[data-t="combat"]').classList.toggle('dot', !!(player.trial && player.trial.active));
}
// The XP bar under your health follows the skill you trained last.
const xpFollow = () => (settings.xpSkill && SKILL_INFO[settings.xpSkill] ? settings.xpSkill : SKILLS.reduce((a, b) => (player.skills[b] > player.skills[a] ? b : a)));
// Portrait: your adventurer's head and shoulders in the round frame, redrawn when your look or gear changes.
let portraitKey = '';
function paintPortrait(t) {
  const lv = String(combatLevel()); if ($('plv').textContent !== lv) $('plv').textContent = lv;
  const key = JSON.stringify([player.look, player.equip]); if (key === portraitKey) return; portraitKey = key;
  const c = $('pcv'), g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
  const k = c.width / 24; g.setTransform(k, 0, 0, k, c.width / 2 - 16 * k, c.height * 0.62 - 12 * k);
  drawPosed(g, 0, 0, { pose: idlePose(0, false), kind: null, face: 1, t: 0, ...gearLook(player.equip, player.look), hair: LOOKS.hair[player.look.hair], skin: LOOKS.skin[player.look.skin], weaponColor: null, family: null });
}
// A full-length figure of your adventurer wearing `eq`, for the Gear tab and the try-on preview.
function paintFigure(c, eq, t = 0) {
  const g = c.getContext('2d'), k = c.height / 44; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, k, c.width / 2 - 16 * k, c.height - 31 * k);
  const w = eq.weapon && ITEMS[eq.weapon];
  drawPosed(g, 0, 0, { pose: idlePose(t, false), kind: null, face: 1, t, ...gearLook(eq, player.look), hair: LOOKS.hair[player.look.hair], skin: LOOKS.skin[player.look.skin], weapon: w ? w.c : null, weaponColor: w ? w.c : null, family: w ? w.family : null, scale: 1 });
  g.setTransform(1, 0, 0, 1, 0, 0);
}
// Try gear on: you now, and you wearing the item (or a whole set), side by side with what changes.
function previewGear(ids, title) {
  ids = [].concat(ids).filter((id) => ITEMS[id] && ITEMS[id].slot);
  if (!ids.length) return;
  const eq = { ...player.equip }; ids.forEach((id) => { eq[ITEMS[id].slot] = id; if (ITEMS[id].twoHanded) delete eq.offhand; });
  const body = document.createElement('div'); body.className = 'tryon';
  const sum = (e, k) => Object.values(e).reduce((a, id) => a + ((ITEMS[id] || {})[k] || 0), 0);
  const diff = ['acc', 'str', 'def'].map((k) => { const d = sum(eq, k) - sum(player.equip, k); return `<span class="chip">${{ acc: 'Accuracy', str: 'Strength', def: 'Defence' }[k]} <b class="${d > 0 ? 'up' : d < 0 ? 'dn' : ''}">${d > 0 ? '+' : ''}${d}</b></span>`; }).join('');
  const reqs = ids.map((id) => ITEMS[id]).filter((it) => !meetsReq(it)).map((it) => `${esc(it.name)}: ${esc(reqText(it))}`);
  body.innerHTML = `<div class="tryrow"><figure><canvas width="300" height="380"></canvas><figcaption>Now</figcaption></figure><figure><canvas width="300" height="380"></canvas><figcaption>${esc(title || ITEMS[ids[0]].name)}</figcaption></figure></div>
    <div class="chips" style="justify-content:center">${diff}</div>${reqs.length ? `<div class="qj" style="text-align:center;color:#e8a080">Can't wear yet: ${reqs.join('; ')}</div>` : ''}
    <div class="qj" style="text-align:center">Gear from level 10 shows trim, 20 adds shoulder plates, 30 a crest and plume, 40 a glow. A full set adds an aura.</div>`;
  showModal('preview', 'Try it on', body);
  const [a, b] = body.querySelectorAll('canvas'); let t0 = performance.now();
  const loop = (now) => { if (!a.isConnected) return; paintFigure(a, player.equip, now - t0); paintFigure(b, eq, now - t0); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}
// Quest tracker: the goal card, then the quest you track, other quests in progress and your bounty. Tap one to go there.
let trackerKey = '';
function trackerItems() {
  return []; // the sandbox has no on-screen quest tracker (Ben, 2026-12-07); the quest list is in the Quests tab
  const cg = currentGoal(), shown = cg ? cg.id : ''; // the goal card above already shows this one
  const out = [], ks = Object.keys(QUESTS).filter((k) => questState(k) === 'now' && shown !== 'quest:' + k);
  if (settings.trackQuest && questState(settings.trackQuest) !== 'now') settings.trackQuest = null;
  ks.sort((a, b) => (b === settings.trackQuest) - (a === settings.trackQuest)).slice(0, 3).forEach((k) => {
    const q = QUESTS[k], kill = (q.kills || []).find((x) => x.stage === player.quests[k]);
    out.push({ id: 'q:' + k, name: (settings.trackQuest === k ? '📌 ' : '') + q.name, text: questStepText(k), prog: kill ? Math.min(1, (player.qdata[kill.key] || 0) / kill.n) : null, go: () => { const t = questTarget(k); if (t) doGoal({ id: 'quest:' + k, target: t }); } });
  });
  const b = player.bounty;
  if (b && shown !== 'bounty') out.push({ id: 'b', cls: 'bounty', name: 'Bounty', text: `${b.kind === 'kill' ? 'Defeat' : 'Gather'} ${b.n} × ${b.kind === 'kill' ? MONSTERS[b.target].name : ITEMS[b.target].name} (${b.progress}/${b.n})`, prog: b.progress / b.n, go: () => selectTab('quests', true) });
  return out;
}
function updateTracker() {
  const tr = $('tracker'), items = trackerItems(), hasGoal = $('goal').style.display !== 'none' && $('goal').innerHTML !== '';
  if (settings.trackerOpen === undefined) settings.trackerOpen = !isCompact();
  const key = JSON.stringify([items.map((i) => [i.id, i.name, i.text, i.prog]), hasGoal, settings.trackerOpen]); if (key === trackerKey) return; trackerKey = key;
  tr.style.display = items.length || hasGoal ? 'block' : 'none';
  tr.classList.toggle('shut', !settings.trackerOpen);
  $('trhead').style.display = items.length ? 'flex' : 'none'; $('trhead').setAttribute('aria-expanded', String(!!settings.trackerOpen));
  $('trtitle').textContent = `Quest tracker (${items.length})`;
  const list = $('trlist'); list.innerHTML = '';
  items.forEach((it) => { const d = document.createElement('div'); d.className = 'tri ' + (it.cls || ''); d.setAttribute('role', 'button'); d.innerHTML = `<span class="dm"></span><div style="flex:1"><b>${esc(it.name)}</b><small>${esc(it.text)}</small>${it.prog !== null ? `<div class="pbar"><i style="width:${Math.round(it.prog * 100)}%"></i></div>` : ''}</div>`; d.onclick = () => { it.go(); if (isCompact()) $('side').classList.add('collapsed'); }; list.appendChild(d); });
}
$('trhead').onclick = () => { settings.trackerOpen = !settings.trackerOpen; saveSettings(); trackerKey = ''; updateTracker(); };
$('xpbar').onclick = () => selectTab('skills', true);
$('portrait').onclick = () => selectTab('equip', true);
// World map: the whole area you're in, with place names; tap to walk there.
// ---------- world map: a hand-drawn chart on parchment, with icons for services and a legend ----------
const WM_TILE = ['#a8b46a', '#6f97b0', '#a08458', '#6a4a34', '#a08458', '#dccb98', '#8a8a5a', '#8a6a44', '#a49a88', '#6e625a', '#4e6a36', '#6a8070', '#8a6a5c', '#7aa8b4', '#b0a58c'];
const WM_ICONS = { bank: 'Bank', anvil: 'Anvil and furnace', range: 'Cooking', shop: 'Shop', inn: 'Inn', quest: 'Quest', fish: 'Fishing', mine: 'Mining', boss: 'Boss', vigil: 'Vigil Glade', ruin: 'Ruin you have read', pact: 'Broken Pact: next ruin', you: 'You' };
function mapIcon(g, kind, x, y, r = 8) {
  g.save(); g.translate(x, y);
  if (kind === 'you') { g.fillStyle = '#fff'; g.strokeStyle = '#1a1008'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * 0.6, 0, 7); g.fill(); g.stroke(); g.restore(); return; }
  if (kind === 'goal') { g.strokeStyle = '#ff8a2a'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, r * 0.8, 0, 7); g.stroke(); g.beginPath(); g.moveTo(-r * 0.4, 0); g.lineTo(r * 0.4, 0); g.moveTo(0, -r * 0.4); g.lineTo(0, r * 0.4); g.stroke(); g.restore(); return; }
  const bg = { pact: '#7a5a10', ruin: '#3a2a5a', quest: '#7a5a10', boss: '#6a1a1a', vigil: '#3a2a5a', fish: '#1a4a6a', mine: '#4a4440' }[kind] || '#3a2a18';
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(1, 1.5, r, 0, 7); g.fill();
  g.fillStyle = bg; g.strokeStyle = '#e8c060'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
  const k = r / 8; g.scale(k, k); g.lineWidth = 1.4; g.strokeStyle = '#fff4d0'; g.fillStyle = '#fff4d0';
  switch (kind) {
    case 'ruin': case 'pact': if (typeof drawCivSymbol === 'function') drawCivSymbol(g, 'all', 0, 0, 4.6, kind === 'pact' ? '#ffe08a' : '#e0d0ff', 1.3); break;
    case 'bank': g.fillStyle = '#f0c040'; g.fillRect(-4.5, -2, 9, 6); g.fillStyle = '#c89020'; g.beginPath(); g.ellipse(0, -2, 4.5, 2.5, 0, Math.PI, 0); g.fill(); g.fillStyle = '#3a2a18'; g.fillRect(-1, 0, 2, 2); break;
    case 'anvil': g.fillRect(-5, -3, 9, 2.5); g.beginPath(); g.moveTo(4, -3); g.lineTo(6, -3); g.lineTo(4, -0.5); g.fill(); g.fillRect(-2, -0.5, 4, 2.5); g.fillRect(-4, 2, 8, 2); break;
    case 'range': g.fillStyle = '#ff9a3a'; g.beginPath(); g.moveTo(0, -5); g.quadraticCurveTo(4, 0, 2, 4); g.lineTo(-2, 4); g.quadraticCurveTo(-4, 0, 0, -5); g.fill(); g.fillStyle = '#ffe08a'; g.beginPath(); g.arc(0, 2, 1.5, 0, 7); g.fill(); break;
    case 'shop': g.fillStyle = '#c8a060'; g.beginPath(); g.moveTo(-4, -1); g.lineTo(4, -1); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.strokeStyle = '#c8a060'; g.beginPath(); g.arc(0, -1, 2.5, Math.PI, 0); g.stroke(); g.fillStyle = '#f0c040'; g.beginPath(); g.arc(0, 2, 1.6, 0, 7); g.fill(); break;
    case 'inn': g.fillRect(-4, -3, 6, 7); g.beginPath(); g.arc(3, 0.5, 2.2, -1.4, 1.4); g.stroke(); g.fillStyle = '#f0c040'; g.fillRect(-3, -1, 4, 4); break;
    case 'quest': g.fillStyle = '#ffe060'; g.font = 'bold 12px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 0, 0.5); break;
    case 'fish': g.beginPath(); g.ellipse(-1, 0, 4, 2.4, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(2.5, 0); g.lineTo(5.5, -2.5); g.lineTo(5.5, 2.5); g.closePath(); g.fill(); break;
    case 'mine': g.lineWidth = 1.6; g.beginPath(); g.moveTo(-3.5, 4); g.lineTo(3, -2.5); g.stroke(); g.beginPath(); g.moveTo(-1, -4.5); g.quadraticCurveTo(3, -4, 5, 0); g.stroke(); break;
    case 'boss': g.beginPath(); g.arc(0, -1, 4, 0, 7); g.fill(); g.fillRect(-2.5, 2, 5, 2.5); g.fillStyle = bg; g.beginPath(); g.arc(-1.6, -1, 1.2, 0, 7); g.arc(1.6, -1, 1.2, 0, 7); g.fill(); break;
    case 'vigil': g.fillStyle = '#d8c0ff'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 2 : 5; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill(); break;
  }
  g.restore();
}
// Points of interest on one side of the sea (mainland or the isle), one icon per cluster.
function mapPOIs(isle) {
  const out = [], near = (k, x, y, d) => out.some((p) => p.k === k && Math.hypot(p.x - x, p.y - y) < d), add = (k, x, y, d = 0) => { if (onIsle(x) === isle && !(d && near(k, x, y, d))) out.push({ k, x, y }); };
  objects.forEach((o) => { if (o.type === 'bank') add('bank', o.x, o.y); else if (o.type === 'anvil' || o.type === 'furnace') add('anvil', o.x, o.y, 6); else if (o.type === 'range') add('range', o.x, o.y, 4); else if (o.type === 'shrine') add('vigil', 33, 43, 99); else if (o.type === 'brazier') add('boss', o.x, o.y + 2); });
  buildings.forEach((b) => { if (b.sign === 'coin' && b.name !== 'Bank hall') add('shop', (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); if (b.sign === 'mug') add('inn', (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2); });
  nodes.forEach((n) => { if (n.type.endsWith('_spot')) add('fish', n.x, n.y, 9); else if (NODES[n.type].skill === 'mining') add('mine', n.x, n.y, 9); });
  monsters.forEach((m) => { if (m.def.boss && !m.def.vigil && !m.temp) add('boss', m.sx, m.sy, 4); });
  npcs.forEach((n) => { if (npcQuestMark(n)) add('quest', n.x, n.y); });
  // ruins appear once read (or when the story points at one), so the map fills in as you explore
  if (typeof loreSpots !== 'undefined') loreSpots.forEach((s) => { if (typeof pactSpotGlow === 'function' && pactSpotGlow(s.id)) add('pact', s.x, s.y); else if ((LORE_INDEX['spot:' + s.id] || []).every(loreKnown)) add('ruin', s.x, s.y, 3); });
  return out;
}
function drawWorldChart(isle, s) {
  const R0 = isle ? ISLE_X0 : 0, R1 = isle ? MAP_W : WORLD_W, W = (R1 - R0) * s, H = MAP_H * s;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const X = (x) => (x - R0) * s, r = mulberry32(99);
  // parchment ground, then soft painted terrain (blurred so the tiles melt into shapes)
  g.fillStyle = '#d8c49a'; g.fillRect(0, 0, W, H);
  const t = document.createElement('canvas'); t.width = W; t.height = H; const tg = t.getContext('2d');
  for (let y = 0; y < MAP_H; y++) for (let x = R0; x < R1; x++) { let k = tileAt(x, y); if (k === T.BRIDGE) k = T.WATER; tg.fillStyle = WM_TILE[k] || '#a8b46a'; tg.fillRect(X(x), y * s, s + 0.5, s + 0.5); }
  if (isle) { tg.globalCompositeOperation = 'destination-over'; tg.fillStyle = WM_TILE[T.WATER]; tg.fillRect(0, 0, W, H); tg.globalCompositeOperation = 'source-over'; }
  g.filter = `blur(${s * 0.28}px)`; g.globalAlpha = 0.92; g.drawImage(t, 0, 0); g.filter = 'none'; g.globalAlpha = 1;
  // ink outline around water, and wave strokes on it
  g.strokeStyle = 'rgba(40,60,80,.55)'; g.lineWidth = 1.2;
  const wet = (x, y) => { const k = tileAt(x, y); return k === T.WATER || k === T.BOG || k === T.SPRING; };
  for (let y = 0; y < MAP_H; y++) for (let x = R0; x < R1; x++) if (wet(x, y)) {
    if (!wet(x, y - 1) && tileAt(x, y - 1) !== T.BRIDGE && y > 0) { g.beginPath(); g.moveTo(X(x), y * s); g.lineTo(X(x + 1), y * s); g.stroke(); }
    if (!wet(x, y + 1) && tileAt(x, y + 1) !== T.BRIDGE && y < MAP_H - 1) { g.beginPath(); g.moveTo(X(x), (y + 1) * s); g.lineTo(X(x + 1), (y + 1) * s); g.stroke(); }
    if (!wet(x - 1, y) && tileAt(x - 1, y) !== T.BRIDGE && x > R0) { g.beginPath(); g.moveTo(X(x), y * s); g.lineTo(X(x), (y + 1) * s); g.stroke(); }
    if (!wet(x + 1, y) && tileAt(x + 1, y) !== T.BRIDGE && x < R1 - 1) { g.beginPath(); g.moveTo(X(x + 1), y * s); g.lineTo(X(x + 1), (y + 1) * s); g.stroke(); }
    if ((x * 7 + y * 13) % 11 === 0) { g.strokeStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.moveTo(X(x) + 1, y * s + s / 2); g.quadraticCurveTo(X(x) + s / 2, y * s + s / 2 - 2, X(x + 1) - 1, y * s + s / 2); g.stroke(); g.strokeStyle = 'rgba(40,60,80,.55)'; }
  }
  // rocky ground gets hatching; roads are inked as dotted lanes, bridges as planks
  for (let y = 0; y < MAP_H; y++) for (let x = R0; x < R1; x++) {
    const k = tileAt(x, y), px = X(x), py = y * s;
    if (k === T.ROCKY && (x + y) % 2 === 0) { g.strokeStyle = 'rgba(60,50,40,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(px + 2, py + s - 2); g.lineTo(px + s - 2, py + 2); g.stroke(); }
    if (k === T.PATH || k === T.COBBLE) { g.fillStyle = k === T.COBBLE ? '#8a7e68' : '#8a6a40'; g.fillRect(px + s * 0.2, py + s * 0.2, s * 0.6, s * 0.6); }
    if (k === T.BRIDGE) { g.fillStyle = '#6a4a28'; g.fillRect(px, py + 1, s, s - 2); g.fillStyle = 'rgba(0,0,0,.3)'; for (let i = 2; i < s; i += 3) g.fillRect(px + i, py + 1, 1, s - 2); }
  }
  // forests: little inked trees
  nodes.forEach((n) => {
    if (onIsle(n.x) !== isle || n.type.endsWith('_spot') || NODES[n.type].skill !== 'woodcutting') return;
    const px = X(n.x) + s / 2 + (r() - 0.5) * 2, py = n.y * s + s / 2;
    g.fillStyle = '#5a3a1a'; g.fillRect(px - 0.8, py, 1.6, s * 0.45);
    g.fillStyle = n.type === 'willow' ? '#6a9a4a' : n.type === 'emberwood' ? '#9a5a2a' : n.type === 'silverpine' ? '#4a7a6a' : '#3e6a2a';
    g.strokeStyle = 'rgba(20,30,10,.7)'; g.lineWidth = 1; g.beginPath(); g.arc(px, py - 1, s * 0.48, 0, 7); g.fill(); g.stroke();
  });
  // buildings: roofs in their colours, inked
  buildings.forEach((b) => { if (onIsle(b.x0) !== isle) return; const col = (ROOFS[b.roof] || ROOFS.thatch)[1]; g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(X(b.x0) + 2, b.y0 * s + 2, (b.x1 - b.x0 + 1) * s, (b.y1 - b.y0 + 1) * s); g.fillStyle = col; g.fillRect(X(b.x0), b.y0 * s, (b.x1 - b.x0 + 1) * s, (b.y1 - b.y0 + 1) * s); g.strokeStyle = '#2a1a0a'; g.lineWidth = 1.2; g.strokeRect(X(b.x0), b.y0 * s, (b.x1 - b.x0 + 1) * s, (b.y1 - b.y0 + 1) * s); g.beginPath(); g.moveTo(X(b.x0), (b.y0 + (b.y1 - b.y0 + 1) / 2) * s); g.lineTo(X(b.x1 + 1), (b.y0 + (b.y1 - b.y0 + 1) / 2) * s); g.stroke(); });
  // paper grain and a darker, burnt edge
  for (let i = 0; i < W * H / 60; i++) { g.fillStyle = r() < 0.5 ? 'rgba(90,60,20,.06)' : 'rgba(255,240,200,.06)'; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.62); vg.addColorStop(0, 'rgba(90,60,20,0)'); vg.addColorStop(1, 'rgba(90,50,10,.45)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  // compass rose
  const cx = W - 34, cy = 34; g.save(); g.translate(cx, cy); g.fillStyle = 'rgba(255,245,220,.6)'; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.strokeStyle = '#5a3a1a'; g.lineWidth = 1; g.stroke();
  [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => { g.fillStyle = i === 0 ? '#8a2a1a' : '#5a3a1a'; g.beginPath(); g.moveTo(dx * 19, dy * 19); g.lineTo(dy * 4, -dx * 4); g.lineTo(-dy * 4, dx * 4); g.closePath(); g.fill(); });
  g.fillStyle = '#2a1a0a'; g.font = 'bold 10px Georgia, serif'; g.textAlign = 'center'; g.fillText('N', 0, -24 + 2); g.restore();
  return c;
}
function openWorldMap() {
  const isle = onIsle(player.x), R0 = isle ? ISLE_X0 : 0, R1 = isle ? MAP_W : WORLD_W, s = 12;
  const c = drawWorldChart(isle, s); c.className = 'wmap'; const g = c.getContext('2d');
  // place names in inked serif with a parchment halo
  g.font = 'bold italic 15px Georgia, serif'; g.textAlign = 'center'; g.lineJoin = 'round';
  const boxes = []; // nudge labels apart so neighbouring areas stay readable
  placeLabels().forEach((p) => {
    if (onIsle(p.x) !== isle) return; const w = g.measureText(p.name).width + 6; let x = clamp((p.x - R0 + 0.5) * s, w / 2 + 2, c.width - w / 2 - 2), y = clamp(p.y * s, 16, c.height - 6);
    for (let i = 0; i < 6 && boxes.some((b) => Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.y - y) < 18); i++) y += 18;
    boxes.push({ x, y, w }); g.lineWidth = 5; g.strokeStyle = 'rgba(240,226,190,.92)'; g.strokeText(p.name, x, y); g.fillStyle = '#3a2410'; g.fillText(p.name, x, y);
  });
  const used = new Set();
  mapPOIs(isle).forEach((p) => { used.add(p.k); mapIcon(g, p.k, (p.x - R0 + 0.5) * s, (p.y + 0.5) * s, 9); });
  const gt = goalTile(); if (gt && onIsle(gt.x) === isle) mapIcon(g, 'goal', (gt.x - R0 + 0.5) * s, (gt.y + 0.5) * s, 9);
  mapIcon(g, 'you', (player.x - R0 + 0.5) * s, (player.y + 0.5) * s, 9); used.add('you');
  c.onclick = (e) => { const r = c.getBoundingClientRect(); closeModal(); walkHere(R0 + Math.floor((e.clientX - r.left) / r.width * (R1 - R0)), Math.floor((e.clientY - r.top) / r.height * MAP_H)); };
  const body = document.createElement('div'); body.className = 'wm-wrap'; body.innerHTML = `<div class="hint">Tap anywhere to walk there. The orange ring is your current goal.${innerWidth < 900 ? ' Drag to look around.' : ''}</div>`;
  const sc = document.createElement('div'); sc.className = 'wm-scroll'; sc.appendChild(c); body.appendChild(sc);
  const leg = document.createElement('div'); leg.className = 'wm-legend';
  Object.keys(WM_ICONS).filter((k) => used.has(k)).forEach((k) => { const sp = document.createElement('span'), ic = document.createElement('canvas'); ic.width = ic.height = 36; const ig = ic.getContext('2d'); ig.scale(2, 2); mapIcon(ig, k, 9, 9, 8); sp.appendChild(ic); sp.appendChild(document.createTextNode(WM_ICONS[k])); leg.appendChild(sp); });
  body.appendChild(leg);
  showModal('map', isle ? '🗺️ Firstlight Isle' : '🗺️ Mireholt', body); $('modal').classList.add('wide');
  // on phones the chart is shown larger and scrolls; start with you in the middle
  requestAnimationFrame(() => { if (sc.scrollWidth > sc.clientWidth) sc.scrollLeft = (player.x - R0 + 0.5) / (R1 - R0) * sc.scrollWidth - sc.clientWidth / 2; if (sc.scrollHeight > sc.clientHeight) sc.scrollTop = (player.y + 0.5) / MAP_H * sc.scrollHeight - sc.clientHeight / 2; });
}
$('qMap').onclick = openWorldMap;
// Place names: drawn on the map over each area, and shown under the minimap for the area you're in.
let placeLabelCache = null;
function placeLabels() {
  if (placeLabelCache) return placeLabelCache;
  const out = [{ name: 'Brackenford', x: SPAWN.x, y: SPAWN.y - 4 }, { name: 'Firstlight Isle', x: ISLE_START.x, y: 21 }];
  PLACES.forEach((p) => { if (p.npc) { const n = npcs.find((q) => q.id === p.npc); if (n) out.push({ name: p.name, x: n.x, y: n.y + 1 }); return; } if (p.tile) { out.push({ name: p.name, x: p.tile.x, y: p.tile.y + 1 }); return; } if (!p.node) return; const ns = nodes.filter((n) => n.type === p.node); if (!ns.length) return; out.push({ name: p.name, x: Math.round(ns.reduce((a, n) => a + n.x, 0) / ns.length), y: Math.round(ns.reduce((a, n) => a + n.y, 0) / ns.length) - 2 }); });
  out.forEach((l) => { const b = buildings.find((q) => l.x >= q.x0 - 1 && l.x <= q.x1 + 1 && l.y >= q.y0 - 1 && l.y <= q.y1 + 1); if (b) l.y = b.y1 + 2; }); // never print a name across a roof
  return (placeLabelCache = out);
}
function placeHere() { let best = null, bd = 13; placeLabels().forEach((p) => { if (onIsle(p.x) !== onIsle(player.x)) return; const d = Math.hypot(p.x - player.x, p.y - player.y); if (d < bd) { bd = d; best = p; } }); return best; }
// Chat tabs: all lines, game messages only, or other players.
$('chat').insertAdjacentHTML('afterbegin', '<div class="cnote">Messages from other players show here when you play online.</div>');
document.querySelectorAll('#chattabs button').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); document.querySelectorAll('#chattabs button').forEach((x) => x.classList.toggle('on', x === b)); const c = $('chat'); c.classList.remove('f-game', 'f-say'); if (b.dataset.c !== 'all') c.classList.add('f-' + b.dataset.c); c.scrollTop = c.scrollHeight; }));
// Panel header close button; the body class lets the minimap step aside while the desktop panel is open.
$('phclose').onclick = () => $('side').classList.add('collapsed');
new MutationObserver(() => document.body.classList.toggle('panel-open', !$('side').classList.contains('collapsed'))).observe($('side'), { attributes: true, attributeFilter: ['class'] });
document.body.classList.toggle('panel-open', !$('side').classList.contains('collapsed'));
// ---------- quick travel ----------
function openTravel() {
  const body = document.createElement('div');
  body.innerHTML = '<div class="hint">Travel instantly to places you have visited. You can\'t travel while something is fighting you.</div>' + PLACES.map((p) => {
    const gated = p.quest && !questDone(p.quest), ok = !!player.seen[p.id] && !gated;
    return `<div class="trav ${ok ? '' : 'locked'}"><div><b>${esc(p.name)}</b><small>${ok ? '' : gated ? `🔒 Finish ${esc(QUESTS[p.quest].name)} · ` : '🔒 Visit once to unlock · '}${esc(p.sub)}</small></div>${ok ? `<button class="gbtn pri" data-go="${p.id}">Travel</button>` : `<button class="gbtn" data-walk="${p.id}">Walk there</button>`}</div>`;
  }).join('');
  body.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { const why = canTravel(b.dataset.go); if (why) { chat(why, '#ff8a7a'); return; } closeModal(); travel(b.dataset.go); }));
  body.querySelectorAll('[data-walk]').forEach((b) => (b.onclick = () => { const tl = placeTile(b.dataset.walk); if (tl) { closeModal(); moveTo(tl.x, tl.y); if (isCompact()) $('side').classList.add('collapsed'); } }));
  showModal('travel', 'Travel', body);
}
ui.travelled = (id) => { const p = PLACES.find((q) => q.id === id); ui.banner(p ? p.name : 'Travelled'); burst(player.px * TILE + 16, player.py * TILE + 16, '#8ad0ff', 20); };
$('qTravel').onclick = openTravel;
$('qEat').onclick = quickEat;
$('qResume').onclick = () => settings.lastAuto && startAuto(settings.lastAuto);
// ---------- weekly trial card (Combat tab) ----------
function trialCardHtml() {
  const wt = weeklyTrial(), tr = player.trial && player.trial.week === wt.week ? player.trial : { best: null, medal: 0, active: false }, B = TRIAL_BOSSES[wt.boss], R = TRIAL_RULES[wt.rule], M = MONSTERS[wt.boss];
  const left = Math.max(0, wt.endsAt - Date.now()), d = Math.floor(left / 864e5), h = Math.floor(left % 864e5 / 36e5);
  return `<div class="card trial"><span class="qstate ${tr.medal ? 's2' : 's1'}">${d}d ${h}h left</span><h4 style="margin:0 0 2px">🏆 Weekly trial: ${esc(M.name)}</h4>
    <div class="qj"><b>${esc(R.name)}:</b> ${esc(R.desc)} Level ${M.level} boss.</div>
    <div class="chips" style="margin:6px 0 0"><span class="chip">🥇 <b>${B.medals[2]}s</b></span><span class="chip">🥈 <b>${B.medals[1]}s</b></span><span class="chip">🥉 <b>${B.medals[0]}s</b></span></div>
    <div class="qj">Your best this week: <b>${tr.best !== null ? `${tr.best}s · ${MEDALS[tr.medal]}` : 'not tried yet'}</b>. Each new medal pays coins to your bank.</div>
    <div class="btnrow">${tr.active ? '<button class="gbtn pri" id="trWay">Show me the way</button><button class="gbtn" id="trCancel">Cancel</button>' : '<button class="gbtn pri" id="trGo">Begin trial</button>'}</div></div>`;
}
function bindTrialCard() {
  const way = () => { const m = nearestMonster(weeklyTrial().boss); if (m) { doGoal({ id: 'trial', target: tileOf(m) }); if (isCompact()) $('side').classList.add('collapsed'); } };
  if ($('trGo')) $('trGo').onclick = () => { beginTrial(); renderCombat(); way(); };
  if ($('trWay')) $('trWay').onclick = way;
  if ($('trCancel')) $('trCancel').onclick = () => { cancelTrial(); renderCombat(); };
}

// ---------- goal card and guide arrows (rules in goals.js) ----------
let goals = [], goalIdx = 0, goalKey = '', goalAt = 0;
function currentGoal() { return goals[Math.min(goalIdx, goals.length - 1)] || null; }
function goalTile() { const g = currentGoal(); return g && g.target && g.target.x !== undefined ? g.target : null; }
function updateGoal() {
  // Ben (2026-12-07): Cellbound is a sandbox, so there is no "what to do next" card. Only the Firstlight Isle guide uses it.
  goals = settings.goals === false ? [] : nextGoals().filter((g) => g.tutorial);
  const g = currentGoal(), el = $('goal');
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('hint', !!(g && g.target && g.target.tab === b.dataset.t)));
  const key = g ? [g.id, g.text, Math.round((g.progress || 0) * 50), goals.length, goalIdx].join('|') : '';
  if (key === goalKey) return updateTracker(); goalKey = key;
  if (!g) { el.style.display = 'none'; el.innerHTML = ''; return updateTracker(); }
  el.style.display = 'flex';
  el.innerHTML = `<div class="gi">${g.icon}</div><div class="gb"><div class="gt">${g.tutorial ? `<small>Getting started ${g.step}/${g.steps}</small>` : ''}${esc(g.text)}</div>${g.progress !== null ? `<div class="gp"><i style="width:${Math.round(g.progress * 100)}%"></i></div>` : ''}</div>`
    + (g.tutorial ? '<button class="gx" id="goalSkip" aria-label="Skip the guide">Skip</button>' : goals.length > 1 ? `<button class="gx" id="goalNext" aria-label="Next goal">${goalIdx + 1}/${goals.length} ›</button>` : '');
  el.querySelector('.gb').onclick = () => doGoal(g);
  el.querySelector('.gi').onclick = () => doGoal(g);
  if ($('goalNext')) $('goalNext').onclick = (e) => { e.stopPropagation(); goalIdx = (goalIdx + 1) % goals.length; goalKey = ''; updateGoal(); };
  if ($('goalSkip')) $('goalSkip').onclick = (e) => { e.stopPropagation(); skipTutorial(); goalKey = ''; updateGoal(); };
  updateTracker();
}
// Tapping the card does the goal: walk to (and use) its target, or open the right panel.
function doGoal(g) {
  const tg = g.target; if (!tg) return;
  if (tg.tab) return selectTab(tg.tab, true);
  if (tg.guide) return openGuide(tg.guide);
  const e = g.id === 'tut:walk' ? null : entityAt(tg.x, tg.y);
  if (e) targetEntity(e); else moveTo(tg.x, tg.y);
}
// A bouncing arrow over the goal's target; when it is off screen, an arrow at the edge points the way.
function goalArrow(x, y, toScreen, t, sw, sh) {
  if (x === undefined || settings.goals === false) return;
  const p = toScreen(x, y), m = 34, bob = settings.reducedMotion ? 0 : Math.sin(t / 220) * 5;
  ctx.save(); ctx.lineJoin = 'round';
  if (p.x > m && p.x < sw - m && p.y > m + 40 && p.y < sh - m) {
    ctx.translate(p.x, p.y - 10 + bob);
    ctx.fillStyle = '#ffd34a'; ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-11, -13); ctx.lineTo(-4, -13); ctx.lineTo(-4, -26); ctx.lineTo(4, -26); ctx.lineTo(4, -13); ctx.lineTo(11, -13); ctx.closePath(); ctx.stroke(); ctx.fill();
  } else {
    // keep clear of the top bar and, on phones, the chat strip at the bottom
    const top = 60, bottom = isCompact() ? 80 : 150, cx = sw / 2, cy = (top + sh - bottom) / 2, a = Math.atan2(p.y - cy, p.x - cx), k = Math.min(Math.abs((sw / 2 - m) / Math.cos(a)), Math.abs(((sh - bottom - top) / 2 - 14) / Math.sin(a)));
    ctx.translate(cx + Math.cos(a) * k, cy + Math.sin(a) * k); ctx.rotate(a);
    ctx.globalAlpha = 0.85 + Math.sin(t / 220) * 0.15;
    ctx.fillStyle = '#ffd34a'; ctx.strokeStyle = '#1a1208'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-8, -11); ctx.lineTo(-3, 0); ctx.lineTo(-8, 11); ctx.closePath(); ctx.stroke(); ctx.fill();
  }
  ctx.restore();
}

// ---------- main loop ----------
let lastTickTime = performance.now();
function frame(t) {
  const dt = Math.min(0.1, (t - lastTime) / 1000); lastTime = t;
  if (t - lastTickTime > 15000) { const missed = t - lastTickTime; lastTickTime = t; if (player.auto) showAway(simulateAway(missed)); }
  while (t - lastTickTime >= TICK_MS) { lastTickTime += TICK_MS; gameTick(); }
  stepPlayer(dt);
  monsters.forEach((m) => { const k = Math.min(1, dt / 0.35); m.px += (m.x - m.px) * k; m.py += (m.y - m.py) * k; if (Math.abs(m.x - m.px) < 0.01) m.px = m.x; if (Math.abs(m.y - m.py) < 0.01) m.py = m.y; });
  if (dirty.inv) renderInv();
  if (dirty.skills) { renderSkills(); updateOrbs(); }
  if (dirty.equip) { renderEquip(); renderSkills(); }
  if (dirty.quests) renderQuests();
  if (selectedTab === 'combat' && combatSignature() !== combatSig) renderCombat();
  if (dirty.auto && selectedTab === 'auto') renderAuto();
  updateAutoBar();
  updateStatus();
  if (t - goalAt > 400) { goalAt = t; updateGoal(); hudTick(t); }
  render(t);
  requestAnimationFrame(frame);
}
let statusHtml = '';
function updateStatus() {
  let h = ''; const c = player.combat, a = player.action;
  const onlineNode = typeof mireholtNet !== 'undefined' && mireholtNet.on && mireholtNet.gatherNode;
  if (onlineNode) {
    const d = NODES[onlineNode.type];
    h = `${{ woodcutting: 'Chopping', mining: 'Mining', fishing: 'Fishing' }[d.skill]} <span class="hn">${esc(d.name)}</span>`;
  } else if (c && !c.dead) h = `Fighting <span class="hn">${esc(c.def.name)}</span><span class="tb"><i style="width:${Math.round(100 * c.hp / c.def.hp)}%"></i></span>`;
  else if (a && a.type === 'gather') h = `${{ woodcutting: 'Chopping', mining: 'Mining', fishing: 'Fishing' }[NODES[a.node.type].skill]} <span class="hn">${NODES[a.node.type].name}</span>`;
  else if (a && a.type === 'craft') h = `${{ cook: 'Cooking', smelt: 'Smelting', smith: 'Smithing' }[a.mode]} <span class="hn">${ITEMS[a.r.out].name}</span>`;
  if (typeof atVigil === 'function' && atVigil(player.x, player.y)) { const v = player.vigil || { slain: {} }; h = `🕯️ Vigil ${SISTERS.map((k) => `<span style="opacity:${v.slain[k] ? 1 : 0.45}">${v.slain[k] ? '✓' : '○'} ${MONSTERS[k].name.split(' ')[0]}</span>`).join(' ')}${h ? ' · ' + h : ''}`; }
  if (typeof trialFighting === 'function' && trialFighting()) h = `🏆 <b>${Math.floor((tick - player.trial.start) * TICK_MS / 1000)}s</b>${h ? ' · ' + h : ' Trial'}`;
  if (h !== statusHtml) { statusHtml = h; const el = $('status'); el.innerHTML = h; el.style.display = h ? 'block' : 'none'; }
}
function updateOrbs() { $('hpfill').style.width = (100 * player.hp / maxHp()) + '%'; $('hptext').innerHTML = `${player.hp} / ${maxHp()} <small>tap to eat</small>`; }

function init() {
  if (IS_DEV) { const b = document.createElement('div'); b.id = 'devbadge'; b.textContent = `DEV ${GAME_VERSION}`; b.style.cssText = 'position:fixed;left:50%;top:3px;transform:translateX(-50%);z-index:50;font:600 10px sans-serif;color:#ffd34a;background:rgba(0,0,0,.55);padding:2px 6px;border-radius:4px;pointer-events:none'; document.body.appendChild(b); }
  genMap(); buildEdges(); resize();
  const returning = load();
  renderInv(); renderSkills(); renderQuests(); renderEquip(); renderCombat(); renderSettings(); renderAuto(); updateOrbs(); selectTab('auto');
  if (isCompact()) $('side').classList.add('collapsed');
  if (returning) { chat('Welcome back to Mireholt.', '#ffd34a'); if (player.auto) showAway(simulateAway(awayMs)); }
  else {
    chat('Welcome to Mireholt! Your boat has landed on Firstlight Isle, where every new adventurer learns the ropes.', '#ffd34a');
    chat('Tap or click to walk. Tap people, trees, rocks and creatures to use them. Press and hold (or right-click) for more options.', '#e8e0c8');
    chat('Follow the card at the top: Warden Elsabet is waiting by the landing.', '#e8e0c8');
  }
  window.addEventListener('beforeunload', save);
  if (settings.view3d) setView3D(true);
  lastTickTime = performance.now(); requestAnimationFrame(frame);
}
init();
