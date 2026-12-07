// Cellbound — extras: skilling pets, weekly boss trials, quick travel and auto-loot.
// No DOM access: this file runs in the browser, the Node tests and the multiplayer server (engine.gen.js).
'use strict';

// ---------- pets ----------
// One pet per skill, plus one per boss. A pet is cosmetic: it follows you and shows off the grind.
// Chance per success is 1 in `rate`, up to twice as likely at level 50.
const PETS = {
  squirrel: { name: 'Bramble', kind: 'squirrel', from: 'woodcutting', rate: 3000, c: '#b0602a', desc: 'A squirrel who hoards the best acorns. Found while chopping trees.' },
  mole: { name: 'Pebble', kind: 'mole', from: 'mining', rate: 3000, c: '#5a4e5e', desc: 'A mole with a nose for ore. Found while mining.' },
  otter: { name: 'Ripple', kind: 'otter', from: 'fishing', rate: 3000, c: '#7a5634', desc: 'An otter pup that steals your bait. Found while fishing.' },
  chick: { name: 'Cinder', kind: 'chick', from: 'cooking', rate: 2500, c: '#f0b040', desc: 'A chick that likes the warm side of the range. Found while cooking.' },
  beetle: { name: 'Rivet', kind: 'beetle', from: 'smithing', rate: 2500, c: '#4a6a8a', desc: 'A beetle with a shell like hammered steel. Found while smithing.' },
  hound: { name: 'Scrap', kind: 'hound', from: 'combat', rate: 4000, c: '#8a7a6a', desc: 'A scruffy pup that follows brave adventurers home. Found while fighting.' },
  wyrmling: { name: 'Murk', kind: 'wyrm', from: 'mirewyrm', rate: 40, c: '#2f8a4a', desc: 'A baby Mirewyrm. Defeat the Mirewyrm for a chance.' },
  colossling: { name: 'Ember', kind: 'golem', from: 'golem', rate: 40, c: '#c86a3a', desc: 'A pebble-sized Colossus. Defeat the Cinder Colossus for a chance.' },
  kindle: { name: 'Kindle', kind: 'wisp', from: 'varkh', rate: 50, c: '#ff8a3a', desc: 'A spark that slipped out of Varkh\'s crown. Defeat Varkh for a chance.' },
  wisp: { name: 'Vesper', kind: 'wisp', from: 'vigil', rate: 60, c: '#b8a0ff', desc: 'A candle-wisp from the Vigil Glade. Open the Vigil reliquary for a chance.' },
};
const petFrom = (from) => Object.keys(PETS).find((k) => PETS[k].from === from);
function petChance(id) { const p = PETS[id]; const lv = SKILLS.includes(p.from) ? lvl(p.from) : p.from === 'combat' ? combatLevel() : 0; return (1 + Math.min(lv, MAX_LEVEL) / MAX_LEVEL) / p.rate; }
// Roll for the pet tied to a skill or boss, `times` attempts at once (offline progress uses this too).
function rollPet(from, times = 1) {
  const id = petFrom(from); if (!id || player.pets[id] || times <= 0) return null;
  if (rnd() < 1 - Math.pow(1 - petChance(id), times)) { givePet(id); return id; }
  return null;
}
function givePet(id) {
  if (!PETS[id] || player.pets[id]) return;
  player.pets[id] = Date.now(); if (!player.pet) player.pet = id;
  chat(`You have a funny feeling you're being followed... ${PETS[id].name} the ${PETS[id].kind} has joined you!`, '#ffd34a');
  banner(`New pet: ${PETS[id].name}!`); ui.pet(id); dirty.equip = true;
}
function setPet(id) { if (id && !player.pets[id]) return false; player.pet = id || null; dirty.equip = true; return true; }

