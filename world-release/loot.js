// Cellbound central loot engine (Block 03). DOM-free: runs in the browser, in tests and later on the server.
//
// Every reward source is one table in LOOT, keyed '<source>:<id>' (monster, node, treasure, bounty, discovery, quest).
// A table has three kinds of entry, rolled in this order:
//   always: [{ id, min, max }]                  guaranteed every roll
//   drops:  [{ id, p, min, max, ... }]          each rolled independently with probability p
//   pools:  [{ name, p, entries: [{ id, w, min, max }] }]
//            the pool triggers with probability p (default 1), then exactly ONE entry is picked by weight
// Any entry may also carry:
//   enabled: false                               switched off (kept for history, never rolled)
//   cond: { quest, stage, lacks, minLevel }      only rolls when the player is on that quest stage / lacks that item /
//                                                (for node tables) the resource is at least that level
//   boost: { perk: 'skill.key', mul }            chance multiplied when the player has that perk
//   rarity: 'rare'                               override the rarity worked out from the chance
//   log: true                                    counts toward the collection log
// Loot must eventually be generated and validated server-side (Block 04); this file is shared with the server.
'use strict';

const RARITIES = [['common', 1 / 10], ['uncommon', 1 / 50], ['rare', 1 / 250], ['very rare', 1 / 1000], ['legendary', 0]];
const RARITY_COLOUR = { common: '#c8c0a8', uncommon: '#8ad08a', rare: '#6ab0ff', 'very rare': '#c070ff', legendary: '#ffd34a' };

