// Cellbound — game data (items, skills, nodes, recipes, monsters, quests). Balance lives here.
'use strict';

const TILE = 32, MAP_W = 128, MAP_H = 48, TICK_MS = 600, MAX_LEVEL = 50;
// The main world is columns 0-95. Columns 96-127 hold Firstlight Isle, the starting island, out at sea (genIsle in core.js).
const WORLD_W = 96, ISLE_X0 = 96, ISLE_START = { x: 111, y: 38 };
const GAME_VERSION = '0.20.1';
const SAVE_VERSION = 2;
const SAVE_KEY = 'mireholt_save_v2', SAVE_KEY_V1 = 'mireholt_save_v1', BACKUP_KEY = 'mireholt_backup';
const INV_SIZE = 28, MAX_STACK = 2000000000;

const SKILLS = ['attack', 'strength', 'defence', 'vitality', 'woodcutting', 'mining', 'fishing', 'cooking', 'smithing'];
const SKILL_INFO = {
  attack: { name: 'Attack', color: '#c94a3a', glyph: '⚔' },
  strength: { name: 'Strength', color: '#3aa055', glyph: '✊' },
  defence: { name: 'Defence', color: '#5a7ad0', glyph: '🛡' },
  vitality: { name: 'Vitality', color: '#d04a7a', glyph: '♥' },
  woodcutting: { name: 'Woodcutting', color: '#7a9a3a', glyph: '🌲' },
  mining: { name: 'Mining', color: '#9a8a7a', glyph: '⛏' },
  fishing: { name: 'Fishing', color: '#4a9ad0', glyph: '🐟' },
  cooking: { name: 'Cooking', color: '#d07a3a', glyph: '🍳' },
  smithing: { name: 'Smithing', color: '#a0a0b0', glyph: '🔨' },
};

// Exponential curve: early levels come fast, level 50 is a long-term goal (~1.3M XP).
const SKILL_ABBR = { attack: 'At', strength: 'St', defence: 'De', vitality: 'Vi', woodcutting: 'Wc', mining: 'Mi', fishing: 'Fi', cooking: 'Co', smithing: 'Sm' };
function xpForLevel(l) { return l <= 1 ? 0 : Math.round(100 * (1.17 ** (l - 1) - 1) / 0.17); }
function levelForXp(xp) { let l = 1; while (l < MAX_LEVEL && xp >= xpForLevel(l + 1)) l++; return l; }

