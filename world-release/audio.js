// Cellbound — music and skilling sounds. Browser only (never part of the server engine).
// Everything is synthesised with WebAudio: no audio files to download, nothing to license.
// Each area has its own little generative theme (key, mode, tempo, instruments). Themes cross-fade as you walk.
// Skilling sounds play when an action succeeds (a log, an ore, a catch, a bar), so they double as feedback.
'use strict';

const MUSIC_AREAS = {
  // root (MIDI), scale steps, chord degrees per bar, beats per minute, melody density, filter brightness, label
  town: { root: 62, scale: [0, 2, 4, 7, 9], chords: [0, 3, 4, 0], bpm: 84, dens: 0.55, bright: 2600, lead: 'triangle', name: 'Hearth and Cobble' },
  wild: { root: 55, scale: [0, 2, 4, 5, 7, 9, 10], chords: [0, 6, 3, 0], bpm: 74, dens: 0.4, bright: 2200, lead: 'sine', name: 'Open Fields' },
  isle: { root: 65, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 1, 4, 0], bpm: 80, dens: 0.5, bright: 3000, lead: 'triangle', name: 'Firstlight' },
  mire: { root: 57, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 3, 6, 4], bpm: 60, dens: 0.3, bright: 1300, lead: 'sine', name: 'Mire Breath' },
  ember: { root: 52, scale: [0, 1, 3, 5, 7, 8, 10], chords: [0, 1, 5, 0], bpm: 68, dens: 0.35, bright: 1600, lead: 'sawtooth', name: 'Ash Wind' },
  cave: { root: 49, scale: [0, 3, 5, 7, 10], chords: [0, 2, 0, 3], bpm: 54, dens: 0.22, bright: 1100, lead: 'sine', name: 'Hollow Deep' },
  boss: { root: 50, scale: [0, 1, 4, 5, 7, 8, 11], chords: [0, 5, 1, 0], bpm: 118, dens: 0.7, bright: 2400, lead: 'sawtooth', name: 'Steel and Cinder', drums: true },
};
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// What theme fits where you stand: a boss fight wins, then the island, caves, the mire, the ashlands, towns, the wild.
function musicArea() {
  if (!player) return 'wild';
  const x = Math.round(player.px), y = Math.round(player.py);
  if (monsters.some((m) => !m.dead && m.def.boss && cheb(m.x, m.y, x, y) <= 9 && (m.target || player.combat === m))) return 'boss';
  if (onIsle(x)) return 'isle';
  const count = { cave: 0, mire: 0, ember: 0, town: 0 };
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const t = tileAt(x + dx, y + dy);
    if (t === T.CAVE) count.cave++; else if (t === T.BOG || t === T.MUD) count.mire++; else if (t === T.ASH) count.ember++; else if (t === T.COBBLE || t === T.FLOOR) count.town++;
  }
  if (count.cave > 12) return 'cave';
  if (count.mire > 14) return 'mire';
  if (count.ember > 14) return 'ember';
  if (count.town > 6 || buildings.some((b) => x >= b.x0 - 3 && x <= b.x1 + 3 && y >= b.y0 - 3 && y <= b.y1 + 3)) return 'town';
  return 'wild';
}