const LOOT = {
  // ---------- monsters ----------
  'monster:rat': { name: 'Giant rat', always: [{ id: 'rat_tail', log: true }], drops: [{ id: 'coins', p: 0.5, min: 1, max: 6 }, { id: 'gnawed_locket', p: 1 / 200, log: true }] },
  'monster:thornling': { name: 'Thornling', drops: [{ id: 'thorn_hide', p: 0.6, log: true }, { id: 'coins', p: 0.7, min: 4, max: 20 }, { id: 'raw_shrimp', p: 0.15 }, { id: 'thornheart_seed', p: 1 / 150, log: true }] },
  'monster:crawler': { name: 'Bog crawler', drops: [{ id: 'coins', p: 0.8, min: 8, max: 35 }, { id: 'raw_eel', p: 0.2 }, { id: 'mire_scale', p: 0.08, log: true }, { id: 'crawler_carapace', p: 1 / 120, log: true }] },
  'monster:wolf': { name: 'Grey wolf', drops: [{ id: 'wolf_pelt', p: 0.7, log: true }, { id: 'coins', p: 0.8, min: 10, max: 45 }, { id: 'iron_ore', p: 0.15 }, { id: 'wolf_fang_charm', p: 1 / 250, log: true }] },
  'monster:ashhound': { drops: [{ id: 'ashhound_hide', p: 0.6, log: true }, { id: 'coins', p: 0.8, min: 15, max: 60 }, { id: 'ash_logs', p: 0.15, min: 1, max: 3 }, { id: 'smoulder_fang', p: 1 / 300, log: true }] },
  'monster:shale_beetle': { drops: [{ id: 'beetle_shell', p: 0.5, log: true }, { id: 'coins', p: 0.7, min: 15, max: 55 }, { id: 'silver_ore', p: 0.25, min: 1, max: 2 }, { id: 'coal', p: 0.25, min: 1, max: 3 }, { id: 'carapace_crusher', p: 1 / 300, log: true }] },
  'monster:pine_stalker': { drops: [{ id: 'stalker_pelt', p: 0.55, log: true }, { id: 'coins', p: 0.8, min: 25, max: 80 }, { id: 'resin', p: 0.2 }, { id: 'stalker_spear', p: 1 / 350, log: true }] },
  'monster:cave_lurker': { drops: [{ id: 'lurker_chitin', p: 0.5, log: true }, { id: 'coins', p: 0.8, min: 30, max: 100 }, { id: 'darksteel_ore', p: 0.12 }, { id: 'venom_ring', p: 1 / 400, log: true }],
    pools: [{ name: 'Cave gems', p: 1 / 25, entries: [{ id: 'fernstone', w: 60 }, { id: 'emberglass', w: 35 }, { id: 'starshard', w: 5 }] }] },
  'monster:cinderling': { drops: [{ id: 'cinder_ash', p: 0.5, log: true }, { id: 'coins', p: 0.85, min: 35, max: 110 }, { id: 'emberstone', p: 0.2 }, { id: 'emberglass', p: 1 / 40 }, { id: 'cinderling_heart', p: 1 / 500, log: true }] },
  'monster:grove_warden': { always: [{ id: 'warden_bark', log: true }], drops: [{ id: 'coins', p: 0.9, min: 60, max: 180 }, { id: 'elderwood_logs', p: 0.3, min: 1, max: 3 }, { id: 'gleamsap', p: 1 / 30 }, { id: 'grove_crown', p: 1 / 400, log: true }] },
  'monster:mist_wraith': { drops: [{ id: 'mist_essence', p: 0.45, log: true }, { id: 'coins', p: 0.9, min: 70, max: 220 }, { id: 'pearl_shell', p: 0.1 }, { id: 'sunken_casket', p: 1 / 40 }, { id: 'wraith_veil', p: 1 / 500, log: true }] },
  'monster:mirewyrm': {
    name: 'Mirewyrm', boss: true,
    always: [{ id: 'mire_scale', min: 2, max: 4 }, { id: 'coins', min: 120, max: 320 }, { id: 'wyrm_eye', cond: { quest: 'mire', stage: 2, lacks: 'wyrm_eye' } }],
    drops: [
      { id: 'raw_eel', p: 0.5, min: 2, max: 4 }, { id: 'glimmer_ore', p: 0.15, min: 1, max: 3 },
      { id: 'mirewyrm_hide', p: 0.1, log: true }, { id: 'wyrmfang', p: 1 / 12, log: true },
      { id: 'mirewyrm_ring', p: 1 / 150, log: true }, { id: 'mire_relic', p: 1 / 500, log: true },
    ],
  },
  'monster:briar_boar': { drops: [{ id: 'boar_hide', p: 0.55, log: true }, { id: 'raw_boar', p: 0.5 }, { id: 'coins', p: 0.8, min: 14, max: 55 }, { id: 'bark', p: 0.15 }, { id: 'gnarlroot_ring', p: 1 / 400, log: true }] },
  'monster:gnarltusk': {
    always: [{ id: 'boar_hide', min: 2, max: 3, log: true }, { id: 'raw_boar', min: 1, max: 3 }, { id: 'coins', min: 90, max: 240 }, { id: 'gnarled_tusk', cond: { quest: 'thornwood', stage: 3, lacks: 'gnarled_tusk' } }],
    drops: [{ id: 'forest_mushroom', p: 0.4, min: 1, max: 3 }, { id: 'tuskbreaker', p: 1 / 30, log: true }, { id: 'gnarlroot_ring', p: 1 / 60, log: true }],
  },
  'monster:golem': {
    name: 'Cinder Colossus', boss: true,
    always: [{ id: 'golem_core', log: true }, { id: 'glimmer_ore', min: 2, max: 5 }, { id: 'coins', min: 300, max: 800 }],
    drops: [{ id: 'emberheart', p: 1 / 15, log: true }, { id: 'cinder_ring', p: 1 / 150, log: true }, { id: 'colossus_eye', p: 1 / 500, log: true }],
  },
  // ---------- the Vigil Sisters (vigil.js): each can drop a piece of her set you don't own yet ----------
  ...Object.fromEntries(['maren', 'sable', 'isolde'].map((s) => {
    const set = { maren: 'thornblade', sable: 'farshot', isolde: 'hexweave' }[s], pieces = { thornblade: ['thornblade_helm', 'thornblade_plate', 'thornblade_legs', 'thornblade'], farshot: ['farshot_hood', 'farshot_coat', 'farshot_legs', 'farshot_glaive'], hexweave: ['hexweave_cowl', 'hexweave_robe', 'hexweave_skirt', 'hexbound_mace'] }[set];
    return ['monster:' + s, { always: [{ id: 'coins', min: 40, max: 110 }], pools: [{ name: 'Sister\'s set piece', p: 1 / 8, entries: pieces.map((id) => ({ id, w: 1, cond: { lacks: id }, log: true })) }] }];
  })),
  'monster:hexmote': { name: 'Hexmote' },
  // ---------- the Cinder Crown (varkh.js) ----------
  'monster:varkh': {
    always: [{ id: 'coins', min: 600, max: 1400 }, { id: 'ember_bar', min: 2, max: 4 }, { id: 'emberstone', min: 3, max: 6 }],
    drops: [{ id: 'sunken_casket', p: 1 / 8 }],
    pools: [{ name: 'Cinderforged piece', p: 1 / 6, entries: ['cinder_helm', 'cinder_plate', 'cinder_legs', 'cinder_gauntlets'].map((id) => ({ id, w: 1, cond: { lacks: id }, log: true })) }],
  },
  'monster:cinder_imp': { name: 'Cinder imp', drops: [{ id: 'coins', p: 0.5, min: 10, max: 40 }] },
  'treasure:vigil_reliquary': {
    name: 'Vigil reliquary',
    always: [{ id: 'coins', min: 250, max: 520 }],
    drops: [
      { id: 'trout', p: 0.6, min: 3, max: 6 }, { id: 'coal', p: 0.4, min: 4, max: 10 }, { id: 'iron_ore', p: 0.4, min: 4, max: 8 },
      { id: 'silver_ore', p: 0.2, min: 2, max: 4 }, { id: 'sunken_casket', p: 1 / 12 }, { id: 'vigil_locket', p: 1 / 60, log: true },
    ],
  },
  // ---------- treasure ----------
  'treasure:sunken_casket': {
    name: 'Sunken casket',
    pools: [{ name: 'Casket reward', entries: [
      { id: 'coins', w: 40, min: 40, max: 200 }, { id: 'pearl_shell', w: 15 }, { id: 'dewstone', w: 15 }, { id: 'fernstone', w: 8 },
      { id: 'silver_ring', w: 8, log: true }, { id: 'gold_bar', w: 6 }, { id: 'emberglass', w: 5 }, { id: 'starshard', w: 1 }, { id: 'kelp', w: 2, min: 3, max: 6 },
    ] }],
  },
  'treasure:clue': {
    name: 'Treasure casket',
    always: [{ id: 'coins', min: 400, max: 1800 }],
    pools: [{ name: 'Trail reward', entries: [
      { id: 'wayfinder_hat', w: 4, log: true }, { id: 'gilded_cape', w: 2, log: true }, { id: 'trailblazer_boots', w: 4, log: true }, { id: 'cartographer_gloves', w: 4, log: true },
      { id: 'compass_amulet', w: 3, log: true }, { id: 'horseshoe_ring', w: 3, log: true }, { id: 'sunken_casket', w: 12 }, { id: 'gold_bar', w: 20, min: 2, max: 4 },
      { id: 'dewstone', w: 20 }, { id: 'fernstone', w: 12 }, { id: 'emberglass', w: 8 }, { id: 'starshard', w: 2 },
    ] }],
  },
  // ---------- bounty board: a small bonus on top of the coin and XP reward ----------
  'bounty:complete': {
    name: 'Bounty bonus',
    drops: [{ id: 'sunken_casket', p: 1 / 10 }],
    pools: [{ name: 'Bounty gem', p: 1 / 8, entries: [{ id: 'dewstone', w: 70 }, { id: 'fernstone', w: 25 }, { id: 'emberglass', w: 5 }] }],
  },
};