// ---------- items ----------
// icon: procedural icon type; c: main colour. Equipment: slot, acc/str/def bonuses, req levels.
// Weapons: family (dagger/sword/waraxe/mace/spear/greatsword), speed (ticks per attack), pierce (share of enemy defence ignored).
// Food: heal, plus optional buff { type, amt, ticks }. Only one food buff is active at a time.
// Resistances: res: { poison, fire } as fractions of hazard damage removed.
const ITEMS = {
  coins: { name: 'Coins', icon: 'coins', c: '#e8c440', value: 1, stack: true, ex: 'Shiny Brackenford marks.' },

  // woodcutting
  logs: { name: 'Logs', icon: 'log', c: '#8b5a2b', value: 4, ex: 'Plain firewood.' },
  birch_logs: { name: 'Birch logs', icon: 'log', c: '#e0d8c0', value: 8, ex: 'Pale, light and straight-grained.' },
  oak_logs: { name: 'Oak logs', icon: 'log', c: '#b07a3a', value: 12, ex: 'Sturdy oak.' },
  ash_logs: { name: 'Ash logs', icon: 'log', c: '#c8b48a', value: 18, ex: 'Springy wood, ideal for tool handles.' },
  willow_logs: { name: 'Willow logs', icon: 'log', c: '#8a9a4a', value: 25, ex: 'Supple willow wood.' },
  ironbark_logs: { name: 'Ironbark logs', icon: 'log', c: '#5a5048', value: 34, ex: 'So dense it rings when struck.' },
  silverpine_logs: { name: 'Silverpine logs', icon: 'log', c: '#b8c8d0', value: 45, ex: 'Smells of frost and sap.' },
  mirewood_logs: { name: 'Mirewood logs', icon: 'log', c: '#3a5a3a', value: 60, ex: 'Fen timber grown dark and stubborn in the soured Mire. Burns slow and steady.' },
  emberwood_logs: { name: 'Emberwood logs', icon: 'log', c: '#c8502a', value: 80, ex: 'Warm to the touch. Burns fiercely.' },
  elderwood_logs: { name: 'Elderwood logs', icon: 'log', c: '#6a4a7a', value: 110, ex: 'Old Sylvaren-tended wood with a faint hum.' },
  heartwood_logs: { name: 'Ancient heartwood', icon: 'log', c: '#e8c060', value: 180, ex: 'Golden wood from a tree the Sylvaren planted to be cut a thousand years later.' },
  bark: { name: 'Bark strips', icon: 'bark', c: '#8a6a4a', value: 6, stack: true, ex: 'Tough bark. Used for bindings.' },
  resin: { name: 'Pine resin', icon: 'resin', c: '#e8a030', value: 15, stack: true, ex: 'Sticky amber resin. Seals and waterproofs.' },
  forest_mushroom: { name: 'Forest mushroom', icon: 'mushroom', c: '#c89a6a', value: 8, ex: 'Found at the foot of trees. An ingredient.' },
  gleamsap: { name: 'Gleamsap', icon: 'resin', c: '#8af0c8', value: 400, stack: true, ex: 'Rare glowing sap. Prized by smiths and cooks.' },

  // mining
  copper_ore: { name: 'Copper ore', icon: 'ore', c: '#d0783a', value: 5, ex: 'Reddish ore.' },
  tin_ore: { name: 'Tin ore', icon: 'ore', c: '#c8d0d8', value: 5, ex: 'Pale, soft ore.' },
  coal: { name: 'Coal', icon: 'ore', c: '#2a2a2a', value: 12, ex: 'Fuel for hotter furnaces.' },
  iron_ore: { name: 'Iron ore', icon: 'ore', c: '#9a4a3a', value: 18, ex: 'Heavy rust-streaked ore.' },
  silver_ore: { name: 'Silver ore', icon: 'ore', c: '#e0e8f0', value: 30, ex: 'Bright and soft. For jewellery.' },
  dense_iron_ore: { name: 'Dense iron ore', icon: 'ore', c: '#6a3a30', value: 38, ex: 'Iron packed tight by the weight of the hills.' },
  gold_ore: { name: 'Gold ore', icon: 'ore', c: '#f0c840', value: 55, ex: 'Heavy, warm and valuable.' },
  glimmer_ore: { name: 'Glimmerite ore', icon: 'ore', c: '#5fe8f0', value: 60, ex: 'From the Glimmer Delve, once mined for Vaelthar forges. It hums faintly with light.' },
  emberstone: { name: 'Emberstone', icon: 'ore', c: '#ff6a2a', value: 85, ex: 'A stone with a fire trapped inside.' },
  darksteel_ore: { name: 'Darksteel ore', icon: 'ore', c: '#3a3a5a', value: 110, ex: 'Black ore that drinks the light.' },
  eldercrystal: { name: 'Eldercrystal', icon: 'gem', c: '#c08af0', value: 150, ex: 'Dead Veinlight from the Concordance Deep. Faintly warm, and older than any human town.' },
  ancient_ore: { name: 'Ancient ore', icon: 'ore', c: '#f0e0a0', value: 240, ex: 'Durnakai miners called it first-stone, from the roots of the world.' },
  dewstone: { name: 'Dewstone', icon: 'gem', c: '#4a8af0', value: 60, ex: 'A cool blue gem. Sharpens the eye.' },
  fernstone: { name: 'Fernstone', icon: 'gem', c: '#4ad07a', value: 110, ex: 'A green gem that seems to breathe.' },
  emberglass: { name: 'Emberglass', icon: 'gem', c: '#f04a3a', value: 180, ex: 'A red gem, hot at its core.' },
  starshard: { name: 'Starshard', icon: 'gem', c: '#f8f8ff', value: 600, ex: 'A splinter of fallen starlight.' },

  // bars
  bronze_bar: { name: 'Bronze bar', icon: 'bar', c: '#c8904a', value: 15, ex: 'Copper and tin, fused.' },
  iron_bar: { name: 'Iron bar', icon: 'bar', c: '#9aa0a8', value: 40, ex: 'A solid iron ingot.' },
  silver_bar: { name: 'Silver bar', icon: 'bar', c: '#e8eef4', value: 70, ex: 'For rings and amulets.' },
  hardiron_bar: { name: 'Hardiron bar', icon: 'bar', c: '#7a7a84', value: 95, ex: 'Dense iron folded with coal.' },
  gold_bar: { name: 'Gold bar', icon: 'bar', c: '#f0c840', value: 120, ex: 'Soft, bright and precious.' },
  glimmer_bar: { name: 'Glimmer bar', icon: 'bar', c: '#6ae0f0', value: 130, ex: 'Light seems to pool in it.' },
  ember_bar: { name: 'Ember bar', icon: 'bar', c: '#ff7a3a', value: 200, ex: 'Never quite cools.' },
  darksteel_bar: { name: 'Darksteel bar', icon: 'bar', c: '#4a4a6a', value: 280, ex: 'Black, hard and cold.' },
  elder_bar: { name: 'Elder bar', icon: 'bar', c: '#b08ae0', value: 400, ex: 'Crystal and gold, forged as one.' },
  ancient_bar: { name: 'Ancient bar', icon: 'bar', c: '#f0e0a0', value: 700, ex: 'Only a master smith can work this.' },

  // fishing
  raw_shrimp: { name: 'Raw shrimp', icon: 'fish', c: '#e0a8a8', value: 3, ex: 'Needs cooking.' },
  shrimp: { name: 'Shrimp', icon: 'fish', c: '#e8743a', value: 6, heal: 3, ex: 'Heals 3.' },
  raw_perch: { name: 'Raw perch', icon: 'fish', c: '#a8c088', value: 6, ex: 'Needs cooking.' },
  perch: { name: 'Perch', icon: 'fish', c: '#c8a04a', value: 10, heal: 5, ex: 'Heals 5.' },
  raw_trout: { name: 'Raw trout', icon: 'fish', c: '#a8b8a8', value: 12, ex: 'Needs cooking.' },
  trout: { name: 'Trout', icon: 'fish', c: '#c8783a', value: 20, heal: 7, ex: 'Heals 7.' },
  raw_silverfin: { name: 'Raw silverfin', icon: 'fish', c: '#d8e0e8', value: 16, ex: 'Needs cooking.' },
  silverfin: { name: 'Silverfin', icon: 'fish', c: '#c8b090', value: 26, heal: 8, ex: 'Heals 8.' },
  raw_pike: { name: 'Raw river pike', icon: 'fish', c: '#7a9a6a', value: 20, ex: 'Needs cooking.' },
  pike: { name: 'River pike', icon: 'fish', c: '#a8783a', value: 32, heal: 10, ex: 'Heals 10.' },
  raw_eel: { name: 'Raw mire eel', icon: 'fish', c: '#6a8a5a', value: 25, ex: 'Slippery. Needs cooking.' },
  eel: { name: 'Mire eel', icon: 'fish', c: '#9a6a2a', value: 40, heal: 12, ex: 'Heals 12.' },
  raw_stoneback: { name: 'Raw stoneback', icon: 'fish', c: '#8a8a7a', value: 30, ex: 'A cave fish with a stony shell.' },
  stoneback: { name: 'Stoneback', icon: 'fish', c: '#a08060', value: 48, heal: 13, ex: 'Heals 13.' },
  raw_emberfin: { name: 'Raw emberfin', icon: 'fish', c: '#f08a5a', value: 38, ex: 'Lives in water too hot to touch.' },
  emberfin: { name: 'Emberfin', icon: 'fish', c: '#d0602a', value: 58, heal: 14, ex: 'Heals 14.' },
  raw_ghost_carp: { name: 'Raw ghost carp', icon: 'fish', c: '#d0d8e8', value: 46, ex: 'Almost see-through.' },
  ghost_carp: { name: 'Ghost carp', icon: 'fish', c: '#b0a890', value: 70, heal: 15, ex: 'Heals 15.' },
  raw_elderfin: { name: 'Raw elderfin', icon: 'fish', c: '#a08ad0', value: 58, ex: 'Its scales shimmer violet.' },
  elderfin: { name: 'Elderfin', icon: 'fish', c: '#8a6aa0', value: 88, heal: 17, ex: 'Heals 17.' },
  raw_lakefish: { name: 'Raw ancient lakefish', icon: 'fish', c: '#e0d090', value: 80, ex: 'A fish older than the lake it lives in.' },
  lakefish: { name: 'Ancient lakefish', icon: 'fish', c: '#c8a050', value: 120, heal: 20, ex: 'Heals 20.' },
  burnt_fish: { name: 'Burnt fish', icon: 'fish', c: '#2a2422', value: 0, ex: 'Charcoal with fins.' },
  kelp: { name: 'Lake kelp', icon: 'herb', c: '#3a8a4a', value: 5, ex: 'Salty weed from the nets. An ingredient.' },
  pearl_shell: { name: 'Pearl shell', icon: 'shell', c: '#f0e8f0', value: 90, ex: 'A shell with a pearl inside. Pell pays well.' },
  sunken_casket: { name: 'Sunken casket', icon: 'casket', c: '#7a5a3a', value: 50, open: 'casket', ex: 'Pulled up in a net. Open it to see what\'s inside.' },

  // cooked meals (Cooking 8+). Buffs: regen = extra HP every 4 ticks, poisonRes/fireRes = less hazard damage, def/str/acc = flat bonus
  fish_stew: { name: 'Fish stew', icon: 'bowl', c: '#c8904a', value: 24, heal: 6, buff: { type: 'regen', amt: 1, ticks: 100 }, ex: 'Heals 6, then 1 HP every 4 ticks for 1 minute.' },
  smoked_trout: { name: 'Smoked trout', icon: 'fish', c: '#8a4a2a', value: 34, heal: 9, ex: 'Heals 9. Keeps for long trips.' },
  kelp_wrap: { name: 'Kelp wrap', icon: 'bowl', c: '#4a8a4a', value: 40, heal: 8, buff: { type: 'acc', amt: 3, ticks: 300 }, ex: 'Heals 8 and +3 accuracy for 3 minutes.' },
  pike_pie: { name: 'Pike pie', icon: 'pie', c: '#c8a060', value: 60, heal: 14, buff: { type: 'regen', amt: 1, ticks: 150 }, ex: 'Heals 14, then 1 HP every 4 ticks for 90 seconds.' },
  mire_broth: { name: 'Mire broth', icon: 'bowl', c: '#5a7a3a', value: 70, heal: 10, buff: { type: 'poisonRes', amt: 0.5, ticks: 300 }, ex: 'Heals 10 and halves venom damage for 3 minutes.' },
  stoneback_stew: { name: 'Stoneback stew', icon: 'bowl', c: '#8a7a6a', value: 85, heal: 13, buff: { type: 'def', amt: 6, ticks: 300 }, ex: 'Heals 13 and +6 defence for 3 minutes.' },
  emberfin_skewer: { name: 'Emberfin skewer', icon: 'skewer', c: '#d0602a', value: 95, heal: 12, buff: { type: 'fireRes', amt: 0.5, ticks: 300 }, ex: 'Heals 12 and halves fire damage for 3 minutes.' },
  carp_chowder: { name: 'Ghost carp chowder', icon: 'bowl', c: '#e0d8c0', value: 115, heal: 18, buff: { type: 'regen', amt: 2, ticks: 150 }, ex: 'Heals 18, then 2 HP every 4 ticks for 90 seconds.' },
  elderfin_feast: { name: 'Elderfin feast', icon: 'pie', c: '#a08ad0', value: 150, heal: 20, buff: { type: 'str', amt: 4, ticks: 300 }, ex: 'Heals 20 and +4 strength for 3 minutes.' },
  ancient_platter: { name: 'Ancient platter', icon: 'pie', c: '#e8c060', value: 260, heal: 24, buff: { type: 'all', amt: 4, ticks: 300 }, ex: 'Heals 24. +4 accuracy, strength and defence and halves venom and fire for 3 minutes.' },

  // fishing tools (tools work from the pack)
  fishing_net: { name: 'Fishing net', icon: 'net', c: '#c8b88a', value: 8, tool: 'net', tier: 1, ex: 'For shrimp, perch, trout, silverfin and eels.' },
  fishing_rod: { name: 'Fishing rod', icon: 'rod', c: '#a07a4a', value: 25, tool: 'rod', tier: 1, ex: 'For pike, stoneback and ghost carp.' },
  iron_harpoon: { name: 'Iron harpoon', icon: 'harpoon', c: '#b0b8c0', value: 90, tool: 'harpoon', tier: 1, ex: 'For emberfin, elderfin and ancient lakefish.' },
  reinforced_net: { name: 'Reinforced net', icon: 'net', c: '#7a7a84', value: 160, tool: 'net', tier: 2, req: { fishing: 20 }, ex: 'Hardiron-weighted. Catches more.' },
  silverline_rod: { name: 'Silverline rod', icon: 'rod', c: '#d8e0e8', value: 260, tool: 'rod', tier: 2, req: { fishing: 30 }, ex: 'A silverpine rod with silver line.' },
  darksteel_harpoon: { name: 'Darksteel harpoon', icon: 'harpoon', c: '#4a4a6a', value: 520, tool: 'harpoon', tier: 2, req: { fishing: 40 }, ex: 'Never misses its mark.' },

  // monster materials
  rat_tail: { name: 'Rat tail', icon: 'tail', c: '#d89a9a', value: 2, ex: 'Ew.' },
  thorn_hide: { name: 'Thornling hide', icon: 'hide', c: '#6a8a3a', value: 15, ex: 'Prickly leather.' },
  wolf_pelt: { name: 'Wolf pelt', icon: 'hide', c: '#8a8a90', value: 30, ex: 'Thick grey fur.' },
  mire_scale: { name: 'Mire scale', icon: 'scale', c: '#4ab06a', value: 60, ex: 'A slimy green scale.' },
  wyrm_eye: { name: 'Mirewyrm eye', icon: 'eye', c: '#e8d040', value: 0, quest: true, ex: 'Elder Maeve will want this.' },
  golem_core: { name: 'Cinder core', icon: 'core', c: '#ff8a2a', value: 300, ex: 'A Vaelthar fire-heart from Durnakai stone. Smoulders endlessly.' },

  // unique equipment
  wyrmfang: { name: 'Wyrmfang', icon: 'dagger', c: '#8ad04a', value: 800, slot: 'weapon', family: 'dagger', speed: 3, dmgMul: 1, acc: 26, str: 20, req: { attack: 25 }, ex: 'Carved from the Mirewyrm\'s tooth.' },
  warden_charm: { name: 'Warden\'s charm', icon: 'amulet', c: '#7ad08a', value: 250, slot: 'amulet', acc: 6, str: 6, def: 6, ex: 'Given to those who guard Brackenford.' },
  emberheart: { name: 'Emberheart', icon: 'amulet', c: '#ff7a2a', value: 1500, slot: 'amulet', acc: 10, str: 12, def: 8, res: { fire: 0.2 }, ex: 'Still warm from the Colossus.' },
  // Block 03 collection uniques: rare monster drops, tracked in the collection log.
  gnawed_locket: { name: 'Gnawed locket', icon: 'amulet', c: '#c8a860', value: 150, ex: 'Someone lost this a long time ago. The rats kept it.' },
  thornheart_seed: { name: 'Thornheart seed', icon: 'herb', c: '#9ad04a', value: 220, ex: 'A seed that pricks back. Collectors love these.' },
  crawler_carapace: { name: 'Crawler carapace', icon: 'scale', c: '#5a7a6a', value: 260, ex: 'A whole shell, unbroken. Rare and oddly beautiful.' },
  wolf_fang_charm: { name: 'Wolf-fang charm', icon: 'amulet', c: '#e8e0d0', value: 450, slot: 'amulet', acc: 3, str: 4, ex: 'A pack leader\'s fang on a cord.' },
  mirewyrm_hide: { name: 'Mirewyrm hide', icon: 'hide', c: '#3a8a5a', value: 150, ex: 'Tough, slick and faintly venomous.' },
  mirewyrm_ring: { name: 'Mirewyrm ring', icon: 'ring', c: '#4ad07a', value: 1200, slot: 'ring', acc: 4, str: 4, res: { poison: 0.15 }, ex: 'Coiled like the wyrm itself.' },
  mire_relic: { name: 'Ancient mire relic', icon: 'eye', c: '#a0e8c0', value: 5000, ex: 'A Sylvaren keepsake carved with the fen as it once was: clear water, fish and reeds.' },
  cinder_ring: { name: 'Cinder ring', icon: 'ring', c: '#ff8a3a', value: 1800, slot: 'ring', acc: 3, str: 6, res: { fire: 0.15 }, ex: 'Warm to the touch, always.' },
  colossus_eye: { name: 'Eye of the Colossus', icon: 'eye', c: '#ffb04a', value: 7000, ex: 'The Colossus\'s watch-eye. It still glows when you look away.' },
  lantern_charm: { name: 'Lantern charm', icon: 'amulet', c: '#ffe08a', value: 400, slot: 'amulet', acc: 4, str: 2, def: 6, res: { fire: 0.05 }, untradeable: true, ex: 'Doran\'s old lamp-flame in a glass bead. It never goes out.' },
  keepers_sigil: { name: 'Keeper\'s sigil', icon: 'ring', c: '#9ae07a', value: 1500, slot: 'ring', acc: 6, str: 6, def: 4, regen: 1, untradeable: true, ex: 'Given by the keeper of the Elder Grove.' },
  wyrmhide_cape: { name: 'Wyrmhide cape', icon: 'cape', c: '#3a8a5a', value: 600, slot: 'cape', def: 4, res: { poison: 0.1 }, req: { defence: 30 }, ex: 'Stitched from Mirewyrm hide. Venom slides off it.' },
  // Block 07 creature materials (used at the workbench) and rare drops.
  ashhound_hide: { name: 'Ashhound hide', icon: 'hide', c: '#6a5a50', value: 45, ex: 'Smells of smoke. Tough and light.' },
  beetle_shell: { name: 'Beetle shell', icon: 'scale', c: '#5a6470', value: 60, ex: 'A slab of stony carapace.' },
  stalker_pelt: { name: 'Stalker pelt', icon: 'hide', c: '#8a7a5a', value: 80, ex: 'Soft, silent fur.' },
  lurker_chitin: { name: 'Lurker chitin', icon: 'scale', c: '#4a3a5a', value: 95, ex: 'Glossy plates that resist venom.' },
  cinder_ash: { name: 'Cinder ash', icon: 'resin', c: '#ff9a4a', value: 110, ex: 'Still glowing faintly.' },
  warden_bark: { name: 'Warden bark', icon: 'bark', c: '#6a8a3a', value: 140, ex: 'Bark from a walking tree. It heals cuts.' },
  mist_essence: { name: 'Mist essence', icon: 'shell', c: '#d0e0f0', value: 170, ex: 'A bottled breath of Mistmere, where the mist has hung since the Breaking.' },
  // v0.18 quest-flow pass: quest rewards and the Thornwood (south-west forest)
  ledger_stamp: { name: 'Ledger stamp', icon: 'coins', c: '#c8a060', value: 0, untradeable: true, ex: 'Pell\'s spare stamp, given in thanks. It says PAID IN FULL, slightly chewed.' },
  chewed_ledger: { name: 'Chewed ledger', icon: 'scroll', c: '#c8b88a', value: 0, quest: true, ex: 'Pell\'s account book. Most of it survived the goat.' },
  sealed_bottle: { name: 'Sealed bottle', icon: 'casket', c: '#6ab0a0', value: 0, quest: true, reads: 'bottle', ex: 'A stoppered bottle with a rolled note inside. Read it.' },
  lornes_net: { name: 'Lorne\'s net', icon: 'net', c: '#a8c0a0', value: 0, tool: 'net', tier: 2, req: { fishing: 10 }, untradeable: true, ex: 'An old net, tightly knotted, with an L stitched in one corner. Catches more than a plain net.' },
  wrens_mittens: { name: 'Wren\'s mittens', icon: 'gloves', c: '#c86a5a', value: 40, slot: 'hands', def: 1, cookSafe: 0.4, untradeable: true, ex: 'Knitted by Old Wren. While you wear them, food burns 40% less often.' },
  boar_hide: { name: 'Boar hide', icon: 'hide', c: '#7a5a42', value: 55, ex: 'Bristly and tough. Corin knows how to work it.' },
  raw_boar: { name: 'Raw boar haunch', icon: 'meat', c: '#c86a6a', value: 22, ex: 'Needs cooking.' },
  roast_boar: { name: 'Roast boar', icon: 'meat', c: '#a8582a', value: 44, heal: 12, ex: 'Heals 12.' },
  hunters_stew: { name: 'Hunter\'s stew', icon: 'bowl', c: '#8a5a32', value: 80, heal: 13, buff: { type: 'str', amt: 3, ticks: 300 }, ex: 'Heals 13 and +3 strength for 3 minutes.' },
  gnarled_tusk: { name: 'Gnarled tusk', icon: 'tusk', c: '#e8dcc0', value: 0, quest: true, ex: 'Old Gnarltusk\'s broken tusk, as long as your arm.' },
  boarhide_vest: { name: 'Boarhide vest', icon: 'plate', c: '#7a5a42', value: 220, slot: 'body', acc: 6, def: 14, req: { defence: 22 }, light: true, ex: 'Bristly armour, cured the way Corin taught you.' },
  boarhide_chaps: { name: 'Boarhide chaps', icon: 'legs', c: '#7a5a42', value: 170, slot: 'legs', acc: 4, def: 10, req: { defence: 22 }, light: true, ex: 'Tough leg armour of boar hide.' },
  boarhide_boots: { name: 'Boarhide boots', icon: 'boots', c: '#7a5a42', value: 110, slot: 'feet', acc: 4, def: 3, req: { defence: 22 }, light: true, ex: 'Thorns can\'t get through them.' },
  thornwood_cloak: { name: 'Thornwood cloak', icon: 'cape', c: '#4a6a3a', value: 0, slot: 'cape', acc: 3, def: 5, req: { defence: 20 }, untradeable: true, quest: 'thornwood', ex: 'Tamsin\'s family cloak. Only those who finished The Thornwood Hunt may wear it.' },
  tuskbreaker: { name: 'Tuskbreaker', icon: 'mace', c: '#d8c8a0', value: 1800, slot: 'weapon', family: 'mace', speed: 5, pierce: 0.35, acc: 26, str: 30, req: { attack: 28, strength: 28 }, ex: 'A club capped with Gnarltusk\'s tusk. Cracks armour.' },
  gnarlroot_ring: { name: 'Gnarlroot ring', icon: 'ring', c: '#8a6a3a', value: 1400, slot: 'ring', acc: 3, str: 5, def: 3, ex: 'A loop of living root. It tightens when you swing.' },
  ashhide_vest: { name: 'Ashhide vest', icon: 'plate', c: '#6a5a50', value: 260, slot: 'body', acc: 6, def: 15, light: true, res: { fire: 0.1 }, req: { defence: 20 }, ex: 'Light armour of ashhound hide.' },
  shellback_shield: { name: 'Shellback shield', icon: 'shield', c: '#5a6470', value: 420, slot: 'offhand', def: 22, res: { fire: 0.05 }, req: { defence: 27 }, ex: 'A beetle shell with a handle. Heavier than it looks.' },
  stalker_hood: { name: 'Stalker hood', icon: 'helm', c: '#8a7a5a', value: 380, slot: 'head', acc: 6, def: 9, light: true, req: { defence: 30 }, ex: 'Quiet and keen-eyed.' },
  stalker_boots: { name: 'Stalker boots', icon: 'boots', c: '#8a7a5a', value: 360, slot: 'feet', acc: 4, def: 7, light: true, req: { defence: 31 }, ex: 'Soft-soled and silent.' },
  chitin_gauntlets: { name: 'Chitin gauntlets', icon: 'gloves', c: '#4a3a5a', value: 520, slot: 'hands', acc: 3, str: 3, def: 9, res: { poison: 0.15 }, req: { defence: 35 }, ex: 'Venom beads off them.' },
  ashen_ward: { name: 'Ashen ward', icon: 'amulet', c: '#ff9a4a', value: 900, slot: 'amulet', def: 8, res: { fire: 0.25 }, req: { defence: 38 }, ex: 'Cinder ash sealed in silver. Fire slides away.' },
  wardenbark_legs: { name: 'Wardenbark legs', icon: 'legs', c: '#6a8a3a', value: 1200, slot: 'legs', def: 30, regen: 1, req: { defence: 43 }, ex: 'Living bark that knits your wounds.' },
  warden_mantle: { name: 'Warden\'s mantle', icon: 'cape', c: '#2a4a7a', value: 0, slot: 'cape', acc: 8, str: 6, def: 8, regen: 1, req: { attack: 35, defence: 35 }, quest: 'oath', untradeable: true, ex: 'Deep blue, edged in gold. Only those who swore the Warden\'s Oath may wear it.' },
  pact_sigil: { name: 'Pact sigil', icon: 'amulet', c: '#c8b0ff', value: 0, slot: 'amulet', acc: 8, str: 8, def: 8, quest: 'pact_circle', untradeable: true, ex: 'Three marks in one circle: flame, stone and leaf. Only those who finished the Broken Pact may wear it.' },
  cape_of_deeds: { name: 'Cape of Deeds', icon: 'cape', c: '#c89a2a', value: 0, slot: 'cape', acc: 5, str: 5, def: 5, quest: 'all', untradeable: true, ex: 'Embroidered with every deed done in Mireholt, new tales included. Only those who have finished every quest, in every expansion, may wear it.' },
  mistweave_cape: { name: 'Mistweave cape', icon: 'cape', c: '#d0e0f0', value: 1600, slot: 'cape', acc: 6, str: 6, def: 6, req: { attack: 45, defence: 45 }, ex: 'Light as fog, and as hard to hit.' },
  smoulder_fang: { name: 'Smoulder fang', icon: 'dagger', c: '#ff8a4a', value: 900, slot: 'weapon', family: 'dagger', speed: 3, acc: 30, str: 16, req: { attack: 22 }, ex: 'A fang that never cools. Rare from ashhounds.' },
  carapace_crusher: { name: 'Carapace crusher', icon: 'mace', c: '#7a8490', value: 1400, slot: 'weapon', family: 'mace', speed: 5, pierce: 0.45, acc: 22, str: 26, req: { attack: 26, strength: 26 }, ex: 'Built to break shells. Ignores much of a foe\'s armour.' },
  stalker_spear: { name: 'Stalker spear', icon: 'spear', c: '#c8b88a', value: 1600, slot: 'weapon', family: 'spear', speed: 4, acc: 34, str: 22, def: 10, req: { attack: 31 }, ex: 'Long and light. Strikes from two paces away.' },
  venom_ring: { name: 'Venom ring', icon: 'ring', c: '#8a4ad0', value: 2000, slot: 'ring', acc: 5, str: 3, res: { poison: 0.2 }, ex: 'A lurker\'s fang set in dark silver.' },
  cinderling_heart: { name: 'Cinderling heart', icon: 'core', c: '#ffd04a', value: 2600, ex: 'It beats, faintly. Collectors pay a fortune.' },
  grove_crown: { name: 'Grove crown', icon: 'helm', c: '#7ad04a', value: 3200, slot: 'head', def: 18, regen: 1, req: { defence: 45 }, ex: 'A circlet of living wood.' },
  wraith_veil: { name: 'Wraith veil', icon: 'cape', c: '#e8f0ff', value: 4500, slot: 'cape', acc: 10, str: 8, def: 8, res: { poison: 0.1, fire: 0.1 }, req: { defence: 48 }, ex: 'Woven from mist. It moves when you don\'t.' },
  wooden_shield: { name: 'Oak shield', icon: 'shield', c: '#b07a3a', value: 40, slot: 'offhand', def: 4, ex: 'Planks of oak, bound with bark.' },
  travellers_cloak: { name: 'Traveller\'s cloak', icon: 'cape', c: '#5a7a4a', value: 60, slot: 'cape', def: 1, ex: 'Keeps the rain off.' },
  cinder_maul: { name: 'Cinderheart maul', icon: 'greatsword', c: '#ff6a2a', value: 3000, slot: 'weapon', family: 'greatsword', twoHanded: true, speed: 6, acc: 30, str: 46, req: { attack: 40, strength: 40 }, res: { fire: 0.15 }, ex: 'Built around a Cinder core. Hits like a landslide.' },
  thorn_vest: { name: 'Thornhide vest', icon: 'plate', c: '#6a8a3a', value: 50, slot: 'body', acc: 2, def: 4, req: { defence: 5 }, light: true, ex: 'Light armour. Leaves your arms free.' },
  thorn_chaps: { name: 'Thornhide chaps', icon: 'legs', c: '#6a8a3a', value: 40, slot: 'legs', acc: 1, def: 3, req: { defence: 5 }, light: true, ex: 'Light leg armour.' },
  thorn_gloves: { name: 'Thornhide gloves', icon: 'gloves', c: '#6a8a3a', value: 25, slot: 'hands', acc: 2, def: 1, req: { defence: 5 }, light: true, ex: 'Good grip.' },
  thorn_boots: { name: 'Thornhide boots', icon: 'boots', c: '#6a8a3a', value: 25, slot: 'feet', acc: 1, def: 1, req: { defence: 5 }, light: true, ex: 'Soft and quiet.' },
  wolf_vest: { name: 'Wolfhide vest', icon: 'plate', c: '#8a8a90', value: 140, slot: 'body', acc: 5, def: 10, req: { defence: 15 }, light: true, ex: 'Light armour lined with fur.' },
  wolf_chaps: { name: 'Wolfhide chaps', icon: 'legs', c: '#8a8a90', value: 110, slot: 'legs', acc: 3, def: 7, req: { defence: 15 }, light: true, ex: 'Light leg armour lined with fur.' },
  wolf_gloves: { name: 'Wolfhide gloves', icon: 'gloves', c: '#8a8a90', value: 70, slot: 'hands', acc: 4, def: 2, req: { defence: 15 }, light: true, ex: 'Warm, with a sure grip.' },
  wolf_boots: { name: 'Wolfhide boots', icon: 'boots', c: '#8a8a90', value: 70, slot: 'feet', acc: 3, def: 2, req: { defence: 15 }, light: true, ex: 'Silent on stone.' },
  mirescale_vest: { name: 'Mirescale vest', icon: 'plate', c: '#4ab06a', value: 420, slot: 'body', acc: 8, def: 20, req: { defence: 25 }, light: true, res: { poison: 0.25 }, ex: 'Light armour of mire scales. Shrugs off venom.' },
  mirescale_chaps: { name: 'Mirescale chaps', icon: 'legs', c: '#4ab06a', value: 330, slot: 'legs', acc: 5, def: 14, req: { defence: 25 }, light: true, res: { poison: 0.15 }, ex: 'Scaled leg armour.' },
  silver_ring: { name: 'Silver ring', icon: 'ring', c: '#e8eef4', value: 120, slot: 'ring', acc: 1, def: 1, ex: 'A simple silver band.' },
  silver_amulet: { name: 'Silver amulet', icon: 'amulet', c: '#e8eef4', value: 150, slot: 'amulet', acc: 2, def: 2, ex: 'A simple silver pendant.' },
  gold_ring: { name: 'Gold ring', icon: 'ring', c: '#f0c840', value: 220, slot: 'ring', acc: 2, str: 2, ex: 'A heavy gold band.' },
  gold_amulet: { name: 'Gold amulet', icon: 'amulet', c: '#f0c840', value: 260, slot: 'amulet', acc: 3, str: 3, def: 3, ex: 'A heavy gold pendant.' },
  dewstone_ring: { name: 'Dewstone ring', icon: 'ring', c: '#4a8af0', value: 300, slot: 'ring', acc: 6, req: { attack: 15 }, ex: 'Your aim feels steadier.' },
  fernstone_amulet: { name: 'Fernstone amulet', icon: 'amulet', c: '#4ad07a', value: 450, slot: 'amulet', def: 5, regen: 4, req: { vitality: 25 }, ex: 'You heal a little faster while wearing it.' },
  emberglass_ring: { name: 'Emberglass ring', icon: 'ring', c: '#f04a3a', value: 600, slot: 'ring', str: 6, res: { fire: 0.1 }, req: { strength: 30 }, ex: 'Your blows land harder.' },
  starshard_amulet: { name: 'Starshard amulet', icon: 'amulet', c: '#f8f8ff', value: 2400, slot: 'amulet', acc: 12, str: 10, def: 10, req: { attack: 40, defence: 40 }, ex: 'Starlight set in elder gold.' },
};