const music = { ctx: null, out: null, sfx: null, area: null, want: null, nextAt: 0, step: 0, prev: 0, fading: 0, timer: null, rng: mulberry32(7) };
// The one AudioContext, made on the first tap or key press (browsers block sound before that).
function audioReady() {
  if (!music.ctx) {
    try { music.ctx = audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    const c = music.ctx;
    music.out = c.createGain(); music.out.gain.value = 0;
    const delay = c.createDelay(1), fb = c.createGain(), wet = c.createGain(); delay.delayTime.value = 0.36; fb.gain.value = 0.28; wet.gain.value = 0.22;
    music.out.connect(c.destination); music.out.connect(delay); delay.connect(fb).connect(delay); delay.connect(wet).connect(c.destination);
    music.sfx = c.createGain(); music.sfx.connect(c.destination);
  }
  if (music.ctx.state === 'suspended' && !document.hidden) music.ctx.resume().catch(() => {});
  music.sfx.gain.value = settings.sound ? (settings.sfxVol ?? 0.8) : 0;
  return music.ctx;
}
const musicVol = () => (settings.music === false ? 0 : (settings.musicVol ?? 0.45) * 0.6);

// One note: an oscillator through a low-pass filter with a soft attack and release.
function tone(type, freq, at, len, vol, cutoff, attack = 0.02) {
  const c = music.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
  o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.setTargetAtTime(0.0001, at + Math.max(attack, len * 0.6), len * 0.35);
  o.connect(f).connect(g).connect(music.out); o.start(at); o.stop(at + len * 2 + 0.2);
}
function drum(at, kind) {
  const c = music.ctx, o = c.createOscillator(), g = c.createGain();
  if (kind === 'kick') { o.frequency.setValueAtTime(120, at); o.frequency.exponentialRampToValueAtTime(42, at + 0.14); g.gain.setValueAtTime(0.5, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.22); }
  else { o.type = 'square'; o.frequency.setValueAtTime(190, at); g.gain.setValueAtTime(0.06, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.06); }
  o.connect(g).connect(music.out); o.start(at); o.stop(at + 0.3);
}
// Schedules a little ahead of time so the music never stutters when the game is busy.
function musicPump() {
  if (!music.ctx || music.ctx.state !== 'running') return;
  const c = music.ctx, nowT = c.currentTime, target = musicVol();
  const want = target > 0 ? musicArea() : null;
  if (want !== music.area) { // fade out, swap theme, fade in
    if (!music.fading) { music.fading = nowT + 1.2; music.out.gain.setTargetAtTime(0.0001, nowT, 0.35); }
    if (nowT < music.fading) return;
    music.fading = 0; music.area = want; music.step = 0; music.nextAt = nowT + 0.1;
    if (!want) return;
    music.out.gain.setTargetAtTime(target, nowT + 0.1, 0.8);
  } else if (want) music.out.gain.setTargetAtTime(target, nowT, 0.3);
  if (!want) return;
  const A = MUSIC_AREAS[want], beat = 60 / A.bpm, eighth = beat / 2, night = typeof skyState === 'function' && settings.sky !== false && skyState().light < 0.2;
  const cutoff = A.bright * (night ? 0.7 : 1), deg = (d) => A.root + A.scale[((d % A.scale.length) + A.scale.length) % A.scale.length] + 12 * Math.floor(d / A.scale.length);
  while (music.nextAt < nowT + 0.5) {
    const at = music.nextAt, s = music.step, bar = Math.floor(s / 8) % A.chords.length, ch = A.chords[bar], r = music.rng;
    if (s % 8 === 0) { // pad chord and bass at the start of each bar
      [0, 2, 4].forEach((k) => tone('triangle', midiHz(deg(ch + k) - 12), at, beat * 4, 0.05, cutoff * 0.6, 0.6));
      tone('sine', midiHz(deg(ch) - 24), at, beat * 2, 0.14, 500, 0.03);
    }
    if (s % 8 === 4) tone('sine', midiHz(deg(ch + (r() < 0.5 ? 4 : 0)) - 24), at, beat * 1.5, 0.1, 500, 0.03);
    if (r() < A.dens * (s % 2 ? 0.6 : 1)) { // melody: a gentle random walk that leans towards the chord
      music.prev = clamp(music.prev + [-2, -1, -1, 0, 1, 1, 2][Math.floor(r() * 7)], -2, 9);
      if (s % 8 === 0 && r() < 0.6) music.prev = ch + [0, 2, 4][Math.floor(r() * 3)];
      tone(A.lead, midiHz(deg(music.prev) + 12), at, eighth * (r() < 0.3 ? 3 : 1.6), A.lead === 'sawtooth' ? 0.035 : 0.07, cutoff);
    }
    if (A.drums) { if (s % 4 === 0) drum(at, 'kick'); if (s % 4 === 2) drum(at, 'tick'); }
    music.nextAt += eighth; music.step++;
  }
}

// ---------- skilling and world sounds ----------
// A short synthesised sound: a pitch sweep, optionally with a burst of noise (splashes, sizzles, scrapes).
function blip(kind) {
  if (!settings.sound || !audioReady() || music.ctx.state !== 'running') return;
  const c = music.ctx, t0 = c.currentTime;
  const P = {
    chop: [['triangle', 220, 120, 0.22, 0.09], ['noise', 1800, 0.08, 0.05]],
    mine: [['square', 1500, 1300, 0.07, 0.07], ['triangle', 2400, 2200, 0.05, 0.16]],
    fish: [['noise', 900, 0.12, 0.22], ['sine', 500, 900, 0.05, 0.12]],
    cook: [['noise', 4000, 0.06, 0.35]],
    smith: [['square', 900, 860, 0.08, 0.05], ['triangle', 1800, 1750, 0.06, 0.4]],
    eat: [['noise', 1200, 0.07, 0.06], ['noise', 1200, 0.07, 0.06, 0.12]],
    coins: [['triangle', 1600, 1600, 0.06, 0.06], ['triangle', 2100, 2100, 0.06, 0.08, 0.06]],
    pickup: [['sine', 520, 780, 0.08, 0.1]],
    equip: [['square', 300, 240, 0.05, 0.06], ['noise', 2500, 0.04, 0.05]],
    click: [['sine', 700, 600, 0.03, 0.04]],
  }[kind];
  if (!P) return;
  P.forEach((p) => {
    const delay = (p[0] === 'noise' ? p[4] : p[5]) || 0, at = t0 + delay, g = c.createGain();
    if (p[0] === 'noise') {
      const len = p[3], buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = c.createBufferSource(), f = c.createBiquadFilter(); src.buffer = buf; f.type = 'bandpass'; f.frequency.value = p[1]; f.Q.value = 0.9;
      g.gain.setValueAtTime(p[2], at); src.connect(f).connect(g).connect(music.sfx); src.start(at);
    } else {
      const o = c.createOscillator(); o.type = p[0]; o.frequency.setValueAtTime(p[1], at); o.frequency.exponentialRampToValueAtTime(p[2], at + p[4]);
      g.gain.setValueAtTime(p[3], at); g.gain.exponentialRampToValueAtTime(0.0001, at + p[4]); o.connect(g).connect(music.sfx); o.start(at); o.stop(at + p[4] + 0.05);
    }
  });
}
// A short rising fanfare for a new level; a fuller one for quests and boss chests.
function fanfare(big) {
  if (!settings.sound || !audioReady() || music.ctx.state !== 'running') return;
  const c = music.ctx, t0 = c.currentTime + 0.02, notes = big ? [60, 64, 67, 72, 76, 79, 84] : [67, 71, 74, 79];
  notes.forEach((m, i) => {
    const at = t0 + i * (big ? 0.11 : 0.09), o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = midiHz(m);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.11, at + 0.02); g.gain.setTargetAtTime(0.0001, at + 0.12, i === notes.length - 1 ? 0.35 : 0.08);
    o.connect(g).connect(music.sfx); o.start(at); o.stop(at + 1.6);
  });
  if (music.out && musicVol() > 0) { const t = c.currentTime; music.out.gain.cancelScheduledValues(t); music.out.gain.setTargetAtTime(musicVol() * 0.3, t, 0.05); music.out.gain.setTargetAtTime(musicVol(), t + 1.4, 0.5); } // duck the music under it
}

