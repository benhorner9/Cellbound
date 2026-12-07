// Cellbound cloud save: sign in with an email account and your single-player save follows you between devices.
// Browser only. Talks straight to Supabase (Auth + one row per player in public.saves, guarded by row-level security,
// see server/supabase/cloud_saves.sql). Only the *publishable* key is used here; the secret key never ships to browsers.
// A cloud save is the player's own single-player progress. It is never trusted as multiplayer wealth: joining the
// online world still follows the import rule (progress yes, items no).
'use strict';

const CLOUD = (() => { const c = window.MIREHOLT_CLOUD || ONLINE_CONFIG; return { url: (c.supabaseUrl || '').replace(/\/$/, ''), key: c.supabaseKey || '' }; })();
const CLOUD_KEY = 'mireholt_cloud'; // { syncedAt: cloud updated_at we last matched, pending: this device has unsynced changes, email }
const cloud = { status: 'off', msg: '', busy: false, timer: null, dirty: false, checked: false };
window.mireholtCloud = cloud; // for the smoke test and debugging
const cloudOn = () => !!(CLOUD.url && CLOUD.key) && !(typeof net !== 'undefined' && net.on) && !/claudeusercontent|claude\.ai|claude\.site/.test(location.hostname); // the claude.ai preview can't reach outside servers
const cloudState = { get() { try { return JSON.parse(localStorage.getItem(CLOUD_KEY)) || {}; } catch (e) { return {}; } }, set(p) { try { localStorage.setItem(CLOUD_KEY, JSON.stringify({ ...cloudState.get(), ...p })); } catch (e) { /* ignore */ } } };

