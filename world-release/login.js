// Cellbound title and login screen (browser only). Shown when the game starts on a real host where accounts work
// (cloud save and/or the online world are set up in net.js ONLINE_CONFIG). One account does both: the same sign-in
// keeps your solo game in the cloud and lets you join the online world. Playing without an account still works.
// The screen appears once per browser tab session (sessionStorage), so a reload mid-game doesn't ask again.
'use strict';
const TITLE_KEY = 'mireholt_title';
const titleWanted = () => {
  if (typeof cloudOn !== 'function' && typeof onlineAvailable !== 'function') return false;
  const accounts = (typeof cloudOn === 'function' && cloudOn()) || (typeof onlineAvailable === 'function' && onlineAvailable() && !NET_DEV);
  if (!accounts || (typeof net !== 'undefined' && net.on)) return false;
  try { return !sessionStorage.getItem(TITLE_KEY); } catch (e) { return true; }
};
const title = { mode: 'in', msg: '', busy: false, typed: '', fresh: false }; // fresh: signed in on this screen, so the cloud save still needs a look

function titleDone(how) {
  try { sessionStorage.setItem(TITLE_KEY, how || '1'); } catch (e) { /* ignore */ }
  const el = $('title'); if (el) { el.classList.add('out'); setTimeout(() => el.remove(), 400); }
}
function titleEmail() { const st = typeof cloudState !== 'undefined' ? cloudState.get() : {}; return title.typed || st.email || ''; }

