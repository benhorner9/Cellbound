// Cellbound goals: the guided first five minutes and the "next goal" picker. No DOM.
// Runs in the browser, the tests and on the server (it is part of the server engine), so the guide's steps and its
// reward are decided by the same rules everywhere. game.js only draws the card and the arrows.
'use strict';

// ---------- guided start ----------
// player.tut is the step index while the guide runs, and -1 once it is finished or skipped.
// A replayed guide counts from 100 (step = tut - 100) and pays no second reward.
// Each step: what to do, where to point (a tile finder or an interface tab), and when it counts as done.
const nearestNode = (pred) => { let best = null, bd = 1e9; nodes.forEach((n) => { if (!pred(n)) return; const d = cheb(n.x, n.y, player.x, player.y); if (d < bd) { bd = d; best = n; } }); return best; };
const nearestObj = (type) => { let best = null, bd = 1e9; objects.forEach((o) => { if (o.type !== type) return; const d = cheb(o.x, o.y, player.x, player.y); if (d < bd) { bd = d; best = o; } }); return best; };
const npcById = (id) => npcs.find((n) => n.id === id) || null;
// The guide runs on Firstlight Isle (the starting island): talk to each guide, then do what they teach.
// "talk" steps move on when you speak to that guide (tutTalk, called from the dialogue); the rest tick off by themselves.
const talkStep = (id, icon, text) => ({ id: 'talk_' + id, icon, text, talk: 'isle_' + id, target: () => npcById('isle_' + id), done: () => false });
const oreNeeded = () => (invCount('copper_ore') ? 'tin' : 'copper');
const hasOres = () => invCount('copper_ore') > 0 && invCount('tin_ore') > 0;
const TUTORIAL = [
  talkStep('elsabet', '👋', 'Tap Warden Elsabet to talk to her. Tap the ground to walk anywhere.'),
  talkStep('tobin', '🌲', 'Follow the path to Forester Tobin in the grove.'),
  { id: 'chop', icon: '🪓', text: 'Tap a tree to chop it. Logs go into your pack.', target: () => nearestNode((n) => n.type === 'tree'), done: () => player.skills.woodcutting > 0 },
  talkStep('liss', '🐟', 'Talk to Liss the Fisher by the pond.'),
  { id: 'fish', icon: '🎣', text: 'Tap the shallows in the pond to catch shrimp with your net.', target: () => nearestNode((n) => n.type === 'shrimp_spot'), done: () => player.skills.fishing > 0 },
  { id: 'cook', icon: '🍳', text: 'Tap the campfire and cook a raw shrimp.', target: () => nearestObj('range'), done: () => player.skills.cooking > 0,
    // burnt it, or dropped it? Then the guide sends you back for another one first.
    detour: () => (invCount('raw_shrimp') ? null : { text: 'You need a raw shrimp to cook. Catch another in the pond.', target: nearestNode((n) => n.type === 'shrimp_spot') }) },
  talkStep('dunmore', '⛏', 'Talk to Smith Dunmore at the quarry.'),
  { id: 'mine', icon: '⛏', text: 'Mine one copper ore and one tin ore from the rocks.', target: () => nearestNode((n) => n.type === oreNeeded()), done: () => player.skills.smithing > 0 || (player.skills.mining > 0 && hasOres()) },
  { id: 'smelt', icon: '🔥', text: 'Tap the furnace and smelt a bronze bar.', target: () => nearestObj('furnace'), done: () => player.skills.smithing > 0,
    detour: () => (hasOres() ? null : { text: 'You need one copper ore and one tin ore. Mine them in the quarry.', target: nearestNode((n) => n.type === oreNeeded()) }) },
  talkStep('varga', '⚔', 'Talk to Sergeant Varga at the training pen.'),
  { id: 'fight', icon: '⚔', text: 'Tap a rat to attack it. The Combat tab sets which skill you train.', target: () => nearestMonster('rat'), done: () => ['attack', 'strength', 'defence'].some((k) => player.skills[k] > 0) },
  talkStep('pim', '🏦', 'Talk to Banker Pim in the hall.'),
  { id: 'bank', icon: '🏦', text: 'Tap the bank chest and store your logs. Banked items are safe.', target: () => nearestObj('bank'), done: () => Object.keys(player.bank).some((id) => id !== 'coins'),
    detour: () => (player.inv.some((s) => s && s.id !== 'coins') ? null : { text: 'Chop a tree for some logs to put in the bank.', target: nearestNode((n) => n.type === 'tree') }) },
  { id: 'auto', icon: '▶', text: 'Open Auto and pick an activity. Your adventurer does it for you, even while you\'re away. Tap the map to take control again.', tab: 'auto', done: () => !!player.auto,
    // banked every tool? Auto needs one in the pack
    detour: () => (['axe', 'pick', 'net', 'rod', 'harpoon'].some((t) => bestTool(t)) ? null : { text: 'Auto needs a tool in your pack. Take your axe back out of the bank chest.', target: nearestObj('bank') }) },
  talkStep('osk', '⛵', 'Talk to Ferryman Osk on the north jetty and sail to Brackenford.'),
  { id: 'quest', icon: '❗', text: 'A yellow ! means someone needs help. Talk to Old Wren by the lake.', target: () => npcById('wren'), done: () => player.quests.kindling >= 1 },
];
const ISLE_STEPS = TUTORIAL.findIndex((s) => s.id === 'talk_osk') + 1; // steps 0..ISLE_STEPS-1 happen on the island
const TUTORIAL_REWARD = 150; // coins to the bank when the guide is finished (not when skipped)
const tutIndex = () => (player.tut >= 100 ? player.tut - 100 : player.tut);
function tutorialStep() { if (!player || player.tut < 0) return null; const i = tutIndex(); return i < TUTORIAL.length ? TUTORIAL[i] : null; }
const onIslandStep = () => !!(player && player.tut >= 0 && tutIndex() < ISLE_STEPS);
function tutAnnounce() {
  const s = tutorialStep(); dirty.quests = true;
  if (s) { chat(`Next: ${s.text}`, '#ffd34a'); return; }
  const paid = player.tut < 100; player.tut = -1;
  if (paid) player.bank.coins = (player.bank.coins || 0) + TUTORIAL_REWARD;
  chat(`You've got the basics!${paid ? ` ${TUTORIAL_REWARD} coins have been put in your bank.` : ''} Mireholt is yours to explore: pick a skill, a quest from your Quests tab, or a fight.`, '#ffd34a'); banner('Ready for adventure!');
}
// Called every game tick. Moves the guide on as steps are done (several at once if the player is ahead of it).
function tutorialTick() {
  let s = tutorialStep(), moved = false;
  while (s && s.done()) { player.tut++; moved = true; s = tutorialStep(); }
  if (moved) tutAnnounce();
}
// Talking to a guide: if they are the current step, move on. Returns true when it counted.
function tutTalk(id) { const s = tutorialStep(); if (!s || s.talk !== id) return false; player.tut++; tutAnnounce(); tutorialTick(); return true; }
const placeAt = (p) => { ui.reset(); Object.assign(player, { x: p.x, y: p.y, px: p.x, py: p.y, path: [], target: null, action: null, combat: null }); };
// Sail from the island to Brackenford (Ferryman Osk). Leaving early skips the remaining lessons.
function sailToMainland() {
  if (player.auto) stopAuto();
  const s = tutorialStep();
  if (s && s.talk === 'isle_osk') { placeAt(SPAWN); player.tut++; tutAnnounce(); }
  else { if (onIslandStep()) { player.tut = -1; dirty.quests = true; } placeAt(SPAWN); }
  chat('The ferry bumps against the Brackenford jetty. Welcome to the mainland!', '#8ad0ff'); banner('Brackenford');
}
function restartTutorial() {
  if (player.auto) stopAuto();
  player.tut = 100; dirty.quests = true; placeAt(ISLE_START);
  chat('Back on Firstlight Isle. The guides will walk you through the basics again. Ferryman Osk on the north jetty sails back any time.', '#c8c0a8');
}
function skipTutorial() {
  if (player.tut < 0) return;
  player.tut = -1; dirty.quests = true;
  if (onIsle(player.x)) { if (player.auto) stopAuto(); placeAt(SPAWN); }
  chat('Guide skipped. Pick anything you like: your Quests tab lists every quest in the game.', '#c8c0a8');
}
// Players who already have progress (from before the guide existed) don't get it.
function tutorialFor(save) {
  if (!save) return 0;
  const busy = SKILLS.some((k) => k !== 'vitality' && (save.skills[k] || 0) > 0) || Object.values(save.quests || {}).some((v) => v > 0);
  return busy ? -1 : 0;
}

