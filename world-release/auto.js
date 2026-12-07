// Cellbound — auto-play brain: pick an activity and the character handles it (walk, work, bank, eat, loot, dodge).
// Offline progress and milestones also live here. No DOM access: the Auto tab UI is in game.js.
'use strict';

const MONSTER_WHERE = { rat: 'East fields', thornling: 'South meadow', crawler: 'South-east swamp', wolf: 'Upper hills', mirewyrm: 'Heart of the swamp', golem: 'Cave past the mines', ashhound: 'Ashwood Vale', shale_beetle: 'Ashwood quarry', pine_stalker: 'Silverpine Ridge', cave_lurker: 'Hollowdeep cavern', cinderling: 'Embervale', grove_warden: 'Elder Grove', mist_wraith: 'Mistmere shore', briar_boar: 'The Thornwood (south-west forest)', gnarltusk: 'Thornwood den' };
const GATHER_SKILLS = ['woodcutting', 'mining', 'fishing'];
const ACTS = {};
GATHER_SKILLS.forEach((s) => {
  ACTS['best_' + s] = { kind: 'gather', skill: s, best: 'xp', name: `Train ${SKILL_INFO[s].name} (most XP)`, where: 'Best XP spot for your level and tools, upgrades as you level', level: 1 };
  ACTS['profit_' + s] = { kind: 'gather', skill: s, best: 'profit', name: `${SKILL_INFO[s].name} for profit`, where: 'Most valuable resource you can gather', level: 1 };
});
const gatherVerb = { woodcutting: 'Chop', mining: 'Mine', fishing: 'Catch' };
Object.entries(NODES).forEach(([type, d]) => (ACTS['g_' + type] = { kind: 'gather', skill: d.skill, types: [type], name: `${gatherVerb[d.skill]} ${ITEMS[d.item].name.replace(/^Raw /, '').toLowerCase()}`, where: d.where, level: d.level }));
Object.keys(MONSTER_WHERE).forEach((m) => (ACTS['f_' + m] = { kind: 'fight', monster: m, name: MONSTERS[m].name, where: MONSTER_WHERE[m], level: MONSTERS[m].level }));
ACTS.vigil = { kind: 'vigil', name: 'The Vigil Sisters', where: 'Vigil Glade, south of Brackenford', level: 22 };
ACTS.cook = { kind: 'craft', station: 'range', skill: 'cooking', name: 'Cook (best recipe)', where: 'Highest-level recipe you have ingredients for in your bank', level: 1 };
ACTS.smelt = { kind: 'craft', station: 'furnace', skill: 'smithing', name: 'Smelt bars (best)', where: 'Highest bar you have ore for in your bank', level: 1, only: SMELTING };
Object.entries(STATIONS).forEach(([st, S]) => S.recipes.forEach((r) => (ACTS[`c_${st}_${r.out}`] = { kind: 'craft', station: st, skill: S.skill, recipe: r, name: `${st === 'range' ? 'Cook' : 'Make'} ${ITEMS[r.out].name.toLowerCase()}`, where: `${S.name} · uses items from your bank`, level: r.level })));

// Estimated gathering rate per hour of actual work (no walking or banking). Used by "best" auto, guides and simulations.
function gatherRate(type, toolTier) {
  const d = NODES[type], tool = toolTier !== undefined ? { tier: toolTier } : bestTool(d.tool);
  if (!tool) return { perHour: 0, xp: 0, value: 0 };
  const perHour = 3600 / (d.speed * TICK_MS / 1000) * gatherChance(d, tool) * (1 + bountifulChance(d.skill) + lampLit(d));
  const secVal = secondaryRolls(d).reduce((n, x) => n + x.p * ITEMS[x.id].value, 0);
  return { perHour, xp: perHour / (1 + bountifulChance(d.skill) + lampLit(d)) * d.xp, value: perHour * ITEMS[d.item].value + perHour * secVal };
}
const FOOD_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].heal).sort((a, b) => ITEMS[b].heal - ITEMS[a].heal);
const OFFLINE_CAP_MS = 8 * 3600 * 1000, OFFLINE_RATE = 0.4;

