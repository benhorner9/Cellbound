// Cellbound dialogue (Block 04). DOM-free: NPC conversations, quest steps, the bounty board and signs.
// Each function returns a dialogue node { who, text, opts: [[label, next]] } or null.
// next is null (close), a function (does the step on the server or locally and may return the next node),
// or { ui: 'shop' } (asks the interface to open a screen). The browser shows nodes; the server runs the functions.
'use strict';
const node = (who, text, opts) => ({ who, text, opts: opts && opts.length ? opts : [['Continue', null]] });
function dialogFor(e) {
  if (e.kind === 'npc') return withOldDays(e.id, npcDialog(e.id));
  if (e.kind === 'qspot') return qspotDialog(e);
  if (e.kind === 'lore') return loreSpotDialog(e);
  if (e.kind === 'obj' && e.type === 'board') return boardDialog();
  if (e.kind === 'obj' && e.type === 'sign') return signDialog();
  return null;
}
// NPCs with an opinion about the old days (lore.js NPC_LORE) offer it as one extra choice, never forced.
function withOldDays(id, n) {
  if (!n || typeof NPC_LORE === 'undefined' || !NPC_LORE[id] || !n.opts) return n;
  const opt = ['About the old days…', () => npcLoreTalk(id)];
  const last = n.opts.length - 1, closes = n.opts[last] && n.opts[last][1] === null;
  return { ...n, opts: closes && n.opts.length > 1 ? [...n.opts.slice(0, last), opt, n.opts[last]] : [...n.opts, opt] };
}
function signDialog() { return node('Signpost', 'East: <b>Ashwood Vale</b> (ash, ironbark, silver and dense iron). North-east: <b>Silverpine Ridge</b> and the <b>Hollowdeep cavern</b>. South-east: <b>Embervale</b> springs. Far east: the <b>Elder Grove</b> and <b>Mistmere</b>. A bank chest waits by the road.'); }

// ---------- quests & NPC dialogue ----------
// An NPC's conversation: a clue step, else their own lines wrapped by the quest framework (questkit.js: scripted
// quest steps, offers, rumours, shops a quest opened) and the Broken Pact (pact.js).
function npcDialog(id) {
  const clue = typeof clueTalk === 'function' && clueTalk(id); if (clue) return clue; // a clue trail step (deeds.js)
  if (id.startsWith('isle_')) return isleDialog(id);
  let n = baseDialog(id);
  if (typeof withQuestKit === 'function') n = withQuestKit(id, n);
  return typeof withPact === 'function' ? withPact(id, n) : n;
}
function baseDialog(id) {
  switch (id) {
    case 'halric': return halricDialog();
    case 'archivist': return archivistDialog();
    case 'keeper': {
      const setsText = () => Object.values(SETS).filter((S) => S.sister).map((S) => `<b>${S.name}</b> (${MONSTERS[S.sister].name.split(' ')[0]}): ${S.effect}. ${S.desc}`).join('<br>');
      return node('Keeper Brisk', `Three sisters swore to keep watch over this glade, and they keep it still. Light a <b>shrine</b> and its sister wakes. Lay all three to rest in one vigil and the <b>reliquary</b> in the middle opens for you.<br><br>Step outside the hedges, or fall, and the vigil starts over.${player.vigils ? `<br><br>You have completed <b>${player.vigils}</b> vigil${player.vigils > 1 ? 's' : ''}.` : ''}`, [
        ['How do they fight?', () => node('Keeper Brisk', '<b>Maren the Thornblade</b> fights up close. Step away when briars burst around her, and expect her guard to hold when she\'s hurt.<br><br><b>Sable the Farshot</b> shoots from afar and vaults away when you close in. Chase her, and keep moving when arrows fall.<br><br><b>Isolde the Hexweaver</b> casts hexes that slip past armour, and weaves <b>hexmotes</b> that heal her. Strike them down first.<br><br>Bring food. Combat level 25 or more is a fair start.')],
        ['What do they guard?', () => node('Keeper Brisk', `Each sister may leave you a piece of her gear (defence or attack 25 to wear). Wear all four pieces of one set and you gain its gift:<br><br>${setsText()}`)],
        ['I\'ll keep watch.', null]]);
    }
    case 'tamsin':
      return node('Tamsin', 'Welcome to Brackenford, traveller. Chop wood in the western forest, mine in the north-east hills, and fish the lake or river. The <b>Bounty board</b> by the square pays for honest work.', [
        ['Any advice?', () => node('Tamsin', 'Keep food on you. Crawlers in the mire bite first and ask later, and the wolves by the iron rocks hit hard. And whatever lurks in the old cave past the mines... leave it until you\'re strong.')],
        ['Thanks.', null]]);
      break;
    case 'pell':
      return node('Pell', 'Tools, food, fair prices! Want to trade?', [['Trade', { ui: 'shop' }], ['No thanks.', null]]);
      break;
  }
  return null;
}
// The quests that used to live here (Wren, Brannoc, Maeve, Ysolde, Doran, Ilsa) are data now: QUEST_SCRIPTS in questkit.js.