// Monster tables take their display name and boss flag from MONSTERS.
Object.keys(LOOT).forEach((k) => { const [src, id] = k.split(':'); if (src === 'monster' && MONSTERS[id]) Object.assign(LOOT[k], { name: MONSTERS[id].name, boss: !!MONSTERS[id].boss }); });

// ---------- gathering tables: resource nodes and fishing spots ----------
// Secondary finds per successful gather. Mining rocks also share one gem pool (1/150, doubled by the Mining 30 perk).
const NODE_FINDS = {
  tree: [{ id: 'forest_mushroom', p: 0.02 }],
  birch: [{ id: 'bark', p: 0.05 }, { id: 'forest_mushroom', p: 0.02 }],
  oak: [{ id: 'bark', p: 0.04 }, { id: 'forest_mushroom', p: 0.03 }],
  ash: [{ id: 'bark', p: 0.05 }],
  willow: [{ id: 'bark', p: 0.04 }],
  ironbark: [{ id: 'bark', p: 0.08 }],
  silverpine: [{ id: 'resin', p: 0.06 }, { id: 'gleamsap', p: 1 / 400 }],
  mirewood: [{ id: 'forest_mushroom', p: 0.05 }, { id: 'gleamsap', p: 1 / 400 }],
  emberwood: [{ id: 'resin', p: 0.05 }, { id: 'gleamsap', p: 1 / 400 }],
  elderwood: [{ id: 'gleamsap', p: 1 / 250 }],
  heartwood: [{ id: 'gleamsap', p: 1 / 120 }],
  shrimp_spot: [{ id: 'kelp', p: 0.03 }, { id: 'sunken_casket', p: 1 / 500 }, { id: 'sealed_bottle', p: 1 / 120, cond: { quest: 'bottle', stage: 0, lacks: 'sealed_bottle' } }],
  perch_spot: [{ id: 'kelp', p: 0.04 }, { id: 'sunken_casket', p: 1 / 500 }, { id: 'sealed_bottle', p: 1 / 120, cond: { quest: 'bottle', stage: 0, lacks: 'sealed_bottle' } }],
  trout_spot: [{ id: 'sunken_casket', p: 1 / 400 }],
  silverfin_spot: [{ id: 'kelp', p: 0.04 }, { id: 'pearl_shell', p: 1 / 200 }],
  pike_spot: [{ id: 'sunken_casket', p: 1 / 300 }],
  eel_spot: [{ id: 'pearl_shell', p: 1 / 250 }],
  stoneback_spot: [{ id: 'sunken_casket', p: 1 / 300 }],
  emberfin_spot: [{ id: 'pearl_shell', p: 1 / 200 }],
  ghost_carp_spot: [{ id: 'sunken_casket', p: 1 / 250 }],
  elderfin_spot: [{ id: 'pearl_shell', p: 1 / 150 }],
  lakefish_spot: [{ id: 'sunken_casket', p: 1 / 150 }, { id: 'pearl_shell', p: 1 / 100 }],
};
const LOG_FINDS = { bark: 1, resin: 1, forest_mushroom: 1, gleamsap: 1, kelp: 1, pearl_shell: 1, sunken_casket: 1 };
const TREASURE_PERK = { sunken_casket: 1, pearl_shell: 1 };
const GEM_POOL = { name: 'Gems', p: 1 / 150, boost: { perk: 'mining.gemEye', mul: 2 }, entries: [
  { id: 'dewstone', w: 60, log: true }, { id: 'fernstone', w: 25, cond: { minLevel: 15 }, log: true },
  { id: 'emberglass', w: 12, cond: { minLevel: 30 }, log: true }, { id: 'starshard', w: 3, cond: { minLevel: 45 }, log: true },
] };
Object.entries(NODES).forEach(([type, d]) => {
  if (!['woodcutting', 'mining', 'fishing'].includes(d.skill)) return;
  const drops = (NODE_FINDS[type] || []).map((x) => ({ ...x, log: !!LOG_FINDS[x.id], boost: d.skill === 'fishing' && TREASURE_PERK[x.id] ? { perk: 'fishing.treasure', mul: 2 } : undefined }));
  d.type = type;
  LOOT['node:' + type] = { name: d.name, skill: d.skill, level: d.level, drops, pools: d.skill === 'mining' ? [GEM_POOL] : [] };
});
// Kept for older code and docs: the gem pool as a plain list.
const GEM_CHANCE = GEM_POOL.p;
const GEMS = GEM_POOL.entries.map((x) => ({ id: x.id, minLevel: (x.cond && x.cond.minLevel) || 1, w: x.w }));

