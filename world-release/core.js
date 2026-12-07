// Cellbound — core rules and world state. No DOM access here: this file runs in the browser,
// in the Node regression tests, and later on the authoritative multiplayer server.
// The UI layer (game.js) plugs into the `ui` hooks to show chat, banners and dialogs.
'use strict';

// ---------- UI hooks (no-ops until game.js replaces them) ----------
const ui = {
  chat() {}, banner() {}, // messages
  interact() {}, // npc/object interactions that open dialogs, shops or the bank
  reset() {}, // close menus, dialogs and modals
  persist() {}, // autosave
  autoStarted() {}, bankChanged() {},
  collection() {}, rareDrop() {}, // new collection log entry; rare drop (sound, effects)
  levelUp() {}, pet() {}, travelled() {}, // level-up card, new pet, quick travel (extras.js)
};
function chat(text, color = '#e8e0c8') { ui.chat(text, color); }
function banner(text) { ui.banner(text); }
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---------- utils ----------
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let rnd = Math.random; // swap with setRandom() for deterministic tests
function setRandom(f) { rnd = f || Math.random; }
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- map ----------
const T = { GRASS: 0, WATER: 1, PATH: 2, WALL: 3, FLOOR: 4, SAND: 5, MUD: 6, BRIDGE: 7, ROCKY: 8, CAVE: 9, HEDGE: 10, BOG: 11, ASH: 12, SPRING: 13, COBBLE: 14 };
const WALKABLE = [1, 0, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 1];
const map = new Uint8Array(MAP_W * MAP_H);
const shade = new Float32Array(MAP_W * MAP_H);
const blockers = new Uint8Array(MAP_W * MAP_H);
const inb = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
const tileAt = (x, y) => inb(x, y) ? map[y * MAP_W + x] : T.HEDGE;
const setT = (x, y, t) => { if (inb(x, y)) map[y * MAP_W + x] = t; };
const groundWalkable = (x, y) => inb(x, y) && WALKABLE[map[y * MAP_W + x]] === 1;
const walkable = (x, y) => groundWalkable(x, y) && !blockers[y * MAP_W + x];

const SPAWN = { x: 33, y: 24 };
const nodes = [], objects = [], npcs = [], monsters = [], groundItems = [], hazards = [], splats = [], floaters = [];
// Decorative props (Block 11): purely visual, never block movement or change gameplay.
const props = [];
// Buildings with roofs (the browser draws a roof over each one and lifts it when you're inside).
const buildings = [];

function genMap() {
  // The original 64-column world (v0.1-0.3) is generated exactly as before so saved positions stay valid.
  // The eastern lands (x >= 64) are added afterwards with their own random stream (genEast).
  const W0 = 64;
  const r = mulberry32(1337);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < W0; x++) { map[y * MAP_W + x] = T.GRASS; shade[y * MAP_W + x] = r(); }
  for (let y = 0; y < MAP_H; y++) for (let x = W0; x < WORLD_W; x++) map[y * MAP_W + x] = T.GRASS;
  for (let x = 0; x < WORLD_W; x++) { setT(x, 0, T.HEDGE); setT(x, MAP_H - 1, T.HEDGE); }
  for (let y = 0; y < MAP_H; y++) { setT(0, y, T.HEDGE); setT(W0 - 1, y, T.HEDGE); }
  // lake
  for (let y = 1; y < 14; y++) for (let x = 26; x < 47; x++) {
    const d = Math.hypot((x - 36) / 7, (y - 6) / 3.6);
    if (d <= 1) setT(x, y, T.WATER); else if (d <= 1.35) setT(x, y, T.SAND);
  }
  // river
  for (let y = 1; y < MAP_H - 1; y++) { const cx = 20 + Math.round(Math.sin(y * 0.35) * 1.2); setT(cx, y, T.WATER); setT(cx + 1, y, T.WATER); }
  // mines
  for (let y = 1; y <= 17; y++) for (let x = 45; x < W0 - 1; x++) setT(x, y, T.ROCKY);
  // swamp
  for (let y = 30; y < MAP_H - 1; y++) for (let x = 42; x < W0 - 1; x++) setT(x, y, T.MUD);
  for (let i = 0; i < 14; i++) {
    const cx = 44 + Math.floor(r() * 18), cy = 31 + Math.floor(r() * 15), rad = 0.8 + r() * 1.3;
    if (Math.hypot(cx - 55, cy - 41) < 6 || Math.abs(cy - 38) < 2) continue;
    for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) if (Math.hypot(x - cx, y - cy) <= rad && tileAt(x, y) === T.MUD) setT(x, y, T.BOG);
  }
  // roads (crossing water becomes a bridge)
  const road = (x, y) => { const t = tileAt(x, y); if (t === T.WATER) setT(x, y, T.BRIDGE); else if (t !== T.HEDGE) setT(x, y, T.PATH); };
  for (let x = 1; x < W0 - 1; x++) road(x, 23);
  for (let y = 11; y <= 40; y++) road(33, y);
  for (let x = 33; x <= 47; x++) road(x, 14);
  for (let x = 33; x <= 45; x++) road(x, 38);
  // buildings
  const building = (x0, y0, x1, y1, doors, look) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setT(x, y, (x === x0 || x === x1 || y === y0 || y === y1) ? T.WALL : T.FLOOR);
    doors.forEach(([x, y]) => setT(x, y, T.FLOOR));
    buildings.push({ x0, y0, x1, y1, doors, ...look });
  };
  building(26, 17, 31, 21, [[28, 21]], { roof: 'slate', chimney: 27, sign: 'anvil', name: 'Smithy' }); // smithy
  building(35, 17, 40, 21, [[37, 21]], { roof: 'tile', sign: 'coin', name: 'General store' }); // store
  building(35, 25, 40, 29, [[37, 25], [37, 29]], { roof: 'thatch', sign: 'star', name: "Elder's hut" }); // elder hut
  // Colossus lair
  for (let y = 1; y <= 9; y++) for (let x = 53; x <= 62; x++) setT(x, y, (x === 53 || y === 9) ? T.WALL : T.CAVE);
  setT(57, 9, T.CAVE); setT(58, 9, T.CAVE);
  for (let x = 53; x <= 62; x++) setT(x, 1, T.CAVE);
  for (let y = 1; y <= 9; y++) setT(62, y, T.CAVE);
  for (let x = 0; x < W0; x++) setT(x, 0, T.HEDGE);
  for (let y = 0; y < MAP_H; y++) setT(W0 - 1, y, T.HEDGE);

  // ---- entities ----
  const free = (x, y) => groundWalkable(x, y) && !blockers[y * MAP_W + x] && tileAt(x, y) !== T.PATH && tileAt(x, y) !== T.FLOOR;
  const addNode = (type, x, y) => { nodes.push({ kind: 'node', type, x, y, depletedUntil: 0 }); blockers[y * MAP_W + x] = 1; };
  const addObj = (type, name, x, y, verb) => { objects.push({ kind: 'obj', type, name, x, y, verb }); blockers[y * MAP_W + x] = 1; };
  const addNpc = (id, name, x, y, color, hair) => { npcs.push({ kind: 'npc', id, name, x, y, color, hair }); blockers[y * MAP_W + x] = 1; };

  addObj('furnace', 'Furnace', 27, 18, 'Smelt');
  addObj('anvil', 'Anvil', 30, 18, 'Smith');
  addObj('range', 'Cooking range', 29, 26, 'Cook');
  addObj('board', 'Bounty board', 31, 25, 'Read');
  addObj('bank', 'Bank chest', 32, 20, 'Open');
  addNpc('brannoc', 'Brannoc', 29, 19, '#7a3a2a', '#2a1a10');
  addNpc('pell', 'Pell', 37, 18, '#3a6a8a', '#c89a4a');
  addNpc('maeve', 'Elder Maeve', 38, 27, '#6a3a8a', '#e8e8e8');
  addNpc('wren', 'Old Wren', 31, 11, '#8a6a3a', '#d0d0d0');
  addNpc('tamsin', 'Tamsin', 24, 22, '#9a2a2a', '#3a2a1a');

  // trees
  for (let y = 2; y < MAP_H - 2; y++) for (let x = 2; x < 19; x++) {
    if (y >= 22 && y <= 24) continue;
    if (!free(x, y) || r() > 0.17) continue;
    const riverX = 20 + Math.round(Math.sin(y * 0.35) * 1.2);
    let type = 'tree';
    if (riverX - x <= 2 && r() < 0.6) type = 'willow';
    else if (y >= 28 && r() < 0.5) type = 'oak';
    else if (y < 12 && r() < 0.3) type = 'oak';
    addNode(type, x, y);
  }
  for (let i = 0; i < 18; i++) { const x = 24 + Math.floor(r() * 20), y = 12 + Math.floor(r() * 20); if (free(x, y) && tileAt(x, y) === T.GRASS && cheb(x, y, 33, 23) > 3 && !(x >= 25 && x <= 41 && y >= 16 && y <= 30)) addNode('tree', x, y); }
  // rocks
  const scatter = (type, n, x0, y0, x1, y1) => { let c = 0, g = 0; while (c < n && g++ < 500) { const x = x0 + Math.floor(r() * (x1 - x0 + 1)), y = y0 + Math.floor(r() * (y1 - y0 + 1)); if (free(x, y) && tileAt(x, y) !== T.PATH) { addNode(type, x, y); c++; } } };
  scatter('copper', 6, 46, 12, 52, 17);
  scatter('tin', 6, 46, 12, 52, 17);
  scatter('iron', 7, 46, 2, 51, 8);
  [[54, 2], [61, 2], [54, 8], [61, 8]].forEach(([x, y]) => addNode('glimmer', x, y));
  // fishing spots
  const shoreWater = (pred, tileType) => { const out = []; for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < W0 - 1; x++) { if (tileAt(x, y) !== tileType || !pred(x, y)) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (groundWalkable(x + dx, y + dy) && !blockers[(y + dy) * MAP_W + x + dx]) { out.push([x, y]); break; } } return out; };
  const pick = (arr, n) => { const res = []; const a = arr.slice(); while (res.length < n && a.length) res.push(a.splice(Math.floor(r() * a.length), 1)[0]); return res; };
  pick(shoreWater((x, y) => y >= 6 && x > 25, T.WATER), 5).forEach(([x, y]) => nodes.push({ kind: 'node', type: 'shrimp_spot', x, y, depletedUntil: 0 }));
  pick(shoreWater((x, y) => x < 25 && y > 27, T.WATER), 4).forEach(([x, y]) => nodes.push({ kind: 'node', type: 'trout_spot', x, y, depletedUntil: 0 }));
  pick(shoreWater(() => true, T.BOG), 5).forEach(([x, y]) => nodes.push({ kind: 'node', type: 'eel_spot', x, y, depletedUntil: 0 }));

  // monsters
  const spawnIn = (type, n, x0, y0, x1, y1) => { let c = 0, g = 0; while (c < n && g++ < 500) { const x = x0 + Math.floor(r() * (x1 - x0 + 1)), y = y0 + Math.floor(r() * (y1 - y0 + 1)); if (walkable(x, y) && !monsterAt(x, y)) { addMonster(type, x, y); c++; } } };
  spawnIn('rat', 6, 41, 24, 46, 30);
  spawnIn('thornling', 7, 24, 32, 38, 45);
  spawnIn('wolf', 5, 45, 2, 51, 5);
  spawnIn('crawler', 7, 43, 31, 62, 46);
  addMonster('mirewyrm', 55, 41);
  addMonster('golem', 58, 5);
  genEast(W0, { free, addNode, addObj });
  genIsle({ addNode, addObj, addNpc });
  if (typeof genGlade === 'function') genGlade({ addObj, addNpc }); // vigil.js: the Vigil Sisters
  genTown();
  if (typeof genCrown === 'function') genCrown({ addObj }); // varkh.js: the Cinder Crown
  if (typeof genThornwood === 'function') genThornwood({ addNpc }); // thornwood.js: Corin's camp, boars and Old Gnarltusk
  if (typeof genLore === 'function') genLore(); // lore.js: ruins you can read
  if (typeof genQuestSpots === 'function') genQuestSpots(); // questkit.js: places a quest sends you to search
}

