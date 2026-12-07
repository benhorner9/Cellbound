// Cellbound online mode (Block 04). Loaded after game.js. Off unless the game is configured for online play
// or opened with ?server=... for development. When online, the server runs the game: this file sends what the player
// asks to do (intents) and copies the server's state into the local world so the normal renderer draws it.
// The device's offline save is never overwritten while playing online.
'use strict';

// Filled in when the hosted world exists. All three are public values (the Supabase *publishable* key, never the secret).
const ONLINE_CONFIG = { server: 'wss://mireholt-server.benhorner9.workers.dev/ws', supabaseUrl: 'https://evfjgxaxuadfynnkiggs.supabase.co', supabaseKey: 'sb_publishable_0IH7lvcgMUfFuOw6G_bvUA_gqOxvNrL' };
const PROTOCOL = 1;
const AUTH_KEY = 'mireholt_auth';
const qs = new URLSearchParams(location.search);
const NET_SERVER = (qs.get('dev') && qs.get('server')) || ONLINE_CONFIG.server;
const NET_DEV = qs.get('dev'); // development login name; the server refuses these in production

const net = { on: false, anim: null, ws: null, seq: 0, name: null, online: 0, others: [], lastSync: null, status: 'off', closedWhy: null, sent: 0 };
window.mireholtNet = net; // for the smoke test and debugging