function renderTitle() {
  let el = $('title');
  if (el?.classList.contains('out')) { el.remove(); el = null; }
  if (!el) { el = document.createElement('div'); el.id = 'title'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Cellbound sign in'); document.body.appendChild(el); }
  const signed = !!auth.get(), online = typeof onlineAvailable === 'function' && onlineAvailable() && !!ONLINE_CONFIG.server;
  const email = titleEmail(), up = title.mode === 'up';
  let h = `<div class="tcard"><div class="tlogo">Cellbound</div><div class="tsub">A world of skills, quests and old secrets</div>`;
  if (title.msg) h += `<div class="tmsg">${title.msg}</div>`;
  if (signed && typeof cloud !== 'undefined' && cloud.recovery) {
    h += `<div class="tme">Choose a new password${email ? ` for <b>${esc(email)}</b>` : ''}</div>
      <input id="tNew" type="password" autocomplete="new-password" placeholder="New password (8+ characters)">
      <button class="gbtn pri tbig" id="tSet">Save password</button>`;
  } else if (signed) {
    h += `<div class="tme">Signed in${email ? ` as <b>${esc(email)}</b>` : ''}</div>
      <button class="gbtn pri tbig" id="tPlay">${online ? 'Play solo' : 'Play'}</button>
      ${online ? '<button class="gbtn pri tbig" id="tOnline">Play online</button>' : ''}
      <div class="tsmall">${online ? 'Solo keeps your own world and saves it to your account. Online puts you in the shared world with other players.' : 'Your game saves to your account, so you can carry on from any device.'}</div>
      <button class="gbtn tlink" id="tPassword">Set account password</button><button class="gbtn tlink" id="tOut">Sign out</button>`;
  } else {
    h += `<input id="tEmail" type="email" autocomplete="email" placeholder="Email" value="${esc(email)}">
      <input id="tPass" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" placeholder="Password${up ? ' (8+ characters)' : ''}">
      <button class="gbtn pri tbig" id="tGo">${up ? 'Create account' : 'Sign in'}</button>
      <div class="tlinks"><button class="gbtn tlink" id="tSwap">${up ? 'I have an account' : 'Create an account'}</button><button class="gbtn tlink" id="tLink">Email me a sign-in link</button>${up ? '' : '<button class="gbtn tlink" id="tForgot">Forgot password?</button>'}</div>
      <div class="tor"><span>or</span></div>
      <button class="gbtn tbig" id="tGuest">Play without an account</button>
      <div class="tsmall">Without an account your game is saved on this device only. You can sign in later from Settings.</div>`;
  }
  el.innerHTML = h + '</div>';
  if (signed && typeof cloud !== 'undefined' && cloud.recovery) {
    const setPw = async () => {
      const pw = $('tNew').value;
      if (pw.length < 8) { title.msg = 'Use a password of at least 8 characters.'; return renderTitle(); }
      $('tSet').disabled = true;
      const r = await cloudSetPassword(pw).catch(() => ({ error: 'Could not reach the server. Check your connection.' }));
      if (r.error) { title.msg = esc(r.error); return renderTitle(); }
      cloud.recovery = false; title.fresh = true; title.msg = 'Password saved. You can use it to sign in on any device.'; renderTitle();
    };
    $('tSet').onclick = setPw; $('tNew').onkeydown = (e) => { if (e.key === 'Enter') setPw(); };
    return;
  }
  if (signed) {
    $('tPlay').onclick = () => { titleDone('solo'); if (title.fresh && typeof cloudPull === 'function') cloudPull(); };
    if ($('tOnline')) $('tOnline').onclick = () => { titleDone('online'); goOnline(); };
    $('tPassword').onclick = () => { cloud.recovery = true; title.msg = ''; renderTitle(); };
    $('tOut').onclick = async () => { if (typeof cloudSignOut === 'function') await cloudSignOut().catch(() => {}); else auth.clear(); title.msg = 'Signed out. Your game on this device is kept.'; renderTitle(); };
    return;
  }
  const getEmail = () => $('tEmail').value.trim(), valid = () => /^\S+@\S+\.\S+$/.test(getEmail());
  $('tEmail').oninput = () => (title.typed = getEmail());
  $('tSwap').onclick = () => { title.mode = up ? 'in' : 'up'; title.msg = ''; renderTitle(); };
  $('tGuest').onclick = () => titleDone('guest');
  $('tLink').onclick = async () => {
    if (!valid()) { title.msg = 'Please enter a valid email address.'; return renderTitle(); }
    $('tLink').disabled = true;
    const ok = await (typeof cloudMagicLink === 'function' ? cloudMagicLink(getEmail()) : auth.sendLink(getEmail())).catch(() => false);
    title.msg = ok ? 'Check your email and open the link on this device.' : (typeof mailFailText === 'function' ? mailFailText() : 'That didn\'t work. Please try again in a minute.'); renderTitle();
  };
  if ($('tForgot')) $('tForgot').onclick = async () => {
    if (!valid()) { title.msg = 'Type your email above first, then tap "Forgot password?".'; return renderTitle(); }
    $('tForgot').disabled = true;
    const ok = await (typeof cloudRecover === 'function' ? cloudRecover(getEmail()) : Promise.resolve(false)).catch(() => false);
    title.msg = ok ? 'If there\'s an account for that email, we\'ve sent a link to set a new password. Open it on this device.' : mailFailText(); renderTitle();
  };
  const go = async () => {
    if (title.busy) return;
    if (!valid()) { title.msg = 'Please enter a valid email address.'; return renderTitle(); }
    const pw = $('tPass').value;
    if (pw.length < (up ? 8 : 1)) { title.msg = up ? 'Use a password of at least 8 characters.' : 'Please enter your password.'; return renderTitle(); }
    title.busy = true; $('tGo').disabled = true; $('tGo').textContent = up ? 'Creating…' : 'Signing in…';
    const r = await (up ? cloudSignUp(getEmail(), pw) : cloudSignIn(getEmail(), pw)).catch(() => ({ error: 'Could not reach the server. Check your connection.' }));
    title.busy = false;
    if (r.error) { title.msg = esc(r.error); return renderTitle(); }
    if (r.confirm) { title.mode = 'in'; title.msg = 'Nearly there: open the confirmation link we emailed you, then sign in here.'; return renderTitle(); }
    title.msg = ''; title.fresh = true; renderTitle(); // signed in: choose solo or online
  };
  $('tGo').onclick = go; $('tPass').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}

if (titleWanted()) renderTitle();
window.mireholtTitle = { shown: () => !!$('title'), done: titleDone };
