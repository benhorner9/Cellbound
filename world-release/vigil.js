// Cellbound — the Vigil Sisters (v0.13). DOM-free: runs in the browser, in tests and on the server.
//
// Vigil Glade lies south of Brackenford behind a ring of hedges. Three shrines stand inside, one per sister.
// Light a shrine to wake its sister; lay all three to rest in one vigil and the reliquary in the middle opens.
// Leaving the glade or being defeated ends the vigil (the sisters you beat stay beaten only until then).
//   Maren the Thornblade (melee): briar rings around her; raises her guard when hurt (your hits are halved).
//   Sable the Farshot (ranged): shoots from 5 tiles, arrow volleys where you stand, vaults away when you close in.
//   Isolde the Hexweaver (magic): hexes hit through half your armour; at 75% and 40% health she weaves two
//   hexmotes that heal her until they are struck down.
// Each sister can drop a piece of her melee set (1 in 8 per kill, never a piece you already own).
'use strict';

const GLADE = { x0: 25, y0: 41, x1: 41, y1: 46, door: { x: 33, y: 40 } };
const inGlade = (x, y) => x >= GLADE.x0 && x <= GLADE.x1 && y >= GLADE.y0 && y <= GLADE.y1;
const atVigil = (x, y) => inGlade(x, y) || (x === GLADE.door.x && y === GLADE.door.y); // the gateway still counts as inside
const SHRINE_AT = { maren: { x: 27, y: 43 }, sable: { x: 39, y: 43 }, isolde: { x: 33, y: 46 } };
const RELIQUARY_AT = { x: 33, y: 44 };

// Called at the end of genMap: hedge ring, paths, shrines, reliquary and the keeper outside the gate.
function genGlade({ addObj, addNpc }) {
  for (let y = GLADE.y0 - 1; y <= GLADE.y1 + 1; y++) for (let x = GLADE.x0 - 1; x <= GLADE.x1 + 1; x++) {
    const edge = x === GLADE.x0 - 1 || x === GLADE.x1 + 1 || y === GLADE.y0 - 1 || y === GLADE.y1 + 1;
    if (edge) setT(x, y, T.HEDGE); else { setT(x, y, T.GRASS); blockers[y * MAP_W + x] = 0; }
  }
  setT(GLADE.door.x, GLADE.door.y, T.PATH);
  for (let y = GLADE.y0; y <= 45; y++) setT(33, y, T.PATH);
  for (let x = 28; x <= 38; x++) setT(x, 43, T.PATH);
  // nothing else lives in the glade: move wandering creatures out, drop props on the new hedges
  const out = (x, y) => !inGlade(x, y) && !(x >= GLADE.x0 - 1 && x <= GLADE.x1 + 1 && y >= GLADE.y0 - 1);
  monsters.forEach((m) => {
    if (out(m.sx, m.sy)) return;
    for (let k = 0; k < 200; k++) { const nx = 23 + (k * 7) % 10, ny = 30 + (k * 3) % 8; if (walkable(nx, ny) && !monsters.some((o) => o.sx === nx && o.sy === ny)) { Object.assign(m, { sx: nx, sy: ny, x: nx, y: ny, px: nx, py: ny }); return; } }
  });
  for (let i = props.length - 1; i >= 0; i--) { const p = props[i]; if (tileAt(p.x, p.y) === T.HEDGE || tileAt(p.x, p.y) === T.PATH || (inGlade(p.x, p.y) && p.type === 'log')) props.splice(i, 1); }
  for (let i = nodes.length - 1; i >= 0; i--) if (!out(nodes[i].x, nodes[i].y)) { blockers[nodes[i].y * MAP_W + nodes[i].x] = 0; nodes.splice(i, 1); }
  SISTERS.forEach((s) => { const at = SHRINE_AT[s]; addObj('shrine', `${MONSTERS[s].name.split(' ')[0]}'s shrine`, at.x, at.y, 'Wake'); objects[objects.length - 1].sister = s; });
  addObj('reliquary', 'Vigil reliquary', RELIQUARY_AT.x, RELIQUARY_AT.y, 'Open');
  addNpc('keeper', 'Keeper Brisk', 31, 39, '#4a4a6a', '#d8d8d8');
  [[26, 41], [40, 41], [26, 46], [40, 46], [32, 41], [34, 41]].forEach(([x, y]) => props.push({ type: 'lantern', x, y }));
  [[29, 45], [37, 45], [30, 42], [36, 42]].forEach(([x, y]) => props.push({ type: 'flowers', x, y }));
}