// The Warden's Oath (elite quest): Warden-Captain Halric at the Brackenford Inn. He also sells the Cape of Deeds.
const OATH_NEEDS = { hardiron_bar: 5, silver_bar: 2, ashhound_hide: 3 };
const ownsItem = (id) => invCount(id) > 0 || (player.bank[id] || 0) > 0 || Object.values(player.equip).includes(id);
function halricDialog() {
  const who = 'Warden-Captain Halric', st = player.quests.oath, D = player.qdata;
  const deeds = () => {
    const list = capeProgress().map((p) => `${p.done === p.total ? '✔' : '✘'} ${p.name}: ${p.done} of ${p.total}`).join('<br>');
    if (ownsItem('cape_of_deeds')) {
      if (questGate('all')) return node(who, 'You already have your Cape of Deeds. Wear it proudly.');
      return node(who, `New deeds have been done in Mireholt since you earned your cape. It stays yours, but the weavers won't let you wear it until you have finished them too:<br><br>${list}`);
    }
    if (!questGate('all')) return node(who, `The <b>Cape of Deeds</b> is for those who have finished every quest in Mireholt, story chapters included. Each new tale adds to it.<br><br>${list}`);
    if (invCount('coins') < 2000) return node(who, 'The weavers ask <b>2,000 coins</b> for the cape. Come back when you have it.');
    removeItem('coins', 2000); if (!addItem('cape_of_deeds')) player.bank.cape_of_deeds = (player.bank.cape_of_deeds || 0) + 1;
    chat('You buy a Cape of Deeds.', '#8ad08a'); return node(who, 'Every deed, stitched in gold. You have earned it.');
  };
  const capeOpt = ['Tell me about the Cape of Deeds.', deeds];
  if (st === 0) {
    if (!questOpen('oath')) return node(who, `The wardens kept these roads safe once. I need someone to take up their oath, but not yet you. Come back when you have:<br><br>${questReqs('oath').map((r) => `${r.ok ? '✔' : '✘'} ${r.text}`).join('<br>')}`, [capeOpt, ['Goodbye.', null]]);
    return node(who, 'You have the look of someone the land trusts. The wardens are gone, but their oath remains. Will you swear it? It will not be easy.', [
      ['I will swear the oath.', () => { player.quests.oath = 1; D.oath_wyrm = 0; D.oath_isolde = 0; dirty.quests = true; chat('Quest started: The Warden\'s Oath', '#ffd34a');
        return node(who, 'Then prove it twice over. Slay the <b>Mirewyrm</b> in the swamp, and lay <b>Isolde the Hexweaver</b> to rest in the Vigil Glade. Bring food. Lots of it.'); }],
      capeOpt, ['Not yet.', null]]);
  }
  if (st === 1) {
    if ((D.oath_wyrm || 0) >= 1 && (D.oath_isolde || 0) >= 1) { player.quests.oath = 2; dirty.quests = true; return node(who, 'Both trials done. Now your mantle. Bring me <b>5 Hardiron bars</b>, <b>2 Silver bars</b> and <b>3 Ashhound hides</b>, and I will forge it myself.'); }
    return node(who, `The trials, warden-to-be. Mirewyrm: ${(D.oath_wyrm || 0) >= 1 ? 'done' : 'not yet'}. Isolde: ${(D.oath_isolde || 0) >= 1 ? 'done' : 'not yet'}.`);
  }
  if (st === 2) {
    if (!hasNeeds({ needs: OATH_NEEDS })) return node(who, 'Five hardiron bars, two silver bars, three ashhound hides. You have ' + Object.entries(OATH_NEEDS).map(([i, n]) => `${Math.min(invCount(i), n)}/${n} ${ITEMS[i].name.toLowerCase()}`).join(', ') + '.');
    Object.entries(OATH_NEEDS).forEach(([i, n]) => removeItem(i, n)); player.quests.oath = 3;
    questReward('oath', ['warden_mantle'], { attack: 12000, defence: 12000, smithing: 6000 }, 0);
    return node(who, 'Kneel. ... Rise, warden. This mantle is yours, and no one who has not sworn the oath can wear it. Keep the roads safe.');
  }
  const opts = [capeOpt, ['Goodbye.', null]];
  if (!ownsItem('warden_mantle')) opts.unshift(['I lost my mantle.', () => { if (!addItem('warden_mantle')) player.bank.warden_mantle = 1; return node(who, 'Careless, warden. Here, I keep spares. Don\'t lose this one.'); }]);
  return node(who, 'The roads are safer with you on them, warden.', opts);
}