// ---------- weekly boss trials ----------
// Each week one boss and one twist. Beat the boss as fast as you can: medal by fight time, coins for each new medal.
const TRIAL_BOSSES = { mirewyrm: { medals: [150, 90, 60], coins: 400 }, golem: { medals: [300, 180, 120], coins: 1000 } };
const TRIAL_RULES = {
  standard: { name: 'Standard', desc: 'No twists. Just be quick.' },
  nofood: { name: 'Empty stomach', desc: 'You cannot eat once the fight starts.' },
  fragile: { name: 'Glass bones', desc: 'You take 25% more damage.' },
};
const MEDALS = ['No medal', 'Bronze', 'Silver', 'Gold'];
const WEEK_MS = 7 * 24 * 3600 * 1000, WEEK0 = Date.UTC(2026, 0, 5); // a Monday, 00:00 UTC
const posMod = (a, n) => ((a % n) + n) % n;
function weeklyTrial(t = Date.now()) {
  const w = Math.floor((t - WEEK0) / WEEK_MS), bosses = Object.keys(TRIAL_BOSSES), rules = Object.keys(TRIAL_RULES);
  return { week: w, boss: bosses[posMod(w, bosses.length)], rule: rules[posMod(w * 2 + 1, rules.length)], endsAt: WEEK0 + (w + 1) * WEEK_MS };
}
function trialState() {
  const wt = weeklyTrial();
  if (!player.trial || player.trial.week !== wt.week) player.trial = { week: wt.week, best: null, medal: 0, active: false, start: null };
  return player.trial;
}
function beginTrial() {
  const tr = trialState(), wt = weeklyTrial();
  if (player.dead) return false;
  tr.active = true; tr.start = null;
  chat(`Weekly trial: defeat ${MONSTERS[wt.boss].name} (${TRIAL_RULES[wt.rule].name}: ${TRIAL_RULES[wt.rule].desc}) The clock starts with your first attack.`, '#ffd34a');
  dirty.quests = true; return true;
}
function cancelTrial() { const tr = trialState(); if (!tr.active) return; tr.active = false; tr.start = null; chat('Trial cancelled.', '#c8c0a8'); dirty.quests = true; }
const trialFighting = () => { const tr = player.trial; return !!(tr && tr.active && tr.start !== null); };
const trialRule = (r) => trialFighting() && weeklyTrial().rule === r;
function trialTick() {
  const tr = player.trial; if (!tr || !tr.active) return;
  const wt = weeklyTrial();
  if (tr.week !== wt.week) { tr.active = false; return; }
  const c = player.combat;
  if (tr.start === null && c && !c.dead && c.type === wt.boss) { tr.start = tick; chat('The trial clock is running!', '#ffd34a'); }
  else if (tr.start !== null && !c && !monsters.some((m) => m.type === wt.boss && !m.dead && m.target)) { tr.start = null; chat('You left the fight. The trial clock resets when you attack again.', '#c8c0a8'); }
}
function trialKill(m) {
  const tr = player.trial, wt = weeklyTrial();
  if (!tr || !tr.active || tr.start === null || m.type !== wt.boss) return null;
  const secs = Math.round((tick - tr.start) * TICK_MS / 100) / 10, B = TRIAL_BOSSES[wt.boss];
  const medal = secs <= B.medals[2] ? 3 : secs <= B.medals[1] ? 2 : secs <= B.medals[0] ? 1 : 0;
  let coins = 0;
  for (let k = tr.medal + 1; k <= medal; k++) { coins += B.coins * k; player.trialMedals[k] = (player.trialMedals[k] || 0) + 1; }
  if (coins) player.bank.coins = (player.bank.coins || 0) + coins;
  const pb = tr.best === null || secs < tr.best; if (pb) tr.best = secs;
  tr.medal = Math.max(tr.medal, medal); tr.active = false; tr.start = null;
  chat(`Trial complete in ${secs}s: ${MEDALS[medal]}${pb ? ' (new best this week)' : ''}.${coins ? ` +${coins.toLocaleString('en-GB')} coins to your bank.` : ''}`, '#ffd34a');
  banner(medal ? `${MEDALS[medal]} medal! ${secs}s` : `Trial: ${secs}s`);
  dirty.quests = true; return { secs, medal, coins };
}
function trialFail() { const tr = player.trial; if (tr && tr.active) { tr.active = false; tr.start = null; chat('The trial is lost. Try again whenever you like.', '#ff8a7a'); dirty.quests = true; } }

