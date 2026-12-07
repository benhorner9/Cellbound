// Cellbound sandbox quest framework (v0.19, docs/QUEST_FRAMEWORK.md). DOM-free: built into the server engine.
//
// - Discovery: quests start undiscovered. Talking to the quest-giver, hearing a rumour, reading an item, searching a
//   spot, reaching a level or finishing another quest reveals them. Nothing forces an order after the tutorial.
// - Statuses: undiscovered, locked, available, in progress, completed (questStatus).
// - Scripted quests (QUEST_SCRIPTS) are pure data: talk, search, puzzle, skill-check, hand-in and kill steps, branching
//   choices, world-state flags and rewards. Adding one needs no engine change.
// - Rewards are paid once per character (player.qrew), whatever happens to the quest state afterwards.
// - Content versioning: QUESTS[q].v and QUEST_MIGRATIONS move saved progress forward when a published quest changes.
// - validateQuestData() checks ids, references, circular or unreachable requirements and scripts (unit tests,
//   scripts/gen-docs.js and, later, the server at start-up and the admin quest editor).
'use strict';

const QCATS = {
  standalone: { name: 'Standalone', icon: '📖' }, regional: { name: 'Regional', icon: '🗺️' }, series: { name: 'Series', icon: '📜' },
  lore: { name: 'Lore', icon: '🏛️' }, mini: { name: 'Miniquest', icon: '✨' },
};
const QLENGTHS = ['Short', 'Medium', 'Long'];
const QSTATUS = { undiscovered: 'Undiscovered', locked: 'Not started (locked)', available: 'Not started', now: 'In progress', done: 'Completed' };
const SERIES_INFO = { pact: { name: 'The Broken Pact', icon: '📜' } };
// World-state flags a quest can set. Each is per character (player.flags), so one player's progress never changes
// another player's world (multiplayer: the server keeps them per session, like quest stages).
const WORLD_FLAGS = {
  pell_discount: 'Pell gives you 10% off everything.',
  ledger_goat: 'You know where Bramble the goat hides.',
};
// When a published quest's steps change, bump QUESTS[q].v and add a migration from the old version:
// QUEST_MIGRATIONS.q = { 2: (stage, qdata) => newStage }. Saved progress is moved forward on load.
const QUEST_MIGRATIONS = {};
// Renown: the account-wide quest score (quest points). Separate from skill levels.
const RENOWN_TIERS = [[0, 'Newcomer'], [5, 'Wanderer'], [12, 'Adventurer'], [20, 'Veteran'], [28, 'Legend of Mireholt']];
const renownTitle = (n = questPoints()) => RENOWN_TIERS.filter(([p]) => n >= p).pop()[1];
// Draft quests (QUESTS[q].draft) are hidden from players until published; set QUEST_PREVIEW = true to test them.
let QUEST_PREVIEW = false;
const questEnabled = (q) => !!QUESTS[q] && (!QUESTS[q].draft || QUEST_PREVIEW);
const questCat = (q) => QUESTS[q].cat || 'standalone';

// ---------- discovery and status ----------
// Ben (2026-12-07): like a classic quest list, every quest in the game is always listed, from the start.
// Red = not started, yellow = in progress, green = completed. Rumours and discovery still give hints and
// lore, but nobody has to find a quest-giver to learn that a quest exists. Drafts stay hidden.
function questFound(q) { return !!QUESTS[q] && questEnabled(q); }
function discoverQuest(q, quiet) {
  if (!questEnabled(q) || questFound(q)) return false;
  (player.qfound || (player.qfound = {}))[q] = 1; dirty.quests = true;
  if (!quiet) chat(`Quest discovered: ${QUESTS[q].name}. It's in your quest journal.`, '#ffd34a');
  return true;
}
function questStatus(q) {
  if (questDone(q)) return 'done';
  if ((player.quests[q] || 0) > 0) return 'now';
  if (!questFound(q)) return 'undiscovered';
  return questOpen(q) ? 'available' : 'locked';
}
// Quests found by a level, by quest points or by finishing another quest (checked every few ticks).
function discoveryTick() {
  Object.entries(QUESTS).forEach(([q, d]) => {
    const r = d.discover; if (!r || questFound(q) || !questEnabled(q)) return;
    if ((r.skill && lvl(r.skill[0]) >= r.skill[1]) || (r.qp && questPoints() >= r.qp) || (r.quest && questDone(r.quest))) discoverQuest(q);
  });
}
function setFlag(f) { if (!WORLD_FLAGS[f]) return; (player.flags || (player.flags = {}))[f] = 1; dirty.quests = true; }
const hasFlag = (f) => !!(player.flags && player.flags[f]);