// ---------- generated metal gear: 7 tiers × weapons, armour and tools ----------
// Tier stats scale from the original bronze/iron/glimmer numbers, which are kept exactly.
const TIERS = [
  { id: 'bronze', name: 'Bronze', c: '#c8904a', req: 1, smith: 1, wood: null, w: 1, a: 1 },
  { id: 'iron', name: 'Iron', c: '#b0b8c0', req: 10, smith: 12, wood: null, w: 2.5, a: 2.25 },
  { id: 'hardiron', name: 'Hardiron', c: '#7a7a84', req: 18, smith: 19, wood: 'ash_logs', w: 3.6, a: 3.1 },
  { id: 'glimmer', name: 'Glimmer', c: '#6ae0f0', req: 25, smith: 27, wood: 'willow_logs', w: 5, a: 4 },
  { id: 'ember', name: 'Ember', c: '#ff7a3a', req: 32, smith: 33, wood: 'ironbark_logs', w: 6.2, a: 4.9, res: { fire: 0.03 } },
  { id: 'darksteel', name: 'Darksteel', c: '#4a4a6a', req: 38, smith: 38, wood: 'silverpine_logs', w: 7.4, a: 5.8 },
  { id: 'elder', name: 'Elder', c: '#b08ae0', req: 44, smith: 42, wood: 'elderwood_logs', w: 8.8, a: 6.9 },
];
// family: base stats at bronze, bars, smith level offset, whether it needs a wooden handle
const GEAR = {
  dagger: { name: 'dagger', icon: 'dagger', slot: 'weapon', acc: 5, str: 2, speed: 3, bars: 1, off: 0, ex: 'Quick stabs. Fast but light.' },
  sword: { name: 'sword', icon: 'sword', slot: 'weapon', acc: 4, str: 3, speed: 4, bars: 1, off: 2, ex: 'Balanced and reliable.' },
  mace: { name: 'mace', icon: 'mace', slot: 'weapon', acc: 3, str: 4, speed: 5, pierce: 0.25, bars: 1, off: 1, wood: true, strReq: -5, ex: 'Heavy blows that ignore some of an enemy\'s defence.' },
  spear: { name: 'spear', icon: 'spear', slot: 'weapon', acc: 5, str: 3, def: 2, speed: 4, bars: 2, off: 3, wood: true, ex: 'Long reach keeps enemies at bay (+defence).' },
  waraxe: { name: 'war axe', icon: 'waraxe', slot: 'weapon', acc: 2, str: 6, speed: 5, bars: 2, off: 4, wood: true, strReq: -3, ex: 'Slow, powerful chops.' },
  greatsword: { name: 'greatsword', icon: 'greatsword', slot: 'weapon', acc: 3, str: 7, speed: 6, twoHanded: true, bars: 3, off: 6, strReq: 0, ex: 'Two-handed. Slow, devastating swings.' },
  helm: { name: 'helm', icon: 'helm', slot: 'head', def: 3, bars: 2, off: 2 },
  plate: { name: 'chestplate', icon: 'plate', slot: 'body', def: 8, bars: 3, off: 8 },
  legs: { name: 'greaves', icon: 'legs', slot: 'legs', def: 5, bars: 2, off: 5 },
  gauntlets: { name: 'gauntlets', icon: 'gloves', slot: 'hands', def: 1.5, str: 0.5, bars: 1, off: 3 },
  boots: { name: 'boots', icon: 'boots', slot: 'feet', def: 1.5, bars: 1, off: 3 },
  shield: { name: 'shield', icon: 'shield', slot: 'offhand', def: 5, bars: 2, off: 4, wood: true, ex: 'Blocks some hits once you have Defence 10.' },
  axe: { name: 'axe', icon: 'axe', tool: 'axe', skill: 'woodcutting', bars: 1, off: 1, wood: true, value: 20, ex: 'Chops trees.' },
  pickaxe: { name: 'pickaxe', icon: 'pick', tool: 'pick', skill: 'mining', bars: 1, off: 1, wood: true, value: 20, ex: 'Breaks rocks.' },
};
// Original recipes and stats that must not change (v0.3 items).
const GEAR_KEEP = {
  bronze_sword: { acc: 4, str: 3, smith: 1, value: 30 }, iron_sword: { acc: 10, str: 8, smith: 14, value: 90 }, glimmer_sword: { acc: 20, str: 16, smith: 30, value: 300 },
  bronze_plate: { def: 8, smith: 6, value: 70 }, iron_plate: { def: 18, smith: 20, value: 200 }, glimmer_plate: { def: 32, smith: 35, value: 700 },
  bronze_axe: { smith: 2, value: 20 }, iron_axe: { smith: 15, value: 120 }, glimmer_axe: { smith: 31, value: 400 },
  bronze_pickaxe: { smith: 2, value: 20 }, iron_pickaxe: { smith: 15, value: 120 }, glimmer_pickaxe: { smith: 31, value: 400 },
};
const GEAR_EX = {
  bronze_sword: 'A basic blade.', iron_sword: 'Reliable iron.', glimmer_sword: 'It leaves trails of light.', bronze_plate: 'Clanky but protective.', iron_plate: 'Solid iron plating.', glimmer_plate: 'Shimmers when struck.',
  bronze_axe: 'Chops trees.', iron_axe: 'Chops trees faster.', glimmer_axe: 'Barely needs swinging.', bronze_pickaxe: 'Breaks rocks.', iron_pickaxe: 'Breaks rocks faster.', glimmer_pickaxe: 'Rocks practically fall apart.',
};
const XP_PER_BAR = { bronze: 14, iron: 32, hardiron: 48, glimmer: 80, ember: 105, darksteel: 135, elder: 170 };
const SMITHING = [];
TIERS.forEach((t, ti) => {
  Object.entries(GEAR).forEach(([k, f]) => {
    const id = `${t.id}_${k}`, keep = GEAR_KEEP[id] || {};
    const it = { name: `${t.name} ${f.name}`, icon: f.icon, c: t.c, ex: GEAR_EX[id] || f.ex || `${t.name} ${f.name}.`, tierId: t.id };
    const bars = f.bars;
    if (f.tool) {
      Object.assign(it, { tool: f.tool, tier: ti + 1, value: keep.value || Math.round(f.value * t.w * t.w) });
      if (t.req > 1) it.req = { [f.skill]: t.req };
    } else {
      it.slot = f.slot;
      const m = f.slot === 'weapon' ? t.w : t.a;
      ['acc', 'str', 'def'].forEach((s) => { if (f[s]) it[s] = keep[s] !== undefined ? keep[s] : Math.max(1, Math.round(f[s] * m)); });
      if (keep.acc !== undefined) it.acc = keep.acc; if (keep.str !== undefined) it.str = keep.str; if (keep.def !== undefined) it.def = keep.def;
      if (f.slot === 'weapon') {
        Object.assign(it, { family: k, speed: f.speed }); if (f.pierce) it.pierce = f.pierce; if (f.twoHanded) it.twoHanded = true;
        if (t.req > 1) it.req = { attack: t.req };
        if (f.strReq !== undefined && t.req + f.strReq > 1) it.req = { ...(it.req || {}), strength: t.req + f.strReq };
      } else if (t.req > 1) it.req = { defence: t.req };
      if (t.res && f.slot !== 'weapon') it.res = t.res;
      it.value = keep.value || Math.round(ITEMS[t.id + '_bar'].value * bars * 1.6 + (f.wood && t.wood ? 20 : 0));
    }
    ITEMS[id] = it;
    const needs = { [`${t.id}_bar`]: bars }; if (f.wood && t.wood && !GEAR_KEEP[id]) needs[t.wood] = 1;
    const level = keep.smith || Math.min(MAX_LEVEL, t.smith + f.off);
    SMITHING.push({ out: id, needs, level, xp: Math.round(XP_PER_BAR[t.id] * bars + (needs[t.wood] ? XP_PER_BAR[t.id] * 0.3 : 0)) });
  });
});