// ---------- auth (REST, no library) ----------
const sbHeaders = (token) => ({ apikey: CLOUD.key, 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) });
function jwtSub(t) { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (e) { return null; } }
function keepSession(j) { auth.set({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 }); if (j.user && j.user.email) cloudState.set({ email: j.user.email }); }
let refreshingSession = null;
async function cloudToken() {
  const session = auth.get();
  if (!session) return null;
  if (session.exp - Date.now() >= 60000) return session.access;
  if (!session.refresh) { auth.clear(); return null; }
  if (refreshingSession?.key === session.refresh) return refreshingSession.promise;
  const refresh = async () => {
    const r = await fetch(`${CLOUD.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ refresh_token: session.refresh }) });
    if (auth.get()?.refresh !== session.refresh) return auth.get()?.access || null;
    if (!r.ok) {
      if (r.status === 400 || r.status === 401) { auth.clear(); return null; }
      throw new Error('Account service temporarily unavailable');
    }
    const updated = await r.json();
    if (auth.get()?.refresh === session.refresh) keepSession(updated);
    return auth.get()?.access || null;
  };
  const pending = { key: session.refresh, promise: refresh() };
  refreshingSession = pending;
  try { return await pending.promise; }
  finally { if (refreshingSession === pending) refreshingSession = null; }
}
async function cloudSignIn(email, password) {
  const r = await fetch(`${CLOUD.url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 429) return { error: 'Too many sign-in attempts. Wait a while before trying again.' };
  if (r.status >= 500) return { error: 'The account service is temporarily unavailable. Please try again shortly.' };
  if (!r.ok) return { error: /confirm/i.test(j.msg || j.error_description || j.message || '') ? 'Please open the confirmation link we emailed you first.' : 'That email and password don\'t match. If you first joined with an emailed sign-in link, your account has no password yet: tap "Forgot password?" to set one.' };
  keepSession(j); cloudState.set({ email }); return { ok: true };
}
async function cloudSignUp(email, password) {
  const r = await fetch(`${CLOUD.url}/auth/v1/signup?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ email, password }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { error: j.msg || j.error_description || j.message || 'Sign-up failed. Please try again in a minute.' };
  if (j.access_token) { keepSession(j); cloudState.set({ email }); return { ok: true }; }
  cloudState.set({ email }); return { confirm: true }; // email confirmation is on: the link brings them back signed in
}
async function cloudMagicLink(email) {
  const r = await fetch(`${CLOUD.url}/auth/v1/otp?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ email, create_user: true }) });
  if (r.ok) cloudState.set({ email }); cloud.mailStatus = r.status; return r.ok;
}
// What to tell the player when a sign-in or reset email could not be sent.
const mailFailText = () => (cloud.mailStatus === 429 ? 'Too many emails have been sent in the last hour. Please try again later, or sign in with your password.' : 'That didn\'t work. Please try again in a minute.');
// Sends a "set a new password" link. Supabase answers the same whether or not the account exists.
async function cloudRecover(email) {
  const r = await fetch(`${CLOUD.url}/auth/v1/recover?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { method: 'POST', headers: sbHeaders(), body: JSON.stringify({ email }) });
  cloud.mailStatus = r.status; return r.ok;
}
async function cloudSetPassword(password) {
  const t = await cloudToken(); if (!t) return { error: 'That link has expired. Please ask for a new one.' };
  const r = await fetch(`${CLOUD.url}/auth/v1/user`, { method: 'PUT', headers: sbHeaders(t), body: JSON.stringify({ password }) });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  return { error: j.msg || j.error_description || j.message || 'Could not set the password. Please try again.' };
}
async function cloudSignOut() {
  const t = auth.get(); if (t) fetch(`${CLOUD.url}/auth/v1/logout`, { method: 'POST', headers: sbHeaders(t.access) }).catch(() => {});
  auth.clear(); cloudState.set({ syncedAt: null, email: null }); cloud.status = 'out'; renderCloud();
}

// ---------- the save row ----------
async function cloudGet(fields = '*') {
  const t = await cloudToken(); if (!t) throw new Error('signed-out');
  const r = await fetch(`${CLOUD.url}/rest/v1/saves?select=${fields}&user_id=eq.${jwtSub(t)}`, { headers: sbHeaders(t) });
  if (r.status === 401) { auth.clear(); throw new Error('signed-out'); }
  if (!r.ok) throw new Error('http ' + r.status);
  return (await r.json())[0] || null;
}
async function cloudPut(data) {
  const t = await cloudToken(); if (!t) throw new Error('signed-out');
  const r = await fetch(`${CLOUD.url}/rest/v1/saves?on_conflict=user_id`, {
    method: 'POST', headers: { ...sbHeaders(t), prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ user_id: jwtSub(t), data, game_version: GAME_VERSION, device: deviceLabel() }),
  });
  if (!r.ok) throw new Error('http ' + r.status);
  return (await r.json())[0];
}
const deviceLabel = () => (/iPhone|Android.*Mobile/.test(navigator.userAgent) ? 'Phone' : /iPad|Android|Tablet/.test(navigator.userAgent) ? 'Tablet' : 'Computer');
const totalOf = (s) => (s && s.skills ? SKILLS.reduce((a, k) => a + levelForXp(s.skills[k] || 0), 0) : 0);
const localSave = () => { try { return JSON.parse(store.get(SAVE_KEY)); } catch (e) { return null; } };

// Push this device's save, unless another device saved since we last synced (then ask which to keep).
async function cloudPush(why) {
  if (!cloudOn() || cloud.busy || !auth.get()) return;
  cloud.busy = true;
  try {
    const st = cloudState.get(), head = await cloudGet('updated_at');
    if (head && st.syncedAt && head.updated_at !== st.syncedAt) { cloud.busy = false; return cloudPull(); }
    if (head && !st.syncedAt) { cloud.busy = false; return cloudPull(); }
    save(); const row = await cloudPut(localSave()); cloud.lastStr = (store.get(SAVE_KEY) || '').replace(/"savedAt":\d+,?/, '');
    cloudState.set({ syncedAt: row.updated_at, pending: false }); cloud.dirty = false; cloud.status = 'synced'; cloud.msg = '';
  } catch (e) { cloud.status = e.message === 'signed-out' ? 'out' : 'error'; cloud.msg = why === 'manual' ? 'Could not reach the cloud. Your game is still saved on this device.' : ''; }
  cloud.busy = false; renderCloud();
}
// Compare with the cloud: adopt it, push ours, or ask when both changed.
async function cloudPull() {
  if (!cloudOn() || cloud.busy || !auth.get()) return;
  cloud.busy = true; cloud.status = 'checking'; renderCloud();
  let row = null;
  try { row = await cloudGet(); } catch (e) { cloud.busy = false; cloud.status = e.message === 'signed-out' ? 'out' : 'error'; renderCloud(); return; }
  cloud.busy = false; cloud.checked = true;
  const st = cloudState.get();
  if (!row) return cloudPush(); // first device: upload
  if (row.updated_at === st.syncedAt) { cloud.status = 'synced'; renderCloud(); if (cloud.dirty || st.pending) { cloud.dirty = true; cloudPush(); } return; }
  // The cloud changed on another device. If this device has nothing new since the last sync, just take it.
  if (st.syncedAt && !cloud.dirty && !st.pending) return adoptCloud(row);
  chooseSave(row);
}
function adoptCloud(row) {
  const { save: s } = validateSave(row.data);
  if (!s) { cloud.status = 'error'; cloud.msg = 'The cloud save could not be read, so this device kept its own.'; renderCloud(); return; }
  backupSave(store.get(SAVE_KEY), 'before cloud save loaded');
  cloudState.set({ syncedAt: row.updated_at, pending: false });
  saveBlocked = true; store.set(SAVE_KEY, JSON.stringify(s)); location.reload();
}
function chooseSave(row) {
  const here = localSave(), there = row.data, when = new Date(row.updated_at);
  const body = document.createElement('div');
  const best = (s) => (s && s.skills ? SKILLS.reduce((a, k) => (levelForXp(s.skills[k] || 0) > levelForXp(s.skills[a] || 0) ? k : a)) : null);
  const card = (title, s, sub) => `<div class="card"><h4 style="margin:0 0 2px">${title}</h4><div class="qj">Total level <b>${totalOf(s)}</b>${best(s) ? ` · best skill ${SKILL_INFO[best(s)].name} ${levelForXp(s.skills[best(s)])}` : ''}</div><div class="qj">${sub}</div></div>`;
  body.innerHTML = `<div class="hint">You have played on another device since this one last synced. Which game do you want to keep? The other one is kept as a backup on this device (Settings, Restore backup).</div>
    ${card('Cloud save', there, `Saved ${when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${row.device ? ` on a ${esc(String(row.device).toLowerCase())}` : ''}`)}
    ${card('This device', here, 'The game you have open now')}
    <div class="btnrow"><button class="gbtn pri" id="cUseCloud">Use the cloud save</button><button class="gbtn" id="cKeepHere">Keep this device's</button></div>`;
  showModal('cloud', 'Which save?', body);
  $('cUseCloud').onclick = () => adoptCloud(row);
  $('cKeepHere').onclick = () => { closeModal(); cloudState.set({ syncedAt: row.updated_at }); cloud.dirty = true; cloudPush('manual'); };
  if (totalOf(there) < totalOf(here)) { $('cKeepHere').classList.add('pri'); $('cUseCloud').classList.remove('pri'); }
}

// ---------- sign-in panel and the Settings card ----------
function cloudPanel(msg, mode = 'in') {
  const body = document.createElement('div'), st = cloudState.get();
  body.innerHTML = `<div class="hint">${msg || (mode === 'up' ? 'Make an account so your game follows you to every device.' : 'Sign in and your game follows you between devices.')}</div>
    <input id="cEmail" type="email" autocomplete="email" placeholder="Email" value="${esc(cloud.typed || st.email || '')}" style="width:100%;padding:10px;margin:6px 0;font-size:16px">
    <input id="cPass" type="password" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}" placeholder="Password${mode === 'up' ? ' (8+ characters)' : ''}" style="width:100%;padding:10px;margin:6px 0;font-size:16px">
    <button class="gbtn pri" style="width:100%;margin-top:4px" id="cGo">${mode === 'up' ? 'Create account' : 'Sign in'}</button>
    <div class="btnrow" style="margin-top:6px"><button class="gbtn" id="cSwap">${mode === 'up' ? 'I have an account' : 'New here? Create an account'}</button><button class="gbtn" id="cLink">Email me a sign-in link</button></div>
    <div class="qj">Your game on this device is kept. The first time you sign in, it becomes your cloud save (or you choose, if the account already has one).</div>`;
  showModal('cloud', mode === 'up' ? 'Create an account' : 'Sign in', body);
  $('cEmail').oninput = () => (cloud.typed = $('cEmail').value.trim());
  const email = () => $('cEmail').value.trim(), ok = () => /^\S+@\S+\.\S+$/.test(email());
  $('cSwap').onclick = () => cloudPanel('', mode === 'up' ? 'in' : 'up');
  $('cLink').onclick = async () => { if (!ok()) return cloudPanel('Please enter a valid email address.', mode); $('cLink').disabled = true; const sent = await cloudMagicLink(email()).catch(() => false); cloudPanel(sent ? 'Check your email and open the link on this device.' : mailFailText(), mode); };
  const go = async () => {
    if (!ok()) return cloudPanel('Please enter a valid email address.', mode);
    const pw = $('cPass').value; if (pw.length < (mode === 'up' ? 8 : 1)) return cloudPanel(mode === 'up' ? 'Use a password of at least 8 characters.' : 'Please enter your password.', mode);
    $('cGo').disabled = true;
    const r = await (mode === 'up' ? cloudSignUp(email(), pw) : cloudSignIn(email(), pw)).catch(() => ({ error: 'Could not reach the server. Check your connection.' }));
    if (r.error) return cloudPanel(esc(r.error), mode);
    if (r.confirm) return cloudPanel('Nearly there: open the confirmation link we emailed you, on this device.', 'in');
    closeModal(); chat('Signed in. Your game now saves to the cloud.', '#8ad08a'); cloudPull();
  };
  $('cGo').onclick = go; $('cPass').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}
function renderCloud() {
  const el = document.getElementById('cloudBox'); if (!el) return;
  if (!cloudOn()) { el.innerHTML = ''; return; }
  const st = cloudState.get(), signed = !!auth.get();
  const line = !signed ? 'Sign in to play on more than one device.' : { checking: 'Checking the cloud…', synced: `Synced${st.syncedAt ? ' ' + new Date(st.syncedAt).toLocaleTimeString([], { timeStyle: 'short' }) : ''}${cloud.dirty ? ' · changes waiting' : ''}`, error: 'Offline right now. It will sync when it can.', out: 'Signed out.' }[cloud.status] || 'Ready';
  el.innerHTML = `<div class="sect">Account</div><div class="card"><h4 style="margin:0 0 2px">☁ Cloud save</h4><div class="qj">${signed && st.email ? `Signed in as <b>${esc(st.email)}</b><br>` : ''}${esc(line)}</div>${cloud.msg ? `<div class="qj" style="color:#e8a080">${esc(cloud.msg)}</div>` : ''}
    <div class="btnrow">${signed ? '<button class="gbtn pri" id="cSync">Sync now</button><button class="gbtn" id="cOut">Sign out</button>' : '<button class="gbtn pri" id="cIn">Sign in</button><button class="gbtn" id="cUp">Create account</button>'}</div></div>`;
  if (signed) { $('cSync').onclick = () => cloudPush('manual'); $('cOut').onclick = () => { cloudPush('manual').finally(cloudSignOut); }; }
  else { $('cIn').onclick = () => cloudPanel(); $('cUp').onclick = () => cloudPanel('', 'up'); }
}

// ---------- wiring ----------
(function cloudInit() {
  if (!cloudOn()) return;
  // Only a real change marks the save dirty (every save stamps savedAt, so that is ignored).
  const norm = (t) => (t ? t.replace(/"savedAt":\d+,?/, '') : t); cloud.lastStr = norm(store.get(SAVE_KEY));
  const _save = save; save = function () { const r = _save.apply(this, arguments); if (!saveBlocked) { const cur = norm(store.get(SAVE_KEY)); if (cur !== cloud.lastStr) { cloud.lastStr = cur; cloud.dirty = true; cloudState.set({ pending: true }); } } return r; };
  const _rs = renderSettings; renderSettings = function () { const r = _rs.apply(this, arguments); const host = document.getElementById('settings'); if (host && !document.getElementById('cloudBox')) { const sect = [...host.querySelectorAll('.sect')].find((s) => s.textContent === 'Save'); const box = document.createElement('div'); box.id = 'cloudBox'; if (sect) sect.before(box); else host.prepend(box); } renderCloud(); return r; };
  if (location.hash.includes('error_description')) { const h = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname + location.search); setTimeout(() => cloudPanel(esc(h.get('error_description') || 'That link has expired. Please sign in again.')), 600); }
  else if (/type=recovery/.test(location.hash) && auth.fromRedirect()) { cloud.recovery = true; try { sessionStorage.removeItem('mireholt_title'); } catch (e) { /* ignore */ } }
  else if (auth.fromRedirect()) { cloudState.set({ syncedAt: cloudState.get().syncedAt || null }); setTimeout(() => chat('Signed in. Your game now saves to the cloud.', '#8ad08a'), 800); }
  if (auth.get()) setTimeout(cloudPull, 1200);
  else setTimeout(() => { if (!localStorage.getItem('mireholt_cloud_hint')) { try { localStorage.setItem('mireholt_cloud_hint', '1'); } catch (e) { /* ignore */ } chat('Want to play on another device too? Sign in under Settings → Account.', '#8ad0ff'); } }, 4000);
  cloud.timer = setInterval(() => { if (cloud.dirty && auth.get() && cloud.checked) cloudPush(); }, 45000);
  document.addEventListener('visibilitychange', () => { if (!auth.get()) return; if (document.hidden) { if (cloud.dirty && cloud.checked) cloudPush(); } else cloudPull(); });
})();
