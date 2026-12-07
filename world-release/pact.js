// Cellbound: The Broken Pact (lore brief Block 04). DOM-free, part of the server engine.
// Five chapters, all given by Archivist Odell Penhallow in Brackenford. Each quest stage is one step:
// read a ruin (spot), talk to someone (npc, optionally handing over items), or slay creatures (QUESTS[q].kills,
// which advance the stage on their own). The archivist finishes each chapter. Nothing here is needed for
// ordinary play, and the story only ever shows what each people believed, never the hidden answer.
'use strict';
const PACT_QUESTS = ['pact_echoes', 'pact_beneath', 'pact_wilds', 'pact_embers', 'pact_circle'];
const ARCHIVIST = 'Archivist Odell';

// PACT_STEPS[q][stage] = the step that moves the quest from that stage to the next.
const PACT_STEPS = {
  pact_echoes: {
    1: { spot: 'brk_stones', text: 'The stones are too big and too square for any human mason. Faint chisel lines run along them in perfect rows, worn almost smooth. Someone built here long before Brackenford.' },
    2: { spot: 'brk_memorial', text: '<i>"Here our founders found shelter among the old stones, and gave thanks to whoever left them."</i> The founders did not know who built the walls they moved into either.' },
    3: { spot: 'brk_threemark', text: 'Three marks are cut into one face of the stone: a flame, a split mountain and a leaf in a ring of antlers. They were carved by three different hands, but they share one circle.' },
    4: { npc: 'archivist', text: 'Three marks in one circle... I have seen that circle once before, in a book from Firstlight Isle. A promise between three peoples, sworn long before ours came. <b>A pact.</b> And whatever it was, Brackenford sits on top of it.<br><br>Keep this between us for now. I want to know more before the village starts telling tales.' },
  },
  pact_beneath: {
    1: { spot: 'bellstone', text: 'The quarry blasting has cracked a great round stone, set into the hillside like a door. It is carved with a split mountain. When you knock, it rings like a bell. It will not move by hand.' },
    2: { npc: 'brannoc', needs: { iron_bar: 3, coal: 4 }, ask: 'A ringing door? You\'ll want a wedge, not a pick. Bring me <b>3 Iron bars</b> and <b>4 Coal</b> and I\'ll forge one that won\'t shatter.',
      text: 'There. Tempered twice, and the edge cut to the angle of those old chisel marks. Whoever made that door knew stone better than I know iron.' },
    3: { spot: 'bellstone', text: 'You set Brannoc\'s wedge into the crack and lean on it. With a deep note the seal grinds aside. Behind it: a short stair, a wall of tally-marks, and a carved mountain split by a single diamond. A storeroom, emptied long ago. The tallies all count the same thing: loads sent <b>up</b>, to someone else.' },
    4: { npc: 'archivist', text: 'Tallies of loads sent up... to the Glimmer Delve, I would wager, and beyond. The stone-folk mined, and someone else used what they mined. They were partners, not just neighbours.<br><br>I have a name for them now, from a scrap at the bottom of my chest: the <b>Durnakai</b>. Thank you. This is the best year of my life.' },
  },
  pact_wilds: {
    1: { npc: 'maeve', text: 'The fen-folk? My grandmother called them the antlered ones. She said they sang to the water and the water listened. She also said not to go looking for them. The spring in the swamp used to be sweet, you know. Now it\'s sour, and the crawlers love it.' },
    2: { spot: 'mire_spring', text: 'The water is grey and bitter. Old stones ring the spring, carved with antlers and leaves, cracked by something that came up through the ground long ago. Bog crawlers stir in the reeds.' },
    4: { spot: 'mire_shrine', text: 'An arch of carved antlers half sunk in black water. Under the moss a song is cut in lines like ripples: <i>"Fire from above, stone from below. Neither asked the water."</i>' },
    5: { spot: 'glade_stone', text: 'Behind the reliquary the same ripple-lines run around a standing stone. This was a place for remembering. The Vigil Sisters guarded these songs long after the singers left.' },
    6: { npc: 'archivist', text: 'The <b>Sylvaren</b>. Keepers of the wild, and by their own song, nobody asked them before the land was torn. Stone from below, fire from above... so there was a third people, of fire. Where would fire-folk leave a mark? Somewhere that still burns.' },
  },
  pact_embers: {
    1: { npc: 'ysolde', text: 'The ash lands? Nothing grows there because nothing is meant to. My mother said a great fire came up out of the ground, not down from the sky. There are bones in the vale too big for any beast I know. And a banner that never rots.' },
    2: { spot: 'ash_bones', text: 'Huge bones lie in the ash: a winged skull, a stone-grey ribcage, antlers. They fell together. Whatever happened here, all three peoples were in it.' },
    3: { spot: 'ash_banner', text: 'Bronze threads, still bright, on a pole of black metal. Three rising flames in a broken circle. The cloth is scorched from <b>below</b>.' },
    4: { spot: 'crown_tablet', text: 'A tablet of volcanic glass by the brazier, in bright angular script:<br><i>"The stone-folk dug greedily beneath the Concordance and woke the Deepfire. We flew to hold it back, and were betrayed."</i><br><br>But the Bellstone tallies say the stone-folk sent their loads <b>up</b>... to the fire-folk\'s forges.' },
    5: { npc: 'brannoc', needs: { ember_bar: 2 }, ask: 'Ember-metal? I can test it against my own work. Bring me <b>2 Ember bars</b>.',
      text: 'Feel that. Warm, always. Made from ore no surface mine gives. Someone fed the fire-folk the deep stuff, and someone asked for it. Two peoples, one trade.' },
    6: { npc: 'archivist', text: 'The <b>Vaelthar</b>, the fire-folk. Their tablet blames the stone-folk. But the stone-folk sent them ore, and the fen-folk say both of them tore the land. <b>Two stories that cannot both be true.</b><br><br>Someone is lying, or everyone is. I need to see where it started. Old Doran knows the deep better than anyone alive.' },
  },
  pact_circle: {
    1: { npc: 'doran', text: 'The great door at the bottom of the Hollowdeep? I found it when I was young. Never opened. The old miners called that place the Concordance. Said three peoples met there once. Said the cave got its glow from something that <i>breathed</i>. Go and look, but don\'t knock.' },
    2: { spot: 'hollow_door', text: 'A door three storeys high, sealed with molten metal. Split-mountain marks cover it, and a carved account in deep grooves:<br><i>"The fire-folk demanded the deep light for their forges. Their fire ignited the Deep. We sealed the ways and paid in lives."</i><br><br>The third account. It blames the fire-folk.' },
    3: { spot: 'grove_stag', text: 'A great stag of grown stone, broken at the neck. At its feet, half buried, a ring of three marks like the one in Brackenford. And a line of song: <i>"Where we swore, we were last whole. Under the green hill between the village and the mines."</i>' },
    4: { spot: 'ring_heart', text: 'You dig at the buried stone. It is the top of a great slab carved with all three marks. As you clear the earth, the toppled stones around it <b>shudder</b> and grind upright. The Concord Ring stands again for the first time in a thousand years.<br><br>Pale shapes drift in from the east, drawn to it.' },
    6: { npc: 'archivist', text: 'You found the Ring... and a ledger page, burnt, wedged beneath the heart-stone? Let me see.<br><br>It is a tally of a dig, deep under the Concordance. And the marks on it, look: this is not one hand. There is more than one seal here. <b>More than one.</b><br><br>I don\'t know what that means yet. But listen: since the Ring woke, Ysolde found fresh scorch-marks on its stones, Doran swears a seal in the Hollowdeep was re-cut <i>from the inside</i>, and Maeve saw a stag track in the fen bigger than any stag. If the old peoples are anywhere, they felt it. Wear this. The three marks, in one circle. Someone should remember what they promised.' },
  },
};
const PACT_REWARDS = {
  // v0.18: story chapters reward the story (the Chronicle, the sigil) plus a little XP, not piles of coins.
  pact_echoes: [[], {}, 250],
  pact_beneath: [[], { mining: 1500, smithing: 1000 }, 0],
  pact_wilds: [[], { fishing: 2000, vitality: 2000 }, 0],
  pact_embers: [[], { smithing: 4000 }, 0],
  pact_circle: [['pact_sigil'], { mining: 6000 }, 0],
};
const PACT_OFFERS = {
  pact_echoes: 'Ah, a visitor! Mind the books. Tell me, have you ever looked closely at the stones this village is built on? No one does. I think they are older than any of us know. Would you look for me? My knees aren\'t what they were.',
  pact_beneath: 'The quarry men say a stone in the north-east hills <i>rang</i> when they blasted near it. Rang! If the old builders left anything, it\'s there. Would you go?',
  pact_wilds: 'Stone-folk underground, yes. But who lived in the wild places? Elder Maeve\'s family has been here longest. Start with her, then the swamp.',
  pact_embers: 'Fire-folk, the song said. The ash lands east of here never healed. Ysolde the ranger walks them every day. Will you go and see what burned?',
  pact_circle: 'Three peoples, three stories, all blaming each other. There must be a place where they stood together. I think Old Doran at the Hollowdeep knows more than he says. This may be dangerous.',
};
const PACT_LOCKED = 'Not yet, friend. You\'ll need a bit more under your belt for where this leads.';

