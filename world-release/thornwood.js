// The Thornwood (v0.18): the south-west corner of the old forest, and Tamsin's quest "The Thornwood Hunt".
// DOM-free (built into the server engine). Adds Corin's camp, briar boars and the boss Old Gnarltusk.
// Trees and rocks already there are kept, so the original world (and its tests) stay the same.
'use strict';
const THORNWOOD = { x0: 2, y0: 31, x1: 18, y1: 45, camp: { x: 10, y: 38 }, den: { x: 6, y: 43 } };
const inThornwood = (x, y) => x >= THORNWOOD.x0 && x <= THORNWOOD.x1 && y >= THORNWOOD.y0 && y <= THORNWOOD.y1;

// Nearest walkable tile with nothing on it, searching outwards in rings (deterministic).
function thornFree(cx, cy, ok = () => true) {
  for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = cx + dx, y = cy + dy;
    if (inThornwood(x, y) && walkable(x, y) && !blockers[y * MAP_W + x] && !monsterAt(x, y) && ok(x, y)) return { x, y };
  }
  return null;
}
function genThornwood({ addNpc }) {
  const r = mulberry32(4711); // own stream: nothing else in the world moves
  const camp = thornFree(THORNWOOD.camp.x, THORNWOOD.camp.y);
  addNpc('corin', 'Corin', camp.x, camp.y, '#5a6a3a', '#3a2a1a');
  // v0.20: a proper hunters' camp in a small clearing (two tents, a fire with log seats, a drying rack and stores),
  // sized to match the rest of the world. Only trees inside the clearing are felled.
  for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if (cheb(n.x, n.y, camp.x, camp.y) <= 2 && NODES[n.type].skill === 'woodcutting') { blockers[n.y * MAP_W + n.x] = 0; nodes.splice(i, 1); } }
  [[1, 0, 'campfire', 1], [-2, -2, 'tent', 1], [2, -2, 'tent', 1], [1, 1, 'log'], [2, 0, 'log'], [-2, 1, 'table', 1], [-2, 2, 'crate', 1], [-1, 2, 'barrel', 1], [0, -2, 'lantern']].forEach(([dx, dy, type, block]) => {
    const x = camp.x + dx, y = camp.y + dy; if (walkable(x, y) && !blockers[y * MAP_W + x] && !props.some((p) => p.x === x && p.y === y)) { props.push({ type, x, y }); if (block) blockers[y * MAP_W + x] = 1; }
  });
  const den = thornFree(THORNWOOD.den.x, THORNWOOD.den.y, (x, y) => cheb(x, y, camp.x, camp.y) > 4);
  addMonster('gnarltusk', den.x, den.y);
  [[5, 41], [8, 44], [12, 42]].forEach(([x, y]) => { if (walkable(x, y) && !blockers[y * MAP_W + x]) props.push({ type: 'mushrooms', x, y }); });
  let c = 0, g = 0;
  while (c < 7 && g++ < 600) {
    const x = THORNWOOD.x0 + 1 + Math.floor(r() * (THORNWOOD.x1 - THORNWOOD.x0 - 1)), y = THORNWOOD.y0 + Math.floor(r() * (THORNWOOD.y1 - THORNWOOD.y0 + 1));
    if (walkable(x, y) && !blockers[y * MAP_W + x] && !monsterAt(x, y) && cheb(x, y, camp.x, camp.y) > 3 && cheb(x, y, den.x, den.y) > 2) { addMonster('briar_boar', x, y); c++; }
  }
}

// ---------- Old Gnarltusk ----------
// Telegraphed gore where you stand (and the tile behind you when he's hurt), a stomp around himself,
// and once, at half health, he bellows and two briar boars come running.
function gnarlTick(m) {
  const hurt = m.hp < m.def.hp / 2;
  if (m.special % 5 === 0) {
    const tiles = [[player.x, player.y]];
    if (hurt) { const dx = Math.sign(player.x - m.x), dy = Math.sign(player.y - m.y); tiles.push([player.x + dx, player.y + dy]); }
    hazards.push({ tiles, at: tick + 3, dmg: [5, 9], color: '200,140,80', src: m, element: 'crush' }); m.windupAt = now();
    chat('Old Gnarltusk lowers his head and paws the ground. Move!', '#e0b07a');
  }
  if (m.special % 8 === 4) {
    const tiles = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tiles.push([m.x + dx, m.y + dy]);
    hazards.push({ tiles, at: tick + 3, dmg: [4, 8], color: '160,120,70', src: m, element: 'crush' }); m.windupAt = now();
    chat('Gnarltusk rears up to stomp. Get clear!', '#e0b07a');
  }
  if (!m.summoned && hurt) {
    m.summoned = true; chat('Gnarltusk bellows, and boars crash through the thorns!', '#ff8a7a');
    [[-2, 0], [2, 0]].forEach(([dx, dy]) => { const x = m.x + dx, y = m.y + dy; if (walkable(x, y) && !monsterAt(x, y)) { const b = addMonster('briar_boar', x, y, true); b.target = true; } });
  }
}

// ---------- The Thornwood Hunt ----------
// The quest itself is pure data: QUEST_SCRIPTS.thornwood in questkit.js.