// ---------- quick travel ----------
// Places you have visited can be travelled to from the map. Brackenford is always known.
const PLACES = [
  { id: 'brackenford', name: 'Brackenford', sub: 'Village, bank and shops' },
  { id: 'eastwatch', name: 'Eastwatch', sub: 'Camp, bank chest and the eastern quests', tile: { x: 82, y: 23 } },
  { id: 'thornwood', name: 'Corin\'s camp', sub: 'The Thornwood: briar boars and Old Gnarltusk (combat 22+)', npc: 'corin', quest: 'thornwood' },
  { id: 'vigil', name: 'Vigil Glade', sub: 'The Vigil Sisters (combat 25+)', tile: { x: 33, y: 39 } },
  { id: 'crown', name: 'Cinder Crown', sub: 'Varkh, the Cinder-Thane (combat 38+)', tile: { x: 78, y: 44 } },
  { id: 'lake', name: 'North lake', sub: 'Shrimp and perch', node: 'shrimp_spot' },
  { id: 'hills', name: 'North-east hills', sub: 'Copper, tin and coal', node: 'copper' },
  { id: 'river', name: 'South-west river', sub: 'Trout', node: 'trout_spot' },
  { id: 'swamp', name: 'South-east swamp', sub: 'Crawlers and the Mirewyrm', node: 'mirewood' },
  { id: 'ashwood', name: 'Ashwood Vale', sub: 'Ash and ironbark trees', node: 'ash' },
  { id: 'quarry', name: 'Ashwood quarry', sub: 'Silver and dense iron', node: 'silver' },
  { id: 'silverpine', name: 'Silverpine Ridge', sub: 'Silverpine and gold', node: 'silverpine' },
  { id: 'hollowdeep', name: 'Hollowdeep cavern', sub: 'Darksteel and elder crystal', node: 'darksteel' },
  { id: 'embervale', name: 'Embervale', sub: 'Emberwood and emberstone', node: 'emberwood' },
  { id: 'grove', name: 'Elder Grove', sub: 'Elderwood and Mistmere', node: 'elderwood' },
];
const placeTiles = {};
function placeTile(id) {
  if (placeTiles[id]) return placeTiles[id];
  const p = PLACES.find((q) => q.id === id); if (!p) return null;
  let cx = SPAWN.x, cy = SPAWN.y; if (p.tile) { cx = p.tile.x; cy = p.tile.y; }
  if (p.npc) { const n = npcs.find((q) => q.id === p.npc); if (n) { cx = n.x; cy = n.y + 1; } }
  if (p.node) { const ns = nodes.filter((n) => n.type === p.node); if (!ns.length) return null; cx = Math.round(ns.reduce((s, n) => s + n.x, 0) / ns.length); cy = Math.round(ns.reduce((s, n) => s + n.y, 0) / ns.length); }
  // nearest free walkable tile to the middle of the area
  const free = (x, y) => walkable(x, y) && !entityAt(x, y);
  for (let r = 0; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    if (free(cx + dx, cy + dy)) return (placeTiles[id] = { x: cx + dx, y: cy + dy });
  }
  return null;
}
function travelTick() {
  if (tick % 3) return;
  PLACES.forEach((p) => {
    if (player.seen[p.id]) return; const t = placeTile(p.id);
    if (t && cheb(player.x, player.y, t.x, t.y) <= 9) { player.seen[p.id] = 1; chat(`New travel spot: ${p.name}. Travel here any time from the map.`, '#8ad0ff'); dirty.quests = true; }
  });
}
function canTravel(id) {
  const t = placeTile(id);
  const p = PLACES.find((q) => q.id === id);
  if (p && p.quest && !questDone(p.quest)) return `Finish ${QUESTS[p.quest].name} to travel there.`;
  if (!t || !player.seen[id]) return 'Visit that place once to unlock travel there.';
  if (player.dead) return 'You can\'t travel right now.';
  if (onIsle(player.x) && player.tut >= 0) return 'Finish the lessons on Firstlight Isle first, or ask Ferryman Osk to sail you across.';
  if ((player.combat && !player.combat.dead) || monsters.some((m) => !m.dead && m.target)) return 'You can\'t travel while something is fighting you.';
  if (tick < (player.travelAt || 0)) return 'You need a moment to catch your breath.';
  return null;
}
function travel(id) {
  const why = canTravel(id); if (why) { chat(why, '#ff8a7a'); return false; }
  const t = placeTile(id), p = PLACES.find((q) => q.id === id);
  if (player.auto) stopAuto();
  ui.reset();
  Object.assign(player, { x: t.x, y: t.y, px: t.x, py: t.y, path: [], target: null, action: null, combat: null, travelAt: tick + 8 });
  chat(`You travel to ${p.name}.`, '#8ad0ff'); ui.travelled(id);
  return true;
}

// ---------- auto-loot ----------
// With auto-loot on, drops from creatures you defeat go straight into your pack; anything that doesn't fit lands on the ground.
function lootDrops(drops) {
  if (!player.autoLoot) return drops;
  const left = drops.filter((d) => !addItem(d.id, d.qty));
  if (left.length < drops.length) dirty.inv = true;
  if (left.length) chat('Your pack is full, so some loot was left on the ground.', '#ff8a7a');
  return left;
}
