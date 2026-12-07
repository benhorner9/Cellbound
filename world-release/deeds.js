// Cellbound — deeds: area task lists, daily and weekly tasks, and clue trails.
// No DOM access: this file runs in the browser, the Node tests and the multiplayer server (engine.gen.js).
// Everything here counts the same events: deedEvent(kind, target, n) is called for every kill, gather and craft
// (through bountyProgress in core.js), each finished quest, each opened Vigil reliquary and each finished clue trail.
'use strict';

// ---------- tallies ----------
const newDeeds = () => ({ tally: {}, areas: {}, daily: null, weekly: null, streak: 0, lastDay: null, clue: null, clues: 0 });
const tallyOf = (key) => (player.deeds && player.deeds.tally[key]) || 0;
function deedEvent(kind, target, n = 1) {
  if (!player.deeds) player.deeds = newDeeds();
  const T = player.deeds.tally; T[`${kind}:${target}`] = (T[`${kind}:${target}`] || 0) + n; T[`${kind}:*`] = (T[`${kind}:*`] || 0) + n;
  dirty.quests = true;
  taskProgress();
  clueEvent(kind, target);
  if (typeof loreEvent === 'function') loreEvent(kind, target); // first kills, quests and reliquaries open Chronicle entries (lore.js)
  if (kind === 'kill' || kind === 'gather') clueDrop(kind, target);
}