// ---------- gathering nodes ----------
// speed: ticks per attempt. deplete: chance a success exhausts the node (1 = every success). respawn: seconds.
// sec: secondary finds rolled on each success. danger: shown in guides and skipped by "best spot" auto.
const NODES = {
  tree: { name: 'Tree', skill: 'woodcutting', tool: 'axe', level: 1, xp: 25, item: 'logs', speed: 3, deplete: 0.15, respawn: 12, verb: 'Chop down', where: 'Western woodland, everywhere', leaf: '#2f6a34' },
  birch: { name: 'Birch tree', skill: 'woodcutting', tool: 'axe', level: 5, xp: 35, item: 'birch_logs', speed: 3, deplete: 0.14, respawn: 14, verb: 'Chop down', where: 'North of the village', leaf: '#8ab84a', trunk: '#e8e0d0' },
  oak: { name: 'Oak tree', skill: 'woodcutting', tool: 'axe', level: 10, xp: 55, item: 'oak_logs', speed: 3, deplete: 0.12, respawn: 18, verb: 'Chop down', where: 'Western woodland' },
  ash: { name: 'Ash tree', skill: 'woodcutting', tool: 'axe', level: 15, xp: 70, item: 'ash_logs', speed: 3, deplete: 0.12, respawn: 20, verb: 'Chop down', where: 'Ashwood Vale, east', leaf: '#6a9a5a', trunk: '#b8a890' },
  willow: { name: 'Willow tree', skill: 'woodcutting', tool: 'axe', level: 22, xp: 95, item: 'willow_logs', speed: 3, deplete: 0.1, respawn: 22, verb: 'Chop down', where: 'Riverbank, west' },
  ironbark: { name: 'Ironbark tree', skill: 'woodcutting', tool: 'axe', level: 25, xp: 105, item: 'ironbark_logs', speed: 4, deplete: 0.08, respawn: 30, verb: 'Chop down', where: 'Ashwood Vale, east', leaf: '#3a4a3a', trunk: '#4a4038' },
  silverpine: { name: 'Silverpine', skill: 'woodcutting', tool: 'axe', level: 30, xp: 140, item: 'silverpine_logs', speed: 3, deplete: 0.1, respawn: 28, verb: 'Chop down', where: 'Silverpine Ridge, far north-east', leaf: '#9ab8c0', pine: true },
  mirewood: { name: 'Mirewood tree', skill: 'woodcutting', tool: 'axe', level: 35, xp: 150, item: 'mirewood_logs', speed: 3, deplete: 0.12, respawn: 25, verb: 'Chop down', where: 'South-east swamp, crawlers roam', danger: true, leaf: '#3a5a3a', trunk: '#2a3a2a' },
  emberwood: { name: 'Emberwood tree', skill: 'woodcutting', tool: 'axe', level: 40, xp: 195, item: 'emberwood_logs', speed: 3, deplete: 0.1, respawn: 35, verb: 'Chop down', where: 'Embervale, south-east', leaf: '#d0602a', trunk: '#5a2a1a' },
  elderwood: { name: 'Elderwood tree', skill: 'woodcutting', tool: 'axe', level: 45, xp: 230, item: 'elderwood_logs', speed: 4, deplete: 0.07, respawn: 45, verb: 'Chop down', where: 'Elder Grove, far east', leaf: '#7a5a9a', trunk: '#3a2a4a' },
  heartwood: { name: 'Ancient heartwood tree', skill: 'woodcutting', tool: 'axe', level: 50, xp: 300, item: 'heartwood_logs', speed: 4, deplete: 0.2, respawn: 90, verb: 'Chop down', where: 'Elder Grove, far east', leaf: '#e8c060', trunk: '#6a4a2a', big: true },

  copper: { name: 'Copper rock', skill: 'mining', tool: 'pick', level: 1, xp: 22, item: 'copper_ore', speed: 3, deplete: 1, respawn: 5, verb: 'Mine', where: 'North-east hills', ore: '#d0783a' },
  tin: { name: 'Tin rock', skill: 'mining', tool: 'pick', level: 1, xp: 22, item: 'tin_ore', speed: 3, deplete: 1, respawn: 5, verb: 'Mine', where: 'North-east hills', ore: '#d8e0e8' },
  coal: { name: 'Coal rock', skill: 'mining', tool: 'pick', level: 5, xp: 30, item: 'coal', speed: 3, deplete: 1, respawn: 8, verb: 'Mine', where: 'North-east hills', ore: '#1a1a1a' },
  iron: { name: 'Iron rock', skill: 'mining', tool: 'pick', level: 12, xp: 45, item: 'iron_ore', speed: 3, deplete: 1, respawn: 9, verb: 'Mine', where: 'Upper hills, wolves roam', ore: '#a04a3a' },
  silver: { name: 'Silver rock', skill: 'mining', tool: 'pick', level: 15, xp: 55, item: 'silver_ore', speed: 3, deplete: 1, respawn: 14, verb: 'Mine', where: 'Ashwood Vale quarry, east', ore: '#f0f4f8' },
  dense_iron: { name: 'Dense iron rock', skill: 'mining', tool: 'pick', level: 20, xp: 70, item: 'dense_iron_ore', speed: 3, deplete: 1, respawn: 16, verb: 'Mine', where: 'Ashwood Vale quarry, east', ore: '#6a2a20' },
  gold: { name: 'Gold rock', skill: 'mining', tool: 'pick', level: 25, xp: 85, item: 'gold_ore', speed: 3, deplete: 1, respawn: 25, verb: 'Mine', where: 'Silverpine Ridge, far north-east', ore: '#f0c840' },
  glimmer: { name: 'Glimmerite rock', skill: 'mining', tool: 'pick', level: 28, xp: 110, item: 'glimmer_ore', speed: 4, deplete: 1, respawn: 30, verb: 'Mine', where: 'Colossus cave, very dangerous', danger: true, ore: '#5fe8f0', glow: true },
  emberstone: { name: 'Emberstone deposit', skill: 'mining', tool: 'pick', level: 35, xp: 125, item: 'emberstone', speed: 3, deplete: 1, respawn: 25, verb: 'Mine', where: 'Embervale, south-east', ore: '#ff6a2a', glow: true },
  darksteel: { name: 'Darksteel rock', skill: 'mining', tool: 'pick', level: 40, xp: 160, item: 'darksteel_ore', speed: 4, deplete: 1, respawn: 35, verb: 'Mine', where: 'Hollowdeep cavern, far north-east', ore: '#2a2a4a' },
  eldercrystal: { name: 'Eldercrystal cluster', skill: 'mining', tool: 'pick', level: 45, xp: 200, item: 'eldercrystal', speed: 4, deplete: 1, respawn: 45, verb: 'Mine', where: 'Hollowdeep cavern, far north-east', ore: '#c08af0', glow: true },
  ancient: { name: 'Ancient ore vein', skill: 'mining', tool: 'pick', level: 50, xp: 260, item: 'ancient_ore', speed: 5, deplete: 1, respawn: 90, verb: 'Mine', where: 'Hollowdeep cavern, deepest end', ore: '#f0e0a0', glow: true },

  shrimp_spot: { name: 'Shallows', skill: 'fishing', tool: 'net', level: 1, xp: 20, item: 'raw_shrimp', speed: 4, deplete: 0, verb: 'Net', where: 'North lake' },
  perch_spot: { name: 'Reed shallows', skill: 'fishing', tool: 'net', level: 5, xp: 30, item: 'raw_perch', speed: 4, deplete: 0, verb: 'Net', where: 'North lake' },
  trout_spot: { name: 'River pool', skill: 'fishing', tool: 'net', level: 12, xp: 50, item: 'raw_trout', speed: 4, deplete: 0, verb: 'Net', where: 'River, south-west' },
  silverfin_spot: { name: 'Silver shoal', skill: 'fishing', tool: 'net', level: 15, xp: 60, item: 'raw_silverfin', speed: 4, deplete: 0, verb: 'Net', where: 'North lake, deep water' },
  pike_spot: { name: 'Fast river', skill: 'fishing', tool: 'rod', level: 20, xp: 75, item: 'raw_pike', speed: 4, deplete: 0, verb: 'Cast', where: 'River, north-west' },
  eel_spot: { name: 'Bubbling mire', skill: 'fishing', tool: 'net', level: 25, xp: 85, item: 'raw_eel', speed: 4, deplete: 0, verb: 'Net', where: 'Swamp, crawlers roam', danger: true },
  stoneback_spot: { name: 'Cavern pool', skill: 'fishing', tool: 'rod', level: 30, xp: 100, item: 'raw_stoneback', speed: 4, deplete: 0, verb: 'Cast', where: 'Hollowdeep cavern' },
  emberfin_spot: { name: 'Hot spring', skill: 'fishing', tool: 'harpoon', level: 35, xp: 120, item: 'raw_emberfin', speed: 4, deplete: 0, verb: 'Harpoon', where: 'Embervale springs' },
  ghost_carp_spot: { name: 'Misty pool', skill: 'fishing', tool: 'rod', level: 40, xp: 150, item: 'raw_ghost_carp', speed: 4, deplete: 0, verb: 'Cast', where: 'Mistmere, far east' },
  elderfin_spot: { name: 'Violet deep', skill: 'fishing', tool: 'harpoon', level: 45, xp: 185, item: 'raw_elderfin', speed: 4, deplete: 0, verb: 'Harpoon', where: 'Mistmere, far east' },
  lakefish_spot: { name: 'Ancient deep', skill: 'fishing', tool: 'harpoon', level: 50, xp: 240, item: 'raw_lakefish', speed: 5, deplete: 0, verb: 'Harpoon', where: 'Mistmere, far east' },
};
// Gems, secondary finds, monster drops and caskets live in loot.js (the central loot engine).
// Tool tier bonus to gather chance. Bronze/iron/glimmer keep their original +0/+12%/+24%.
const TOOL_BONUS = [0, 0, 0.12, 0.18, 0.24, 0.29, 0.34, 0.39, 0.45];
const FISH_TOOL_BONUS = [0, 0, 0.12, 0.24];

// ---------- recipes ----------
// Every recipe: out, needs { item: qty }, level, xp. station: range | furnace | anvil | bench.
const COOKING = [
  ['shrimp', 'raw_shrimp', 1, 25], ['perch', 'raw_perch', 5, 35], ['trout', 'raw_trout', 12, 55], ['silverfin', 'raw_silverfin', 15, 65], ['pike', 'raw_pike', 20, 80],
  ['eel', 'raw_eel', 25, 90], ['roast_boar', 'raw_boar', 24, 85], ['stoneback', 'raw_stoneback', 30, 105], ['emberfin', 'raw_emberfin', 35, 125], ['ghost_carp', 'raw_ghost_carp', 40, 150],
  ['elderfin', 'raw_elderfin', 45, 175], ['lakefish', 'raw_lakefish', 50, 210],
].map(([out, raw, level, xp]) => ({ out, raw, needs: { [raw]: 1 }, level, xp }))
  .concat([
    { out: 'fish_stew', needs: { perch: 1, forest_mushroom: 1 }, level: 8, xp: 45 },
    { out: 'smoked_trout', needs: { raw_trout: 1, oak_logs: 1 }, level: 14, xp: 70 },
    { out: 'kelp_wrap', needs: { shrimp: 1, kelp: 1 }, level: 18, xp: 60 },
    { out: 'pike_pie', needs: { pike: 1, forest_mushroom: 1, birch_logs: 1 }, level: 22, xp: 110 },
    { out: 'hunters_stew', needs: { roast_boar: 1, forest_mushroom: 1 }, level: 29, xp: 130 },
    { out: 'mire_broth', needs: { eel: 1, kelp: 1 }, level: 27, xp: 120 },
    { out: 'stoneback_stew', needs: { stoneback: 1, forest_mushroom: 1, perch: 1 }, level: 32, xp: 150 },
    { out: 'emberfin_skewer', needs: { emberfin: 1, ash_logs: 1 }, level: 37, xp: 170 },
    { out: 'carp_chowder', needs: { ghost_carp: 1, kelp: 1, shrimp: 1 }, level: 42, xp: 200 },
    { out: 'elderfin_feast', needs: { elderfin: 1, silverfin: 1, forest_mushroom: 1 }, level: 47, xp: 240 },
    { out: 'ancient_platter', needs: { lakefish: 1, trout: 1, pike: 1 }, level: 50, xp: 320 },
  ]).sort((a, b) => a.level - b.level);