// ---------- formatting ----------
function rarityOf(p) { for (const [r, min] of RARITIES) if (p >= min) return r; return 'legendary'; }
// 100%, 50%, 15%, 1/50, 1/1,000
function fmtChance(p) {
  if (p >= 1) return '100%';
  if (p >= 0.1) return `${+(p * 100).toFixed(1)}%`;
  if (p <= 0) return 'never';
  return '1/' + Math.round(1 / p).toLocaleString('en-GB');
}
const lootQtyText = (e) => e.min ? (e.min === e.max ? String(e.min) : `${e.min}–${e.max}`) : '1';

// ---------- conditions and boosts ----------
function lootCondOk(c, t) {
  if (!c) return true;
  if (c.quest && (player.quests[c.quest] || 0) !== c.stage) return false;
  if (c.lacks && (invCount(c.lacks) || player.bank[c.lacks] || Object.values(player.equip).includes(c.lacks))) return false;
  if (c.minLevel && (!t || (t.level || 0) < c.minLevel)) return false;
  return true;
}
function lootBoost(e) { if (!e.boost) return 1; const [s, k] = e.boost.perk.split('.'); return perk(s, k) ? e.boost.mul : 1; }
const live = (e, t) => e.enabled !== false && lootCondOk(e.cond, t);
const qtyOf = (e) => e.min ? ri(e.min, e.max) : 1;
const avgQty = (e) => e.min ? (e.min + e.max) / 2 : 1;