// ---------- scripted quests ----------
// A script: { start: { npc, label, offer, accept }, steps: { [stage]: step }, wait: { npc: text }, after: { npc: text },
//   idle: { npc: text }, reward: { items, xp, coins, flags, reveals } }.
// A step happens at an NPC (npc) or a quest spot (spot) and may need items (needs/take), levels (check), the kills
// listed in QUESTS[q].kills for this stage (kills), or the right answer (ask). It can give items, set flags and
// branch (next). Reaching QUESTS[q].done pays the reward.
const QUEST_SCRIPTS = {
  // ----- Brackenford -----
  kindling: {
    start: { npc: 'wren', lead: true, yes: 'Of course.', offer: 'Brr! My hands are too stiff to swing an axe this winter, and I haven\'t eaten a proper meal in days. Would you help an old woman?', accept: 'Bless you. Bring me <b>6 logs</b> and <b>3 cooked shrimp</b>. Net shrimp at the lake shallows and cook them on the range in town.' },
    steps: { 1: { npc: 'wren', needs: { logs: 6, shrimp: 3 }, take: { logs: 6, shrimp: 3 }, short: 'I still need 6 logs and 3 cooked shrimp.', text: 'Oh, wonderful! A fire and a hot meal. I haven\'t much, but I knitted these while I waited. Wear my <b>mittens</b> at the range and you\'ll burn far less food. My mother swore by them.', next: 2 } },
    after: { wren: 'Warm as toast, thanks to you.' },
    regive: { wren: ['wrens_mittens', 'Lost them already? Here, I knitted a spare pair. Mind these ones.'] },
    reward: { items: ['wrens_mittens'], xp: { cooking: 300 }, coins: 0 },
  },
  forge: {
    start: { npc: 'brannoc', lead: true, yes: 'I can learn.', offer: 'My apprentice ran off and left me with no stock. Can\'t fill orders without metal. You know your way around a furnace?', accept: 'Good. Mine <b>copper</b> and <b>tin</b> in the north-east hills, then smelt them at my furnace here. Bring me <b>4 bronze bars</b>.' },
    steps: { 1: { npc: 'brannoc', needs: { bronze_bar: 4 }, take: { bronze_bar: 4 }, short: 'Four bronze bars, friend.', text: 'Fine work! Here, take this iron pickaxe I\'ve been saving. And from now on my <b>forge stall</b> is open to you: coal, ore, bars and iron gear, at fair prices.', next: 2 } },
    after: { brannoc: 'The anvil\'s yours to use. Iron needs Smithing 12 to smelt.' },
    reward: { items: ['iron_pickaxe'], xp: { smithing: 500 }, coins: 0 },
  },
  mire: {
    start: { npc: 'maeve', lead: true, yes: 'I\'ll do it.', locked: 'I have a grave matter, but it needs someone who can handle themselves in a fight. Come back when you\'re a little stronger.', offer: 'Something stirs in the swamp south-east of here. Crawlers grow bold, and fishers have gone missing. Will you investigate?', accept: 'Thin the <b>Bog crawlers</b>. Slay 5 of them, then return to me. Take food, and some armour if you can make it.' },
    steps: {
      1: { npc: 'maeve', kills: true, short: (n) => `You've slain ${n} of 5 Bog crawlers.`, text: 'As I feared, they flee from something larger. A <b>Mirewyrm</b> has made its nest at the heart of the swamp. Slay it and bring me its eye. Watch the ground: when it spits, <b>move!</b>', next: 2 },
      2: { npc: 'maeve', needs: { wyrm_eye: 1 }, take: { wyrm_eye: 1 }, short: 'The Mirewyrm dwells in the centre of the swamp. Bring me its eye.', text: 'You did it! Brackenford owes you. Wear this charm, given only to our wardens.', next: 3 },
    },
    after: { maeve: 'The mire is calm, thanks to you. Though the Mirewyrm\'s kin may return.' },
    reward: { items: ['warden_charm'], xp: { attack: 600, strength: 600, defence: 600 }, coins: 0 },
  },
  // ----- the east -----
  ashroad: {
    start: { npc: 'ysolde', lead: true, locked: 'The vale is no place for green travellers. Come back when you can handle yourself in a fight.', offer: 'Ashhounds hunt this road in packs. Merchants won\'t come east while they do. Will you help me drive them back?', accept: 'Good. Slay <b>6 Ashhounds</b> in the vale. Mind the pack: strike one and the rest come running.' },
    steps: {
      1: { npc: 'ysolde', kills: true, short: (n) => `Six ashhounds, friend. So far: ${n}.`, text: 'The road is quieter already. One more thing: the old road wards are broken. Bring me <b>4 Ashhound hides</b> and an <b>Iron bar</b> and I\'ll mend them.', next: 2 },
      2: { npc: 'ysolde', needs: { ashhound_hide: 4, iron_bar: 1 }, take: { ashhound_hide: 4, iron_bar: 1 }, short: 'Four ashhound hides and an iron bar, for the wards.', text: 'The wards hold, and the road is open. Take this vest. It\'s kept me alive more than once. And the merchants owe you: Eastwatch\'s <b>supply crates</b> are open to you now.', next: 3 },
    },
    after: { ysolde: 'Travellers are coming east again, and the Eastwatch supply crates are open to you.' },
    reward: { items: ['ashhide_vest'], xp: { attack: 1500, defence: 1500 }, coins: 0 },
  },
  hollow: {
    start: { npc: 'doran', lead: true, locked: 'Forty years I mined that cave. You\'d not last a day in there.', offer: 'The lamps went out in the Hollowdeep, and the lurkers came up out of the dark. Help an old miner?', accept: 'Clear the mouth of the cavern: slay <b>4 Cave lurkers</b>. Take something for venom.' },
    steps: {
      1: { npc: 'doran', kills: true, short: (n) => `Four lurkers. You've got ${n}.`, text: 'That\'s the worst of them. Now the lamps: bring me <b>5 Coal</b> for the wicks and <b>2 Silver bars</b> for the reflectors.', next: 2 },
      2: { npc: 'doran', needs: { coal: 5, silver_bar: 2 }, take: { coal: 5, silver_bar: 2 }, short: 'Five coal and two silver bars, for the lamps.', text: 'Look at that glow! Here, the last flame from my old lamp. It\'ll keep you warm down there. And with the lamps lit, you\'ll spot the rich seams: Hollowdeep rocks will sometimes give you <b>a second ore</b>.', next: 3 },
    },
    after: { doran: 'The Hollowdeep shines again. Darksteel down there, if you can swing a pick hard enough.' },
    reward: { items: ['lantern_charm'], xp: { mining: 3000 }, coins: 0 },
  },
  grove: {
    start: { npc: 'ilsa', lead: true, locked: 'The grove is sick, but I can\'t ask a stranger to face what\'s in it. Ysolde on the Ashen Road would vouch for you, once you\'ve helped her. And grow stronger.', offer: 'Mist from the lake is souring the wardens. They attack anyone now, even me. Will you help me heal the grove?', accept: 'Some of them are too far gone. Put <b>3 Grove wardens</b> to rest. Gently, if you can.' },
    steps: {
      1: { npc: 'ilsa', kills: true, short: (n) => `Three wardens. ${n} at rest so far.`, text: 'Thank you. To cleanse the grove I need the mist itself: bring me <b>3 Mist essence</b> from the wraiths by Mistmere.', next: 2 },
      2: { npc: 'ilsa', needs: { mist_essence: 3 }, take: { mist_essence: 3 }, short: 'Three mist essence, from the wraiths of Mistmere.', text: 'Listen — the trees are breathing again. Wear this sigil; the grove will know you.', next: 3 },
    },
    after: { ilsa: 'The grove is healing. Thank you, friend.' },
    reward: { items: ['keepers_sigil'], xp: { strength: 5000, vitality: 4000 }, coins: 0 },
  },
  ledger: {
    start: { npc: 'pell', label: 'You look worried.', offer: 'Worried? I\'m <i>ruined</i>! My account ledger was on the counter this morning and now it\'s gone. Every sale for a year! Without it the books won\'t balance and the guild will have my hide. Would you have a look around?', accept: 'Bless you. I always leave the back door open for the breeze. Start there, would you? Behind the shop.' },
    steps: {
      1: { spot: 'store_back', text: 'Muddy little hoofprints lead away from the back door. There\'s a torn corner of paper caught on the step, with teeth marks in it. Someone, or something, ate their way out of here.<br><br>Tamsin watches everything that crosses the west bridge. She might have seen it.', next: 2 },
      2: { npc: 'tamsin', text: 'A goat? Oh, aye. Bramble, the farmhouse goat. Trotted past an hour ago with a whole book in her mouth, proud as a mayor. She hides her treasures in the hay by the farmhouse, south of the square.', flag: 'ledger_goat', next: 3 },
      3: { spot: 'farm_hay', text: 'You dig through the hay. Underneath: a nibbled turnip, one boot, a spoon and Pell\'s ledger, a bit damp and missing its last page. A goat bleats at you from behind the cart, offended.', give: ['chewed_ledger'], next: 4 },
      4: { npc: 'pell', needs: { chewed_ledger: 1 }, short: 'Did you find my ledger? Behind the shop was where it vanished.',
        ask: 'My ledger! Oh, look what she\'s done to it. The last page is gone. Let me see... I opened the day with <b>40 coins</b> in the till. Sold <b>2 fishing nets at 10</b> each and <b>a bronze axe for 26</b>. Then I paid the carter <b>18</b>. The till has 64 coins in it now. Does that balance?',
        opts: [['Yes, it balances.', true], ['No, it\'s short.', false, 'Short? Let me count again... 40, plus 20 for the nets, plus 26... no, I think you\'re mistaken. Try again?'], ['No, there\'s too much.', false, 'Too much? Hmm, 40 and 20 and 26 is 86, less 18... let\'s do it together. Try again?']],
        right: '40 and 20 and 26, that\'s 86, less 18 for the carter... 68? No wait, it\'s <b>68</b>... and I have 64! Ah, there it is in the margin: four coins for a goat-proof latch. Ha! It balances!', take: { chewed_ledger: 1 }, next: 5 },
    },
    wait: { pell: 'Any luck? Start behind the shop, where the back door is.' },
    after: { pell: 'Balanced books and a goat-proof latch! You\'ll always get a good price here, friend: <b>10% off</b>, for life.' },
    reward: { items: ['ledger_stamp'], xp: {}, coins: 0, flags: ['pell_discount'] },
  },
  bottle: {
    steps: {
      1: { spot: 'lake_cache', text: 'Where two flat stones dip into the water, something is wedged underneath: a bundle in oilcloth. Inside is a fishing net, dry and tightly knotted, with an <b>L</b> stitched in one corner.', next: 2 },
      2: { npc: 'wren', text: 'Let me see that... oh. Oh, that\'s Lorne\'s stitching. My husband. He went out on the lake one morning thirty winters ago and never came back. He always said he\'d hidden his good net for a rainy day.<br><br>You keep it, dear. Lorne would want it used, not hung on a wall. It catches more than any net in Pell\'s shop.', next: 3 },
    },
    wait: { wren: 'You have the look of someone holding a secret. What is it, dear?' },
    reward: { items: ['lornes_net'], xp: { fishing: 400 }, coins: 0 },
  },
  thornwood: {
    start: { npc: 'tamsin', label: 'You keep looking at the forest.', offer: 'My brother <b>Corin</b> went hunting in the <b>Thornwood</b>, the thick of the forest south-west of here, four days ago. He always comes back in two. Something\'s wrong in there; the boars have gone wild. Will you find him?', accept: 'Thank you. Follow the river south, then cut west into the trees. His camp is in the middle of the Thornwood. Take food. Boars there charge first and think later.' },
    steps: {
      1: { npc: 'corin', text: 'Tamsin sent you? Bless her. A boar caught my leg two days ago and I can\'t walk out through them. They\'ve gone mad, the lot of them.<br><br>Thin them out for me: <b>slay 5 briar boars</b>. Then we\'ll talk about what\'s driving them.', next: 2 },
      2: { npc: 'corin', kills: true, short: (n) => `Five boars. You've got ${n}. Mind the ones that charge out of the brush.`,
        text: 'That\'s cleared a path. But they\'ll be back while <b>Old Gnarltusk</b> leads them. He\'s the biggest boar I\'ve ever seen, in his den south-west of here. <b>Slay him and bring me his tusk</b>, and the herd will scatter.<br><br>When he lowers his head and paws the ground, step aside. When he rears up, get out of reach.', next: 3 },
      3: { npc: 'corin', needs: { gnarled_tusk: 1 }, take: { gnarled_tusk: 1 }, short: 'Gnarltusk\'s den is south-west of the camp. Bring me his tusk.', text: 'You did it. Look at the size of that! I can lean on it like a stick. I\'ll limp home in my own time. Go and tell <b>Tamsin</b> I\'m safe, before she comes in here after me.', next: 4 },
      4: { npc: 'tamsin', text: 'He\'s safe! You\'ve no idea... Here. This was our mother\'s cloak, woven from Thornwood bark. It\'s yours now; wear it for the family.<br><br>And Corin says you\'re welcome at his camp any time. You can <b>travel there from the map</b>, and he\'ll show you how to cure <b>boar hide</b> into armour at a workbench.', next: 5 },
    },
    wait: { tamsin: 'Any sign of Corin? His camp is in the middle of the Thornwood, south-west of the bridge.', corin: 'Go on, tell Tamsin I\'m safe. I\'ll be right behind you. Slowly.' },
    after: { tamsin: 'The bridge is quiet and my brother\'s home. Thank you again.', corin: 'Welcome back to camp. The boars are calmer since Gnarltusk... well. Another one\'s taken his place, as they do. Boar hide makes good light armour: <b>3 hides and 2 bark</b> for a vest at a workbench, if you\'ve the Smithing for it.' },
    idle: { corin: 'Shh. Keep your voice down; the boars hear everything. Who sent you? ...No one? Then you\'d best go back the way you came.' },
    regive: { tamsin: ['thornwood_cloak', 'Corin found it snagged on a thornbush. Here. Try to keep it this time.'] },
    reward: { items: ['thornwood_cloak'], xp: { strength: 1500 }, coins: 0 },
  },
};
// Places a script can send you to search. Each shows only while its quest needs it (per character), unless always.
const QUEST_SPOTS = [
  { id: 'store_back', name: 'Back step of the General store', look: 'marks', x: 46, y: 17, quest: 'ledger', from: 1, to: 1 },
  { id: 'farm_hay', name: 'Suspicious hay', look: 'hay', x: 41, y: 34, quest: 'ledger', from: 3, to: 3 },
  { id: 'lake_cache', name: 'Two flat stones', look: 'stones', x: 34, y: 1, quest: 'bottle', from: 1, to: 1 },
];
let questSpots = [];
function genQuestSpots() {
  questSpots = [];
  const busy = (x, y) => !walkable(x, y) || blockers[y * MAP_W + x] || nodes.some((n) => n.x === x && n.y === y) || npcs.some((n) => n.x === x && n.y === y)
    || (typeof loreSpots !== 'undefined' && loreSpots.some((s) => s.x === x && s.y === y)) || tileAt(x, y) === T.FLOOR;
  QUEST_SPOTS.forEach((S) => {
    for (let d = 0; d < 6; d++) for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== d || questSpots.some((s) => s.id === S.id)) continue;
      const x = S.x + dx, y = S.y + dy; if (!busy(x, y)) questSpots.push({ kind: 'qspot', id: S.id, name: S.name, look: S.look, x, y });
    }
  });
}
const QSPOT = Object.fromEntries(QUEST_SPOTS.map((S) => [S.id, S]));
function qspotVisible(s) { const S = QSPOT[s.id]; if (!S) return false; if (S.always) return true; const st = player.quests[S.quest] || 0; return st >= S.from && st <= S.to; }
const qspotAt = (x, y) => questSpots.find((s) => s.x === x && s.y === y && qspotVisible(s));