const pactStep = (q) => (PACT_STEPS[q] || {})[player.quests[q]] || null;
// The chapter in progress (or null). Chapters run in order, so at most one is ever on.
const pactActive = () => PACT_QUESTS.find((q) => player.quests[q] > 0 && player.quests[q] < QUESTS[q].done) || null;
function pactFinish(q) {
  questStage(q, QUESTS[q].done);
  const [items, xp, coins] = PACT_REWARDS[q];
  questReward(q, items, xp, coins);
}

// ---------- hooks used by lore.js and dialogue.js ----------
// Reading a ruin that is the current step moves the chapter on. Returns { text } or null (plain ruin text).
function pactSpot(id) {
  const q = pactActive(); if (!q) return null;
  const s = pactStep(q); if (!s || s.spot !== id) return null;
  questStage(q, player.quests[q] + 1);
  const next = pactStep(q);
  return { text: s.text + `<br><br><i>${QUESTS[q].journal[player.quests[q]]}</i>`, opts: null, next };
}
// Is this ruin the current step? (the browser makes it glow)
function pactSpotGlow(id) { const q = pactActive(); const s = q && pactStep(q); return !!(s && s.spot === id); }
const pactRingUp = () => (player.quests.pact_circle || 0) >= 5;
const pactDoorOpen = (id) => id === 'bellstone' && (player.quests.pact_beneath || 0) >= 4;
// Where the current step is, for the goal card and the quest marker.
function pactTarget(q) {
  const s = pactStep(q); if (!s) return null;
  if (s.spot) return loreSpots.find((x) => x.id === s.spot) || null;
  if (s.npc) return npcs.find((n) => n.id === s.npc) || null;
  return null;
}
// Someone in the story has something to say: one extra choice at the top of their usual talk.
function pactTalkOpt(id) {
  if (id === 'archivist') return null;
  const q = pactActive(); const s = q && pactStep(q);
  if (!s || s.npc !== id) return null;
  return [`About ${QUESTS[q].name.split(': ')[1]}…`, () => pactNpcStep(q, s, npcName(id))];
}
function pactNpcStep(q, s, who) {
  if (s.needs && !hasNeeds({ needs: s.needs })) return node(who, s.ask + ' You have ' + Object.entries(s.needs).map(([i, n]) => `${Math.min(invCount(i), n)}/${n} ${ITEMS[i].name.toLowerCase()}`).join(', ') + '.');
  if (s.needs) Object.entries(s.needs).forEach(([i, n]) => removeItem(i, n));
  const last = player.quests[q] + 1 >= QUESTS[q].done;
  if (last) pactFinish(q); else questStage(q, player.quests[q] + 1);
  return node(who, s.text + (last ? '' : `<br><br><i>${QUESTS[q].journal[player.quests[q]]}</i>`));
}
function withPact(id, n) {
  const opt = typeof pactTalkOpt === 'function' && pactTalkOpt(id);
  if (!opt) return n;
  if (!n) return node(npcName(id), '…', [opt, ['Goodbye.', null]]);
  return { ...n, opts: [opt, ...(n.opts || [])] };
}