// Eastern lands (Block 02): Ashwood Vale, Silverpine Ridge, Hollowdeep cavern, Embervale, Elder Grove and Mistmere,
// plus new low-level resources inside the original world. Uses its own seed so the old world is untouched.
function genEast(W0, { free, addNode, addObj }) {
  const r = mulberry32(2026), X1 = WORLD_W - 1;
  for (let y = 0; y < MAP_H; y++) for (let x = W0; x < WORLD_W; x++) shade[y * MAP_W + x] = r();
  const fill = (x0, y0, x1, y1, t, pred) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!pred || pred(x, y)) setT(x, y, t); };
  const blob = (cx, cy, rx, ry, t) => fill(Math.floor(cx - rx), Math.floor(cy - ry), Math.ceil(cx + rx), Math.ceil(cy + ry), t, (x, y) => Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1 + (r() - 0.5) * 0.15);
  // borders
  for (let x = W0 - 1; x < WORLD_W; x++) { setT(x, 0, T.HEDGE); setT(x, MAP_H - 1, T.HEDGE); }
  for (let y = 0; y < MAP_H; y++) setT(X1, y, T.HEDGE);
  // gaps through the old eastern hedge: the main road, the hills and the swamp edge
  [[W0 - 1, 23], [W0 - 1, 12], [W0 - 1, 13], [W0 - 1, 36], [W0 - 1, 37]].forEach(([x, y]) => setT(x, y, T.GRASS));
  setT(W0 - 1, 12, T.ROCKY); setT(W0 - 1, 13, T.ROCKY); setT(W0 - 1, 36, T.MUD); setT(W0 - 1, 37, T.MUD);
  // Ashwood Vale quarry and Silverpine Ridge
  fill(72, 2, 79, 9, T.ROCKY);
  fill(81, 1, 94, 12, T.ROCKY, (x, y) => y < 6 || x > 88);
  // Hollowdeep cavern: walled cave with a pool, entrance on the south side at the road
  fill(82, 14, 94, 21, T.WALL); fill(83, 15, 93, 20, T.CAVE); setT(86, 21, T.CAVE); setT(87, 21, T.CAVE);
  blob(90, 17.5, 1.6, 1.3, T.WATER);
  // Embervale: ash fields with hot springs
  fill(64, 26, 80, 46, T.ASH, (x, y) => x + (y - 26) * 0.2 > 64);
  [[69, 33], [75, 39], [70, 42]].forEach(([x, y]) => blob(x, y, 1.6, 1.2, T.SPRING));
  // Mistmere lake in the Elder Grove
  blob(88, 39, 4.5, 3.4, T.WATER); fill(82, 33, 94, 46, T.SAND, (x, y) => tileAt(x, y) === T.GRASS && Math.hypot((x - 88) / 5.8, (y - 39) / 4.6) <= 1);
  // roads: east-west continues, a north spur to the quarry and a south spur to Embervale
  const road = (x, y) => { const t = tileAt(x, y); if (t === T.WATER) setT(x, y, T.BRIDGE); else if (t !== T.HEDGE && t !== T.WALL) setT(x, y, T.PATH); };
  for (let x = W0 - 1; x < X1; x++) road(x, 23);
  for (let y = 10; y <= 23; y++) road(76, y);
  for (let y = 23; y <= 36; y++) road(79, y);
  for (let x = 79; x <= 84; x++) road(x, 36);
  for (let y = 21; y <= 23; y++) road(86, y);
  // a few landmarks
  addObj('sign', 'Signpost', 64, 22, 'Read');
  addObj('bench', 'Workbench', 27, 20, 'Craft');

  const ok = (x, y) => free(x, y) && tileAt(x, y) !== T.PATH && cheb(x, y, 64, 23) > 1;
  const scatter = (type, n, x0, y0, x1, y1, tile) => { let c = 0, g = 0; while (c < n && g++ < 800) { const x = x0 + Math.floor(r() * (x1 - x0 + 1)), y = y0 + Math.floor(r() * (y1 - y0 + 1)); if (ok(x, y) && (!tile || tileAt(x, y) === tile)) { addNode(type, x, y); c++; } } };
  const water = (type, n, x0, y0, x1, y1, tile) => {
    const out = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (tileAt(x, y) !== tile || nodes.some((q) => q.x === x && q.y === y)) continue; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => walkable(x + dx, y + dy))) out.push([x, y]); }
    for (let k = 0; k < n && out.length; k++) { const [x, y] = out.splice(Math.floor(r() * out.length), 1)[0]; nodes.push({ kind: 'node', type, x, y, depletedUntil: 0 }); }
  };
  // new resources inside the original world
  scatter('birch', 8, 22, 12, 31, 21, T.GRASS);
  scatter('coal', 6, 46, 9, 56, 17, T.ROCKY);
  scatter('mirewood', 5, 44, 31, 61, 46, T.MUD);
  water('perch_spot', 4, 26, 1, 46, 13, T.WATER);
  water('silverfin_spot', 3, 26, 1, 46, 5, T.WATER);
  water('pike_spot', 4, 18, 1, 23, 21, T.WATER);
  // Ashwood Vale
  scatter('ash', 9, 64, 2, 71, 21, T.GRASS);
  scatter('ironbark', 6, 65, 12, 80, 21, T.GRASS);
  scatter('silver', 5, 72, 2, 79, 9, T.ROCKY);
  scatter('dense_iron', 5, 72, 2, 79, 9, T.ROCKY);
  scatter('coal', 4, 72, 2, 79, 9, T.ROCKY);
  // Silverpine Ridge
  scatter('silverpine', 9, 80, 6, 88, 12, T.GRASS);
  scatter('gold', 5, 81, 1, 94, 12, T.ROCKY);
  // Hollowdeep cavern
  scatter('darksteel', 4, 83, 15, 89, 20, T.CAVE);
  scatter('eldercrystal', 3, 83, 15, 93, 20, T.CAVE);
  [[93, 15]].forEach(([x, y]) => addNode('ancient', x, y));
  water('stoneback_spot', 3, 88, 15, 92, 20, T.WATER);
  // Embervale
  scatter('emberwood', 8, 64, 27, 80, 46, T.ASH);
  scatter('emberstone', 6, 64, 27, 80, 46, T.ASH);
  water('emberfin_spot', 5, 64, 27, 80, 46, T.SPRING);
  // Elder Grove and Mistmere
  scatter('elderwood', 6, 81, 25, 94, 33, T.GRASS);
  [[83, 28], [92, 28]].forEach(([x, y]) => { if (ok(x, y)) addNode('heartwood', x, y); else scatter('heartwood', 1, 81, 25, 94, 32, T.GRASS); });
  water('ghost_carp_spot', 4, 82, 33, 94, 46, T.WATER);
  water('elderfin_spot', 3, 82, 33, 94, 46, T.WATER);
  water('lakefish_spot', 2, 85, 36, 91, 42, T.WATER);
  // a second bank chest in the east so high-level training isn't a long walk
  addObj('bank', 'Bank chest', 80, 22, 'Open');
  // village and roadside dressing: lanterns, fences, crates, a market stall, flowers, fallen logs, mushrooms
  const r3 = mulberry32(2028), openTile = (x, y) => walkable(x, y) && !blockers[y * MAP_W + x] && tileAt(x, y) !== T.PATH && tileAt(x, y) !== T.BRIDGE && !nodes.some((n) => n.x === x && n.y === y) && !props.some((p) => p.x === x && p.y === y);
  const prop = (type, x, y) => { if (inb(x, y) && openTile(x, y)) props.push({ type, x, y }); };
  [[26, 22], [33, 22], [40, 22], [47, 22], [56, 22], [63, 22], [70, 22], [78, 22], [36, 28], [30, 17]].forEach(([x, y]) => prop('lantern', x, y));
  for (let x = 41; x <= 47; x++) prop('fence', x, 24 + (x === 44 ? 99 : 0));
  [[34, 18], [35, 18], [28, 21], [81, 21], [79, 21]].forEach(([x, y]) => prop('crate', x, y));
  prop('stall', 36, 19); prop('stall', 79, 24);
  for (let i = 0; i < 70; i++) { const x = Math.floor(r3() * WORLD_W), y = Math.floor(r3() * MAP_H), t = tileAt(x, y); if (t === T.GRASS && r3() < 0.6) prop(r3() < 0.7 ? 'flowers' : 'log', x, y); else if (t === T.MUD || t === T.CAVE) prop('mushrooms', x, y); }
  // quest-givers of the eastern lands: placed on the nearest free tile to their post
  [['ysolde', 'Ysolde', 66, 22, '#4a6a3a', '#c8a040'], ['doran', 'Old Doran', 85, 24, '#6a5a4a', '#d8d0c0'], ['ilsa', 'Ilsa', 84, 31, '#3a7a5a', '#2a1a10']].forEach(([id, name, x, y, c, h]) => {
    let best = null; for (let d = 0; d < 5 && !best; d++) for (let dy = -d; dy <= d && !best; dy++) for (let dx = -d; dx <= d && !best; dx++) if (free(x + dx, y + dy) && tileAt(x + dx, y + dy) !== T.PATH) best = [x + dx, y + dy];
    if (best) { npcs.push({ kind: 'npc', id, name, x: best[0], y: best[1], color: c, hair: h }); blockers[best[1] * MAP_W + best[0]] = 1; }
  });
  // creatures for levels 20-50 (own random stream so the layout above never shifts)
  const r2 = mulberry32(2027);
  const spawnE = (type, n, x0, y0, x1, y1, tiles) => { let c = 0, k = 0; while (c < n && k++ < 800) { const x = x0 + Math.floor(r2() * (x1 - x0 + 1)), y = y0 + Math.floor(r2() * (y1 - y0 + 1)); if (walkable(x, y) && !monsterAt(x, y) && tiles.includes(tileAt(x, y)) && cheb(x, y, 80, 22) > 3) { addMonster(type, x, y); c++; } } };
  spawnE('ashhound', 5, 65, 13, 74, 21, [T.GRASS]);
  spawnE('shale_beetle', 4, 72, 2, 79, 9, [T.ROCKY]);
  spawnE('pine_stalker', 4, 80, 6, 88, 12, [T.GRASS]);
  spawnE('cave_lurker', 3, 83, 15, 93, 20, [T.CAVE]);
  spawnE('cinderling', 5, 65, 28, 80, 46, [T.ASH]);
  spawnE('grove_warden', 3, 81, 25, 94, 32, [T.GRASS]);
  spawnE('mist_wraith', 3, 82, 33, 94, 46, [T.SAND, T.GRASS]);
}
// Firstlight Isle: the starting island (columns 96-127). Its own seed, so nothing on the mainland moves.
// Landing in the south, then a loop of lessons: grove, pond and campfire, quarry and furnace, training pen, bank hall,
// and the ferry jetty in the north that sails to Brackenford.
const onIsle = (x) => x >= ISLE_X0;
const ISLE_NPCS = [
  ['isle_elsabet', 'Warden Elsabet', 112, 37, '#3a6a5a', '#c8a060'],
  ['isle_tobin', 'Forester Tobin', 107, 31, '#4a6a2a', '#5a3a1a'],
  ['isle_liss', 'Liss the Fisher', 106, 24, '#2a5a8a', '#e8d8a0'],
  ['isle_dunmore', 'Smith Dunmore', 113, 11, '#6a4a3a', '#2a2a2a'],
  ['isle_varga', 'Sergeant Varga', 113, 24, '#8a2a2a', '#3a2a1a'],
  ['isle_pim', 'Banker Pim', 107, 13, '#6a5a2a', '#9a9a9a'],
  ['isle_osk', 'Ferryman Osk', 112, 6, '#3a4a6a', '#e8e8e8'],
];
function genIsle({ addNode, addObj, addNpc }) {
  const r = mulberry32(2030), X0 = ISLE_X0, cx = 112, cy = 24, rx = 14, ry = 20;
  for (let y = 0; y < MAP_H; y++) for (let x = X0; x < MAP_W; x++) { setT(x, y, T.WATER); shade[y * MAP_W + x] = r(); }
  for (let y = 0; y < MAP_H; y++) for (let x = X0; x < MAP_W; x++) {
    const n = Math.hypot((x - cx) / rx, (y - cy) / ry) + Math.sin(Math.atan2(y - cy, x - cx) * 5) * 0.04;
    if (n <= 0.88) setT(x, y, T.GRASS); else if (n <= 1) setT(x, y, T.SAND);
  }
  const land = (x, y) => tileAt(x, y) !== T.WATER;
  const fill = (x0, y0, x1, y1, t, pred = land) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (pred(x, y)) setT(x, y, t); };
  // pond, quarry, bank hall
  fill(100, 21, 105, 26, T.WATER, (x, y) => Math.hypot((x - 102.6) / 2.4, (y - 23.5) / 2.6) <= 1);
  fill(114, 8, 121, 15, T.ROCKY);
  fill(103, 11, 109, 17, T.WALL, () => true); fill(104, 12, 108, 16, T.FLOOR, () => true); setT(109, 14, T.FLOOR);
  buildings.push({ x0: 103, y0: 11, x1: 109, y1: 17, doors: [[109, 14]], roof: 'slate', sign: 'coin', name: 'Bank hall' });
  // paths: north-south spine and branches to each lesson
  const path = (x0, y0, x1, y1) => fill(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), T.PATH, (x, y) => [T.GRASS, T.SAND].includes(tileAt(x, y)));
  path(111, 5, 111, 39); path(107, 31, 110, 31); path(107, 23, 110, 23); path(112, 23, 114, 23); path(110, 14, 110, 14); path(112, 11, 113, 11);
  for (let y = 1; y <= 4; y++) setT(111, y, T.BRIDGE); // north jetty
  for (let y = 41; y <= 43; y++) setT(110, y, T.BRIDGE); // the landing jetty
  // lessons
  [[102, 29], [104, 30], [101, 31], [103, 33], [105, 33], [102, 35], [106, 28], [104, 36]].forEach(([x, y]) => { if (tileAt(x, y) === T.GRASS) addNode('tree', x, y); });
  [[101, 21], [104, 22], [101, 26]].forEach(([x, y]) => { if (tileAt(x, y) === T.WATER) addNode('shrimp_spot', x, y); });
  addObj('range', 'Campfire', 107, 21, 'Cook');
  [[116, 10], [119, 12]].forEach(([x, y]) => addNode('copper', x, y));
  [[118, 9], [117, 13]].forEach(([x, y]) => addNode('tin', x, y));
  addObj('furnace', 'Furnace', 115, 14, 'Smelt'); addObj('anvil', 'Anvil', 119, 14, 'Smith');
  addObj('bank', 'Bank chest', 105, 12, 'Open');
  ISLE_NPCS.forEach(([id, name, x, y, c, h]) => addNpc(id, name, x, y, c, h));
  [[117, 22], [119, 24], [118, 26], [120, 21]].forEach(([x, y]) => addMonster('rat', x, y));
  // dressing: pen fence, lanterns along the path, flowers
  for (let x = 115; x <= 122; x++) { props.push({ type: 'fence', x, y: 19 }); props.push({ type: 'fence', x, y: 28 }); }
  [[110, 36], [112, 30], [110, 25], [112, 18], [110, 9], [112, 5]].forEach(([x, y]) => props.push({ type: 'lantern', x, y }));
  [[109, 38], [114, 36], [100, 28], [114, 30], [108, 8], [115, 17]].forEach(([x, y]) => { if (tileAt(x, y) === T.GRASS) props.push({ type: 'flowers', x, y }); });
  props.push({ type: 'crate', x: 112, y: 3 }); props.push({ type: 'log', x: 109, y: 40 });
}
// Brackenford as a proper village: a cobbled square and high street, a well, market stalls, cottages with gardens,
// lamps and signposts. Runs last and only adds walls, cobbles, props and blockers, so no tree, rock, fishing spot,
// object or person moves (a creature whose spawn ends up inside a new wall is nudged outside).
function genTown() {
  const taken = (x, y) => nodes.some((n) => n.x === x && n.y === y) || objects.some((o) => o.x === x && o.y === y) || npcs.some((n) => n.x === x && n.y === y);
  const cob = (x, y) => { const t = tileAt(x, y); if ((t === T.GRASS || t === T.PATH) && !taken(x, y)) setT(x, y, T.COBBLE); };
  const dirt = (x, y) => { if (tileAt(x, y) === T.GRASS && !taken(x, y)) setT(x, y, T.PATH); };
  const clearProps = (x0, y0, x1, y1) => { for (let i = props.length - 1; i >= 0; i--) { const p = props[i]; if (p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) props.splice(i, 1); } };
  const at = (type, x, y, block) => { if (!inb(x, y) || taken(x, y)) return; clearProps(x, y, x, y); props.push({ type, x, y }); if (block) blockers[y * MAP_W + x] = 1; };
  const house = (x0, y0, x1, y1, doors, look) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (taken(x, y)) return; // never build over anything
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) setT(x, y, (x === x0 || x === x1 || y === y0 || y === y1) ? T.WALL : T.FLOOR);
    doors.forEach(([x, y]) => setT(x, y, T.FLOOR)); clearProps(x0, y0, x1, y1);
    buildings.push({ x0, y0, x1, y1, doors, ...look });
  };
  // ---- Brackenford, rebuilt at full size (v0.20, Ben: towns and buildings should match the player's scale) ----
  // The three first buildings from genMap come down and every building goes up bigger, with its work stations
  // inside: the furnace, anvil and workbench in the smithy, the bank chest in a real bank, the range in the inn's
  // kitchen. big() clears trees and props off its plot and moves listed people and objects into place.
  const unbuild = (name) => { const i = buildings.findIndex((b) => b.name === name); if (i < 0) return; const b = buildings[i]; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { setT(x, y, T.GRASS); blockers[y * MAP_W + x] = 0; } buildings.splice(i, 1); };
  const place = (e, x, y) => { if (!e) return; blockers[e.y * MAP_W + e.x] = 0; e.x = x; e.y = y; blockers[y * MAP_W + x] = 1; };
  const objAt = (type, x0, x1) => objects.find((o) => o.type === type && o.x >= x0 && o.x <= x1);
  const big = (x0, y0, x1, y1, doors, look) => {
    for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if (n.x >= x0 - 1 && n.x <= x1 + 1 && n.y >= y0 && n.y <= y1 + 1 && NODES[n.type].skill === 'woodcutting') { blockers[n.y * MAP_W + n.x] = 0; nodes.splice(i, 1); } }
    clearProps(x0, y0, x1, y1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { setT(x, y, (x === x0 || x === x1 || y === y0 || y === y1) ? T.WALL : T.FLOOR); if (!objects.some((o) => o.x === x && o.y === y) && !npcs.some((n) => n.x === x && n.y === y)) blockers[y * MAP_W + x] = 0; }
    doors.forEach(([x, y]) => setT(x, y, T.FLOOR));
    buildings.push({ x0, y0, x1, y1, doors, ...look });
  };
  const npc = (id) => npcs.find((n) => n.id === id);
  ['Smithy', 'General store', "Elder's hut"].forEach(unbuild);
  big(23, 15, 31, 21, [[27, 21]], { roof: 'slate', chimney: 25, sign: 'anvil', name: 'Smithy' });
  place(objAt('furnace', 0, 63), 25, 17); place(objAt('anvil', 0, 63), 29, 17); place(objAt('bench', 0, 63), 30, 19); place(npc('brannoc'), 26, 19);
  big(35, 15, 41, 21, [[38, 21]], { roof: 'tile', sign: 'coin', name: 'Brackenford bank' });
  place(objAt('bank', 0, 63), 38, 17);
  big(43, 18, 50, 22, [[46, 22]], { roof: 'tile', sign: 'bag', name: 'General store' });
  place(npc('pell'), 47, 19);
  big(43, 24, 51, 29, [[47, 24]], { roof: 'tile', chimney: 49, sign: 'mug', name: 'The Brackenford Inn' });
  place(objAt('range', 0, 63), 49, 25);
  big(36, 25, 41, 30, [[38, 25], [38, 30]], { roof: 'thatch', sign: 'star', name: "Elder's hut" });
  place(npc('maeve'), 40, 27);
  big(23, 25, 28, 30, [[26, 25]], { roof: 'thatch', name: 'Cottage' });
  big(34, 32, 40, 36, [[37, 32]], { roof: 'thatch', chimney: 39, name: 'Farmhouse' });
  // the high street, the north-south lane and the square are cobbled
  for (let x = 22; x <= 58; x++) cob(x, 23);
  for (let y = 12; y <= 38; y++) cob(33, y);
  for (let y = 24; y <= 31; y++) for (let x = 29; x <= 34; x++) cob(x, y);
  for (let y = 22; y <= 22; y++) for (let x = 26; x <= 28; x++) cob(x, y);
  dirt(26, 24); dirt(47, 30); for (let x = 34; x <= 42; x++) dirt(x, 31);
  // the square: the bounty board, the well, market stalls you walk round, benches, barrels and flower tubs
  place(objAt('board', 0, 63), 30, 25);
  at('well', 31, 28, true);
  at('stall', 29, 30, true); at('stall', 32, 30, true); at('stall', 42, 22, true);
  at('seat', 34, 28); at('seat', 29, 27); at('barrel', 34, 22); at('barrel', 52, 22); at('barrel', 51, 30);
  at('tub', 29, 24); at('tub', 32, 24); at('tub', 34, 25);
  [[22, 22], [32, 22], [42, 24], [53, 22], [32, 31], [35, 31], [34, 14], [52, 24]].forEach(([x, y]) => at('lantern', x, y));
  // gardens: one fenced vegetable plot shared by the cottage and the farm, hay bales and a cart by the farmhouse
  for (let x = 22; x <= 31; x++) { at('fence', x, 32); at('fence', x, 37); } for (let y = 33; y <= 36; y++) { at('fence', 22, y); at('fence', 31, y); }
  for (let y = 33; y <= 36; y++) for (let x = 23; x <= 30; x++) at('crops', x, y);
  at('hay', 41, 33, true); at('hay', 41, 35, true); at('cart', 42, 36, true);
  // inside: tables, beds, barrels and rugs
  [['rug', 38, 28], ['table', 37, 27], ['bed', 40, 29], ['bed', 27, 29], ['table', 25, 29], ['table', 46, 27], ['table', 48, 27], ['barrel', 50, 28], ['barrel', 44, 28], ['bed', 39, 35], ['table', 36, 34], ['barrel', 24, 20], ['crate', 36, 16], ['crate', 40, 16], ['crate', 44, 19], ['barrel', 49, 19], ['table', 45, 20]].forEach(([t, x, y]) => { if (tileAt(x, y) === T.FLOOR) at(t, x, y); });
  // Archivist Odell in the cottage; Warden-Captain Halric (The Warden's Oath) keeps a table at the inn
  if (tileAt(24, 27) === T.FLOOR && !taken(24, 27)) { clearProps(24, 27, 24, 27); npcs.push({ kind: 'npc', id: 'archivist', name: 'Archivist Odell', x: 24, y: 27, color: '#5a4a7a', hair: '#b8b0a0' }); blockers[27 * MAP_W + 24] = 1; }
  if (tileAt(45, 26) === T.FLOOR && !taken(45, 26)) { clearProps(45, 26, 45, 26); npcs.push({ kind: 'npc', id: 'halric', name: 'Warden-Captain Halric', x: 45, y: 26, color: '#2a4a7a', hair: '#9a9a9a' }); blockers[26 * MAP_W + 45] = 1; }
  // the field rats move out of the new inn to the meadow east of the village
  { const spots = []; for (let y = 18; y <= 22; y++) for (let x = 52; x <= 61; x++) if (walkable(x, y) && !blockers[y * MAP_W + x] && !taken(x, y)) spots.push([x, y]);
    monsters.filter((m) => m.type === 'rat' && m.sx < 63).forEach((m, i) => { const [x, y] = spots[(i * 7) % spots.length]; m.sx = m.x = x; m.sy = m.y = y; m.px = x; m.py = y; }); }
  // signposts at the edges of the village
  at('signpost', 56, 22); at('signpost', 32, 37); at('signpost', 22, 24);
  // ---- Eastwatch: the eastern camp. A cobbled yard, its own bank, a bigger timber hall, a watchtower, tents and a campfire. ----
  for (let y = 22; y <= 24; y++) for (let x = 76; x <= 86; x++) cob(x, y);
  for (let y = 25; y <= 27; y++) cob(81, y);
  big(77, 16, 81, 21, [[79, 21]], { roof: 'tile', sign: 'coin', name: 'Eastwatch bank' });
  place(objAt('bank', 64, 95), 79, 17);
  big(85, 25, 91, 30, [[88, 25]], { roof: 'slate', chimney: 90, sign: 'mug', name: 'Eastwatch hall' });
  house(92, 24, 94, 26, [[93, 26]], { roof: 'tile', name: 'Watchtower' });
  [['table', 87, 27], ['table', 89, 28], ['barrel', 86, 29], ['bed', 90, 29], ['bed', 93, 25], ['crate', 78, 19], ['barrel', 80, 19]].forEach(([t, x, y]) => { if (tileAt(x, y) === T.FLOOR) at(t, x, y); });
  at('tent', 78, 26, true); at('tent', 79, 28, true); at('tent', 83, 30, true);
  at('campfire', 81, 28, true); at('seat', 80, 29); at('seat', 82, 29);
  at('crate', 75, 21); at('crate', 82, 22); at('barrel', 83, 21); at('barrel', 84, 21); at('stall', 85, 22, true);
  [[76, 24], [82, 21], [86, 24], [91, 24]].forEach(([x, y]) => at('lantern', x, y));
  for (let x = 76; x <= 79; x++) at('fence', x, 30);
  at('signpost', 74, 24); at('cart', 90, 22, true);
  // Firstlight Isle: a cobbled landing and lane past the bank hall, a guide's cottage, a fish-drying rack and a dock store.
  for (let y = 6; y <= 38; y++) cob(111, y);
  for (let y = 35; y <= 39; y++) for (let x = 109; x <= 113; x++) cob(x, y);
  for (let y = 13; y <= 15; y++) cob(110, y);
  big(115, 30, 121, 35, [[115, 33]], { roof: 'thatch', chimney: 119, name: "Guide's cottage" });
  dirt(112, 33); dirt(113, 33); dirt(114, 33);
  [['bed', 120, 31], ['table', 117, 34], ['rug', 118, 32], ['barrel', 120, 34], ['seat', 116, 31]].forEach(([t, x, y]) => { if (tileAt(x, y) === T.FLOOR) at(t, x, y); });
  [[110, 33], [113, 39], [110, 12], [112, 18], [112, 26], [110, 31]].forEach(([x, y]) => at('lantern', x, y));
  at('crate', 108, 38); at('crate', 108, 39); at('barrel', 114, 38); at('stall', 108, 36, true); at('tub', 113, 36);
  at('tent', 119, 37, true); at('campfire', 117, 38, true); at('seat', 116, 39);
  at('hay', 116, 30, true); at('cart', 115, 29, true); at('tub', 108, 18); at('seat', 109, 19);
  // no prop sits on a wall, and no creature lives inside one
  for (let i = props.length - 1; i >= 0; i--) { const q = props[i], t = tileAt(q.x, q.y); if (t === T.WALL || (t === T.FLOOR && (q.type === 'lantern' || q.type === 'stall' || q.type === 'crate'))) props.splice(i, 1); }
  monsters.forEach((m) => {
    const inside = (x, y) => buildings.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
    if (walkable(m.sx, m.sy) && !inside(m.sx, m.sy)) return;
    for (let d = 1; d < 8; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      const x = m.sx + dx, y = m.sy + dy;
      if (walkable(x, y) && !inside(x, y) && !monsters.some((o) => o !== m && o.sx === x && o.sy === y)) { Object.assign(m, { sx: x, sy: y, x, y, px: x, py: y }); return; }
    }
  });
}
function addMonster(type, x, y, temp) {
  const d = MONSTERS[type];
  const m = { kind: 'monster', type, def: d, x, y, px: x, py: y, sx: x, sy: y, hp: d.hp, dead: false, respawnAt: 0, target: false, nextAttack: 0, temp: !!temp, special: 0, summoned: false };
  monsters.push(m); return m;
}
const monsterAt = (x, y) => monsters.find((m) => !m.dead && m.x === x && m.y === y);

