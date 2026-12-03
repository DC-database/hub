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
      const email = auth.currentUser?.email;
      if (!email) return false;
      const grant = await db.ref('information_access_by_person').orderByChild('email').equalTo(email).limitToFirst(1).once('value');
      return grant.exists();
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
    dialog.innerHTML = '<h2>IBA Information — All sites</h2><p>Tick a person to grant read-only search across all sites.</p><p data-status role="status"></p><div data-users></div><button type="button" data-sign>Sign in with IBA Microsoft</button> <button type="button" data-close>Close</button>';
    document.body.append(dialog);
    const status = dialog.querySelector('[data-status]');
    const list = dialog.querySelector('[data-users]');
    const sign = dialog.querySelector('[data-sign]');
    for (const text of dialog.querySelectorAll('h2,p')) text.style.setProperty('color', '#edf6ff', 'important');
    status.style.setProperty('color', '#b9deef', 'important');
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    async function paint() {
      const { auth, db } = await connection();
      const uid = auth.currentUser?.uid;
      if (!uid) { status.textContent = 'Sign in with your IBA work account to manage access.'; return; }
      const admin = await db.ref('information_access_admin_uid').once('value').catch(() => null);
      if (admin?.val() !== uid) {
        list.replaceChildren();
        status.textContent = 'Set information_access_admin_uid to your verified Microsoft Firebase UID in IBAchat Data.';
        return;
      }
      const grants = db.ref('information_access_by_person');
      if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(false);
      const roster = typeof getApproversDataSafe === 'function' ? getApproversDataSafe() : {};
      const saved = (await grants.once('value')).val() || {};
      list.replaceChildren();
      const people = Object.entries(roster || {}).filter(([, person]) => person?.Name)
        .sort(([, a], [, b]) => String(a.Name).localeCompare(String(b.Name)));
      for (const [key, person] of people) {
        const label = document.createElement('label');
        label.style.cssText = 'display:block;padding:6px 0;overflow-wrap:anywhere;color:#edf6ff';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        const email = String(person.Email || '').trim().toLowerCase();
        const isWorkEmail = /^[^\s@]+@iba\.com\.qa$/i.test(email);
        checkbox.checked = saved[key]?.email === email && isWorkEmail;
        checkbox.disabled = !isWorkEmail && !saved[key];
        checkbox.onchange = async () => {
          checkbox.disabled = true;
          try {
            await grants.child(key).set(checkbox.checked ? { email } : null);
            status.textContent = 'Access updated.';
          } catch (_) {
            checkbox.checked = !checkbox.checked;
            status.textContent = 'Access could not be saved.';
          } finally { checkbox.disabled = !isWorkEmail && !saved[key]; }
        };
        label.append(checkbox, ' ' + person.Name + (person.Position ? ' · ' + person.Position : '') + (!isWorkEmail ? ' · IBA email required' : ''));
        list.append(label);
      }
      sign.hidden = true;
      status.textContent = people.length ? 'Select people from the IBA roster.' : 'No users are available in the IBA roster.';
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
    dialog.showModal();
    await paint().catch(fail);
  }
  window.ibaInformationAccess = { canSearchAll, openSettings, signIn, signInError, connection };
})();