// ---------- next goals ----------
// Up to four things worth doing next, most useful first. Each: { id, icon, text, progress (0..1 or null), target }.
// target is a tile { x, y } to point at and walk to, or { tab } for an interface tab, or { guide: skill }.
function questStepText(q) {
  const st = player.quests[q], d = QUESTS[q];
  return d.journal[st].replace(/\{(\w+)\}/g, (_, k) => { const kill = (d.kills || []).find((x) => x.key === k); return Math.min(kill ? kill.n : 99, player.qdata[k] || 0); });
}
function nearestMonster(type) { let best = null, bd = 1e9; monsters.forEach((m) => { if (m.dead || m.type !== type) return; const d = cheb(m.x, m.y, player.x, player.y); if (d < bd) { bd = d; best = m; } }); return best; }
const tileOf = (e) => (e ? { x: e.x, y: e.y } : null);
// Where to go for a quest kill: the nearest such creature, or the shrine that wakes a Vigil sister.
function questKillTarget(type) { return nearestMonster(type) || (typeof shrineOf === 'function' && SISTERS.includes(type) ? shrineOf(type) : null); }
function nextGoals() {
  const out = [];
  const s = tutorialStep();
  if (s) {
    const d = s.detour && s.detour();
    out.push({ id: 'tut:' + s.id + (d ? ':detour' : ''), icon: s.icon, text: d ? d.text : s.text, progress: tutIndex() / TUTORIAL.length, target: d ? tileOf(d.target) : s.tab ? { tab: s.tab } : tileOf(s.target()), tutorial: true, step: tutIndex() + 1, steps: TUTORIAL.length });
    return out;
  }
  // the weekly trial, once begun, comes first
  if (player.trial && player.trial.active && typeof weeklyTrial === 'function') {
    const wt = weeklyTrial();
    out.push({ id: 'trial', icon: '🏆', text: `Weekly trial: defeat ${MONSTERS[wt.boss].name}${player.trial.start !== null ? '. The clock is running!' : '. The clock starts with your first attack.'}`, progress: 0, target: tileOf(nearestMonster(wt.boss)) });
  }
  // quests in progress: the current step, pointing at the creature to defeat or the person to see
  Object.entries(QUESTS).forEach(([q, d]) => {
    const st = player.quests[q]; if (!(st > 0 && st < d.done)) return;
    const kill = (d.kills || []).find((k) => k.stage === st && (player.qdata[k.key] || 0) < k.n);
    out.push({ id: 'quest:' + q, icon: '📜', text: `${d.name}: ${questStepText(q)}`, progress: kill ? (player.qdata[kill.key] || 0) / kill.n : st / d.done, target: tileOf(kill ? questKillTarget(kill.monster) : (d.series && typeof pactTarget === 'function' && pactTarget(q)) || (typeof scriptTarget === 'function' && scriptTarget(q)) || npcById(d.npc)) });
  });
  // the bounty
  const b = player.bounty;
  if (b) {
    const name = b.kind === 'kill' ? MONSTERS[b.target].name : ITEMS[b.target].name;
    const done = b.progress >= b.n;
    const where = done ? nearestObj('board') : b.kind === 'kill' ? nearestMonster(b.target) : nearestNode((n) => NODES[n.type].item === b.target && lvl(NODES[n.type].skill) >= NODES[n.type].level);
    out.push({ id: 'bounty', icon: '📌', text: done ? 'Bounty done: collect your reward at the Bounty board.' : `Bounty: ${b.kind === 'kill' ? 'slay' : 'gather'} ${b.n} × ${name} (${b.progress}/${b.n}).`, progress: b.progress / b.n, target: tileOf(where) });
  }
  // a quest someone is waiting to give
  // only quests the player has already heard about: the card never points at undiscovered content
  const open = Object.entries(QUESTS).find(([q]) => (typeof questStatus === 'function' ? questStatus(q) === 'available' : player.quests[q] === 0 && questOpen(q)));
  if (open) { const n = npcById(open[1].npc); out.push({ id: 'newquest:' + open[0], icon: '❗', text: `New quest: talk to ${n ? n.name || open[1].npc : open[1].npc} (${open[1].name}).`, progress: null, target: tileOf(n) }); }
  // the closest unlock across all skills
  let best = null;
  SKILLS.forEach((sk) => {
    const l = lvl(sk); if (l >= MAX_LEVEL) return;
    const row = skillGuide(sk).find((r) => r.level > l && ['resource', 'recipe', 'equipment', 'monster', 'perk', 'mastery'].includes(r.kind)); if (!row) return;
    const from = xpForLevel(l), to = xpForLevel(row.level), share = (player.skills[sk] - from) / Math.max(1, to - from);
    const left = to - player.skills[sk];
    if (!best || left < best.left) best = { sk, row, share, left };
  });
  if (best) out.push({ id: 'unlock:' + best.sk, icon: '⭐', text: `${SKILL_INFO[best.sk].name} ${best.row.level}: ${best.row.name} (${Math.ceil(best.left).toLocaleString()} XP to go).`, progress: Math.max(0, Math.min(1, best.share)), target: { guide: best.sk } });
  // the next milestone, as a longer-term aim
  if (out.length < 4) {
    const m = MILESTONES.find((x) => !player.achieved[x.id]);
    if (m) out.push({ id: 'milestone:' + m.id, icon: '🏆', text: `Milestone: ${m.desc}${m.coins ? ` (+${m.coins} coins)` : ''}.`, progress: null, target: { tab: 'skills' } });
  }
  return out.slice(0, 4);
}