// ---------- player ----------
let player;
function newPlayer() {
  const skills = {}; SKILLS.forEach((s) => (skills[s] = 0)); skills.vitality = xpForLevel(10);
  const inv = new Array(INV_SIZE).fill(null);
  return {
    x: SPAWN.x, y: SPAWN.y, px: SPAWN.x, py: SPAWN.y, path: [], target: null, action: null, combat: null,
    hp: 10, skills, inv, equip: emptyEquip({ weapon: 'bronze_sword' }), bank: {}, buff: null, mastery: {}, collection: {}, dots: [], look: { skin: 0, hair: 0, shirt: 0 }, title: null, tut: 0, lastFoe: null, style: 'attack',
    qfound: {}, qrew: {}, flags: {}, qv: {}, autoRetaliate: true, quests: Object.fromEntries(Object.keys(QUESTS).map((q) => [q, 0])), qdata: Object.fromEntries(Object.values(QUESTS).flatMap((d) => (d.kills || []).map((k) => [k.key, 0]))), kc: {}, bounty: null, streak: 0, bountiesDone: 0,
    nextAttack: 0, delayUntil: 0, regenAt: 0, dead: false, swing: 0, auto: null, achieved: {}, autoEat: true, holdUntil: 0, respawnAt: 0, meta: null,
    pets: {}, pet: null, trial: null, trialMedals: {}, seen: { brackenford: 1 }, autoLoot: true, travelAt: 0, vigils: 0, vigil: null, deeds: typeof newDeeds === 'function' ? newDeeds() : null, lore: { era_return: Date.now() },
  };
}
const lvl = (s) => levelForXp(player.skills[s]);
const maxHp = () => lvl('vitality');
function combatLevel() { return Math.floor((lvl('defence') + lvl('vitality')) * 0.25 + (lvl('attack') + lvl('strength')) * 0.325); }
function emptyEquip(with_ = {}) { const e = {}; SLOTS.forEach((s) => (e[s] = with_[s] || null)); return e; }
// Level perks (data.js PERKS). perk('defence', 'block2') is true once Defence 20 is reached.
const PERK_LEVEL = {}; Object.entries(PERKS).forEach(([sk, list]) => list.forEach(([l, key]) => (PERK_LEVEL[sk + '.' + key] = l)));
function perk(skill, key) { const l = PERK_LEVEL[skill + '.' + key]; return l !== undefined && lvl(skill) >= l; }
function bonuses() {
  const b = { acc: 0, str: 0, def: 0, res: { poison: 0, fire: 0 }, regen: 0, foodBonus: 0 };
  Object.values(player.equip).forEach((id) => {
    if (!id || !ITEMS[id]) return; const it = ITEMS[id];
    b.acc += it.acc || 0; b.str += it.str || 0; b.def += it.def || 0; b.regen += it.regen || 0; b.foodBonus += it.foodBonus || 0;
    if (it.res) { b.res.poison += it.res.poison || 0; b.res.fire += it.res.fire || 0; }
  });
  if (player.style === 'attack') b.acc += perk('attack', 'keenStance') ? 12 : 8; else if (player.style === 'strength') b.str += 4; else b.def += 8;
  const f = player.buff;
  if (f && tick < f.until) {
    if (f.type === 'acc' || f.type === 'all') b.acc += f.amt;
    if (f.type === 'str' || f.type === 'all') b.str += f.amt;
    if (f.type === 'def' || f.type === 'all') b.def += f.amt;
    if (f.type === 'poisonRes' || f.type === 'all') b.res.poison += f.type === 'all' ? 0.5 : f.amt;
    if (f.type === 'fireRes' || f.type === 'all') b.res.fire += f.type === 'all' ? 0.5 : f.amt;
  }
  return b;
}
const FISTS = { name: 'Fists', speed: 4, family: 'fists' };
const FAMILY_DMG = { dagger: 0.75, greatsword: 1.15 };
function weapon() { return (player.equip.weapon && ITEMS[player.equip.weapon]) || FISTS; }
function weaponSpeed() { return weapon().speed || 4; }
function addXp(skill, amt, quiet) {
  const before = lvl(skill);
  player.skills[skill] = Math.min(xpForLevel(MAX_LEVEL) * 2, player.skills[skill] + amt);
  const after = lvl(skill);
  if (!quiet) { if (floaters.length > 5) floaters.shift(); floaters.push({ text: `+${Math.round(amt)} ${SKILL_INFO[skill].name}`, t: now(), color: SKILL_INFO[skill].color }); }
  if (after > before) {
    dirty.auto = true;
    chat(`Congratulations! Your ${SKILL_INFO[skill].name} level is now ${after}.`, '#ffd34a');
    if (!quiet) { banner(`${SKILL_INFO[skill].name} level ${after}!`); ui.levelUp(skill, after, before); }
    if (typeof loreEvent === 'function') loreEvent('level', skill, after);
    if (skill === 'vitality') player.hp += after - before;
  }
  dirty.skills = true;
}