// ---------- the archivist ----------
function archivistDialog() {
  const who = ARCHIVIST;
  const q = pactActive();
  const chronicle = ['What is the Chronicle?', () => node(who, `Your Chronicle is where you keep what you learn about the old days: places, peoples, things that don't add up. Ruins, old items and strange creatures all add to it. You have <b>${typeof loreCount === 'function' ? loreCount() : 0}</b> entries so far. (Quests tab, Chronicle.)`)];
  if (q) {
    const s = pactStep(q);
    if (s && s.npc === 'archivist') return pactNpcStep(q, s, who);
    const tip = QUESTS[q].journal[player.quests[q]];
    return node(who, `How goes it? ${tip}`, [chronicle, ['I\'ll get on with it.', null]]);
  }
  const next = PACT_QUESTS.find((k) => player.quests[k] === 0);
  if (!next) return node(who, 'The Ring stands, and I have more questions than answers. Keep your eyes open, friend. The old peoples are stirring, and I suspect we will hear from them.', [chronicle, ['Goodbye.', null]]);
  if (!questOpen(next)) return node(who, `${PACT_LOCKED}<br><br>${questReqs(next).map((r) => `${r.ok ? '✔' : '✘'} ${r.text}`).join('<br>')}`, [chronicle, ['Goodbye.', null]]);
  return node(who, PACT_OFFERS[next], [
    ['I\'ll look into it.', () => { questStage(next, 1); chat(`Quest started: ${QUESTS[next].name}`, '#ffd34a'); return node(who, QUESTS[next].journal[1]); }],
    chronicle, ['Not now.', null]]);
}