// ---------- area tasks ----------
// Four areas, each with easy, medium and hard lists. Finish a list and claim its reward: coins and a wearable
// keepsake that gets better with each tier. Tasks count from the day this arrived (levels and quests count at once).
// Task: { t: text, k: tally key, n } | { t, skill, n } (level) | { t, quest } | { t, cb } (combat level)
const AREA_TASKS = {
  brackenford: { name: 'Brackenford', where: 'The village, the western woods and the river', item: 'wayfarer_boots', tiers: {
    easy: [{ t: 'Chop 20 logs', k: 'gather:logs', n: 20 }, { t: 'Cook 10 shrimp', k: 'gather:shrimp', n: 10 }, { t: 'Defeat 5 rats', k: 'kill:rat', n: 5 }, { t: 'Finish Kindling for Wren', quest: 'kindling' }],
    medium: [{ t: 'Chop 40 oak logs', k: 'gather:oak_logs', n: 40 }, { t: 'Defeat 15 thornlings', k: 'kill:thornling', n: 15 }, { t: 'Reach Woodcutting 20', skill: 'woodcutting', n: 20 }, { t: 'Finish The Cold Forge', quest: 'forge' }],
    hard: [{ t: 'Reach Woodcutting 35', skill: 'woodcutting', n: 35 }, { t: 'Reach Cooking 35', skill: 'cooking', n: 35 }, { t: 'Complete 3 Vigils', k: 'vigil:reliquary', n: 3 }, { t: 'Finish The Warden\'s Oath', quest: 'oath' }],
  } },
  hills: { name: 'Northern hills', where: 'The north lake, the mines and the old cave', item: 'prospector_gloves', tiers: {
    easy: [{ t: 'Mine 20 copper ore', k: 'gather:copper_ore', n: 20 }, { t: 'Mine 20 tin ore', k: 'gather:tin_ore', n: 20 }, { t: 'Smelt 10 bronze bars', k: 'gather:bronze_bar', n: 10 }, { t: 'Defeat 5 wolves', k: 'kill:wolf', n: 5 }],
    medium: [{ t: 'Mine 40 iron ore', k: 'gather:iron_ore', n: 40 }, { t: 'Catch 30 trout', k: 'gather:raw_trout', n: 30 }, { t: 'Reach Mining 25', skill: 'mining', n: 25 }, { t: 'Reach Smithing 25', skill: 'smithing', n: 25 }],
    hard: [{ t: 'Mine 15 glimmer ore', k: 'gather:glimmer_ore', n: 15 }, { t: 'Reach Mining 40', skill: 'mining', n: 40 }, { t: 'Reach Smithing 40', skill: 'smithing', n: 40 }, { t: 'Defeat the Cinder Colossus', k: 'kill:golem', n: 1 }],
  } },
  mire: { name: 'The Mire', where: 'The south-east swamp', item: 'bogwalker_band', tiers: {
    easy: [{ t: 'Defeat 10 bog crawlers', k: 'kill:crawler', n: 10 }, { t: 'Reach combat level 15', cb: 15 }, { t: 'Cook 15 trout', k: 'gather:trout', n: 15 }],
    medium: [{ t: 'Finish Whispers in the Mire', quest: 'mire' }, { t: 'Catch 25 eels', k: 'gather:raw_eel', n: 25 }, { t: 'Defeat the Mirewyrm 3 times', k: 'kill:mirewyrm', n: 3 }],
    hard: [{ t: 'Defeat the Mirewyrm 15 times', k: 'kill:mirewyrm', n: 15 }, { t: 'Chop 30 mirewood logs', k: 'gather:mirewood_logs', n: 30 }, { t: 'Reach Fishing 40', skill: 'fishing', n: 40 }],
  } },
  east: { name: 'Eastern lands', where: 'Ashwood Vale to the Elder Grove', item: 'eastwatch_sash', tiers: {
    easy: [{ t: 'Defeat 10 ashhounds', k: 'kill:ashhound', n: 10 }, { t: 'Chop 25 ash logs', k: 'gather:ash_logs', n: 25 }, { t: 'Mine 20 dense iron ore', k: 'gather:dense_iron_ore', n: 20 }],
    medium: [{ t: 'Finish The Ashen Road', quest: 'ashroad' }, { t: 'Finish Lights in the Hollowdeep', quest: 'hollow' }, { t: 'Defeat 15 cave lurkers', k: 'kill:cave_lurker', n: 15 }, { t: 'Catch 25 emberfin', k: 'gather:raw_emberfin', n: 25 }],
    hard: [{ t: 'Finish The Withering Grove', quest: 'grove' }, { t: 'Defeat 15 mist wraiths', k: 'kill:mist_wraith', n: 15 }, { t: 'Mine 20 darksteel ore', k: 'gather:darksteel_ore', n: 20 }, { t: 'Defeat Varkh in the Cinder Crown', k: 'kill:varkh', n: 1 }],
  } },
};
const AREA_TIERS = ['easy', 'medium', 'hard'], AREA_COINS = { easy: 500, medium: 2500, hard: 8000 };
function taskDone(x) {
  if (x.k) return tallyOf(x.k) >= x.n;
  if (x.skill) return lvl(x.skill) >= x.n;
  if (x.quest) return player.quests[x.quest] >= QUESTS[x.quest].done;
  if (x.cb) return combatLevel() >= x.cb;
  return false;
}
const taskCount = (x) => (x.k ? Math.min(x.n, tallyOf(x.k)) : null);
const areaTierDone = (a, tier) => AREA_TASKS[a].tiers[tier].every(taskDone);
const areaItem = (a, tier) => `${AREA_TASKS[a].item}_${AREA_TIERS.indexOf(tier) + 1}`;
function claimArea(a, tier) {
  const A = AREA_TASKS[a]; if (!A || !AREA_TIERS.includes(tier)) return false;
  if (!player.deeds) player.deeds = newDeeds();
  const C = player.deeds.areas[a] || (player.deeds.areas[a] = {});
  if (C[tier] || !areaTierDone(a, tier)) return false;
  C[tier] = Date.now();
  const it = areaItem(a, tier); if (!addItem(it)) player.bank[it] = (player.bank[it] || 0) + 1;
  addItem('coins', AREA_COINS[tier]);
  chat(`${A.name} ${tier} tasks complete! You receive ${ITEMS[it].name} and ${AREA_COINS[tier].toLocaleString()} coins.`, '#8ad08a'); banner(`${A.name}: ${tier} tasks done!`);
  dirty.inv = dirty.quests = true; return true;
}