// inventory
const invCount = (id) => player.inv.reduce((n, s) => n + (s && s.id === id ? s.qty : 0), 0);
const freeSlots = () => player.inv.filter((s) => !s).length;
function addItem(id, qty = 1) {
  const it = ITEMS[id];
  if (it.stack) {
    const s = player.inv.find((s) => s && s.id === id);
    if (s) { s.qty += qty; dirty.inv = true; return true; }
    const i = player.inv.indexOf(null); if (i < 0) return false;
    player.inv[i] = { id, qty }; dirty.inv = true; return true;
  }
  if (freeSlots() < qty) return false;
  for (let k = 0; k < qty; k++) player.inv[player.inv.indexOf(null)] = { id, qty: 1 };
  dirty.inv = true; return true;
}
function removeItem(id, qty = 1) {
  if (invCount(id) < qty) return false;
  if (ITEMS[id].stack) { const s = player.inv.find((s) => s && s.id === id); s.qty -= qty; if (s.qty <= 0) player.inv[player.inv.indexOf(s)] = null; }
  else for (let i = player.inv.length - 1; i >= 0 && qty > 0; i--) if (player.inv[i] && player.inv[i].id === id) { player.inv[i] = null; qty--; }
  dirty.inv = true; return true;
}
const FISH_TOOLS = ['net', 'rod', 'harpoon'];
function toolFits(it, tool) { return it.tool === tool || (it.tool === 'any_fish' && FISH_TOOLS.includes(tool)); }
function bestTool(tool) {
  let best = null;
  player.inv.forEach((s) => { if (!s) return; const it = ITEMS[s.id]; if (toolFits(it, tool) && meetsReq(it) && (!best || it.tier > best.tier)) best = it; });
  return best;
}
function meetsReq(it) { return (!it.req || Object.entries(it.req).every(([s, l]) => lvl(s) >= l)) && (!it.quest || questGate(it.quest)); }
// Quest points: each finished quest is worth QUESTS[q].qp. Some gear can only be worn once a quest (or every quest) is done.
const questDone = (q) => player.quests[q] >= QUESTS[q].done;
function questPoints() { return Object.keys(QUESTS).reduce((a, q) => a + (questDone(q) ? QUESTS[q].qp || 0 : 0), 0); }
const QP_MAX = Object.values(QUESTS).reduce((a, q) => a + (q.qp || 0), 0);
// "Every quest" (the Cape of Deeds) means every quest in every expansion (data.js EXPANSIONS). A new expansion adds to
// the list, so cape owners lose the right to wear it until they finish the new content; they keep the cape itself.
const questExpansion = (q) => QUESTS[q].expansion || QUESTS[q].series || 'base';
const CAPE_QUESTS = Object.keys(QUESTS).filter((q) => QUESTS[q].cat !== 'mini' && EXPANSIONS.some((e) => e.id === questExpansion(q))); // miniquests don't count
const CAPE_QP = CAPE_QUESTS.reduce((a, q) => a + (QUESTS[q].qp || 0), 0);
function questGate(g) { return g === 'all' ? CAPE_QUESTS.every(questDone) : questDone(g); }
// Per-expansion progress toward the Cape of Deeds: [{ id, name, done, total, left: [quest names] }]
function capeProgress() {
  return EXPANSIONS.map((e) => {
    const qs = CAPE_QUESTS.filter((q) => questExpansion(q) === e.id);
    return { id: e.id, name: e.name, done: qs.filter(questDone).length, total: qs.length, left: qs.filter((q) => !questDone(q)).map((q) => QUESTS[q].name) };
  }).filter((p) => p.total);
}
const capeUnfinished = () => capeProgress().filter((p) => p.done < p.total);
// Take off anything the player may no longer wear (e.g. the Cape of Deeds after a new expansion ships).
// The item is kept: back to the pack, or the bank if the pack is full. Runs on load and every few ticks.
function dressCheck() {
  let changed = false;
  Object.entries(player.equip).forEach(([slot, id]) => {
    if (!id || !ITEMS[id] || !ITEMS[id].quest || meetsReq(ITEMS[id])) return;
    player.equip[slot] = null; changed = true;
    const where = addItem(id) ? 'pack' : ((player.bank[id] = (player.bank[id] || 0) + 1), 'bank');
    if (id === 'cape_of_deeds') {
      const todo = capeUnfinished().map((p) => `${p.name} (${p.done}/${p.total})`).join(', ');
      chat(`New deeds have come to Mireholt. Your Cape of Deeds is in your ${where} until you finish: ${todo}.`, '#ffd34a');
    } else chat(`You can't wear your ${ITEMS[id].name} right now (${reqText(ITEMS[id])}). It's in your ${where}.`, '#ffd34a');
  });
  if (changed) dirty.equip = dirty.inv = true;
  return changed;
}

// ---------- pathfinding (BFS, 8-dir, no corner cutting) ----------
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function canStep(x, y, dx, dy) {
  if (!walkable(x + dx, y + dy)) return false;
  if (dx && dy) return walkable(x + dx, y) && walkable(x, y + dy);
  return true;
}
function findPath(sx, sy, goal, maxNodes = MAP_W * MAP_H) {
  if (goal(sx, sy)) return [];
  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  const start = sy * MAP_W + sx; prev[start] = start;
  const q = [start]; let head = 0;
  while (head < q.length && head < maxNodes) {
    const cur = q[head++], cx = cur % MAP_W, cy = (cur / MAP_W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy, ni = ny * MAP_W + nx;
      if (!inb(nx, ny) || prev[ni] !== -1 || !canStep(cx, cy, dx, dy)) continue;
      prev[ni] = cur;
      if (goal(nx, ny)) { const path = []; let c = ni; while (c !== start) { path.unshift([c % MAP_W, (c / MAP_W) | 0]); c = prev[c]; } return path; }
      q.push(ni);
    }
  }
  return null;
}
// adjacent without reaching around wall corners
function adjacent(ax, ay, bx, by) {
  const dx = Math.abs(ax - bx), dy = Math.abs(ay - by);
  if (Math.max(dx, dy) !== 1) return false;
  if (dx && dy) return groundWalkable(ax, by) || groundWalkable(bx, ay);
  return true;
}
function walkTo(goal) {
  let sx = player.x, sy = player.y, keep = [];
  if (player.path.length && (player.px !== player.x || player.py !== player.y)) { [sx, sy] = player.path[0]; keep = [player.path[0]]; }
  const p = findPath(sx, sy, goal);
  if (p === null) return false;
  player.path = keep.concat(p); return true;
}

const dirty = { inv: true, skills: true, equip: true, quests: true, auto: true };