const SMELTING = [
  { out: 'bronze_bar', needs: { copper_ore: 1, tin_ore: 1 }, level: 1, xp: 14 },
  { out: 'iron_bar', needs: { iron_ore: 1 }, level: 12, xp: 30 },
  { out: 'silver_bar', needs: { silver_ore: 1 }, level: 15, xp: 35 },
  { out: 'hardiron_bar', needs: { dense_iron_ore: 1, coal: 1 }, level: 20, xp: 45 },
  { out: 'gold_bar', needs: { gold_ore: 1 }, level: 25, xp: 55 },
  { out: 'glimmer_bar', needs: { glimmer_ore: 1, iron_ore: 1 }, level: 28, xp: 70 },
  { out: 'ember_bar', needs: { emberstone: 1, coal: 2 }, level: 35, xp: 90 },
  { out: 'darksteel_bar', needs: { darksteel_ore: 1, coal: 2, mirewood_logs: 1 }, level: 40, xp: 115 },
  { out: 'elder_bar', needs: { eldercrystal: 1, gold_bar: 1, emberwood_logs: 1 }, level: 45, xp: 150 },
  { out: 'ancient_bar', needs: { ancient_ore: 1, elder_bar: 1, heartwood_logs: 1 }, level: 50, xp: 220 },
];
const JEWELLERY = [
  { out: 'silver_ring', needs: { silver_bar: 1 }, level: 16, xp: 40 },
  { out: 'silver_amulet', needs: { silver_bar: 1, bark: 1 }, level: 18, xp: 45 },
  { out: 'gold_ring', needs: { gold_bar: 1 }, level: 26, xp: 60 },
  { out: 'gold_amulet', needs: { gold_bar: 1, bark: 1 }, level: 28, xp: 65 },
  { out: 'dewstone_ring', needs: { gold_bar: 1, dewstone: 1 }, level: 30, xp: 80 },
  { out: 'fernstone_amulet', needs: { gold_bar: 1, fernstone: 1, bark: 1 }, level: 36, xp: 100 },
  { out: 'emberglass_ring', needs: { gold_bar: 1, emberglass: 1 }, level: 41, xp: 120 },
  { out: 'starshard_amulet', needs: { elder_bar: 1, gold_bar: 1, starshard: 1 }, level: 48, xp: 200 },
];
SMITHING.push(
  { out: 'iron_harpoon', needs: { iron_bar: 1, ash_logs: 1 }, level: 18, xp: 40 },
  { out: 'darksteel_harpoon', needs: { darksteel_bar: 2, silverpine_logs: 1 }, level: 41, xp: 300 },
  { out: 'cinder_maul', needs: { golem_core: 1, ember_bar: 3, ironbark_logs: 1, emberglass: 1 }, level: 44, xp: 450 },
);
SMITHING.sort((a, b) => a.level - b.level);
const BENCH = [
  { out: 'wooden_shield', needs: { oak_logs: 2, bark: 2 }, level: 4, xp: 30 },
  { out: 'thorn_gloves', needs: { thorn_hide: 1 }, level: 5, xp: 20 },
  { out: 'thorn_boots', needs: { thorn_hide: 1 }, level: 6, xp: 20 },
  { out: 'thorn_chaps', needs: { thorn_hide: 2 }, level: 7, xp: 40 },
  { out: 'thorn_vest', needs: { thorn_hide: 3 }, level: 8, xp: 60 },
  { out: 'wolf_gloves', needs: { wolf_pelt: 1, bark: 1 }, level: 15, xp: 45 },
  { out: 'wolf_boots', needs: { wolf_pelt: 1, bark: 1 }, level: 16, xp: 45 },
  { out: 'wolf_chaps', needs: { wolf_pelt: 2, bark: 1 }, level: 17, xp: 80 },
  { out: 'wolf_vest', needs: { wolf_pelt: 3, bark: 2 }, level: 18, xp: 120 },
  { out: 'reinforced_net', needs: { hardiron_bar: 1, bark: 3, resin: 1 }, level: 22, xp: 90 },
  { out: 'mirescale_chaps', needs: { mire_scale: 3, hardiron_bar: 1, resin: 1 }, level: 26, xp: 200 },
  { out: 'mirescale_vest', needs: { mire_scale: 5, hardiron_bar: 1, resin: 2 }, level: 28, xp: 300 },
  { out: 'wyrmhide_cape', needs: { mirewyrm_hide: 2, resin: 1 }, level: 30, xp: 260 },
  { out: 'ashhide_vest', needs: { ashhound_hide: 3, bark: 1 }, level: 21, xp: 150 },
  { out: 'boarhide_boots', needs: { boar_hide: 1, bark: 1 }, level: 23, xp: 120, quest: 'thornwood' },
  { out: 'boarhide_chaps', needs: { boar_hide: 2, bark: 1 }, level: 24, xp: 190, quest: 'thornwood' },
  { out: 'boarhide_vest', needs: { boar_hide: 3, bark: 2 }, level: 25, xp: 260, quest: 'thornwood' },
  { out: 'shellback_shield', needs: { beetle_shell: 3, ironbark_logs: 1 }, level: 27, xp: 220 },
  { out: 'stalker_hood', needs: { stalker_pelt: 2 }, level: 30, xp: 230 },
  { out: 'stalker_boots', needs: { stalker_pelt: 2, resin: 1 }, level: 31, xp: 240 },
  { out: 'chitin_gauntlets', needs: { lurker_chitin: 2, darksteel_bar: 1 }, level: 35, xp: 320 },
  { out: 'ashen_ward', needs: { cinder_ash: 3, silver_bar: 1 }, level: 38, xp: 380 },
  { out: 'wardenbark_legs', needs: { warden_bark: 4, elderwood_logs: 1 }, level: 43, xp: 500 },
  { out: 'mistweave_cape', needs: { mist_essence: 4, warden_bark: 1 }, level: 47, xp: 620 },
  { out: 'silverline_rod', needs: { silverpine_logs: 1, silver_bar: 1, resin: 1 }, level: 32, xp: 140 },
];
// Station each recipe list belongs to (for the UI and auto).
const STATIONS = { range: { name: 'Cooking range', skill: 'cooking', recipes: COOKING }, furnace: { name: 'Furnace', skill: 'smithing', recipes: SMELTING.concat(JEWELLERY) }, anvil: { name: 'Anvil', skill: 'smithing', recipes: SMITHING }, bench: { name: 'Workbench', skill: 'smithing', recipes: BENCH } };

// ---------- level perks and mastery ----------
// Effects are applied in core.js through perk(skill, key). Shown in skill guides.
const PERKS = {
  attack: [[15, 'keenStance', 'Keen stance', 'Precise stance gives +12 accuracy instead of +8.'], [30, 'openingStrike', 'Opening strike', 'Your first swing at a new target is 25% more likely to hit.'], [40, 'weaponMastery', 'Weapon mastery', '+5% hit chance with every weapon.']],
  strength: [[25, 'stagger', 'Stagger', 'Hits of 75% or more of your max hit delay the enemy\'s next attack by a tick.'], [35, 'crushing', 'Crushing blows', 'Ignore 10% of every enemy\'s defence (stacks with maces).'], [45, 'overpower', 'Overpower', '+1 max hit.']],
  defence: [[10, 'block1', 'Shield block', 'With a shield, 10% of hits are blocked for half damage.'], [20, 'block2', 'Steady guard', 'Block chance rises to 15%.'], [30, 'bracing', 'Bracing', 'Area attacks (venom, slams, falling rock) deal 15% less.'], [40, 'block3', 'Iron wall', 'Block chance rises to 20%.']],
  vitality: [[15, 'regen1', 'Quick recovery', 'Recover 1 HP every 12 ticks instead of 16.'], [30, 'hardy', 'Hardy', 'Venom and fire deal 10% less.'], [40, 'regen2', 'Deep reserves', 'Recover 1 HP every 8 ticks.'], [45, 'nourished', 'Nourished', 'Food heals 10% more.']],
  woodcutting: [[20, 'bountiful1', 'Clean cuts', '10% chance of an extra log.'], [40, 'bountiful2', 'Forester\'s eye', '20% chance of an extra log.']],
  mining: [[20, 'bountiful1', 'Clean strikes', '10% chance of an extra ore.'], [30, 'gemEye', 'Gem eye', 'Gems are found twice as often.'], [40, 'bountiful2', 'Veinreader', '20% chance of an extra ore.']],
  fishing: [[20, 'bountiful1', 'Patient hands', '10% chance of an extra fish.'], [35, 'treasure', 'Treasure sense', 'Caskets and pearl shells are found twice as often.'], [40, 'bountiful2', 'Shoal reader', '20% chance of an extra fish.']],
  cooking: [[20, 'steadyHand', 'Steady hand', 'Burn chance is a quarter lower.'], [35, 'thrifty', 'Thrifty cook', '10% chance a meal\'s side ingredient is saved.']],
  smithing: [[20, 'saveBar1', 'Thrifty smith', '10% chance to save a bar at the anvil.'], [40, 'saveBar2', 'Master\'s touch', '15% chance to save a bar at the anvil.']],
};
// Level 50 mastery: claim once from the skill guide. Untradeable.
const MASTERY = {
  attack: { item: 'duelists_sigil', title: 'Bladesworn' }, strength: { item: 'titan_grips', title: 'Titan' }, defence: { item: 'bulwark_shield', title: 'Bulwark' },
  vitality: { item: 'evergreen_heart', title: 'Evergreen' }, woodcutting: { item: 'heartwood_axe', title: 'Heartwarden' }, mining: { item: 'deepvein_pickaxe', title: 'Deepdelver' },
  fishing: { item: 'tidecaller_harpoon', title: 'Tidecaller' }, cooking: { item: 'hearthkeeper_apron', title: 'Hearthkeeper' }, smithing: { item: 'forgemaster_hammer', title: 'Forgemaster' },
};
Object.assign(ITEMS, {
  duelists_sigil: { name: 'Duelist\'s sigil', icon: 'ring', c: '#c94a3a', value: 0, mastery: true, slot: 'ring', acc: 10, str: 3, req: { attack: 50 }, ex: 'Attack mastery. Worn by those who never miss.' },
  titan_grips: { name: 'Titan grips', icon: 'gloves', c: '#3aa055', value: 0, mastery: true, slot: 'hands', str: 8, def: 3, req: { strength: 50 }, ex: 'Strength mastery. Your hands feel like stone.' },
  bulwark_shield: { name: 'Bulwark of Brackenford', icon: 'shield', c: '#5a7ad0', value: 0, mastery: true, slot: 'offhand', def: 30, res: { poison: 0.1, fire: 0.1 }, req: { defence: 50 }, ex: 'Defence mastery. The village crest, in elder steel.' },
  evergreen_heart: { name: 'Evergreen heart', icon: 'amulet', c: '#d04a7a', value: 0, mastery: true, slot: 'amulet', def: 8, acc: 4, str: 4, regen: 8, req: { vitality: 50 }, ex: 'Vitality mastery. You recover very quickly.' },
  heartwood_axe: { name: 'Heartwood axe', icon: 'axe', c: '#e8c060', value: 0, mastery: true, tool: 'axe', tier: 8, req: { woodcutting: 50 }, ex: 'Woodcutting mastery. The best axe there is.' },
  deepvein_pickaxe: { name: 'Deepvein pickaxe', icon: 'pick', c: '#f0e0a0', value: 0, mastery: true, tool: 'pick', tier: 8, req: { mining: 50 }, ex: 'Mining mastery. Finds the seam by itself.' },
  tidecaller_harpoon: { name: 'Tidecaller', icon: 'harpoon', c: '#4a9ad0', value: 0, mastery: true, tool: 'any_fish', tier: 3, req: { fishing: 50 }, ex: 'Fishing mastery. Works as a net, rod and harpoon.' },
  hearthkeeper_apron: { name: 'Hearthkeeper\'s apron', icon: 'plate', c: '#d07a3a', value: 0, mastery: true, slot: 'body', def: 4, foodBonus: 0.2, req: { cooking: 50 }, ex: 'Cooking mastery. Food heals 20% more while worn.' },
  forgemaster_hammer: { name: 'Forgemaster\'s hammer', icon: 'mace', c: '#a0a0b0', value: 0, mastery: true, slot: 'weapon', family: 'mace', speed: 5, pierce: 0.35, acc: 34, str: 36, req: { attack: 45, smithing: 50 }, ex: 'Smithing mastery. A hammer that remembers every blade.' },
});
const SLOTS = ['head', 'cape', 'amulet', 'weapon', 'body', 'offhand', 'legs', 'hands', 'feet', 'ring'];
const SLOT_NAMES = { head: 'Head', cape: 'Cape', amulet: 'Amulet', weapon: 'Weapon', body: 'Chest', offhand: 'Off-hand', legs: 'Legs', hands: 'Hands', feet: 'Feet', ring: 'Ring' };


// Character appearance choices (Block 06). Saves store indexes into these lists.
const LOOKS = { skin: ['#f0c8a0', '#e0b08a', '#c89070', '#a0704a', '#7a5034', '#5a3a24'], hair: ['#6a3a1a', '#2a1a10', '#c8a040', '#a04020', '#d8d0c0', '#3a3a3a', '#6a2a6a'], shirt: ['#2a5aa8', '#a83a2a', '#3a8a3a', '#8a6a2a', '#6a3a8a', '#2a8a8a', '#d8d0c0'] };
const SHOP_STOCK = ['bronze_axe', 'bronze_pickaxe', 'fishing_net', 'fishing_rod', 'iron_axe', 'iron_pickaxe', 'shrimp', 'trout', 'bronze_sword', 'bronze_dagger', 'travellers_cloak', 'kelp', 'forest_mushroom', 'coal'];
// Shops (v0.18). Pell is always open; the others open as a quest reward, RuneScape-style (quest: finish it to trade).
const SHOPS = {
  pell: { name: 'Pell\'s Provisions', stock: SHOP_STOCK },
  brannoc: { name: 'Brannoc\'s Forge', npc: 'brannoc', quest: 'forge', stock: ['coal', 'iron_ore', 'bronze_bar', 'iron_bar', 'iron_sword', 'iron_plate', 'iron_axe', 'iron_pickaxe', 'iron_harpoon'] },
  ysolde: { name: 'Eastwatch Supplies', npc: 'ysolde', quest: 'ashroad', stock: ['pike', 'eel', 'pike_pie', 'mire_broth', 'bark', 'resin', 'hardiron_bar', 'reinforced_net', 'silverline_rod'] },
};