const stepOf = (q) => { const S = QUEST_SCRIPTS[q], st = player.quests[q] || 0; return S && st > 0 && st < QUESTS[q].done ? S.steps[st] || null : null; };
const whoOf = (id) => (typeof npcName === 'function' ? npcName(id) : id);
const itemList = (needs) => Object.entries(needs).map(([i, n]) => `${Math.min(invCount(i), n)}/${n} ${ITEMS[i].name.toLowerCase()}`).join(', ');
function startScripted(q, id) {
  if ((player.quests[q] || 0) === 0 && questOpen(q)) {
    questStage(q, 1); (QUESTS[q].kills || []).forEach((k) => { if (k.stage === 1) player.qdata[k.key] = 0; });
    chat(`Quest started: ${QUESTS[q].name}`, '#ffd34a');
  }
  return node(whoOf(id), QUEST_SCRIPTS[q].start.accept);
}
function scriptAdvance(q, to) {
  if (to >= QUESTS[q].done) return scriptFinish(q);
  questStage(q, to);
}
function scriptFinish(q) {
  questStage(q, QUESTS[q].done);
  const R = QUEST_SCRIPTS[q].reward || {};
  questReward(q, R.items || [], R.xp || {}, R.coins || 0);
}
// Do one step (the player is at its NPC or spot). Returns { who, text, opts }.
function runStep(q, s, who) {
  const st = player.quests[q], kills = (QUESTS[q].kills || []).filter((k) => k.stage === st);
  if (s.kills && kills.some((k) => (player.qdata[k.key] || 0) < k.n)) return node(who, s.short((player.qdata[kills[0].key] || 0)));
  if (s.needs && !Object.entries(s.needs).every(([i, n]) => invCount(i) >= n)) return node(who, `${s.short || 'You need:'} <i>(You have ${itemList(s.needs)}.)</i>`);
  if (s.check) {
    const miss = (s.check.skills || []).filter(([k, l]) => lvl(k) < l);
    if (miss.length) return node(who, `${s.fail || 'You can\'t manage that yet.'} <i>(Needs ${miss.map(([k, l]) => `${SKILL_INFO[k].name} ${l}`).join(', ')}.)</i>`);
  }
  const done = () => {
    if (QUEST_SCRIPTS[q].steps[player.quests[q]] !== s) return null; // already moved on (no double steps)
    if (s.take) Object.entries(s.take).forEach(([i, n]) => removeItem(i, n));
    (s.give || []).forEach((i) => { if (!addItem(i)) player.bank[i] = (player.bank[i] || 0) + 1; });
    if (s.flag) setFlag(s.flag);
    scriptAdvance(q, s.next || st + 1);
    return true;
  };
  if (s.ask) return node(who, s.ask, s.opts.map(([label, right, wrong]) => [label, () => (right ? (done(), node(who, s.right)) : node(who, wrong))]));
  done();
  return node(who, s.text);
}
// The scripted part of an NPC's conversation: a step here, a "waiting" line, an offer, or what they say afterwards.
// Returns { step } (replaces the conversation), { offer, after } (added to it) or null.
function scriptNpc(id) {
  for (const [q, S] of Object.entries(QUEST_SCRIPTS)) {
    if (!questEnabled(q)) continue;
    const s = stepOf(q);
    if (s && s.npc === id) return { step: runStep(q, s, whoOf(id)) };
  }
  for (const [q, S] of Object.entries(QUEST_SCRIPTS)) {
    if (!questEnabled(q)) continue;
    const st = player.quests[q] || 0;
    if (st > 0 && st < QUESTS[q].done && S.wait && S.wait[id]) return { step: node(whoOf(id), S.wait[id]) };
  }
  // quest-givers who lead with their problem (until you've helped)
  for (const [q, S] of Object.entries(QUEST_SCRIPTS)) {
    if (!questEnabled(q) || !S.start || !S.start.lead || S.start.npc !== id || (player.quests[q] || 0) !== 0) continue;
    discoverQuest(q);
    if (!questOpen(q)) return { step: node(whoOf(id), `${S.start.locked || 'Not yet, friend.'}<br><br>${questReqs(q).map((r) => `${r.ok ? '✔' : '✘'} ${r.text}`).join('<br>')}`) };
    return { step: node(whoOf(id), S.start.offer, [[S.start.yes || 'I\'ll help.', () => startScripted(q, id)], ['Not now.', null]]) };
  }
  const out = {};
  for (const [q, S] of Object.entries(QUEST_SCRIPTS)) {
    if (!questEnabled(q)) continue;
    const st = player.quests[q] || 0;
    if (st === 0 && S.start && S.start.npc === id) {
      discoverQuest(q);
      out.offer = [S.start.label, () => (questOpen(q)
        ? node(whoOf(id), S.start.offer, [[S.start.yes || 'I\'ll help.', () => startScripted(q, id)], ['Not now.', null]])
        : node(whoOf(id), `I could use some help, but not from you, not yet.<br><br>${questReqs(q).map((r) => `${r.ok ? '✔' : '✘'} ${r.text}`).join('<br>')}`))];
    }
    if (questDone(q) && S.after && S.after[id]) {
      out.after = S.after[id];
      const rg = S.regive && S.regive[id];
      if (rg && !ownsItem(rg[0])) out.regive = ['I lost what you gave me.', () => { if (!addItem(rg[0])) player.bank[rg[0]] = 1; return node(whoOf(id), rg[1]); }];
    }
    if (!out.idle && st === 0 && S.idle && S.idle[id]) out.idle = S.idle[id];
  }
  return Object.keys(out).length ? out : null;
}
// Wraps every NPC conversation: scripted steps and offers, discovering the NPC's own quests, and rumours.
function withQuestKit(id, n) {
  Object.keys(QUESTS).forEach((q) => { if (QUESTS[q].npc === id && !QUESTS[q].hidden && !QUEST_SCRIPTS[q]) discoverQuest(q); });
  const sc = scriptNpc(id);
  if (sc && sc.step) return sc.step;
  if (!n) n = sc && (sc.after || sc.idle) ? node(whoOf(id), sc.after || sc.idle) : null;
  else if (sc && sc.after) n = { ...n, text: sc.after };
  if (!n) return sc && sc.offer ? node(whoOf(id), '...', [sc.offer, ['Goodbye.', null]]) : null;
  const extra = [];
  Object.entries(SHOPS).forEach(([sid, S]) => { if (S.npc === id && (!S.quest || questDone(S.quest)) && !(n.opts || []).some(([l]) => l === 'Trade')) extra.push(['Trade', { ui: 'shop', shop: sid }]); });
  if (sc && sc.offer) extra.push(sc.offer);
  if (sc && sc.regive) extra.push(sc.regive);
  const rumour = Object.keys(QUESTS).find((q) => (QUESTS[q].rumours || []).includes(id) && !(player.quests[q] > 0) && questEnabled(q) && QUEST_RUMOURS[q]);
  if (rumour) extra.push(['Heard any news?', () => { discoverQuest(rumour); return node(whoOf(id), QUEST_RUMOURS[rumour]); }]);
  if (!extra.length) return n;
  const opts = n.opts || [['Goodbye.', null]], last = opts.length - 1, closes = opts[last] && opts[last][1] === null;
  return { ...n, opts: closes ? [...opts.slice(0, last), ...extra, opts[last]] : [...opts, ...extra] };
}
// Where a scripted quest's current step happens (for the journal hint and the goal card).
function scriptTarget(q) {
  const S = QUEST_SCRIPTS[q]; if (!S) return null;
  const s = stepOf(q), id = s ? s.npc : (player.quests[q] || 0) === 0 && S.start ? S.start.npc : null;
  if (s && s.spot) return questSpots.find((x) => x.id === s.spot) || null;
  return id ? npcs.find((n) => n.id === id) || null : null;
}
// Searching a quest spot.
function qspotDialog(s) {
  for (const q of Object.keys(QUEST_SCRIPTS)) { const st = stepOf(q); if (st && st.spot === s.id) return runStep(q, st, s.name); }
  return node(s.name, 'There\'s nothing more to find here.');
}
// Reading an item that leads to a quest (ITEMS[id].reads = quest id): discovers it and, for a found clue, starts it.
function readQuestItem(id) {
  const it = ITEMS[id], q = it && it.reads; if (!q || !QUESTS[q] || !invCount(id)) return null;
  discoverQuest(q, true);
  if ((player.quests[q] || 0) === 0) { removeItem(id); questStage(q, 1); chat(`Miniquest started: ${QUESTS[q].name}`, '#ffd34a'); }
  return node(it.name, QUESTS[q].journal[1]);
}