// ---------- inventory, equipment, bank, shop ----------
function dropItem(i) {
  const s = player.inv[i]; if (!s) return;
  player.inv[i] = null; dirty.inv = true;
  groundItems.push({ kind: 'ground', id: s.id, qty: s.qty, x: player.x, y: player.y, expires: tick + 200 });
}
function eat(i) {
  const s = player.inv[i]; if (!s) return; const it = ITEMS[s.id]; if (!it.heal) return;
  if (tick < player.delayUntil) return;
  if (trialRule('nofood')) { chat('No eating in this week\'s trial!', '#ff8a7a'); return; }
  player.inv[i] = null; dirty.inv = true; player.ateAt = now(); player.ateId = s.id;
  const mult = 1 + (perk('vitality', 'nourished') ? 0.1 : 0) + bonuses().foodBonus;
  const before = player.hp; player.hp = Math.min(maxHp(), player.hp + Math.round(it.heal * mult));
  let msg = `You eat the ${it.name.toLowerCase()}. It heals ${player.hp - before} hitpoints.`;
  if (it.buff) { player.buff = { type: it.buff.type, amt: it.buff.amt, until: tick + it.buff.ticks, from: s.id }; msg += ' ' + BUFF_TEXT[it.buff.type]; }
  chat(msg);
  player.delayUntil = tick + 2; player.nextAttack = Math.max(player.nextAttack, tick + 2); dirty.skills = true;
}
const BUFF_TEXT = { regen: 'You feel warm and restored.', acc: 'Your aim sharpens.', str: 'You feel strong.', def: 'You feel sturdy.', poisonRes: 'Venom won\'t bite as hard.', fireRes: 'Heat won\'t burn as badly.', all: 'You feel ready for anything.' };
function buffLabel() { const f = player.buff; if (!f || tick >= f.until) return null; return `${ITEMS[f.from] ? ITEMS[f.from].name : 'Meal'} (${Math.ceil((f.until - tick) * TICK_MS / 1000)}s)`; }
function reqText(it) { return [...Object.entries(it.req || {}).map(([k, l]) => `${SKILL_INFO[k].name} level ${l}`), ...(it.quest ? [it.quest === 'all' ? 'every quest in every expansion finished' : `to finish ${QUESTS[it.quest].name}`] : [])].join(' and '); }
function equipItem(i) {
  const s = player.inv[i]; if (!s) return; const it = ITEMS[s.id]; if (!it.slot) return;
  if (!meetsReq(it)) { chat(`You need ${reqText(it)} to equip that.`, '#ff8a7a'); return; }
  // two-handed weapons and shields can't be held together
  const clash = it.twoHanded ? 'offhand' : it.slot === 'offhand' && player.equip.weapon && ITEMS[player.equip.weapon].twoHanded ? 'weapon' : null;
  const old = player.equip[it.slot];
  if (clash && player.equip[clash]) {
    const spare = freeSlots() + 1 - (old ? 1 : 0); // the slot freed by the item being equipped
    if (spare < 1) { chat('You need a free inventory space to swap that.', '#ff8a7a'); return; }
  }
  player.equip[it.slot] = s.id; player.inv[i] = old ? { id: old, qty: 1 } : null;
  if (clash && player.equip[clash]) { const off = player.equip[clash]; player.equip[clash] = null; addItem(off); chat(`You put away your ${ITEMS[off].name.toLowerCase()}${it.twoHanded ? ' to hold this with both hands' : ''}.`, '#c8c0a8'); }
  dirty.inv = dirty.equip = true;
}
function unequip(slot) {
  const id = player.equip[slot]; if (!id) return;
  if (!addItem(id)) { chat('Your inventory is full.', '#ff8a7a'); return; }
  player.equip[slot] = null; dirty.equip = true;
}
function maxHitNow(b = bonuses()) {
  const w = weapon(), mul = w.dmgMul || FAMILY_DMG[w.family] || 1;
  return Math.max(1, Math.floor((1 + Math.floor((lvl('strength') + b.str) / 5)) * mul)) + (perk('strength', 'overpower') ? 1 : 0);
}
function bestFoodSlot() { let bi = -1; player.inv.forEach((s, i) => { if (s && ITEMS[s.id].heal && (bi < 0 || ITEMS[s.id].heal > ITEMS[player.inv[bi].id].heal)) bi = i; }); return bi; }
function deposit(id, n) {
  const have = invCount(id); const q = n ? Math.min(n, have) : have; if (!q) return;
  removeItem(id, q); player.bank[id] = (player.bank[id] || 0) + q; ui.bankChanged();
}
function withdraw(id, n) {
  const have = player.bank[id] || 0; let q = Math.min(n, have);
  if (!ITEMS[id].stack) q = Math.min(q, freeSlots());
  if (!q) { chat('Your inventory is full.', '#ff8a7a'); return; }
  addItem(id, q); player.bank[id] -= q; if (player.bank[id] <= 0) delete player.bank[id];
}
const shopStock = (id) => (SHOPS[id] || SHOPS.pell).stock;
const buyPrice = (id, shop = 'pell') => Math.max(1, Math.ceil(ITEMS[id].value * 1.3 * (shop === 'pell' && typeof hasFlag === 'function' && hasFlag('pell_discount') ? 0.9 : 1)));
const sellPrice = (id) => Math.floor(ITEMS[id].value * 0.6);
function buy(id, shop = 'pell') {
  const p = buyPrice(id, shop);
  if (invCount('coins') < p) { chat('You don\'t have enough coins.', '#ff8a7a'); return; }
  if (!freeSlots()) { chat('Your inventory is full.', '#ff8a7a'); return; }
  removeItem('coins', p); addItem(id); chat(`You buy a ${ITEMS[id].name.toLowerCase()} for ${p} coins.`);
}
function sell(i) {
  const s = player.inv[i]; if (!s || s.id === 'coins') return; const it = ITEMS[s.id];
  if (it.quest) { chat('You should hold on to that.', '#ff8a7a'); return; }
  const p = sellPrice(s.id) * s.qty; player.inv[i] = null; dirty.inv = true; if (p) addItem('coins', p);
  chat(`You sell the ${it.name.toLowerCase()} for ${p} coins.`);
}

// ---------- quests & bounties (rules) ----------
// Quest kill objectives come from QUESTS[q].kills: count kills of that creature while the quest is on that stage.
function questKill(type) {
  Object.entries(QUESTS).forEach(([q, d]) => (d.kills || []).forEach((k) => {
    if (k.monster !== type || player.quests[q] !== k.stage || (player.qdata[k.key] || 0) >= k.n) return;
    player.qdata[k.key] = (player.qdata[k.key] || 0) + 1; dirty.quests = true;
    if (player.qdata[k.key] === k.n) { chat(k.done, '#ffd34a'); if (k.advance) questStage(q, k.stage + 1); }
  }));
}
// Move a quest on to a stage (never back). Story entries tied to that stage unlock in the Chronicle.
function questStage(q, n) {
  if (!QUESTS[q] || (player.quests[q] || 0) >= n) return false;
  player.quests[q] = Math.min(n, QUESTS[q].done); dirty.quests = true;
  if (typeof loreEvent === 'function') loreEvent('stage', q + ':' + player.quests[q]);
  return true;
}
// Can this quest be started? (requirements in QUESTS[q].req)
function questOpen(q) {
  return questReqs(q).every((x) => x.ok);
}
// Each requirement of a quest, as text with whether you meet it (for the journal and the quest giver).
function questReqs(q) {
  const r = QUESTS[q].req || {}, out = [];
  if (r.qp) out.push({ text: `${r.qp} renown`, ok: questPoints() >= r.qp });
  [...(r.quest ? [r.quest] : []), ...(r.quests || [])].forEach((q2) => out.push({ text: `Finish ${QUESTS[q2].name}`, ok: questDone(q2) }));
  if (r.cb) out.push({ text: `Combat level ${r.cb}`, ok: combatLevel() >= r.cb });
  [...(r.skill ? [r.skill] : []), ...(r.skills || [])].forEach(([sk, l]) => out.push({ text: `${SKILL_INFO[sk].name} level ${l}`, ok: lvl(sk) >= l }));
  return out;
}
function questReward(q, items, xp, coins) {
  // paid once per character, whatever happens to the quest state afterwards (no duplicate rewards)
  if (player.qrew && player.qrew[q]) return false;
  (player.qrew || (player.qrew = {}))[q] = 1;
  const S = typeof QUEST_SCRIPTS !== 'undefined' && QUEST_SCRIPTS[q]; if (S && S.reward) (S.reward.flags || []).forEach(setFlag);
  (QUESTS[q].reveals || []).forEach((r) => discoverQuest(r));
  items.forEach((id) => { if (!addItem(id)) { player.bank[id] = (player.bank[id] || 0) + 1; chat(`${ITEMS[id].name} was sent to your bank (inventory full).`); } });
  Object.entries(xp).forEach(([s, a]) => addXp(s, a));
  if (coins) addItem('coins', coins);
  chat(`Quest complete: ${QUESTS[q].name}!`, '#8ad08a'); banner('Quest complete!'); dirty.quests = true;
  if (typeof deedEvent === 'function') deedEvent('quest', q);
}
function rollBounty() {
  const cb = combatLevel();
  const pool = BOUNTY_POOL.filter((b) => (b.minCb ? cb >= b.minCb : true) && (b.minSkill ? lvl(b.minSkill[0]) >= b.minSkill[1] : true));
  const b = pool[Math.floor(rnd() * pool.length)]; const n = ri(b.n[0], b.n[1]);
  const coins = Math.round(n * b.reward * (1 + Math.min(player.streak, 10) * 0.1));
  return { kind: b.kind, target: b.target, n, progress: 0, coins, skill: b.skill, xp: Math.round(n * b.reward * 2.5) };
}
function bountyProgress(kind, target, n = 1) {
  if (typeof deedEvent === 'function') deedEvent(kind, target, n); // area, daily and weekly tasks, clue trails (deeds.js)
  const b = player.bounty; if (!b || b.kind !== kind || b.target !== target || b.progress >= b.n) return;
  b.progress = Math.min(b.n, b.progress + n); dirty.quests = true;
  if (b.progress >= b.n) chat('Bounty task done! Return to the Bounty board for your reward.', '#8ad08a');
}

// ---------- world interaction ----------
function entityAt(x, y) {
  return monsters.find((m) => !m.dead && m.x === x && m.y === y)
    || npcs.find((n) => n.x === x && n.y === y)
    || objects.find((o) => o.x === x && o.y === y)
    || nodes.find((n) => n.x === x && n.y === y)
    || (typeof loreSpotAt === 'function' && loreSpotAt(x, y))
    || (typeof qspotAt === 'function' && qspotAt(x, y))
    || groundItems.slice().reverse().find((g) => g.x === x && g.y === y)
    || monsters.find((m) => !m.dead && m.def.boss && cheb(m.x, m.y, x, y) <= 1);
}
function interact(e) {
  player.target = null;
  switch (e.kind) {
    case 'npc': case 'lore': case 'qspot': ui.interact(e); break; // dialogue lives in the UI layer for now
    case 'obj':
      if (e.type === 'shrine') { wakeSister(e); break; }
      if (e.type === 'reliquary') { openReliquary(e); break; }
      if (e.type === 'brazier') { lightBrazier(e); break; }
      if (player.auto && autoObj(e)) break;
      ui.interact(e); // bank, furnace, anvil, range, board open UI panels
      break;
    case 'node': startGather(e); break;
    case 'ground': {
      const i = groundItems.indexOf(e); if (i < 0) return;
      if (!addItem(e.id, ITEMS[e.id].stack ? e.qty : 1)) { chat('Your inventory is full.', '#ff8a7a'); return; }
      groundItems.splice(i, 1); break;
    }
    case 'monster': player.combat = e; player.target = e; break;
  }
}
function startGather(n) {
  const d = NODES[n.type];
  if (tick < n.depletedUntil) { chat('There\'s nothing left here right now.', '#c8c0a8'); return; }
  if (lvl(d.skill) < d.level) { chat(`You need a ${SKILL_INFO[d.skill].name} level of ${d.level} to do that.`, '#ff8a7a'); return; }
  const tool = bestTool(d.tool);
  if (!tool) { chat(`You need ${d.tool === 'axe' ? 'an axe' : d.tool === 'pick' ? 'a pickaxe' : 'a fishing net'} for that. Pell sells them.`, '#ff8a7a'); return; }
  if (!freeSlots()) { chat('Your inventory is full.', '#ff8a7a'); return; }
  player.action = { type: 'gather', node: n, next: tick + d.speed };
  if (!player.auto) chat(d.skill === 'woodcutting' ? 'You swing your axe at the tree.' : d.skill === 'mining' ? 'You swing your pickaxe at the rock.' : 'You cast out your net.', '#c8c0a8');
}