function startAuto(id) {
  const a = ACTS[id]; if (!a) return;
  if (a.kind === 'gather' && !a.best && lvl(a.skill) < a.level) { chat(`You need ${SKILL_INFO[a.skill].name} level ${a.level} for that.`, '#ff8a7a'); return; }
  if (a.kind === 'gather' && !bestTool(NODES[(a.types || bestTypes(a.skill, a.best))[0]].tool)) { chat(`You need ${toolName(NODES[(a.types || bestTypes(a.skill, a.best))[0]].tool)} in your pack first.`, '#ff8a7a'); return; }
  if (a.kind === 'craft' && a.recipe && lvl(a.skill) < a.recipe.level) { chat(`You need ${SKILL_INFO[a.skill].name} level ${a.recipe.level} for that.`, '#ff8a7a'); return; }
  player.action = null; player.combat = null; player.target = null; player.path = []; ui.reset();
  player.auto = { id, trip: null };
  chat(`Auto: ${a.name}. Tap anywhere on the map to take back control.`, '#8ad0ff');
  dirty.auto = true; ui.autoStarted();
}
const TOOL_NAMES = { axe: 'an axe', pick: 'a pickaxe', net: 'a fishing net', rod: 'a fishing rod (Pell sells them)', harpoon: 'a harpoon (smith one at the anvil)' };
function toolName(t) { return TOOL_NAMES[t] || 'the right tool'; }
function stopAuto(msg, color = '#8ad0ff') {
  if (!player.auto) return;
  player.auto = null; player.holdUntil = 0; dirty.auto = true;
  if (msg) chat(msg, color);
}
// Best node for a skill: unlocked, not dangerous, and you carry the tool. mode 'xp' or 'profit'.
function bestTypes(skill, mode = 'xp') {
  const ok = Object.entries(NODES).filter(([t, d]) => d.skill === skill && d.level <= lvl(skill) && !d.danger && bestTool(d.tool));
  if (!ok.length) return Object.entries(NODES).filter(([, d]) => d.skill === skill && d.level === 1).map(([t]) => t).slice(0, 1);
  const score = ([t]) => gatherRate(t)[mode === 'profit' ? 'value' : 'xp'];
  const top = Math.max(...ok.map(score));
  return ok.filter((e) => score(e) >= top * 0.999).map(([t]) => t);
}
function pathToAny(cands, exact) {
  if (!cands.length) return null;
  const goal = exact ? (x, y) => cands.some((c) => c.x === x && c.y === y) : (x, y) => cands.some((c) => adjacent(x, y, c.x, c.y));
  const p = findPath(player.x, player.y, goal); if (p === null) return null;
  const [ex, ey] = p.length ? p[p.length - 1] : [player.x, player.y];
  const ent = cands.find((c) => (exact ? c.x === ex && c.y === ey : adjacent(ex, ey, c.x, c.y)));
  return ent ? { path: p, ent } : null;
}
function autoGo(cands, exact) {
  const r = pathToAny(cands, exact); if (!r) return false;
  player.target = r.ent; player.path = r.path; return true;
}
const banks = () => objects.filter((o) => o.type === 'bank');
const bankObj = () => banks()[0];
const objOf = (type) => objects.find((o) => o.type === type);
function bankTrip(reason) { player.auto.trip = reason; autoGo(banks()); }

function hazardAt(x, y) { return hazards.some((h) => h.tiles.some(([hx, hy]) => hx === x && hy === y)); }
function dodge() {
  const c = player.combat;
  const safe = (x, y) => !hazardAt(x, y) && !monsterAt(x, y);
  const prefer = findPath(player.x, player.y, (x, y) => safe(x, y) && (!c || adjacent(x, y, c.x, c.y)), 200);
  const p = prefer && prefer.length <= 2 ? prefer : findPath(player.x, player.y, safe, 400);
  if (p && p.length) { player.path = p; player.holdUntil = Math.max(...hazards.map((h) => h.at)); }
}