// Monsters. att/str/def are levels; maxHit is damage cap. speed = ticks per attack.
const MONSTERS = {
  rat: { name: 'Meadow rat', level: 2, hp: 5, att: 1, def: 1, maxHit: 1, speed: 4, color: '#8a7a6a', size: 0.45,
    respawn: 15 },
  thornling: { name: 'Thornling', level: 7, hp: 14, att: 6, def: 5, maxHit: 2, speed: 4, color: '#5a8a2a', size: 0.6,
    respawn: 20 },
  wolf: { name: 'Ridge wolf', level: 16, hp: 26, att: 14, def: 12, maxHit: 4, speed: 4, color: '#7a7a82', size: 0.65,
    respawn: 25 },
  crawler: { name: 'Bog crawler', level: 13, hp: 22, att: 12, def: 10, maxHit: 3, speed: 4, color: '#3a6a4a', size: 0.6, aggressive: true,
    respawn: 20 },
  mirewyrm: { name: 'The Mirewyrm', level: 28, hp: 120, att: 24, def: 18, maxHit: 6, speed: 5, color: '#2f8a4a', size: 1.5, boss: true, aggressive: true,
    respawn: 60 },
  // Block 07: creatures for levels 20-50 in the eastern lands, each with its own behaviour.
  //   pack: nearby kin within this many tiles join the fight · armour: share of damage soaked (maces and Crushing blows cut through)
  //   ambush: first hit multiplier · venom/burn: [min, max, ticks] damage over time (resistances apply)
  //   slam: telegraphed blow around itself every n attacks · deathBurst: telegraphed fire when it dies
  //   drain: heals this share of damage dealt · blink: steps through the mist every n ticks
  ashhound: { name: 'Ashhound', level: 22, hp: 34, att: 20, def: 15, maxHit: 5, speed: 3, color: '#6a5a50', size: 0.65, aggressive: true, pack: 4,
    respawn: 20 },
  shale_beetle: { name: 'Shale beetle', level: 26, hp: 30, att: 18, def: 30, maxHit: 5, speed: 5, color: '#5a6470', size: 0.6, armour: 0.35,
    respawn: 20 },
  pine_stalker: { name: 'Pine stalker', level: 31, hp: 48, att: 30, def: 24, maxHit: 7, speed: 4, color: '#8a7a5a', size: 0.7, aggressive: true, ambush: 1.6,
    respawn: 25 },
  cave_lurker: { name: 'Cave lurker', level: 36, hp: 58, att: 32, def: 30, maxHit: 6, speed: 4, color: '#4a3a5a', size: 0.7, aggressive: true, venom: [1, 3, 8],
    respawn: 25 },
  cinderling: { name: 'Cinderling', level: 40, hp: 64, att: 36, def: 32, maxHit: 8, speed: 4, color: '#ff7a2a', size: 0.6, burn: [1, 3, 6], deathBurst: [5, 9],
    respawn: 25 },
  grove_warden: { name: 'Grove warden', level: 45, hp: 110, att: 40, def: 40, maxHit: 12, speed: 6, color: '#5a7a3a', size: 1.0, armour: 0.15, slam: { every: 3, dmg: [9, 15] },
    respawn: 35 },
  mist_wraith: { name: 'Mist wraith', level: 49, hp: 80, att: 46, def: 36, maxHit: 9, speed: 4, color: '#b8c8d8', size: 0.8, aggressive: true, drain: 0.5, blink: 6,
    respawn: 30 },
  // v0.18: the Thornwood (south-west forest), level 22-32, for The Thornwood Hunt
  briar_boar: { name: 'Briar boar', level: 24, hp: 42, att: 22, def: 20, maxHit: 5, speed: 4, color: '#6a4a3a', size: 0.7, aggressive: true, ambush: 1.3,
    respawn: 22 },
  gnarltusk: { name: 'Old Gnarltusk', level: 32, hp: 170, att: 28, def: 24, maxHit: 7, speed: 5, color: '#5a3a2a', size: 1.35, boss: true, aggressive: true,
    respawn: 60 },
  golem: { name: 'Cinder Colossus', level: 48, hp: 240, att: 42, def: 38, maxHit: 11, speed: 5, color: '#5a4a44', size: 1.7, boss: true, aggressive: true,
    respawn: 90 },
};

// Quests: stage 0 = not started; final stage = done.
// Expansions: every block of new content registers here, and its quests carry `expansion: '<id>'`
// (story series default to their series id). The Cape of Deeds needs every quest in every expansion, so when a
// new expansion ships, cape owners must finish it before they can wear the cape again (core.js capeProgress).
const EXPANSIONS = [
  { id: 'base', name: 'Main quests', version: '0.1.0' },
  { id: 'pact', name: 'The Broken Pact', version: '0.17.0' },
];
const QUESTS = {
  kindling: { qp: 1, difficulty: 'Novice', name: 'Kindling for Wren', npc: 'wren', done: 2, items: ['wrens_mittens'], reward: 'Wren\'s mittens (burn less food while you wear them), Cooking XP',
    journal: [
      'Old Wren lives by the north lake. She may need a hand.',
      'Bring Wren 6 Logs and 3 cooked Shrimp.',
      'Wren is warm and well fed. Quest complete!'] },
  forge: { qp: 1, difficulty: 'Novice', name: 'The Cold Forge', npc: 'brannoc', done: 2, items: ['iron_pickaxe'], reward: 'Iron pickaxe, Brannoc\'s forge stall opens to you, Smithing XP',
    journal: [
      'Brannoc the smith in Brackenford looks troubled.',
      'Smelt 4 Bronze bars (copper + tin at the furnace) and bring them to Brannoc.',
      'The forge burns again. Quest complete!'] },
  mire: { qp: 2, difficulty: 'Intermediate', name: 'Whispers in the Mire', npc: 'maeve', done: 3, items: ['warden_charm'], reward: 'Warden\'s charm, Attack, Strength & Defence XP', req: { cb: 12 },
    kills: [{ stage: 1, monster: 'crawler', n: 5, key: 'crawlers', done: 'You\'ve slain 5 Bog crawlers. Return to Elder Maeve.' }],
    journal: [
      'Elder Maeve worries about the swamp to the south-east. (Combat level 12.)',
      'Slay 5 Bog crawlers in the swamp ({crawlers}/5).',
      'Slay the Mirewyrm in the heart of the swamp and bring its eye to Elder Maeve.',
      'The mire is quiet. Quest complete!'] },
  // v0.18: Tamsin's quest in the Thornwood, the bridge between the mire and the east (combat 22-32).
  thornwood: { qp: 2, difficulty: 'Intermediate', name: 'The Thornwood Hunt', npc: 'tamsin', done: 5, items: ['thornwood_cloak'],
    reward: 'Thornwood cloak, travel to Corin\'s camp, Corin teaches you to work boar hide, Strength XP', req: { cb: 22 },
    kills: [{ stage: 2, monster: 'briar_boar', n: 5, key: 'boars', done: 'Five boars down. Go back to Corin at his camp.' }],
    journal: [
      'Tamsin, the bridge warden, keeps glancing at the south-west forest. (Combat level 22.)',
      'Tamsin\'s brother Corin went hunting in the Thornwood, the south-west corner of the forest, and hasn\'t come back. Find his camp.',
      'Corin is hurt. Maddened briar boars have overrun the Thornwood: slay 5 of them ({boars}/5).',
      'The boars follow Old Gnarltusk. Slay him and bring his tusk to Corin.',
      'Corin can walk again. Tell Tamsin her brother is safe.',
      'The Thornwood is quiet and Corin is home. Quest complete!'] },
  // v0.19 (sandbox quest framework): run entirely by QUEST_SCRIPTS in questkit.js, no quest-specific engine code.
  ledger: { qp: 1, difficulty: 'Novice', name: 'Pell\'s Missing Ledger', npc: 'pell', done: 5, items: ['ledger_stamp'],
    reward: 'Pell gives you 10% off for good, the Ledger stamp (a trinket for your pack)',
    journal: [
      'Pell the shopkeeper is flustered about something. He keeps patting his apron.',
      'Pell\'s account ledger has vanished from the counter. Look around the back of the General store for clues.',
      'Something with hooves and a taste for paper went out the back. Ask Tamsin at the west bridge if she saw anything.',
      'Tamsin saw a goat trot past towards the farmhouse, chewing. Search the hay by the farmhouse.',
      'You have what\'s left of the ledger. Help Pell work out the missing sum.',
      'The books balance, and Pell has sworn off leaving paper near the back door. Quest complete!'] },
  bottle: { qp: 0, difficulty: 'Novice', name: 'A Message in a Bottle', npc: 'wren', done: 3, items: ['lornes_net'],
    reward: 'Lorne\'s net (a better net from Fishing 10)',
    journal: [
      'Some things only turn up in a fishing net.',
      'A sealed bottle held a note: "Where the north stones dip their toes in the lake, I left my good net for whoever needs it. — L." Search the north shore of the lake.',
      'You found an old net wrapped in oilcloth, with an L stitched in the corner. Old Wren by the lake might know who L was.',
      'Lorne\'s net has a new owner. Miniquest complete!'] },
  // Block 11: quests for the eastern lands
  ashroad: { qp: 2, difficulty: 'Intermediate', name: 'The Ashen Road', npc: 'ysolde', done: 3, items: ['ashhide_vest'], reward: 'Ashhide vest, Eastwatch merchants trade with you, Attack & Defence XP', req: { cb: 18 },
    kills: [{ stage: 1, monster: 'ashhound', n: 6, key: 'ashhounds', done: 'The road is quieter. Return to Ysolde.' }],
    journal: [
      'Ysolde the ranger guards the road into Ashwood Vale. (Combat level 18.)',
      'Drive back the ashhound packs: slay 6 Ashhounds ({ashhounds}/6).',
      'Bring Ysolde 4 Ashhound hides and 1 Iron bar to mend the road wards.',
      'The Ashen Road is safe for travellers. Quest complete!'] },
  hollow: { qp: 2, difficulty: 'Intermediate', name: 'Lights in the Hollowdeep', npc: 'doran', done: 3, items: ['lantern_charm'], reward: 'Lantern charm, Hollowdeep rocks sometimes give a second ore, Mining XP', req: { skill: ['mining', 30] },
    kills: [{ stage: 1, monster: 'cave_lurker', n: 4, key: 'lurkers', done: 'The lurkers have scattered. Return to Doran.' }],
    journal: [
      'Old Doran sits by the Hollowdeep cavern, staring at the dark. (Mining 30.)',
      'Clear the cavern mouth: slay 4 Cave lurkers ({lurkers}/4).',
      'Bring Doran 5 Coal and 2 Silver bars to relight the old miners\' lamps.',
      'The Hollowdeep glows again. Quest complete!'] },
  grove: { qp: 3, difficulty: 'Experienced', name: 'The Withering Grove', npc: 'ilsa', done: 3, items: ['keepers_sigil'], reward: 'Keeper\'s sigil, Strength & Vitality XP', req: { quest: 'ashroad', cb: 40 },
    kills: [{ stage: 1, monster: 'grove_warden', n: 3, key: 'wardens', done: 'The maddened wardens are at rest. Return to Ilsa.' }],
    journal: [
      'Ilsa keeps the Elder Grove. Something is wrong with its guardians. (Finish The Ashen Road; combat level 40.)',
      'Put the maddened Grove wardens to rest: 3 of them ({wardens}/3).',
      'Bring Ilsa 3 Mist essence from the wraiths of Mistmere, to cleanse the grove.',
      'The grove breathes again. Quest complete!'] },
  // Elite quest (v0.15): needs quest points and levels; its reward can only be worn by those who finished it.
  oath: { qp: 5, difficulty: 'Elite', name: 'The Warden\'s Oath', npc: 'halric', done: 3, items: ['warden_mantle'],
    reward: 'Warden\'s mantle (only those who swore the oath may wear it), Attack, Defence & Smithing XP',
    req: { qp: 9, quest: 'mire', skills: [['attack', 35], ['defence', 35], ['smithing', 30], ['cooking', 30]] },
    kills: [
      { stage: 1, monster: 'mirewyrm', n: 1, key: 'oath_wyrm', done: 'The Mirewyrm falls for the oath. Now lay Isolde the Hexweaver to rest.' },
      { stage: 1, monster: 'isolde', n: 1, key: 'oath_isolde', done: 'Isolde rests, as the oath asks. Return to Warden-Captain Halric when both trials are done.' }],
    journal: [
      'Warden-Captain Halric drinks alone at the Brackenford Inn. He is looking for someone to take up the wardens\' old oath.',
      'Prove yourself in two trials: slay the Mirewyrm ({oath_wyrm}/1) and lay Isolde the Hexweaver to rest in the Vigil Glade ({oath_isolde}/1). Then return to Halric.',
      'Bring Halric what he needs to forge a warden\'s mantle: 5 Hardiron bars, 2 Silver bars and 3 Ashhound hides.',
      'You have sworn the Warden\'s Oath and wear its mantle. Quest complete!'] },
  // The Broken Pact (lore brief, v0.17): five chapters, all from Archivist Odell Penhallow in Brackenford.
  // Steps are run by pact.js (PACT_STEPS). Every chapter counts toward the Cape of Deeds (EXPANSIONS).
  pact_echoes: { qp: 1, difficulty: 'Novice', series: 'pact', chapter: 1, name: 'The Broken Pact I: Echoes Beneath Brackenford', npc: 'archivist', done: 5,
    reward: 'A new Chronicle in your Quests tab, 250 coins',
    journal: [
      'Archivist Odell Penhallow keeps a cluttered study in the cottage west of the square. He collects old stories.',
      'Odell asks you to look at the old foundation stones on the west side of the village.',
      'Find the founders\' memorial near the square and read it.',
      'Find the stone with three marks, west of the village, near the river path.',
      'Tell Odell what you found.',
      'Brackenford was built on something older. Quest complete!'] },
  pact_beneath: { qp: 2, difficulty: 'Intermediate', series: 'pact', chapter: 2, name: 'The Broken Pact II: The Stone That Remembers', npc: 'archivist', done: 5,
    reward: 'Mining & Smithing XP', req: { quest: 'pact_echoes', skills: [['mining', 15], ['smithing', 12]] },
    journal: [
      'Odell has a theory about the old mines north of Brackenford. (Finish chapter I; Mining 15, Smithing 12.)',
      'Find the cracked seal-stone by the quarry in the north-east hills.',
      'The seal will not move by hand. Ask Brannoc the smith to forge a wedge: bring him 3 Iron bars and 4 Coal.',
      'Take Brannoc\'s wedge back to the Bellstone seal and open it.',
      'Tell Odell what was behind the seal.',
      'Someone built the Delve, and it was not us. Quest complete!'] },
  pact_wilds: { qp: 2, difficulty: 'Intermediate', series: 'pact', chapter: 3, name: 'The Broken Pact III: Roots of the Old Wild', npc: 'archivist', done: 7,
    reward: 'Fishing & Vitality XP', req: { quest: 'pact_beneath', quests: ['mire'], cb: 20 },
    kills: [{ stage: 3, monster: 'crawler', n: 4, key: 'pw_crawlers', advance: true, done: 'The spring is clear of crawlers. Find the sunken antler arch in the mire.' }],
    journal: [
      'Odell wants to know who lived in the wild places. (Finish chapter II and Whispers in the Mire; combat level 20.)',
      'Ask Elder Maeve what the old fen-folk believed.',
      'Find the soured spring in the swamp.',
      'Bog crawlers foul the spring: drive off 4 of them ({pw_crawlers}/4).',
      'Find the sunken antler arch in the mire.',
      'Read the inscription by the reliquary in the Vigil Glade.',
      'Tell Odell about the wild-folk.',
      'The wild remembered them. Quest complete!'] },
  pact_embers: { qp: 3, difficulty: 'Experienced', series: 'pact', chapter: 4, name: 'The Broken Pact IV: Ashes of the Ember Throne', npc: 'archivist', done: 7,
    reward: 'Smithing XP', req: { quest: 'pact_wilds', cb: 30, skills: [['smithing', 30]] },
    journal: [
      'Odell turns to the ash lands. Who burned them, and why? (Finish chapter III; combat level 30, Smithing 30.)',
      'Ask Ysolde the ranger about the ash lands.',
      'Search the battlefield remains in Ashwood Vale.',
      'Find the ancient banner in the south of the vale.',
      'Read the tablet near the Cinder Crown\'s brazier.',
      'The tablet mentions ember-metal. Bring Brannoc 2 Ember bars so he can test what the old smiths knew.',
      'Tell Odell that two stories disagree.',
      'Two peoples remember the same war differently. Quest complete!'] },
  pact_circle: { qp: 4, difficulty: 'Elite', series: 'pact', chapter: 5, name: 'The Broken Pact V: The Fractured Circle', npc: 'archivist', done: 7, items: ['pact_sigil'],
    reward: 'The Pact sigil (only those who finished the Broken Pact may wear it), Mining XP', req: { quest: 'pact_embers', cb: 40, skills: [['mining', 40]] },
    kills: [{ stage: 5, monster: 'mist_wraith', n: 3, key: 'pc_wraiths', advance: true, done: 'The wraiths drawn to the Ring are gone. Return to Odell.' }],
    journal: [
      'Odell has one last lead: the place where the Pact was sworn. (Finish chapter IV; combat level 40, Mining 40.)',
      'Ask Old Doran about the great door deep in the Hollowdeep.',
      'Find the great door in the Hollowdeep cavern.',
      'Find the broken stag statue in the Elder Grove.',
      'Find the buried stone in the hills between the village and the mines, where three toppled stones lie.',
      'The Ring has woken, and mist wraiths are drawn to it. Slay 3 Mist wraiths ({pc_wraiths}/3).',
      'Tell Odell everything.',
      'The Concord Ring stands again, and something has noticed. Quest complete!'] },
};