// ---------- validation ----------
// Every problem as text; [] means the quest data is sound. Needs the world generated (NPCs and monsters placed).
function validateQuestData() {
  const out = [], Q = QUESTS, ids = Object.keys(Q);
  const reqQuests = (q) => { const r = Q[q].req || {}; return [...(r.quest ? [r.quest] : []), ...(r.quests || [])]; };
  const sources = new Set();
  Object.values(typeof LOOT !== 'undefined' ? LOOT : {}).forEach((t) => [...(t.always || []), ...(t.drops || []), ...(t.pools || []).flatMap((p) => p.entries)].forEach((e) => sources.add(e.id)));
  Object.values(NODES).forEach((n) => sources.add(n.item));
  Object.values(STATIONS).forEach((S) => S.recipes.forEach((r) => sources.add(r.out)));
  Object.values(SHOPS).forEach((S) => S.stock.forEach((i) => sources.add(i)));
  Object.values(QUEST_SCRIPTS).forEach((S) => Object.values(S.steps).forEach((s) => (s.give || []).forEach((i) => sources.add(i))));
  ids.forEach((q) => {
    const d = Q[q], at = `${q}:`;
    if (!/^[a-z][a-z0-9_]*$/.test(q)) out.push(`${at} id must be lower-case letters, digits and _`);
    if (!QCATS[d.cat]) out.push(`${at} unknown category ${d.cat}`);
    if (!d.region) out.push(`${at} no region`);
    if (!QLENGTHS.includes(d.length)) out.push(`${at} length must be one of ${QLENGTHS.join(', ')}`);
    if (!d.journal || d.journal.length !== d.done + 1) out.push(`${at} journal needs ${d.done + 1} lines (stages 0..${d.done})`);
    if (d.npc && !npcs.some((n) => n.id === d.npc)) out.push(`${at} quest-giver ${d.npc} is not in the world`);
    if (d.series && !SERIES_INFO[d.series]) out.push(`${at} unknown series ${d.series}`);
    reqQuests(q).forEach((r) => { if (!Q[r]) out.push(`${at} requires unknown quest ${r}`); });
    const r = d.req || {};
    [...(r.skill ? [r.skill] : []), ...(r.skills || [])].forEach(([k, l]) => { if (!SKILLS.includes(k)) out.push(`${at} unknown skill ${k}`); else if (l > MAX_LEVEL) out.push(`${at} ${k} ${l} is above the level cap`); });
    if (r.qp && r.qp > QP_MAX - (d.qp || 0)) out.push(`${at} needs ${r.qp} quest points but only ${QP_MAX - (d.qp || 0)} exist without it`);
    (d.kills || []).forEach((k) => { if (!MONSTERS[k.monster]) out.push(`${at} kill target ${k.monster} unknown`); if (!(k.stage > 0 && k.stage < d.done)) out.push(`${at} kill stage ${k.stage} out of range`); });
    (d.items || []).forEach((i) => { if (!ITEMS[i]) out.push(`${at} reward item ${i} unknown`); });
    (d.rumours || []).forEach((n) => { if (!npcs.some((x) => x.id === n)) out.push(`${at} rumour NPC ${n} is not in the world`); });
    const found = (d.npc && !d.hidden) || (d.rumours || []).length || d.discover || Object.values(ITEMS).some((it) => it.reads === q && sources.has(Object.keys(ITEMS).find((k) => ITEMS[k] === it)));
    if (!found) out.push(`${at} has no way to be discovered`);
  });
  // circular requirements (series chapters count as requirements on the chapter before)
  const state = {};
  const visit = (q, path) => {
    if (state[q] === 2) return; if (state[q] === 1) { out.push(`circular requirement: ${[...path, q].join(' → ')}`); return; }
    state[q] = 1; reqQuests(q).filter((r) => Q[r]).forEach((r) => visit(r, [...path, q])); state[q] = 2;
  };
  ids.forEach((q) => visit(q, []));
  // scripts
  Object.entries(QUEST_SCRIPTS).forEach(([q, S]) => {
    const at = `${q} script:`; if (!Q[q]) { out.push(`${at} no quest with this id`); return; }
    for (let st = 1; st < Q[q].done; st++) if (!S.steps[st]) out.push(`${at} no step for stage ${st}`);
    Object.entries(S.steps).forEach(([st, s]) => {
      if (!s.npc && !s.spot) out.push(`${at} step ${st} has no npc or spot`);
      if (s.npc && !npcs.some((n) => n.id === s.npc)) out.push(`${at} step ${st} NPC ${s.npc} is not in the world`);
      if (s.spot && !QSPOT[s.spot]) out.push(`${at} step ${st} spot ${s.spot} unknown`);
      if (s.spot && !questSpots.some((x) => x.id === s.spot)) out.push(`${at} step ${st} spot ${s.spot} could not be placed`);
      Object.keys({ ...(s.needs || {}), ...(s.take || {}) }).forEach((i) => { if (!ITEMS[i]) out.push(`${at} step ${st} item ${i} unknown`); else if (!sources.has(i)) out.push(`${at} step ${st} item ${i} can't be obtained anywhere`); });
      if (s.flag && !WORLD_FLAGS[s.flag]) out.push(`${at} step ${st} flag ${s.flag} not in WORLD_FLAGS`);
      if (s.next && !(s.next > +st && s.next <= Q[q].done)) out.push(`${at} step ${st} goes to stage ${s.next} (must move forward)`);
      if (s.ask && !(s.opts || []).some((o) => o[1])) out.push(`${at} step ${st} puzzle has no right answer`);
      if (s.kills && !(Q[q].kills || []).some((k) => k.stage === +st)) out.push(`${at} step ${st} waits for kills but QUESTS.${q}.kills has none at this stage`);
    });
    ((S.reward || {}).items || []).forEach((i) => { if (!ITEMS[i]) out.push(`${at} reward item ${i} unknown`); });
    ((S.reward || {}).flags || []).forEach((f) => { if (!WORLD_FLAGS[f]) out.push(`${at} reward flag ${f} not in WORLD_FLAGS`); });
  });
  QUEST_SPOTS.forEach((S) => { if (S.quest && !Q[S.quest]) out.push(`spot ${S.id}: unknown quest ${S.quest}`); });
  return out;
}