// one decision per tick while auto is on
function autoTick() {
  const au = player.auto; if (!au || player.dead) return;
  const a = ACTS[au.id];
  if (hazardAt(player.x, player.y) && !player.path.length) { dodge(); return; }
  if (player.path.length || tick < (player.holdUntil || 0)) return;
  // defend yourself if something is biting
  const attacker = monsters.find((m) => !m.dead && m.target && adjacent(m.x, m.y, player.x, player.y));
  if (attacker && (!player.combat || player.combat.dead) && !(a.kind === 'vigil' && hexmotes().length)) { player.action = null; player.combat = attacker; player.target = attacker; return; }
  const food = FOOD_IDS.reduce((n, id) => n + invCount(id), 0);
  const bankFood = FOOD_IDS.reduce((n, id) => n + (player.bank[id] || 0), 0);
  if (player.combat && !player.combat.dead && !food && player.hp < maxHp() * 0.5) {
    player.combat = null; player.target = null; player.action = null;
    if (bankFood) { chat('Out of food. Retreating to the bank to restock.', '#ffb08a'); return bankTrip('food'); }
    stopAuto('Auto stopped: you\'re low on health and out of food.', '#ff8a7a'); moveTo(SPAWN.x, SPAWN.y); return;
  }
  if (a.kind === 'vigil' && player.combat && player.combat.type === 'isolde' && hexmotes().length) { player.combat = null; player.target = null; } // motes first
  if (player.target || player.action || (player.combat && !player.combat.dead)) return;

  if (a.kind === 'gather') {
    const types = a.best ? bestTypes(a.skill, a.best) : a.types;
    const d = NODES[types[0]];
    if (lvl(a.skill) < d.level) return stopAuto(`Auto stopped: you need ${SKILL_INFO[a.skill].name} level ${d.level}.`);
    if (!bestTool(d.tool)) return stopAuto(`Auto stopped: you need ${toolName(d.tool)}.`);
    au.status = `${d.name}, ${d.where}`;
    if (!freeSlots()) { au.status = 'Inventory full, walking to the bank'; return bankTrip('deposit'); }
    const have = (t) => invCount(NODES[t].item) + (player.bank[NODES[t].item] || 0);
    const order = types.slice().sort((x, y) => have(x) - have(y));
    // skip spots where a creature that would attack you, and outclasses you, roams (e.g. boars in the Thornwood)
    const safe = (n) => !monsters.some((m) => !m.dead && m.def.aggressive && m.def.level > combatLevel() + 5 && cheb(m.sx ?? m.x, m.sy ?? m.y, n.x, n.y) <= 6);
    const open = (n) => tick >= n.depletedUntil;
    let cands = nodes.filter((n) => n.type === order[0] && open(n) && safe(n));
    if (!cands.length) cands = nodes.filter((n) => types.includes(n.type) && open(n) && safe(n));
    if (!cands.length) cands = nodes.filter((n) => types.includes(n.type) && open(n));
    if (!cands.length) return; // wait for respawn
    if (!autoGo(cands)) return stopAuto('Auto stopped: can\'t reach that spot.');
    return;
  }
  if (a.kind === 'fight') {
    if (player.hp < maxHp() * 0.35 && !food) {
      if (bankFood) return bankTrip('food');
      stopAuto('Auto stopped: you\'re low on health and out of food.', '#ff8a7a'); moveTo(SPAWN.x, SPAWN.y); return;
    }
    const minFood = MONSTERS[a.monster].boss ? 8 : 1;
    if (food < minFood && bankFood && freeSlots()) return bankTrip('food');
    const loot = groundItems.filter((g) => g.loot && cheb(g.x, g.y, player.x, player.y) <= 8 && (freeSlots() || (ITEMS[g.id].stack && invCount(g.id))));
    if (loot.length && autoGo(loot, true)) return;
    if (!freeSlots()) return bankTrip('deposit');
    const foes = monsters.filter((m) => !m.dead && m.type === a.monster);
    if (!foes.length) return; // wait for respawn
    if (!autoGo(foes)) return;
    return;
  }
  if (a.kind === 'vigil') {
    // wake each sister in turn, fight her (hexmotes first), then open the reliquary; restock between vigils
    if (player.hp < maxHp() * 0.35 && !food) {
      if (bankFood) { vigilReset('You leave the glade to restock.'); return bankTrip('food'); }
      stopAuto('Auto stopped: you\'re low on health and out of food.', '#ff8a7a'); moveTo(SPAWN.x, SPAWN.y); return;
    }
    const v = vigilState(), fresh = !v.active && !Object.keys(v.slain).length;
    if (fresh && food < 6 && bankFood && freeSlots()) { au.status = 'Restocking food'; return bankTrip('food'); }
    if (fresh && freeSlots() < 3) { au.status = 'Banking loot'; return bankTrip('deposit'); }
    const loot = groundItems.filter((g) => g.loot && inGlade(g.x, g.y) && (freeSlots() || (ITEMS[g.id].stack && invCount(g.id))));
    if (loot.length && autoGo(loot, true)) return;
    const mote = hexmotes()[0], sis = vigilSister();
    if (mote) { au.status = 'Striking down a hexmote'; autoGo([mote]); return; }
    if (sis) { au.status = `Fighting ${sis.def.name}`; autoGo([sis]); return; }
    if (vigilDone()) { au.status = 'Opening the reliquary'; autoGo([reliquary()]); return; }
    const next = SISTERS.find((s) => !v.slain[s]); au.status = `Waking ${MONSTERS[next].name}`;
    if (!autoGo([shrineOf(next)])) stopAuto('Auto stopped: can\'t reach the glade.');
    return;
  }
  if (a.kind === 'craft') {
    const S = STATIONS[a.station];
    if (craftPick(a, false)) { au.status = `Working at the ${S.name.toLowerCase()}`; autoGo([objOf(a.station)]); return; }
    if (craftPick(a, true)) { au.status = 'Fetching materials from the bank'; return bankTrip('materials'); }
    const outs = (a.recipe ? [a.recipe] : craftList(a)).map((r) => r.out);
    if (!au.finalBank && outs.some((id) => invCount(id))) { au.finalBank = true; return bankTrip('deposit'); }
    const r = a.recipe;
    if (r && lvl(a.skill) < r.level) return stopAuto(`Auto stopped: you need ${SKILL_INFO[a.skill].name} level ${r.level}.`);
    if (r && r.quest && !questDone(r.quest)) return stopAuto(`Auto stopped: finish ${QUESTS[r.quest].name} to learn this.`);
    return stopAuto(`Auto stopped: not enough materials in your bank${r ? ` (needs ${Object.entries(r.needs).map(([id, n]) => `${n} ${ITEMS[id].name}`).join(' + ')})` : ''}. Everything you made is banked.`);
  }
}
const craftList = (a) => (a.recipe ? [a.recipe] : a.only || STATIONS[a.station].recipes);
// Highest-level recipe this activity can make from the pack (or pack + bank).
function craftPick(a, includeBank) {
  const have = (id) => invCount(id) + (includeBank ? player.bank[id] || 0 : 0);
  return craftList(a).slice().reverse().find((r) => lvl(a.skill) >= r.level && (!r.quest || questDone(r.quest)) && hasNeeds(r, have));
}
function smeltRecipe(includeBank) { return craftPick(ACTS.smelt, includeBank); }
const STATION_MODE = { range: 'cook', furnace: 'smelt', anvil: 'smith', bench: 'bench' };
// called when the character reaches an object during auto
function autoObj(o) {
  const au = player.auto, a = ACTS[au.id];
  if (o.type === 'bank') {
    const keep = (id) => ITEMS[id].tool || id === 'coins' || ITEMS[id].quest || ITEMS[id].open || ((a.kind === 'fight' || a.kind === 'gather' || a.kind === 'vigil') && ITEMS[id].heal && !(a.kind === 'gather' && invCount(id) > 4));
    [...new Set(player.inv.filter(Boolean).map((s) => s.id))].forEach((id) => { if (!keep(id)) deposit(id); });
    if (a.kind === 'gather') {
      for (const id of FOOD_IDS) { const n = Math.min(player.bank[id] || 0, 4 - FOOD_IDS.reduce((k, f) => k + invCount(f), 0)); if (n > 0) withdraw(id, n); }
    } else if (a.kind === 'fight' || a.kind === 'vigil') {
      const cap = a.kind === 'vigil' || MONSTERS[a.monster].boss ? 24 : 12;
      for (const id of FOOD_IDS) { const have = FOOD_IDS.reduce((k, f) => k + invCount(f), 0); const n = Math.min(player.bank[id] || 0, Math.min(cap - have, freeSlots() - 4)); if (n > 0) withdraw(id, n); }
    } else if (a.kind === 'craft') {
      const r = craftPick(a, true);
      if (r) {
        const ids = Object.keys(r.needs), slotsPer = ids.reduce((n, id) => n + (ITEMS[id].stack ? 0 : r.needs[id]), 0) || 1;
        const stackSlots = ids.filter((id) => ITEMS[id].stack && !invCount(id)).length;
        const sets = Math.max(0, Math.min(Math.floor((freeSlots() - stackSlots) / slotsPer), ...ids.map((id) => Math.floor(((player.bank[id] || 0) + invCount(id)) / r.needs[id]))));
        ids.forEach((id) => { const want = sets * r.needs[id] - invCount(id); if (want > 0) withdraw(id, want); });
      }
    }
    au.trip = null; chat('You bank your haul.', '#c8c0a8'); return true;
  }
  if (a.kind === 'craft' && o.type === a.station) {
    const r = craftPick(a, false); if (r) player.action = { type: 'craft', mode: STATION_MODE[a.station], r, left: 999, next: tick + 2 };
    return true;
  }
  return false;
}