// Hook the rules (these are globals, so wrapping them here leaves core.js untouched).
const SKILL_SOUND = { woodcutting: 'chop', mining: 'mine', fishing: 'fish', cooking: 'cook', smithing: 'smith' };
(function hookSounds() {
  const _addXp = addXp;
  addXp = function (skill, amt, quiet) { if (!quiet && SKILL_SOUND[skill]) blip(SKILL_SOUND[skill]); return _addXp.apply(this, arguments); };
  const _lvl = ui.levelUp; ui.levelUp = function () { fanfare(false); return _lvl.apply(this, arguments); };
  const _qr = questReward; questReward = function () { fanfare(true); return _qr.apply(this, arguments); };
  const _eat = eat; eat = function (i) { const had = player.inv[i]; const r = _eat.apply(this, arguments); if (had && !player.inv[i]) blip('eat'); return r; };
  const _eq = equipItem; equipItem = function () { blip('equip'); return _eq.apply(this, arguments); };
  const _buy = buy; buy = function () { blip('coins'); return _buy.apply(this, arguments); };
  const _sell = sell; sell = function () { blip('coins'); return _sell.apply(this, arguments); };
  const _int = interact; interact = function (e) { if (e && e.kind === 'ground') { const n = groundItems.length; const r = _int.apply(this, arguments); if (groundItems.length < n) blip(e.id === 'coins' ? 'coins' : 'pickup'); return r; } return _int.apply(this, arguments); };
  if (typeof openReliquary === 'function') { const _or = openReliquary; openReliquary = function () { fanfare(true); return _or.apply(this, arguments); }; }
  if (typeof openClueCasket === 'function') { const _oc = openClueCasket; openClueCasket = function () { fanfare(true); return _oc.apply(this, arguments); }; }
})();

// Start on the first tap or key press; pause when the tab is hidden.
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => { if (settings.sound || settings.music !== false) audioReady(); }, { passive: true }));
document.addEventListener('visibilitychange', () => { if (!music.ctx) return; if (document.hidden) music.ctx.suspend(); else music.ctx.resume().catch(() => {}); });
music.timer = setInterval(musicPump, 120);
const musicNow = () => (music.area && MUSIC_AREAS[music.area] ? MUSIC_AREAS[music.area].name : null);
function sfxDest() { audioReady(); return music.sfx || audioCtx.destination; }
