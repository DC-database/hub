(function () {
  'use strict';
  let authLoad, refs;
  async function connection() {
    if (refs) return refs;
    if (!window.firebase?.auth) {
      authLoad ||= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://www.gstatic.com/firebasejs/8.10.1/firebase-auth.js';
        script.onload = resolve;
        script.onerror = () => { authLoad = null; script.remove(); reject(new Error('Microsoft sign-in could not load.')); };
        document.head.append(script);
      });
      await authLoad;
    }
    const app = firebase.app('ibaChat');
    const auth = app.auth();
    if (auth.authStateReady) await auth.authStateReady();
    else await new Promise((resolve) => {
      const unsubscribe = auth.onAuthStateChanged(() => { unsubscribe(); resolve(); });
    });
    return refs = { auth, db: app.database() };
  }
  async function signIn() {
    const { auth } = await connection();
    const provider = new firebase.auth.OAuthProvider('microsoft.com');
    provider.setCustomParameters({ tenant: 'af5224e4-d7cd-4f1c-81b9-f5fd3656dd1a' });
    return (await auth.signInWithPopup(provider)).user;
  }
  async function canSearchAll() {
    try {
      const { auth, db } = await connection();
      const uid = auth.currentUser?.uid;
      return !!uid && (await db.ref('information_cross_site').child(uid).once('value')).val() === true;
    } catch (_) { return false; }
  }
  function signInError(error) {
    const code = String(error?.code || '');
    if (code === 'auth/unauthorized-domain') return 'Add port.iba.com.qa to IBAchat Authentication → Settings → Authorized domains.';
    if (code === 'auth/popup-blocked') return 'Allow sign-in popups for this site and try again.';
    if (code === 'auth/popup-closed-by-user') return 'The sign-in window closed. Try again.';
    if (code === 'auth/operation-not-allowed') return 'Enable Microsoft sign-in in IBAchat Authentication.';
    const hint = /AADSTS\d{5,8}/.exec(String(error?.message || ''))?.[0];
    return 'Microsoft sign-in failed' + (code ? ' (' + code + ')' : '') + (hint ? ' · ' + hint : '') + '.';
  }
  function superAdmin() {
    return !window.ibaTestAs && typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin();
  }
  async function openSettings() {
    if (!superAdmin() || document.getElementById('iba-info-access-dialog')) return;
    const dialog = document.createElement('dialog');
    dialog.id = 'iba-info-access-dialog';
    dialog.className = 'settings-card';
    dialog.style.cssText = 'width:min(540px,calc(100vw - 32px));max-height:80vh;overflow:auto;background:#122032;color:#edf6ff;padding:18px;border:1px solid #6196ad;border-radius:14px';
    dialog.innerHTML = '<h2>IBA Information — All sites</h2><p>Checked users can search across all sites. Unchecked users keep their current search access.</p><p data-status role="status"></p><div data-users></div><form><label>Verified Firebase user UID <input name="uid" autocomplete="off" required></label> <button type="submit">Grant access</button></form><button type="button" data-sign>Sign in with IBA Microsoft</button> <button type="button" data-close>Close</button>';
    document.body.append(dialog);
    const status = dialog.querySelector('[data-status]');
    const list = dialog.querySelector('[data-users]');
    const form = dialog.querySelector('form');
    const sign = dialog.querySelector('[data-sign]');
    form.hidden = true;
    for (const text of dialog.querySelectorAll('h2,p,label')) {
      text.style.setProperty('color', '#edf6ff', 'important');
    }
    status.style.setProperty('color', '#b9deef', 'important');
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    let grants, directory, ownUid;
    async function change(uid, allowed) {
      if (!superAdmin() || !/^[\w-]{1,128}$/.test(uid)) throw new Error('Enter the Firebase user UID.');
      await grants.child(uid).set(allowed ? true : null);
    }
    async function paint() {
      const { auth, db } = await connection();
      const uid = auth.currentUser?.uid;
      if (!uid) { status.textContent = 'Sign in with your IBA work account to manage access.'; return; }
      const admin = await db.ref('information_access_admin_uid').once('value').catch(() => null);
      if (admin?.val() !== uid) {
        list.replaceChildren(); form.hidden = true;
        status.textContent = 'Set information_access_admin_uid to your verified Microsoft Firebase UID in IBAchat Data.';
        return;
      }
      ownUid = uid;
      grants = db.ref('information_cross_site');
      const [saved, members] = await Promise.all([
        grants.once('value'),
        db.ref('voice_v1/members').once('value').catch(() => null)
      ]);
      directory = members?.val() || {};
      const enabled = saved.val() || {};
      list.replaceChildren();
      for (const person of [...new Set([...Object.keys(directory), ...Object.keys(enabled)])]) {
        if (person === ownUid) continue;
        const label = document.createElement('label');
        label.style.cssText = 'display:block;padding:6px 0;overflow-wrap:anywhere';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = enabled[person] === true;
        checkbox.onchange = async () => {
          checkbox.disabled = true;
          try { await change(person, checkbox.checked); status.textContent = 'Access updated.'; }
          catch (_) { checkbox.checked = !checkbox.checked; status.textContent = 'Access could not be saved.'; }
          finally { checkbox.disabled = false; }
        };
        label.append(checkbox, ' ' + (directory[person]?.name || person));
        list.append(label);
      }
      form.hidden = false;
      sign.hidden = true;
      status.textContent = 'Select a listed user or grant access using their verified Firebase UID.';
    }
    const fail = () => { status.textContent = 'Could not load the protected access settings.'; };
    sign.onclick = async () => {
      sign.disabled = true;
      status.textContent = 'Signing in with Microsoft…';
      try { await signIn(); }
      catch (error) { status.textContent = signInError(error); return; }
      finally { sign.disabled = false; }
      await paint().catch(fail);
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      try { await change(form.elements.uid.value.trim(), true); form.reset(); await paint(); }
      catch (error) { status.textContent = error.message || 'Access could not be saved.'; }
    };
    dialog.showModal();
    await paint().catch(fail);
  }
  window.ibaInformationAccess = { canSearchAll, openSettings, signIn, signInError };
})();
