// Cellbound — the Cinder Crown (v0.16): a boss fight for combat levels 35 to 45. DOM-free: browser, tests and server.
//
// In southern Embervale a ring of standing stones surrounds a patch of scorched ground, with an ember brazier at its
// head. Light the brazier and Varkh, the Cinder-Thane, climbs out of the ash. He stays inside the ring; nothing else
// wanders in. Step well outside the ring and he sinks back into the embers.
//   Cinder rain: burning ash lands on and around you (move!).
//   Searing ring: the ground right around him flares; step back out of reach.
//   At 60% and 30% health he calls two cinder imps; below 30% he is enraged and swings faster.
// Each kill can drop a piece of the Cinderforged set (1 in 6, never one you already own) and, rarely, the Kindle pet.
'use strict';

const CROWN = { x0: 72, y0: 43, x1: 76, y1: 46 };
const inCrown = (x, y) => x >= CROWN.x0 && x <= CROWN.x1 && y >= CROWN.y0 && y <= CROWN.y1;
const nearCrown = (x, y) => x >= CROWN.x0 - 2 && x <= CROWN.x1 + 2 && y >= CROWN.y0 - 2 && y <= CROWN.y1 + 1;
const BRAZIER_AT = { x: 74, y: 42 };

// Called at the end of genMap: clear the ring, the brazier, standing stones and lanterns around it.
function genCrown({ addObj }) {
  for (let y = CROWN.y0; y <= CROWN.y1; y++) for (let x = CROWN.x0; x <= CROWN.x1; x++) if (!nodes.some((n) => n.x === x && n.y === y)) setT(x, y, T.ASH);
  for (let i = props.length - 1; i >= 0; i--) if (nearCrown(props[i].x, props[i].y)) props.splice(i, 1);
  monsters.forEach((m) => {
    if (!inCrown(m.sx, m.sy)) return;
    for (let k = 0; k < 300; k++) { const x = 64 + (k * 7) % 16, y = 28 + (k * 5) % 12; if (walkable(x, y) && tileAt(x, y) === T.ASH && !inCrown(x, y) && !monsters.some((o) => o.sx === x && o.sy === y)) { Object.assign(m, { sx: x, sy: y, x, y, px: x, py: y }); return; } }
  });
  addObj('brazier', 'Ember brazier', BRAZIER_AT.x, BRAZIER_AT.y, 'Light');
  [[71, 44], [77, 43], [77, 45], [71, 45], [73, 42], [75, 42]].forEach(([x, y]) => { if (!nodes.some((n) => n.x === x && n.y === y) && !objects.some((o) => o.x === x && o.y === y)) props.push({ type: 'stone', x, y }); });
}

const varkh = () => monsters.find((m) => !m.dead && m.type === 'varkh');
const imps = () => monsters.filter((m) => !m.dead && m.type === 'cinder_imp');
function crownSpawn(type, at) {
  const spots = []; for (let y = CROWN.y0; y <= CROWN.y1; y++) for (let x = CROWN.x0; x <= CROWN.x1; x++) if (walkable(x, y) && !monsterAt(x, y) && !(x === player.x && y === player.y)) spots.push([x, y]);
  spots.sort((a, b) => cheb(a[0], a[1], at.x, at.y) - cheb(b[0], b[1], at.x, at.y));
  if (!spots.length) return null;
  const m = addMonster(type, spots[0][0], spots[0][1], true); m.target = true; return m;
}
function lightBrazier(o) {
  if (varkh()) { chat('Varkh is already here!', '#ff8a7a'); return false; }
  const m = crownSpawn('varkh', { x: 74, y: 45 }); if (!m) { chat('Something is in the way.', '#ff8a7a'); return false; }
  o.litAt = now(); m.calls = 0; player.crownAway = 0;
  chat('The brazier roars. Varkh, the Cinder-Thane, climbs out of the ash!', '#ff9a4a'); banner('Varkh rises!');
  if (combatLevel() < 35) chat('Varkh is a hard fight. Combat level 38 or more, good armour and lots of food is a safer start.', '#ff8a7a');
  dirty.quests = true; return true;
}
function varkhTick(m) {
  const enraged = m.hp < m.def.hp * 0.3;
  if (enraged && !m.enraged) { m.enraged = true; m.def = Object.assign({}, m.def, { speed: 4 }); chat('Varkh\'s crown blazes white. He is enraged!', '#ffe08a'); }
  if (m.special % (enraged ? 5 : 6) === 0) {
    const tiles = [[player.x, player.y]]; for (let i = 0; i < 3; i++) { const [dx, dy] = DIRS[ri(0, 7)]; tiles.push([player.x + dx, player.y + dy]); }
    hazards.push({ tiles, at: tick + 3, dmg: [6, 11], color: '255,120,40', src: m, element: 'fire' }); m.windupAt = now();
    chat('Burning ash falls from the sky — move!', '#ff9a4a');
  }
  if (m.special % 9 === 4) {
    const tiles = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tiles.push([m.x + dx, m.y + dy]);
    hazards.push({ tiles, at: tick + 3, dmg: [8, 14], color: '255,200,80', src: m, element: 'fire' }); m.windupAt = now();
    chat('The ground around Varkh starts to glow — step back!', '#ffd08a');
  }
  const calls = (m.hp < m.def.hp * 0.6 ? 1 : 0) + (m.hp < m.def.hp * 0.3 ? 1 : 0);
  while ((m.calls || 0) < calls) { m.calls = (m.calls || 0) + 1; crownSpawn('cinder_imp', m); crownSpawn('cinder_imp', m); chat('Varkh calls his cinder imps!', '#ff8a7a'); }
}
// Leaving the ring for a few moments ends the fight; Varkh and his imps sink back into the ash at full health.
function crownTick() {
  const v = varkh(); if (!v) { player.crownAway = 0; return; }
  if (nearCrown(player.x, player.y) && !player.dead) { player.crownAway = 0; return; }
  if (++player.crownAway < 5) return;
  [v, ...imps()].forEach((m) => { m.dead = true; monsters.splice(monsters.indexOf(m), 1); });
  hazards.length = 0; player.crownAway = 0; if (player.combat && player.combat.type === 'varkh') player.combat = null;
  chat('Varkh sinks back into the embers.', '#c8c0a8'); dirty.quests = true;
}
// The Cinderforged set (Kindleburst): every fifth hit you land bursts, scorching every foe next to you.
function kindleburst(m) {
  if (typeof setActive !== 'function' || !SETS.cinderforged || !setActive('cinderforged')) return;
  player.emberHits = (player.emberHits || 0) + 1; if (player.emberHits % 5) return;
  monsters.filter((o) => !o.dead && cheb(o.x, o.y, player.x, player.y) <= Math.max(1, Math.ceil(o.def.size || 1) - 0)).forEach((o) => {
    const d = Math.min(o.hp, ri(3, 6)); if (d <= 0) return; o.hp -= d; splat(o.x, o.y, d, false, false, 'crit'); if (!o.target) o.target = true; if (o.hp <= 0 && o !== m) killMonster(o);
  });
  chat('Kindleburst!', '#ff9a4a');
}