// ---------- rolling ----------
// Returns [{ id, qty, p, rarity, log }] for one roll of the table. p is the chance that produced the item.
function rollLoot(key) {
  const t = LOOT[key]; if (!t) return [];
  const out = [];
  const push = (e, p) => out.push({ id: e.id, qty: qtyOf(e), p, rarity: e.rarity || rarityOf(p), log: !!e.log });
  (t.always || []).forEach((e) => { if (live(e, t)) push(e, 1); });
  (t.drops || []).forEach((e) => { if (!live(e, t)) return; const p = Math.min(1, e.p * lootBoost(e)); if (rnd() < p) push(e, p); });
  (t.pools || []).forEach((pool) => {
    if (pool.enabled === false || !lootCondOk(pool.cond, t)) return;
    const pp = Math.min(1, (pool.p === undefined ? 1 : pool.p) * lootBoost(pool));
    if (rnd() >= pp) return;
    const es = pool.entries.filter((e) => live(e, t)), tw = es.reduce((n, e) => n + e.w, 0); if (!tw) return;
    let r = rnd() * tw;
    for (const e of es) { if ((r -= e.w) < 0) { push(e, pp * e.w / tw); break; } }
  });
  return out;
}
// Chance of each item per roll, and the average quantity per roll. Used by offline progress, guides, docs and simulations.
function lootOdds(key) {
  const t = LOOT[key]; if (!t) return [];
  const rows = [];
  const add = (e, p, kind, pool) => rows.push({ id: e.id, p, avg: p * avgQty(e), qty: lootQtyText(e), kind, pool, rarity: e.rarity || rarityOf(p), log: !!e.log, cond: e.cond, enabled: e.enabled !== false });
  (t.always || []).forEach((e) => add(e, lootCondOk(e.cond, t) && e.enabled !== false ? 1 : 0, 'always'));
  (t.drops || []).forEach((e) => add(e, live(e, t) ? Math.min(1, e.p * lootBoost(e)) : 0, 'drop'));
  (t.pools || []).forEach((pool) => {
    const pp = pool.enabled === false || !lootCondOk(pool.cond, t) ? 0 : Math.min(1, (pool.p === undefined ? 1 : pool.p) * lootBoost(pool));
    const es = pool.entries.filter((e) => live(e, t)), tw = es.reduce((n, e) => n + e.w, 0);
    pool.entries.forEach((e) => add(e, tw && live(e, t) ? pp * e.w / tw : 0, 'pool', pool.name));
  });
  return rows;
}
// The published table as players see it (ignores the player's quest stage and perks).
function publishedLoot(key) {
  const t = LOOT[key]; if (!t) return [];
  const rows = [];
  (t.always || []).forEach((e) => { if (e.enabled !== false) rows.push({ id: e.id, qty: lootQtyText(e), p: 1, chance: e.cond && e.cond.quest ? 'Quest' : '100%', rarity: 'always', log: !!e.log, note: e.cond && e.cond.quest ? 'Only while the quest needs it' : '' }); });
  (t.drops || []).forEach((e) => { if (e.enabled !== false) rows.push({ id: e.id, qty: lootQtyText(e), p: e.p, chance: fmtChance(e.p), rarity: e.rarity || rarityOf(e.p), log: !!e.log, note: e.boost ? 'Doubled by a perk' : '' }); });
  (t.pools || []).forEach((pool) => {
    const pp = pool.p === undefined ? 1 : pool.p, es = pool.entries.filter((e) => e.enabled !== false), tw = es.reduce((n, e) => n + e.w, 0);
    es.forEach((e) => { const p = pp * e.w / tw; rows.push({ id: e.id, qty: lootQtyText(e), p, chance: fmtChance(p), rarity: e.rarity || rarityOf(p), log: !!e.log, pool: pool.name, note: (e.cond && e.cond.minLevel ? `Level ${e.cond.minLevel}+ resources` : '') + (pool.boost ? (e.cond ? '; ' : '') + 'doubled by a perk' : '') }); });
  });
  return rows;
}