// ---------- offline / background progress ----------
// Expected amounts are rounded randomly (2.3 gives 2, or 3 with 30% chance) so rare finds still happen offline.
const roundRandom = (x) => Math.floor(x) + (rnd() < x - Math.floor(x) ? 1 : 0);
function simulateAway(ms) {
  const au = player.auto; if (!au || ms < 30000) return null;
  ms = Math.min(ms, OFFLINE_CAP_MS);
  const a = ACTS[au.id], secs = ms / 1000 * OFFLINE_RATE, gains = { xp: {}, items: {}, used: {}, levels: {}, note: '' };
  const startLv = {}; SKILLS.forEach((s) => (startLv[s] = lvl(s)));
  const giveXp = (s, n) => { if (n > 0) { addXp(s, n, true); gains.xp[s] = (gains.xp[s] || 0) + n; } };
  const giveItem = (id, n) => { if (n > 0) { player.bank[id] = (player.bank[id] || 0) + n; gains.items[id] = (gains.items[id] || 0) + n; } };
  const take = (id, n) => { player.bank[id] -= n; if (!player.bank[id]) delete player.bank[id]; gains.used[id] = (gains.used[id] || 0) + n; };
  if (a.kind === 'gather') {
    const type = (a.best ? bestTypes(a.skill, a.best) : a.types)[0], d = NODES[type], tool = bestTool(d.tool);
    if (!tool || lvl(a.skill) < d.level) { gains.note = !tool ? `Nothing gathered: you need ${toolName(d.tool)}.` : `Nothing gathered: you need ${SKILL_INFO[a.skill].name} level ${d.level}.`; gains.ms = ms; return gains; }
    const attempts = secs / (d.speed * TICK_MS / 1000) * 0.85; // 15% lost to walking and banking
    const n = Math.floor(attempts * gatherChance(d, tool));
    giveItem(d.item, n + roundRandom(n * (bountifulChance(d.skill) + lampLit(d)))); giveXp(d.skill, n * d.xp);
    secondaryRolls(d).forEach((x) => giveItem(x.id, roundRandom(n * x.p)));
    gains.pet = rollPet(a.skill, n);
  } else if (a.kind === 'fight') {
    const md = MONSTERS[a.monster];
    if (md.boss) { gains.note = 'Bosses only fight while you are watching, so nothing was earned while away.'; gains.ms = ms; return gains; }
    const fake = { def: md, hp: md.hp }; const maxHit = maxHitNow();
    const dps = playerHitChance(fake) * (maxHit + 1) / 2 * (1 + (CRIT[weapon().family] || 0) * 0.5) * (1 - armourSoak(fake)) / (weaponSpeed() * TICK_MS / 1000);
    const risk = combatLevel() >= md.level ? 1 : 0.4;
    const kills = Math.floor(secs / (md.hp / dps + 4) * risk);
    const dmg = kills * md.hp; giveXp(player.style, dmg * 4); giveXp('vitality', dmg * 1.4);
    lootOdds('monster:' + a.monster).forEach((d) => giveItem(d.id, roundRandom(kills * d.avg)));
    player.kc[a.monster] = (player.kc[a.monster] || 0) + kills; bountyProgress('kill', a.monster, kills);
    gains.kills = kills; gains.pet = rollPet('combat', kills);
    if (risk < 1) gains.note = 'This creature outlevels you, so you fought carefully and slowly.';
  } else if (a.kind === 'vigil') {
    gains.note = 'Bosses only fight while you are watching, so nothing was earned while away.'; gains.ms = ms; return gains;
  } else if (a.kind === 'craft') {
    let budget = Math.floor(secs / ((a.station === 'anvil' || a.station === 'bench' ? 3 : 2) * TICK_MS / 1000));
    while (budget > 0) {
      const r = craftList(a).slice().reverse().find((x) => lvl(a.skill) >= x.level && hasNeeds(x, (id) => player.bank[id] || 0)); if (!r) break;
      const n = Math.min(budget, ...Object.entries(r.needs).map(([id, k]) => Math.floor(player.bank[id] / k)));
      Object.entries(r.needs).forEach(([id, k]) => take(id, n * k));
      const burnt = a.station === 'range' ? Math.round(n * burnChance(r)) : 0;
      giveItem(r.out, n - burnt); giveItem('burnt_fish', burnt); giveXp(a.skill, (n - burnt) * r.xp); budget -= n; gains.pet = gains.pet || rollPet(a.skill, n - burnt);
    }
    if (budget > 0) gains.note = 'Stopped early: ran out of materials in your bank.';
  }
  SKILLS.forEach((s) => { if (lvl(s) > startLv[s]) gains.levels[s] = lvl(s) - startLv[s]; });
  gains.logged = Object.keys(gains.items).filter((id) => logItem(id));
  gains.ms = ms; return gains;
}
// ---------- milestones & rank ----------
const msHelpers = { lvl: (s) => lvl(s), total: () => SKILLS.reduce((n, s) => n + lvl(s), 0), cb: () => combatLevel(), kills: () => Object.values(player.kc).reduce((n, k) => n + k, 0) };
function checkMilestones() {
  MILESTONES.forEach((m) => {
    if (player.achieved[m.id] || !m.test(player, msHelpers)) return;
    player.achieved[m.id] = Date.now(); if (m.coins) player.bank.coins = (player.bank.coins || 0) + m.coins;
    chat(`Milestone: ${m.name}! ${m.coins ? `+${m.coins} coins to your bank.` : ''}`, '#ffd34a'); banner(`Milestone: ${m.name}`); dirty.quests = true;
  });
}
function rankTitle() { const t = msHelpers.total(); let r = RANKS[0][1]; RANKS.forEach(([n, name]) => { if (t >= n) r = name; }); return r; }