// ---------- daily and weekly tasks ----------
// Three daily tasks and three weekly ones, picked for your levels from what you can do right now. Each finished task
// pays coins and XP straight away; finishing all three dailies extends your streak (a bigger bonus each day, up to 7).
const TASK_DAY_MS = 24 * 3600 * 1000;
const dayNo = (t = Date.now()) => Math.floor(t / TASK_DAY_MS);
const weekNo = (t = Date.now()) => Math.floor((t - WEEK0) / WEEK_MS);
function playerSeed() { const id = String((player.meta && player.meta.id) || 'local'); let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; }
// What you could be asked to do: the best resource of each gathering skill you can use, a meal and a bar you can make,
// and a creature near your combat level.
function taskPool() {
  const out = [];
  ['woodcutting', 'mining', 'fishing'].forEach((sk) => {
    const ns = Object.values(NODES).filter((n) => n.skill === sk && n.level <= lvl(sk)).sort((a, b) => b.level - a.level).slice(0, 2);
    ns.forEach((n) => out.push({ k: `gather:${n.item}`, skill: sk, t: `${{ woodcutting: 'Chop', mining: 'Mine', fishing: 'Catch' }[sk]} {n} ${ITEMS[n.item].name.toLowerCase()}`, base: 30, lv: n.level }));
  });
  [['range', 'cooking', 'Cook'], ['furnace', 'smithing', 'Smelt']].forEach(([st, sk, verb]) => {
    const rs = STATIONS[st].recipes.filter((r) => r.level <= lvl(sk) && /_bar$|^[a-z_]+$/.test(r.out) && (st !== 'furnace' || r.out.endsWith('_bar'))).sort((a, b) => b.level - a.level).slice(0, 2);
    rs.forEach((r) => out.push({ k: `gather:${r.out}`, skill: sk, t: `${verb} {n} ${ITEMS[r.out].name.toLowerCase()}`, base: 25, lv: r.level }));
  });
  const cb = combatLevel();
  Object.entries(MONSTERS).filter(([, m]) => !m.boss && !m.vigil && !m.passive && m.level <= cb + 4).sort((a, b) => b[1].level - a[1].level).slice(0, 3)
    .forEach(([id, m]) => out.push({ k: `kill:${id}`, skill: 'attack', t: `Defeat {n} ${m.name.toLowerCase()}${/s$/.test(m.name) ? '' : 's'}`, base: 12, lv: m.level }));
  return out;
}
function rollTasks(seed, scale) {
  const r = mulberry32(seed), pool = taskPool(), picks = [];
  while (picks.length < 3 && pool.length) {
    const p = pool.splice(Math.floor(r() * pool.length), 1)[0];
    if (picks.some((q) => q.skill === p.skill)) continue; // three different skills
    const n = Math.max(3, Math.round(p.base * scale * (0.8 + r() * 0.4)));
    picks.push({ k: p.k, n, t: p.t.replace('{n}', n), start: tallyOf(p.k), skill: p.skill, coins: Math.round((60 + p.lv * 12) * scale), xp: Math.round((80 + p.lv * 30) * scale), done: false });
  }
  return picks;
}
function ensureTasks() {
  if (!player.deeds) player.deeds = newDeeds();
  const D = player.deeds, d = dayNo(), w = weekNo();
  if (!D.daily || D.daily.day !== d) D.daily = { day: d, tasks: rollTasks(playerSeed() ^ (d * 2654435761), 1), bonus: false };
  if (!D.weekly || D.weekly.week !== w) D.weekly = { week: w, tasks: rollTasks(playerSeed() ^ (w * 40503 + 7), 6), bonus: false };
}
const taskLeft = (x) => Math.max(0, x.n - (tallyOf(x.k) - x.start));
function taskProgress() {
  const D = player.deeds; if (!D || !D.daily) return;
  [['daily', D.daily], ['weekly', D.weekly]].forEach(([kind, set]) => {
    if (!set) return;
    set.tasks.forEach((x) => {
      if (x.done || taskLeft(x) > 0) return;
      x.done = true; addItem('coins', x.coins); addXp(SKILLS.includes(x.skill) ? x.skill : 'attack', x.xp);
      chat(`${kind === 'daily' ? 'Daily' : 'Weekly'} task done: ${x.t}. +${x.coins.toLocaleString()} coins.`, '#8ad08a');
    });
    if (!set.bonus && set.tasks.length && set.tasks.every((x) => x.done)) {
      set.bonus = true;
      if (kind === 'daily') {
        D.streak = D.lastDay === set.day - 1 ? D.streak + 1 : 1; D.lastDay = set.day;
        const coins = 300 * Math.min(D.streak, 7); addItem('coins', coins);
        chat(`All daily tasks done! Streak: ${D.streak} day${D.streak > 1 ? 's' : ''}. Bonus ${coins.toLocaleString()} coins.`, '#ffd34a'); banner(`Daily streak: ${D.streak}`);
      } else {
        addItem('coins', 4000); if (!addItem('clue_scroll') && !hasClue()) player.bank.clue_scroll = (player.bank.clue_scroll || 0) + 1;
        chat('All weekly tasks done! Bonus 4,000 coins and a clue scroll.', '#ffd34a'); banner('Weekly tasks done!');
      }
    }
  });
}