// bounty board
function boardDialog() {
  const b = player.bounty;
  if (b) {
    if (b.progress >= b.n) {
      addItem('coins', b.coins); addXp(b.skill, b.xp); player.streak++; player.bountiesDone++; player.bounty = null; dirty.quests = true;
      chat(`Bounty complete! +${b.coins} coins. Streak: ${player.streak}.`, '#8ad08a'); banner('Bounty complete!');
      const bonus = rollLoot('bounty:complete'); giveLoot(bonus); bonus.forEach((d) => chat(`Bonus reward: ${ITEMS[d.id].name}.`, '#8ad08a')); announceLoot(bonus);
      return boardDialog();
    }
    return node('Bounty board', `Current bounty: ${b.kind === 'kill' ? 'slay' : 'gather'} ${b.n} × ${b.kind === 'kill' ? MONSTERS[b.target].name : ITEMS[b.target].name} (${b.progress}/${b.n}).`, [
      ['Keep going', null], ['Abandon (resets streak)', () => { player.bounty = null; player.streak = 0; dirty.quests = true; chat('Bounty abandoned.'); }]]);
  }
  const offer = rollBounty();
  return node('Bounty board', `A notice reads: <b>${offer.kind === 'kill' ? 'Slay' : 'Gather'} ${offer.n} × ${offer.kind === 'kill' ? MONSTERS[offer.target].name : ITEMS[offer.target].name}</b>. Reward: ${offer.coins} coins and ${offer.xp} ${SKILL_INFO[offer.skill].name} XP. Streak bonus: +${Math.min(player.streak, 10) * 10}%.`, [
    ['Accept', () => { player.bounty = offer; dirty.quests = true; chat('Bounty accepted. Check the Quests tab for progress.', '#ffd34a'); }],
    ['Another notice', boardDialog], ['Leave', null]]);
}

// ---------- Firstlight Isle guides ----------
// Each guide teaches one thing. Speaking to the guide the goal card points at moves the guide on (tutTalk in goals.js).
// Guides hand over a spare tool if you have none anywhere (pack, worn or bank).
function spareTool(id) { if (invCount(id) || player.bank[id] || Object.values(player.equip).includes(id)) return ''; if (addItem(id)) return ` <i>(${ITEMS[id].name} added to your pack.)</i>`; return ''; }
function isleDialog(id) {
  const step = tutorialStep(), mine = !!(step && step.talk === id);
  if (mine && id !== 'isle_osk') tutTalk(id); // Osk counts when you actually sail
  switch (id) {
    case 'isle_elsabet': return node('Warden Elsabet', 'Welcome to <b>Firstlight Isle</b>! Every new adventurer starts here before the ferry to the mainland.<br><br><b>Tap the ground</b> to walk. <b>Tap</b> people, trees, rocks and creatures to use them, or <b>press and hold</b> for more choices.<br><br>The <b>card at the top</b> always shows your next step, and the <b>tabs</b> hold your pack, skills, quests and gear.', [
      ['What should I do first?', () => node('Warden Elsabet', 'Follow the path south-west to <b>Forester Tobin</b> in the grove. Each guide on the isle teaches one skill. When you\'re done, <b>Ferryman Osk</b> on the north jetty will sail you to Brackenford.')],
      ['Thanks!', null]]);
    case 'isle_tobin': return node('Forester Tobin', `Trees give logs and <b>Woodcutting</b> XP. Tap a tree and your adventurer swings away until it falls. Better trees need a higher level and a better axe, and give more XP.${spareTool('bronze_axe')}<br><br>Go on, chop one of these.`);
    case 'isle_liss': return node('Liss the Fisher', `Tap the <b>ripples</b> in the pond to net shrimp. That trains <b>Fishing</b>. Then cook them on my <b>campfire</b> for <b>Cooking</b> XP.${spareTool('fishing_net')}<br><br>Cooked food heals you. You'll burn a few at first; that gets rarer as you level.`);
    case 'isle_dunmore': return node('Smith Dunmore', `<b>Mining</b> first: one <b>copper</b> and one <b>tin</b> ore from the rocks here.${spareTool('bronze_pickaxe')}<br><br>Then put them in the <b>furnace</b> to smelt a <b>bronze bar</b> for <b>Smithing</b> XP. Bars become weapons and armour at the anvil once you have a few.`);
    case 'isle_varga': return node('Sergeant Varga', 'Tap a rat in the pen to fight it. Your <b>attack style</b> in the <b>Combat</b> tab decides what you train: <b>Precise</b> for Attack, <b>Heavy</b> for Strength, <b>Guarded</b> for Defence. Vitality (your health) grows as you fight.<br><br>Low on health? <b>Tap the red health bar</b> to eat. A creature\'s level colour tells you how dangerous it is: green is easy, red is deadly.');
    case 'isle_pim': return node('Banker Pim', 'A <b>bank chest</b> keeps your things safe and frees up your pack. Tap the chest, then tap items to store them. There are chests in Brackenford and further east too.<br><br>And one more thing: the <b>Auto</b> tab. Pick an activity and your adventurer walks there, works, banks and eats by themselves, and keeps going (more slowly) while you\'re away. Tap the map any time to take back control.');
    case 'isle_osk': {
      const ready = mine || !onIslandStep();
      return node('Ferryman Osk', ready ? 'All aboard for <b>Brackenford</b>? Old Wren by the lake there could use a hand, and the goal card will show you the way.' : 'Leaving already? You can, but the guides here still have things to teach you. You can come back from Settings later.', [
        [ready ? 'Sail to Brackenford' : 'Sail anyway (skip the lessons)', () => { sailToMainland(); return null; }],
        ['Not yet.', null]]);
    }
  }
  return null;
}