// ---------- the vigil ----------
function vigilState() { return player.vigil || (player.vigil = { slain: {}, active: null }); }
const vigilSister = () => monsters.find((m) => !m.dead && SISTERS.includes(m.type));
const hexmotes = () => monsters.filter((m) => !m.dead && m.type === 'hexmote');
const vigilDone = () => SISTERS.every((s) => vigilState().slain[s]);
const vigilBusy = () => !!(vigilSister() || hexmotes().length);
const shrineOf = (s) => objects.find((o) => o.type === 'shrine' && o.sister === s);
const reliquary = () => objects.find((o) => o.type === 'reliquary');
function spawnNear(type, at) {
  const spots = [[0, -1], [1, 0], [-1, 0], [0, 1], [1, -1], [-1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => [at.x + dx, at.y + dy]).filter(([x, y]) => inGlade(x, y) && walkable(x, y) && !monsterAt(x, y) && !(x === player.x && y === player.y));
  spots.sort((a, b) => cheb(a[0], a[1], 33, 43) - cheb(b[0], b[1], 33, 43));
  if (!spots.length) return null;
  const m = addMonster(type, spots[0][0], spots[0][1], true); m.target = true; return m;
}
function wakeSister(o) {
  const v = vigilState(), s = o.sister, d = MONSTERS[s];
  if (vigilSister()) { chat(`${vigilSister().def.name} is already awake. Lay her to rest first.`, '#ff8a7a'); return false; }
  if (v.slain[s]) { chat(`${d.name} rests. ${vigilDone() ? 'The reliquary is open.' : 'Wake the other sisters.'}`, '#c8c0a8'); return false; }
  if (!spawnNear(s, o)) { chat('Something is in the way of the shrine.', '#ff8a7a'); return false; }
  v.active = s; o.litAt = now();
  chat({ maren: 'Maren the Thornblade rises, briars coiling around her blade!', sable: 'Sable the Farshot steps from the shadows, an arrow already nocked.', isolde: 'Isolde the Hexweaver drifts up from the shrine, sigils swirling.' }[s], '#ffb08a');
  if (combatLevel() < 20) chat('The sisters are strong. Combat level 25 or more, with good food, is a safer start.', '#ff8a7a');
  dirty.quests = true; return true;
}
// killMonster calls this for every sister and hexmote
function sisterSlain(m) {
  if (m.type === 'hexmote') return;
  const v = vigilState(); v.slain[m.type] = true; v.active = null;
  hexmotes().forEach((h) => { h.dead = true; monsters.splice(monsters.indexOf(h), 1); });
  hazards.length = 0;
  const left = SISTERS.filter((s) => !v.slain[s]);
  if (!left.length) { chat('All three sisters rest. The reliquary in the middle of the glade has opened.', '#ffd34a'); banner('The vigil is complete!'); }
  else chat(`${m.def.name} is laid to rest. ${left.length} sister${left.length > 1 ? 's' : ''} still keep${left.length > 1 ? '' : 's'} the vigil.`, '#ffd34a');
  dirty.quests = true;
}
function openReliquary() {
  const v = vigilState();
  if (!vigilDone()) { const n = SISTERS.filter((s) => v.slain[s]).length; chat(`The reliquary is sealed. ${n} of 3 sisters laid to rest this vigil.`, '#c8c0a8'); return false; }
  const drops = rollLoot('treasure:vigil_reliquary');
  giveLoot(drops); announceLoot(drops, 'The reliquary holds');
  chat('The reliquary holds: ' + drops.map((d) => `${d.qty > 1 ? d.qty.toLocaleString('en-GB') + ' × ' : ''}${ITEMS[d.id].name}`).join(', ') + '.', '#ffd34a');
  player.vigils = (player.vigils || 0) + 1; rollPet('vigil'); if (typeof deedEvent === 'function') deedEvent('vigil', 'reliquary');
  chat(`Vigils completed: ${player.vigils}. The shrines flicker back to life.`, '#c8c0a8');
  player.vigil = { slain: {}, active: null }; dirty.quests = dirty.inv = true; return true;
}
// End the vigil (left the glade, defeated, or a save loaded): the awake sister and her motes fade.
function vigilReset(msg) {
  const v = player.vigil; if (!v) return;
  const had = v.active || Object.keys(v.slain).length;
  for (let i = monsters.length - 1; i >= 0; i--) if (monsters[i].def.vigil) monsters.splice(i, 1);
  player.vigil = { slain: {}, active: null };
  if (player.combat && player.combat.def.vigil) { player.combat = null; player.target = null; }
  if (had && msg) chat(msg, '#c8c0a8');
  dirty.quests = true;
}
function vigilTick() {
  const v = player.vigil;
  if (v && (v.active || Object.keys(v.slain).length) && !atVigil(player.x, player.y)) return vigilReset('You leave the glade. The vigil candles gutter out, and the sisters return to their shrines.');
  // hexmotes feed Isolde while they live
  if (tick % 3 === 0) { const iso = monsters.find((m) => !m.dead && m.type === 'isolde'); if (iso) hexmotes().forEach(() => { if (iso.hp < iso.def.hp) { iso.hp = Math.min(iso.def.hp, iso.hp + 1); splat(iso.x, iso.y, 1, false, false, 'heal'); } }); }
}

// Sister mechanics, called from bossTick each tick while she fights.
function sisterTick(m) {
  const n = m.special, pt = [player.x, player.y], ring = (cx, cy) => DIRS.map(([dx, dy]) => [cx + dx, cy + dy]).filter(([x, y]) => inGlade(x, y));
  if (m.type === 'maren') {
    if (n % 7 === 0) { hazards.push({ tiles: ring(m.x, m.y), at: tick + 3, dmg: [4, 8], color: '170,80,50', src: m, element: 'crush' }); m.windupAt = now(); chat('Maren drives her blade into the earth. Briars burst up around her!', '#ff9a7a'); }
    if (m.hp < m.def.hp / 2 && tick >= (m.guardReady || 0)) { m.guardUntil = tick + 5; m.guardReady = tick + 14; chat('Maren raises her guard. Your blows glance off her for a moment!', '#ffb08a'); }
  } else if (m.type === 'sable') {
    if (n % 6 === 3) {
      const tiles = [pt]; DIRS.forEach(([dx, dy]) => { if (rnd() < 0.3) tiles.push([player.x + dx, player.y + dy]); });
      hazards.push({ tiles: tiles.filter(([x, y]) => inGlade(x, y)), at: tick + 3, dmg: [4, 7], color: '220,210,120', src: m, element: 'pierce' }); m.windupAt = now();
      chat('Sable looses a volley into the air. Move!', '#ffe08a');
    }
    if (adjacent(m.x, m.y, player.x, player.y) && tick >= (m.vaultAt || 0)) {
      const spots = []; for (let y = GLADE.y0; y <= GLADE.y1; y++) for (let x = GLADE.x0; x <= GLADE.x1; x++) { const d = cheb(x, y, player.x, player.y); if (d >= 3 && d <= 4 && walkable(x, y) && !monsterAt(x, y)) spots.push([x, y]); }
      if (spots.length) { const [x, y] = spots[Math.floor(rnd() * spots.length)]; Object.assign(m, { x, y, px: x, py: y, blinkAt: now() }); m.vaultAt = tick + 9; if (!m.vaulted) { m.vaulted = true; chat('Sable vaults out of reach. Chase her down!', '#ffe08a'); } }
    }
  } else if (m.type === 'isolde') {
    const wave = m.hp < m.def.hp * 0.4 ? 2 : m.hp < m.def.hp * 0.75 ? 1 : 0; // two waves of motes: at 75% and 40% health
    if (wave > (m.waves || 0)) {
      m.waves = wave; [0, 1].forEach(() => spawnNear('hexmote', m)); m.windupAt = now();
      chat('Isolde weaves two hexmotes. They feed her while they live, so strike them down!', '#c8a8ff');
    }
    if (n % 10 === 0) {
      const tiles = [pt, ...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [player.x + dx, player.y + dy])].filter(([x, y]) => inGlade(x, y));
      hazards.push({ tiles, at: tick + 3, dmg: [3, 6], color: '170,120,255', src: m, element: 'hex' }); m.windupAt = now();
      chat('A hex circle glows beneath you!', '#c8a8ff');
    }
  }
}

// ---------- gear sets ----------
function setWorn(id) { const S = SETS[id]; return S ? S.pieces.filter((p) => Object.values(player.equip).includes(p)).length : 0; }
const setActive = (id) => setWorn(id) === SETS[id].pieces.length;
function setOwned(id) { return SETS[id].pieces.filter((p) => Object.values(player.equip).includes(p) || invCount(p) || player.bank[p]).length; }
