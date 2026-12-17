/* IBA Manpower (HR) - Employees page (patch 560, martin 15-Dec-2026).
   HR keeps the employee list in the HR database (hr_employees/<code>): add, edit, import Employee.csv,
   and give each employee a 6-digit PIN for the employee phone page (me.html).
   PIN = a Firebase sign-in in the hr-rec-888f6 project (email <code>.v<N>@staff.iba-hr.app, never shown).
   The PIN is shown once; nobody can read it later. Reset PIN = a new sign-in (v+1); hr_login/<code>/uid
   points to the newest one, so the old PIN stops working (rules check that uid).
   hr_me/<code>/profile = what the employee sees about himself (written here); hr_me/<code>/jobs = iba-hr.js syncMe. */
(function () {
'use strict';
if (window.ibaHrEmp) return;
const API_KEY = 'AIzaSyDkaqAc4C43YCpiUFbAIkvPVxiFOCLlzys'; // web key of hr-rec-888f6 (public by design; the rules protect the data)
const H = () => window.ibaHr, X = () => (window.ibaHr && window.ibaHr._x) || null;
const EMP = 'hr_employees', LOGIN = 'hr_login', ME = 'hr_me';
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).replace(/ /g, ' ').trim().toLowerCase().replace(/\s+/g, ' ');
const clean = (v) => String(v == null ? '' : v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const displayCode = (code) => H().employeeCode(code);
const key = (code) => H().empKey(clean(code));
const meUrl = () => new URL('../manpower/', location.href.split('#')[0]).href; // p567: own folder, own app (never inside the invoice app)
function loginEmail(k, v) { return String(k).toLowerCase().replace(/[^a-z0-9_-]/g, '_') + '.v' + v + '@staff.iba-hr.app'; }
function profileOf(e) { return { code: e.code || '', name: e.name || '', designation: e.designation || '', site: e.site || '', type: e.type || '', group: e.group || '', at: Date.now() }; }

let st = { list: [], login: {}, q: '', f: 'all', sel: null, pin: null, imp: null, busy: false, loaded: false, err: '' };
let win = null;

function loadScript(src) {
  return new Promise((ok, no) => {
    if ([...document.scripts].some((s) => s.src === src)) return ok();
    const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Could not load ' + src)); document.head.appendChild(s);
  });
}
async function authApp() {
  if (!(window.firebase && firebase.auth)) await loadScript('https://www.gstatic.com/firebasejs/8.10.1/firebase-auth.js');
  return firebase.initializeApp(Object.assign({ apiKey: API_KEY }, H().CFG), 'hrPin' + Date.now());
}
function newPin() {
  const a = new Uint32Array(1); (window.crypto || window.msCrypto).getRandomValues(a);
  return String(100000 + (a[0] % 900000));
}
async function givePin(e) {
  if (!H().canEditEmployees()) throw new Error('Only HR can change employee records.');
  const db = X().hdb(), k = key(e.code);
  const cur = (await db.ref(LOGIN + '/' + k).once('value')).val() || {};
  const v = (Number(cur.v) || 0) + 1, pin = newPin();
  const app = await authApp();
  try {
    const cred = await app.auth().createUserWithEmailAndPassword(loginEmail(k, v), pin);
    const rec = { v, uid: cred.user.uid, at: Date.now(), by: X().myName() };
    await db.ref().update({ [LOGIN + '/' + k]: rec, [ME + '/' + k + '/profile']: profileOf(e) });
    st.login[k] = rec;
    try { await app.auth().signOut(); } catch (_) {}
  } catch (err) {
    const c = String((err && err.code) || '');
    if (/operation-not-allowed/.test(c)) throw new Error('Email/Password sign-in is not switched on in the HR Firebase project (Authentication > Sign-in method).');
    if (/network/.test(c)) throw new Error('No connection to Firebase. Try again.');
    throw err;
  } finally { try { await app.delete(); } catch (_) {} }
  // the employee's current jobs, so his page is not empty on day one
  try { await H().republishEmployeeSchedule(e.code); } catch (error) {
    X().toast('PIN created. Use Sync schedule to retry publishing transfers.');
    console.warn('[hr] initial schedule sync', error);
  }
  return pin;
}

function qatarEmployeeDay() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts();
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return values.year + '-' + values.month + '-' + values.day;
}
function vacationReturnDue(employee, date) {
  return !employee.removed && norm(employee.status) === 'vacation' &&
    /^\d{4}-\d{2}-\d{2}$/.test(employee.vacationReturn || '') && employee.vacationReturn <= date;
}
async function reconcileVacationReturns(db, roster, date = qatarEmployeeDay()) {
  const due = roster.filter(employee => vacationReturnDue(employee, date));
  const updated = [];
  for (const employee of due) {
    const now = Date.now(), by = X().myName();
    const ref = db.ref(EMP + '/' + key(employee.code));
    try {
      const result = await ref.transaction((current) => {
        if (current === null) return null;
        if (!vacationReturnDue(current, date)) return;
        return { ...current, status: 'WORKING', vacationReturnedAt: now, updatedAt: now, updatedBy: by };
      });
      if (result.committed && result.snapshot.val()?.vacationReturnedAt === now) {
        Object.assign(employee, result.snapshot.val());
        updated.push(employee);
      }
    } catch (error) { console.warn('[hr] vacation return could not be saved', error); }
  }
  if (updated.length) {
    X().dropEmployees();
    try { await db.ref('hr_meta/employees_v').set(Date.now()); } catch (error) { console.warn('[hr] employee cache version', error); }
    X().toast(updated.length === 1 ? updated[0].name + ' returned from vacation · Working' : updated.length + ' employees returned from vacation · Working');
  }
  return updated;
}
async function load(force) {
  if (st.loaded && !force) return;
  const db = X().hdb();
  const [a, b, assignments] = await Promise.all([db.ref(EMP).once('value'), db.ref(LOGIN).once('value').catch(() => null), H().loadAll()]);
  st.assignments = assignments;
  const list = []; st.gone = new Set();
  a.forEach((c) => { const e = c.val() || {}; if (e.removed) { st.gone.add(c.key); return; } list.push(Object.assign({ k: c.key }, e, { code: clean(e.code || c.key), name: clean(e.name), designation: clean(e.designation) })); });
  if (H().canEditEmployees()) await reconcileVacationReturns(db, list);
  st.list = list.sort((x, y) => x.name.localeCompare(y.name));
  st.login = (b && b.val()) || {};
  st.loaded = true;
}
async function saveOne(e, isNew) {
  if (!clean(e.code) || !clean(e.name)) throw new Error('Type the employee code and name.');
  const db = X().hdb(), k = key(e.code), ref = db.ref(EMP + '/' + k);
  const stored = isNew ? null : (await ref.once('value')).val();
  if (!H().canSaveEmployee(stored, isNew)) throw new Error('This employee record is read-only for Super Admin.');
  if (!isNew && (!stored || stored.removed)) throw new Error('This employee is no longer available.');
  if (isNew && [...st.list.map(x => x.code), ...st.gone || []].some(code => displayCode(code) === displayCode(e.code))) {
    throw new Error('Code ' + displayCode(e.code) + ' is already in the list.');
  }
  const status = clean(e.status).toUpperCase() || 'WORKING';
  const vacationStart = clean(e.vacationStart), vacationReturn = clean(e.vacationReturn);
  if (vacationStart || vacationReturn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vacationStart) || !/^\d{4}-\d{2}-\d{2}$/.test(vacationReturn) || vacationReturn <= vacationStart) {
      throw new Error('Enter both vacation dates. Expected return must be after the vacation start.');
    }
  } else if (status === 'VACATION' && (isNew || !st.list.some(x => key(x.code) === k && norm(x.status) === 'vacation'))) {
    throw new Error('Enter the vacation start and expected return dates.');
  }
  const rec = { vacationStart, vacationReturn, sn: clean(e.sn), direct: clean(e.direct).toUpperCase(), wages: clean(e.wages).toUpperCase(), code: clean(e.code), name: clean(e.name), designation: clean(e.designation), site: clean(e.site), type: clean(e.type), status,
    group: clean(e.group), phone: clean(e.phone), email: clean(e.email), updatedAt: Date.now(), updatedBy: X().myName() };
  if (isNew) {
    if (!H().canEditEmployees()) rec.testProfileOwner = X().myName();
    const result = await ref.transaction(current => current === null ? rec : undefined);
    if (!result.committed) throw new Error('Code ' + displayCode(e.code) + ' is already in the list.');
    X().dropEmployees();
    await db.ref('hr_meta/employees_v').set(Date.now());
    return rec;
  }
  const up = { 'hr_meta/employees_v': Date.now() };
  Object.entries(rec).forEach(([field, value]) => { up[EMP + '/' + k + '/' + field] = value; });
  if (st.login[k]) up[ME + '/' + k + '/profile'] = profileOf(rec);
  await db.ref().update(up);
  X().dropEmployees();
  return { ...stored, ...rec };
}
async function removeOne(e) {
  if (!H().canEditEmployees()) throw new Error('Only HR can change employee records.');
  const k = key(e.code);
  await X().hdb().ref().update({ [EMP + '/' + k + '/removed']: true, [EMP + '/' + k + '/updatedAt']: Date.now(), 'hr_meta/employees_v': Date.now() });
  X().dropEmployees();
}