// ---------- collection log ----------
const LOG_GROUPS = [
  { name: 'Bosses', keys: ['monster:mirewyrm', 'monster:golem'] },
  { name: 'Vigil Sisters', keys: ['monster:maren', 'monster:sable', 'monster:isolde', 'treasure:vigil_reliquary'] },
  { name: 'Cinder Crown', keys: ['monster:varkh'] },
  { name: 'Treasure trails', keys: ['treasure:clue'] },
  { name: 'Creatures', keys: ['monster:rat', 'monster:thornling', 'monster:crawler', 'monster:wolf'] },
  { name: 'Eastern creatures', keys: ['monster:ashhound', 'monster:shale_beetle', 'monster:pine_stalker', 'monster:cave_lurker', 'monster:cinderling', 'monster:grove_warden', 'monster:mist_wraith'] },
  { name: 'Woodcutting', skill: 'woodcutting' },
  { name: 'Mining', skill: 'mining' },
  { name: 'Fishing', skill: 'fishing' },
  { name: 'Treasure', keys: ['treasure:sunken_casket'] },
];
// [{ group, entries: [{ key, name, items: [id], kc }] }], each item listed once, under its first source.
function collectionLog() {
  const seen = new Set();
  return LOG_GROUPS.map((gp) => {
    const keys = gp.keys || Object.keys(LOOT).filter((k) => LOOT[k].skill === gp.skill);
    const ids = [];
    keys.forEach((k) => publishedLoot(k).forEach((r) => { if (r.log && !seen.has(r.id)) { seen.add(r.id); ids.push(r.id); } }));
    return { group: gp.name, items: ids, kcKeys: keys.filter((k) => k.startsWith('monster:')) };
  }).filter((gp) => gp.items.length);
}
const LOG_ITEMS = () => collectionLog().flatMap((gp) => gp.items);
const COLLECTION_MILESTONES = [[0.1, 'Collector', 500], [0.25, 'Curator', 2000], [0.5, 'Archivist', 6000], [0.75, 'Keeper of Relics', 15000], [1, 'Loremaster', 50000]];
function collectionProgress() { const all = LOG_ITEMS(); const got = all.filter((id) => player.collection[id]).length; return { got, total: all.length, share: all.length ? got / all.length : 0 }; }
// Mark an item as collected (first time only). Returns true when it is a new entry.
function logItem(id) {
  if (player.collection[id] || !LOG_ITEMS().includes(id)) return false;
  const before = collectionProgress().share;
  player.collection[id] = Date.now();
  if (typeof loreEvent === 'function') loreEvent('item', id);
  chat(`New collection log entry: ${ITEMS[id].name}.`, '#ffd34a'); ui.collection(id);
  const after = collectionProgress().share;
  COLLECTION_MILESTONES.forEach(([share, title, coins]) => {
    if (before < share && after >= share) {
      addItem('coins', coins) || (player.bank.coins = (player.bank.coins || 0) + coins);
      if (!player.title || COLLECTION_MILESTONES.some(([, t]) => t === player.title)) player.title = title;
      chat(`Collection milestone: ${Math.round(share * 100)}% complete! ${coins.toLocaleString('en-GB')} coins and the title "${title}".`, '#ffd34a'); banner(`Collection ${Math.round(share * 100)}%: ${title}`);
    }
  });
  dirty.skills = dirty.inv = true; return true;
}
// Put rolled loot straight into the inventory, or the bank when there's no room.
function giveLoot(drops) { drops.forEach((d) => { if (!addItem(d.id, d.qty)) player.bank[d.id] = (player.bank[d.id] || 0) + d.qty; }); dirty.inv = true; }
// Feedback for anything rolled from a table: chat line, rare banner and sound, collection log.
function announceLoot(drops, verb = 'You find') {
  drops.forEach((d) => {
    if (d.log) logItem(d.id);
    const rare = d.p < 1 / 100 && d.rarity !== 'always';
    if (rare) { chat(`${verb} ${d.qty > 1 ? d.qty + ' × ' : ''}${ITEMS[d.id].name}! (${d.rarity}, ${fmtChance(d.p)})`, RARITY_COLOUR[d.rarity]); banner(`Rare drop: ${ITEMS[d.id].name}`); ui.rareDrop(d); }
  });
}