// ---------- combat ----------
function hitChance(attLvl, acc, defLvl, defB) {
  const a = (attLvl + 8) * (acc + 64), d = (defLvl + 8) * (defB + 64);
  return clamp(0.15 + 0.8 * a / (a + d), 0.05, 0.95);
}
// Share of an enemy's defence level that this attack ignores (maces, Crushing blows).
// Spears strike from two tiles away (straight or diagonal line, nothing in between).
function reachOf() { return weapon().family === 'spear' ? 2 : 1; }
function inReach(x, y, tx, ty, reach = reachOf()) {
  if (adjacent(x, y, tx, ty)) return true;
  if (reach < 2) return false;
  const dx = tx - x, dy = ty - y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2 || (dx && dy && Math.abs(dx) !== Math.abs(dy)) || (!dx && !dy) || (Math.abs(dx) === 1 || Math.abs(dy) === 1)) return false;
  return walkable(x + dx / 2, y + dy / 2) && !monsterAt(x + dx / 2, y + dy / 2);
}
// War axes and greatswords can land critical hits (x1.5).
const CRIT = { waraxe: 0.12, greatsword: 0.06 };
// Share of damage soaked by armoured creatures after your armour piercing.
function armourSoak(m) { return (m.def.armour || 0) * (1 - Math.min(1, pierceNow() * 1.5)); }
function pierceNow() { return (weapon().pierce || 0) + (perk('strength', 'crushing') ? 0.1 : 0); }
function playerHitChance(m, b = bonuses()) {
  let c = hitChance(lvl('attack'), b.acc, m.def.def * (1 - pierceNow()), 0);
  if (perk('attack', 'weaponMastery')) c += 0.05;
  if (perk('attack', 'openingStrike') && player.lastFoe !== m) c *= 1.25;
  return clamp(c, 0.05, 0.97);
}
function playerAttack(m) {
  const b = bonuses(), maxHit = maxHitNow(b);
  let dmg = 0;
  let crit = false;
  if (rnd() < playerHitChance(m, b)) {
    let raw = 1 + Math.floor(rnd() * maxHit);
    if (rnd() < (CRIT[weapon().family] || 0)) { raw = Math.floor(raw * 1.5) + 1; crit = true; }
    const soak = armourSoak(m); if (soak) raw = Math.max(1, Math.round(raw * (1 - soak)));
    if (m.guardUntil > tick) raw = Math.ceil(raw / 2); // Maren's guard
    dmg = Math.min(m.hp, raw);
  }
  player.lastFoe = m;
  m.hp -= dmg; splat(m.x, m.y, dmg, false, false, crit ? 'crit' : dmg ? '' : 'miss');
  m.hitAt = now();
  if (!m.target && m.def.pack) callPack(m);
  player.swing = now();
  if (!m.target) m.target = true;
  // Stagger: a heavy hit pushes back the enemy's next attack
  if (dmg && perk('strength', 'stagger') && dmg >= maxHit * 0.75) m.nextAttack = Math.max(m.nextAttack, tick + 1) + 1;
  if (dmg) { addXp(player.style, dmg * 4); addXp('vitality', dmg * 1.4); }
  if (dmg && typeof setActive === 'function') {
    // Farshot set: Twin strike
    if (setActive('farshot') && m.hp > 0 && rnd() < 0.25) { const d2 = Math.min(m.hp, 1 + Math.floor(rnd() * Math.max(1, Math.floor(maxHit / 2)))); m.hp -= d2; splat(m.x, m.y, d2, false, false, 'crit'); addXp(player.style, d2 * 4); addXp('vitality', d2 * 1.4); dmg += d2; }
    // Hexweave set: Siphon
    if (setActive('hexweave') && player.hp < maxHp()) { const heal = Math.floor(dmg / 4) + (rnd() < (dmg % 4) / 4 ? 1 : 0); if (heal) { player.hp = Math.min(maxHp(), player.hp + heal); splat(player.x, player.y, heal, true, false, 'heal'); dirty.skills = true; } }
    if (typeof kindleburst === 'function') kindleburst(m); // Cinderforged set (varkh.js)
  }
  if (m.hp <= 0) killMonster(m);
}
function blockChance() {
  const sh = player.equip.offhand && ITEMS[player.equip.offhand];
  if (!sh || !sh.def) return 0;
  return perk('defence', 'block3') ? 0.2 : perk('defence', 'block2') ? 0.15 : perk('defence', 'block1') ? 0.1 : 0;
}
function monsterAttack(m) {
  const b = bonuses();
  let dmg = 0, blocked = false;
  if (rnd() < hitChance(m.def.att, 0, lvl('defence'), m.def.vigil === 'magic' ? b.def / 2 : b.def)) dmg = 1 + Math.floor(rnd() * m.def.maxHit);
  if (dmg && m.def.ambush && !m.struck) dmg = Math.round(dmg * m.def.ambush);
  m.struck = true;
  if (dmg && rnd() < blockChance()) { dmg = Math.floor(dmg / 2); blocked = true; }
  m.swingAt = now(); if (!adjacent(m.x, m.y, player.x, player.y)) m.shotAt = now();
  hurtPlayer(dmg, blocked);
  // Thornblade set: Briarback
  if (dmg && !player.dead && typeof setActive === 'function' && setActive('thornblade') && !m.dead) { const back = Math.min(m.hp, Math.max(1, Math.round(dmg * 0.3))); m.hp -= back; splat(m.x, m.y, back, false, false, 'thorn'); if (!m.target) m.target = true; if (m.hp <= 0) { killMonster(m); return; } }
  if (dmg && !blocked) {
    const dot = m.def.venom ? ['poison', m.def.venom] : m.def.burn ? ['fire', m.def.burn] : null;
    if (dot && rnd() < 0.35) addDot(dot[0], dot[1], m.def.name);
    if (m.def.drain) { const heal = Math.max(1, Math.round(dmg * m.def.drain)); m.hp = Math.min(m.def.hp, m.hp + heal); splat(m.x, m.y, heal, false, false, 'heal'); }
  }
  if (player.autoRetaliate && !player.combat && !player.target && !player.path.length && !player.action) { player.combat = m; player.target = m; }
}
// Area attacks: element 'poison' (venom), 'fire' (molten rock) or 'crush' (slams). Resistances and perks reduce them.
function hazardDamage(h) {
  let d = ri(h.dmg[0], h.dmg[1]); const b = bonuses();
  let cut = perk('defence', 'bracing') ? 0.15 : 0;
  if (h.element === 'poison') cut += b.res.poison + (perk('vitality', 'hardy') ? 0.1 : 0);
  if (h.element === 'fire') cut += b.res.fire + (perk('vitality', 'hardy') ? 0.1 : 0);
  return Math.round(d * (1 - Math.min(0.75, cut)));
}
// Damage over time (venom, burns): one hit every 2 ticks, cut by resistances like hazards.
function addDot(element, [lo, hi, ticks], from) {
  const cur = player.dots.find((d) => d.element === element);
  if (cur) { cur.until = tick + ticks; return; }
  player.dots.push({ element, lo, hi, until: tick + ticks, from });
  chat(element === 'poison' ? `The ${from.toLowerCase()} has poisoned you!` : `The ${from.toLowerCase()} sets you alight!`, element === 'poison' ? '#8ad04a' : '#ff9a4a'); dirty.skills = true;
}
function dotTick() {
  for (let i = player.dots.length - 1; i >= 0; i--) {
    const d = player.dots[i];
    if (tick >= d.until) { player.dots.splice(i, 1); dirty.skills = true; continue; }
    if (tick % 2 === 0) { const dmg = hazardDamage({ dmg: [d.lo, d.hi], element: d.element }); if (dmg) { player.hp = Math.max(0, player.hp - dmg); splat(player.x, player.y, dmg, true, false, d.element); dirty.skills = true; if (player.hp <= 0) die(); } }
  }
}
// A pack creature calls its kin when attacked.
function callPack(m) {
  m.target = true;
  monsters.forEach((o) => { if (o !== m && !o.dead && o.type === m.type && !o.target && cheb(o.x, o.y, m.x, m.y) <= m.def.pack) { o.target = true; } });
  chat(`The ${m.def.name.toLowerCase()} howls, and its pack answers!`, '#ff9a7a');
}
// Telegraphed specials for ordinary creatures (bosses use bossTick).
function creatureTick(m) {
  const d = m.def;
  if (d.slam && m.attacks && m.attacks % d.slam.every === 0 && m.slamAt !== m.attacks) {
    m.slamAt = m.attacks;
    const tiles = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tiles.push([m.x + dx, m.y + dy]);
    hazards.push({ tiles, at: tick + 3, dmg: d.slam.dmg, color: '140,200,80', src: m, element: 'crush' });
    chat(`The ${d.name.toLowerCase()} raises its roots — step away!`, '#b8e07a');
  }
  if (d.blink && m.target && tick % d.blink === 0 && cheb(m.x, m.y, player.x, player.y) <= 2) {
    const spots = DIRS.map(([dx, dy]) => [player.x + dx * 2, player.y + dy * 2]).filter(([x, y]) => walkable(x, y) && !monsterAt(x, y) && cheb(x, y, m.sx, m.sy) <= 10);
    if (spots.length) { const [x, y] = spots[Math.floor(rnd() * spots.length)]; m.x = m.px = x; m.y = m.py = y; m.blinkAt = now(); }
  }
}
function hurtPlayer(dmg, blocked) {
  if (player.dead) return;
  if (trialRule('fragile')) dmg = Math.ceil(dmg * 1.25);
  player.hp = Math.max(0, player.hp - dmg); splat(player.x, player.y, dmg, true, blocked); dirty.skills = true;
  if (player.hp <= 0) die();
}
// kind: '' normal, 'miss', 'crit', 'heal', 'poison', 'fire'
function splat(x, y, dmg, onPlayer, blocked, kind = '') { splats.push({ x, y, dmg, t: now(), p: onPlayer, blocked: !!blocked, kind, off: (rnd() - 0.5) * 10 }); }
function killMonster(m) {
  m.dead = true; m.target = false; m.respawnAt = tick + Math.round(m.def.respawn * 1000 / TICK_MS);
  if (player.combat === m) { player.combat = null; player.target = null; }
  player.kc[m.type] = (player.kc[m.type] || 0) + 1;
  m.diedAt = now();
  if (m.def.deathBurst) { const tiles = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tiles.push([m.x + dx, m.y + dy]); hazards.push({ tiles, at: tick + 2, dmg: m.def.deathBurst, color: '255,140,40', src: m, element: 'fire' }); chat(`The ${m.def.name.toLowerCase()} flares as it dies — move!`, '#ffba4a'); }
  const drops = rollLoot('monster:' + m.type);
  lootDrops(drops).forEach((d) => groundItems.push({ kind: 'ground', id: d.id, qty: d.qty, x: m.x, y: m.y, expires: tick + (ITEMS[d.id].quest ? 500 : d.p < 0.01 ? 400 : 200), loot: true }));
  announceLoot(drops, `${m.def.name} drops`);
  questKill(m.type);
  trialKill(m); rollPet(m.def.boss ? m.type : 'combat');
  if (m.def.boss) { chat(`You have defeated ${m.def.name}! Kill count: ${player.kc[m.type]}.`, '#ffd34a'); banner(`${m.def.name} defeated!`); }
  if (m.type === 'mirewyrm') hazards.length = 0;
  if (m.def.vigil && typeof sisterSlain === 'function') sisterSlain(m);
  bountyProgress('kill', m.type);
  if (m.temp) monsters.splice(monsters.indexOf(m), 1);
}
function die() {
  stopAuto('Auto stopped because you were defeated.', '#ff8a7a');
  trialFail(); player.dead = true; player.dots = []; chat('You collapse... and wake up in Brackenford, aching but alive. Your belongings are safe.', '#ff8a7a');
  banner('You were defeated'); hazards.length = 0; if (player.vigil) player.vigil = { slain: {}, active: null };
  for (let i = monsters.length - 1; i >= 0; i--) if (monsters[i].temp) monsters.splice(i, 1);
  player.respawnAt = tick + 3; // about 1.8s, handled in gameTick
}

// boss mechanics
function bossTick(m) {
  if (!m.target || player.dead) return;
  m.special++;
  if (m.def.vigil) return sisterTick(m);
  if (m.type === 'varkh') return varkhTick(m);
  if (m.type === 'gnarltusk') return gnarlTick(m);
  if (m.type === 'mirewyrm') {
    const phase2 = m.hp < m.def.hp / 2;
    if (m.special % 6 === 0) {
      // phase 2 spits a spread: where you stand and one step around you
      const tiles = [[player.x, player.y]]; if (phase2) DIRS.slice(0, 4).forEach(([dx, dy]) => { if (rnd() < 0.5) tiles.push([player.x + dx, player.y + dy]); });
      hazards.push({ tiles, at: tick + 3, dmg: [5, 9], color: '90,220,80', src: m, element: 'poison' }); m.windupAt = now();
      chat(phase2 ? 'The Mirewyrm sprays venom everywhere!' : 'The Mirewyrm rears back and spits venom!', '#8ad04a');
    }
    if (m.special % 10 === 5) {
      // tail sweep: the ring around the wyrm, telegraphed
      const tiles = []; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2 || (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && (dx || dy))) tiles.push([m.x + dx, m.y + dy]);
      hazards.push({ tiles: tiles.filter(([x, y]) => Math.abs(x - m.x) + Math.abs(y - m.y) <= 2), at: tick + 3, dmg: [4, 8], color: '120,180,90', src: m, element: 'crush' }); m.windupAt = now();
      chat('The Mirewyrm coils its tail — get clear!', '#b8e07a');
    }
    if (!m.summoned && m.hp < m.def.hp / 2) {
      m.summoned = true; chat('The Mirewyrm shrieks, and crawlers boil out of the mud!', '#ff8a7a');
      [[-2, 0], [2, 0], [0, 2]].forEach(([dx, dy]) => { const x = m.x + dx, y = m.y + dy; if (walkable(x, y) && !monsterAt(x, y)) { const c = addMonster('crawler', x, y, true); c.target = true; } });
    }
  } else if (m.type === 'golem') {
    const enraged = m.hp < m.def.hp * 0.3;
    if (m.special % (enraged ? 5 : 7) === 0) {
      const tiles = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tiles.push([m.x + dx, m.y + dy]);
      hazards.push({ tiles, at: tick + 3, dmg: [10, 17], color: '255,90,40', src: m, element: 'crush' }); m.windupAt = now();
      chat('The Colossus raises its fists — get clear!', '#ff9a4a');
    }
    if (m.special % 9 === 4) {
      const tiles = [[player.x, player.y]]; for (let i = 0; i < 3; i++) tiles.push([player.x + ri(-2, 2), player.y + ri(-2, 2)]);
      hazards.push({ tiles, at: tick + 3, dmg: [5, 9], color: '255,170,40', src: m, element: 'fire' });
      chat('Molten rock rains from the ceiling!', '#ffba4a');
    }
    if (enraged && !m.enraged) { m.enraged = true; chat('The Colossus glows white-hot with rage!', '#ff6a3a'); }
  }
}