// ---------------------------------------------------------------- CSV (Employee.csv from the HR system)
function parseEmployees(text) {
  const rows = X().splitCsv(text); const head = (rows.shift() || []).map(norm);
  const col = (...names) => head.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));
  const c = { sn: col('sn'), code: col('employee code', 'emp code', 'code'), name: col('employee name', 'name'), des: col('designation'), type: col('type of work'), dir: col('direct'),
    wage: col('type of wages'), site: col('project number', 'project', 'site'), status: col('work status', 'status'), group: col('remarks', 'group'), phone: col('mobile', 'phone'), email: col('email') };
  if (c.code < 0 || c.name < 0) throw new Error('The file needs the columns EMPLOYEE CODE and EMPLOYEE NAME.');
  const g = (r, i) => (i >= 0 ? clean(r[i]) : '');
  const out = [], seen = new Set();
  rows.forEach((r) => {
    const code = g(r, c.code), name = g(r, c.name); if (!code || !name || seen.has(key(code))) return; seen.add(key(code));
    const e = { sn: g(r, c.sn), code, name, designation: g(r, c.des), site: g(r, c.site), type: g(r, c.type).toUpperCase(), direct: g(r, c.dir).toUpperCase(), wages: g(r, c.wage).toUpperCase(), status: g(r, c.status).toUpperCase() || 'WORKING', group: g(r, c.group) };
    if (c.phone >= 0) e.phone = g(r, c.phone); if (c.email >= 0) e.email = g(r, c.email);
    out.push(e);
  });
  return out;
}
function importPlan(rows) {
  const have = new Map(st.list.map((e) => [key(e.code), e]));
  const F = ['sn', 'name', 'designation', 'site', 'type', 'direct', 'wages', 'status', 'group'];
  // p564 (martin): import ONLY ADDS new codes; people already in the list (or removed) are never changed - they update their own details
  const plan = { add: [], change: [], same: 0, have: 0, missing: 0, rows };
  rows.forEach((e) => { const k = key(e.code), o = have.get(k); if (!o && !(st.gone && st.gone.has(k))) plan.add.push(e); else { plan.have++; if (o && F.some((f) => clean(o[f]) !== clean(e[f]))) plan.change.push(e); else plan.same++; } });
  const inFile = new Set(rows.map((e) => key(e.code)));
  plan.missing = st.list.filter((e) => !inFile.has(key(e.code))).length;
  return plan;
}
async function applyImport(plan) {
  if (!H().canEditEmployees()) throw new Error('Only HR can change employee records.');
  const db = X().hdb(), me = X().myName(), now = Date.now(), up = {};
  const have = new Map(st.list.map((e) => [key(e.code), e]));
  plan.add.forEach((e) => {
    const k = key(e.code), o = have.get(k) || {};
    up[EMP + '/' + k] = Object.assign({}, o, e, { phone: e.phone || o.phone || '', email: e.email || o.email || '', updatedAt: now, updatedBy: me, k: null, removed: null });
    if (st.login[k]) up[ME + '/' + k + '/profile'] = profileOf(Object.assign({}, o, e));
  });
  const keys = Object.keys(up);
  for (let i = 0; i < keys.length; i += 150) { const part = {}; keys.slice(i, i + 150).forEach((k) => { part[k] = up[k]; }); await db.ref().update(part); }
  await db.ref('hr_meta/employees_v').set(now);
  X().dropEmployees();
}