// Sandbox quest framework (v0.19, docs/QUEST_FRAMEWORK.md): what kind of quest each one is, where, how long,
// how players hear about it (rumours: NPCs who mention it; discover: found by a level or another quest; reveals: on finish).
// Statuses (undiscovered, locked, available, in progress, completed) and the journal are built from this in questkit.js.
const QUEST_INFO = {
  kindling: { cat: 'standalone', region: 'Brackenford', length: 'Short', start: 'Old Wren, in her hut by the north lake.', discover: { tut: true } },
  forge: { cat: 'standalone', region: 'Brackenford', length: 'Short', start: 'Brannoc, in the smithy on the square.', rumours: ['pell'] },
  ledger: { cat: 'standalone', region: 'Brackenford', length: 'Short', start: 'Pell, in the General store.' },
  mire: { cat: 'regional', region: 'Brackenford mire', length: 'Medium', start: 'Elder Maeve, in the Elder\'s hut south of the square.', rumours: ['wren', 'tamsin'] },
  thornwood: { cat: 'regional', region: 'The Thornwood', length: 'Medium', start: 'Tamsin, at the west bridge.', rumours: ['maeve', 'halric'] },
  bottle: { cat: 'mini', region: 'North lake', length: 'Short', start: 'Who knows? Keep fishing.', hidden: true },
  ashroad: { cat: 'regional', region: 'Ashwood Vale', length: 'Medium', start: 'Ysolde the ranger, at Eastwatch camp.', rumours: ['maeve', 'halric', 'tamsin'] },
  hollow: { cat: 'regional', region: 'Hollowdeep', length: 'Medium', start: 'Old Doran, at the mouth of the Hollowdeep.', rumours: ['brannoc'], discover: { skill: ['mining', 25] } },
  grove: { cat: 'regional', region: 'Elder Grove', length: 'Long', start: 'Ilsa, keeper of the Elder Grove.', rumours: ['ysolde'] },
  oath: { cat: 'standalone', region: 'Brackenford', length: 'Long', start: 'Warden-Captain Halric, at the Brackenford Inn.', discover: { qp: 6 } },
  pact_echoes: { cat: 'series', lore: true, region: 'Brackenford', length: 'Short', start: 'Archivist Odell, in the cottage west of the square.' },
  pact_beneath: { cat: 'series', lore: true, region: 'North-east hills', length: 'Medium', start: 'Archivist Odell.' },
  pact_wilds: { cat: 'series', lore: true, region: 'Brackenford mire', length: 'Long', start: 'Archivist Odell.' },
  pact_embers: { cat: 'series', lore: true, region: 'Ashwood Vale', length: 'Long', start: 'Archivist Odell.' },
  pact_circle: { cat: 'lore', series: 'pact', region: 'Mireholt', length: 'Long', start: 'Archivist Odell.' },
};
Object.entries(QUEST_INFO).forEach(([q, i]) => Object.assign(QUESTS[q], i));
// Rumours: what an NPC says when asked for news (only about quests you haven't heard of yet).
const QUEST_RUMOURS = {
  forge: 'Brannoc\'s been in a foul mood since his apprentice ran off. Cold forge, cold smith, I say.',
  mire: 'Elder Maeve is worried about the swamp south-east of the village. Fishers have gone missing.',
  thornwood: 'Tamsin at the west bridge keeps staring into the forest. Her brother went hunting days ago.',
  ashroad: 'Merchants won\'t take the east road any more. Ashhounds. There\'s a ranger, Ysolde, holding it at Eastwatch.',
  hollow: 'An old miner called Doran sits by the Hollowdeep cavern every day. Says the lamps went out down there.',
  grove: 'The keeper of the Elder Grove, Ilsa, has a sickness in her trees. Only a strong fighter could help.',
};
const BOUNTY_POOL = [
  { kind: 'kill', target: 'rat', n: [5, 8], reward: 5, skill: 'attack', minCb: 1 },
  { kind: 'kill', target: 'thornling', n: [4, 8], reward: 14, skill: 'strength', minCb: 5 },
  { kind: 'kill', target: 'crawler', n: [4, 7], reward: 30, skill: 'defence', minCb: 14 },
  { kind: 'kill', target: 'wolf', n: [4, 7], reward: 38, skill: 'attack', minCb: 16 },
  { kind: 'kill', target: 'ashhound', n: [5, 8], reward: 48, skill: 'attack', minCb: 20 },
  { kind: 'kill', target: 'briar_boar', n: [4, 7], reward: 52, skill: 'strength', minCb: 22 },
  { kind: 'kill', target: 'shale_beetle', n: [4, 7], reward: 55, skill: 'strength', minCb: 24 },
  { kind: 'kill', target: 'pine_stalker', n: [4, 6], reward: 70, skill: 'defence', minCb: 29 },
  { kind: 'kill', target: 'cave_lurker', n: [4, 6], reward: 85, skill: 'attack', minCb: 34 },
  { kind: 'kill', target: 'cinderling', n: [3, 6], reward: 100, skill: 'strength', minCb: 38 },
  { kind: 'kill', target: 'grove_warden', n: [2, 4], reward: 160, skill: 'defence', minCb: 43 },
  { kind: 'kill', target: 'mist_wraith', n: [2, 4], reward: 180, skill: 'attack', minCb: 46 },
  { kind: 'kill', target: 'mirewyrm', n: [1, 2], reward: 300, skill: 'strength', minCb: 24 },
  { kind: 'kill', target: 'golem', n: [1, 1], reward: 900, skill: 'defence', minCb: 40 },
  { kind: 'gather', target: 'logs', n: [10, 20], reward: 6, skill: 'woodcutting', minSkill: ['woodcutting', 1] },
  { kind: 'gather', target: 'oak_logs', n: [8, 15], reward: 16, skill: 'woodcutting', minSkill: ['woodcutting', 10] },
  { kind: 'gather', target: 'copper_ore', n: [8, 15], reward: 7, skill: 'mining', minSkill: ['mining', 1] },
  { kind: 'gather', target: 'iron_ore', n: [8, 14], reward: 20, skill: 'mining', minSkill: ['mining', 12] },
  { kind: 'gather', target: 'raw_shrimp', n: [10, 18], reward: 6, skill: 'fishing', minSkill: ['fishing', 1] },
  { kind: 'gather', target: 'raw_trout', n: [8, 14], reward: 18, skill: 'fishing', minSkill: ['fishing', 12] },
  { kind: 'gather', target: 'willow_logs', n: [10, 18], reward: 26, skill: 'woodcutting', minSkill: ['woodcutting', 22] },
  { kind: 'gather', target: 'silverpine_logs', n: [10, 16], reward: 40, skill: 'woodcutting', minSkill: ['woodcutting', 30] },
  { kind: 'gather', target: 'emberwood_logs', n: [8, 14], reward: 60, skill: 'woodcutting', minSkill: ['woodcutting', 40] },
  { kind: 'gather', target: 'gold_ore', n: [8, 14], reward: 36, skill: 'mining', minSkill: ['mining', 25] },
  { kind: 'gather', target: 'emberstone', n: [8, 12], reward: 52, skill: 'mining', minSkill: ['mining', 35] },
  { kind: 'gather', target: 'darksteel_ore', n: [6, 10], reward: 70, skill: 'mining', minSkill: ['mining', 40] },
  { kind: 'gather', target: 'raw_eel', n: [8, 14], reward: 30, skill: 'fishing', minSkill: ['fishing', 25] },
  { kind: 'gather', target: 'raw_emberfin', n: [8, 12], reward: 48, skill: 'fishing', minSkill: ['fishing', 35] },
  { kind: 'gather', target: 'raw_ghost_carp', n: [6, 10], reward: 64, skill: 'fishing', minSkill: ['fishing', 40] },
  { kind: 'gather', target: 'glimmer_bar', n: [5, 9], reward: 60, skill: 'smithing', minSkill: ['smithing', 27] },
  { kind: 'gather', target: 'darksteel_bar', n: [4, 8], reward: 90, skill: 'smithing', minSkill: ['smithing', 38] },
  { kind: 'gather', target: 'pike', n: [6, 12], reward: 34, skill: 'cooking', minSkill: ['cooking', 20] },
  { kind: 'gather', target: 'emberfin', n: [6, 10], reward: 56, skill: 'cooking', minSkill: ['cooking', 35] },
  { kind: 'gather', target: 'bronze_bar', n: [5, 10], reward: 18, skill: 'smithing', minSkill: ['smithing', 1] },
  { kind: 'gather', target: 'trout', n: [6, 12], reward: 22, skill: 'cooking', minSkill: ['cooking', 12] },
];

// Long-term goals. test(p, h) gets the player and helpers { lvl, total, cb, kills }.
const MILESTONES = [
  { id: 'lv10', name: 'Getting the hang of it', desc: 'Reach level 10 in any skill', coins: 100, test: (p, h) => SKILLS.some((s) => h.lvl(s) >= 10) },
  { id: 'lv20', name: 'Seasoned', desc: 'Reach level 20 in any skill', coins: 300, test: (p, h) => SKILLS.some((s) => h.lvl(s) >= 20) },
  { id: 'lv30', name: 'Specialist', desc: 'Reach level 30 in any skill', coins: 800, test: (p, h) => SKILLS.some((s) => h.lvl(s) >= 30) },
  { id: 'lv40', name: 'Expert', desc: 'Reach level 40 in any skill', coins: 2000, test: (p, h) => SKILLS.some((s) => h.lvl(s) >= 40) },
  { id: 'lv50', name: 'Mastery', desc: 'Reach level 50 (the maximum) in any skill', coins: 5000, test: (p, h) => SKILLS.some((s) => h.lvl(s) >= 50) },
  { id: 't100', name: 'Well rounded', desc: 'Reach total level 100', coins: 500, test: (p, h) => h.total() >= 100 },
  { id: 't200', name: 'Jack of all trades', desc: 'Reach total level 200', coins: 1500, test: (p, h) => h.total() >= 200 },
  { id: 't300', name: 'Pillar of Brackenford', desc: 'Reach total level 300', coins: 4000, test: (p, h) => h.total() >= 300 },
  { id: 't450', name: 'Legend of Mireholt', desc: 'Reach total level 450 (every skill maxed)', coins: 20000, test: (p, h) => h.total() >= 450 },
  { id: 'cb20', name: 'Brawler', desc: 'Reach combat level 20', coins: 300, test: (p, h) => h.cb() >= 20 },
  { id: 'cb40', name: 'Champion', desc: 'Reach combat level 40', coins: 2000, test: (p, h) => h.cb() >= 40 },
  { id: 'k100', name: 'Pest control', desc: 'Defeat 100 creatures', coins: 400, test: (p, h) => h.kills() >= 100 },
  { id: 'k1000', name: 'Unstoppable', desc: 'Defeat 1,000 creatures', coins: 4000, test: (p, h) => h.kills() >= 1000 },
  { id: 'wyrm1', name: 'Wyrmslayer', desc: 'Defeat the Mirewyrm', coins: 300, test: (p) => (p.kc.mirewyrm || 0) >= 1 },
  { id: 'wyrm25', name: 'Mire master', desc: 'Defeat the Mirewyrm 25 times', coins: 3000, test: (p) => (p.kc.mirewyrm || 0) >= 25 },
  { id: 'golem1', name: 'Colossus breaker', desc: 'Defeat the Cinder Colossus', coins: 1000, test: (p) => (p.kc.golem || 0) >= 1 },
  { id: 'golem10', name: 'Forged in fire', desc: 'Defeat the Cinder Colossus 10 times', coins: 6000, test: (p) => (p.kc.golem || 0) >= 10 },
  { id: 'quests', name: 'Hero of Brackenford', desc: 'Complete every quest', coins: 1000, test: (p) => Object.keys(QUESTS).every((q) => p.quests[q] >= QUESTS[q].done) },
  { id: 'streak10', name: 'Reliable', desc: 'Reach a bounty streak of 10', coins: 1500, test: (p) => p.streak >= 10 },
  { id: 'rich', name: 'Deep pockets', desc: 'Hold 100,000 coins (pack + bank)', coins: 0, test: (p) => (p.bank.coins || 0) + p.inv.reduce((n, s) => n + (s && s.id === 'coins' ? s.qty : 0), 0) >= 100000 },
];
const RANKS = [[0, 'Newcomer'], [30, 'Villager'], [60, 'Apprentice'], [100, 'Journeyman'], [150, 'Adept'], [200, 'Veteran'], [270, 'Expert'], [340, 'Master'], [400, 'Grandmaster'], [450, 'Legend']];