// ---------- clue trails ----------
// A clue scroll can turn up while fighting (1 in 60, 1 in 10 from bosses) or gathering (1 in 600). You carry one at a time.
// Read it for the first step: go somewhere, speak to someone or defeat something. Each step leads to the next,
// and the last one turns the scroll into a casket of treasure.
const CLUE_PLACES = [
  { id: 'well', x: 30, y: 24, hint: 'Where the village draws its water, the square holds a secret. Stand beside it.' },
  { id: 'bridge', x: 21, y: 23, hint: 'Cross the river by the road from the west and stand upon the planks.' },
  { id: 'lake', x: 36, y: 14, hint: 'Where the north lake meets the road, look out across the water.' },
  { id: 'mines', x: 48, y: 14, hint: 'Copper and tin lie together where the hills turn to stone. Stand among them.' },
  { id: 'glade', x: 33, y: 39, hint: 'Three sisters keep watch past a gate of hedges. Wait at the gate.' },
  { id: 'swamp', x: 46, y: 38, hint: 'Follow the southern road east until your boots sink into the mire.' },
  { id: 'eastbank', x: 79, y: 23, hint: 'Far to the east the road keeps a chest for travellers. Rest beside it.' },
  { id: 'inn', x: 44, y: 22, hint: 'A warm fire and a cold cider: stand at the inn door.' },
  { id: 'farm', x: 38, y: 30, hint: 'Where carrots grow behind the elder\'s hut, the farmer\'s door is the answer.' },
];
const CLUE_TALK = { brannoc: 'Speak to the one who keeps the village forge hot.', pell: 'Speak to the one who sells a bit of everything.', maeve: 'The oldest voice in Brackenford has something to tell you.', tamsin: 'The warden of the western bridge will know.', wren: 'Find the old woman by the north lake.', halric: 'A warden-captain drinks alone. Ask him.', keeper: 'The keeper at the hedge-gate has your next step.' };
const CLUE_KILL = ['rat', 'thornling', 'wolf', 'crawler', 'ashhound', 'shale_beetle', 'cave_lurker'];
const hasClue = () => invCount('clue_scroll') > 0 || (player.bank.clue_scroll || 0) > 0 || invCount('clue_casket') > 0;
function clueDrop(kind, target) {
  if (hasClue()) return;
  const boss = kind === 'kill' && MONSTERS[target] && MONSTERS[target].boss, p = kind === 'kill' ? (boss ? 1 / 10 : 1 / 60) : 1 / 600;
  if (MONSTERS[target] && MONSTERS[target].passive) return;
  if (rnd() < p && addItem('clue_scroll')) { player.deeds.clue = null; chat('You find a clue scroll! Read it to begin a treasure trail.', '#ffd34a'); }
}
function makeTrail() {
  const n = ri(3, 5), steps = [], cb = combatLevel();
  const places = CLUE_PLACES.slice(), talks = Object.keys(CLUE_TALK).filter((id) => npcs.some((x) => x.id === id)), kills = CLUE_KILL.filter((m) => MONSTERS[m].level <= cb + 5);
  for (let i = 0; i < n; i++) {
    const kind = ['visit', 'talk', 'kill'][i === n - 1 ? 0 : ri(0, 2)];
    if (kind === 'visit' && places.length) { const p = places.splice(ri(0, places.length - 1), 1)[0]; steps.push({ kind, x: p.x, y: p.y, hint: p.hint }); }
    else if (kind === 'talk' && talks.length) { const id = talks.splice(ri(0, talks.length - 1), 1)[0]; steps.push({ kind, npc: id, hint: CLUE_TALK[id] }); }
    else { const m = kills[ri(0, kills.length - 1)] || 'rat'; steps.push({ kind: 'kill', monster: m, hint: `Defeat ${/^[aeiou]/i.test(MONSTERS[m].name) ? 'an' : 'a'} ${MONSTERS[m].name.toLowerCase()} with the clue in your pack.` }); }
  }
  return { steps, i: 0 };
}
// The current step's hint (starting a trail if this scroll is new).
function readClue() {
  if (invCount('clue_scroll') < 1) return null;
  if (!player.deeds) player.deeds = newDeeds();
  if (!player.deeds.clue) player.deeds.clue = makeTrail();
  const C = player.deeds.clue; return { hint: C.steps[C.i].hint, step: C.i + 1, of: C.steps.length };
}
function clueAdvance() {
  const C = player.deeds.clue; C.i++;
  if (C.i < C.steps.length) { chat(`The clue changes. Step ${C.i + 1} of ${C.steps.length}: ${C.steps[C.i].hint}`, '#ffd34a'); dirty.inv = true; return; }
  const slot = player.inv.findIndex((s) => s && s.id === 'clue_scroll'); if (slot >= 0) player.inv[slot] = { id: 'clue_casket', qty: 1 };
  player.deeds.clue = null; player.deeds.clues = (player.deeds.clues || 0) + 1;
  chat('The trail ends here! Your clue scroll becomes a treasure casket. Open it from your pack.', '#ffd34a'); banner('Treasure found!');
  dirty.inv = true; deedEvent('clue', 'done');
}
const onClue = (kind) => { const C = player.deeds && player.deeds.clue; return C && invCount('clue_scroll') > 0 && C.steps[C.i].kind === kind ? C.steps[C.i] : null; };
function clueEvent(kind, target) { const s = onClue('kill'); if (kind === 'kill' && s && s.monster === target) clueAdvance(); }
function clueTick() { const s = onClue('visit'); if (s && cheb(player.x, player.y, s.x, s.y) <= 1) { chat('You search the spot... and find the next part of the trail.', '#c8c0a8'); clueAdvance(); } }
// Speaking to the right person: they hand over the next step instead of their usual words.
function clueTalk(id) {
  const s = onClue('talk'); if (!s || s.npc !== id) return null;
  const who = (npcs.find((x) => x.id === id) || {}).name || 'Stranger';
  return node(who, 'A clue, is it? I was told to expect you. Here, this should help.', [['Thanks.', () => { clueAdvance(); return null; }]]);
}
function openClueCasket(i) {
  const s = player.inv[i]; if (!s || s.id !== 'clue_casket') return;
  player.inv[i] = null; dirty.inv = true;
  const drops = rollLoot('treasure:clue'); giveLoot(drops);
  drops.forEach((d) => chat(`Inside the casket: ${d.qty > 1 ? d.qty + ' × ' : ''}${ITEMS[d.id].name}.`, RARITY_COLOUR[d.rarity]));
  announceLoot(drops, 'Inside the casket:');
  return drops[0] && drops[0].id;
}
function deedsTick() { if (tick % 20 === 0) ensureTasks(); clueTick(); }