// ---------------------------------------------------------------- page
function shown() {
  const q = norm(st.q);
  return st.list.filter((e) => {
    if (st.f === 'work' && /vacation/i.test(e.status)) return false;
    if (st.f === 'vac' && !/vacation/i.test(e.status)) return false;
    if (st.f === 'pin' && !st.login[key(e.code)]) return false;
    if (st.f === 'nopin' && st.login[key(e.code)]) return false;
    return !q || norm([e.sn, e.code, displayCode(e.code), e.name, e.designation, e.type, e.direct, e.wages, e.site, e.status, e.group].join(' ')).includes(q);
  });
}
function editHtml() {
  const e = st.sel; if (!e) return '';
  const isNew = !!e.isNew, k = key(e.code), lg = st.login[k], writable = H().canSaveEmployee(e, isNew), manage = H().canEditEmployees();
  const fld = (f, label, extra = '') => `<label class="iba-hr-f">${label}<input data-ef="${f}" value="${esc(f === 'code' && !isNew ? displayCode(e.code) : e[f] || '')}" ${extra} ${!writable && f !== 'code' ? 'readonly' : ''}></label>`;
  const sel = (f, label, opts) => `<label class="iba-hr-f">${label}<select data-ef="${f}" ${writable ? '' : 'disabled'}>${opts.map((o) => `<option${clean(e[f]).toUpperCase() === o ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`;
  const pin = st.pin && st.pin.k === k ? `<div class="iba-he-pin"><small>PIN for ${esc(e.name)} (shown only now)</small><b>${esc(st.pin.pin)}</b><span>Code <b>${esc(e.code)}</b> + this PIN on <b>${esc(meUrl().replace(/^https?:\/\//, ''))}</b></span>
      <div><button type="button" class="iba-hr-btn" data-pinwa>WhatsApp to ${esc(e.phone || 'employee')}</button><button type="button" class="iba-hr-btn" data-pinprint>Print slip</button><button type="button" class="iba-hr-btn ghost" data-pinok>Done</button></div></div>` : '';
  const currentSite = isNew ? '' : H().deploymentRows([e], st.assignments || [], qatarEmployeeDay())[0]?.currentSite;
  const subtitle = [displayCode(e.code), e.designation, isNew ? '' : 'Current site: ' + (currentSite || 'Unassigned')].filter(Boolean);
  const recent = isNew ? [] : (st.assignments || []).flatMap(request => {
    const match = Object.values(request.employees || {}).find(person => displayCode(person.code) === displayCode(e.code));
    return match ? [{ request, match }] : [];
  }).sort((a, b) => String(b.match.startDay || b.request.startDay).localeCompare(String(a.match.startDay || a.request.startDay)));
  return `<section class="iba-he-edit iba-he-employee-card">
    <div class="iba-hr-hd"><div><h3>${isNew ? (manage ? 'New employee' : 'New test employee') : esc(e.name)}</h3>
      ${subtitle.length ? `<p class="iba-hr-hint">${esc(subtitle.join(' · '))}</p>` : ''}</div>
      ${e.testProfileOwner ? '<span class="iba-hr-pill">Test profile</span>' : ''}
      ${!isNew ? `<span class="iba-hr-pill">${lg ? 'PIN given ' + esc(X().day(lg.at)) : 'No PIN yet'}</span>` : ''}</div>
    <div class="iba-he-editor-grid">
      <section aria-labelledby="he-identity"><h4 id="he-identity">Employee details</h4>
        <div class="iba-he-editor-fields">
          ${fld('code', 'Employee code', isNew ? '' : 'readonly')}${fld('sn', 'SN')}
          ${fld('name', 'Name')}${fld('designation', 'Designation')}
          ${fld('phone', 'Mobile (WhatsApp)', 'inputmode="tel" placeholder="974..."')}${fld('email', 'Email', 'type="email"')}
        </div>
      </section>
      <section aria-labelledby="he-assignment"><h4 id="he-assignment">Assignment</h4>
        <div class="iba-he-editor-fields">
          ${fld('site', 'Base site (project number)')}${fld('type', 'Type of work')}
          ${fld('direct', 'Direct / Indirect')}${fld('wages', 'Type of wages')}${fld('group', 'Remarks / Group name (CN)')}
        </div>
      </section>
      <section aria-labelledby="he-status"><h4 id="he-status">Work status</h4>
        <div class="iba-he-editor-fields">
          ${sel('status', 'Status', [...new Set(['WORKING', 'VACATION', clean(e.status).toUpperCase()].filter(Boolean))])}
          ${fld('vacationStart', 'Vacation start', 'type="date"')}${fld('vacationReturn', 'Expected return (first day working)', 'type="date"')}
        </div>
      </section>
    </div>
    ${isNew ? '' : `<details><summary>Recent deployment history</summary>
      ${recent.length ? `<ul>${recent.map(({request, match}) => `<li><b>${esc(request.reqNo)}</b> ·
        ${esc([request.toSite?.code,request.toSite?.name].filter(Boolean).join(' · '))} ·
        ${esc(X().day(match.startDay || request.startDay))} to ${esc(X().day(match.endDay || request.endDay))}
        · ${esc(request.cancelled ? 'Cancelled' : match.ended ? 'Ended early' : H().statusLine(request))}
        ${request.cancelled?.reason || match.ended?.reason ? `<br>${esc(request.cancelled?.reason || match.ended?.reason)}` : ''}
        </li>`).join('')}</ul>` : '<p>No recent deployments.</p>'}
    </details>`}
    ${pin}
    <div class="iba-hr-err" data-eerr>${esc(st.err)}</div>
    ${writable ? `<div class="iba-hr-ft">${!isNew && manage ? `<button type="button" class="iba-hr-btn rej" data-erm>Remove</button><button type="button" class="iba-hr-btn" data-esync title="Republish recent transfers for this employee">Sync schedule</button><button type="button" class="iba-hr-btn or" data-epin>${lg ? 'Reset PIN' : 'Give PIN'}</button>` : ''}<span style="flex:1"></span><button type="button" class="iba-hr-btn ghost" data-eclose>Cancel</button><button type="button" class="iba-hr-btn ok" data-esave>Save</button></div>` : '<div class="iba-hr-ft"><button type="button" class="iba-hr-btn ghost" data-eclose>Back to employees</button></div>'}</section>`;
}
function impHtml() {
  const p = st.imp; if (!p) return '';
  if (p.err) return `<section class="iba-he-edit"><b>Import</b><div class="iba-hr-err">${esc(p.err)}</div><div class="iba-hr-ft"><button type="button" class="iba-hr-btn ghost" data-impx>Close</button></div></section>`;
  const sample = (list) => list.slice(0, 6).map((e) => `<li><b>${esc(displayCode(e.code))}</b> ${esc(e.name)} <small>${esc(e.designation)}${e.site ? ' · ' + esc(e.site) : ''}</small></li>`).join('');
  return `<section class="iba-he-edit"><div class="iba-hr-hd" style="margin-bottom:8px"><h3>Import ${esc(p.file || 'CSV')}</h3><button type="button" class="iba-hr-x" data-impx aria-label="Close">×</button></div>
    <div class="iba-he-cnt"><div><b>${p.rows.length}</b><small>in the file</small></div><div><b class="t">${p.add.length}</b><small>new</small></div><div><b>${p.have}</b><small>already in the list (not changed)</small></div><div><b>${p.missing}</b><small>in the list, not in the file (kept)</small></div></div>
    ${p.add.length ? `<p class="iba-hr-hint">New, for example:</p><ul class="iba-he-ul">${sample(p.add)}</ul>` : ''}
    <p class="iba-hr-hint">Only new employee codes are added. People already in the list keep their details, mobile, email and PIN (${p.change.length} of them differ in the file). Nobody is deleted.</p>
    <div class="iba-hr-err" data-ierr></div>
    <div class="iba-hr-ft"><span style="flex:1"></span><button type="button" class="iba-hr-btn ghost" data-impx>Cancel</button><button type="button" class="iba-hr-btn ok" data-impok${p.add.length ? '' : ' disabled'}>Add ${p.add.length} new to the list</button></div></section>`;
}
function qrHtml() {
  return `<section class="iba-he-edit iba-he-qrbox"><div data-qr></div><div><h3>Employee app</h3><p class="iba-hr-hint">Employees scan this with the phone camera. It opens only the employee page (my pass and my schedule), never the invoice app. On the page: Add to Home screen.</p><code>${esc(meUrl())}</code>
    <div class="iba-hr-ft" style="justify-content:flex-start"><button type="button" class="iba-hr-btn" data-qrprint>Print QR</button><button type="button" class="iba-hr-btn ghost" data-qrx>Close</button></div></div></section>`;
}
function paint() {
  if (!win || !win.isConnected) return;
  const body = win.querySelector('[data-body]');
  const list = shown(), n = st.list.length, pins = Object.keys(st.login).length;
  const segs = [['all', 'All ' + n], ['work', 'Working'], ['vac', 'Vacation'], ['pin', 'PIN given ' + pins], ['nopin', 'No PIN']];
  const top = st.qr ? qrHtml() : st.imp ? impHtml() : editHtml();
  const today = qatarEmployeeDay();
  const rows = H().deploymentRows(list.slice(0, 300), st.assignments || [], today).map((e) => { const k = key(e.code), lg = st.login[k]; return `<tr data-ek="${esc(k)}"${st.sel && key(st.sel.code) === k ? ' class="on"' : ''}><td>${esc(e.sn || '')}</td><td>${esc(displayCode(e.code))}</td><td><b>${esc(e.name)}</b>${e.testProfileOwner ? ' <span class="iba-hr-pill">Test</span>' : ''}</td><td>${esc(e.designation)}</td><td>${esc(e.type || '')}</td><td>${esc(e.direct || '')}</td><td>${esc(e.wages || '')}</td><td>${esc(e.currentSite || 'Unassigned')}</td><td>${/vacation/i.test(e.status) ? '<span class="o">Vacation</span>' : esc(e.status || '')}</td><td>${esc(e.group || '')}</td><td>${lg ? '<span class="t">✓ ' + esc(X().day(lg.at)) + '</span>' : '<span class="m">—</span>'}</td></tr>`; }).join('');
  body.innerHTML = `${top}
    <div class="iba-he-tools"><input type="search" data-eq placeholder="Search code, name, designation, site or group" value="${esc(st.q)}" autocomplete="off"><div class="iba-hr-seg">${segs.map(([k, l]) => `<button type="button" data-ef2="${k}" aria-pressed="${st.f === k}">${esc(l)}</button>`).join('')}</div></div>
    ${!st.loaded ? '<p class="iba-hr-hint">Loading the employee list…</p>' : !n ? '<div class="iba-he-empty"><b>No employees yet</b><p class="iba-hr-hint">Press Import CSV and pick Employee.csv, or + Add one by one.</p></div>'
      : `<div class="iba-he-tw"><table class="iba-he-t"><thead><tr><th>SN</th><th>Employee code</th><th>Employee name</th><th>Designation</th><th>Type of work</th><th>Direct / Indirect</th><th>Type of wages</th><th>Current site</th><th>Work status</th><th>Remarks / Group name (CN)</th><th>PIN</th></tr></thead><tbody>${rows || '<tr><td colspan="11" class="m">Nothing found.</td></tr>'}</tbody></table></div>${list.length > 300 ? `<p class="iba-hr-hint">Showing 300 of ${list.length}. Search to narrow.</p>` : ''}`}`;
  if (st.qr && typeof QRCode === 'function') { const q = body.querySelector('[data-qr]'); try { new QRCode(q, { text: meUrl(), width: 168, height: 168, correctLevel: QRCode.CorrectLevel.M }); } catch (_) {} }
  const qi = body.querySelector('[data-eq]'); if (qi && st.focusQ) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); st.focusQ = false; }
}
function readEdit() { const o = Object.assign({}, st.sel); win.querySelectorAll('[data-ef]:not([readonly])').forEach((i) => { o[i.dataset.ef] = i.value; }); return o; }
function slipHtml(e, pin) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>PIN slip ${esc(e.code)}</title><style>body{font:14px Arial,sans-serif;margin:30px}.s{border:2px dashed #0b3a5b;border-radius:12px;padding:18px 22px;width:320px}h2{margin:0 0 4px;color:#0b3a5b}b.p{font-size:30px;letter-spacing:6px;display:block;margin:8px 0}small{color:#555}</style></head><body><div class="s"><h2>IBA Manpower</h2><small>Your sign-in for the employee page</small><p>${esc(e.name)}<br>Code: <b>${esc(e.code)}</b></p>PIN<b class="p">${esc(pin)}</b><small>Open ${esc(meUrl())}<br>Keep this PIN private. Lost it? Ask HR for a new one.</small></div><script>print()<\/script></body></html>`;
}
async function onClick(ev) {
  const b = ev.target.closest('button,tr[data-ek]'); if (!b || !win.contains(b)) return;
  const d = b.dataset;
  const err = (m) => { st.err = m || ''; const el = win.querySelector('[data-eerr],[data-ierr]'); if (el) el.textContent = st.err; };
  if (d.ek) { const e = st.list.find((x) => key(x.code) === d.ek); st.sel = e ? Object.assign({}, e) : null; st.imp = null; st.qr = false; st.err = ''; if (st.pin && st.pin.k !== d.ek) st.pin = null; paint(); win.scrollTop = 0; return; }
  if (d.ef2) { st.f = d.ef2; return paint(); }
  if (!H().canEditEmployees() && b.matches('[data-eimp],[data-erm],[data-esync],[data-epin],[data-impok]')) return;
  if (b.hasAttribute('data-eadd') && H().canSaveEmployee(null, true)) { st.sel = { isNew: true, status: 'WORKING' }; st.imp = null; st.qr = false; st.err = ''; return paint(); }
  if (b.hasAttribute('data-eimp')) return win.querySelector('[data-file]').click();
  if (b.hasAttribute('data-eqr')) { st.qr = true; st.sel = null; st.imp = null; return paint(); }
  if (b.hasAttribute('data-qrx') || b.hasAttribute('data-impx') || b.hasAttribute('data-eclose') || b.hasAttribute('data-pinok')) { st.qr = false; st.imp = null; if (!b.hasAttribute('data-pinok')) st.sel = null; st.pin = null; st.err = ''; return paint(); }
  if (b.hasAttribute('data-qrprint')) { const img = win.querySelector('[data-qr] img, [data-qr] canvas'); const src = img ? (img.tagName === 'CANVAS' ? img.toDataURL() : img.src) : ''; const w = window.open('', '_blank'); if (w) { w.document.write(`<!doctype html><title>Employee app QR</title><body style="font:16px Arial;text-align:center;margin-top:40px"><h2 style="color:#0b3a5b">IBA Manpower - employee page</h2><img src="${src}" width="260"><p>Scan with the phone camera, sign in with your employee code and PIN.</p><p style="color:#555">${esc(meUrl())}</p><script>setTimeout(print,300)<\/script>`); w.document.close(); } return; }
  if (b.hasAttribute('data-esave')) {
    if (!st.sel || !H().canSaveEmployee(st.sel, !!st.sel.isNew) || st.busy) return; st.busy = true; b.disabled = true; err('');
    try { const isNew = !!st.sel.isNew, rec = await saveOne(readEdit(), isNew); const k = key(rec.code); const i = st.list.findIndex((x) => key(x.code) === k); if (i >= 0) st.list[i] = Object.assign({ k }, rec); else st.list.push(Object.assign({ k }, rec)); st.list.sort((x, y) => x.name.localeCompare(y.name)); st.sel = Object.assign({}, rec); X().toast('Saved · ' + rec.name); paint(); }
    catch (e) { err(e.message || String(e)); } finally { st.busy = false; b.disabled = false; }
    return;
  }
  if (b.hasAttribute('data-erm')) {
    if (!confirm('Remove ' + (st.sel.name || st.sel.code) + ' from the employee list? Old requests keep the name.')) return;
    try { await removeOne(st.sel); st.list = st.list.filter((x) => key(x.code) !== key(st.sel.code)); st.sel = null; X().toast('Removed from the list'); paint(); } catch (e) { err(e.message || String(e)); }
    return;
  }
  if (b.hasAttribute('data-esync')) {
    if (st.busy || !st.sel || st.sel.isNew) return;
    st.busy = true; b.disabled = true; err('');
    try {
      const count = await H().republishEmployeeSchedule(st.sel.code);
      X().toast(count ? 'Employee schedule synced · ' + count + ' transfer(s)' : 'No recent non-test transfers found for this employee code.');
    } catch (error) { err('Schedule sync failed: ' + (error.message || String(error))); }
    finally { st.busy = false; b.disabled = false; }
    return;
  }
  if (b.hasAttribute('data-epin')) {
    const e = readEdit(), again = !!st.login[key(e.code)];
    if (again && !confirm('Give ' + (e.name || e.code) + ' a NEW PIN? The old PIN stops working.')) return;
    if (st.busy) return; st.busy = true; b.disabled = true; b.textContent = 'Making PIN…'; err('');
    try { const pin = await givePin(e); st.pin = { k: key(e.code), pin }; paint(); }
    catch (x) { err(x.message || String(x)); b.disabled = false; b.textContent = again ? 'Reset PIN' : 'Give PIN'; } finally { st.busy = false; }
    return;
  }
  if (b.hasAttribute('data-pinwa')) { const e = readEdit(), ph = clean(e.phone).replace(/[^0-9]/g, ''); const t = `IBA Manpower: your employee page is ${meUrl()} . Sign in with code ${e.code} and PIN ${st.pin.pin}. Keep the PIN private.`; window.open('https://wa.me/' + ph + '?text=' + encodeURIComponent(t), '_blank', 'noopener'); return; }
  if (b.hasAttribute('data-pinprint')) { const w = window.open('', '_blank'); if (w) { w.document.write(slipHtml(readEdit(), st.pin.pin)); w.document.close(); } return; }
  if (b.hasAttribute('data-impok')) {
    if (st.busy) return; st.busy = true; b.disabled = true; b.textContent = 'Saving…';
    try { await applyImport(st.imp); const n = st.imp.add.length; st.imp = null; await load(true); X().toast(n + ' new employees added'); paint(); }
    catch (e) { const el = win.querySelector('[data-ierr]'); if (el) el.textContent = e.message || String(e); b.disabled = false; b.textContent = 'Try again'; } finally { st.busy = false; }
  }
}
async function onFile(ev) {
  if (!H().canEditEmployees()) return;
  const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try {
    let text = await f.text();
    if (/�/.test(text)) text = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result || '')); r.readAsText(f, 'windows-1252'); }); // Employee.csv is latin-1
    const rows = parseEmployees(text);
    if (!rows.length) throw new Error('No employees found in the file.');
    st.imp = Object.assign(importPlan(rows), { file: f.name }); st.sel = null; st.qr = false;
  } catch (e) { st.imp = { err: e.message || String(e) }; }
  paint();
}
function style() {
  if (document.getElementById('iba-he-css')) return;
  const s = document.createElement('style'); s.id = 'iba-he-css';
  s.textContent = `
.iba-hr-win.iba-he-win{width:min(1100px,100%)}
.iba-he-win[role=region] > [data-body]{flex:1;min-height:0;overflow:auto}
.iba-he-win[role=region] .iba-he-tw{max-height:none;overflow:visible}
.iba-he-edit{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:14px 16px;margin-bottom:14px}
.iba-he-edit h3{margin:0;font-size:16px;color:#fff;-webkit-text-fill-color:#fff}
.iba-he-employee-card{width:100%;margin:0 0 14px;container:he-editor / inline-size}
.iba-he-employee-card .iba-hr-hd{justify-content:space-between;align-items:start;margin-bottom:10px}
.iba-he-employee-card .iba-hr-hint{margin:3px 0 0}
.iba-he-editor-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}
.iba-he-editor-grid>section{background:rgba(8,17,28,.68);border:1px solid #33455a;border-radius:9px;padding:14px;min-width:0}
.iba-he-editor-grid h4{margin:0 0 8px;padding:0}
.iba-he-editor-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.iba-he-editor-fields .iba-hr-f{display:grid;gap:4px;min-width:0;margin:0;padding:0;overflow-wrap:anywhere}
.iba-he-editor-fields .iba-hr-f:has([data-ef=name],[data-ef=designation],[data-ef=group],[data-ef=status]){grid-column:1/-1}
@layer iba-ui{
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .iba-he-employee-card [data-ef],
  html body #iba-hr-dim .iba-he-employee-card [data-ef]{
    width:100%!important;min-width:0!important;height:36px!important;min-height:0!important;
    margin:0!important;padding:4px 8px!important;color-scheme:dark;
    background:#0e1824!important;color:#edf3fa!important;-webkit-text-fill-color:#edf3fa!important
  }
}
.iba-he-employee-card .iba-hr-err:empty{display:none}
.iba-he-employee-card .iba-hr-ft{border-top:1px solid #33455a;padding-top:9px}
@container he-editor (max-width:760px){
  .iba-he-editor-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@container he-editor (max-width:500px){
  .iba-he-editor-grid{grid-template-columns:minmax(0,1fr)}
}

.iba-he-edit .iba-hr-ft{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.iba-he-tools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.iba-he-tools input{flex:1;min-width:220px;height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.3);color:#fff;-webkit-text-fill-color:#fff;font:14px Inter,sans-serif;outline:none}
.iba-he-tw{max-height:52vh;overflow:auto;border:1px solid rgba(255,255,255,.08);border-radius:12px}
.iba-he-t{width:100%;border-collapse:collapse;font-size:13px}
.iba-he-t th{position:sticky;top:0;background:#2a3238;text-align:left;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;padding:8px 10px}
.iba-he-t td{padding:7px 10px;border-top:0!important;border-bottom:0!important;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-he-t tbody tr{cursor:pointer}.iba-he-t tbody tr:hover td,.iba-he-t tr.on td{background:rgba(63,184,200,.1)}
.iba-he-t .t,.iba-he-cnt .t{color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}.iba-he-t .o,.iba-he-cnt .o{color:#F7A531;-webkit-text-fill-color:#F7A531}.iba-he-t .m{color:#6F7D86;-webkit-text-fill-color:#6F7D86}
.iba-he-pin{display:flex;flex-direction:column;gap:4px;background:rgba(247,165,49,.1);border:1px solid rgba(247,165,49,.45);border-radius:12px;padding:12px 14px;margin-top:12px}
.iba-he-pin small,.iba-he-pin span{color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;font-size:12px}
.iba-he-pin>b{font:800 32px/1.1 "Space Grotesk",Inter,sans-serif;letter-spacing:8px;color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-he-pin div{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.iba-he-cnt{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:6px 0 10px}
.iba-he-cnt div{background:rgba(0,0,0,.2);border-radius:10px;padding:8px 10px}.iba-he-cnt b{display:block;font:700 22px/1.1 "Space Grotesk",Inter,sans-serif;color:#fff;-webkit-text-fill-color:#fff}.iba-he-cnt small{font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-he-ul{margin:4px 0 8px 18px;padding:0;font-size:13px;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}.iba-he-ul small{color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-he-qrbox{display:flex;gap:18px;align-items:flex-start}.iba-he-qrbox [data-qr]{background:#fff;padding:10px;border-radius:10px;flex:none}.iba-he-qrbox code{display:block;font-size:12px;color:#3FB8C8;-webkit-text-fill-color:#3FB8C8;word-break:break-all;margin-top:6px}
.iba-he-empty{text-align:center;padding:40px 10px}.iba-he-empty b{font-size:16px;color:#fff;-webkit-text-fill-color:#fff}
`;
  document.head.appendChild(s);
}
async function open() {
  if (!H() || !X() || !H().canEmp()) return;
  style();
  st.sel = null; st.imp = null; st.qr = false; st.pin = null; st.err = '';
  win = X().openWin(`<div class="iba-hr-hd"><h2>Employees</h2><span class="iba-hr-pill">Manpower</span><span style="margin-left:auto"></span>
    <button type="button" class="iba-hr-btn" data-eqr title="QR code that opens the employee page">Employee app QR</button>${H().canEditEmployees() ? '<button type="button" class="iba-hr-btn" data-eimp>Import CSV</button><button type="button" class="iba-hr-btn ok" data-eadd>+ Add</button>' : H().canSaveEmployee(null, true) ? '<button type="button" class="iba-hr-btn ok" data-eadd>+ Add test employee</button>' : '<span class="iba-hr-pill">Read only</span>'}
    </div><input type="file" accept=".csv,text/csv" data-file hidden><div data-body></div>`, true, 'iba-he-win', 'Employees');
  win.addEventListener('click', onClick);
  win.addEventListener('input', (e) => { if (e.target.matches('[data-eq]')) { st.q = e.target.value; st.focusQ = true; paint(); } });
  win.querySelector('[data-file]').addEventListener('change', onFile);
  paint();
  try { await load(true); } catch (e) { X().toast('Could not load the employee list: ' + (e.message || e)); }
  paint();
}
window.ibaHrEmp = { open, parseEmployees, loginEmail, API_KEY };
})();