// ---------- saves ----------
// New save fields: qfound (discovered quests), qrew (rewards already paid), flags (world state), qv (quest versions).
function validQuestState(s, quests) {
  const keys = (o, ok) => Object.fromEntries(Object.keys(o && typeof o === 'object' ? o : {}).filter(ok).map((k) => [k, 1]));
  const out = { qfound: keys(s.qfound, (q) => !!QUESTS[q]), qrew: keys(s.qrew, (q) => !!QUESTS[q]), flags: keys(s.flags, (f) => !!WORLD_FLAGS[f]), qv: {} };
  // older saves: anything already finished has had its reward
  Object.keys(QUESTS).forEach((q) => { if ((quests[q] || 0) >= QUESTS[q].done) out.qrew[q] = 1; out.qv[q] = QUESTS[q].v || 1; });
  return out;
}
// Move saved quest stages forward through QUEST_MIGRATIONS before they are checked (runs inside validateSave).
function migrateQuests(s) {
  if (!s || !s.quests || typeof s.quests !== 'object') return;
  const qv = s.qv && typeof s.qv === 'object' ? s.qv : {};
  Object.entries(QUEST_MIGRATIONS).forEach(([q, M]) => {
    if (!QUESTS[q]) return;
    for (let v = (Number.isInteger(qv[q]) ? qv[q] : 1) + 1; v <= (QUESTS[q].v || 1); v++) if (M[v]) s.quests[q] = M[v](s.quests[q] || 0, s.qdata || {});
  });
}