// Saves: tallies are whole numbers, claimed tiers are dates, task sets keep only their own fields.
function validDeeds(d) {
  const out = newDeeds(); if (!d || typeof d !== 'object') return out;
  const n = (v) => Number.isInteger(v) && v >= 0 && v < 1e9;
  Object.entries(d.tally && typeof d.tally === 'object' ? d.tally : {}).slice(0, 2000).forEach(([k, v]) => { if (typeof k === 'string' && k.length < 60 && n(v)) out.tally[k] = v; });
  Object.keys(AREA_TASKS).forEach((a) => { const C = d.areas && d.areas[a]; if (!C || typeof C !== 'object') return; AREA_TIERS.forEach((t) => { if (typeof C[t] === 'number') (out.areas[a] || (out.areas[a] = {}))[t] = C[t]; }); });
  const set = (x, key) => x && n(x[key]) && Array.isArray(x.tasks) && x.tasks.length <= 3 && x.tasks.every((t) => t && typeof t.k === 'string' && n(t.n) && n(t.start) && n(t.coins) && t.coins <= 20000 && n(t.xp) && t.xp <= 100000 && typeof t.t === 'string' && typeof t.skill === 'string')
    ? { [key]: x[key], bonus: !!x.bonus, tasks: x.tasks.map((t) => ({ k: t.k, n: t.n, t: t.t.slice(0, 80), start: t.start, skill: t.skill, coins: t.coins, xp: t.xp, done: !!t.done })) } : null;
  out.daily = set(d.daily, 'day'); out.weekly = set(d.weekly, 'week');
  out.streak = n(d.streak) ? d.streak : 0; out.lastDay = n(d.lastDay) ? d.lastDay : null; out.clues = n(d.clues) ? d.clues : 0;
  const C = d.clue; out.clue = C && Array.isArray(C.steps) && C.steps.length >= 1 && C.steps.length <= 6 && n(C.i) && C.i < C.steps.length && C.steps.every((x) => x && ['visit', 'talk', 'kill'].includes(x.kind) && typeof x.hint === 'string' && (x.kind !== 'visit' || (n(x.x) && n(x.y))) && (x.kind !== 'talk' || typeof x.npc === 'string') && (x.kind !== 'kill' || Object.hasOwn(MONSTERS, x.monster)))
    ? { i: C.i, steps: C.steps.map((x) => ({ kind: x.kind, hint: x.hint.slice(0, 160), ...(x.kind === 'visit' ? { x: x.x, y: x.y } : x.kind === 'talk' ? { npc: x.npc } : { monster: x.monster }) })) } : null;
  return out;
}