// ---------- checks ----------
// Problems in the loot data: unknown items, bad chances, bad quantities. Empty list = valid.
function validateLoot() {
  const issues = [];
  for (const [k, t] of Object.entries(LOOT)) {
    const chk = (e, where) => {
      if (!ITEMS[e.id]) issues.push(`${k} ${where}: unknown item ${e.id}`);
      if (e.min !== undefined && !(e.min >= 1 && e.max >= e.min)) issues.push(`${k} ${where}: bad quantity ${e.min}-${e.max} for ${e.id}`);
      if (e.cond && e.cond.quest && !QUESTS[e.cond.quest]) issues.push(`${k} ${where}: unknown quest ${e.cond.quest}`);
      if (e.boost && !/^\w+\.\w+$/.test(e.boost.perk)) issues.push(`${k} ${where}: bad boost ${e.boost.perk}`);
    };
    (t.always || []).forEach((e) => chk(e, 'always'));
    (t.drops || []).forEach((e) => { chk(e, 'drop'); if (!(e.p > 0 && e.p <= 1)) issues.push(`${k}: chance ${e.p} for ${e.id}`); });
    (t.pools || []).forEach((pool) => {
      if (pool.p !== undefined && !(pool.p > 0 && pool.p <= 1)) issues.push(`${k} ${pool.name}: pool chance ${pool.p}`);
      if (!pool.entries.length) issues.push(`${k} ${pool.name}: empty pool`);
      pool.entries.forEach((e) => { chk(e, pool.name); if (!(e.w > 0)) issues.push(`${k} ${pool.name}: weight ${e.w} for ${e.id}`); });
    });
  }
  Object.keys(MONSTERS).forEach((m) => { if (!LOOT['monster:' + m]) issues.push(`monster ${m} has no loot table`); });
  return issues;
}
// Roll a table n times with the current random source. Returns { id: { count, qty } } for simulations.
function simulateLoot(key, n) {
  const out = {};
  for (let i = 0; i < n; i++) rollLoot(key).forEach((d) => { const o = out[d.id] || (out[d.id] = { count: 0, qty: 0 }); o.count++; o.qty += d.qty; });
  return out;
}