// ---------- tick ----------
let tick = 0;
function respawnPlayer() {
  const home = onIsle(player.x) ? ISLE_START : SPAWN;
  Object.assign(player, { x: home.x, y: home.y, px: home.x, py: home.y, path: [], target: null, action: null, combat: null, hp: maxHp(), dead: false, respawnAt: 0 });
  monsters.forEach((m) => { m.target = false; if (m.def.boss && !m.dead) m.hp = m.def.hp; });
  dirty.skills = true;
}
function gameTick() {
  tick++;
  if (player.dead && tick >= player.respawnAt) respawnPlayer();
  // player
  if (!player.dead) {
    autoTick(); trialTick(); travelTick(); if (typeof vigilTick === 'function') vigilTick(); if (typeof deedsTick === 'function') deedsTick(); if (typeof crownTick === 'function') crownTick();
    if (player.autoEat && player.hp <= maxHp() * 0.45 && (player.combat || player.auto || hazards.length) && tick >= player.delayUntil) { const fi = bestFoodSlot(); if (fi >= 0) eat(fi); }
    const t = player.target;
    if (t && tick >= (player.holdUntil || 0)) {
      const gone = (t.kind === 'monster' && t.dead) || (t.kind === 'ground' && !groundItems.includes(t));
      if (gone) { player.target = null; player.combat = null; }
      else if (!player.path.length) {
        const there = t.kind === 'ground' ? (player.x === t.x && player.y === t.y) : t.kind === 'monster' ? inReach(player.x, player.y, t.x, t.y) : adjacent(player.x, player.y, t.x, t.y);
        if (there) { if (t.kind !== 'monster' || player.combat !== t) interact(t); }
        else if (t.kind === 'monster') { player.combat = null; if (!walkTo((x, y) => inReach(x, y, t.x, t.y))) { player.target = null; chat('I can\'t reach that.', '#ff8a7a'); } }
        else if (!walkTo((x, y) => t.kind === 'ground' ? x === t.x && y === t.y : adjacent(x, y, t.x, t.y))) player.target = null;
      }
    }
    const c = player.combat;
    if (c && !c.dead && !player.path.length && inReach(player.x, player.y, c.x, c.y) && tick >= player.nextAttack) {
      playerAttack(c); player.nextAttack = tick + weaponSpeed();
    }
    const a = player.action;
    if (a && !player.path.length && tick >= a.next) {
      if (a.type === 'gather') gatherStep(a); else if (a.type === 'craft') craftStep(a);
    }
    if (player.dots.length) dotTick();
    if (tick >= player.regenAt) { player.regenAt = tick + regenInterval(); if (player.hp < maxHp()) { player.hp++; dirty.skills = true; } }
    const f = player.buff;
    if (f && tick >= f.until) { player.buff = null; dirty.skills = true; }
    else if (f && (f.type === 'regen') && tick % 4 === 0 && player.hp < maxHp()) { player.hp = Math.min(maxHp(), player.hp + f.amt); dirty.skills = true; }
  }
  // monsters
  for (const m of monsters.slice()) {
    if (m.dead) {
      if (!m.temp && tick >= m.respawnAt) { Object.assign(m, { dead: false, hp: m.def.hp, x: m.sx, y: m.sy, px: m.sx, py: m.sy, target: false, special: 0, summoned: false, enraged: false, struck: false, attacks: 0 }); }
      continue;
    }
    const d = cheb(m.x, m.y, player.x, player.y);
    if (!m.target && m.def.aggressive && !player.dead && d <= 3 && combatLevel() <= m.def.level * 2 + 2 && lineOk(m)) m.target = true;
    if (m.target) {
      if (player.dead || cheb(m.x, m.y, m.sx, m.sy) > 12 || d > 14) { m.target = false; if (!m.def.boss) m.hp = Math.min(m.def.hp, m.hp); else m.hp = m.def.hp; continue; }
      if (m.def.boss) bossTick(m); else creatureTick(m);
      if (m.def.passive) continue;
      const inRange = adjacent(m.x, m.y, player.x, player.y) || (m.def.range && d <= m.def.range);
      if (inRange) { if (tick >= m.nextAttack) { m.attacks = (m.attacks || 0) + 1; monsterAttack(m); m.nextAttack = tick + (m.enraged ? m.def.speed - 2 : m.def.speed); } }
      else stepToward(m, player.x, player.y);
    } else {
      if (m.x !== m.sx || m.y !== m.sy) { if (cheb(m.x, m.y, m.sx, m.sy) > 4 || rnd() < 0.3) stepToward(m, m.sx, m.sy); }
      if (rnd() < 0.12 && !m.def.boss) { const [dx, dy] = DIRS[Math.floor(rnd() * 8)]; const nx = m.x + dx, ny = m.y + dy; if (cheb(nx, ny, m.sx, m.sy) <= 4 && monsterCanStep(m, dx, dy)) { m.x = nx; m.y = ny; } }
    }
  }
  // hazards
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i];
    if (tick >= h.at) {
      if (!player.dead && h.tiles.some(([x, y]) => x === player.x && y === player.y)) hurtPlayer(hazardDamage(h));
      hazards.splice(i, 1);
    }
  }
  // ground items expire, nodes respawn handled by time check
  for (let i = groundItems.length - 1; i >= 0; i--) if (tick >= groundItems[i].expires) groundItems.splice(i, 1);
  if (tick % 10 === 0) { checkMilestones(); dressCheck(); if (typeof discoveryTick === 'function') discoveryTick(); }
  if (!player.dead && typeof tutorialTick === 'function') tutorialTick(); // goals.js: the guided start
  if (tick % 33 === 0) ui.persist();
}
function regenInterval() { return Math.max(4, (perk('vitality', 'regen2') ? 8 : perk('vitality', 'regen1') ? 12 : 16) - bonuses().regen); }
function lineOk(m) { return cheb(m.x, m.y, m.sx, m.sy) <= 8; }
function monsterCanStep(m, dx, dy) {
  const nx = m.x + dx, ny = m.y + dy;
  if (!canStep(m.x, m.y, dx, dy) || monsterAt(nx, ny) || (nx === player.x && ny === player.y)) return false;
  if (typeof inGlade === 'function' && inGlade(nx, ny) !== !!m.def.vigil) return false; // the sisters stay in their glade, nothing else wanders in
  if (typeof inCrown === 'function' && inCrown(nx, ny) !== !!m.def.crown) return false; // Varkh and his imps stay in the Cinder Crown
  if ((m.type === 'briar_boar' || m.type === 'gnarltusk') && typeof inThornwood === 'function' && !inThornwood(nx, ny)) return false; // boars keep to the Thornwood
  const t = tileAt(nx, ny);
  if (m.type === 'crawler' || m.type === 'mirewyrm') return t === T.MUD;
  if (m.type === 'golem') return t === T.CAVE;
  if (t === T.FLOOR) return false;
  return true;
}
function stepToward(m, tx, ty) {
  let best = null, bd = cheb(m.x, m.y, tx, ty) + Math.hypot(m.x - tx, m.y - ty) * 0.01;
  for (const [dx, dy] of DIRS) {
    if (!monsterCanStep(m, dx, dy)) continue;
    const nd = cheb(m.x + dx, m.y + dy, tx, ty) + Math.hypot(m.x + dx - tx, m.y + dy - ty) * 0.01;
    if (nd < bd) { bd = nd; best = [dx, dy]; }
  }
  if (best) { m.x += best[0]; m.y += best[1]; }
}
function gatherChance(d, tool) {
  const bonus = (d.skill === 'fishing' ? FISH_TOOL_BONUS : TOOL_BONUS)[tool.tier] || 0;
  return clamp((0.25 + (lvl(d.skill) - d.level) * 0.015 + bonus) * nodeEase(d), 0.05, 0.85);
}
// Higher-level resources are harder to gather, so level 50 takes real commitment while early levels stay quick.
// Level 1 nodes are untouched; level 50 trees and rocks gather at x0.29 (fishing, with weaker tools, x0.44). See docs/PROGRESSION.md.
function nodeEase(d) { return d.level <= 1 ? 1 : 1 / (1 + d.level / (d.skill === 'fishing' ? 40 : 20)); }
// Chance of one extra primary item per success (gathering perks at 20 and 40).
// Lights in the Hollowdeep reward: with Doran's lamps lit, Hollowdeep rocks give a second ore 10% of the time.
const lampLit = (d) => (d.skill === 'mining' && /Hollowdeep/.test(d.where || '') && questDone('hollow') ? 0.1 : 0);
function bountifulChance(skill) { return perk(skill, 'bountiful2') ? 0.2 : perk(skill, 'bountiful1') ? 0.1 : 0; }
// Expected secondary finds per success, also used by offline progress and guides.
function secondaryRolls(d) { return lootOdds('node:' + d.type).map((r) => ({ id: r.id, p: r.avg })); }
function gatherStep(a) {
  const n = a.node, d = NODES[n.type];
  if (tick < n.depletedUntil) { player.action = null; return; }
  if (!freeSlots()) { chat('Your inventory is too full to hold any more.', '#ff8a7a'); player.action = null; return; }
  const tool = bestTool(d.tool); if (!tool) { player.action = null; return; }
  player.swing = now();
  const chance = gatherChance(d, tool);
  a.next = tick + d.speed;
  if (rnd() < chance) {
    addItem(d.item); addXp(d.skill, d.xp); bountyProgress('gather', d.item); rollPet(d.skill);
    if (!player.auto) chat(`You get some ${ITEMS[d.item].name.toLowerCase()}.`, '#c8c0a8');
    if (freeSlots() && rnd() < bountifulChance(d.skill) + lampLit(d)) { addItem(d.item); bountyProgress('gather', d.item); }
    const finds = rollLoot('node:' + n.type).filter((x) => {
      if (!addItem(x.id, x.qty)) { chat(`You find ${ITEMS[x.id].name.toLowerCase()} but have no room for it.`, '#ff8a7a'); return false; }
      if (x.p >= 0.01) chat(`You find ${ITEMS[x.id].name.toLowerCase()}!`, '#c8e0a8');
      return true;
    });
    announceLoot(finds);
    if (d.deplete && rnd() < d.deplete) { n.depletedUntil = tick + Math.round(d.respawn * 1000 / TICK_MS); player.action = null; }
  }
}
const CRAFT_MODES = { cook: 'range', smelt: 'furnace', smith: 'anvil', bench: 'bench' };
const hasNeeds = (r, count = invCount) => Object.entries(r.needs).every(([id, n]) => count(id) >= n);
function burnChance(r) {
  let b = Math.max(0, 0.45 - (lvl('cooking') - r.level) * 0.035);
  if (perk('cooking', 'steadyHand')) b *= 0.75;
  const hands = player.equip.hands && ITEMS[player.equip.hands]; if (hands && hands.cookSafe) b *= 1 - hands.cookSafe; // Wren's mittens
  return b;
}
function craftStep(a) {
  const r = a.r, skill = STATIONS[CRAFT_MODES[a.mode]].skill;
  a.next = tick + (a.mode === 'smith' || a.mode === 'bench' ? 3 : 2); player.swing = now();
  if (lvl(skill) < r.level || !hasNeeds(r)) { player.action = null; return; }
  if (r.quest && !questDone(r.quest)) { chat(`You don't know how to make that yet. (${QUESTS[r.quest].name})`, '#ff8a7a'); player.action = null; return; }
  const ids = Object.keys(r.needs);
  ids.forEach((id, k) => {
    let n = r.needs[id];
    if (a.mode === 'smith' && id.endsWith('_bar') && rnd() < (perk('smithing', 'saveBar2') ? 0.15 : perk('smithing', 'saveBar1') ? 0.1 : 0)) { n -= 1; chat('Your careful work saves a bar.', '#8ad08a'); }
    if (a.mode === 'cook' && k > 0 && perk('cooking', 'thrifty') && rnd() < 0.1) n -= 1;
    if (n > 0) removeItem(id, n);
  });
  if (a.mode === 'cook' && rnd() < burnChance(r)) { addItem('burnt_fish'); chat('You accidentally burn it.', '#c8c0a8'); }
  else {
    addItem(r.out); addXp(skill, r.xp); bountyProgress('gather', r.out); rollPet(skill);
    if (a.mode !== 'cook') chat(`You make ${/^[aeiou]/i.test(ITEMS[r.out].name) ? 'an' : 'a'} ${ITEMS[r.out].name.toLowerCase()}.`, '#c8c0a8');
  }
  if (--a.left <= 0) player.action = null;
}
// Open a sunken casket (weighted, one reward).
function openCasket(i) {
  const s = player.inv[i]; if (!s || s.id !== 'sunken_casket') return;
  player.inv[i] = null; dirty.inv = true;
  const drops = rollLoot('treasure:sunken_casket'); giveLoot(drops);
  drops.forEach((d) => chat(`Inside the casket: ${d.qty > 1 ? d.qty + ' × ' : ''}${ITEMS[d.id].name}.`, RARITY_COLOUR[d.rarity]));
  announceLoot(drops, 'Inside the casket:');
  return drops[0] && drops[0].id;
}
// Level 50 mastery reward: one item and a title per skill, claimable once.
function claimMastery(skill) {
  const m = MASTERY[skill]; if (!m || lvl(skill) < MAX_LEVEL || player.mastery[skill]) return false;
  player.mastery[skill] = Date.now(); player.title = m.title;
  if (!addItem(m.item)) player.bank[m.item] = (player.bank[m.item] || 0) + 1;
  chat(`${SKILL_INFO[skill].name} mastery! You receive the ${ITEMS[m.item].name} and the title "${m.title}".`, '#ffd34a'); banner(`${SKILL_INFO[skill].name} mastered!`);
  dirty.inv = dirty.skills = true; return true;
}

// ---------- movement (gameplay position; the renderer only interpolates monsters) ----------
const WALK_SECS_PER_TILE = 0.3;
function stepPlayer(dt) {
  if (!player.path.length || player.dead) return;
  let step = dt / WALK_SECS_PER_TILE;
  while (step > 0 && player.path.length) {
    const [nx, ny] = player.path[0]; const dx = nx - player.px, dy = ny - player.py, dist = Math.hypot(dx, dy);
    if (dist <= step) { player.px = nx; player.py = ny; player.x = nx; player.y = ny; player.path.shift(); step -= dist; }
    else { player.px += dx / dist * step; player.py += dy / dist * step; step = 0; }
  }
}
// What the player is visibly doing, for animations: both renderers use it, and the server sends it to other players.
// kind: chop | mine | net | rod | harpoon | cook | smelt | hammer | bench | attack | eat. at: the tile being worked.
// cycle: ms between strokes (matches the real action timing), so each impact lands with the actual gather or hit.
const FISH_ANIM = { net: 'net', rod: 'rod', harpoon: 'harpoon' };
const CRAFT_ANIM = { cook: 'cook', smelt: 'smelt', smith: 'hammer', bench: 'bench' };
function activityOf() {
  const p = player; if (!p || p.dead) return null;
  if (now() - (p.ateAt || -1e9) < 900) return { kind: 'eat', at: null, cycle: 900, tool: p.ateId };
  if (p.combat && !p.combat.dead) { const w = weapon(); return { kind: 'attack', family: w.family || null, style: p.style, at: [p.combat.x, p.combat.y], cycle: weaponSpeed() * TICK_MS, tool: p.equip.weapon }; }
  const a = p.action;
  if (a && a.type === 'gather') {
    const d = NODES[a.node.type], t = bestTool(d.tool);
    return { kind: d.skill === 'woodcutting' ? 'chop' : d.skill === 'mining' ? 'mine' : FISH_ANIM[d.tool] || 'net', at: [a.node.x, a.node.y], cycle: d.speed * TICK_MS, tool: t ? Object.keys(ITEMS).find((k) => ITEMS[k] === t) : null };
  }
  if (a && a.type === 'craft') {
    const st = CRAFT_MODES[a.mode], o = objects.find((ob) => ob.type === st && cheb(ob.x, ob.y, p.x, p.y) <= 1);
    return { kind: CRAFT_ANIM[a.mode], at: o ? [o.x, o.y] : null, cycle: (a.mode === 'smith' || a.mode === 'bench' ? 3 : 2) * TICK_MS, tool: a.r.out };
  }
  return null;
}
// Player-chosen target or destination. Taking control always cancels auto.
function targetEntity(e) {
  if (player.auto) stopAuto('Auto stopped. You\'re in control.');
  player.action = null; player.combat = null; ui.reset();
  player.target = e;
  const ok = e.kind === 'ground' ? walkTo((x, y) => x === e.x && y === e.y) : walkTo((x, y) => adjacent(x, y, e.x, e.y));
  if (!ok) { chat('I can\'t reach that.', '#ff8a7a'); player.target = null; }
  return ok;
}
function moveTo(x, y) {
  if (player.auto) stopAuto('Auto stopped. You\'re in control.');
  player.action = null; player.combat = null; player.target = null; ui.reset();
  if (!walkTo((ax, ay) => ax === x && ay === y)) walkTo((ax, ay) => cheb(ax, ay, x, y) <= 1); // nearest reachable tile
}