// ---------- sign-in (Supabase magic link, REST; no library needed) ----------
const auth = {
  get() { try { return JSON.parse(localStorage.getItem(AUTH_KEY)); } catch (e) { return null; } },
  set(a) { try { localStorage.setItem(AUTH_KEY, JSON.stringify(a)); } catch (e) { /* ignore */ } },
  clear() { try { localStorage.removeItem(AUTH_KEY); } catch (e) { /* ignore */ } },
  // After the magic link, Supabase sends the player back with tokens in the address fragment.
  fromRedirect() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.get('access_token')) return null;
    const a = { access: h.get('access_token'), refresh: h.get('refresh_token'), exp: Date.now() + (+h.get('expires_in') || 3600) * 1000 };
    history.replaceState(null, '', location.pathname + location.search);
    auth.set(a); return a;
  },
  async sendLink(email) {
    const r = await fetch(`${ONLINE_CONFIG.supabaseUrl}/auth/v1/otp?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, {
      method: 'POST', headers: { apikey: ONLINE_CONFIG.supabaseKey, 'content-type': 'application/json' }, body: JSON.stringify({ email, create_user: true }),
    });
    return r.ok;
  },
  async token() {
    if (NET_DEV) return 'dev:' + NET_DEV;
    return cloudToken();
  },
};
// claude.ai previews can't open outside connections, so online play only shows on real hosting (or with ?server= for tests).
const onlineAvailable = () => !!NET_SERVER && (!!NET_DEV || !!ONLINE_CONFIG.supabaseUrl) && (!!qs.get('server') || !/claudeusercontent|claude\.ai|claude\.site/.test(location.hostname));

// ---------- connection ----------
function send(msg) { if (net.ws && net.ws.readyState === 1) { net.ws.send(JSON.stringify(msg)); net.sent++; } }
function intent(i) { send({ t: 'intent', seq: ++net.seq, i }); }
async function goOnline() {
  let token;
  try { token = await auth.token(); }
  catch { return signInPanel('The account service is temporarily unavailable. Please try again shortly.'); }
  if (!token) {
    if (typeof renderTitle === 'function') return renderTitle();
    return signInPanel();
  }
  enterOnlineMode();
  net.status = 'connecting'; renderNetStatus();
  const ws = (net.ws = new WebSocket(NET_SERVER));
  ws.onopen = () => send({ t: 'hello', v: PROTOCOL, token });
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } (m.t === 'batch' ? m.m : [m]).forEach(onMessage); };
  ws.onclose = (ev) => {
    net.status = 'closed'; net.closedWhy = net.closedWhy || ev.reason || 'connection lost'; renderNetStatus();
    chat(`Disconnected from the online world (${NET_ERRORS[net.closedWhy] || net.closedWhy}). Reload to play again.`, '#ff8a7a');
  };
}
const NET_ERRORS = { not_signed_in: 'please sign in again', old_client: 'the game was updated, please reload', signed_in_elsewhere: 'you signed in somewhere else', world_full: 'the world is full', too_slow: 'timed out' };
const NACK_TEXT = { name_taken: 'That name is taken.', bad_name: 'Names are 3 to 12 letters, numbers or single spaces, starting with a letter.', reserved_name: 'That name is reserved.', already_imported: 'This account has already brought its progress over.', chat_too_fast: 'You\'re talking too fast.', unreadable_save: 'The save on this device could not be read.' };

function onMessage(m) {
  switch (m.t) {
    case 'needCharacter': net.status = 'character'; characterPanel(m.canImport); break;
    case 'welcome': net.status = 'online'; net.name = m.name; net.online = m.online; closeModal(); chat(`Welcome to the online world, ${m.name}. ${m.online} adventurer${m.online === 1 ? '' : 's'} online.`, '#ffd34a'); renderNetStatus(); break;
    case 'imported': { const lv = Object.values(m.summary.levels).reduce((a, b) => a + b, 0); chat(`Your progress came with you: total level ${lv}, ${m.summary.logged} collection log entries.`, '#8ad08a'); break; }
    case 'state': applyState(m.s); break;
    case 'tick': applyTick(m); break;
    case 'players': net.others = m.list.map((p) => { const old = net.others.find((o) => o.name === p.name), same = old && old.anim && p.anim && old.anim.kind === p.anim.kind; return { ...p, px: old ? old.px : p.x, py: old ? old.py : p.y, animStart: same ? old.animStart : performance.now(), face: old ? old.face : 1 }; }); break;
    case 'chat': chat(m.text, m.color); break;
    case 'banner': banner(m.text); break;
    case 'rare': ui.rareDrop(m); break;
    case 'logged': ui.collection(); break;
    case 'say': ui.chat(`${m.from}: ${m.text}`, '#9ad0ff', 'say'); break;
    case 'ui': showServerUi(m.ui); break;
    case 'nack': if (NACK_TEXT[m.error]) { chat(NACK_TEXT[m.error], '#ff8a7a'); if (net.status === 'character') characterPanel(true, NACK_TEXT[m.error]); } break;
    case 'error': net.closedWhy = m.code; break;
  }
}

// ---------- server state into the local world ----------
const STATE_FIELDS = ['skills', 'inv', 'equip', 'bank', 'style', 'quests', 'qdata', 'kc', 'bounty', 'streak', 'bountiesDone', 'autoRetaliate', 'achieved', 'autoEat', 'mastery', 'collection', 'look', 'title', 'tut', 'buff', 'dots', 'pets', 'pet', 'trial', 'trialMedals', 'seen', 'autoLoot', 'vigil', 'vigils', 'deeds', 'lore', 'qfound', 'qrew', 'flags'];
function applyState(s) {
  // Chronicle entries the server just added get the same pop-up as offline play (not on the first full state).
  const fresh = net.loreSeen && s.lore ? Object.keys(s.lore).filter((id) => !(player.lore || {})[id]) : [];
  STATE_FIELDS.forEach((k) => { if (s[k] !== undefined) player[k] = s[k]; });
  if (s.lore) { if (net.loreSeen && fresh.length <= 3) fresh.forEach((id) => ui.lore && ui.lore(id)); net.loreSeen = true; }
  player.auto = s.auto ? { id: s.auto.id, trip: null } : null;
  net.lastSync = { style: player.style, autoRetaliate: player.autoRetaliate, autoEat: player.autoEat, autoLoot: player.autoLoot, look: JSON.stringify(player.look) };
  Object.keys(dirty).forEach((k) => (dirty[k] = true)); ui.bankChanged(); renderSettings();
}
const HAZARD_COLOUR = { poison: '90,220,80', fire: '255,140,40', crush: '140,200,80' };
// Walking is predicted: a tap starts the walk at once with the same pathfinding the server uses, and the server's
// ticks only correct it when they disagree (blocked, stunned, or a different route). Without this every tap waited
// for the next 600ms server tick plus the trip there and back before anything moved.
const pred = { tiles: null, end: null, seq: 0 };
function predictWalk(goal) {
  if (player.dead || !walkTo(goal)) { pred.tiles = null; return; }
  const route = [[player.x, player.y], ...player.path];
  pred.tiles = new Set(route.map(([x, y]) => x + ',' + y)); pred.seq = net.seq;
  const last = route[route.length - 1]; pred.end = last[0] + ',' + last[1];
}
function onPredictedRoute(m) {
  if (!pred.tiles) return false;
  // A tick the server built before it read the tap that started this walk says nothing about the new route.
  if (typeof m.ack === 'number' && m.ack < pred.seq) return true;
  const key = (x, y) => x + ',' + y;
  if (!pred.tiles.has(key(m.x, m.y)) || !m.path.every(([x, y]) => pred.tiles.has(key(x, y)))) return false;
  if (!m.path.length && key(m.x, m.y) !== pred.end) return false; // the server stopped short: trust it
  if (!m.path.length && !player.path.length) pred.tiles = null; // both arrived
  return true;
}
function applyTick(m) {
  tick = m.tick;
  // Once the server confirms the action, settle on its tile. A fractional
  // draw position with an empty path never advances and hides all tool poses.
  const pendingWalk = pred.tiles && typeof m.ack === 'number' && m.ack < pred.seq;
  const stopped = !m.path.length && !pendingWalk;
  if ((stopped && m.act) || !onPredictedRoute(m)) {
    pred.tiles = null;
    if (stopped || Math.abs(player.px - m.x) + Math.abs(player.py - m.y) > 3) { player.px = m.x; player.py = m.y; }
    player.x = m.x; player.y = m.y; player.path = m.path.map((p) => p.slice());
  }
  // Older world deployments report HP only. Only compare consecutive visible
  // samples; entering view, joining and disappearing are not damage events.
  const legacyHits = !Array.isArray(m.hits);
  if (legacyHits && net.previousHp !== undefined && m.hp < net.previousHp)
    splat(m.x, m.y, net.previousHp - m.hp, true, false);
  net.previousHp = m.hp;
  if (!legacyHits) {
    const receivedAt = performance.now();
    for (const hit of m.hits) splats.push({ ...hit, t: receivedAt });
  }
  const healthChanged = player.hp !== m.hp || net.maxHp !== m.maxHp;
  player.hp = m.hp;
  net.maxHp = m.maxHp;
  const nowP = performance.now(), previous = net.anim;
  net.anim = m.anim;
  if (m.act === 'gather' && m.anim && m.anim.at) {
    const [x, y] = m.anim.at;
    if (!previous || previous.kind !== m.anim.kind || !net.gatherNode ||
        net.gatherNode.x !== x || net.gatherNode.y !== y) {
      net.gatherNode = nodes.find(n => n.x === x && n.y === y);
      // Wind up on the first confirmed frame and let animation frames run
      // the stroke continuously through subsequent network snapshots.
      player.swing = nowP + (ANIMS[m.anim.kind]?.impact || 0) * m.anim.cycle;
    }
  } else {
    net.gatherNode = null;
    if (m.anim && m.anim.kind !== 'eat') player.swing = nowP - m.swingAge;
  }
  if (m.ateAge < 900) player.ateAt = nowP - m.ateAge;
  const seen = new Set();
  // Permanent creatures keep their index; summoned ones (the Vigil Sisters, hexmotes, crawlers) are rebuilt from the view.
  const base = net.base === undefined ? (net.base = monsters.filter((mo) => !mo.temp).length) : net.base, temps = {};
  m.view.monsters.forEach((v) => {
    if (legacyHits) {
      const old = net.previousMonsters?.get(v.i);
      if (old && old.type === v.type && v.hp < old.hp) splat(v.x, v.y, old.hp - v.hp, false, false);
    }
    let mo = monsters[v.i];
    if (v.i >= base) { mo = net.temps && net.temps[v.i]; if (!mo || mo.type !== v.type) { if (!MONSTERS[v.type]) return; mo = addMonster(v.type, v.x, v.y, true); monsters.pop(); } temps[v.i] = mo; }
    if (!mo) return; seen.add(v.i); if (mo.dead) { mo.px = v.x; mo.py = v.y; } if (v.hp < mo.hp) mo.hitAt = performance.now(); if (v.shot && v.shot !== mo.shotN) { mo.shotN = v.shot; mo.shotAt = performance.now(); } Object.assign(mo, { x: v.x, y: v.y, hp: v.hp, dead: false, guardUntil: v.guard ? tick + 2 : 0 });
  });
  net.previousMonsters = legacyHits ? new Map(m.view.monsters.map(v => [v.i, v])) : null;
  net.temps = temps; monsters.length = base; Object.keys(temps).map(Number).sort((a, b) => a - b).forEach((i) => monsters.push(temps[i]));
  monsters.forEach((mo, i) => { if (i < base && !seen.has(i) && !mo.dead && cheb(mo.x, mo.y, m.x, m.y) <= 15) { mo.dead = true; mo.diedAt = performance.now(); } });
  groundItems.length = 0; m.view.ground.forEach((g) => groundItems.push({ kind: 'ground', id: g.id, qty: g.qty, x: g.x, y: g.y, expires: Infinity }));
  hazards.length = 0; m.view.hazards.forEach((h) => hazards.push({ tiles: h.tiles, at: h.at, element: h.element, color: HAZARD_COLOUR[h.element] || '255,90,40', dmg: [0, 0] }));
  const dep = new Set(m.view.depleted.map(([x, y]) => x + ',' + y));
  nodes.forEach((n) => (n.depletedUntil = dep.has(n.x + ',' + n.y) ? tick + 2 : 0));
  if (healthChanged) dirty.skills = true;
}
// Settings and appearance are changed by game.js directly on `player`; send any change to the server.
function syncChoices() {
  const L = net.lastSync; if (!L || net.status !== 'online') return;
  if (player.style !== L.style) { intent({ type: 'style', style: player.style }); L.style = player.style; }
  ['autoRetaliate', 'autoEat', 'autoLoot'].forEach((k) => { if (player[k] !== L[k]) { intent({ type: 'toggle', key: k }); L[k] = player[k]; } });
  const look = JSON.stringify(player.look);
  if (look !== L.look) { const was = JSON.parse(L.look); Object.keys(player.look).forEach((k) => { if (player.look[k] !== was[k]) intent({ type: 'look', k, i: player.look[k] }); }); L.look = look; }
}

// ---------- panels the server opens ----------
function showServerUi(u) {
  if (!u) { if (['bank', 'shop', 'craft'].includes(openModal)) closeModal(); closeDialog(); return; }
  if (u.kind === 'dialog') dialog(u.who, u.text, u.opts.map((label, i) => [label, () => intent({ type: 'dialog', choice: i })]));
  else if (u.kind === 'bank') openBank();
  else if (u.kind === 'shop') openShop(u.shop);
  else if (u.kind === 'station') onlineStation(u.station);
}
function onlineStation(st) {
  const S = STATIONS[st], skill = S.skill;
  const recipes = S.recipes.filter((r) => r.level <= lvl(skill) + 10 || hasNeeds(r));
  openCraft(S.name, recipes, (r) => {
    const lv = lvl(skill) >= r.level, has = hasNeeds(r);
    return { ok: lv && has, text: `${lv ? '' : '🔒 '}Lvl ${r.level} ${SKILL_INFO[skill].name} · ${needsText(r.needs)} · ${r.xp} XP` };
  }, (r, n) => intent({ type: 'craft', recipe: S.recipes.indexOf(r), n: Math.min(n, 999) }));
}

// ---------- switching the page into online mode ----------
function enterOnlineMode() {
  if (net.on) return; net.on = true;
  saveBlocked = true; // the offline save on this device stays exactly as it was
  gameTick = () => syncChoices(); // the server ticks the world; locally we only interpolate and draw
  simulateAway = () => null; showAway = () => {};
  moveTo = (x, y) => {
    intent({ type: 'move', x, y }); closeDialog();
    predictWalk((ax, ay) => ax === x && ay === y); if (!pred.tiles) predictWalk((ax, ay) => cheb(ax, ay, x, y) <= 1);
  };
  targetEntity = (e) => {
    intent({ type: 'act', x: e.x, y: e.y });
    if (e.kind === 'ground') predictWalk((x, y) => x === e.x && y === e.y);
    else predictWalk((x, y) => adjacent(x, y, e.x, e.y));
    return true;
  };
  eat = (i) => i >= 0 && intent({ type: 'eat', slot: i });
  equipItem = (i) => intent({ type: 'equip', slot: i });
  unequip = (slot) => intent({ type: 'unequip', slot });
  dropItem = (i) => intent({ type: 'drop', slot: i });
  openCasket = (i) => intent({ type: 'casket', slot: i });
  openClueCasket = (i) => intent({ type: 'clueCasket', slot: i });
  readClue = () => { const C = player.deeds && player.deeds.clue; if (!C) { intent({ type: 'clue' }); return null; } return { hint: C.steps[C.i].hint, step: C.i + 1, of: C.steps.length }; };
  claimArea = (area, tier) => intent({ type: 'area', area, tier });
  deposit = (id, n) => intent(n ? { type: 'deposit', id, n } : { type: 'deposit', id });
  withdraw = (id, n) => intent({ type: 'withdraw', id, n: Math.max(1, Math.floor(n)) });
  buy = (id) => intent({ type: 'buy', id });
  sell = (i) => intent({ type: 'sell', slot: i });
  startAuto = (id) => intent({ type: 'auto', id });
  stopAuto = () => intent({ type: 'autoStop' });
  claimMastery = (skill) => intent({ type: 'mastery', skill });
  skipTutorial = () => intent({ type: 'skipGuide' });
  restartTutorial = () => intent({ type: 'replayGuide' });
  travel = (id) => intent({ type: 'travel', id });
  beginTrial = () => intent({ type: 'trial', go: true });
  cancelTrial = () => intent({ type: 'trial', go: false });
  setPet = (id) => intent({ type: 'pet', id: id || null });
  chatBox();
}
function chatBox() {
  const f = document.createElement('form'); f.id = 'chatSay';
  f.innerHTML = '<input id="sayText" maxlength="120" autocomplete="off" placeholder="Say something to nearby players…" aria-label="Chat message"><button>Say</button>';

  f.onsubmit = (e) => { e.preventDefault(); const v = $('sayText').value.trim(); if (v) intent({ type: 'chat', text: v }); $('sayText').value = ''; $('sayText').blur(); };
  $('chatwrap').appendChild(f);
}

// ---------- other players ----------
function drawOthers(list, vis, ox, oy, t) {
  if (!net.on) return;
  net.others.forEach((o) => {
    o.px += (o.x - o.px) * 0.2; o.py += (o.y - o.py) * 0.2;
    if (o.dead || !vis(o.x, o.y)) return;
    list.push([o.py + 0.25, () => {
      const X = o.px * TILE - ox, Y = o.py * TILE - oy, moving = Math.abs(o.x - o.px) + Math.abs(o.y - o.py) > 0.05;
      if (o.anim && o.anim.at && o.anim.at[0] !== o.x) o.face = o.anim.at[0] < o.x ? -1 : 1; else if (moving && Math.abs(o.x - o.px) > 0.05) o.face = o.x < o.px ? -1 : 1;
      const pose = o.anim && !moving ? poseFor(o.anim, t, o.animStart) : idlePose(t, moving);
      if (!o.anim && o.weapon) { pose.tool = 'weapon'; pose.arm = Math.max(pose.arm, 0.5); pose.bend = 0.9; pose.family = ITEMS[o.weapon] && ITEMS[o.weapon].family; }
      const ti = o.anim && o.anim.tool && ITEMS[o.anim.tool];
      drawPosed(ctx, X, Y, { pose, kind: o.anim ? o.anim.kind : null, face: o.face, t, ...gearLook({ body: o.body, ...(o.gear || {}) }, o.look), hair: LOOKS.hair[o.look.hair], skin: LOOKS.skin[o.look.skin],
        weaponColor: o.weapon && ITEMS[o.weapon] ? ITEMS[o.weapon].c : null, family: pose.family, toolColor: ti ? ti.c : null, target: o.anim && o.anim.at ? { x: o.anim.at[0] * TILE - ox + 16, y: o.anim.at[1] * TILE - oy + 18 } : null });
      if (o.pet && PETS[o.pet]) drawPet(ctx, o.pet, X - 22 * (o.face || 1), Y + 8, t, o.face || 1, moving);
      ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = '#e8f4ff';
      const label = `${o.name} (lvl ${o.cb})`; ctx.strokeText(label, X + 16, Y - 16); ctx.fillText(label, X + 16, Y - 16);
    }]);
  });
}

// ---------- screens ----------
function signInPanel(msg) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="hint">${msg || 'Sign in with your email. We\'ll send you a link; open it on this device to start playing online.'}</div>
    <input id="netEmail" type="email" autocomplete="email" placeholder="you@example.com" style="width:100%;padding:10px;margin:8px 0;font-size:16px">
    <button class="wide on" id="netSend">Email me a sign-in link</button>
    <div class="qj">Your offline game on this device is kept as it is.</div>`;
  showModal('online', 'Play online', body);
  $('netSend').onclick = async () => {
    const email = $('netEmail').value.trim(); if (!/^\S+@\S+\.\S+$/.test(email)) return signInPanel('Please enter a valid email address.');
    $('netSend').disabled = true;
    const ok = await auth.sendLink(email).catch(() => false);
    signInPanel(ok ? 'Check your email and open the link on this device.' : 'That didn\'t work. Please try again in a minute.');
  };
}
function characterPanel(canImport, msg) {
  const body = document.createElement('div'), hasLocal = !!store.get(SAVE_KEY);
  body.innerHTML = `<div class="hint">${msg || 'Choose a name for your online adventurer.'}</div>
    <input id="netName" maxlength="12" autocomplete="off" placeholder="Name" style="width:100%;padding:10px;margin:8px 0;font-size:16px">
    <button class="wide on" id="netNew">Start fresh</button>
    ${canImport && hasLocal ? `<button class="wide" id="netImport">Bring my progress from this device</button>
    <div class="qj">Skills, quests, kill counts and your collection log come with you. Items and coins stay in your offline game, because saves on a device can be edited.</div>` : ''}`;
  showModal('online', 'Your online character', body);
  $('netNew').onclick = () => send({ t: 'create', name: $('netName').value.trim() });
  if ($('netImport')) $('netImport').onclick = () => { let s = null; try { s = JSON.parse(store.get(SAVE_KEY)); } catch (e) { s = null; } send({ t: 'import', name: $('netName').value.trim(), save: s }); };
}
function renderNetStatus() {
  let el = $('netStatus');
  if (!el) { const s = $('settings'); if (!s) return; el = document.createElement('div'); el.id = 'netStatus'; s.prepend(el); }
  if (!onlineAvailable()) { el.innerHTML = ''; return; }
  el.innerHTML = net.on
    ? `<h3>Online</h3><div class="qj">${net.status === 'online' ? `Playing as <b>${esc(net.name)}</b>` : net.status === 'closed' ? 'Disconnected' : 'Connecting…'}</div><button class="wide" id="netLeave">Back to offline play</button>`
    : '<h3>Online (preview)</h3><button class="wide on" id="netGo">Play online</button><div class="qj">Your offline game on this device stays as it is.</div>';
  if ($('netGo')) $('netGo').onclick = goOnline;
  if ($('netLeave')) $('netLeave').onclick = () => { if (net.ws) net.ws.close(1000, 'left'); location.href = location.pathname + (NET_DEV ? location.search.replace(/[?&]online=1/, '') : ''); };
}
const baseRenderSettings = renderSettings;
renderSettings = () => { baseRenderSettings(); renderNetStatus(); };
renderNetStatus();

// Start straight away when a development login asks for it. A sign-in link brings you to the title screen, where you pick solo or online.
if (onlineAvailable() && NET_DEV && qs.get('online') === '1') goOnline();