// ---------- skill guides (data for the guide panel, docs and simulations) ----------
// Every unlock for a skill from level 1 to 50, with locked entries included so players can plan ahead.
function craftRate(r, station) { const secs = (station === 'anvil' || station === 'bench' ? 3 : 2) * TICK_MS / 1000; const ok = station === 'range' ? 1 - burnChance(r) : 1; return 3600 / secs * ok * r.xp; }
function combatXpRate(mtype) {
  const md = MONSTERS[mtype], fake = { def: md, hp: md.hp };
  const dps = playerHitChance(fake) * (maxHitNow() + 1) / 2 * (1 + (CRIT[weapon().family] || 0) * 0.5) * (1 - armourSoak(fake)) / (weaponSpeed() * TICK_MS / 1000);
  const killSecs = md.hp / dps + 4; return 3600 / killSecs * md.hp; // damage per hour
}
function skillGuide(skill) {
  const rows = [];
  Object.entries(NODES).filter(([, d]) => d.skill === skill).forEach(([t, d]) => {
    const rate = gatherRate(t, bestTool(d.tool) ? undefined : 1);
    rows.push({ level: d.level, kind: 'resource', name: d.name, detail: `${ITEMS[d.item].name}, ${d.xp} XP each · needs ${toolName(d.tool)}${d.sec && d.sec.length ? ` · also finds ${d.sec.map((x) => ITEMS[x.id].name.toLowerCase()).join(', ')}` : ''}`, where: d.where, danger: !!d.danger, xpHr: Math.round(rate.xp), valueHr: Math.round(rate.value), act: 'g_' + t });
  });
  Object.entries(STATIONS).filter(([, S]) => S.skill === skill).forEach(([st, S]) => S.recipes.forEach((r) => rows.push({ level: r.level, kind: 'recipe', name: ITEMS[r.out].name, detail: `${S.name}: ${Object.entries(r.needs).map(([id, n]) => `${n} ${ITEMS[id].name}`).join(' + ')} · ${r.xp} XP`, where: S.name, xpHr: Math.round(craftRate(r, st)), act: `c_${st}_${r.out}` })));
  Object.entries(ITEMS).forEach(([id, it]) => { if (it.req && it.req[skill] && !it.mastery) rows.push({ level: it.req[skill], kind: 'equipment', name: it.name, detail: it.tool ? `Tool tier ${it.tier}` : `${SLOT_NAMES[it.slot] || ''} · ${['acc', 'str', 'def'].filter((k) => it[k]).map((k) => `${{ acc: 'Acc', str: 'Str', def: 'Def' }[k]} +${it[k]}`).join(', ')}` }); });
  if (skill === 'attack') rows.push({ level: 38, kind: 'monster', name: 'Varkh, the Cinder-Thane', detail: 'Boss in the Cinder Crown, southern Embervale · light the brazier · dodge the burning ground · drops the Cinderforged set (Kindleburst)' });
  if (skill === 'attack') rows.push({ level: 22, kind: 'monster', name: 'The Vigil Sisters', detail: 'Boss run · three sisters, then the reliquary · drops three melee sets with set effects', act: 'vigil' });
  if (skill === 'attack') Object.entries(MONSTERS).filter(([m]) => MONSTER_WHERE[m]).forEach(([m, md]) => rows.push({ level: Math.max(1, md.level - 4), kind: 'monster', name: md.name, detail: `Combat level ${md.level}${md.boss ? ', boss' : ''} · ${MONSTER_WHERE[m] || ''}`, act: 'f_' + m }));
  if (skill === 'vitality') [10, 20, 30, 40, 50].forEach((l) => rows.push({ level: l, kind: 'health', name: `${l} max HP`, detail: 'Vitality is your maximum health.' }));
  (PERKS[skill] || []).forEach(([l, , name, desc]) => rows.push({ level: l, kind: 'perk', name, detail: desc }));
  const m = MASTERY[skill]; rows.push({ level: 50, kind: 'mastery', name: `Mastery: ${ITEMS[m.item].name}`, detail: `${ITEMS[m.item].ex} Title: "${m.title}".` });
  rows.sort((a, b) => a.level - b.level || a.kind.localeCompare(b.kind));
  return rows;
}