// ---------- The Vigil Sisters (v0.13): an entry-level boss run in Vigil Glade, south of Brackenford ----------
// Three spectral sisters keep the glade: one fights up close, one shoots from afar, one casts hexes.
// Players still fight with melee only; each sister's set gives melee gear with a full-set effect.
const SISTERS = ['maren', 'sable', 'isolde'];
Object.assign(MONSTERS, {
  varkh: { name: 'Varkh, the Cinder-Thane', level: 42, hp: 220, att: 40, def: 34, maxHit: 9, speed: 5, color: '#c8502a', size: 1.3, boss: true, crown: true, respawn: 0 },
  cinder_imp: { name: 'Cinder imp', level: 30, hp: 18, att: 28, def: 20, maxHit: 4, speed: 4, color: '#ff8a3a', size: 0.55, crown: true, respawn: 0, aggressive: true },
  maren: { name: 'Maren the Thornblade', level: 22, hp: 70, att: 22, def: 20, maxHit: 5, speed: 4, color: '#9a3a2a', size: 0.9, boss: true, vigil: 'melee', respawn: 0 },
  sable: { name: 'Sable the Farshot', level: 24, hp: 60, att: 24, def: 14, maxHit: 5, speed: 4, color: '#3a7a4a', size: 0.9, boss: true, vigil: 'ranged', range: 5, respawn: 0 },
  isolde: { name: 'Isolde the Hexweaver', level: 26, hp: 64, att: 24, def: 16, maxHit: 6, speed: 5, color: '#6a4aa8', size: 0.9, boss: true, vigil: 'magic', range: 4, respawn: 0 },
  hexmote: { name: 'Hexmote', level: 6, hp: 4, att: 1, def: 2, maxHit: 0, speed: 99, color: '#c8a8ff', size: 0.4, vigil: 'mote', passive: true, respawn: 0 },
});
const SETS = {
  thornblade: { name: 'Thornblade', sister: 'maren', pieces: ['thornblade_helm', 'thornblade_plate', 'thornblade_legs', 'thornblade'], effect: 'Briarback', desc: 'When a foe hits you, 30% of the damage (at least 1) is thrown back at it.' },
  farshot: { name: 'Farshot', sister: 'sable', pieces: ['farshot_hood', 'farshot_coat', 'farshot_legs', 'farshot_glaive'], effect: 'Twin strike', desc: 'Each hit has a 25% chance to strike again, for up to half your max hit.' },
  cinderforged: { name: 'Cinderforged', boss: 'varkh', pieces: ['cinder_helm', 'cinder_plate', 'cinder_legs', 'cinder_gauntlets'], effect: 'Kindleburst', desc: 'Every fifth hit you land bursts into flame, scorching every foe next to you for 3 to 6 damage.' },
  hexweave: { name: 'Hexweave', sister: 'isolde', pieces: ['hexweave_cowl', 'hexweave_robe', 'hexweave_skirt', 'hexbound_mace'], effect: 'Siphon', desc: 'Heal 1 health for every 4 damage you deal.' },
};
Object.assign(ITEMS, {
  cinder_helm: { name: 'Cinderforged helm', icon: 'helm', c: '#c8502a', value: 1400, slot: 'head', set: 'cinderforged', def: 16, acc: 2, str: 1, res: { fire: 0.05 }, req: { defence: 38 }, ex: 'Still warm. It will always be warm.' },
  cinder_plate: { name: 'Cinderforged plate', icon: 'plate', c: '#c8502a', value: 2200, slot: 'body', set: 'cinderforged', def: 40, str: 3, res: { fire: 0.1 }, req: { defence: 38 }, ex: 'Quenched in the Ashspire\'s fire the old Vaelthar way. Embers glow in the seams.' },
  cinder_legs: { name: 'Cinderforged greaves', icon: 'legs', c: '#c8502a', value: 1700, slot: 'legs', set: 'cinderforged', def: 27, str: 2, res: { fire: 0.05 }, req: { defence: 38 }, ex: 'Ash never settles on them.' },
  cinder_gauntlets: { name: 'Cinderforged gauntlets', icon: 'gloves', c: '#c8502a', value: 1500, slot: 'hands', set: 'cinderforged', acc: 6, str: 6, def: 5, req: { attack: 38 }, ex: 'Your fists smoke when you clench them.' },
  thornblade_helm: { name: 'Thornblade helm', icon: 'helm', c: '#9a3a2a', value: 700, slot: 'head', set: 'thornblade', def: 13, str: 1, req: { defence: 25 }, ex: 'Briars curl around the visor.' },
  thornblade_plate: { name: 'Thornblade plate', icon: 'plate', c: '#9a3a2a', value: 1000, slot: 'body', set: 'thornblade', def: 34, str: 2, req: { defence: 25 }, ex: 'Every plate edge is barbed.' },
  thornblade_legs: { name: 'Thornblade greaves', icon: 'legs', c: '#9a3a2a', value: 800, slot: 'legs', set: 'thornblade', def: 21, str: 1, req: { defence: 25 }, ex: 'Kick something. It will regret it.' },
  thornblade: { name: 'Thornblade', icon: 'sword', c: '#b04a3a', value: 1200, slot: 'weapon', set: 'thornblade', family: 'sword', speed: 4, acc: 21, str: 18, req: { attack: 25 }, ex: 'Maren\'s blade, wrapped in living thorn.' },
  farshot_hood: { name: 'Farshot hood', icon: 'helm', c: '#3a7a4a', value: 700, slot: 'head', set: 'farshot', def: 10, acc: 3, req: { defence: 25 }, ex: 'Keeps the rain off and the eyes sharp.' },
  farshot_coat: { name: 'Farshot coat', icon: 'plate', c: '#3a7a4a', value: 1000, slot: 'body', set: 'farshot', def: 27, acc: 5, req: { defence: 25 }, ex: 'Light enough to run in, tough enough to matter.' },
  farshot_legs: { name: 'Farshot leggings', icon: 'legs', c: '#3a7a4a', value: 800, slot: 'legs', set: 'farshot', def: 17, acc: 3, req: { defence: 25 }, ex: 'Made for long strides and quick turns.' },
  farshot_glaive: { name: 'Farshot glaive', icon: 'spear', c: '#5aa06a', value: 1200, slot: 'weapon', set: 'farshot', family: 'spear', speed: 4, acc: 24, str: 15, req: { attack: 25 }, ex: 'Sable\'s long blade. Strikes from two paces away.' },
  hexweave_cowl: { name: 'Hexweave cowl', icon: 'helm', c: '#6a4aa8', value: 700, slot: 'head', set: 'hexweave', def: 10, str: 2, req: { defence: 25 }, ex: 'Embroidered with sigils that hum faintly.' },
  hexweave_robe: { name: 'Hexweave robe', icon: 'plate', c: '#6a4aa8', value: 1000, slot: 'body', set: 'hexweave', def: 26, str: 3, req: { defence: 25 }, ex: 'Woven, then hexed, then woven again.' },
  hexweave_skirt: { name: 'Hexweave skirt', icon: 'legs', c: '#6a4aa8', value: 800, slot: 'legs', set: 'hexweave', def: 16, str: 2, req: { defence: 25 }, ex: 'The hem drifts as if underwater.' },
  hexbound_mace: { name: 'Hexbound mace', icon: 'mace', c: '#8a6ad0', value: 1200, slot: 'weapon', set: 'hexweave', family: 'mace', speed: 5, pierce: 0.3, acc: 18, str: 24, req: { attack: 25, strength: 20 }, ex: 'Isolde\'s focus, turned into something you can swing.' },
  // Area task keepsakes (deeds.js): one per area, better at each tier. Clue trail scrolls, caskets and rewards.
  wayfarer_boots_1: { name: 'Wayfarer boots (easy)', icon: 'boots', c: '#8a6a3a', value: 10, slot: 'feet', acc: 1, def: 2, untradeable: true, ex: 'Brackenford easy tasks. Good for long roads.' },
  wayfarer_boots_2: { name: 'Wayfarer boots (medium)', icon: 'boots', c: '#9a7a40', value: 10, slot: 'feet', acc: 2, def: 4, untradeable: true, ex: 'Brackenford medium tasks. Resoled by Pell himself.' },
  wayfarer_boots_3: { name: 'Wayfarer boots (hard)', icon: 'boots', c: '#c89a4a', value: 10, slot: 'feet', acc: 4, str: 2, def: 7, untradeable: true, ex: 'Brackenford hard tasks. Gold-stitched; the village knows your step.' },
  prospector_gloves_1: { name: 'Prospector gloves (easy)', icon: 'gloves', c: '#7a6a5a', value: 10, slot: 'hands', acc: 2, str: 1, untradeable: true, ex: 'Northern hills easy tasks.' },
  prospector_gloves_2: { name: 'Prospector gloves (medium)', icon: 'gloves', c: '#8a8a9a', value: 10, slot: 'hands', acc: 4, str: 3, untradeable: true, ex: 'Northern hills medium tasks. Iron-studded knuckles.' },
  prospector_gloves_3: { name: 'Prospector gloves (hard)', icon: 'gloves', c: '#6ae0f0', value: 10, slot: 'hands', acc: 7, str: 5, def: 2, untradeable: true, ex: 'Northern hills hard tasks. Glimmer threads catch the light.' },
  bogwalker_band_1: { name: 'Bogwalker band (easy)', icon: 'ring', c: '#4a6a3a', value: 10, slot: 'ring', def: 2, res: { poison: 0.05 }, untradeable: true, ex: 'The Mire easy tasks.' },
  bogwalker_band_2: { name: 'Bogwalker band (medium)', icon: 'ring', c: '#3a8a4a', value: 10, slot: 'ring', acc: 2, def: 4, res: { poison: 0.1 }, untradeable: true, ex: 'The Mire medium tasks. Smells faintly of swamp.' },
  bogwalker_band_3: { name: 'Bogwalker band (hard)', icon: 'ring', c: '#2fc06a', value: 10, slot: 'ring', acc: 4, str: 2, def: 6, res: { poison: 0.2 }, untradeable: true, ex: 'The Mire hard tasks. Venom slides off you.' },
  eastwatch_sash_1: { name: 'Eastwatch sash (easy)', icon: 'amulet', c: '#9a5a3a', value: 10, slot: 'amulet', acc: 2, str: 1, def: 2, untradeable: true, ex: 'Eastern lands easy tasks.' },
  eastwatch_sash_2: { name: 'Eastwatch sash (medium)', icon: 'amulet', c: '#c86a3a', value: 10, slot: 'amulet', acc: 4, str: 3, def: 4, res: { fire: 0.05 }, untradeable: true, ex: 'Eastern lands medium tasks. Ash-grey with an ember trim.' },
  eastwatch_sash_3: { name: 'Eastwatch sash (hard)', icon: 'amulet', c: '#ff8a3a', value: 10, slot: 'amulet', acc: 7, str: 5, def: 7, res: { fire: 0.1 }, untradeable: true, ex: 'Eastern lands hard tasks. Worn by the wardens of the east.' },
  clue_scroll: { name: 'Clue scroll', icon: 'scroll', c: '#e8dcb0', value: 0, open: 'clue', untradeable: true, ex: 'A treasure trail. Read it for the next step.' },
  clue_casket: { name: 'Treasure casket', icon: 'casket', c: '#c8a040', value: 0, open: 'cluecasket', ex: 'The end of a treasure trail. Open it!' },
  wayfinder_hat: { name: 'Wayfinder hat', icon: 'helm', c: '#6a3a8a', value: 800, slot: 'head', def: 3, acc: 1, ex: 'A wide-brimmed hat with a feather. Treasure trail reward.' },
  gilded_cape: { name: 'Gilded cape', icon: 'cape', c: '#e0b040', value: 1500, slot: 'cape', acc: 3, def: 3, ex: 'Gold thread on deep red. Treasure trail reward.' },
  trailblazer_boots: { name: 'Trailblazer boots', icon: 'boots', c: '#a0602a', value: 800, slot: 'feet', def: 3, acc: 1, ex: 'They never seem to get muddy. Treasure trail reward.' },
  cartographer_gloves: { name: 'Cartographer gloves', icon: 'gloves', c: '#c8a070', value: 800, slot: 'hands', acc: 3, ex: 'Ink-stained fingertips. Treasure trail reward.' },
  compass_amulet: { name: 'Compass amulet', icon: 'amulet', c: '#d8c060', value: 1200, slot: 'amulet', acc: 3, str: 3, ex: 'The needle points at whatever you want most. Treasure trail reward.' },
  horseshoe_ring: { name: 'Horseshoe ring', icon: 'ring', c: '#b0b0b8', value: 1200, slot: 'ring', str: 3, def: 1, ex: 'Lucky, apparently. Treasure trail reward.' },
  vigil_locket: { name: 'Locket of Three', icon: 'amulet', c: '#d8c8f0', value: 900, slot: 'amulet', acc: 6, str: 6, def: 6, ex: 'Three tiny portraits, one for each sister. Their memory leaves the glade with you.' },
});
MILESTONES.push(
  { id: 'vigil1', name: 'Vigil keeper', desc: 'Lay all three Vigil Sisters to rest in one vigil', coins: 500, test: (p) => (p.vigils || 0) >= 1 },
  { id: 'vigilset', name: 'Sister\'s favour', desc: 'Wear a full Vigil Sisters set', coins: 1500, test: () => Object.keys(SETS).some((s) => setWorn(s) === 4) },
);