// ---------- saves: versioned format, validation, migration ----------
// v1 (Mireholt 0.1 to 0.3): flat object, stored under 'mireholt_save_v1'.
// v2 (0.4): adds meta { id, created, gameVersion } and is stored under SAVE_KEY_V2.
function serializeSave(extra = {}) {
  return {
    v: SAVE_VERSION, meta: player.meta, x: player.x, y: player.y, hp: player.hp, skills: player.skills, inv: player.inv, equip: player.equip, bank: player.bank,
    style: player.style, quests: player.quests, qdata: player.qdata, kc: player.kc, bounty: player.bounty, streak: player.streak, bountiesDone: player.bountiesDone,
    autoRetaliate: player.autoRetaliate, auto: player.auto ? { id: player.auto.id } : null, achieved: player.achieved, mastery: player.mastery, collection: player.collection, look: player.look, title: player.title, tut: player.tut, autoEat: player.autoEat,
    pets: player.pets, pet: player.pet, trial: player.trial && { week: player.trial.week, best: player.trial.best, medal: player.trial.medal }, trialMedals: player.trialMedals, seen: player.seen, autoLoot: player.autoLoot, vigils: player.vigils || 0, deeds: player.deeds || null, lore: player.lore || {}, ...(typeof validQuestState === 'function' ? validQuestState(player, player.quests) : {}), savedAt: Date.now(), ...extra,
  };
}
function newMeta() { return { id: 'local-' + Date.now().toString(36) + '-' + Math.floor(rnd() * 1e9).toString(36), created: Date.now(), gameVersion: GAME_VERSION }; }
function migrateSave(s) {
  if (!s || typeof s !== 'object') return null;
  s = JSON.parse(JSON.stringify(s));
  if (!s.v || s.v === 1) { s.meta = { id: 'local-v1-' + (s.savedAt || 0).toString(36), created: s.savedAt || Date.now(), gameVersion: 'pre-0.4', migratedFrom: 1 }; s.v = 2; }
  if (s.v > SAVE_VERSION) return null; // from a newer game version: refuse rather than corrupt it
  return s;
}
const isInt = (n) => Number.isInteger(n);
// Returns { save, issues } with every field forced into a legal shape. Never throws.
function validateSave(raw) {
  const issues = [], s = migrateSave(raw);
  if (!s) return { save: null, issues: ['unreadable or from a newer version'] };
  if (typeof migrateQuests === 'function') migrateQuests(s); // quest content versions (questkit.js)
  const out = { v: SAVE_VERSION, meta: s.meta && typeof s.meta === 'object' ? s.meta : newMeta() };
  const xpCap = xpForLevel(MAX_LEVEL) * 2;
  out.skills = {}; SKILLS.forEach((k) => { const v = s.skills && s.skills[k]; out.skills[k] = typeof v === 'number' && isFinite(v) ? clamp(v, 0, xpCap) : 0; if (v !== undefined && out.skills[k] !== v) issues.push(`skill ${k} clamped`); });
  if (out.skills.vitality < xpForLevel(10)) out.skills.vitality = xpForLevel(10);
  out.inv = new Array(INV_SIZE).fill(null);
  (Array.isArray(s.inv) ? s.inv : []).slice(0, INV_SIZE).forEach((slot, i) => {
    if (!slot) return;
    const it = ITEMS[slot.id];
    if (!it || !isInt(slot.qty) || slot.qty < 1) { issues.push(`inventory slot ${i} dropped`); return; }
    out.inv[i] = { id: slot.id, qty: it.stack ? Math.min(slot.qty, MAX_STACK) : 1 };
  });
  out.equip = emptyEquip();
  Object.keys(out.equip).forEach((k) => { const id = s.equip && s.equip[k]; if (id && ITEMS[id] && ITEMS[id].slot === k) out.equip[k] = id; else if (id) issues.push(`equipment ${k} dropped`); });
  if (out.equip.weapon && ITEMS[out.equip.weapon].twoHanded && out.equip.offhand) { issues.push('off-hand moved to bank (two-handed weapon)'); out._bankOffhand = out.equip.offhand; out.equip.offhand = null; }
  out.bank = {};
  Object.entries(s.bank && typeof s.bank === 'object' ? s.bank : {}).forEach(([id, q]) => { if (ITEMS[id] && isInt(q) && q > 0) out.bank[id] = Math.min(q, MAX_STACK); else issues.push(`bank ${id} dropped`); });
  out.quests = {}; Object.entries(QUESTS).forEach(([q, d]) => { const v = s.quests && s.quests[q]; out.quests[q] = isInt(v) ? clamp(v, 0, d.done) : 0; });
  out.qdata = {}; Object.values(QUESTS).forEach((d) => (d.kills || []).forEach((k) => { const v = s.qdata && s.qdata[k.key]; out.qdata[k.key] = isInt(v) ? clamp(v, 0, k.n) : 0; }));
  out.kc = {}; Object.entries(s.kc || {}).forEach(([m, n]) => { if (MONSTERS[m] && isInt(n) && n > 0) out.kc[m] = n; });
  const b = s.bounty;
  out.bounty = b && (b.kind === 'kill' ? MONSTERS[b.target] : ITEMS[b.target]) && isInt(b.n) && SKILLS.includes(b.skill) ? { kind: b.kind, target: b.target, n: b.n, progress: clamp(b.progress | 0, 0, b.n), coins: Math.max(0, b.coins | 0), skill: b.skill, xp: Math.max(0, b.xp | 0) } : null;
  out.streak = isInt(s.streak) ? Math.max(0, s.streak) : 0;
  out.bountiesDone = isInt(s.bountiesDone) ? Math.max(0, s.bountiesDone) : 0;
  out.style = ['attack', 'strength', 'defence'].includes(s.style) ? s.style : 'attack';
  out.autoRetaliate = s.autoRetaliate !== false; out.autoEat = s.autoEat !== false;
  out.auto = s.auto && typeof ACTS !== 'undefined' && ACTS[s.auto.id] ? { id: s.auto.id } : null;
  if (out._bankOffhand) { out.bank[out._bankOffhand] = (out.bank[out._bankOffhand] || 0) + 1; delete out._bankOffhand; }
  out.mastery = {}; Object.entries(s.mastery || {}).forEach(([k, t]) => { if (MASTERY[k] && out.skills[k] >= xpForLevel(MAX_LEVEL)) out.mastery[k] = typeof t === 'number' ? t : Date.now(); });
  out.look = {}; Object.keys(LOOKS).forEach((k) => { const v = s.look && s.look[k]; out.look[k] = isInt(v) && v >= 0 && v < LOOKS[k].length ? v : 0; });
  // Collection log. Saves from before Block 03 start with what the player already owns (dated 0 = "before the log").
  const logIds = new Set(LOG_ITEMS()); out.collection = {};
  if (s.collection && typeof s.collection === 'object') Object.entries(s.collection).forEach(([id, t]) => { if (logIds.has(id) && typeof t === 'number' && t >= 0) out.collection[id] = t; });
  else [...out.inv.filter(Boolean).map((x) => x.id), ...Object.keys(out.bank), ...Object.values(out.equip).filter(Boolean)].forEach((id) => { if (logIds.has(id)) out.collection[id] = 0; });
  const share = logIds.size ? Object.keys(out.collection).length / logIds.size : 0;
  const okTitle = Object.keys(out.mastery).some((k) => MASTERY[k].title === s.title) || COLLECTION_MILESTONES.some(([need, t]) => t === s.title && share >= need);
  out.title = okTitle ? s.title : null;
  // guided start: keep its step, or decide for saves from before it existed
  out.tut = isInt(s.tut) && (s.tut >= -1 && s.tut < 20 || s.tut >= 100 && s.tut < 120) ? s.tut : typeof tutorialFor === 'function' ? tutorialFor(out) : -1;
  out.achieved = {}; Object.entries(s.achieved || {}).forEach(([k, t]) => { if (MILESTONES.some((m) => m.id === k)) out.achieved[k] = typeof t === 'number' ? t : Date.now(); });
  // pets, weekly trials, travel spots, auto-loot (extras.js)
  out.pets = {}; Object.entries(s.pets && typeof s.pets === 'object' ? s.pets : {}).forEach(([k, t]) => { if (Object.hasOwn(PETS, k) && typeof t === 'number') out.pets[k] = t; });
  out.pet = typeof s.pet === 'string' && out.pets[s.pet] ? s.pet : null;
  const tr = s.trial; out.trial = tr && isInt(tr.week) && isInt(tr.medal) && tr.medal >= 0 && tr.medal <= 3 && (tr.best === null || (typeof tr.best === 'number' && tr.best > 0)) ? { week: tr.week, best: tr.best, medal: tr.medal, active: false, start: null } : null;
  out.trialMedals = {}; [1, 2, 3].forEach((k) => { const v = s.trialMedals && s.trialMedals[k]; if (isInt(v) && v > 0) out.trialMedals[k] = v; });
  out.seen = { brackenford: 1 }; Object.keys(s.seen && typeof s.seen === 'object' ? s.seen : {}).forEach((k) => { if (PLACES.some((p) => p.id === k)) out.seen[k] = 1; });
  out.autoLoot = s.autoLoot !== false;
  out.vigils = isInt(s.vigils) && s.vigils > 0 ? s.vigils : 0;
  out.deeds = typeof validDeeds === 'function' ? validDeeds(s.deeds) : null;
  out.lore = typeof validLore === 'function' ? validLore(s.lore) : {};
  Object.assign(out, typeof validQuestState === 'function' ? validQuestState(s, out.quests) : {});
  out.x = isInt(s.x) ? s.x : SPAWN.x; out.y = isInt(s.y) ? s.y : SPAWN.y; out.hp = isInt(s.hp) ? s.hp : null;
  out.savedAt = typeof s.savedAt === 'number' ? s.savedAt : 0;
  if (typeof s.zoom === 'number') out.zoom = s.zoom;
  return { save: out, issues };
}
// Build `player` from a validated save (or a brand new character when s is null).
function applySave(s) {
  player = newPlayer();
  if (!s) {
    player.meta = newMeta();
    ['bronze_axe', 'bronze_pickaxe', 'fishing_net', 'shrimp', 'shrimp', 'shrimp'].forEach((id) => addItem(id)); addItem('coins', 25);
    Object.assign(player, { x: ISLE_START.x, y: ISLE_START.y, px: ISLE_START.x, py: ISLE_START.y });
    return;
  }
  Object.assign(player, { meta: s.meta, skills: s.skills, inv: s.inv, equip: s.equip, bank: s.bank, style: s.style, quests: s.quests, qdata: s.qdata, kc: s.kc, bounty: s.bounty, streak: s.streak, bountiesDone: s.bountiesDone, autoRetaliate: s.autoRetaliate, achieved: s.achieved, autoEat: s.autoEat, mastery: s.mastery || {}, collection: s.collection || {}, look: s.look || { skin: 0, hair: 0, shirt: 0 }, title: s.title || null, tut: isInt(s.tut) ? s.tut : -1, pets: s.pets || {}, pet: s.pet || null, trial: s.trial || null, trialMedals: s.trialMedals || {}, seen: s.seen || { brackenford: 1 }, autoLoot: s.autoLoot !== false, vigils: s.vigils || 0, deeds: s.deeds || (typeof newDeeds === 'function' ? newDeeds() : null), lore: s.lore || {}, auto: s.auto ? { id: s.auto.id, trip: null } : null });
  if (walkable(s.x, s.y)) Object.assign(player, { x: s.x, y: s.y, px: s.x, py: s.y });
  // still doing the island lessons (or imported mid-way): back to the island
  if (typeof onIslandStep === 'function' && onIslandStep() && !onIsle(player.x)) Object.assign(player, { x: ISLE_START.x, y: ISLE_START.y, px: ISLE_START.x, py: ISLE_START.y });
  // ...and anyone past the lessons belongs on the mainland (e.g. progress brought into multiplayer)
  else if (typeof onIslandStep === 'function' && !onIslandStep() && onIsle(player.x)) Object.assign(player, { x: SPAWN.x, y: SPAWN.y, px: SPAWN.x, py: SPAWN.y });
  player.hp = clamp(s.hp || maxHp(), 1, maxHp());
  Object.assign(player, { qfound: s.qfound || {}, qrew: s.qrew || {}, flags: s.flags || {}, qv: s.qv || {} });
  if (typeof loreSweep === 'function') loreSweep(); // history a returning player has already earned (lore.js)
  dressCheck(); // e.g. a Cape of Deeds worn before a new expansion arrived
}
// How much away-time a save may claim. Clock rollbacks give nothing; the cap stops clock-forward abuse going past 8h.
function awayTime(savedAt, nowMs = Date.now()) { const d = nowMs - (savedAt || nowMs); return d > 0 ? Math.min(d, OFFLINE_CAP_MS) : 0; }
