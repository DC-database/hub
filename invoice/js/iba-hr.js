/* ==========================================================================
   js/iba-hr.js — 18.0.0 patch 524 (martin approved the plan + sample, 14-Dec-2026)
   HR manpower transfer requests (the paper "Manpower Transfer Request Form").
   Own Firebase project hr-rec-888f6: nothing is written to the invoice databases.

   Part 1 (this patch): entry, signing, print.
     HR picks the site the people leave (Present Site) and the site they go to,
     the employees (hr_employees, uploaded later; typing them by hand works too),
     ONE task, transfer start + completion date (duration = days between, like the
     paper: 1-Dec to 5-Dec = 4), Requested by, reminder choice, comments.
     Signing order as on the paper: COO -> Managing Director -> HR Manager.
     Each signer can approve on screen (ESN "H-..."), or HR ticks "Signed on paper"
     (martin: the Managing Director signs on paper for now). Reject = note back to HR.
     After the last signature the request is Active.
   Part 2 (later): reminders the day before completion (email automatic, WhatsApp by HR).
   Part 3 (later): schedule viewer, extend / end early, next schedule, employee PIN view.

   Data
     hr_requests/{pushId}: reqNo, fromSite {code,name}, toSite {code,name}, task,
       startDay/endDay "YYYY-MM-DD", days, employees {key: {code,name,designation}},
       requestedBy, requestedTitle, presentManpower, notify {via, daysBefore}, comments,
       signers {coo, md, hrm}, signs {coo|md|hrm: {by, at, how: screen|paper, esn, tickedBy}},
       status (For COO | For MD | For HR Manager | Active | Rejected), attention,
       queueKey "<name>|Waiting" | "<creator>|Rejected" | "" (closed / active),
       decision {by, at, note}, createdBy, createdAt, updatedAt.
     hr_meta/reqNo (counter), hr_meta/employees_v, hr_esn/{base} (write-once), hr_employees/{code}.
   Reads: only queueKey = "me|Waiting" and createdBy = me (both indexed, a few KB).
   ========================================================================== */
(function () {
'use strict';
if (window.ibaHr) return;
const VERSION = '18.0.0-p534';

// hr-rec-888f6 (Realtime Database; checked 14-Dec-2026: default us-central1 URL answers "Permission denied" = it exists)
const CFG = {
  authDomain: 'hr-rec-888f6.firebaseapp.com',
  databaseURL: 'https://hr-rec-888f6-default-rtdb.firebaseio.com',
  projectId: 'hr-rec-888f6'
};
const ROOT = 'hr_requests', EMP = 'hr_employees', META = 'hr_meta', ESN_ROOT = 'hr_esn';
const LOGO = 'https://raw.githubusercontent.com/DC-database/hub/refs/heads/main/logo%20(1).png';
const SITE_URL = 'https://raw.githubusercontent.com/DC-database/Hub/main/Site.csv';
// p804: the HR Manager = the Finance Manager (any position with "Finance ... Manager")
const HRM_PICK = /\bfinance\b.*\bmanager\b/i;
// Signing order (p800: COO, Managing Director, then the HR Manager approves the deployment)
const STEPS = [
  { k: 'coo', st: 'For COO', label: 'COO', rx: /\b(coo|chief operating officer|chief operations officer)\b/i },
  { k: 'md', st: 'For MD', label: 'Managing Director', rx: /managing director|\bceo\b|chief executive/i },
  // p800 (martin 2-Jan-2027): COO approves in the app -> MD signs on paper (HR ticks it) unless the COO waived it -> the HR Manager
  // (Finance Manager) approves the DEPLOYMENT in the app -> only then HR presses Ready for deployment. He is not on the paper form.
  // (p767 had COO -> HR Manager -> MD.)
  // p766 (martin 28-Dec-2026): the HR Manager who signs transfers is the Finance Manager (Mr. Mostafa), so that position counts too
  { k: 'hrm', st: 'For HR Manager', label: 'HR Manager', rx: /\b(hr|human resources?)\b.*\bmanager\b|\bhr manager\b|\bfinance\b.*\bmanager\b/i, pick: HRM_PICK }
];
const WAITING = STEPS.map((s) => s.st);

// ---------------------------------------------------------------- helpers
const $ = (id) => document.getElementById(id);
// p753: Site.csv is saved by Excel (Windows-1252), so a non-breaking space read as UTF-8 became "\uFFFD" in site names
// (e.g. "Faisal Al Hammadi\uFFFDResidence"). Saved requests keep their text; HR screens and prints show a space instead.
const esc = (v) => String(v == null ? '' : v).replace(/\uFFFD/g, ' ').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(v) { // DD-MMM-YY (martin's date format)
  if (!v) return '';
  let d;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, dd] = v.split('-').map(Number); d = new Date(y, m - 1, dd); }
  else d = new Date(typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : String(v)));
  return isNaN(d) ? String(v) : String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + '-' + String(d.getFullYear()).slice(2);
}
function daysBetween(a, b) { // like the paper: 1-Dec to 5-Dec = 4
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '')) return NaN;
  const p = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 864e5);
}
// Duration shown on forms, print and schedule: start and completion day both count
// (Irwin 21-Dec-2026: 1-Jun to 1-Jun = 1 day, 1-Jun to 5-Jun = 5 days).
const DUR_BOTH_DAYS = true;
function durationDays(a, b) {
  const d = daysBetween(a, b);
  if (!Number.isFinite(d) || d < 0) return d;
  return DUR_BOTH_DAYS ? d + 1 : Math.max(1, d);
}
function durDays(x) { // "N days" for a request/employee row; works for old records saved with 0
  const d = durationDays(x && x.startDay, x && x.endDay);
  const n = Number.isFinite(d) && d >= 0 ? d : (x && x.days != null ? x.days : null);
  return n == null ? '—' : n + (n === 1 ? ' day' : ' days');
}
function ts() { return firebase.database.ServerValue.TIMESTAMP; }
function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
function myName() { const u = user(); return String((u && u.Name) || '').trim(); }
function firstName(n) { return (String(n || '').trim().split(/\s+/)[0] || 'USER').toUpperCase(); }
function A() { return window.ibaApprovals || null; }
function myNames() { try { if (A()) return A().myNames(); } catch (_) {} return [myName()].filter(Boolean); }
function namedForMe(att) { try { if (A()) return A().namedForMe(att); } catch (_) {} return norm(att) === norm(myName()); }
function isSuper() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
function employeeCode(code) {
  const value = String(code ?? '').trim();
  return /^\d+$/.test(value) ? value.padStart(5, '0') : value;
}
const empKey = (code) => String(code || '').trim().replace(/[.#$\[\]\/\s]+/g, '_') || ('x' + Date.now());

// p532 (martin): HR is set in Settings > Page access only. The old Skill access row "HR schedule" is gone from the list;
// p533: old ticks there no longer count (they included CEO / COO / managers by mistake).
// p530: Page access wins when it has a rule for this person ("+ HR transfer request" tick); else Skill access "HR schedule"
function paCan(id) { try { const P = window.ibaPageAccess; return P && P.can ? P.can(id) : null; } catch (_) { return null; } }
function skillHr() { return false; } // p533 (martin): the old Skill access "HR schedule" ticks no longer count; HR = Page access only
function canEnter() {
  if (!myName()) return false;
  if (isSuper()) return true;
  const pa = paCan('hr-new'); if (pa !== null) return pa;
  return skillHr();
}
function isApproverPosition(position) { return STEPS.some(step => step.rx.test(String(position || ''))); }
function canUseHrForm(kind) {
  if (!myName()) return false;
  if (isSuper()) return true;
  if (kind === 'contract') return paCan('hr-contract') === true;
  if (kind === 'extension') return paCan('hr-extension') === true;
  return canEnter();
}
function canList() {
  if (isSuper()) return true;
  const access = paCan('hr-list');
  return !!myName() && (access === true || (access === null && isApproverPosition(user()?.Position)));
}
function isHrStaff() { // HR without the Super Admin (the Super Admin is not sent to the office on sign-in)
  if (isSuper() || !myName()) return false;
  const pa = paCan('hr-new'); if (pa !== null) return pa;
  return skillHr();
}
const HR_TEST_EMPLOYEES = new Set(['00117', '00131']);
function isHrTestEmployee(code) { return HR_TEST_EMPLOYEES.has(employeeCode(code)); }
function ownsHrTest(request) {
  return !!(request?.test && isSuper() && myName() && norm(request.createdBy) === norm(myName()));
}
function canMaintainHrRequest(request) { return !!request && !request.removed && (ownsHrTest(request) || (!request.test && isHrStaff())); }
// p646: the two HR accounts that may press Proceed to schedule (Irwin 21-Dec-2026). p813: matched by full name + Admin role
// (no phone numbers in the public code any more).
const HR_RELEASERS = [{ name: 'mufahim asraf' }, { name: 'mohammed tousif' }];
function canScheduleRelease(request) {
  const u = user();
  if (ownsHrTest(request)) return true;
  if (request?.test || isSuper() || !u?.key || norm(u.Role) !== 'admin') return false;
  return HR_RELEASERS.some(r => norm(u.Name) === r.name);
}
function awaitingRelease(x) { return x?.status === 'Active' && x.requireScheduleRelease === true && !x.scheduleRelease; }
// p804 (martin 2-Jan-2027): the Finance Manager approves EVERY deployment. A request that reached Ready for deployment without his
// approval (no HR Manager named on the form, e.g. HR-TRF-0029) cannot be deployed: HR sends it to him first.
function needsHrManager(x) { return awaitingRelease(x) && !x.test && !(x.signs || {}).hrm; }
// p700 (martin 23-Dec-2026): requests made before the HR deployment step (p618, no requireScheduleRelease) that reached Active
// after the MD count as already deployed; new requests still need HR to press Ready for deployment. Display only, nothing is saved.
function legacyDeployed(x) { return !!x && !x.requireScheduleRelease && x.status === 'Active' && !(x.signs || {}).hrm; }
// p766: since this patch the HR Manager signs again after the MD (then HR confirms deployment), so on those requests
// the third step is done only when HR has confirmed the deployment too.
// p800: the HR Manager is last again (he approves the deployment), so his box is done when HR has confirmed the deployment.
function hrStepDone(x) { return x?.requireScheduleRelease ? !!x.scheduleRelease : !!((x?.signs || {}).hrm || legacyDeployed(x)); }
function hrStepLabel(x) {
  if (x?.requireScheduleRelease && (x.signs || {}).hrm) return x.scheduleRelease ? 'HR Manager ✓ · Deployed ✓' : 'HR Manager ✓ · HR confirmation';
  if (needsHrManager(x)) return 'HR Manager · not approved yet';
  if (x?.requireScheduleRelease && (x.status === 'Active' || !String((x.signers || {}).hrm || '').trim())) return x.scheduleRelease ? 'HR · Deployment confirmed ✓' : 'HR confirmation';
  if ((x?.signs || {}).hrm) return 'HR Manager ✓';
  return legacyDeployed(x) ? 'HR · Deployed ✓' : 'HR Manager';
}
// p801 (martin 2-Jan-2027): a paper signature (the MD) shows who in HR confirmed it, e.g. "signed on paper, confirmed by Mufahim Asraf"
// p803 (martin): just "MD signed · confirmed by Mufahim Asraf" on the MD line (screens and printed form)
function paperWho(g) { return String((g && g.tickedBy) || '').trim() || 'HR'; }
function paperBy(g, s) { return g && g.how === 'paper' ? (s && s.k === 'md' ? 'MD' : (s ? s.label : 'Signed')) + ' signed · confirmed by ' + paperWho(g) : ''; }
function stepLabel(x, s) {
  if (s.k === 'hrm') return hrStepLabel(x);
  const g = (x.signs || {})[s.k];
  if (g && g.how === 'paper') return paperBy(g, s);
  return s.label + (g ? ' ✓' : s.k === 'md' && x.mdWaiver ? ' · Waived' : '');
}
function scheduledDeployment(x) { return x?.status === 'Active' && !awaitingRelease(x) && !x.cancelled && !x.deleted && !x.removed; }
function employeeScheduleVisible(x) {
  return !x.removed && !x.deleted && !x.cancelled && !x.returnedForDates && x.status !== 'Rejected' &&
    (scheduledDeployment(x) || (!x.requireScheduleRelease && WAITING.includes(x.status)));
}
function canSignHrRequest(request) {
  return (request?.test ? ownsHrTest(request) : !isSuper()) && namedForMe(request?.attention);
}
function toast(msg) {
  let t = $('iba-hr-toast');
  if (!t) { t = document.createElement('div'); t.id = 'iba-hr-toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 3400);
}

// ---------------------------------------------------------------- database
let dbi = null;
function ready() { return !!(CFG.databaseURL && window.firebase && firebase.initializeApp); }
function hdb() {
  if (dbi) return dbi;
  if (!ready()) throw new Error('The HR database is not connected yet.');
  let app;
  try { app = firebase.app('hrSchedule'); } catch (_) { app = firebase.initializeApp(CFG, 'hrSchedule'); }
  dbi = app.database();
  return dbi;
}
function listOf(snap) {
  const out = [];
  snap.forEach((c) => { const v = c.val(); if (v && typeof v === 'object') out.push(Object.assign({ key: c.key }, v)); });
  return out;
}
// waiting for my signature (and whoever I stand in for)
async function loadQueue() {
  const names = myNames();
  if (!names.length || !ready()) return [];
  const ref = hdb().ref(ROOT);
  const snaps = await Promise.all(names.map((n) => ref.orderByChild('queueKey').equalTo(n + '|Waiting').once('value')));
  const seen = new Set(), out = [];
  snaps.forEach((s) => listOf(s).forEach((x) => { if (!seen.has(x.key) && WAITING.includes(x.status) && namedForMe(x.attention)) { seen.add(x.key); out.push(x); } }));
  return out.sort((a, b) => num(a.createdAt) - num(b.createdAt));
}
// every request I made (HR)
async function loadMine() {
  const n = myName();
  if (!n || !ready() || !canList()) return [];
  const s = await hdb().ref(ROOT).orderByChild('createdBy').equalTo(n).once('value');
  return listOf(s).sort((a, b) => num(b.createdAt) - num(a.createdAt));
}
// p559 (martin): the schedule shows EVERY request (HR, COO, MD see all), not only mine / waiting for me.
// One indexed read: requests that end from about two months ago on (needs ".indexOn": ["endDay"]; without the
// index Firebase still answers, only slower). null = could not read (rules) -> the schedule falls back to mine + waiting.
async function loadAll() {
  if (!ready()) return [];
  const from = ymd(new Date(Date.now() - 62 * 864e5));
  try { const s = await hdb().ref(ROOT).orderByChild('endDay').startAt(from).once('value'); return listOf(s).filter(x => !x.deleted && (!x.test || ownsHrTest(x))); }
  catch (e) { console.warn('[hr] schedule read', e); return null; }
}
// p559: HR changes one person's dates (extend / shorten / move) or ends his job early. The first dates are kept
// (origStart / origEnd) so the schedule draws them dashed, and every change is logged under changes/ with the reason.
// p560: each employee's own copy hr_me/<code>/jobs/<request> for the employee phone page (me.html).
// The employee can read only his own copy (rules: hr_login/<code>/uid = his sign-in). Summary only, no other names.
const ME = 'hr_me';
function meJob(x, k) {
  const e = (x.employees || {})[k] || {};
  return { reqNo: x.reqNo || '', site: (x.toSite && x.toSite.code) || '', siteName: (x.toSite && x.toSite.name) || '', from: (x.fromSite && x.fromSite.code) || '',
    task: e.task || x.task || '', a: e.startDay || x.startDay || '', b: e.endDay || x.endDay || '', oa: e.origStart || '', ob: e.origEnd || '',
    ended: e.ended ? { day: e.ended.day || '', reason: e.ended.reason || '' } : null, status: x.status || '', at: Date.now() };
}
async function syncMe(key, x, { strict = false } = {}) {
  try {
    if (x === undefined) x = (await hdb().ref(ROOT + '/' + key).once('value')).val();
    if (!x || x.test || x.extension) return; // p563: a Super Admin test never reaches the employee page
    const up = {};
    Object.keys(x.employees || {}).forEach((k) => {
      const code = String((x.employees[k] || {}).code || '').trim(); if (!code) return;
      up[ME + '/' + empKey(code) + '/jobs/' + key] = employeeScheduleVisible(x) ? meJob(x, k) : null;
    });
    if (Object.keys(up).length) await hdb().ref().update(up);
  } catch (err) { if (strict) throw err; console.warn('[hr] employee copy', err); }
}
async function publishTestSchedule(requestKey, employeeKey) {
  if (!isSuper()) throw new Error('Only the Super Admin can publish a test preview.');
  const db = hdb();
  const request = (await db.ref(ROOT + '/' + requestKey).once('value')).val();
  if (!request?.test || request.cancelled || request.status === 'Rejected' || norm(request.createdBy) !== norm(myName())) {
    throw new Error('Choose one of your own test transfers.');
  }
  const code = String(request.employees?.[employeeKey]?.code || '').trim();
  if (!isHrTestEmployee(code)) throw new Error('Mobile test previews are available for employee codes 00117 and 00131 only.');
  await db.ref(ME + '/' + empKey(code) + '/jobs/' + requestKey).set({
    ...meJob(request, employeeKey), test: true
  });
}
async function republishEmployeeSchedule(code) {
  if (!canEditEmployees()) throw new Error('Only HR can sync a live employee schedule.');
  if (!canEmp()) throw new Error('Only someone with Employees access can sync a schedule.');
  const employeeCode = String(code || '').trim();
  if (!employeeCode) throw new Error('Choose an employee first.');
  const snapshot = await hdb().ref(ROOT).orderByChild('endDay').startAt(ymd(new Date(Date.now() - 62 * 864e5))).once('value');
  const updates = {};
  let count = 0;
  snapshot.forEach((child) => {
    const request = child.val();
    if (!request || request.test || request.extension) return;
    const employee = Object.keys(request.employees || {}).find((k) => norm(request.employees[k]?.code) === norm(employeeCode));
    if (!employee) return;
    const job = employeeScheduleVisible(request) ? meJob(request, employee) : null;
    updates[ME + '/' + empKey(employeeCode) + '/jobs/' + child.key] = job;
    if (job) count++;
  });
  if (Object.keys(updates).length) await hdb().ref().update(updates);
  return count;
}
async function changeDates(key, k, o) {
  const ref = hdb().ref(ROOT + '/' + key), cur = (await ref.once('value')).val();
  if (!cur || !cur.employees || !cur.employees[k]) throw new Error('This request changed. Please reload.');
  if (!canMaintainHrRequest(cur) || !scheduledDeployment(cur)) throw new Error('Only HR can change dates on a released deployment.');
  const e = cur.employees[k], a0 = e.startDay || cur.startDay, b0 = e.endDay || cur.endDay;
  const a = o.startDay || a0, b = o.endDay || b0, why = String(o.reason || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b) || b < a) throw new Error('Check the dates: the last day cannot be before the start.');
  if (!why) throw new Error('Type the reason.');
  if (!o.ended && a === a0 && b === b0) throw new Error('The dates did not change.');
  const P = 'employees/' + k + '/', up = {};
  if (!e.origStart) up[P + 'origStart'] = a0;
  if (!e.origEnd) up[P + 'origEnd'] = b0;
  up[P + 'startDay'] = a; up[P + 'endDay'] = b; up[P + 'days'] = durationDays(a, b);
  if (o.ended) up[P + 'ended'] = { day: b, reason: why, by: myName(), at: Date.now() };
  const ends = Object.keys(cur.employees).map((j) => (j === k ? b : (cur.employees[j].endDay || cur.endDay))).sort();
  const starts = Object.keys(cur.employees).map((j) => (j === k ? a : (cur.employees[j].startDay || cur.startDay))).sort();
  up.endDay = ends[ends.length - 1]; up.startDay = starts[0]; up.updatedAt = Date.now();
  const what = o.ended ? 'ended early on ' + day(b) + ' (was ' + day(b0) + ')'
    : a !== a0 && b !== b0 ? 'moved from ' + day(a0) + ' - ' + day(b0) + ' to ' + day(a) + ' - ' + day(b)
    : b !== b0 ? (b > b0 ? 'extended' : 'shortened') + ' from ' + day(b0) + ' to ' + day(b)
    : 'start moved from ' + day(a0) + ' to ' + day(a);
  up['changes/' + ref.child('changes').push().key] = { at: Date.now(), by: myName(), code: e.code || '', name: e.name || '', what, reason: why };
  await ref.update(up);
  await syncMe(key);
}
// what HR has to act on: paper signatures to tick, rejected requests
// (every waiting step counts: HR may have to tick a signed paper form)
function hrTodo(list) {
  return (list || []).filter(x => !x.deleted && requestStage(x) === 'pending' && ownPendingAction(x) &&
    !(stepOf(x) && canSignHrRequest(x)));
}

function stepOf(x) { return !x || x.returnedForDates || x.removed || x.deleted || x.cancelled ? null : STEPS.find((s) => s.st === x.status) || null; }
// p767: the next step is the first one in STEPS order that is named and not signed yet (not "the step after the last one"),
// so a request that was part-way when the order changed never skips a signature or asks anyone twice.
function nextStep(x, after) { // eslint-disable-line no-unused-vars
  for (let j = 0; j < STEPS.length; j++) {
    const step = STEPS[j];
    if ((x.signs || {})[step.k]) continue;
    // p766 (martin 28-Dec-2026): the HR Manager signs again when one is named (p618 skipped this step for every new request,
    // so the HR Manager never got it). "None (skip)" still skips it. HR's Ready for deployment comes after, unchanged.
    if (step.k === 'md' && x.mdWaiver) continue;
    if (String((x.signers || {})[step.k] || '').trim()) return step;
  }
  return null;
}
async function cancelDeployment(key, reason) {
  const db = hdb(), path = ROOT + '/' + key;
  const request = (await db.ref(path).once('value')).val();
  if (!scheduledDeployment(request) || !canMaintainHrRequest(request) ||
      request.extension || request.endDay < hrDay()) {
    throw new Error('Only an open, approved transfer or contractual deployment can be cancelled.');
  }
  const note = reason.trim();
  if (!note) throw new Error('Enter the cancellation reason.');
  const at = Date.now(), by = myName();
  const updates = {
    [path + '/cancelled']: { at, by, reason: note },
    [path + '/updatedAt']: at,
    [path + '/changes/' + db.ref(path + '/changes').push().key]: { at, by, what: 'Deployment cancelled', reason: note }
  };
  for (const employee of Object.values(request.employees || {})) {
    if (employee.code) updates[ME + '/' + empKey(employee.code) + '/jobs/' + key] = null;
  }
  await db.ref().update(updates);
}
async function moveDeployment(key, start, reason) {
  const ref = hdb().ref(ROOT + '/' + key);
  const today = hrDay(), note = reason.trim();
  const parsed = new Date(start + 'T00:00:00Z');
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(+parsed) ||
      parsed.toISOString().slice(0, 10) !== start || start < today || !note) {
    throw new Error('Choose a new start date from today onward and enter a reason.');
  }
  await ref.once('value');
  const at = Date.now(), by = myName(), changeKey = ref.child('changes').push().key;
  const result = await ref.transaction(request => {
    if (request === null) return null; // p645: empty first run, retry with the real record
    if (!scheduledDeployment(request) || !canMaintainHrRequest(request) ||
        request.extension || request.cancelled || request.deleted || request.startDay < today ||
        Object.values(request.employees || {}).some(employee => employee.ended)) return;
    const offset = daysBetween(request.startDay, start);
    if (!Number.isFinite(offset) || offset === 0) return;
    const shift = value => new Date(Date.parse(value + 'T00:00:00Z') + offset * 864e5).toISOString().slice(0, 10);
    const previous = request.startDay;
    for (const employee of Object.values(request.employees || {})) {
      const from = employee.startDay || previous, to = employee.endDay || request.endDay;
      employee.origStart ||= from;
      employee.origEnd ||= to;
      employee.startDay = shift(from);
      employee.endDay = shift(to);
    }
    request.startDay = start;
    request.endDay = shift(request.endDay);
    request.updatedAt = at;
    request.changes ||= {};
    request.changes[changeKey] = { at, by, what: 'Deployment moved from ' + day(previous) + ' to ' + day(start), reason: note };
    return request;
  });
  if (!result.committed || !result.snapshot.val()) throw new Error('Choose a different date on an approved deployment that has yet to start.');
  await syncMe(key, result.snapshot.val(), { strict: true });
}
function statusLine(x) {
  if (x.removed) return 'Removed';
  if (x.returnedForDates) return 'Returned for changes';
  if (needsHrManager(x)) return 'Needs HR Manager approval';
  if (awaitingRelease(x)) return 'Ready for HR to schedule';
  if (x.cancelled) return 'Cancelled';
  const s = stepOf(x);
  if (s) return s.st + ' · with ' + (x.attention || s.label);
  if (x.status === 'Rejected') return 'Rejected' + (x.decision && x.decision.by ? ' by ' + x.decision.by : '');
  return x.status || '';
}

// ---------------------------------------------------------------- sites + employees + approvers
let sitesP = null;
function parseCsv(text) {
  const rows = String(text || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const split = (l) => { const out = []; let q = false, cur = ''; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const head = split(rows.shift() || '').map((h) => h.toLowerCase());
  let ci = head.indexOf('site'); if (ci < 0) ci = head.indexOf('warehouse'); if (ci < 0) ci = 0;
  let di = head.indexOf('description'); if (di < 0) di = 1;
  return rows.map(split).map((v) => ({ site: v[ci] || '', description: v[di] || '' })).filter((x) => x.site);
}
function sites() {
  try { if (typeof allSitesCSVData !== 'undefined' && Array.isArray(allSitesCSVData) && allSitesCSVData.length) return Promise.resolve(allSitesCSVData); } catch (_) {}
  if (!sitesP) sitesP = fetch(SITE_URL + '?v=' + new Date().toISOString().slice(0, 10)).then((r) => r.arrayBuffer()).then(csvText).then(parseCsv).catch((e) => { sitesP = null; console.warn('[hr] Site.csv', e); return []; });
  return sitesP;
}
// p753: read UTF-8 when the file is UTF-8, otherwise Windows-1252 (Excel "CSV" save), so names keep their real spaces.
function csvText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (_) { return new TextDecoder('windows-1252').decode(buf); }
}
function splitCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some(c => c.trim()));
}
function parseRequestors(text) {
  const rows = splitCsv(String(text || '').replace(/^\uFEFF/, ''));
  const headers = (rows.shift() || []).map(norm);
  const columns = ['employee code', 'employee name', 'designation'].map(name => headers.indexOf(name));
  if (columns.includes(-1)) throw new Error('Requestor.csv needs EMPLOYEE CODE, EMPLOYEE NAME, and DESIGNATION columns.');
  const people = new Map();
  for (const row of rows) {
    const [code, name, title] = columns.map(i => String(row[i] || '').trim());
    if (code && name) people.set(norm(employeeCode(code)), { code, name, title });
  }
  if (!people.size) throw new Error('No requesters found in this CSV.');
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}
let requestorsPromise;
function loadRequestors() {
  if (!requestorsPromise) {
    const url = SITE_URL.replace(/Site\.csv$/, 'Requestor.csv');
    requestorsPromise = fetch(url, { cache: 'no-cache' }).then(response => {
      if (!response.ok) throw new Error('Could not load Requestor.csv.');
      return response.text();
    }).then(parseRequestors).catch(error => {
      requestorsPromise = null;
      throw error;
    });
  }
  return requestorsPromise;
}
function requestorFields(p = {}) {
  return `<label class="iba-hr-f">Requested by<input data-requestor list="iba-hr-requestors" autocomplete="off"
    placeholder="Name or employee code" value="${esc(p.requestedBy || '')}"><datalist id="iba-hr-requestors"></datalist></label>
    <label class="iba-hr-f">Title<input data-requestor-title value="${esc(p.requestedTitle || '')}" readonly></label>
    <span class="iba-hr-hint" style="grid-column:1/-1" role="status" data-requestor-status hidden></span>`;
}
function bindRequestorFields(w, prefill) {
  const name = w.querySelector('[data-requestor]'), title = w.querySelector('[data-requestor-title]');
  const list = w.querySelector('#iba-hr-requestors'), status = w.querySelector('[data-requestor-status]');
  let people = [];
  const label = person => person.name + ' · ' + employeeCode(person.code);
  const find = value => {
    const query = norm(value);
    if (!query) return null;
    const codeQuery = /^\d+$/.test(query) ? employeeCode(query) : query;
    const exact = people.filter(person => norm(label(person)) === query || norm(person.name) === query ||
      norm(employeeCode(person.code)) === codeQuery);
    return exact.length === 1 ? exact[0] : null;
  };
  function show(rows) {
    people = Array.isArray(rows) ? rows.filter(person => person?.name && person?.code) : [];
    list.innerHTML = people.map(person => `<option value="${esc(label(person))}">${esc(person.title || '')}</option>`).join('');
    status.hidden = true;
    const saved = prefill.requestedCode ? find(prefill.requestedCode) : find(name.value);
    if (saved && (!name.value || norm(name.value) === norm(prefill.requestedBy))) {
      name.value = label(saved); title.value = saved.title || '';
    }
  }
  name.addEventListener('input', () => { title.value = find(name.value)?.title || ''; });
  status.hidden = false;
  status.textContent = 'Loading requesters…';
  loadRequestors().then(show).catch(() => { status.textContent = 'Could not load Requestor.csv. Reopen the form to retry.'; });
  return () => {
    const person = find(name.value);
    if (!person) throw new Error(people.length ? 'Choose a requester from Requestor.csv.' : 'Wait for Requestor.csv to load before submitting.');
    return { requestedBy: person.name, requestedTitle: person.title || '', requestedCode: employeeCode(person.code) };
  };
}
const EMP_STORE = 'iba-hr-employees-v5';
let empCache = null;
async function employees() {
  if (empCache) return empCache;
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(EMP_STORE) || 'null'); } catch (_) {}
  let v = null;
  try { v = (await hdb().ref(META + '/employees_v').once('value')).val(); } catch (_) {}
  if (stored && stored.v != null && stored.v === v && Array.isArray(stored.list)) { empCache = stored.list; return empCache; }
  try {
    const s = await hdb().ref(EMP).once('value');
    const list = [];
    s.forEach((c) => { const e = c.val() || {}; if (e.removed || e.testProfileOwner) return; list.push({ code: String(e.code || c.key), name: String(e.name || e.Name || ''), designation: String(e.designation || e.Designation || ''), site: String(e.site || ''), phone: String(e.phone || e.mobile || ''), email: String(e.email || ''), status: String(e.status || ''), vacationStart: String(e.vacationStart || ''), vacationReturn: String(e.vacationReturn || ''), type: String(e.type || ''), direct: String(e.direct || ''), wages: String(e.wages || ''), group: String(e.group || '') }); });
    empCache = list.sort((a, b) => a.name.localeCompare(b.name));
    try { localStorage.setItem(EMP_STORE, JSON.stringify({ v, list: empCache })); } catch (_) {}
  } catch (e) { console.warn('[hr] employees', e); empCache = (stored && stored.list) || []; }
  return empCache;
}
async function approverList() {
  try { if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(); } catch (_) {}
  let data = null;
  try { data = (typeof allApproverData !== 'undefined' && allApproverData) ? allApproverData : null; } catch (_) {}
  try { if (!data && typeof allApproverDataCache !== 'undefined') data = allApproverDataCache; } catch (_) {}
  const out = [], seen = new Set();
  Object.values(data || {}).forEach((u) => {
    if (!u || !u.Name) return;
    if (norm(u.Status) === 'disabled' || norm(u.Status) === 'inactive') return;
    const n = String(u.Name).trim();
    if (seen.has(n)) return; seen.add(n);
    out.push({ name: n, pos: String(u.Position || '').trim(), role: String(u.Role || '').trim() });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// p608 (martin): HR was confused by "Email / WhatsApp" on the new request form (thought the COO could approve by email).
// Now the reminder buttons show only AFTER the request is sent, on the request itself, while it waits for a signature.
// The message carries a link (?go=approve&hr=<key>) that opens the approval page for THIS request:
// phone = Approve > Manpower card, PC = HR Requests with the request selected. Approving is always done in the app.
const GO_HR_KEY = 'iba-go-hr-v1';
function approvalLink(x) { return location.origin + location.pathname + '?go=approve&hr=' + encodeURIComponent(x.key); }
function signerOf(x) { const st = stepOf(x); return st ? { st, name: (x.signers && x.signers[st.k]) || x.attention || st.label } : null; }
function canRemindSigner(x) { return !!(x && !x.cancelled && !x.deleted && signerOf(x) && canMaintainHrRequest(x)); }
function signerContact(name) {
  let data = null;
  try { data = (typeof allApproverData !== 'undefined' && allApproverData) ? allApproverData : null; } catch (_) {}
  try { if (!data && typeof allApproverDataCache !== 'undefined') data = allApproverDataCache; } catch (_) {}
  const u = Object.values(data || {}).find((a) => a && a.Name && norm(a.Name) === norm(name)) || {};
  const d = String(u.Mobile || u.Phone || u.mobile || '').replace(/[^0-9]/g, '');
  return { mobile: d.length === 8 ? '974' + d : d, email: String(u.Email || u.email || '').trim() };
}
function reminderText(x) {
  const s = signerOf(x), n = empList(x).length, what = x.extension ? 'manpower extension request' : x.contractual ? 'contractual manpower request' : 'manpower transfer request';
  const site = [x.toSite && x.toSite.code, x.toSite && x.toSite.name].filter(Boolean).join(' · ');
  return `Dear ${s.name},\n\nReminder from IBA HR: ${what} ${x.reqNo || ''} is waiting for your approval (${s.st.label}).\n` +
    `${site ? 'Site ' + site + ' · ' : ''}${n} employee${n === 1 ? '' : 's'} · ${day(x.startDay)} to ${day(x.endDay)}\n\n` +
    `Open it here to approve or reject in the IBA app:\n${approvalLink(x)}\n\nThank you,\n${myName() || 'HR'}`;
}
function remindSigner(x, kind) {
  if (!canRemindSigner(x)) throw new Error('This request is not waiting for a signature.');
  const s = signerOf(x), c = signerContact(s.name), text = reminderText(x);
  if (kind === 'wa') { window.open('https://wa.me/' + c.mobile + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); return c.mobile ? '' : 'No WhatsApp number saved for ' + s.name + ': pick the chat in WhatsApp.'; }
  location.href = 'mailto:' + encodeURIComponent(c.email) + '?subject=' + encodeURIComponent('Approval reminder: ' + (x.reqNo || 'HR request')) + '&body=' + encodeURIComponent(text);
  return c.email ? '' : 'No email saved for ' + s.name + ': type the address in your mail app.';
}
function takeGoHr() {
  try { const v = sessionStorage.getItem(GO_HR_KEY) || ''; if (v) sessionStorage.removeItem(GO_HR_KEY); const [key, t] = v.split('|'); return key && Date.now() - Number(t || 0) < 30 * 60000 ? key : ''; } catch (_) { return ''; }
}
function peekGoHr() { try { return !!sessionStorage.getItem(GO_HR_KEY); } catch (_) { return false; } }

// ---------------------------------------------------------------- writes
async function nextReqNo(request) {
  const series = request.extension ? 'EXT' : request.contractual ? 'CTR' : 'TRF';
  const result = await hdb().ref(META + '/requestSeries/' + series).transaction(value => (Number(value) || 0) + 1);
  if (!result.committed) throw new Error('Could not reserve the request number. Try again.');
  return 'HR-' + series + '-' + String(result.snapshot.val()).padStart(4, '0');
}
// p608 (martin / HR): the wage type is CN (not CW). Old records saved as CW read as CN.
const WAGE_TYPES = ['CN', 'DW'];
function wageType(value) {
  let wage = String(value || '').trim().toUpperCase();
  if (wage === 'CW') wage = 'CN';
  return WAGE_TYPES.includes(wage) ? wage : '';
}
function wageGroups(employees) {
  const groups = new Map();
  for (const wage of [...WAGE_TYPES, '']) {
    const members = employees.filter(employee => wageType(employee.wages) === wage);
    if (members.length) groups.set(wage || 'Wage not recorded', members);
  }
  let number = 0;
  return [...groups].map(([label, members]) => ({
    label, employees: members.map(employee => ({ ...employee, number: ++number }))
  }));
}
function wageField(attr, value) {
  return `<select ${attr} aria-label="Wage type" title="Wage type"><option value="">Wage</option>
    ${WAGE_TYPES.map(wage => `<option value="${wage}"${wageType(value) === wage ? ' selected' : ''}>${wage}</option>`).join('')}</select>`;
}
function checkLiveWages(record) {
  const missing = empList(record).find(employee => !wageType(employee.wages));
  if (missing) throw new Error('Choose CN or DW for ' + (missing.name || employeeCode(missing.code)) + '.');
}
async function saveNewHrRequest(ref, record, rosterEdits) {
  const updates = { [ROOT + '/' + ref.key]: record };
  if (!record.test && rosterEdits.length) {
    const db = hdb();
    await Promise.all(rosterEdits.map(async employee => {
      const wage = wageType(employee.wages);
      if (!employee.code || !wage) return;
      const path = EMP + '/' + empKey(employee.code);
      const existing = (await db.ref(path).once('value')).val();
      if (!existing || existing.removed || String(existing.wages || '').trim().toUpperCase() === wage) return; // p608: also turns an old CW into CN
      updates[path + '/wages'] = wage;
      updates[path + '/updatedAt'] = ts();
      updates[path + '/updatedBy'] = myName();
    }));
    if (Object.keys(updates).length > 1) updates[META + '/employees_v'] = ts();
  }
  await hdb().ref().update(updates);
  if (updates[META + '/employees_v']) {
    empCache = null;
    try { localStorage.removeItem(EMP_STORE); } catch (_) {}
  }
}
function clean(e) {
  const emps = {};
  // p525 (martin's boss): the task is per employee (tasks change person by person), not one merged task.
  // Each person also keeps his own dates, so later one person can be moved / extended alone.
  (e.employees || []).forEach((x) => { const code = String(x.code || '').trim(), name = String(x.name || '').trim(); if (code || name) emps[empKey(code || name)] = { code, name, designation: String(x.designation || '').trim(), wages: wageType(x.wages), task: String(x.task || e.task || '').trim(), startDay: String(e.startDay || '').trim(), endDay: String(e.endDay || '').trim() }; });
  const tasks = [...new Set(Object.values(emps).map((x) => x.task).filter(Boolean))];
  const signers = {};
  STEPS.forEach((s) => { const v = String((e.signers || {})[s.k] || '').trim(); if (v) signers[s.k] = v; });
  return {
    fromSite: { code: String((e.fromSite || {}).code || '').trim(), name: String((e.fromSite || {}).name || '').trim() },
    toSite: { code: String((e.toSite || {}).code || '').trim(), name: String((e.toSite || {}).name || '').trim() },
    task: tasks.length === 1 ? tasks[0] : tasks.length ? tasks.length + ' tasks' : '',
    startDay: String(e.startDay || '').trim(),
    endDay: String(e.endDay || '').trim(),
    employees: emps,
    requestedBy: String(e.requestedBy || '').trim(),
    requestedCode: String(e.requestedCode || '').trim(),
    requestedTitle: String(e.requestedTitle || '').trim(),
    presentManpower: manpowerCount(e.presentManpower),
    presentCN: manpowerCount(e.presentCN),
    presentIndirect: manpowerCount(e.presentIndirect),
    notify: { via: ['email', 'whatsapp', 'both'].includes(e.via) ? e.via : 'email', daysBefore: 1 }, // martin: the day before completion
    comments: String(e.comments || '').trim(),
    signers
  };
}
function check(r) {
  if (!r.toSite.code && !r.toSite.name) throw new Error('Choose the site they go to.');
  if (!Object.keys(r.employees).length) throw new Error('Add at least one employee.');
  const noTask = Object.values(r.employees).find((x) => !x.task);
  if (noTask) throw new Error('Type the task for ' + (noTask.name || noTask.code) + '.');
  const d = daysBetween(r.startDay, r.endDay);
  if (!isFinite(d)) throw new Error('Choose the transfer start and completion dates.');
  if (d < 0) throw new Error('The completion date is before the start date.');
  if (!r.requestedBy) throw new Error('Type who requested it.');
  if (!nextStep(r)) throw new Error('Choose at least one signer (COO).');
  if (!r.test && !String((r.signers || {}).hrm || '').trim()) throw new Error('Choose the HR Manager (Finance Manager). He approves every deployment.');
  return durationDays(r.startDay, r.endDay);
}
// Super Admin tests use one approval and stay separate from live assignments.
async function create(e, test) {
  const me = myName();
  if (!me) throw new Error('Please sign in first.');
  if (test ? !isSuper() : isSuper() || !canUseHrForm(e.contractual ? 'contract' : 'transfer')) {
    throw new Error(test ? 'Only Super Admin can send a test.' : 'Only HR can submit a live request.');
  }
  const rec = clean(e);
  if (e.contractual === true) rec.contractual = true;
  if (test) {
    if (empList(rec).some(employee => !isHrTestEmployee(employee.code))) {
      throw new Error('Test requests can use only employee codes 00117 and 00131.');
    }
    rec.signers = { coo: me };
    rec.test = true;
  }
  rec.requireScheduleRelease = true;
  if (!rec.test && !String((rec.signers || {}).hrm || '').trim()) rec.signers = { ...(rec.signers || {}), hrm: await defaultHrManager() }; // p804
  rec.days = check(rec);
  if (!test) checkLiveWages(rec);
  const first = nextStep(rec);
  rec.reqNo = test ? 'TEST-' + Date.now().toString(36).toUpperCase().slice(-5) : await nextReqNo(rec);
  rec.status = first.st;
  rec.attention = rec.signers[first.k];
  rec.queueKey = rec.attention + '|Waiting';
  rec.createdBy = me; rec.createdAt = ts(); rec.updatedAt = ts();
  const ref = hdb().ref(ROOT).push();
  await saveNewHrRequest(ref, rec, (e.employees || []).filter(employee => employee.wageChanged));
  bump();
  syncMe(ref.key, rec);
  return Object.assign({ key: ref.key }, rec);
}
function canExtendRequest(parent) {
  return !!(scheduledDeployment(parent) && !parent.extension &&
    (parent.test ? ownsHrTest(parent) : !isSuper() && canUseHrForm('extension')));
}
function extensionRecord(parentKey, parent, selected, endDay, reason, fields) {
  if (!canExtendRequest(parent)) throw new Error('Choose an active transfer.');
  const employees = {}, previous = {};
  const today = ymd(new Date());
  selected.forEach((k) => {
    const e = parent.employees?.[k];
    const oldEnd = e?.endDay || parent.endDay;
    if (!e || e.ended || (e.startDay || parent.startDay) > today || oldEnd < today || !(endDay > oldEnd)) throw new Error('Choose a later date for each selected employee with a current assignment.');
    const startDay = e.startDay || parent.startDay;
    employees[k] = { ...e, wages: wageType(fields.wages?.[k] || e.wages), startDay, endDay, days: durationDays(startDay, endDay) };
    previous[k] = oldEnd;
  });
  if (!Object.keys(employees).length || !reason || !/^\d{4}-\d{2}-\d{2}$/.test(endDay)) throw new Error('Select employees, enter the new completion date, and give the reason.');
  const startDay = Object.values(employees).map(e => e.startDay).sort()[0];
  const rec = clean({ ...parent, ...fields, employees: [], startDay, endDay, comments: reason, signers: parent.signers });
  rec.employees = employees;
  rec.extension = { parent: parentKey, reqNo: parent.reqNo || '', previous };
  if (parent.test) {
    if (empList(rec).some(employee => !isHrTestEmployee(employee.code))) throw new Error('Test extensions require employee codes 00117 or 00131.');
    rec.signers = { coo: myName() };
    rec.test = true;
  }
  return rec;
}
async function createExtension(parentKey, selected, endDay, reason, fields) {
  if (!canUseHrForm('extension')) throw new Error('Manpower Extension access is required.');
  const db = hdb(), parent = (await db.ref(ROOT + '/' + parentKey).once('value')).val();
  const rec = extensionRecord(parentKey, parent, selected, endDay, reason, fields);
  rec.requireScheduleRelease = true;
  if (!rec.test && !String((rec.signers || {}).hrm || '').trim()) rec.signers = { ...(rec.signers || {}), hrm: await defaultHrManager() }; // p804
  rec.days = check(rec);
  if (!rec.test) checkLiveWages(rec);
  const first = nextStep(rec);
  const ref = db.ref(ROOT).push();
  const me = myName(), now = Date.now();
  Object.assign(rec, { reqNo: rec.test ? 'TEST-' + now.toString(36).toUpperCase().slice(-5) : await nextReqNo(rec), status: first.st, attention: rec.signers[first.k],
    queueKey: rec.signers[first.k] + '|Waiting', createdBy: me, createdAt: now, updatedAt: now });
  await saveNewHrRequest(ref, rec, selected.filter(key => fields.wageChanges?.includes(key)).map(key => rec.employees[key]));
  bump();
  return rec;
}
async function applyExtension(key, entry) {
  if (!scheduledDeployment(entry) || !entry.extension || entry.extensionAppliedAt) return;
  const db = hdb(), ref = db.ref(ROOT + '/' + entry.extension.parent);
  const now = Date.now();
  const firstChange = 'extension-' + key + '-' + Object.keys(entry.employees)[0];
  const result = await ref.transaction((parent) => {
    if (parent === null) return null;
    if (!scheduledDeployment(parent) || !!parent.test !== !!entry.test ||
        (entry.test && (!ownsHrTest(entry) || !ownsHrTest(parent)))) return;
    if (parent.changes?.[firstChange]) return parent;
    for (const [k, date] of Object.entries(entry.extension.previous)) {
      const employee = parent.employees?.[k];
      if (!employee || employee.ended || (employee.endDay || parent.endDay) !== date) return;
    }
    parent.changes ||= {};
    for (const [k, date] of Object.entries(entry.extension.previous)) {
      const employee = parent.employees[k];
      employee.origStart ||= employee.startDay || parent.startDay;
      employee.origEnd ||= date;
      employee.endDay = entry.endDay;
      employee.days = durationDays(employee.startDay || parent.startDay, entry.endDay);
      parent.changes['extension-' + key + '-' + k] = { at: now, by: myName(), code: employee.code || '', name: employee.name || '',
        what: 'extended to ' + day(entry.endDay) + ' (' + entry.reqNo + ')', reason: entry.comments || '' };
    }
    parent.endDay = Object.values(parent.employees).map(e => e.endDay || parent.endDay).sort().at(-1);
    parent.days = durationDays(parent.startDay, parent.endDay);
    parent.updatedAt = now;
    return parent;
  });
  if (!result.committed || !result.snapshot.val()?.changes?.[firstChange]) throw new Error('The original schedule changed. This extension could not be applied.');
  await syncMe(entry.extension.parent, result.snapshot.val(), { strict: true });
  await db.ref(ROOT + '/' + key + '/extensionAppliedAt').set(now);
}
async function newEsnBase() {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', D = '0123456789';
  for (let i = 0; i < 30; i++) {
    const c = [];
    for (let j = 0; j < 5; j++) c.push(L.charAt(Math.floor(Math.random() * 26)));
    for (let j = 0; j < 5; j++) c.push(D.charAt(Math.floor(Math.random() * 10)));
    for (let j = c.length - 1; j > 0; j--) { const k = Math.floor(Math.random() * (j + 1)); [c[j], c[k]] = [c[k], c[j]]; }
    const base = c.join('');
    const r = await hdb().ref(ESN_ROOT + '/' + base).transaction((cur) => (cur === null ? { reservedAt: ts() } : undefined));
    if (r.committed) return base;
  }
  throw new Error('Could not make an ESN. Please try again.');
}
// how: 'screen' = the signer approves in the app; 'paper' = HR ticks a signed paper form
function canWaiveMd(request) {
  return !!(request && !request.test && request.status === 'For COO' && request.signers?.md &&
    !request.signs?.md && canSignHrRequest(request));
}
async function sign(entry, how, { waiveMd = false } = {}) {
  const me = myName();
  const ref = hdb().ref(ROOT + '/' + entry.key);
  const cur = (await ref.once('value')).val();
  if (!cur) throw new Error('This request was deleted.');
  const step = stepOf(cur);
  if (!step) throw new Error('Already ' + (cur.status || 'done') + '.');
  if (how === 'screen' && !canSignHrRequest(cur)) throw new Error('This request is not waiting for you.');
  if (how === 'paper' && !canMaintainHrRequest(cur)) throw new Error('Only HR can record live paper signatures.');
  // p799 (martin 2-Jan-2027): the HR Manager (Finance Manager) must approve himself in the app; HR can no longer tick it for him
  if (how === 'paper' && step.k === 'hrm') throw new Error('The HR Manager approves in the app himself (phone or PC).');
  if (waiveMd && (how !== 'screen' || !canWaiveMd(cur))) throw new Error('Only the assigned COO can skip this signature.');
  // p804: open requests saved without an HR Manager (0031-0035 style) get the Finance Manager before the last signature,
  // so they go to him after the COO / MD instead of straight to Ready for deployment.
  const defHrm = cur.requireScheduleRelease && !cur.test && !String((cur.signers || {}).hrm || '').trim() ? await defaultHrManager() : '';
  let esn = '', base = '';
  if (how === 'screen') {
    base = await newEsnBase();
    esn = 'H-' + base + '/' + firstName(me); // "H-" so an HR ESN never mixes with invoice or Direct ESNs
  }
  const sgn = how === 'screen' ? { by: me, at: Date.now(), how, esn } : { by: cur.attention || '', at: Date.now(), how, tickedBy: me };
  const r = await ref.transaction((x) => {
    if (x === null) return null; // p564: Firebase first runs a transaction with an empty local copy; answer null so it retries with the real record (was "It changed meanwhile")
    if (!x || stepOf(x)?.st !== step.st || (x.revision?.at || 0) !== (cur.revision?.at || 0) ||
        (how === 'paper' && step.k === 'coo' && x.requireScheduleRelease) ||
        (how === 'paper' && step.k === 'hrm') ||
        (how === 'paper' && step.k === 'md' && x.requireScheduleRelease && !x.mdPrintOpenedAt) ||
        (how === 'screen' && !canSignHrRequest(x)) ||
        (how === 'paper' && !canMaintainHrRequest(x)) || (waiveMd && !canWaiveMd(x))) return;
    x.signs = x.signs || {};
    x.signs[step.k] = sgn;
    if (waiveMd) x.mdWaiver = { by: me, at: sgn.at };
    if (defHrm && !String((x.signers || {}).hrm || '').trim()) x.signers = { ...(x.signers || {}), hrm: defHrm };
    const nx = nextStep(x, step.k);
    if (nx) { x.status = nx.st; x.attention = x.signers[nx.k]; x.queueKey = x.attention + '|Waiting'; }
    else { x.status = 'Active'; x.attention = x.createdBy; x.queueKey = ''; x.activeAt = Date.now(); }
    x.updatedAt = Date.now();
    return x;
  });
  if (!r.committed) {
    if (base) { try { await hdb().ref(ESN_ROOT + '/' + base).update({ voided: true }); } catch (_) {} }
    throw new Error('It changed meanwhile. Please refresh.');
  }
  if (base) { try { await hdb().ref(ESN_ROOT + '/' + base).update({ esn, req: entry.key, reqNo: cur.reqNo || '', by: me, usedAt: ts() }); } catch (_) {} }
  bump();
  const saved = r.snapshot.val();
  if (saved.extension && scheduledDeployment(saved)) {
    try { await applyExtension(entry.key, saved); } catch (error) { toast('Signed. Schedule update pending: ' + error.message); }
  } else syncMe(entry.key, saved);
  return Object.assign({ key: entry.key }, saved);
}
async function reject(entry, note) {
  note = String(note || '').trim();
  if (!note) throw new Error('Please write a note before rejecting.');
  const me = myName();
  const ref = hdb().ref(ROOT + '/' + entry.key);
  const r = await ref.transaction((x) => {
    if (x === null) return null; // p564: Firebase first runs a transaction with an empty local copy; answer null so it retries with the real record (was "It changed meanwhile")
    if (!stepOf(x) || x.status !== entry.status || (x.revision?.at || 0) !== (entry.revision?.at || 0)) return;
    if (!canSignHrRequest(x)) return;
    x.decision = { by: me, at: Date.now(), note, step: x.status };
    x.status = 'Rejected'; x.attention = x.createdBy; x.queueKey = x.createdBy + '|Rejected'; x.updatedAt = Date.now();
    return x;
  });
  if (!r.committed) throw new Error('It changed meanwhile. Please refresh.');
  bump();
  syncMe(entry.key, r.snapshot.val());
  return Object.assign({ key: entry.key }, r.snapshot.val());
}
async function closeRejected(entry) {
  const result = await hdb().ref(ROOT + '/' + entry.key).transaction(current => {
    if (current === null) return null;
    if (current.status !== 'Rejected' || !canMaintainHrRequest(current) || norm(current.createdBy) !== norm(myName())) return;
    return { ...current, queueKey: '', closedAt: ts(), closedBy: myName() };
  });
  if (!result.committed || !result.snapshot.val()) throw new Error('Only the request owner can close a rejected request.');
  bump();
}
async function updateHrWorkflow(key, update, error) {
  const ref = hdb().ref(ROOT + '/' + key);
  await ref.once('value');
  // p645: Firebase first runs a transaction with an empty local copy (once() does not keep it); answer null so it
  // retries with the real record. Before, the first empty run aborted, so "Proceed to schedule" always failed.
  const result = await ref.transaction(x => x === null ? null : (!x.deleted && !x.removed ? update(x) : undefined));
  if (!result.committed || !result.snapshot.val()) throw new Error(error);
  bump();
  return result.snapshot.val();
}
// p804: the one HR Manager (Finance Manager) in the user list, '' if none or several
// p812: Mr. Mostafa's Position in the app is just "Finance", so he is found by his account; a single "Finance ... Manager"
// position is the fallback. p813: name + Position "Finance" + Admin role (no phone number in the public code).
const HR_MANAGER = { name: 'mostafa', pos: 'finance', role: 'admin' };
function isHrManagerAccount(a) { return !!a && norm(a.name) === HR_MANAGER.name && norm(a.pos) === HR_MANAGER.pos && norm(a.role) === HR_MANAGER.role; }
async function defaultHrManager() {
  const all = await approverList();
  const named = all.filter(isHrManagerAccount);
  if (named.length === 1) return named[0].name;
  const list = all.filter((a) => HRM_PICK.test(a.pos));
  return list.length === 1 ? list[0].name : '';
}
async function sendToHrManager(key) {
  const name = await defaultHrManager();
  if (!name) throw new Error('The HR Manager (Mostafa) was not found in the users list. Check his account name and mobile.');
  return updateHrWorkflow(key, x => {
    if (!needsHrManager(x) || x.cancelled || !(canMaintainHrRequest(x) || canScheduleRelease(x))) return;
    return { ...x, signers: { ...(x.signers || {}), hrm: name }, status: 'For HR Manager', attention: name, queueKey: name + '|Waiting', updatedAt: Date.now() };
  }, 'Only HR can send this request to the HR Manager.');
}
async function releaseHrSchedule(key) {
  const x = await updateHrWorkflow(key, request => {
    if (!awaitingRelease(request) || needsHrManager(request) || !canScheduleRelease(request) || request.cancelled) return;
    return { ...request, scheduleRelease: { by: myName(), at: Date.now() } };
  }, 'This request must be ready, and only the designated HR account can release it.');
  if (x.extension) await applyExtension(key, x);
  else await syncMe(key, x, { strict: true });
  return x;
}
async function markMdPrint(key) {
  return updateHrWorkflow(key, x => {
    if (x.status !== 'For MD' || !canMaintainHrRequest(x) || norm(x.createdBy) !== norm(myName())) return;
    return { ...x, mdPrintOpenedAt: Date.now() };
  }, 'Only the submitting HR user can open the MD paper-signature step.');
}
async function returnHrDates(key, reason) {
  reason = String(reason || '').trim();
  if (!reason) throw new Error('Enter a reason for returning the request.');
  await updateHrWorkflow(key, x => {
    if (x.status !== 'For COO' || x.extension || x.returnedForDates || Object.keys(x.signs || {}).length || !canSignHrRequest(x)) return;
    return { ...x, queueKey: '', returnedForDates: { reason, by: myName(), at: Date.now() } };
  }, 'Only the assigned COO can return an unsigned transfer or contractual deployment.');
}
async function resubmitHrDates(key, start, end, reason) {
  const dateValid = value => /^20\d{2}-\d{2}-\d{2}$/.test(value) && new Date(value + 'T00:00:00Z').toJSON()?.slice(0, 10) === value;
  if (!dateValid(start) || !dateValid(end) || start > end) throw new Error('Choose valid start and completion dates.');
  await updateHrWorkflow(key, x => {
    if (!x.returnedForDates || !canMaintainHrRequest(x) || norm(x.createdBy) !== norm(myName())) return;
    const employees = Object.fromEntries(Object.entries(x.employees || {}).map(([id, row]) =>
      [id, { ...row, startDay: start, endDay: end, days: durationDays(start, end) }]));
    const revision = { start: x.startDay, end: x.endDay, newStart: start, newEnd: end, reason, by: myName(), at: Date.now(), returned: x.returnedForDates };
    return { ...x, startDay: start, endDay: end, days: durationDays(start, end), employees, revision,
      changes: { ...(x.changes || {}), ['resubmitted-' + revision.at]: { ...revision, what: 'Dates changed and resubmitted' } },
      returnedForDates: null, attention: x.signers.coo, queueKey: x.signers.coo + '|Waiting' };
  }, 'Only the submitting HR user can resubmit a request returned by the COO.');
}
async function requestHrRemoval(key, reason) {
  await updateHrWorkflow(key, x => {
    if (!canMaintainHrRequest(x) || x.status !== 'Active' || !Object.keys(x.signs || {}).length || x.removalRequest?.status === 'Pending') return;
    return { ...x, queueKey: 'HR|Removal', removalRequest: { status: 'Pending', reason, by: myName(), at: Date.now() } };
  }, 'Only HR can request removal of a signed request.');
}
async function decideHrRemoval(key, approve) {
  const x = await updateHrWorkflow(key, request => {
    if (!isSuper() || request.removalRequest?.status !== 'Pending') return;
    if (approve && request.extension && request.extensionAppliedAt) {
      throw new Error('A previously applied extension must be corrected on its original request before removal.');
    }
    const decision = { by: myName(), at: Date.now() };
    return { ...request, queueKey: '', removalRequest: { ...request.removalRequest, status: approve ? 'Approved' : 'Declined', decision },
      ...(approve ? { removed: decision, queueKey: '' } : {}) };
  }, 'Only Super Admin can decide a pending HR removal request.');
  if (approve) await syncMe(key, x, { strict: true });
}
async function remove(entry) {
  if (!myName()) throw new Error('Sign in before deleting a request.');
  const ref = hdb().ref(ROOT + '/' + entry.key);
  const cur = (await ref.once('value')).val();
  if (cur && !cur.test) {
    await updateHrWorkflow(entry.key, x => {
      if (!isHrStaff() || x.status !== 'For COO' || Object.keys(x.signs || {}).length || norm(x.createdBy) !== norm(myName())) return;
      return { ...x, removed: { by: myName(), at: Date.now() }, queueKey: '' };
    }, 'Only the submitting HR user can discard an unsigned request.');
    return;
  }
  if (!ownsHrTest(cur)) throw new Error('Only the owner can delete a test request.');
  if (cur?.test) {
    const updates = { [ROOT + '/' + entry.key]: null };
    Object.values(cur.employees || {}).forEach((employee) => {
      const code = String(employee?.code || '').trim();
      if (code) updates[ME + '/' + empKey(code) + '/jobs/' + entry.key] = null;
    });
    await hdb().ref().update(updates);
  } else {
    await ref.remove();
    if (cur) syncMe(entry.key, Object.assign({}, cur, { deleted: true }));
  }
  bump();
}

// ---------------------------------------------------------------- print (A4 landscape, the IBA report header)
function empList(x) { return Object.values(x.employees || {}); }
// Printed HR forms use full names (Irwin 21-Dec-2026). Key = app user name, lower case.
const PRINT_NAMES = { 'hamad': 'Mr. Hamad', 'e.ali': 'Engr. Ali', 'e. ali': 'Engr. Ali' };
// p641: under the signature boxes these people's names are hidden (everyone knows them); the title shows alone.
const PRINT_HIDE_SIGNER = new Set(['hamad', 'e.ali', 'e. ali']);
function printName(v) { const t = String(v || '').trim(); return PRINT_NAMES[t.toLowerCase()] || t; }
function printSigner(v) { const t = String(v || '').trim(); return PRINT_HIDE_SIGNER.has(t.toLowerCase()) ? '' : printName(t); }
function signBox(x, s) {
  const g = (x.signs || {})[s.k];
  const who = printSigner((x.signers || {})[s.k]);
  let inner = '';
  if (g && g.how === 'screen') inner = `<span class="stamp">Approved ${esc(day(g.at))}<br>${esc(g.esn || '')}</span>`;
  else if (g && g.how === 'paper') inner = `<span class="ppr">${esc(paperBy(g, s))}</span>`; // p803 (martin): MD line = "MD signed · confirmed by <HR officer>", nothing more
  else if (s.k === 'md' && x.mdWaiver) inner = `<span class="ppr">Signature not required · COO${printSigner(x.mdWaiver.by) ? ' ' + esc(printSigner(x.mdWaiver.by)) : ''}</span>`;
  return `<div class="sg"><div class="sp">${inner}</div><div class="ln">${esc(s.label)}${who ? '<small>' + esc(who) + '</small>' : ''}</div></div>`;
}
const MANPOWER_FIELDS = [
  { input: 'pm', key: 'presentManpower', label: 'DW' },
  { input: 'cn', key: 'presentCN', label: 'CN' },
  { input: 'indirect', key: 'presentIndirect', label: 'Indirect' }
];
const manpowerCount = (value) => Math.max(0, Math.round(num(value)));
function manpowerCategory(employee) {
  if (norm(employee.direct) === 'indirect') return 'indirect';
  const wages = norm(employee.wages);
  if (wages === 'cn' || wages === 'cw') return 'cn'; // p608: old CW = CN
  if (wages === 'dw' || /^daily wages?$/.test(wages)) return 'pm';
  return '';
}
function manpowerTotal(request, incoming) {
  return MANPOWER_FIELDS.reduce((sum, item) => sum + manpowerCount(request[item.key]), incoming);
}
function formHtml(x, { draft = false } = {}) {
  const emps = empList(x), n = emps.length, rows = Math.max(n, 8);
  const formTitle = x.extension ? 'Manpower Extension Request Form' : x.contractual ? 'Contractual Manpower Deployment Request Form' : 'Manpower Transfer Request Form';
  const body = Array.from({ length: rows }, (_, i) => {
    const e = emps[i];
    if (!e) return '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
    const a = e.startDay || x.startDay, b = e.endDay || x.endDay, d = durationDays(a, b);
    return `<tr><td class="c">${i + 1}</td><td class="c">${esc(employeeCode(e.code))}</td><td>${esc(String(e.name).toUpperCase())}</td><td class="c">${esc(String(e.designation).toUpperCase())}</td><td class="task">${esc(e.task || x.task || '')}</td><td class="c">${esc(day(a))}</td><td class="c">${esc(day(b))}</td><td class="c">${esc(isFinite(d) ? d : x.days)}</td></tr>`;
  }).join('');
  const css = `@page{size:A4 landscape;margin:9mm 10mm}*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#1f2937;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.hd{display:flex;align-items:center;gap:12px;padding-bottom:9px;border-bottom:2px solid #0b3a5b}.hd img{height:34px;width:auto}.hd .ti{margin-left:auto;text-align:right}.hd .ti b{display:block;font-size:13pt;color:#111827}.hd .ti span{display:block;margin-top:2px;font-size:7.5pt;color:#64748b}
.site{display:flex;justify-content:space-between;gap:12px;margin:12px 0 8px;font-size:9.5pt}.site b{color:#0f172a}
table{width:100%;border-collapse:collapse;font-size:8.4pt}th{background:#0b3a5b;color:#fff;font-size:7.4pt;text-transform:uppercase;padding:5px 4px;border:1px solid #2a5878}
td{border:1px solid #9aa5b1;padding:4px 5px;height:19px;vertical-align:middle}td.c{text-align:center}td.task{font-size:8.4pt}
.tot{display:flex;justify-content:flex-end;margin-top:10px}.tot table{width:auto}.tot td{font-size:8.6pt;padding:4px 10px}
.rq{margin:14px 0 4px;font-size:9.5pt}.rq small{display:block;margin:2px 0 0 88px;color:#475569}
.sgs{display:grid;grid-template-columns:repeat(2,1fr);gap:36px;margin-top:18px}.sg{text-align:center}.sp{height:46px;display:flex;align-items:flex-end;justify-content:center}
.ln{border-top:1px solid #334155;padding-top:4px;font-size:9pt}.ln small{display:block;font-size:7.5pt;color:#64748b}
.stamp{display:inline-block;border:1.5px solid #0a7a8a;color:#0a7a8a;border-radius:4px;padding:2px 8px;font-size:7.5pt;font-weight:700;line-height:1.3}
.ppr{font-size:7.5pt;color:#64748b}
.cm{margin-top:16px;border:1px solid #9aa5b1;min-height:42px;padding:5px 7px;font-size:8.6pt}.cm b{display:block;font-size:8pt;color:#475569;margin-bottom:2px}
@media screen{body{padding:14px}}`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(x.reqNo || formTitle)}</title><style>${css}</style></head><body>
<div class="hd"><img src="${LOGO}" alt="" onerror="this.remove()"><div class="ti"><b>${esc(formTitle)}</b><span>${draft ? (x.test ? 'TEST MODE · Draft' : 'Draft · Before submission') : esc(x.reqNo || '') + ' · ' + esc(day(Date.now())) + (myName() ? ' · Printed by ' + esc(myName()) : '')}</span></div></div>
<div class="site">${x.extension ? `<span>Original transfer: <b>${esc(x.extension.reqNo)}</b></span>` : `<span>Present Site: <b>${esc(x.fromSite && x.fromSite.code)}</b>${x.fromSite && x.fromSite.name ? " · " + esc(x.fromSite.name) : ""}</span>`}<span>Site Name: <b>${esc(x.toSite && x.toSite.name)}</b></span><span>Site Code: <b>${esc(x.toSite && x.toSite.code)}</b></span></div>
<table><thead><tr><th style="width:4%">SN</th><th style="width:9%">Employee Code</th><th style="width:20%">Employee Name</th><th style="width:13%">Designation</th><th>Assigned Task</th><th style="width:9%">Transfer Start Date</th><th style="width:9%">Completion Date</th><th style="width:6%">Duration</th></tr></thead><tbody>${body}</tbody></table>
<div class="tot"><table>${MANPOWER_FIELDS.map(({ key, label }) => `<tr><td>Total Present ${key === "presentManpower" && x.presentCN == null && x.presentIndirect == null ? "Direct" : label} Manpower at site:</td><td><b>${esc(manpowerCount(x[key]))}</b></td></tr>`).join("")}<tr><td>${x.extension ? "Total:" : "Total (including " + n + " incoming):"}</td><td><b>${esc(manpowerTotal(x, x.extension ? 0 : n))}</b></td></tr></table></div>
<div class="rq">Requested By: <b>${esc(printName(x.requestedBy))}</b>${x.requestedTitle ? '<small>' + esc(x.requestedTitle) + '</small>' : ''}</div>
<div class="sgs">${STEPS.filter((s) => s.k !== 'hrm').map((s) => signBox(x, s)).join('')}</div>
<div class="cm"><b>Comments (if any)</b>${esc(x.comments || '')}${x.decision && x.decision.note ? '<br>Rejected note: ' + esc(x.decision.note) : ''}</div>
</body></html>`;
}
function previewForm(record, draft = true) { // p814: draft false = the real form (approver's "View form")
  const dialog = document.createElement('dialog');
  dialog.id = 'iba-hr-print-preview';
  dialog.setAttribute('aria-label', 'Print preview');
  dialog.innerHTML = '<div class="iba-hr-preview-bar"><b>Print preview</b><button type="button" class="iba-hr-btn">Back to form</button></div><iframe title="Draft manpower print form" sandbox></iframe>';
  dialog.querySelector('iframe').srcdoc = formHtml(record, { draft });
  if (!draft) { dialog.querySelector('.iba-hr-preview-bar b').textContent = 'Form · ' + (record.reqNo || ''); dialog.querySelector('.iba-hr-preview-bar button').textContent = 'Back'; }
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.appendChild(dialog);
  dialog.showModal();
}
function printForm(x) {
  if (!x) return;
  const old = $('iba-hr-print'); if (old) old.remove();
  const f = document.createElement('iframe');
  f.id = 'iba-hr-print'; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open(); d.write(formHtml(x)); d.close();
  let done = false;
  const go = () => { if (done) return; done = true; try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) {} setTimeout(() => { try { f.remove(); } catch (_) {} }, 60000); };
  const img = d.querySelector('img');
  if (img && !img.complete) { img.addEventListener('load', go); img.addEventListener('error', go); setTimeout(go, 1500); } else setTimeout(go, 60);
}

// ---------------------------------------------------------------- styles (office colours: dark grey glass, teal, orange; no side stripes)
const CSS = `
.iba-hr-next{padding:10px 12px;margin:8px 0;border:1px solid #51647a;border-radius:9px}
.iba-hr-next p{margin:4px 0 8px}
.iba-hr-stages{display:flex;flex-wrap:wrap;width:fit-content;max-width:100%;gap:4px;margin:10px 0 16px;padding:4px;border:1px solid #ffffff24;border-radius:10px;background:#0a132466}
.iba-hr-stages button{display:inline-flex;align-items:center;gap:8px;min-height:34px;padding:5px 12px;font-size:13px;font-weight:600;white-space:nowrap;--stage-bg:transparent;--stage-text:#c5d0df;--stage-border:transparent}
.iba-hr-stages button:hover{--stage-bg:#ffffff0d;--stage-text:#f4f7fc}
.iba-hr-stages button[aria-pressed="true"]{--stage-bg:#ffffff16;--stage-text:#f4f7fc;--stage-border:#ffffff35}
.iba-hr-stages button:focus-visible{outline:2px solid #a2d6e1!important;outline-offset:2px}
.iba-hr-stage-count{color:#aab9cc;font-size:12px;font-variant-numeric:tabular-nums}
.iba-hr-stage-action{min-width:18px;padding:1px 4px;border-radius:12px;background:#f2c578;color:#1b2331;-webkit-text-fill-color:#1b2331;text-align:center;font-size:11px;line-height:16px}
.iba-hr-progress{width:100%;display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:3px;height:8px;margin:7px 0 4px;--fill-color:#b6c2cf}
.iba-hr-progress.scheduled{--fill-color:#efbd77}.iba-hr-progress.ongoing{--fill-color:#76d1a0}.iba-hr-progress.cancelled{--fill-color:#e78080}
.iba-hr-progress span{border-radius:2px;background:linear-gradient(to right,var(--fill-color) var(--fill),#43546a var(--fill))}
.iba-hr-queue{padding:8px;margin:0 0 10px;border:1px solid #506177;border-radius:8px}.iba-hr-queue h3{margin:0 0 8px}.iba-hr-queue summary{cursor:pointer;padding:5px}
#iba-hr-dim{--iba-mg-shadow:none;position:fixed;inset:0;z-index:2147481500;background:none;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
#iba-hr-dim[hidden]{display:none}
#iba-hr-print-preview{width:min(1180px,calc(100vw - 32px));height:min(850px,calc(100vh - 32px));border:1px solid #41556b;border-radius:12px;background:#172130;color:#edf5ff;padding:0;overflow:hidden}
#iba-hr-print-preview[open]{display:flex;flex-direction:column}
#iba-hr-print-preview::backdrop{background:rgba(5,12,20,.48)}
#iba-hr-print-preview .iba-hr-preview-bar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 14px}
#iba-hr-print-preview iframe{width:100%;flex:1;min-height:0;border:0;background:#fff}
#iba-hr-home [data-iba-hr-preview]{container:hr-preview / inline-size}
@layer iba-ui{
  html body.iba-shell-on #workdesk-view .workdesk-main:has(#iba-hr-home:not(.hidden)){
    box-sizing:border-box!important;padding:12px!important
  }
  html body.iba-shell-on #workdesk-view #workdesk-content-area:has(>#iba-hr-home:not(.hidden)),
  html body.iba-shell-on #workdesk-view #iba-hr-home,
  html body.iba-shell-on #workdesk-view #iba-hr-home [data-iba-hr-preview],
  html body.iba-shell-on #workdesk-view #iba-hr-home #iba-hr-dim{
    box-sizing:border-box!important;width:100%!important;height:100%!important;
    min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;
    margin:0!important;padding:0!important;background:none!important;border:0!important;
    box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important
  }
  html body.iba-shell-on #workdesk-view #iba-hr-home #iba-hr-dim{position:static!important;inset:auto!important;z-index:auto!important;display:block!important}
  html body.iba-shell-on #workdesk-view #iba-hr-home #iba-hr-dim[hidden]{display:none!important}
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win{
    box-sizing:border-box!important;width:100%!important;height:100%!important;
    min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;
    display:flex!important;flex-direction:column!important;box-shadow:none!important;
    filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important
  }
}
@layer iba-ui{
  html body.iba-shell-on #workdesk-view #iba-hr-home #iba-hr-dim:not([hidden]):has(>.iba-hr-win){
    display:grid!important;place-items:center!important;grid-template:minmax(0,1fr)/minmax(0,1fr)
  }
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win.iba-hr-entry{
    width:min(1560px,calc(100% - 32px))!important;height:auto!important;
    max-height:calc(100% - 24px)!important;overflow:auto!important
  }
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win.wide{
    width:min(1700px,calc(100% - clamp(28px,3vw,56px)))!important;height:auto!important;
    min-height:min(550px,calc(100% - 32px))!important;
    max-height:min(950px,calc(100% - 32px))!important;overflow:hidden!important
  }
}
@layer iba-ui{
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win.wide.hr-deploy{
    width:calc(100% - 28px)!important;height:calc(100% - 16px)!important;
    min-height:0!important;max-height:none!important;margin-inline:auto!important;
    background:none!important;border:0!important;box-shadow:none!important;
    filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important
  }
}
@layer iba-ui{
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win.hr-extension{
    width:min(760px,calc(100% - 28px))!important;height:auto!important;
    max-height:calc(100% - 20px)!important;overflow:auto!important
  }
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-entry.hr-extension{
    width:min(1560px,calc(100% - 32px))!important
  }
}
@layer iba-ui{
  html body.iba-shell-on #workdesk-view #iba-hr-home #iba-hr-dim[data-hr-page]:not([hidden]):has(>.iba-hr-win[role=region]){
    place-items:start center!important
  }
  html body.iba-shell-on #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim[data-hr-page]>.iba-hr-win.wide[role=region]{
    width:calc(100% - 28px)!important;height:calc(100% - 24px)!important;
    min-height:0!important;max-height:none!important;margin-block:12px!important
  }
}
#iba-hr-home .iba-hr-win>.iba-hr-hd{flex:none}
#iba-hr-home .iba-hr-entry>:is(.iba-hr-entry-grid,.iba-hr-err,.iba-hr-ft){flex:none}
#iba-hr-home .iba-hr-entry>.iba-hr-ft{margin-top:10px}
#iba-hr-home .iba-hr-win.wide{overflow:hidden}
#iba-hr-dim>.iba-hr-win.iba-hr-entry{width:min(1560px,100%);container:hr-entry / inline-size;padding:16px 18px}
.iba-hr-entry-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.12fr) minmax(0,.8fr);grid-template-areas:"details employees approvals";gap:14px;align-items:start}
.iba-hr-entry-grid>section{min-width:0;padding:0 12px 0 0;border-right:1px solid rgba(160,200,228,.18)}
.iba-hr-entry-grid>section:last-child{padding-right:0;border-right:0}
.iba-hr-entry-details{grid-area:details}
.iba-hr-entry-employees{grid-area:employees}
.iba-hr-entry-approvals{grid-area:approvals}
.iba-hr-entry-grid h3{margin:0 0 12px;font-size:13px;letter-spacing:.02em;color:#C9DFEE}
.iba-hr-entry-grid .iba-hr-grid{gap:7px;margin-bottom:8px}
.iba-hr-entry-grid .iba-hr-signers{display:grid;grid-template-columns:minmax(0,1fr);gap:7px;margin-bottom:8px}
.iba-hr-entry-grid .iba-hr-f{gap:3px}
.iba-hr-entry-total{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid rgba(160,200,228,.18);font-size:12px}.iba-hr-entry-total output{font-size:16px;font-weight:700}
.iba-hr-entry-grid .iba-hr-f :is(input,select){height:34px;min-width:0;padding-inline:8px}
.iba-hr-entry-grid .iba-hr-f textarea{min-height:48px;padding:5px 8px}
.iba-hr-entry-grid .iba-hr-hand{grid-template-columns:minmax(0,.7fr) minmax(0,1fr) minmax(0,1.25fr) auto}
.iba-hr-entry-grid .iba-hr-hand :is(input,button),.iba-hr-entry-grid .iba-hr-task-line button{height:34px;white-space:nowrap}
.iba-hr-entry-grid .iba-hr-task-line{display:flex;gap:6px}
.iba-hr-same{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-size:13px;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;cursor:pointer;flex:none}
.iba-hr-same input{width:18px!important;height:18px!important;accent-color:#3FB8C8;margin:0}
.iba-hr-entry-grid [data-chips]{max-height:min(200px,27vh);overflow:auto}
.iba-hr-entry-grid .iba-hr-pick{max-height:105px}
.iba-hr-entry .iba-hr-hd{margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid rgba(160,200,228,.18)}
.iba-hr-entry .iba-hr-ft{flex-wrap:wrap;padding-top:10px;border-top:1px solid rgba(160,200,228,.18)}
@layer iba-ui{
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim>.iba-hr-win,
  html body #iba-hr-dim>.iba-hr-win.iba-hr-entry{
    background:var(--iba-mg-bg,rgba(23,33,48,.88))!important;box-shadow:none!important;
    border:1px solid rgba(160,200,228,.24)!important;border-radius:16px!important;color:#EDF4F9!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .iba-hr-entry :is(input,select,textarea),
  html body #iba-hr-dim .iba-hr-entry :is(input,select,textarea){
    background:#102235!important;color:#EDF4F9!important;-webkit-text-fill-color:#EDF4F9!important;
    border:1px solid rgba(160,200,228,.27)!important;box-shadow:none!important;color-scheme:dark
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .iba-hr-entry :is(input,textarea)::placeholder{
    color:#A5B8C7!important;-webkit-text-fill-color:#A5B8C7!important;opacity:1
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim :is(.iba-hr-btn,.iba-hr-x,.iba-hr-seg button){
    background:#1A3449!important;border:1px solid rgba(160,200,228,.25)!important;
    color:#EAF4F8!important;-webkit-text-fill-color:#EAF4F8!important;box-shadow:none!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim :is(.iba-hr-btn[aria-pressed=true],.iba-hr-seg button[aria-pressed=true]){
    background:#205064!important;border-color:#4BA9B5!important;color:#E8FBFF!important;-webkit-text-fill-color:#E8FBFF!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .iba-hr-btn.ok{
    background:#7FE3D6!important;border-color:#7FE3D6!important;color:#08251F!important;-webkit-text-fill-color:#08251F!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim :is(button,input,select,textarea):focus-visible,
  html body #iba-hr-dim .iba-hr-entry :is(button,input,select,textarea):focus-visible{outline:2px solid #7FE3D6!important;outline-offset:2px}
}
@container hr-entry (max-width:940px){
  .iba-hr-entry-grid{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-areas:"details employees" "approvals employees";gap:10px}
  .iba-hr-entry-grid .iba-hr-signers{grid-template-columns:repeat(3,minmax(0,1fr))}
  .iba-hr-entry-grid>section{padding-right:0;border-right:0}
}
@container hr-entry (max-width:540px){
  .iba-hr-entry-grid{grid-template-columns:minmax(0,1fr);grid-template-areas:"details" "employees" "approvals"}
  .iba-hr-entry-grid .iba-hr-grid.g3,.iba-hr-entry-grid .iba-hr-signers,.iba-hr-entry-grid .iba-hr-hand{grid-template-columns:repeat(2,minmax(0,1fr))}
}
body.iba-shell-on #workdesk-view #iba-hr-home .iba-hr-win :is(h2,h3,h4){color:#E9EEF1!important;-webkit-text-fill-color:#E9EEF1!important}
#iba-hr-home .iba-hr-hd{flex-wrap:wrap}
#iba-hr-home .iba-hr-hd h2{border:0;padding:0;margin:0}
#iba-hr-home .iba-hr-win p{color:#B3C0C8!important;-webkit-text-fill-color:#B3C0C8!important}
#iba-hr-home .iba-hr-schtop{flex-wrap:wrap}
@container hr-preview (max-width:620px){
  #iba-hr-home .iba-hr-win.wide>.iba-hr-two{flex-direction:column;overflow:auto}
  #iba-hr-home .iba-hr-win.wide :is(.iba-hr-list,.iba-hr-side){flex:none;width:100%;overflow:visible}
}
#iba-hr-dim *{box-sizing:border-box}
.iba-hr-win{width:min(760px,100%);max-height:calc(100vh - 40px);overflow:auto;background:#172130;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:20px 22px;color:#E9EEF1;font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;animation:ibaHrIn .2s ease-out}
.iba-hr-win.wide{width:min(1180px,100%);height:min(720px,calc(100vh - 40px));display:flex;flex-direction:column;overflow:hidden}
@media (min-width:769px){body.iba-office-on .iba-hr-win.wide{width:90vw;height:90vh;max-width:90vw;max-height:90vh}} /* p542/p544 (martin): in the AI Office requests + schedule use 90% of the screen; main system keeps its size */
.iba-hr-win.wide>.iba-hr-two{flex:1;min-height:0;align-items:stretch;margin-top:14px}
.iba-hr-win.wide>.iba-hr-two[data-reqview]{margin-top:0}
.iba-hr-win.wide .iba-hr-list{overflow:auto;padding-right:4px;scrollbar-width:thin}
.iba-hr-win.wide .iba-hr-side{overflow:auto;position:static}
.iba-hr-request-list{display:flex;flex:1;flex-direction:column;min-width:0;min-height:0}
.iba-hr-request-list>nav,.iba-hr-request-list>.iba-hr-request-nav,.iba-hr-request-list>.iba-hr-hd{flex:none}
.iba-hr-request-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center}
.iba-hr-request-row>.iba-hr-row{min-width:0}
.iba-hr-request-row>.iba-hr-btn{white-space:nowrap}
.iba-hr-win.wide .iba-hr-request-preview{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.iba-hr-request-preview>[data-side]{min-height:0;overflow:auto;scrollbar-width:thin}
.iba-hr-approval-summary{display:flex;flex:none;flex-wrap:wrap;gap:4px 18px;margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid #ffffff20;color:#ced8e6;font-size:12px;overflow-wrap:anywhere}
.iba-hr-approval-summary[hidden]{display:none}
@media (max-width:900px){
  .iba-hr-win.wide>.iba-hr-two[data-reqview]{overflow:auto}
  .iba-hr-win.wide [data-reqview]>*,.iba-hr-win.wide [data-reqview] .iba-hr-list{flex:none;width:100%;overflow:visible}
  .iba-hr-request-preview>[data-side]{overflow:visible}
}
@container hr-preview (max-width:620px){
  #iba-hr-home .iba-hr-win.wide :is(.iba-hr-request-list,.iba-hr-request-preview){flex:none;width:100%}
  .iba-hr-request-preview>[data-side]{overflow:visible}
}
.iba-hr-tabs{margin-left:14px}
.iba-hr-sch{flex:1;min-height:0;overflow:auto;margin-top:14px;display:flex;flex-direction:column}
.iba-hr-sch[hidden],.iba-hr-two[hidden]{display:none!important}
.iba-hr-sch>.iba-hr-gantt,.iba-hr-sch>.iba-hr-schfoot{flex-shrink:0} /* p559: chart keeps every row; the page scrolls */
.iba-hr-schtop{display:flex;align-items:center;gap:8px;margin-bottom:10px}.iba-hr-schtop>b{min-width:110px;text-align:center;font-size:15px}
.iba-hr-schtop .iba-hr-btn{height:32px;padding:0 12px}
.iba-hr-schtop .lg{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;color:#B3C0C8;-webkit-text-fill-color:#B3C0C8}
.iba-hr-schtop .lg i{width:14px;height:10px;border-radius:3px;display:inline-block;margin-left:8px}
.iba-hr-schtop .lg i.act,.iba-hr-gantt .bar.act{background:#3FB8C8}
.iba-hr-schtop .lg i.wait,.iba-hr-gantt .bar.wait{background:#F7A531}
.iba-hr-schtop .lg i.done,.iba-hr-gantt .bar.done{background:#6B7780}
.iba-hr-gantt{display:grid;grid-template-columns:200px minmax(0,1fr);border:1px solid rgba(255,255,255,.08);border-radius:12px;overflow:auto;min-width:0}
.iba-hr-gantt>.who{position:sticky;left:0;z-index:2;background:rgba(36,42,48,.98);padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;justify-content:center;min-width:0}
.iba-hr-gantt>.who b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.iba-hr-gantt>.who small{font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iba-hr-gantt>.who.hd{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-gantt>.days{display:grid;position:relative;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.06);min-width:calc(var(--n) * 26px);background-image:linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px);background-size:calc(100% / var(--n)) 100%}
.iba-hr-gantt>.days.hd{position:sticky;top:0;z-index:1;background-color:rgba(36,42,48,.98);padding:4px 0}
.iba-hr-gantt>.days.hd span{text-align:center;font-size:12px;font-weight:600;line-height:1.1;grid-row:1}.iba-hr-gantt>.days.hd small{display:block;font-size:9.5px;color:#8A97A0;-webkit-text-fill-color:#8A97A0;font-weight:500}
.iba-hr-gantt>.days.hd span.fri{color:#8A97A0;-webkit-text-fill-color:#8A97A0}.iba-hr-gantt>.days.hd span.now{color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-hr-gantt .today{grid-row:1;height:3px;align-self:end;background:#F7A531;border-radius:2px}
.iba-hr-gantt .bar{grid-row:1;height:26px;margin:0 1px;border:0;border-radius:7px;color:#06262b;-webkit-text-fill-color:#06262b;font:600 12px/26px Inter,"Segoe UI",sans-serif;padding:0 8px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}
.iba-hr-gantt .bar.wait{color:#2a1a00;-webkit-text-fill-color:#2a1a00}.iba-hr-gantt .bar.done{color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-gantt .bar:hover{filter:brightness(1.1)}
/* p559 (martin's sample): status colours, dashed first dates, red today line, site buttons, Changes + Status colours under the chart */
.iba-hr-gantt .bar.soon,.iba-hr-schfoot .pl.soon{background:#F7A531;color:#2a1800;-webkit-text-fill-color:#2a1800}
.iba-hr-gantt .bar.wait,.iba-hr-schfoot .pl.wait{background:#B98A3E;color:#1f1300;-webkit-text-fill-color:#1f1300}
.iba-hr-gantt .bar.next,.iba-hr-schfoot .pl.next{background:rgba(63,184,200,.12);box-shadow:inset 0 0 0 1.5px #3FB8C8;color:#9fe6ef;-webkit-text-fill-color:#9fe6ef}
.iba-hr-gantt .bar.end,.iba-hr-schfoot .pl.end{background:#E0645A;color:#fff;-webkit-text-fill-color:#fff}
.iba-hr-schfoot .pl.act{background:#3FB8C8;color:#06262b;-webkit-text-fill-color:#06262b}.iba-hr-schfoot .pl.done{background:#6B7780;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-gantt .ghost{grid-row:1;height:26px;margin:0 1px;border:1.5px dashed rgba(233,238,241,.45);border-radius:7px;pointer-events:auto}
.iba-hr-gantt .days>.tl{grid-row:1;justify-self:center;align-self:stretch;width:2px;margin:-6px 0;background:#E0645A;pointer-events:none;z-index:1}
#iba-hr-dim .iba-hr-sites{display:flex;align-items:center;gap:8px;margin-left:auto}
@layer iba-ui{
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim select[data-sched-site],
  html body #iba-hr-dim select[data-sched-site]{
    box-sizing:border-box;width:min(240px,55vw)!important;min-width:0;
    height:32px!important;min-height:0!important;margin:0!important;padding:3px 8px!important
  }
}
.iba-hr-schfoot{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:14px}
.iba-hr-schfoot>div{border:1px solid rgba(255,255,255,.08);border-radius:12px;padding:12px 14px;min-width:0}
.iba-hr-schfoot h4{margin:0 0 10px;font-size:14px;color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}
.iba-hr-schfoot .chg{background:rgba(255,255,255,.04);border-radius:9px;padding:8px 10px;margin-bottom:8px;display:flex;flex-direction:column;gap:2px}
.iba-hr-schfoot .chg small{font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}.iba-hr-schfoot .chg span{font-size:12px;color:#C9D3DA;-webkit-text-fill-color:#C9D3DA}
.iba-hr-schfoot .lgd>div{display:flex;align-items:center;gap:8px;margin-bottom:7px;font-size:13px}
.iba-hr-schfoot .pl{display:inline-block;min-width:96px;text-align:center;padding:2px 8px;border-radius:7px;font-size:11px;font-weight:700}
.iba-hr-schfoot .pl.ghost{border:1.5px dashed rgba(233,238,241,.5);color:#C9D3DA;-webkit-text-fill-color:#C9D3DA}.iba-hr-schfoot .pl.today{border-left:2px solid #E0645A;color:#F3A39C;-webkit-text-fill-color:#F3A39C}
.iba-hr-chg{margin:8px 0;padding:10px;border:1px solid rgba(63,184,200,.35);border-radius:10px;display:grid;grid-template-columns:1fr 1fr;gap:8px}
.iba-hr-chg .w{grid-column:1/-1}.iba-hr-emps .ch{white-space:nowrap;text-align:right}.iba-hr-emps .ch button{font-size:11px;padding:3px 8px;margin-left:4px}
.iba-hr-emps .was{display:block;font-size:11px;color:#E0A39C;-webkit-text-fill-color:#E0A39C}
@media (max-width:900px){.iba-hr-schfoot{grid-template-columns:1fr}}
.iba-hr-blank{height:100%;min-height:260px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;color:#B3C0C8;-webkit-text-fill-color:#B3C0C8}
.iba-hr-blank i{font-size:34px;color:#3FB8C8;-webkit-text-fill-color:#3FB8C8;opacity:.85}
.iba-hr-blank b{font-size:16px;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-blank p{margin:0;max-width:320px;font-size:13px}
@keyframes ibaHrIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.iba-hr-win h2{margin:0;font:700 20px "Space Grotesk",Inter,sans-serif;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-win h3{margin:16px 0 8px;font-size:13px;font-weight:700;color:#B3C0C8;-webkit-text-fill-color:#B3C0C8}
.iba-hr-hd{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.iba-hr-pill{font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;background:rgba(63,184,200,.16);color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}
.iba-hr-pill.o{background:rgba(247,165,49,.16);color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-hr-pill.r{background:rgba(229,103,92,.16);color:#E5675C;-webkit-text-fill-color:#E5675C}
.iba-hr-pill.g{background:rgba(255,255,255,.08);color:#B3C0C8;-webkit-text-fill-color:#B3C0C8}
.iba-hr-x{margin-left:auto;background:none;border:0;color:#9AA7B0;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px}
.iba-hr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:12px}
.iba-hr-grid.g3{grid-template-columns:repeat(3,minmax(0,1fr))}
.iba-hr-f{display:flex;flex-direction:column;gap:5px;font-size:12px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;margin:0}
.iba-hr-f input,.iba-hr-f select,.iba-hr-f textarea{height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.3);color:#fff;-webkit-text-fill-color:#fff;font:inherit;font-size:14px;outline:none;width:100%;color-scheme:dark}
.iba-hr-f textarea{height:auto;padding:9px 12px;resize:vertical}
.iba-hr-xbox{position:relative;display:block;min-width:0;flex:1 1 auto}
.iba-hr-xbox>:is(input,select,textarea){padding-right:26px!important;margin:0!important;display:block}
.iba-hr-xbox>select{padding-right:40px!important}
.iba-hr-xbox>button.iba-hr-x{position:absolute;right:5px;top:0;bottom:0;margin:auto 0;transform:none;width:20px!important;height:20px!important;min-width:0;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#cfd8de;-webkit-text-fill-color:#cfd8de;font-size:14px;line-height:20px;text-align:center;cursor:pointer;opacity:.6}
.iba-hr-xbox>button.iba-hr-x.sel{right:24px}.iba-hr-xbox>button.iba-hr-x.dt{right:30px}.iba-hr-xbox>button.iba-hr-x.ta{top:8px;bottom:auto;margin:0}
.iba-hr-xbox>button.iba-hr-x:hover{opacity:1;background:#F7A531;color:#111;-webkit-text-fill-color:#111}
.iba-hr-f :is(input,select,textarea):focus{border-color:#3FB8C8;box-shadow:0 0 0 3px rgba(63,184,200,.18)}
.iba-hr-f select option{background:#20262c;color:#fff}
.iba-hr-hint{font-size:12px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(48,56,63,.9);color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;font:700 14px Inter,sans-serif;cursor:pointer;white-space:nowrap}
.iba-hr-btn:disabled{opacity:.45;cursor:default}
.iba-hr-btn.ok{background:#3FB8C8;border-color:#3FB8C8;color:#06151a;-webkit-text-fill-color:#06151a;font-weight:800}
.iba-hr-btn.or{background:#F7A531;border-color:#F7A531;color:#2a1800;-webkit-text-fill-color:#2a1800}
.iba-hr-btn.t{color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}
.iba-hr-btn.rej{background:none;border-color:rgba(229,103,92,.45);color:#E5675C;-webkit-text-fill-color:#E5675C}
.iba-hr-btn.ghost{background:none}
.iba-hr-seg{display:flex;gap:6px;flex-wrap:wrap}
.iba-hr-seg button{height:38px;padding:0 14px;border-radius:999px;border:1px solid rgba(255,255,255,.12);background:none;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;font:600 13px Inter,sans-serif;cursor:pointer}
.iba-hr-seg button[aria-pressed=true]{background:rgba(63,184,200,.16);border-color:rgba(63,184,200,.5);color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}
#iba-hr-dim .iba-hr-request-nav{display:flex;align-items:baseline;justify-content:space-between;gap:8px 24px;flex-wrap:wrap;margin:0 0 14px;border-bottom:1px solid rgba(160,180,204,.2)}
#iba-hr-dim .iba-hr-request-nav nav{display:flex;gap:clamp(10px,2vw,26px);flex-wrap:wrap}
html body #iba-hr-dim .iba-hr-request-nav button{appearance:none;box-shadow:none!important;border:0!important;border-radius:0!important;font:500 14px/1.3 Inter,system-ui,sans-serif;min-height:38px;padding:4px 0 8px;cursor:pointer}
html body #iba-hr-dim .iba-hr-request-nav button[aria-pressed=true]{font-weight:700;text-decoration:underline;text-underline-offset:8px}
#iba-hr-dim .iba-hr-request-status{display:flex;align-items:center;gap:8px;color:#d4dbe5;font-size:13px;margin-bottom:6px}
#iba-hr-dim .iba-hr-request-status select{width:auto;min-height:32px;font:inherit;padding:3px 24px 3px 8px;border:1px solid rgba(220,225,235,.3);border-radius:5px;color-scheme:dark}
#iba-hr-dim .iba-hr-request-nav button:focus-visible{outline:2px solid #75dfd3;outline-offset:3px}
#iba-hr-dim .iba-hr-history-picker{display:flex;align-items:flex-end;gap:8px 12px;flex-wrap:wrap;margin:0 0 12px;padding:11px 12px;border:1px solid #ffffff24;border-radius:10px;background:#10192b80}
#iba-hr-dim .iba-hr-history-picker label{display:grid;gap:4px;flex:1 1 115px;min-width:0;margin:0;color:#d1dbea;font-size:12px;font-weight:600}
#iba-hr-dim .iba-hr-history-picker label:first-child{flex-basis:155px}
#iba-hr-dim .iba-hr-history-picker :is(input,select,button){box-sizing:border-box;height:34px;min-height:34px;margin:0!important;padding:0 9px!important;border-radius:6px!important;font-size:13px}
#iba-hr-dim .iba-hr-history-picker :is(input,select){width:100%;color-scheme:dark}
#iba-hr-dim .iba-hr-history-message{margin:0;padding:8px 2px;color:#c4cfdf;font-size:13px}
.iba-hr-chips{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 6px}
.iba-hr-chip{display:inline-flex;align-items:center;gap:6px;background:rgba(63,184,200,.14);border-radius:999px;padding:4px 5px 4px 12px;font-size:13px;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-chip small{color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-chip button{width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.3);color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;cursor:pointer;padding:0}
.iba-hr-er,.iba-hr-picked-head{display:grid;grid-template-columns:minmax(0,1.1fr) 70px minmax(0,1fr) 30px;gap:8px}
.iba-hr-picked-head{padding:0 6px 5px 10px;color:#b8c6d4;font-size:12px}
#iba-hr-dim .iba-hr-entry :is(select[data-wage],select[data-ext-wage]){
  min-width:0!important;height:32px!important;min-height:0!important;padding:3px 6px!important;margin:0!important
}
#iba-hr-dim .iba-hr-entry select[data-ext-wage]{width:70px!important}
.iba-hr-er{gap:8px;align-items:center;background:rgba(63,184,200,.08);border-radius:10px;padding:6px 6px 6px 10px;margin-bottom:6px}
.iba-hr-er b{display:block;font-size:13px;color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.iba-hr-er small{font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-er input{height:34px;padding:0 10px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.3);color:#fff;-webkit-text-fill-color:#fff;font:13px Inter,sans-serif;width:100%}
.iba-hr-er button{width:26px;height:26px;border-radius:50%;border:0;background:rgba(0,0,0,.3);color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;cursor:pointer;padding:0}
.iba-hr-pick{max-height:180px;overflow:auto;border:1px solid rgba(255,255,255,.1);border-radius:10px;margin-top:6px}
.iba-hr-pick button{display:flex;gap:10px;width:100%;text-align:left;padding:8px 10px;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.06);color:#E9EEF1;-webkit-text-fill-color:#E9EEF1;font:13px Inter,sans-serif;cursor:pointer}
.iba-hr-pick .vac{color:#F7A531;-webkit-text-fill-color:#F7A531;font-style:normal;font-weight:700}
.iba-hr-pick button:hover,.iba-hr-pick button:focus{background:rgba(255,255,255,.06)}
.iba-hr-pick em{font-style:normal;margin-left:auto;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;font-size:12px}
.iba-hr-hand{display:grid;grid-template-columns:110px minmax(0,1fr) minmax(0,1fr) auto;gap:6px;margin-top:6px}
.iba-hr-hand[hidden]{display:none!important}
.iba-hr-hand input{height:36px;padding:0 10px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.3);color:#fff;-webkit-text-fill-color:#fff;font:13px Inter,sans-serif}
.iba-hr-hand .iba-hr-btn{height:36px}
.iba-hr-ft{display:flex;align-items:center;gap:10px;margin-top:8px}
.iba-hr-ft .iba-hr-hint{flex:1}
.iba-hr-err{color:#FCA5A5;-webkit-text-fill-color:#FCA5A5;font-size:13px;min-height:18px;margin-top:6px}
.iba-hr-two{display:flex;gap:18px;align-items:flex-start}
.iba-hr-contract-term{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:5px}
.iba-hr-contract-term>*{min-width:0;width:100%}
.iba-hr-list{flex:1;min-width:0}
#iba-hr-dim .iba-hr-win.hr-deploy{--iba-mg-card:rgba(5,13,25,.84);width:100%;height:100%;max-width:none;max-height:none;background:none;border:0;box-shadow:none;container:hr-deploy / inline-size}
#iba-hr-dim .hr-deploy.wide [data-deployment]{
  display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden
}
.hr-deploy [data-deployment]>:not(.hr-deploy-grid){flex:none}
.hr-deploy-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 12px}
.hr-deploy-metrics>*,.hr-deploy-panel{background:var(--iba-mg-card,rgba(23,33,48,.88));border:1px solid #344457;border-radius:12px;color:#eaf0f7}
.hr-deploy-metrics>*{padding:10px 12px;text-align:left;font:inherit}
.hr-deploy-metrics strong{display:block;font-size:24px;margin-top:4px;font-variant-numeric:tabular-nums}
.hr-deploy-metrics button[aria-pressed=true]{--iba-mg-card:rgba(10,36,43,.9);background:var(--iba-mg-card);border-color:#63c9bd}
@layer iba-ui{
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .hr-deploy-metrics button[data-deploy-group],
  html body #iba-hr-dim .hr-deploy-metrics button[data-deploy-group]{
    color:#edf5ff!important;-webkit-text-fill-color:currentColor!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .hr-deploy-metrics button[data-deploy-group] strong,
  html body #iba-hr-dim .hr-deploy-metrics button[data-deploy-group] strong{
    color:#edf5ff!important;-webkit-text-fill-color:currentColor!important
  }
  html body #workdesk-view#workdesk-view #iba-hr-home #iba-hr-dim .hr-deploy-metrics button[data-deploy-group][aria-pressed=true] strong,
  html body #iba-hr-dim .hr-deploy-metrics button[data-deploy-group][aria-pressed=true] strong{
    color:#a0f4e5!important;-webkit-text-fill-color:currentColor!important
  }
}
.hr-deploy-grid{display:grid;grid-template-columns:minmax(0,2.15fr) minmax(0,1fr);gap:12px;align-items:stretch;flex:1;min-height:0}
.hr-deploy-grid.hr-deploy-single{grid-template-columns:minmax(0,1fr)}
.hr-deploy-panel{overflow:hidden;min-width:0}
.hr-deploy-panel[hidden]{display:none}
.hr-deploy-tools{padding:10px 12px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.hr-deploy-tools h3{margin:0 auto 0 0}
.hr-deploy-controls{display:grid;grid-template-columns:minmax(0,140px) minmax(0,150px);gap:8px;max-width:100%}
#iba-hr-dim .hr-deploy-controls :is(input,select){
  width:100%!important;min-width:0!important;height:30px!important;min-height:0!important;margin:0!important;
  padding:3px 8px!important;border:1px solid #48596d;border-radius:6px;
}
.hr-deploy-roster{display:flex;flex-direction:column;min-height:0}
.hr-deploy-roster [data-employee-results]{display:flex;flex-direction:column;min-height:0}
.hr-deploy-roster [data-employee-results]>:not(ul){flex:none}
#iba-hr-dim .hr-deploy-roster input[data-find-employee]{
  flex:none;width:100%!important;min-width:0!important;height:30px!important;min-height:0!important;
  padding:3px 8px!important;margin:0 0 8px!important
}
.hr-deploy-roster .hr-deploy-scroll{min-height:0;overflow:auto;overscroll-behavior:contain}
[data-site-panel]:not([hidden]){display:flex;flex-direction:column;min-height:0}
.hr-deploy-tools{flex:none}
.hr-deploy-site-list{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
.hr-deploy table{width:100%;height:min(100%,var(--hr-site-table-height,auto));border-collapse:collapse}
.hr-deploy thead tr{height:34px}
.hr-deploy :is(th,td){padding:8px 12px;text-align:left;border-bottom:0}
.hr-deploy th{position:sticky;top:0;background:#213044;font-size:13px}
.hr-deploy th:first-child{width:78px}
.hr-deploy th:last-child{width:100px}
@layer iba-ui{
  html body #iba-hr-dim .hr-deploy .hr-deploy-site-list td,
  html body #iba-hr-dim .hr-deploy .hr-deploy-site-list td button{
    font-size:15px!important;line-height:1.35!important
  }
  html body #iba-hr-dim .hr-deploy .hr-deploy-site-list th{font-size:13px!important}
}
.hr-deploy :is(th,td):last-child{text-align:right;font-variant-numeric:tabular-nums}
@layer iba-ui{
  html body #workdesk-view#workdesk-view #iba-hr-dim .hr-deploy td button,
  html body #iba-hr-dim .hr-deploy td button{
    background:transparent!important;border:0!important;box-shadow:none!important;
    color:inherit!important;-webkit-text-fill-color:currentColor!important;padding:0!important;font-weight:700!important
  }
}
.hr-deploy td button{text-align:left;font:inherit;overflow-wrap:anywhere}
.hr-deploy td:last-child{font-weight:700}
.hr-deploy-bar span,.hr-deploy-bar i{display:block;height:5px;border-radius:6px;background:#33485d}
.hr-deploy-bar i{background:#67c9bf}
.hr-deploy-roster{padding:12px;margin:0}
.hr-deploy-roster-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;padding:4px 0 8px}
.hr-deploy-roster-head h3{margin:0;padding:0;font-size:inherit;overflow-wrap:anywhere}
.hr-deploy-roster-head span{font-size:12px}
#iba-hr-dim [data-deployment] > [hidden]{display:none!important}
#iba-hr-dim [data-deployment] > .hr-site-report{flex:1;min-height:0;overflow:auto;padding:12px;border:1px solid rgba(210,220,234,.22);border-radius:10px;background:rgba(17,23,35,.86)}
.hr-site-report-tools,.hr-site-report-heading{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;padding-bottom:10px}
.hr-site-report-tools label{display:flex;align-items:center;gap:6px;margin-left:auto}
.hr-site-report-tools select{width:auto;border:1px solid #617489;border-radius:5px;font:inherit;color-scheme:dark}
.hr-site-report-heading{border-bottom:1px solid rgba(210,220,234,.22);font-size:13px}
.hr-site-report-heading strong{font-size:17px}
.hr-site-report-overview{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:8px 0}
.hr-site-report-chart{display:block;width:min(100%,480px);height:auto;margin:auto}
.hr-site-report-overview .hr-chart-summary{width:min(100%,410px);margin:0 0 0 auto;font-size:12px}
.hr-chart-summary table{width:100%;border-collapse:collapse}
.hr-chart-summary caption{text-align:left;font-weight:700;padding-bottom:4px}
.hr-chart-summary :is(th,td){text-align:left;padding:3px 7px;border-bottom:1px solid rgba(210,220,234,.22)}
.hr-chart-summary .hr-chart-number{text-align:right;font-variant-numeric:tabular-nums}
.hr-chart-summary :is(th,td):nth-child(3){border-left:1px solid rgba(210,220,234,.3)}
.hr-chart-summary p{margin:5px 0 0}
.hr-site-report-table{width:100%;border-collapse:collapse;font-size:13px}
.hr-site-report-table :is(td,th){text-align:left;padding:7px;border-bottom:1px solid rgba(210,220,234,.18);overflow-wrap:anywhere}
#iba-hr-dim .hr-site-report thead th{background:#263d55;color:#fff;-webkit-text-fill-color:#fff;font:600 12px/1.4 Inter,system-ui,sans-serif;padding:7px 9px;border-bottom:1px solid #617489}
.hr-deploy-roster ul{padding:0;margin:0;list-style:none}
.hr-deploy-roster li{padding:8px 4px;border-top:1px solid #2c3a4d;overflow-wrap:anywhere}
.hr-deploy-roster li span{display:block;color:#b5c5d5;font-size:12px}
.hr-deploy-total{color:#83e5d9}
.hr-deploy button{cursor:pointer}
.hr-deploy button:focus-visible{outline:2px solid #83e5d9;outline-offset:2px}
@container hr-deploy (max-width:760px){
  .hr-deploy-grid{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
  .hr-deploy-grid.hr-deploy-single{grid-template-rows:minmax(0,1fr)}
}
@container hr-deploy (max-width:520px){
  .hr-deploy-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
  .hr-deploy .hr-deploy-bar{display:none}
}

.iba-hr-side{flex:1.6;min-width:0;background:rgba(48,56,63,.55);border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:16px;position:sticky;top:0}
.iba-hr-row{display:grid;grid-template-columns:7.9em minmax(0,1fr) minmax(58px,auto);gap:12px;align-items:start;padding:10px 8px;border:0;border-radius:0;border-bottom:1px solid rgba(220,225,235,.18);margin:0;cursor:pointer;font-size:13px;width:100%;text-align:left;font-family:inherit}
.iba-hr-row[aria-current=true]{box-shadow:inset 2px 0 #cbd3df!important}
.iba-hr-row .c{min-width:0;overflow-wrap:anywhere}
.iba-hr-row .m{color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;font-size:12px}
.iba-hr-row .request-state{color:#c4cdda;-webkit-text-fill-color:#c4cdda;font-size:12px;text-align:right}
.iba-hr-track{display:flex;gap:4px;margin:10px 0 4px}
.iba-hr-track span{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.1)}
.iba-hr-track span.d{background:#3FB8C8}.iba-hr-track span.c{background:#F7A531}
.iba-hr-steps{display:flex;justify-content:space-between;font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;margin-bottom:10px}
.iba-hr-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:10px}
.iba-hr-meta div{background:rgba(0,0,0,.22);border-radius:10px;padding:7px 10px;min-width:0}
.iba-hr-meta small{display:block;font-size:11px;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-meta b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iba-hr-note{background:rgba(0,0,0,.22);border-radius:10px;padding:8px 10px;font-size:13px;color:#C9D3DA;-webkit-text-fill-color:#C9D3DA;margin-bottom:10px;white-space:pre-wrap}
.iba-hr-emps{width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:10px}
.iba-hr-emps td{padding:5px 6px;border-top:1px solid rgba(255,255,255,.07);color:#E9EEF1;-webkit-text-fill-color:#E9EEF1}
.iba-hr-emps td.m{color:#9AA7B0;-webkit-text-fill-color:#9AA7B0}
.iba-hr-acts{display:flex;flex-wrap:wrap;gap:8px}
.iba-hr-acts .iba-hr-btn{flex:1 1 140px}
.iba-hr-empty{text-align:center;color:#9AA7B0;-webkit-text-fill-color:#9AA7B0;padding:26px 10px;border:1px dashed rgba(255,255,255,.14);border-radius:14px}
#iba-hr-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);opacity:0;z-index:2147481600;background:#20262c;border:1px solid rgba(63,184,200,.5);color:#E9EEF1;padding:10px 16px;border-radius:12px;font:600 14px Inter,sans-serif;transition:opacity .2s,transform .2s;pointer-events:none;max-width:90vw}
#iba-hr-toast.on{opacity:1;transform:translate(-50%,0)}
html body:not(#iba-no1):not(#iba-no2) #active-task-filters > button.iba-hr-tab{--tab-color:#F7A531;--tab-text:#2a1800;font-weight:700!important}
@media (max-width:900px){.iba-hr-two{flex-direction:column}.iba-hr-side{width:100%;position:static}}
@media (max-width:620px){.iba-hr-grid,.iba-hr-grid.g3{grid-template-columns:1fr}.iba-hr-hand{grid-template-columns:1fr 1fr}}
@media (prefers-reduced-motion:reduce){.iba-hr-win{animation:none}}
`;
function style() {
  if ($('iba-hr-css')) return;
  const s = document.createElement('style'); s.id = 'iba-hr-css'; s.textContent = CSS;
  document.head.appendChild(s);
}
let dim = null;
// p536 (martin): only one form window at a time - opening this one closes New invoice / Add New Job / New Requisition / delivery / the other pop-up
function closeOtherForms(keep) {
  try { const m = document.getElementById('standard-job-modal'); if (m && !m.classList.contains('hidden') && window.closeStandardJobModal) window.closeStandardJobModal(); } catch (_) {}
  try { const t = document.getElementById('transfer-job-modal'); if (t && !t.classList.contains('hidden') && window.closeTransferModal) window.closeTransferModal(); } catch (_) {}
  try { const ig = document.getElementById('iba-ig-host'); if (ig && getComputedStyle(ig).display !== 'none') window.ibaInvGuide?.close?.(); } catch (_) {}
  ['iba-dir-dim', 'iba-hr-dim'].forEach((id) => { if (id === keep) return; const d = document.getElementById(id); if (d && !d.hidden) { d.hidden = true; d.innerHTML = ''; } });
}
function openWin(html, wide, variant = '', pageTitle = '') {
  style();
  closeOtherForms('iba-hr-dim');
  if (!dim) {
    dim = document.createElement('div'); dim.id = 'iba-hr-dim'; dim.hidden = true;
    dim.addEventListener('mousedown', (e) => { if (e.target === dim && !dim.hasAttribute('data-hr-page')) closeWin(); });
    dim.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !dim.hasAttribute('data-hr-page')) closeWin(); });
  }
  const preview = document.body.classList.contains('iba-office-on') ? null :
    document.querySelector('#iba-hr-home:not(.hidden) [data-iba-hr-preview]');
  const host = preview || document.body;
  if (dim.parentElement !== host) host.appendChild(dim);
  const inlinePage = Boolean(preview && pageTitle);
  dim.toggleAttribute('data-hr-page', Boolean(pageTitle));
  dim.innerHTML = '<div class="iba-hr-win' + (wide ? ' wide' : '') + (variant ? ' ' + variant : '') + '">' + html + '</div>';
  const view = dim.firstElementChild;
  let close = view.querySelector(':scope > .iba-hr-hd > button[aria-label="Close"]');
  if (inlinePage) {
    view.setAttribute('role', 'region');
    view.setAttribute('aria-label', pageTitle);
    close?.remove();
  } else {
    if (!preview) {
      view.setAttribute('role', 'dialog');
      view.setAttribute('aria-modal', 'true');
      if (pageTitle) view.setAttribute('aria-label', pageTitle);
    }
    if (!close && pageTitle) {
      let header = view.querySelector(':scope > .iba-hr-hd');
      if (!header) {
        view.insertAdjacentHTML('afterbegin', '<div class="iba-hr-hd"><h2>' + esc(pageTitle) + '</h2></div>');
        header = view.firstElementChild;
      }
      close = document.createElement('button');
      close.type = 'button';
      close.className = 'iba-hr-btn ghost';
      close.textContent = document.body.classList.contains('iba-office-on') ? 'Back to office' : 'Back';
      header.appendChild(close);
    }
    if (close) close.onclick = closeWin;
  }
  dim.hidden = false;
  return view;
}
function closeWin() { if (dim) { dim.hidden = true; dim.innerHTML = ''; } }
function closePreview() { if (dim?.parentElement?.hasAttribute('data-iba-hr-preview')) closeWin(); }

// ---------------------------------------------------------------- entry window
// p525: tasks HR wrote before, offered again (this browser) so a repeated task is one tap
const TASK_STORE = 'iba-hr-tasks-v1';
function recentTasks() { try { const v = JSON.parse(localStorage.getItem(TASK_STORE) || '[]'); return Array.isArray(v) ? v.slice(0, 40) : []; } catch (_) { return []; } }
function saveTasks(list) {
  try { const old = recentTasks(); const nu = [...new Set(list.map((t) => String(t || '').trim()).filter(Boolean).concat(old))].slice(0, 40); localStorage.setItem(TASK_STORE, JSON.stringify(nu)); } catch (_) {}
}
// p563 (martin): every task HR types is kept at once (this PC + hr_meta/tasks for every HR PC) and offered again in the task box
async function loadSharedTasks() {
  try { const v = (await hdb().ref(META + '/tasks').once('value')).val(); if (Array.isArray(v)) saveTasks(v.slice().reverse()); } catch (_) {}
}
function rememberTask(t, w) {
  t = String(t || '').trim(); if (!t) return;
  const had = recentTasks().includes(t);
  saveTasks([t]);
  const dl = w && w.querySelector('#iba-hr-tasklist'); if (dl) dl.innerHTML = recentTasks().map((x) => `<option value="${esc(x)}">`).join('');
  if (!had) { try { hdb().ref(META + '/tasks').transaction((v) => [t].concat((Array.isArray(v) ? v : []).filter((x) => x !== t)).slice(0, 80)); } catch (_) {} }
}
function siteOptions(list, pick) {
  return '<option value="">Choose…</option>' + list.map((s) => `<option value="${esc(s.site)}"${String(s.site) === String(pick || '') ? ' selected' : ''}>${esc(s.site)} · ${esc(s.description)}</option>`).join('');
}
function extensionEmployees(request) {
  const today = ymd(new Date());
  return Object.entries(request.employees || {}).filter(([, e]) => !e.ended && (e.startDay || request.startDay || '') <= today && (e.endDay || request.endDay || '') >= today);
}
async function openExtension(parent) {
  if (isSuper() && !parent) return openList({ extensionsOnly: true });
  if (!canUseHrForm('extension')) { toast('Manpower Extension access is required.'); return; }
  if (!parent) {
    const picker = openWin('<div class="iba-hr-hd"><h2>Manpower Extension Request</h2><button type="button" class="iba-hr-x" aria-label="Close">×</button></div><div data-ext-list>Loading active transfers…</div>', false, 'hr-extension');
    const target = picker.querySelector('[data-ext-list]');
    const list = await loadAll();
    if (!picker.isConnected) return;
    if (!list) { target.textContent = 'Could not load active transfers.'; return; }
    const candidates = list.filter(x => scheduledDeployment(x) && !x.test && !x.extension && extensionEmployees(x).length)
      .sort((a,b) => String(a.endDay).localeCompare(String(b.endDay)));
    target.innerHTML = candidates.length ? candidates.map(x => `<div class="iba-hr-ft"><button type="button" class="iba-hr-btn" data-pick-extension="${esc(x.key)}">${esc(x.reqNo)} · ${esc(x.toSite?.code || '')} ${esc(x.toSite?.name || '')} · ends ${esc(day(x.endDay))}</button></div>`).join('') : 'No active transfers are available to extend.';
    target.onclick = (event) => {
      const key = event.target.closest('[data-pick-extension]')?.dataset.pickExtension;
      if (key) void openExtension(candidates.find(x => x.key === key));
    };
    return;
  }
  const people = extensionEmployees(parent);
  if (!canExtendRequest(parent) || !people.length) return toast('Choose an active transfer with employees to extend.');
  const roster = new Map((await employees()).map(employee => [employee.code, employee]));
  const w = openWin(`
    <div class="iba-hr-hd"><h2>Manpower Extension Request</h2><button type="button" class="iba-hr-x" aria-label="Close">×</button></div>
    ${parent.test ? '<span class="iba-hr-pill r">TEST MODE · 1 approval</span>' : ''}
    <p class="iba-hr-hint">${esc(parent.reqNo)} · Site ${esc(parent.toSite?.code || '')} · ${esc(parent.toSite?.name || '')}</p>
    <div class="iba-hr-entry-grid"><section class="iba-hr-entry-details"><h3>Extension details</h3>
    <label class="iba-hr-f">New completion date<input type="date" data-ext-end required></label>
    ${requestorFields(parent)}
    <label class="iba-hr-f">Reason<textarea data-ext-reason rows="2" required></textarea></label></section>
    <section class="iba-hr-entry-employees"><h3>Employees to extend</h3>
    ${people.map(([k,e]) => `<div class="iba-hr-pick"><label><input type="checkbox" data-ext-employee value="${esc(k)}" checked> ${esc(e.name || e.code)} · ${esc(day(e.endDay || parent.endDay))}</label>${wageField('data-ext-wage="' + esc(k) + '"', roster.get(e.code)?.wages || e.wages)}<p class="iba-hr-hint">${esc(e.task || parent.task || '')}</p></div>`).join('')}</section>
    <section class="iba-hr-entry-approvals"><h3>Present manpower</h3>
    ${MANPOWER_FIELDS.map(({ input, key, label }) => `<label class="iba-hr-f">${label}<input data-ext-manpower="${input}" type="number" min="0" value="${manpowerCount(parent[key])}"></label>`).join('')}
    <h3>Signers</h3>${STEPS.filter(step => parent.signers?.[step.k]).map(step => `<p class="iba-hr-hint">${esc(step.label)} · ${esc(parent.signers[step.k])}</p>`).join('')}</section></div>
    <div class="iba-hr-err" data-ext-error></div><div class="iba-hr-ft"><button type="button" class="iba-hr-btn ghost" data-ext-preview>Preview print form</button><button type="button" class="iba-hr-btn ok" data-ext-send>${parent.test ? 'Send test to me' : 'Send for approval'}</button></div>`, false, 'iba-hr-entry hr-extension');
  const requester = bindRequestorFields(w, parent);
  const send = w.querySelector('[data-ext-send]');
  const value = key => w.querySelector('[data-ext-' + key + ']').value.trim();
  const error = w.querySelector('[data-ext-error]');
  w.querySelectorAll('[data-ext-wage]').forEach(select => {
    select.addEventListener('change', () => { select.dataset.changed = 'true'; });
  });
  const readExtension = () => [
    parent.key, [...w.querySelectorAll('[data-ext-employee]:checked')].map(e => e.value), value('end'), value('reason'),
    { ...Object.fromEntries(MANPOWER_FIELDS.map(({input,key}) => [key, w.querySelector('[data-ext-manpower="' + input + '"]').value])),
      wages: Object.fromEntries([...w.querySelectorAll('[data-ext-wage]')].map(select => [select.dataset.extWage, select.value])),
      wageChanges: [...w.querySelectorAll('[data-ext-wage][data-changed]')].map(select => select.dataset.extWage),
      ...requester() }
  ];
  w.querySelector('[data-ext-preview]').onclick = () => {
    error.textContent = '';
    try {
      const [key, ...fields] = readExtension();
      previewForm(extensionRecord(key, parent, ...fields));
    } catch (e) { error.textContent = e.message; }
  };
  send.onclick = async () => {
    send.disabled = true;
    error.textContent = '';
    try {
      const rec = await createExtension(...readExtension());
      closeWin(); toast(rec.reqNo + ' extension sent for approval.');
      if (rec && rec.key && canList()) openList({ selected: rec }).catch(() => {}); // p608: show it with its reminder buttons
    } catch (error) { w.querySelector('[data-ext-error]').textContent = error.message; }
    finally { send.disabled = false; }
  };
}
function contractCompletion(start, amount = 1, unit = 'years', holidays = new Set()) {
  if (!start || !Number.isSafeInteger(amount) || amount < 1 || amount > 9999) return '';
  const [year, month, day] = start.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (unit === 'days') date.setDate(date.getDate() + amount);
  else if (unit === 'workdays') {
    while (amount > 0) {
      date.setDate(date.getDate() + 1);
      if (date.getDay() !== 5 && !holidays.has(ymd(date))) amount--;
    }
  } else {
    date.setDate(1);
    date.setMonth(date.getMonth() + amount * (unit === 'years' ? 12 : 1));
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  }
  return date.getFullYear() <= 9999 ? ymd(date) : '';
}
function openContractual(prefill) { return openEntry(prefill, true); }
async function openEntry(prefill, contractual = false) {
  if (!myName()) { toast('Please sign in first.'); return; }
  if (!canUseHrForm(contractual ? 'contract' : 'transfer')) { toast('Access to this request form is required.'); return; }
  if (!ready()) { toast('The HR database is not connected yet.'); return; }
  const p = prefill || {};
  const picked = empList(p).filter(e => !isSuper() || isHrTestEmployee(e.code)).map((e) => ({ code: e.code, name: e.name, designation: e.designation, wages: wageType(e.wages), task: e.task || p.task || '' }));
  const today = new Date(), iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const w = openWin(`
    <div class="iba-hr-hd"><h2>${contractual ? "Contractual manpower deployment request" : "New manpower transfer request"}</h2><span class="iba-hr-pill${isSuper() ? ' r' : ''}">${isSuper() ? 'TEST MODE · 1 approval' : 'HR'}</span><button type="button" class="iba-hr-x" aria-label="Close">×</button></div>
    <div class="iba-hr-entry-grid">
    <section class="iba-hr-entry-details" aria-label="Transfer details"><h3>Transfer details</h3>
    <div class="iba-hr-grid">
      <label class="iba-hr-f">Present site<select data-f="from"><option value="">Loading sites…</option></select></label>
      <label class="iba-hr-f">Transfer to site<select data-f="to"><option value="">Loading sites…</option></select></label>
    </div>
    <div class="iba-hr-grid g3">
      <label class="iba-hr-f">Transfer start<input data-f="start" type="date" value="${esc(p.startDay || iso(today))}"></label>
      <label class="iba-hr-f">Completion<input data-f="end" type="date" value="${esc(p.endDay || (contractual ? contractCompletion(p.startDay || iso(today)) : ""))}"></label>
      ${contractual ? `<div class="iba-hr-f">Duration
        <div class="iba-hr-contract-term">
          <input data-f="term" type="number" aria-label="Duration amount" min="1" max="9999" step="1" value="${p.endDay ? '' : 1}" ${p.endDay ? 'disabled' : ''}>
          <select data-f="unit" aria-label="Duration unit"><option value="days">Days</option><option value="workdays">Office working days</option>
            <option value="months">Months</option><option value="years" ${p.endDay ? '' : 'selected'}>Years</option><option value="manual" ${p.endDay ? 'selected' : ''}>By date</option></select>
        </div></div>` : '<label class="iba-hr-f">Duration<input data-f="dur" readonly tabindex="-1"></label>'}
    </div>
    <div class="iba-hr-grid" style="align-items:end">
      ${requestorFields(p)}
    </div>
    <div class="iba-hr-grid g3" role="group" aria-label="Present manpower at destination site">
      ${MANPOWER_FIELDS.map(({ input, key, label }) => `<label class="iba-hr-f">Present ${label}<input data-f="${input}" type="number" min="0" step="1" value="${esc(manpowerCount(p[key]))}"></label>`).join("")}
    </div>
    <div class="iba-hr-entry-total"><span>Total at site including incoming</span><output data-site-total aria-live="polite">0</output></div>
    </section>
    <section class="iba-hr-entry-employees" aria-label="Employees and tasks"><h3>Employees and tasks</h3>
    <div class="iba-hr-f" style="margin-bottom:12px">Task for the next employee
      <span class="iba-hr-task-line"><input data-task list="iba-hr-tasklist" autocomplete="off" value="${esc((picked[0] && picked[0].task) || '')}"><label class="iba-hr-same"><input type="checkbox" data-allsame> Same task for everyone</label></span>
      <datalist id="iba-hr-tasklist">${recentTasks().map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
    </div>
    <div class="iba-hr-f" style="margin-bottom:12px">Find employees
      <div data-chips></div>
      <input data-q autocomplete="off" placeholder="Type a name, code or designation">
      <div class="iba-hr-pick" data-pick hidden></div>
      <div class="iba-hr-hand" data-handrow hidden><input data-h="code" placeholder="Code"><input data-h="name" placeholder="Name"><input data-h="designation" placeholder="Designation"><button type="button" class="iba-hr-btn t" data-hand>Add</button></div>
      <span class="iba-hr-hint" data-emp-hint>Loading the employee list…</span>
    </div>
    <label class="iba-hr-f">Comments (optional)<textarea data-f="cm" rows="2">${esc(p.comments || '')}</textarea></label>
    </section>
    <section class="iba-hr-entry-approvals" aria-label="Approvals"><h3>Approvals</h3>
    ${isSuper() ? `<p class="iba-hr-hint">Test approval · ${esc(myName())}</p>` : `
    <div class="iba-hr-signers">${STEPS.map((s) => `<label class="iba-hr-f">${esc(s.label)}<select data-sign="${s.k}"><option value="">Loading…</option></select></label>`).join('')}</div>
    <p class="iba-hr-hint">After you send, open the request in HR Requests to remind the signer by email or WhatsApp (the message links to the approval page).</p>`}
    </section>
    </div>
    <div class="iba-hr-err" data-err></div>
    <div class="iba-hr-ft"><span class="iba-hr-hint" data-tot></span><button type="button" class="iba-hr-btn ghost" data-clearall title="Empty the whole form and start again">Clear all</button><button type="button" class="iba-hr-btn ghost" data-cancel>Cancel</button>${isSuper() ? '<button type="button" class="iba-hr-btn or" data-send-test title="Test only: one approval by you. Uses employee codes 00117 and 00131.">Send test to me</button>' : ''}<button type="button" class="iba-hr-btn ghost" data-preview-form>Preview print form</button>${!isSuper() ? '<button type="button" class="iba-hr-btn ok" data-send>Send to COO</button>' : ''}</div>`, false, 'iba-hr-entry');
  const f = (k) => w.querySelector('[data-f="' + k + '"]');
  const err = w.querySelector('[data-err]');
  w.querySelector('[data-cancel]').onclick = closeWin;
  // p563 (martin): Clear all = a fresh empty form
  w.querySelector('[data-clearall]').onclick = () => { if (confirm('Clear the whole form?')) { closeWin(); if (contractual) openContractual(); else openEntry(); } };
  let siteList = [];
  sites().then((list) => {
    siteList = list || [];
    f('from').innerHTML = siteOptions(siteList, p.fromSite && p.fromSite.code);
    f('to').innerHTML = siteOptions(siteList, p.toSite && p.toSite.code);
    if (!siteList.length) { f('from').innerHTML = f('to').innerHTML = '<option value="">Site list did not load</option>'; }
  });
  // employees
  let all = [];
  const chips = w.querySelector('[data-chips]'), q = w.querySelector('[data-q]'), pick = w.querySelector('[data-pick]');
  const paintChips = () => {
    const headings = picked.length ? '<div class="iba-hr-picked-head" aria-hidden="true"><span>Employee</span><span>Wage</span><span>Task</span></div>' : '';
    chips.innerHTML = headings + picked.map((e, i) => `<div class="iba-hr-er"><span><b>${esc(e.name || e.code)}</b><small>${esc([employeeCode(e.code), e.designation].filter(Boolean).join(' · '))}</small></span>${wageField('data-wage="' + i + '"', e.wages)}<input data-et="${i}" list="iba-hr-tasklist" placeholder="Task" value="${esc(e.task || '')}"><button type="button" data-rm="${i}" aria-label="Remove">×</button></div>`).join('');
    paintTot();
  };
  const paintPick = () => {
    const t = norm(q.value);
    if (!t) { pick.hidden = true; return; }
    const have = new Set(picked.map((e) => norm(e.code)));
    const hits = all.filter((e) => (!isSuper() || isHrTestEmployee(e.code)) && !have.has(norm(e.code)) && norm([e.code, employeeCode(e.code), e.name, e.designation].join(' ')).includes(t)).slice(0, 30);
    pick.hidden = false;
    pick.innerHTML = hits.length ? hits.map((e) => `<button type="button" data-add="${esc(e.code)}"><b>${esc(employeeCode(e.code))}</b>${esc(e.name)}<em>${esc(e.designation)}${e.site ? ' · site ' + esc(e.site) : ''}${/vacation/i.test(e.status) ? ' · <span class="vac">on vacation</span>' : ''}</em></button>`).join('') : `<div class="iba-hr-hint" style="padding:8px 10px">${all.length ? 'No match. Add by hand below.' : 'The employee list is not uploaded yet. Add by hand below.'}</div>`;
  };
  employees().then(list => {
    all = list || [];
    setTimeout(() => { try { autoPm(); } catch (_) {} }, 0);
    const hint = w.querySelector('[data-emp-hint]');
    if (hint) hint.textContent = isSuper() ? 'Test employees: 00117 and 00131. This request only goes to you for one approval.'
      : all.length ? all.length + ' employees in the list. Type a name, code or designation above.'
      : 'The employee list is empty: type the code, name and designation and press Add.';
    w.querySelector('[data-handrow]').hidden = isSuper() ? all.some(employee => isHrTestEmployee(employee.code)) : !!all.length;
  });
  q.addEventListener('input', paintPick);
  chips.addEventListener('input', (e) => { const i = e.target.dataset && e.target.dataset.et; if (i != null && picked[i]) picked[i].task = e.target.value; });
  chips.addEventListener('change', (e) => {
    const field = e.target.dataset;
    if (field?.et != null) rememberTask(e.target.value, w);
    if (field?.wage != null && picked[field.wage]) {
      picked[field.wage].wages = wageType(e.target.value);
      picked[field.wage].wageChanged = true;
    }
  });
  w.querySelector('[data-task]').addEventListener('change', (e) => rememberTask(e.target.value, w));
  // p563 (martin): "Same task for everyone" tick: everyone (also people added later) gets the top task, and follows its changes
  const same = w.querySelector('[data-allsame]'), syncSame = () => { if (!same.checked) return; const t = w.querySelector('[data-task]').value.trim(); picked.forEach((x) => { x.task = t; }); paintChips(); };
  same.addEventListener('change', syncSame);
  w.querySelector('[data-task]').addEventListener('input', syncSame);
  loadSharedTasks().then(() => { const dl = w.querySelector('#iba-hr-tasklist'); if (dl) dl.innerHTML = recentTasks().map((x) => `<option value="${esc(x)}">`).join(''); });
  w.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const topTask = () => w.querySelector('[data-task]').value.trim();
    if (b.dataset.add) { const x = all.find((y) => String(y.code) === b.dataset.add); if (x) { picked.push({ code: x.code, name: x.name, designation: x.designation, wages: wageType(x.wages), task: topTask() }); if (/vacation/i.test(x.status)) err.textContent = (x.name || x.code) + ' is on vacation in the employee list. Check before sending.'; if (x.site && !f('from').value && [...f('from').options].some((o) => o.value === x.site)) f('from').value = x.site; } q.value = ''; pick.hidden = true; paintChips(); q.focus(); }
    else if (b.dataset.rm) { picked.splice(Number(b.dataset.rm), 1); paintChips(); }
    else if (b.hasAttribute('data-hand')) {
      const h = (k) => w.querySelector('[data-h="' + k + '"]');
      const x = { code: h('code').value.trim(), name: h('name').value.trim(), designation: h('designation').value.trim(), task: w.querySelector('[data-task]').value.trim() };
      if (!x.name) { err.textContent = 'Type the employee name.'; return; }
      if (isSuper() && !isHrTestEmployee(x.code)) { err.textContent = 'Use 00117 or 00131 for a test.'; return; }
      picked.push(x); ['code', 'name', 'designation'].forEach((k) => { h(k).value = ''; }); err.textContent = ''; paintChips();
    } else if (b.dataset.v) { w.querySelectorAll('[data-via] button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }
  });
  function paintTot() {
    const d = durationDays(f('start').value, f('end').value);
    if (!contractual) f('dur').value = isFinite(d) ? (d < 0 ? 'Check dates' : d + (d === 1 ? ' day' : ' days')) : '';
    const incoming = new Set(picked.map(e => empKey(e.code || e.name))).size;
    w.querySelector('[data-tot]').textContent = incoming + ' incoming';
    w.querySelector('[data-site-total]').textContent = manpowerTotal(readManpower(), incoming);
  }
  const readManpower = () => Object.fromEntries(MANPOWER_FIELDS.map(({ input, key }) => [key, manpowerCount(f(input).value)]));
  const pmTyped = new Set(MANPOWER_FIELDS.filter(({ key }) => p[key] != null).map(({ input }) => input));
  if (contractual) {
    const term = f('term'), unit = f('unit');
    const calendar = document.createElement('details');
    calendar.className = 'iba-hr-f';
    calendar.innerHTML = `<summary>Office holiday calendar</summary>
      <p class="iba-hr-hint">Fridays are off. Thursday counts as a working day. For site shifts, use calendar days or enter the completion date.</p>
      <label>Approved holidays (YYYY-MM-DD, one date per line)
        <textarea rows="4" aria-label="Approved office holidays" disabled></textarea>
      </label>
      <button type="button" class="iba-hr-btn ghost" disabled>Save holiday dates</button>
      <p class="iba-hr-hint" role="status"></p>`;
    calendar.hidden = true;
    term.closest('.iba-hr-grid').after(calendar);
    const holidayInput = calendar.querySelector('textarea');
    const holidaySave = calendar.querySelector('button');
    const holidayNotice = calendar.querySelector('[role="status"]');
    const holidayRef = hdb().ref(META + '/office_holidays');
    let holidays = null;
    holidayNotice.textContent = 'Loading approved holidays…';
    holidayRef.once('value').then(snapshot => {
      const dates = snapshot.val();
      holidays = new Set(Array.isArray(dates) ? dates : []);
      holidayInput.value = [...holidays].join('\n');
      if (isHrStaff()) holidayInput.disabled = holidaySave.disabled = false;
      holidayNotice.textContent = holidays.size ? holidays.size + ' approved holiday dates loaded.' : 'No approved holiday dates have been entered.';
      updateCompletion();
    }).catch(() => { holidayNotice.textContent = 'Could not load the holiday calendar. Use calendar days or enter the completion date.'; });
    holidaySave.addEventListener('click', async () => {
      if (!isHrStaff()) return;
      const dates = [...new Set(holidayInput.value.trim().split(/\s+/).filter(Boolean))].sort();
      if (dates.some(date => !/^\d{4}-\d{2}-\d{2}$/.test(date) || ymd(new Date(date + 'T12:00:00')) !== date)) {
        holidayNotice.textContent = 'Enter valid dates in YYYY-MM-DD format.';
        return;
      }
      holidaySave.disabled = true;
      try {
        await holidayRef.set(dates);
        holidays = new Set(dates);
        holidayNotice.textContent = 'Office holiday calendar saved.';
        updateCompletion();
      } catch (_) { holidayNotice.textContent = 'Could not save the holiday calendar.'; }
      finally { holidaySave.disabled = false; }
    });

    function updateCompletion() {
      term.disabled = unit.value === 'manual';
      calendar.hidden = unit.value !== 'workdays';
      if (!term.disabled) {
        f('end').value = unit.value === 'workdays' && !holidays ? '' :
          contractCompletion(f('start').value, Number(term.value), unit.value, holidays);
      }
      paintTot();
    }
    f('end').addEventListener('input', () => {
      unit.value = 'manual';
      term.disabled = true;
      calendar.hidden = true;
    });
    f('start').addEventListener('input', updateCompletion);
    term.addEventListener('input', updateCompletion);
    unit.addEventListener('change', () => {
      if (!term.value && unit.value !== 'manual') term.value = '1';
      updateCompletion();
    });
  }
  ['start', 'end'].forEach((k) => f(k).addEventListener('input', paintTot));
  MANPOWER_FIELDS.forEach(({ input }) => f(input).addEventListener('input', () => { pmTyped.add(input); paintTot(); }));
  // p563 (martin): smart count - approved (Active) transfers move people: in on the day = counted at the new site, not at home
  let moves = null;
  loadAll().then((l) => { moves = (l || []).filter((x) => x.status === 'Active' && !x.cancelled && !x.test && !x.extension); autoPm(); });
  const whereOn = (e, d) => {
    let at = String(e.site);
    (moves || []).forEach((x) => Object.values(x.employees || {}).forEach((m) => {
      if (String(m.code || '') !== String(e.code)) return;
      const a = m.startDay || x.startDay, z = m.endDay || x.endDay;
      if (a && z && a <= d && d <= z && x.toSite && x.toSite.code) at = String(x.toSite.code);
    }));
    return at;
  };
  const autoPm = () => {
    const code = f('to').value;
    if (!code || !all.length) return;
    const d = f('start').value || ymd(new Date());
    const counts = { pm: 0, cn: 0, indirect: 0 };
    all.forEach((employee) => {
      if (/vacation/i.test(employee.status) || whereOn(employee, d) !== String(code)) return;
      const input = manpowerCategory(employee);
      if (input) counts[input]++;
    });
    MANPOWER_FIELDS.forEach(({ input }) => { if (!pmTyped.has(input)) f(input).value = counts[input]; });
    paintTot();
  };
  f('to').addEventListener('change', autoPm); f('start').addEventListener('change', autoPm);
  // p563 (martin): a small x in every box clears just that box
  w.querySelectorAll('[data-f]:not([readonly]):not([type=date]),[data-task],[data-q],[data-sign],[data-h]').forEach((el) => { // p564: no x on the dates (it covered the date text)
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'iba-hr-x' + (el.tagName === 'SELECT' ? ' sel' : '') + (el.tagName === 'TEXTAREA' ? ' ta' : '') + (el.type === 'date' ? ' dt' : ''); x.title = 'Clear'; x.setAttribute('aria-label', 'Clear'); x.textContent = '×';
    const box = document.createElement('span'); box.className = 'iba-hr-xbox';
    el.parentNode.insertBefore(box, el); box.appendChild(el); box.appendChild(x);
    x.onclick = (ev) => {
      ev.preventDefault();
      el.value = '';
      const manpower = MANPOWER_FIELDS.find(({ input }) => el === f(input));
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      if (manpower) { pmTyped.delete(manpower.input); autoPm(); if (el.value === '') { el.value = 0; paintTot(); } }
      el.focus();
    };
  });
  paintChips();
  // signers
  const requester = bindRequestorFields(w, p);
  if (!isSuper()) approverList().then((accounts) => {
    const adminName = typeof SUPER_ADMIN_NAME === 'undefined' ? 'Irwin' : SUPER_ADMIN_NAME;
    const list = accounts.filter(account => norm(account.name) !== norm(adminName));
    STEPS.forEach((s) => {
      const sel = w.querySelector('[data-sign="' + s.k + '"]');
      const fit = list.filter((a) => s.rx.test(a.pos) || (s.k === 'hrm' && isHrManagerAccount(a))), hrmAcc = s.k === 'hrm' ? fit.filter(isHrManagerAccount) : [];
      const liked = hrmAcc.length ? hrmAcc : s.pick ? fit.filter((a) => s.pick.test(a.pos)) : [];
      const pre = (p.signers && p.signers[s.k]) || (liked.length === 1 ? liked[0].name : fit.length === 1 ? fit[0].name : '');
      const opt = (a) => `<option value="${esc(a.name)}"${a.name === pre ? ' selected' : ''}>${esc(a.name)}${a.pos ? ' · ' + esc(a.pos) : ''}</option>`;
      sel.innerHTML = '<option value="">' + (s.k !== 'md' ? 'Choose…' : 'None (skip)') + '</option>' + fit.map(opt).join('') + (fit.length ? '<option disabled>──────────</option>' : '') + list.filter((a) => !fit.includes(a)).map(opt).join('');
    });
  });
  setTimeout(() => q.focus(), 60);
  const readEntry = () => {
    const siteOf = (code) => { const s = siteList.find((x) => String(x.site) === String(code)); return { code: code || '', name: s ? s.description : '' }; };
    const signers = {}; STEPS.forEach(step => { const signer = w.querySelector('[data-sign=' + step.k + ']'); if (signer) signers[step.k] = signer.value; });
    const via = (w.querySelector('[data-via] [aria-pressed=true]') || {}).dataset;
    return { contractual, fromSite: siteOf(f('from').value), toSite: siteOf(f('to').value), employees: picked, startDay: f('start').value, endDay: f('end').value,
      ...requester(), ...readManpower(), via: via && via.v, comments: f('cm').value, signers };
  };
  w.querySelector('[data-preview-form]').onclick = () => {
    err.textContent = '';
    try {
      const draft = { ...clean(readEntry()), contractual };
      if (isSuper()) { draft.signers = { coo: myName() }; draft.test = true; }
      previewForm(draft);
    }
    catch (e) { err.textContent = e.message; }
  };
  const sendIt = async (ev, test) => {
    const b = ev.currentTarget, label = b.textContent;
    err.textContent = '';
    b.disabled = true; b.textContent = 'Sending…';
    try {
      const rec = await create(readEntry(), test);
      saveTasks(picked.map((x) => x.task));
      closeWin();
      toast(rec.reqNo + ' sent to ' + rec.attention + ' (' + (stepOf(rec) || {}).label + ')');
      if (rec.key && canList()) openList({ selected: rec }).catch(() => {}); // p608: show the sent request with its reminder buttons
    } catch (e) {
      err.textContent = (e && e.message) || 'Could not save. Please try again.';
      b.disabled = false; b.textContent = label;
    }
  };
  const send = w.querySelector('[data-send]');
  if (send) send.onclick = ev => sendIt(ev, false);
  const tb = w.querySelector('[data-send-test]'); if (tb) tb.onclick = (ev) => sendIt(ev, true);
}

// ---------------------------------------------------------------- list window (signers + HR)
const ui = { wait: [], mine: [], all: [], sel: null, loading: false, filter: 'pending', tab: 'req', month: '', site: '', chg: null };
const requestTypes = [['transfer', 'Transfers'], ['extension', 'Extensions'], ['contract', 'Contractual']];
function requestType(x) { return x.extension ? 'extension' : x.contractual ? 'contract' : 'transfer'; }
function completedRequest(x) {
  return ['completed', 'cancelled', 'removed', 'rejected'].includes(requestStage(x));
}
function hrDay() { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
function requestStage(x, today = hrDay()) {
  if (x.removed) return 'removed';
  if (x.cancelled) return 'cancelled';
  if (x.status === 'Rejected') return x.queueKey ? 'pending' : 'rejected';
  if (!scheduledDeployment(x)) return 'pending';
  if (x.endDay < today) return 'completed';
  return x.startDay > today ? 'scheduled' : 'ongoing';
}
const stageLabel = { pending: 'Pending approval', scheduled: 'Scheduled', ongoing: 'Ongoing', completed: 'Completed', cancelled: 'Cancelled', rejected: 'Rejected', removed: 'Removed' };
function requestStatusText(x) {
  if (x.returnedForDates) return 'Returned for changes';
  if (needsHrManager(x)) return 'Needs HR Manager approval';
  if (awaitingRelease(x)) return 'Ready for HR to schedule';
  const stage = requestStage(x);
  if (stage === 'pending' && WAITING.includes(x.status)) return x.status;
  return stage === 'ongoing' && x.endDay === hrDay() ? 'Expiring today' : stageLabel[stage];
}
function ownPendingAction(x) {
  if (x.removed || x.cancelled) return false;
  if (canSignHrRequest(x) && !!stepOf(x)) return true;
  if (needsHrManager(x)) return canMaintainHrRequest(x) || canScheduleRelease(x);
  if (awaitingRelease(x)) return canScheduleRelease(x);
  return canMaintainHrRequest(x) && norm(x.createdBy) === norm(myName()) &&
    (x.returnedForDates || x.status === 'For MD' || x.status === 'Rejected');
}
// p612 (martin): Pending and Active are separate views (no "Active & pending"); HR works on Pending, opens Active when needed.
function requestListRows(filter = ui.filter) {
  const source = filter === 'history' ? ui.history : [...ui.all, ...ui.mine, ...ui.wait];
  return [...new Map((source || []).filter(x => !x.deleted && (!x.test || ownsHrTest(x)) &&
    (filter === 'removal' ? x.removalRequest?.status === 'Pending' :
      filter === 'history' ? completedRequest(x) && (!ui.historyOutcome || requestStage(x) === ui.historyOutcome) : requestStage(x) === filter) &&
    (ui.requestType === requestType(x))).map(x => [x.key, x])).values()]
    .sort((a, b) => filter === 'history' ? reqNoOrder(b, a) :
      filter === 'pending' || filter === 'removal' ? Number(ownPendingAction(b)) - Number(ownPendingAction(a)) || reqNoOrder(a, b) :
      reqNoOrder(a, b));
}
// p753 (martin, HR): lists go in request number order (HR-0001, HR-0002, then HR-TRF-0001, HR-TRF-0002 ...).
// Series first (older "HR-" numbers before "HR-TRF-"), then the number itself. History = newest number first.
// Pending keeps "waiting on me" rows on top. "Expiring today" stays as the row tag.
function reqNoOrder(a, b) {
  const part = (x) => { const m = String(x.reqNo || '').trim().toUpperCase().match(/^(.*?)(\d+)$/); return m ? [m[1], Number(m[2])] : [String(x.reqNo || '~'), Infinity]; };
  const [pa, na] = part(a), [pb, nb] = part(b);
  return pa.localeCompare(pb) || na - nb || (a.createdAt || 0) - (b.createdAt || 0);
}
function tag(x) {
  const stage = requestStage(x), tone = ['cancelled', 'rejected', 'removed'].includes(stage) ? 'r' : ['scheduled', 'pending'].includes(stage) ? 'o' : 'g';
  return `<span class="iba-hr-pill ${tone}">${x.test ? 'TEST · ' : ''}${esc(requestStatusText(x))}</span>`;
}
function rowHtml(x, selected) {
  const n = empList(x).length;
  // p651: the list always has the normal Print; Print for MD is the Next step button in the preview pane.
  const printLabel = 'Print';
  return `<div class="iba-hr-request-row"><button type="button" class="iba-hr-row" style="background:transparent!important;color:#e9eef1!important;-webkit-text-fill-color:#e9eef1!important" aria-current="${selected}" data-open="${esc(x.key)}"><b>${esc(x.reqNo || '—')}</b>
    <span class="c">${esc((x.toSite && (x.toSite.code + ' · ' + x.toSite.name)) || '—')}<br><span class="m">${n} employee${n === 1 ? '' : 's'} · ${esc(day(x.startDay))} to ${esc(day(x.endDay))}</span></span>
    <span class="request-state">${x.test ? 'Test · ' : ''}${esc(requestStatusText(x))}</span></button>
    <button type="button" class="iba-hr-btn t" data-print="${esc(x.key)}" aria-label="${esc(printLabel + ' ' + (x.reqNo || 'request'))}">${printLabel}</button></div>`;
}
function lifecycleHtml(x) {
  const stage = requestStage(x), today = hrDay();
  if (!['scheduled', 'ongoing', 'completed', 'cancelled'].includes(stage)) return '';
  const duration = daysBetween(x.startDay, x.endDay) + 1;
  const cutoff = stage === 'cancelled' && x.cancelled?.at ? new Date(x.cancelled.at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Qatar' }) : today;
  const percent = stage === 'completed' ? 100 : stage === 'scheduled' || !Number.isFinite(duration) || duration <= 0 ? 0 :
    Math.floor(100 * Math.min(duration, Math.max(0, daysBetween(x.startDay, cutoff))) / duration);
  const remaining = daysBetween(today, x.startDay);
  const label = stage === 'scheduled' ? 'Starts in ' + remaining + (remaining === 1 ? ' day' : ' days') :
    stage === 'ongoing' ? percent + '% of scheduled time elapsed' : stageLabel[stage];
  return `<div class="iba-hr-next"><b>${esc(label)}</b><div class="iba-hr-progress ${stage}" role="progressbar" aria-label="Scheduled time elapsed" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
    ${Array.from({length:10}, (_, i) => `<span style="--fill:${Math.max(0, Math.min(100, (percent-i*10)*10))}%"></span>`).join('')}</div>
    <small>${stage === 'scheduled' ? 'Commences ' + esc(day(x.startDay)) : stage === 'ongoing' ? esc(x.endDay === today ? 'Expiring today' : 'Ends ' + day(x.endDay)) : ''}</small></div>`;
}
function sideHtml() {
  const rows = requestListRows();
  const x = rows.find(y => y.key === ui.sel) || (ui.filter === 'pending' ? rows.find(ownPendingAction) : rows[0]);
  if (!x && ui.filter === 'history') return '<div class="iba-hr-empty">Choose a month to see completed and closed requests.</div>';
  if (!x) return '<div class="iba-hr-empty">Select a request to view its details.</div>';
  ui.sel = x.key;
  const st = stepOf(x), signs = x.signs || {};
  const idx = st ? STEPS.indexOf(st) : -1;
  const forMe = st && canSignHrRequest(x) && ui.wait.some(y => y.key === x.key);
  const maintain = canMaintainHrRequest(x);
  const hr = maintain && norm(x.createdBy) === norm(myName());
  const emps = empList(x);
  // p559: HR changes dates / ends a job early once the transfer is Active
  const canChg = maintain && scheduledDeployment(x) && !x.extension;
  const mdPaper = hr && st?.k === 'md' && x.requireScheduleRelease;
  const canRelease = awaitingRelease(x) && !needsHrManager(x) && canScheduleRelease(x);
  const canSendHrm = needsHrManager(x) && (maintain || canScheduleRelease(x));
  const nextAction = mdPaper ? `<div class="iba-hr-next"><b>${x.mdPrintOpenedAt ? 'Next step · Confirm the Managing Director signed' : 'Next step · Print for the Managing Director'}</b>
    <p>${x.mdPrintOpenedAt ? 'When the signed paper is back, confirm it here. Then the request goes to ' + (String((x.signers || {}).hrm || '').trim() && !(x.signs || {}).hrm ? 'the HR Manager (' + esc(x.signers.hrm) + '), then to Ready for deployment.' : 'Ready for deployment.') : 'Print the form and send it to the Managing Director to sign on paper.'}</p>
    ${x.mdPrintOpenedAt ? `<button type="button" class="iba-hr-btn ok" data-paper="${esc(x.key)}">MD signed on paper</button>` : `<button type="button" class="iba-hr-btn ok" data-md-print="${esc(x.key)}">Print for MD</button>`}</div>`
    : needsHrManager(x) ? `<div class="iba-hr-next"><b>Next step · HR Manager approval</b><p>The HR Manager (Finance Manager) has not approved this deployment yet. It cannot be deployed until he approves.</p>
      ${canSendHrm ? `<button type="button" class="iba-hr-btn ok" data-send-hrm="${esc(x.key)}">Send to HR Manager</button>` : ''}</div>`
    : awaitingRelease(x) ? `<div class="iba-hr-next"><b>Next step · Confirm deployment</b><p>${canRelease ? 'Confirm the approved dates to release this deployment to the schedule.' : 'Waiting for HR (Mufahim Asraf or Mohammed Tousif) to confirm the deployment.'}</p>
      ${canRelease ? `<button type="button" class="iba-hr-btn ok" data-release-schedule="${esc(x.key)}">Ready for deployment</button>` : ''}</div>`
    : x.returnedForDates ? `<div class="iba-hr-next"><b>Returned for changes</b><p>${esc(x.returnedForDates.reason)}</p>
      ${hr ? `<button type="button" class="iba-hr-btn ok" data-resubmit-dates="${esc(x.key)}">Update dates and resubmit</button>` : ''}</div>` : lifecycleHtml(x);
  const canPreviewTest = isSuper() && x.test && !x.cancelled && x.status !== 'Rejected' && norm(x.createdBy) === norm(myName());
  const ce = canChg && ui.chg && ui.chg.key === x.key ? (x.employees || {})[ui.chg.k] : null;
  const chgForm = !ce ? '' : ui.chg.end
    ? `<div class="iba-hr-chg"><b class="w">End early · ${esc(ce.name || ce.code || '')}</b><label class="iba-hr-f">Last day worked<input type="date" data-cb value="${esc(ymd(new Date()))}"></label><span></span><label class="iba-hr-f w">Reason<input data-cr placeholder="e.g. needed back at site 214"></label><div class="w" style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="iba-hr-btn ghost" data-chgx>Cancel</button><button type="button" class="iba-hr-btn rej" data-chgok="${esc(x.key)}">End early</button></div></div>`
    : `<div class="iba-hr-chg"><b class="w">Change dates · ${esc(ce.name || ce.code || '')}</b><label class="iba-hr-f">Start<input type="date" data-ca value="${esc(ce.startDay || x.startDay || '')}"></label><label class="iba-hr-f">Last day<input type="date" data-cb value="${esc(ce.endDay || x.endDay || '')}"></label><label class="iba-hr-f w">Reason<input data-cr placeholder="e.g. rain delay"></label><div class="w" style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="iba-hr-btn ghost" data-chgx>Cancel</button><button type="button" class="iba-hr-btn ok" data-chgok="${esc(x.key)}">Save change</button></div></div>`;
  return `<div style="display:flex;gap:8px;align-items:center"><b style="font-size:16px">${esc(x.reqNo || '')}</b>${tag(x)}</div>
    <div class="iba-hr-track">${STEPS.map((s, i) => `<span class="${(s.k === 'hrm' ? hrStepDone(x) : signs[s.k] || s.k === 'md' && x.mdWaiver) ? 'd' : i === idx || s.k === 'hrm' && awaitingRelease(x) ? 'c' : ''}"></span>`).join('')}</div>
    <div class="iba-hr-steps">${STEPS.map((s) => `<span>${esc(stepLabel(x, s))}</span>`).join('')}</div>
    ${nextAction}
    ${x.revision ? `<div class="iba-hr-note">Originally ${esc(day(x.revision.start))} – ${esc(day(x.revision.end))}. Revised to ${esc(day(x.revision.newStart))} – ${esc(day(x.revision.newEnd))}. ${esc(x.revision.reason)}</div>` : ''}
    <div class="iba-hr-meta">
      <div><small>From site</small><b>${esc([x.fromSite && x.fromSite.code, x.fromSite && x.fromSite.name].filter(Boolean).join(' · ') || '—')}</b></div>
      <div><small>To site</small><b>${esc([x.toSite && x.toSite.code, x.toSite && x.toSite.name].filter(Boolean).join(' · ') || '—')}</b></div>
      <div><small>Start · completion</small><b>${esc(day(x.startDay))} · ${esc(day(x.endDay))}</b></div>
      <div><small>Duration</small><b>${esc(durDays(x))}</b></div>
      <div><small>Requested by</small><b>${esc(x.requestedBy || '—')}${x.requestedTitle ? ' · ' + esc(x.requestedTitle) : ''}</b></div>
      <div><small>Made by · on</small><b>${esc(x.createdBy || '—')} · ${esc(day(x.createdAt))}</b></div>
    </div>
    <table class="iba-hr-emps">${wageGroups(Object.entries(x.employees || {}).map(([key, employee]) => ({ ...employee, key }))).map(group =>
      `<tr><th colspan="5" scope="colgroup">${esc(group.label)} · ${group.employees.length}</th></tr>` + group.employees.map(e => {
      const k = e.key, a = e.startDay || x.startDay, b = e.endDay || x.endDay;
      return `<tr><td>${e.number}</td><td>${esc(employeeCode(e.code))}</td><td>${esc(e.name)}<br><span class="iba-hr-hint">${esc(e.designation)}</span></td><td>${esc(e.task || x.task || '')}<span class="iba-hr-hint" style="display:block">${esc(day(a))} to ${esc(day(b))}</span>${e.ended ? `<span class="was">Ended early: ${esc(e.ended.reason || '')}</span>` : e.origEnd && e.origEnd !== b ? `<span class="was">Was ${esc(day(e.origStart || a))} to ${esc(day(e.origEnd))}</span>` : ''}</td>${canChg || canPreviewTest ? `<td class="ch">${canPreviewTest && e.code ? `<button type="button" class="iba-hr-btn" data-test-preview="${esc(k)}" data-test-request="${esc(x.key)}">Show test on mobile</button>` : ''}${!canChg || e.ended ? '' : `<button type="button" class="iba-hr-btn" data-chg="${esc(k)}">Dates</button><button type="button" class="iba-hr-btn rej" data-endearly="${esc(k)}">End early</button>`}</td>` : ''}</tr>`; }).join('')).join('')}</table>
    ${x.contractual ? '<p class="iba-hr-hint">Contractual deployment</p>' : ''}
    ${x.extension ? `<p class="iba-hr-hint">Extension of ${esc(x.extension.reqNo)}${x.extensionAppliedAt ? ' · Schedule updated' : ''}</p>` : ''}
    ${chgForm}
    ${x.cancelled ? `<div class="iba-hr-note"><b>Cancelled by ${esc(x.cancelled.by)} · ${esc(day(x.cancelled.at))}</b><br>${esc(x.cancelled.reason)}</div>` : ''}
    ${x.comments ? `<div class="iba-hr-note">${esc(x.comments)}</div>` : ''}
    ${x.status === 'Rejected' && x.decision ? `<div class="iba-hr-note" style="margin-top:8px"><b>Rejected by ${esc(x.decision.by)} · ${esc(day(x.decision.at))}:</b> ${esc(x.decision.note || '')}</div>` : ''}
    ${canRemindSigner(x) ? `<p class="iba-hr-hint">Waiting for ${esc(signerOf(x).name)} (${esc(signerOf(x).st.label)}). The reminder only sends a link: ${esc(signerOf(x).name)} approves in the app.</p>` : ''}
    <div class="iba-hr-err" data-err></div>
    ${forMe && canWaiveMd(x) ? '<label><input type="checkbox" data-waive-md> Managing Director signature not required</label>' : ''}
    ${forMe ? `<label class="iba-hr-f" style="margin-bottom:10px">Note (needed to reject)<textarea rows="2" data-note></textarea></label>` : ''}
    <div class="iba-hr-acts">
      ${forMe ? `<button type="button" class="iba-hr-btn t" data-view-form="${esc(x.key)}">View form</button><button type="button" class="iba-hr-btn rej" data-rej="${esc(x.key)}">Reject</button><button type="button" class="iba-hr-btn ok" data-ok="${esc(x.key)}">Approve</button>
        ${st.k === 'coo' && !x.extension && !Object.keys(signs).length ? `<button type="button" class="iba-hr-btn" data-return-dates="${esc(x.key)}">Return to HR for changes</button>` : ''}` : ''}
      ${hr && st && !mdPaper && st.k !== 'hrm' && (!x.requireScheduleRelease || st.k !== 'coo') ? `<button type="button" class="iba-hr-btn or" data-paper="${esc(x.key)}">${esc(st.label)} signed on paper</button>` : ''}
      ${canRemindSigner(x) ? `<button type="button" class="iba-hr-btn" data-remind-mail="${esc(x.key)}" title="Email ${esc(signerOf(x).name)} a link to the approval page">Remind ${esc(signerOf(x).st.label)} by email</button><button type="button" class="iba-hr-btn" data-remind-wa="${esc(x.key)}" title="WhatsApp ${esc(signerOf(x).name)} a link to the approval page">Remind by WhatsApp</button>` : ''}
      ${canExtendRequest(x) ? `<button type="button" class="iba-hr-btn" data-ext-open="${esc(x.key)}">${x.test ? 'Test extension' : 'Request extension'}</button>` : ''}
      ${maintain && x.extension && scheduledDeployment(x) && !x.extensionAppliedAt ? `<button type="button" class="iba-hr-btn" data-ext-retry="${esc(x.key)}">Apply approved extension</button>` : ''}
      ${canChg && x.endDay >= ymd(new Date()) ? `<button type="button" class="iba-hr-btn rej" data-cancel-deployment="${esc(x.key)}">Cancel deployment</button>` : ''}
      ${canChg && x.startDay >= ymd(new Date()) ? `<button type="button" class="iba-hr-btn" data-move-deployment="${esc(x.key)}">Move start date</button>` : ''}
      ${hr && x.status === 'Rejected' ? `<button type="button" class="iba-hr-btn" data-copy="${esc(x.key)}">Copy to new</button>${x.queueKey ? `<button type="button" class="iba-hr-btn ghost" data-close="${esc(x.key)}">Close</button>` : ''}` : ''}
      ${ownsHrTest(x) || hr && x.status === 'For COO' && !Object.keys(signs).length ? `<button type="button" class="iba-hr-btn ghost" data-del="${esc(x.key)}">Delete unsigned request</button>` : ''}
      ${maintain && !x.test && x.status === 'Active' && Object.keys(signs).length && x.removalRequest?.status !== 'Pending' ? `<button type="button" class="iba-hr-btn ghost" data-request-removal="${esc(x.key)}">Request deletion</button>` : ''}
      ${x.removalRequest?.status === 'Pending' ? `<div class="iba-hr-note">Removal requested by ${esc(x.removalRequest.by)} · ${esc(x.removalRequest.reason)}</div>` : ''}
      ${isSuper() && ui.filter === 'removal' && x.removalRequest?.status === 'Pending' ? `<button type="button" class="iba-hr-btn rej" data-approve-removal="${esc(x.key)}">Approve removal</button><button type="button" class="iba-hr-btn ghost" data-decline-removal="${esc(x.key)}">Decline</button>` : ''}
    </div>`;
}
function listHtml() {
  if (ui.loading && !ui.wait.length && !ui.mine.length) return '<div class="iba-hr-empty">Loading…</div>';
  const rows = requestListRows();
  const own = ui.filter === 'pending' ? rows.filter(ownPendingAction) : [];
  const selected = rows.find(x => x.key === ui.sel) || (ui.filter === 'pending' ? own[0] : rows[0]);
  if (ui.filter === 'pending') {
    const waiting = rows.filter(x => !ownPendingAction(x));
    const sections = entries => {
      const groups = new Map();
      for (const x of entries) {
        const label = requestStatusText(x);
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(x);
      }
      return [...groups].map(([label, group]) => `<section><h4>${esc(label)}</h4>${group.map(x => rowHtml(x, x === selected)).join('')}</section>`).join('');
    };
    return `<section class="iba-hr-queue"><h3>Needs your action (${own.length})</h3>${sections(own) || '<p>No requests need your action.</p>'}</section>
      ${waiting.length ? `<details class="iba-hr-queue" ${waiting.some(x => x === selected) ? 'open' : ''}><summary>Waiting on others (${waiting.length})</summary>${sections(waiting)}</details>` : ''}`;
  }
  if (ui.filter === 'history') {
    const fieldStyle = 'background:#111b2a!important;color:#edf1f6!important;-webkit-text-fill-color:#edf1f6!important;border:1px solid #ffffff30!important';
    const [year, month] = (ui.historyMonth || '').split('-');
    const resultMonth = year ? MON[Number(month) - 1] + ' ' + year + ' · ' : '';
    const message = !ui.historyMonth && !ui.history.length ? 'Choose a completion month to view history.' : resultMonth + (
      rows.length ? rows.length + (rows.length === 1 ? ' request' : ' requests') : 'No requests match these filters.');
    return `<div class="iba-hr-history-picker">
      <label>Completion month<input type="month" style="${fieldStyle}" data-history-month value="${esc(ui.historyDraft || ui.historyMonth || hrDay().slice(0, 7))}"></label>
      <label>Outcome<select style="${fieldStyle}" data-history-outcome><option value="">All outcomes</option>${['completed','cancelled','rejected','removed'].map(stage => `<option value="${stage}" ${ui.historyOutcome === stage ? 'selected' : ''}>${stageLabel[stage]}</option>`).join('')}</select></label>
      <button type="button" class="iba-hr-btn" data-load-history>Load month</button>
    </div><p class="iba-hr-history-message" role="status">${message}</p>
    ${rows.map(row => rowHtml(row, row === selected)).join('')}`;
  }
  return `
    ${rows.length ? rows.map(row => rowHtml(row, row === selected)).join('') : '<div class="iba-hr-empty">No requests to show.</div>'}`;
}
// ---------------------------------------------------------------- Schedule (p531, martin): month Gantt chart, one row per employee
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function schedSrc() { // p559: all requests (schedule read) + mine + waiting, one copy each
  const seen = new Set(), out = [];
  ui.all.concat(ui.wait, ui.mine).forEach((x) => {
    if (x && !x.extension && !seen.has(x.key) && (scheduledDeployment(x) ||
      (!x.requireScheduleRelease && !x.returnedForDates && !x.removed && !x.cancelled && WAITING.includes(x.status)))) {
      seen.add(x.key); out.push(x);
    }
  });
  return out;
}
function schedRows() {
  const out = [];
  schedSrc().forEach((x) => {
    Object.keys(x.employees || {}).forEach((k) => {
      const e = x.employees[k] || {}, a = e.startDay || x.startDay, b = e.endDay || x.endDay;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(a || '') || !/^\d{4}-\d{2}-\d{2}$/.test(b || '')) return;
      out.push({ key: x.key, k, reqNo: x.reqNo || '', status: x.status || '', code: e.code || '', name: e.name || e.code || '—', desig: e.designation || '', task: e.task || x.task || '',
        site: (x.toSite && (x.toSite.code || x.toSite.name)) || '', siteName: (x.toSite && x.toSite.name) || '', a, b, oa: e.origStart || '', ob: e.origEnd || '', ended: e.ended || null });
    });
  });
  return out;
}
// p559 (martin's sample): Active (teal), Ending soon (orange, last day today / tomorrow), Next (teal outline, made ahead),
// Waiting for signatures (amber), Completed (grey), Ended early (red). Dashed = the first dates before a change.
function schedCls(r, today, tom) {
  if (r.ended) return 'end';
  if (WAITING.includes(r.status)) return 'wait';
  if (r.b < today) return 'done';
  if (r.a > today) return 'next';
  return r.b <= tom ? 'soon' : 'act';
}
function schedHtml() {
  const now = new Date(), todayS = ymd(now), tomS = ymd(new Date(Date.now() + 864e5));
  if (!/^\d{4}-\d{2}$/.test(ui.month)) ui.month = todayS.slice(0, 7);
  const [Y, M] = ui.month.split('-').map(Number);
  const n = new Date(Y, M, 0).getDate(), first = ui.month + '-01', last = ui.month + '-' + String(n).padStart(2, '0');
  const prev = ymd(new Date(Y, M - 2, 1)).slice(0, 7), next = ymd(new Date(Y, M, 1)).slice(0, 7);
  const inMonth = (a, b) => a <= last && b >= first;
  const schedule = schedRows();
  const allRows = schedule.filter((r) => inMonth(r.a, r.b) || (r.oa && r.ob && inMonth(r.oa, r.ob)));
  const siteNames = new Map();
  schedule.forEach(row => { if (row.site && (!siteNames.has(row.site) || row.siteName)) siteNames.set(row.site, row.siteName); });
  if (ui.site && !siteNames.has(ui.site)) siteNames.set(ui.site, '');
  const siteCodes = [...siteNames.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const rows = ui.site ? allRows.filter((r) => r.site === ui.site) : allRows;
  const by = new Map();
  rows.forEach((r) => { const k = norm(r.code || r.name); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
  const people = [...by.values()].sort((p, q) => String(p[0].name).localeCompare(String(q[0].name)));
  const dayN = (s) => Number(s.slice(8, 10));
  const col = (a, b) => { const s0 = a < first ? 1 : dayN(a), e0 = b > last ? n : dayN(b); return s0 + ' / ' + (e0 + 1); };
  const head = Array.from({ length: n }, (_, i) => { const d = new Date(Y, M - 1, i + 1), wd = d.getDay(); return `<span style="grid-column:${i + 1}" class="${wd === 5 ? 'fri' : ''}${ymd(d) === todayS ? ' now' : ''}">${i + 1}<small>${'SMTWTFS'[wd]}</small></span>`; }).join('');
  const todayCol = todayS.slice(0, 7) === ui.month ? dayN(todayS) : 0;
  const label = { act: 'Active', soon: 'Ending soon', next: 'Next', wait: 'Waiting for signatures', done: 'Completed', end: 'Ended early' };
  const body = people.map((list) => {
    const p = list[0];
    const bars = list.map((r) => {
      const c = schedCls(r, todayS, tomS);
      const ghost = r.oa && r.ob && (r.oa !== r.a || r.ob !== r.b) && inMonth(r.oa, r.ob) ? `<i class="ghost" style="grid-column:${col(r.oa, r.ob)}" title="${esc('First dates: ' + day(r.oa) + ' to ' + day(r.ob))}"></i>` : '';
      const bar = inMonth(r.a, r.b) ? `<button type="button" class="bar ${c}" style="grid-column:${col(r.a, r.b)}" data-bar="${esc(r.key)}" title="${esc(r.reqNo + ' · ' + r.task + ' · ' + day(r.a) + ' to ' + day(r.b) + ' · ' + label[c] + (r.ended ? ' · ' + (r.ended.reason || '') : ''))}">${c === 'next' ? 'Next: ' : ''}${esc(r.reqNo)} ${esc(r.task || '')}${r.site ? ' · ' + esc(r.site) : ''}${c === 'end' ? ' · ended early' : c === 'done' ? ' · completed' : ''}</button>` : '';
      return ghost + bar;
    }).join('');
    return `<div class="who"><b>${esc(p.name)}</b><small>${esc([employeeCode(p.code), p.site ? 'Site ' + p.site : p.desig].filter(Boolean).join(' · '))}</small></div><div class="days" style="grid-template-columns:repeat(${n},minmax(26px,1fr))">${bars}${todayCol ? `<i class="tl" style="grid-column:${todayCol}"></i>` : ''}</div>`;
  }).join('');
  // Changes: newest first, this month's people (and site)
  const keys = new Set(rows.map((r) => r.key));
  const chg = [];
  schedSrc().forEach((x) => { if (!keys.has(x.key)) return; Object.values(x.changes || {}).forEach((c) => chg.push(Object.assign({ reqNo: x.reqNo || '' }, c))); });
  chg.sort((p, q) => num(q.at) - num(p.at));
  const chgHtml = chg.length ? chg.slice(0, 12).map((c) => `<div class="chg"><small>${esc(day(c.at))}${c.by ? ' · ' + esc(c.by) : ''}</small><b>${esc(c.reqNo)} · ${esc(c.name || c.code || '')} ${esc(c.what || '')}.</b>${c.reason ? `<span>Reason: ${esc(c.reason)}</span>` : ''}</div>`).join('')
    : '<p class="iba-hr-hint">No changes this month. When HR extends, moves or ends a job early, it shows here with the reason.</p>';
  const legend = [['act', 'working at the site now'], ['soon', 'last day today or tomorrow'], ['next', 'made ahead by HR, starts when the current one ends'], ['wait', 'waiting for signatures'], ['done', 'finished, kept for history'], ['end', 'stopped before completion, with reason']]
    .map(([k, t]) => `<div><span class="pl ${k}">${label[k]}</span>${t}</div>`).join('') + '<div><span class="pl ghost">Dashed</span>the first dates before a change</div><div><span class="pl today">Red line</span>today</div>';
  return `<div class="iba-hr-schtop"><button type="button" class="iba-hr-btn" data-mon="${prev}" aria-label="Previous month">‹</button><b>${MON[M - 1]} ${Y}</b><button type="button" class="iba-hr-btn" data-mon="${next}" aria-label="Next month">›</button>
      ${todayCol ? '' : `<button type="button" class="iba-hr-btn" data-mon="${todayS.slice(0, 7)}">This month</button>`}
      <label class="iba-hr-sites">Site <select data-sched-site><option value="">All sites</option>
        ${siteCodes.map(code => {
          const name = siteNames.get(code);
          return `<option value="${esc(code)}"${ui.site === code ? ' selected' : ''}>${esc(name && name !== code ? code + ' · ' + name : code)}</option>`;
        }).join('')}</select></label></div>
    ${people.length ? `<div class="iba-hr-gantt" style="--n:${n}">
      <div class="who hd">Employee</div><div class="days hd" style="grid-template-columns:repeat(${n},minmax(26px,1fr))">${head}${todayCol ? `<i class="today" style="grid-column:${todayCol}"></i>` : ''}</div>
      ${body}</div>`
      : `<div class="iba-hr-blank"><i class="fa-solid fa-calendar-days" aria-hidden="true"></i><b>No one is scheduled${ui.site ? " at site " + esc(ui.site) : ""} in ${MON[M - 1]} ${Y}</b><p>Transfers show here as bars from start to completion, one line per employee. Use ‹ › for other months.</p></div>`}
    <div class="iba-hr-schfoot"><div><h4>Changes</h4>${chgHtml}</div><div><h4>Status colours</h4><div class="lgd">${legend}</div></div></div>`;
}
function paintList() {
  const w = dim && dim.querySelector('.iba-hr-win.wide');
  if (!w) return;
  w.querySelectorAll('[data-request-kind]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.requestKind === ui.requestType));
  });
  w.querySelectorAll('[data-request-filter]').forEach(button => {
    const key = button.dataset.requestFilter;
    button.setAttribute('aria-pressed', String(key === ui.filter));
    const rows = requestListRows(key);
    const action = key === 'pending' ? rows.filter(ownPendingAction).length : 0;
    const total = button.querySelector('[data-stage-count]');
    if (total) { total.textContent = rows.length; total.hidden = rows.length === 0; }
    const badge = button.querySelector('[data-stage-action]');
    if (badge) { badge.textContent = action; badge.hidden = action === 0; badge.setAttribute('aria-label', action + ' need your action'); }
  });
  const L = w.querySelector('[data-list]'), S = w.querySelector('[data-side]');
  if (L) L.innerHTML = listHtml();
  if (S) S.innerHTML = sideHtml();
  const request = L && requestListRows().find(x => x.key === ui.sel);
  const approvalSummary = w.querySelector('[data-approval-summary]');
  if (approvalSummary) {
    const approvals = [];
    for (const step of STEPS) {
      const signature = request?.signs?.[step.k];
      if (!signature) continue;
      const detail = signature.how === 'screen'
        ? ['Approved ' + day(signature.at), signature.esn].filter(Boolean).join(' · ')
        : paperBy(signature, step) + ' · ' + day(signature.at);
      approvals.push(`<span><b>${esc(step.label)}</b> · ${esc(detail)}</span>`);
    }
    if (request?.mdWaiver) {
      approvals.push(`<span><b>Managing Director</b> · Signature waived by ${esc(request.mdWaiver.by)} · ${esc(day(request.mdWaiver.at))}</span>`);
    }
    approvalSummary.hidden = approvals.length === 0;
    approvalSummary.innerHTML = approvals.join('');
  }
  const sv = w.querySelector('[data-schview]'); if (sv) sv.innerHTML = schedHtml();
  if (!w.querySelector('[data-list]')) return;
}
async function reloadList() {
  ui.loading = true; paintList();
  try {
    const listPage = !!dim?.querySelector('[data-reqview]');
    const active = async () => listOf(await hdb().ref(ROOT).orderByChild('endDay').startAt(hrDay()).once('value'));
    const removal = async () => listOf(await hdb().ref(ROOT).orderByChild('queueKey').equalTo('HR|Removal').once('value'));
    const [a, b, c, deletions] = await Promise.all([loadQueue(), !listPage || isHrStaff() || isSuper() ? loadMine() : [],
      listPage ? (isSuper() || isHrStaff() || canSchedule() ? active() : []) : canSchedule() ? loadAll() : [],
      listPage && isSuper() ? removal() : []]);
    ui.wait = a; ui.mine = listPage ? b.filter(x => requestStage(x) === 'pending') : b; ui.all = [...(c || []), ...deletions];
    if (listPage && ui.selectedSchedule && !ui.all.some(x => x.key === ui.selectedSchedule.key)) ui.all.push(ui.selectedSchedule);
    ui.selectedSchedule = null;
    setCounts(a, listPage ? ui.all.filter(x => !x.cancelled && norm(x.createdBy) === norm(myName())) : b);
  } catch (e) { toast((e && e.message) || 'Could not load HR requests.'); }
  ui.loading = false; paintList();
}
// p534 (martin): Schedule is its own page (HR > Schedule), not a tab of the requests window
function canSchedule() {
  if (isSuper()) return true;
  const access = paCan('hr-schedule');
  return !!myName() && (access === true || (access === null && isApproverPosition(user()?.Position)));
}
// p560 (martin): only the person ticked in Page access > Manpower (HR) > Employees (and the Super Admin) manages the employee list and PINs
function canEmp() { return !!myName() && (isSuper() || paCan('hr-emp') === true); }
function canEditEmployees() { return !isSuper() && canEmp(); }
function canSaveEmployee(employee, isNew = false) {
  return canEditEmployees() || (!!myName() && isSuper() &&
    (isNew || !!employee && (isHrTestEmployee(employee.code) || norm(employee.testProfileOwner) === norm(myName()))));
}
async function openSchedule() {
  if (!canSchedule()) return;
  if (!ready()) { toast('The HR database is not connected yet.'); return; }
  const w = openWin(`<div class="iba-hr-hd"><h2>Manpower schedule</h2><span class="iba-hr-pill">HR</span></div>
    <div class="iba-hr-sch" data-schview></div>`, true, '', 'Manpower schedule');
  w.addEventListener('click', onListClick);
  w.addEventListener('change', event => {
    if (!event.target.matches('[data-sched-site]')) return;
    ui.site = event.target.value;
    paintList();
    w.querySelector('[data-sched-site]')?.focus();
  });
  await reloadList();
}
async function openList({ extensionsOnly = false, selected } = {}) {
  if (!canList()) return;
  if (!ready()) { toast('The HR database is not connected yet.'); return; }
  const w = openWin(`<div class="iba-hr-two" data-reqview><div class="iba-hr-request-list">
    <div class="iba-hr-hd"><h2>HR Requests</h2></div>
    <div class="iba-hr-request-nav">
      <nav aria-label="Request type">${requestTypes.map(([key, label]) => `<button type="button" style="background:transparent!important;color:#edf1f6!important;-webkit-text-fill-color:#edf1f6!important" data-request-kind="${key}">${label}</button>`).join('')}</nav>
    </div>
    <nav class="iba-hr-stages" aria-label="Request stage">${['pending', 'scheduled', 'ongoing', 'history', ...(isSuper() ? ['removal'] : [])].map(key => `<button type="button" data-request-filter="${key}" style="background:var(--stage-bg)!important;color:var(--stage-text)!important;-webkit-text-fill-color:currentColor!important;border:1px solid var(--stage-border)!important;border-radius:6px!important;box-shadow:none!important">${key === 'history' ? 'History' : stageLabel[key] || 'Deletion requests'}${key === 'pending' ? '<span class="iba-hr-stage-action" data-stage-action hidden></span>' : key === 'history' ? '' : '<span class="iba-hr-stage-count" data-stage-count hidden></span>'}</button>`).join('')}</nav>
    <div class="iba-hr-list" data-list></div></div><div class="iba-hr-side iba-hr-request-preview">
    <header class="iba-hr-approval-summary" data-approval-summary hidden></header>
    <div data-side></div></div></div>`, true, '', 'HR Requests');
  ui.tab = 'req';
  ui.requestType = selected ? requestType(selected) : extensionsOnly ? 'extension' : 'transfer';
  ui.sel = selected?.key || null;
  ui.filter = selected ? completedRequest(selected) ? 'history' : requestStage(selected) : 'pending';
  ui.history = ui.filter === 'history' ? [selected] : [];
  ui.selectedSchedule = selected || null;
  ui.historyMonth = '';
  ui.historyDraft = '';
  ui.historyOutcome = '';
  w.addEventListener('click', onListClick);
  try { if (typeof ensureApproverDataCached === 'function') ensureApproverDataCached().catch(() => {}); } catch (_) {} // p608: signer email / mobile for reminders
  w.addEventListener('change', event => {
    if (event.target.matches('[data-history-month]')) {
      ui.historyDraft = event.target.value;
      return;
    }
    if (!event.target.matches('[data-history-outcome]')) return;
    ui.historyOutcome = event.target.value;
    ui.sel = null;
    paintList();
  });
  await reloadList();
}
async function onListClick(ev) {
  const t = ev.target.closest('button'); if (!t) return;
  const d = t.dataset, w = dim.querySelector('.iba-hr-win');
  const find = (k) => ui.wait.concat(ui.mine, ui.all, ui.history || []).find((x) => x.key === k);
  const err = (m) => { const e = w.querySelector('[data-side] [data-err]'); if (e) e.textContent = m; else toast(m); };
  if (d.remindMail || d.remindWa) { // p608
    const x = find(d.remindMail || d.remindWa); if (!x) return;
    try { const warn = remindSigner(x, d.remindWa ? 'wa' : 'mail'); err(warn || ''); } catch (e) { err(e.message); }
    return;
  }
  if (d.tab) {
    ui.tab = d.tab;
    w.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === ui.tab)));
    const rv = w.querySelector('[data-reqview]'), sv = w.querySelector('[data-schview]');
    if (rv) rv.hidden = ui.tab !== 'req'; if (sv) sv.hidden = ui.tab !== 'sch';
    return paintList();
  }
  if (d.mon) { ui.month = d.mon; return paintList(); }
  if (d.chg || d.endearly) { ui.chg = { key: ui.sel, k: d.chg || d.endearly, end: !!d.endearly }; return paintList(); }
  if (d.chgx !== undefined) { ui.chg = null; return paintList(); }
  if (d.chgok) {
    const f = w.querySelector('.iba-hr-chg'), v = (q) => String((f && f.querySelector(q) || {}).value || '').trim();
    t.disabled = true;
    try { await changeDates(d.chgok, ui.chg.k, ui.chg.end ? { endDay: v('[data-cb]'), reason: v('[data-cr]'), ended: true } : { startDay: v('[data-ca]'), endDay: v('[data-cb]'), reason: v('[data-cr]') }); toast(ui.chg.end ? 'Ended early · logged' : 'Dates changed · logged'); }
    catch (e) { err((e && e.message) || 'Could not save.'); t.disabled = false; return; }
    ui.chg = null; ui.sel = d.chgok; return reloadList();
  }
  if (d.bar) return openList({ selected: find(d.bar) });
  if (d.open) { ui.sel = d.open; return paintList(); }
  if (d.requestKind) { ui.requestType = d.requestKind; ui.sel = null; return paintList(); }
  if (d.requestFilter) { ui.filter = d.requestFilter; ui.sel = null; ui.chg = null; return paintList(); }
  if (d.loadHistory !== undefined) {
    const month = w.querySelector('[data-history-month]').value;
    if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return err('Choose a completion month.');
    t.disabled = true;
    try {
      const snapshot = await hdb().ref(ROOT).orderByChild('endDay').startAt(month + '-01').endAt(month + '-31').once('value');
      if (!w.isConnected || ui.filter !== 'history') return;
      ui.history = listOf(snapshot).filter(x => isSuper() || isHrStaff() || canSchedule() ||
        norm(x.createdBy) === norm(myName()) || Object.values(x.signers || {}).some(namedForMe));
      ui.historyMonth = month;
      ui.historyDraft = month;
      ui.sel = null;
      paintList();
    } catch (error) { err(error.message || 'Could not load history.'); }
    finally { t.disabled = false; }
    return;
  }
  if (d.testPreview) {
    const request = find(d.testRequest);
    const employee = request?.employees?.[d.testPreview];
    if (!employee || !confirm('Show this test transfer in the mobile Schedule for ' + (employee.name || employee.code) + '?')) return;
    t.disabled = true;
    try { await publishTestSchedule(request.key, d.testPreview); toast('Test published to the selected employee’s Schedule.'); }
    catch (error) { err(error.message || 'Could not publish the test.'); }
    finally { t.disabled = false; }
    return;
  }
  if (d.extOpen) return openExtension(find(d.extOpen));
  if (d.extRetry && canEnter()) {
    t.disabled = true;
    try {
      const request = find(d.extRetry);
      if (!scheduledDeployment(request) || !canMaintainHrRequest(request)) throw new Error('Only HR can apply a released extension.');
      await applyExtension(request.key, request);
      await reloadList();
    }
    catch (error) { err(error.message); }
    finally { t.disabled = false; }
    return;
  }
  if (d.viewForm) { const r = find(d.viewForm); if (r) previewForm(r, false); return; } // p814
  if (d.print) return printForm(find(d.print));
  if (d.moveDeployment) {
    const start = window.prompt('New start date (YYYY-MM-DD)', find(d.moveDeployment)?.startDay);
    if (start === null) return;
    const reason = window.prompt('Why is the start date changing?');
    if (reason === null) return;
    t.disabled = true;
    try { await moveDeployment(d.moveDeployment, start, reason); await reloadList(); }
    catch (error) { err(error.message || 'Could not move the deployment.'); }
    finally { t.disabled = false; }
    return;
  }
  if (d.cancelDeployment) {
    const reason = window.prompt('Why is this deployment being cancelled? This will remove it from the active schedule.');
    if (reason === null) return;
    t.disabled = true;
    try { await cancelDeployment(d.cancelDeployment, reason); await reloadList(); }
    catch (error) { err(error.message || 'Could not cancel the deployment.'); }
    finally { t.disabled = false; }
    return;
  }
  if (d.copy) { const x = find(d.copy); if (x) openEntry(x); return; }
  const x = find(d.ok || d.rej || d.paper || d.close || d.del || d.mdPrint || d.sendHrm || d.releaseSchedule ||
    d.returnDates || d.resubmitDates || d.requestRemoval || d.approveRemoval || d.declineRemoval || '');
  if (!x) return;
  t.disabled = true;
  try {
    if (d.mdPrint) {
      printForm(x);
      await markMdPrint(x.key);
    } else if (d.sendHrm) {
      const sent = await sendToHrManager(x.key); toast((sent.reqNo || '') + ' · sent to ' + sent.attention);
    } else if (d.releaseSchedule) {
      if (!confirm('Ready for deployment: ' + x.reqNo + '?')) return;
      const released = await releaseHrSchedule(x.key);
      ui.filter = completedRequest(released) ? 'history' : requestStage(released);
      if (ui.filter === 'history') ui.history = [released];
    } else if (d.returnDates || d.resubmitDates || d.requestRemoval) {
      const start = d.resubmitDates ? window.prompt('Start date (YYYY-MM-DD)', x.startDay) : '';
      if (start === null) return;
      const end = d.resubmitDates ? window.prompt('Completion date (YYYY-MM-DD)', x.endDay) : '';
      if (end === null) return;
      const reason = window.prompt(d.requestRemoval ? 'Why should this request be removed?' : 'Why are the dates changing?');
      if (reason === null) return;
      if (!reason.trim()) throw new Error('Enter a reason to continue.');
      if (d.returnDates) await returnHrDates(x.key, reason.trim());
      else if (d.resubmitDates) await resubmitHrDates(x.key, start.trim(), end.trim(), reason.trim());
      else await requestHrRemoval(x.key, reason.trim());
    } else if (d.approveRemoval || d.declineRemoval) {
      if (!confirm((d.approveRemoval ? 'Approve removal of ' : 'Decline removal of ') + x.reqNo + '?')) return;
      await decideHrRemoval(x.key, !!d.approveRemoval);
    } else if (d.ok) {
      const waiveMd = Boolean(t.closest('.iba-hr-side')?.querySelector('[data-waive-md]')?.checked);
      const activeStep = stepOf(x), r = await sign(x, 'screen', { waiveMd });
      toast('Approved · ESN ' + (r.signs?.[activeStep?.k]?.esn || 'saved'));
    }
    else if (d.rej) {
      const note = String((w.querySelector('[data-side] [data-note]') || {}).value || '').trim();
      if (!note) { err('Write a note for HR first.'); t.disabled = false; return; }
      await reject(x, note); toast('Rejected · note sent back to ' + (x.createdBy || 'HR'));
    } else if (d.paper) {
      const st = stepOf(x);
      if (!confirm((st ? st.label : 'The signer') + ' signed the printed form of ' + (x.reqNo || 'this request') + '?')) { t.disabled = false; return; }
      const r = await sign(x, 'paper'); toast(r.reqNo + ' · ' + requestStatusText(r));
    } else if (d.close) { await closeRejected(x); toast('Closed · ' + (x.reqNo || '')); }
    else if (d.del) { if (!confirm('Delete ' + (x.reqNo || 'this request') + '?')) { t.disabled = false; return; } await remove(x); ui.sel = null; toast('Deleted'); }
  } catch (e) { err((e && e.message) || 'Could not save.'); return; }
  finally { t.disabled = false; }
  ui.sel = x.key;
  return reloadList();
}

// ---------------------------------------------------------------- counts (AI Office bubble, Active Task tab, phone)
const counts = { wait: 0, hr: 0, at: 0, busy: false };
function setCounts(wait, mine) {
  counts.wait = wait.length; counts.hr = canEnter() ? hrTodo(mine).length : 0; counts.at = Date.now();
  window.dispatchEvent(new CustomEvent('iba-hr-count', { detail: { wait: counts.wait, hr: counts.hr } }));
  paintTab();
  const hadHr = paintMenuBadge.n || 0; paintMenuBadge.n = counts.wait + counts.hr;
  hookMenuBadge(); if (hadHr || paintMenuBadge.n) paintMenuBadge();
  paintHrBell();
}
function bump() { counts.at = 0; setTimeout(() => refreshCount(true), 300); }
// p814 (martin 2-Jan-2027): HR requests waiting for me (e.g. the HR Manager) also count on the side menu Active Task badge and
// make it pulse, like invoice approvals. The invoice count is kept as the app gives it; the HR count is added on top.
let menuBase = null;
function paintMenuBadge() {
  try {
    if (menuBase && menuBase.module === 'inventory') return; // the inventory page keeps its own count
    if (typeof setBadgeState !== 'function') return;
    const n = ((menuBase && menuBase.urgent) || 0) + counts.wait + counts.hr;
    [typeof wdActiveTaskBadge !== 'undefined' ? wdActiveTaskBadge : null, typeof imActiveTaskBadge !== 'undefined' ? imActiveTaskBadge : null,
      typeof wdMobileNotifyBadge !== 'undefined' ? wdMobileNotifyBadge : null, typeof imMobileNavBadge !== 'undefined' ? imMobileNavBadge : null]
      .forEach((b) => { if (b) setBadgeState(b, n); });
    if (typeof setPulseState === 'function') ['.wd-nav-activetask a', '#im-activetask-button', '#im-mobile-activetask-link']
      .forEach((q) => { const el = document.querySelector(q); if (el) setPulseState(el, n > 0); });
  } catch (e) { console.warn('[hr] menu badge', e); }
}
// p817 (martin 2-Jan-2027): the new side menu hides Active Task under WorkDesk, so HR requests waiting for me (HR Manager, COO,
// MD/CEO) also show a bell with the number in the top bar (next to Messages) and a number on "Manpower (HR)" / "HR requests".
// Click the bell = HR Requests. Hidden when nothing waits.
function paintHrBell() {
  try {
    const n = counts.wait + counts.hr;
    const msg = document.getElementById('iba-shell-messages-btn');
    let bell = document.getElementById('iba-hr-bell');
    if (!n || !msg) { if (bell) bell.remove(); }
    else {
      if (!bell) {
        bell = document.createElement('button');
        bell.type = 'button'; bell.id = 'iba-hr-bell'; bell.className = 'iba-shell-icon-btn iba-hr-bell';
        bell.title = 'HR requests waiting for you'; bell.setAttribute('aria-label', 'HR requests waiting for you');
        bell.addEventListener('click', (e) => { e.preventDefault(); openList(); });
        msg.parentNode.insertBefore(bell, msg);
      }
      const html = '<i class="fa-solid fa-bell"></i><span class="notification-badge" style="display:inline-block">' + n + '</span>';
      if (bell.innerHTML !== html) bell.innerHTML = html;
    }
    document.querySelectorAll('#iba-app-shell [data-iba-hr-group] > .iba-nav-btn, #iba-app-shell [data-iba-hrlist]').forEach((b) => {
      let c = b.querySelector('.iba-hr-navn');
      if (!n) { if (c) c.remove(); b.classList.remove('nav-pulse-active'); return; }
      if (!c) { c = document.createElement('span'); c.className = 'notification-badge iba-hr-navn'; c.style.cssText = 'display:inline-block;margin-left:6px'; b.appendChild(c); }
      if (c.textContent !== String(n)) c.textContent = n;
      b.classList.add('nav-pulse-active');
    });
  } catch (e) { console.warn('[hr] bell', e); }
}
function hookMenuBadge() {
  if (!menuBase) { // the invoice count already on the badge before the hook (not inventory)
    const b0 = typeof imActiveTaskBadge !== 'undefined' && imActiveTaskBadge ? imActiveTaskBadge : null;
    const shown = b0 && b0.style.display !== 'none' ? Number(b0.textContent) || 0 : 0;
    menuBase = { urgent: shown, module: 'workdesk', guess: true };
  }
  const orig = window.updateActiveTaskModuleBadges;
  if (typeof orig !== 'function' || orig.__ibaHr) return;
  const wrapped = function (urgent, total, moduleName) {
    const r = orig.apply(this, arguments);
    menuBase = { urgent: Number(urgent) || 0, module: moduleName };
    if (counts.wait + counts.hr) paintMenuBadge();
    return r;
  };
  Object.keys(orig).forEach((k) => { wrapped[k] = orig[k]; });
  wrapped.__ibaHr = true;
  window.updateActiveTaskModuleBadges = wrapped;
}
async function refreshCount(force) {
  if (!myName() || !ready() || counts.busy) return;
  if (!force && counts.at && Date.now() - counts.at < 60000) return paintTab();
  counts.busy = true;
  try { const [a, b] = await Promise.all([loadQueue(), loadMine()]); setCounts(a, b); }
  catch (e) { console.warn('[hr] count', e); counts.at = Date.now(); }
  counts.busy = false;
}
function paintTab() {
  const bar = $('active-task-filters'); if (!bar) return;
  let b = bar.querySelector('.iba-hr-tab');
  const n = counts.wait + counts.hr;
  if (!n) { if (b) b.remove(); return; }
  style();
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'iba-hr-tab blink-tab';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); openList(); }, true);
    bar.appendChild(b);
  }
  const html = 'HR <span class="notification-badge wd-at-count" style="background-color:#1b2430;color:#ffffff;-webkit-text-fill-color:#ffffff;">' + n + '</span>';
  if (b.innerHTML !== html) b.innerHTML = html;
  const nb = bar.querySelector('button[disabled]');
  if (nb && /No Tasks/i.test(nb.textContent)) nb.style.display = 'none';
}

// ---------------------------------------------------------------- side menu: HR first for HR staff
function canDeploymentReport() {
  if (isSuper()) return true;
  const access = paCan('hr-deployment');
  return !!myName() && (access === true || (access === null && isApproverPosition(user()?.Position)));
}
function deploymentRows(roster, requests, date) {
  const current = new Map();
  for (const request of requests) {
    if (!scheduledDeployment(request) || request.extension || request.test || !request.toSite?.code) continue;
    for (const employee of Object.values(request.employees || {})) {
      const start = employee.startDay || request.startDay;
      const end = employee.ended?.day || employee.endDay || request.endDay;
      const code = norm(employeeCode(employee.code));
      if (!code || !start || !end || start > date || end < date || (employee.ended && end === date)) continue;
      const old = current.get(code);
      if (!old || start > old.start || (start === old.start && (request.createdAt || 0) > old.at)) {
        current.set(code, { site: String(request.toSite.code), start, end,
          reference: request.reqNo || '', type: request.contractual ? 'Contractual' : 'Transfer', at: request.createdAt || 0 });
      }
    }
  }
  return roster.map(employee => {
    const assignment = current.get(norm(employeeCode(employee.code)));
    const rawSite = String(assignment ? assignment.site : employee.site || '').trim();
    const currentSite = /^(?:0+|n\/?a|nil|none|unassigned|-+)$/i.test(rawSite) ? '' : rawSite;
    const vacation = employee.vacationStart && employee.vacationReturn
      ? employee.vacationStart <= date && date < employee.vacationReturn : /vacation/i.test(employee.status);
    return { ...employee, currentSite, vacation, assignment };
  });
}
function siteReportChart(slices, total) {
  if (!total) return '';
  const colors = ['#77543f', '#355d76', '#526747', '#695575', '#916847', '#536b71', '#535a65'];
  const center = [250, 110], inner = 39;
  const point = (r, angle) => [center[0] + r * Math.cos(angle), center[1] + r * Math.sin(angle)];
  let start = -Math.PI / 2;
  const sectors = slices.map(({ label, count }, i) => {
    const angle = count * Math.PI * 2 / total;
    const end = start + Math.min(angle, Math.PI * 2 - 0.00001), middle = start + angle / 2;
    const r = i % 2 ? 83 : 89, large = angle > Math.PI ? 1 : 0;
    const path = `M${point(r,start)} A${r},${r} 0 ${large} 1 ${point(r,end)} L${point(inner,end)} A${inner},${inner} 0 ${large} 0 ${point(inner,start)} Z`;
    start += angle;
    return { label, count, path, middle, r, color: colors[i] };
  });
  const callouts = [true, false].flatMap(left => {
    const side = sectors.filter(s => (Math.cos(s.middle) < 0) === left)
      .sort((a, b) => Math.sin(a.middle) - Math.sin(b.middle));
    return side.map((s, i) => {
      const [x, y] = point(s.r - 1, s.middle);
      const labelY = center[1] + (i - (side.length - 1) / 2) * 31;
      const boxX = left ? 26 : 388, elbow = left ? 150 : 350, edge = left ? boxX + 86 : boxX;
      const label = s.label.length > 16 ? s.label.slice(0, 15) + '…' : s.label;
      return `<g><title>${esc(s.label)} · ${s.count}</title><path d="M${x},${y} H${elbow} V${labelY} H${edge}" fill="none" stroke="${s.color}"/>
        <rect x="${boxX}" y="${labelY - 9}" width="86" height="18" rx="9" fill="${s.color}"/>
        <text x="${boxX + 43}" y="${labelY + 3}" fill="white" font-size="9">${esc(label)}</text></g>`;
    });
  });
  return `<svg class="hr-site-report-chart" viewBox="0 0 500 220" role="img" aria-label="${esc(slices.map(group => group.label + ' ' + group.count).join(', '))}" text-anchor="middle" font-family="system-ui,sans-serif">
    ${callouts.join('')}${sectors.map(s => {
      const [x,y] = point((s.r + inner) / 2,s.middle);
      return `<path d="${s.path}" fill="${s.color}"/>${s.count / total >= .025 ? `<text x="${x}" y="${y + 4}" fill="white" font-size="13" font-weight="700">${s.count}</text>` : ''}`;
    }).join('')}<circle cx="250" cy="110" r="38" fill="#222b38"/><text x="250" y="111" fill="white" font-size="23" font-weight="700">${total}</text>
    <text x="250" y="128" fill="#e1e5ec" font-size="10">deployed</text></svg>`;
}
function buildSiteReport(site, date, mode) {
  const groupOf = person => {
    const value = String((mode === 'wage' ? person.wages : person.designation) || '').trim();
    return (value || (mode === 'wage' ? 'Unspecified wage' : 'Unspecified designation')).toUpperCase();
  };
  const counts = new Map();
  const people = [...site.people].sort((a,b) => groupOf(a).localeCompare(groupOf(b)) || String(a.name).localeCompare(String(b.name)));
  const rows = people.map((person,i) => {
    const group = groupOf(person);
    counts.set(group, (counts.get(group) || 0) + 1);
    const assignment = person.assignment;
    return `<tr><td>${i + 1}</td><td>${esc(employeeCode(person.code))}</td><td>${esc(person.name)}</td><td>${esc(person.designation || '—')}</td>
      <td>${esc(person.wages || '—')}</td><td>${assignment ? esc([assignment.type, assignment.reference].filter(Boolean).join(' · ')) : 'Base site'}</td>
      <td>${assignment ? esc(day(assignment.end)) : '—'}</td></tr>`;
  });
  const groups = [...counts].map(([label, count]) => ({ label, count })).sort((a,b) => b.count - a.count || a.label.localeCompare(b.label));
  const top = groups.length > 6 ? groups.slice(0, 5) : groups;
  const remaining = groups.slice(top.length);
  const slices = remaining.length ? [...top, {
    label: 'Other groups', count: remaining.reduce((sum, entry) => sum + entry.count, 0)
  }] : top;
  const split = Math.ceil(slices.length / 2), groupName = mode === 'wage' ? 'wage types' : 'designations';
  const cells = entry => entry ? `<td>${esc(entry.label)}</td><td class="hr-chart-number">${entry.count}</td>` : '<td></td><td></td>';
  const summary = remaining.length ? [...top, {
    label: `Other ${groupName} (combined)`, count: slices.at(-1).count
  }] : top;
  const summaryRows = summary.slice(0, split).map((entry,i) => `<tr>${cells(entry)}${cells(summary[i + split])}</tr>`).join('');
  const groupHeading = mode === 'wage' ? 'Wage type' : 'Designation';
  const header = `<header class="hr-site-report-heading"><strong>Manpower by Site Report</strong><span>${esc(site.code + ' · ' + site.name)}</span><span>${esc(day(date))}</span></header>`;
  const overview = `<div class="hr-site-report-overview">${siteReportChart(slices, people.length)}
    <div class="hr-chart-summary"><table><caption>${remaining.length ? 'Top 5 ' + groupName + ' + others' : 'Headcount by ' + groupHeading.toLowerCase()}</caption>
      <thead><tr><th scope="col">${groupHeading}</th><th scope="col" class="hr-chart-number">Employees</th>
      <th scope="col">${groupHeading}</th><th scope="col" class="hr-chart-number">Employees</th></tr></thead>
      <tbody>${summaryRows}</tbody></table>
      ${remaining.length ? `<p>See the full breakdown below for all ${groups.length} ${groupName}.</p>` : ''}
    </div></div>`;
  const table = visible => `<table class="hr-site-report-table"><thead><tr>${['No.','Code','Employee','Designation','Wage','Assignment','Through']
    .map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${visible.join('')}</tbody></table>`;
  return { header, overview, rows, table, groups, mode };
}
function printSiteReport(report) {
  const popup = window.open('', '_blank', 'width=1050,height=760');
  if (!popup) { toast('Allow pop-ups to open the print preview.'); return; }
  popup.opener = null;
  const pages = [];
  for (let start = 0; start < report.rows.length;) {
    const end = start + (start === 0 ? 10 : 22);
    pages.push(`<section>${report.header}${start === 0 ? report.overview : ''}${report.table(report.rows.slice(start, end))}</section>`);
    start = end;
  }
  if (report.groups.length > 6) {
    const label = report.mode === 'wage' ? 'Wage type' : 'Designation';
    const cells = group => group ? `<td>${esc(group.label)}</td><td class="hr-headcount">${group.count}</td>` : '<td></td><td></td>';
    for (let start = 0; start < report.groups.length; start += 32) {
      const chunk = report.groups.slice(start, start + 32);
      const split = Math.ceil(chunk.length / 2);
      const breakdown = chunk.slice(0, split).map((group, index) => `<tr>${cells(group)}${cells(chunk[index + split])}</tr>`).join('');
      pages.push(`<section class="hr-site-report-breakdown">${report.header}
        <div class="hr-breakdown-title"><h2>All ${report.groups.length} ${report.mode === 'wage' ? 'wage types' : 'designations'}</h2><span>Total deployed <strong>${report.rows.length}</strong></span></div>
        <table><colgroup><col><col class="hr-count-column"><col><col class="hr-count-column"></colgroup>
          <thead><tr><th scope="col">${label}</th><th scope="col" class="hr-headcount">Employees</th>
            <th scope="col">${label}</th><th scope="col" class="hr-headcount">Employees</th></tr></thead>
          <tbody>${breakdown}</tbody></table></section>`);
    }
  }
  popup.document.open();
  popup.document.write(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Manpower by Site Report</title>
    <style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font:12px system-ui;color:#141b26;margin:12px}
    section+section{break-before:page}.hr-site-report-heading{display:flex;align-items:baseline;gap:12px;border-bottom:1px solid #777;padding:0 0 5px}
    .hr-site-report-heading strong{font-size:17px}.hr-site-report-overview{display:grid;grid-template-columns:150mm minmax(0,1fr);align-items:center;gap:5mm;margin:2mm 0}
    .hr-site-report-chart{width:100%;height:51mm}
    table{width:100%;border-collapse:collapse}th,td{text-align:left;border-bottom:1px solid #b6bdc7;padding:5px 6px}tr{break-inside:avoid}
    .hr-chart-summary{width:min(100%,105mm);justify-self:end;font-size:11px}
    .hr-chart-summary caption{text-align:left;font-weight:700;padding-bottom:4px}
    .hr-chart-summary :is(th,td){padding:3px 7px;border-bottom:1px solid #c3cad4}
    .hr-chart-summary :is(th,td):nth-child(3){border-left:1px solid #aeb7c4}
    .hr-chart-summary .hr-chart-number{text-align:right;font-variant-numeric:tabular-nums}
    .hr-chart-summary p{margin:5px 0 0}
    .hr-breakdown-title{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:5mm 0 3mm}
    .hr-breakdown-title h2{margin:0;font-size:16px}.hr-breakdown-title strong{margin-left:5px;font-size:14px}
    .hr-site-report-breakdown table{table-layout:fixed;border:1px solid #aeb7c4;font-size:12px}
    .hr-site-report-breakdown .hr-count-column{width:84px}
    .hr-site-report-breakdown :is(th,td){padding:7px 10px;overflow-wrap:anywhere}
    .hr-site-report-breakdown :is(th,td):nth-child(3){border-left:1px solid #aeb7c4}
    .hr-site-report-breakdown thead th:nth-child(3){border-left-color:#687e95}
    .hr-site-report-breakdown tbody tr:nth-child(even){background:#f6f7f9}
    .hr-site-report-breakdown .hr-headcount{text-align:right;font-variant-numeric:tabular-nums}
    .hr-site-report-breakdown td.hr-headcount{font-weight:700}
    .hr-site-report-breakdown th,.hr-site-report-breakdown tbody tr{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    thead th,.hr-chart-summary thead th,.hr-site-report-breakdown thead th{background:#263d55;color:#fff;font:600 11px/1.4 system-ui,sans-serif;padding:5px 9px;border-bottom:1px solid #617489;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @media print{body{margin:0}button{display:none}.hr-site-report-overview{grid-template-columns:137mm minmax(0,1fr)}.hr-site-report-chart{width:137mm}}</style>
    <button type="button" onclick="window.print()">Print / Save PDF</button>${pages.join('')}</html>`);
  popup.document.close();
}
async function openDeploymentReport() {
  if (!canDeploymentReport() || !ready()) return;
  const w = openWin('<div class="iba-hr-list" data-deployment>Loading employee and assignment records…</div>', true, 'hr-deploy', 'Manpower by site');
  const out = w.querySelector('[data-deployment]');
  const [roster, requests, siteList] = await Promise.all([employees(), loadAll(), sites().catch(() => [])]);
  if (!w.isConnected) return;
  if (!requests || !roster.length) { out.textContent = 'The employee or assignment records could not be loaded.'; return; }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).filter(part => part.type !== 'literal');
  const asOf = Object.fromEntries(date.map(part => [part.type, part.value]));
  const siteDay = `${asOf.year}-${asOf.month}-${asOf.day}`;
  const rows = deploymentRows(roster, requests, siteDay);
  const groups = new Map(), free = [], vacation = [];
  rows.forEach(person => {
    if (person.vacation) { vacation.push(person); return; }
    if (person.currentSite) {
      if (!groups.has(person.currentSite)) groups.set(person.currentSite, []);
      groups.get(person.currentSite).push(person);
    } else if (/^working$/i.test(person.status)) free.push(person);
  });
  const labels = new Map((siteList || []).map(site => [String(site.site), site.description]));
  const deployments = [...groups].map(([code, people]) => ({ code, name: labels.get(code) || 'Site ' + code, people }));
  const deployed = deployments.reduce((total, site) => total + site.people.length, 0);
  const largest = Math.max(1, ...deployments.map(site => site.people.length));
  const byCode = (a, b) => a.code.localeCompare(b.code, undefined, { numeric: true });
  const metrics = [
    ['sites', 'Deployed', deployed], ['free', 'Working with no site', free.length], ['vacation', 'On vacation', vacation.length]
  ];
  out.innerHTML = `<div class="hr-deploy-metrics"><div>Employee records<strong>${rows.length}</strong></div>
      ${metrics.map(([key, label, count]) => `<button type="button" data-deploy-group="${key}" aria-pressed="${key === 'sites'}">${label}<strong>${count}</strong></button>`).join('')}</div>
    <div class="hr-deploy-grid">
      <section class="hr-deploy-panel" data-site-panel>
        <div class="hr-deploy-tools"><h3>Sites</h3><div class="hr-deploy-controls"><input type="search" placeholder="Find site" aria-label="Find site">
          <select aria-label="Sort sites"><option value="count">Most employees</option><option value="code">Site code</option></select></div></div>
        <div class="hr-deploy-site-list" role="region" tabindex="0" aria-label="Site headcounts"><table><thead><tr><th>Code</th><th>Site</th><th class="hr-deploy-bar">Relative headcount</th><th>Employees</th></tr></thead><tbody></tbody></table></div>
      </section>
      <section class="hr-deploy-panel hr-deploy-roster" aria-label="Employee roster">
        <input type="search" data-find-employee placeholder="Find employee" aria-label="Find employee by name or code">
        <div data-employee-results></div>
      </section>
    </div><section class="hr-site-report" data-site-report hidden>
      <div class="hr-site-report-tools"><button type="button" class="iba-hr-btn" data-site-report-back>Back to sites</button>
        <label>Group by <select data-site-report-mode style="box-sizing:border-box!important;height:30px!important;min-height:30px!important;max-height:30px!important;padding:0 8px!important"><option value="designation">Designation</option><option value="wage">Wage type</option></select></label>
        <button type="button" class="iba-hr-btn" data-site-report-print>Print / Save PDF</button></div>
      <div data-site-report-content></div>
    </section>`;
  const grid = out.querySelector('.hr-deploy-grid');
  const table = out.querySelector('tbody');
  const siteListPanel = table.closest('.hr-deploy-site-list');
  const search = out.querySelector('input');
  const sort = out.querySelector('select');
  const rosterPanel = out.querySelector('[data-employee-results]');
  const employeeSearch = out.querySelector('[data-find-employee]');
  const sitePanel = out.querySelector('[data-site-panel]');
  const reportPanel = out.querySelector('[data-site-report]');
  const reportMode = reportPanel.querySelector('[data-site-report-mode]');
  let report = null;
  let selected = '';
  function showRoster(title, people, siteCode) {
    const query = norm(employeeSearch.value);
    const matches = query ? rows.filter(person => norm(person.name).includes(query) || norm(person.code).includes(query) || norm(employeeCode(person.code)).includes(query)) : people;
    rosterPanel.innerHTML = `<div class="hr-deploy-roster-head">
      <h3>${!query && siteCode ? 'Site ' + esc(siteCode) + ' · ' : ''}${query ? 'Employee matches' : esc(title)}</h3>
      <span class="hr-deploy-total" aria-live="polite">${matches.length} ${matches.length === 1 ? 'employee' : 'employees'}</span>
      ${!query && siteCode ? '<button type="button" class="iba-hr-btn" data-site-report-open>Site report</button>' : ''}
      </div>
      ${matches.length ? `<ul class="hr-deploy-scroll" tabindex="0" aria-label="Employees">${matches.map(person => `<li><b>${esc(person.name)}</b><span>${esc(employeeCode(person.code))} · ${esc(person.designation || '—')}</span>
        ${query ? `<span>${person.currentSite ? 'Site ' + esc(person.currentSite) : 'No site'}${person.vacation ? ' · On vacation' : ''}</span>` : ''}</li>`).join('')}</ul>` : `<p>${query ? 'No matching employees.' : 'No employees in this group.'}</p>`}`;
  }
  function showSites() {
    const query = norm(search.value);
    const visible = deployments.filter(site => norm(site.code + ' ' + site.name).includes(query))
      .sort((a, b) => sort.value === 'code' ? byCode(a, b) : b.people.length - a.people.length || byCode(a, b));
    const active = visible.find(site => site.code === selected) || visible[0];
    selected = active?.code || '';
    siteListPanel.style.setProperty('--hr-site-table-height', (34 + Math.max(1, visible.length) * 42) + 'px');
    table.innerHTML = visible.length ? visible.map(({code, name, people}) => `<tr>
      <td>${esc(code)}</td><td><button type="button" data-site="${esc(code)}" aria-pressed="${code === selected}">${esc(name)}</button></td>
      <td class="hr-deploy-bar"><span aria-hidden="true"><i style="width:${100 * people.length / largest}%"></i></span></td><td>${people.length}</td></tr>`).join('')
      : '<tr><td colspan="4">No matching sites.</td></tr>';
    if (active) showRoster(active.name, active.people, active.code);
    else showRoster('No matching site roster', []);
  }
  search.addEventListener('input', showSites);
  sort.addEventListener('change', showSites);
  table.addEventListener('click', event => {
    const button = event.target.closest('[data-site]');
    if (!button) return;
    const site = deployments.find(site => site.code === button.dataset.site);
    if (!site) return;
    selected = site.code;
    table.querySelectorAll('[data-site]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    showRoster(site.name, site.people, site.code);
  });
  const tabs = [...out.querySelectorAll('[data-deploy-group]')];
  let activeGroup = 'sites';
  function refreshRoster() {
    if (activeGroup === 'free') showRoster('Working with no site', free);
    else if (activeGroup === 'vacation') showRoster('On vacation', vacation);
    else {
      const site = deployments.find(entry => entry.code === selected);
      if (site) showRoster(site.name, site.people, site.code);
      else showRoster('No matching site roster', []);
    }
  }
  employeeSearch.addEventListener('input', refreshRoster);
  function showSiteReport() {
    const site = deployments.find(entry => entry.code === selected);
    if (!site) return;
    report = buildSiteReport(site, siteDay, reportMode.value);
    reportPanel.querySelector('[data-site-report-content]').innerHTML = report.header + report.overview + report.table(report.rows);
  }
  rosterPanel.addEventListener('click', event => {
    if (!event.target.closest('[data-site-report-open]')) return;
    showSiteReport();
    grid.hidden = true;
    out.querySelector('.hr-deploy-metrics').hidden = true;
    reportPanel.hidden = false;
    reportPanel.querySelector('[data-site-report-back]').focus();
  });
  reportMode.addEventListener('change',showSiteReport);
  reportPanel.querySelector('[data-site-report-print]').onclick = () => { if (report) printSiteReport(report); };
  reportPanel.querySelector('[data-site-report-back]').onclick = () => {
    reportPanel.hidden = true;
    grid.hidden = false;
    out.querySelector('.hr-deploy-metrics').hidden = false;
    rosterPanel.querySelector('[data-site-report-open]')?.focus();
  };
  tabs.forEach(button => button.addEventListener('click', () => {
    const group = button.dataset.deployGroup;
    activeGroup = group;
    tabs.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    sitePanel.hidden = group !== 'sites';
    grid.classList.toggle('hr-deploy-single', group !== 'sites');
    if (group === 'sites') showSites();
    else refreshRoster();
  }));
  showSites();
}
function fixMenu() {
  const list = document.querySelector('#iba-app-shell .iba-nav-list');
  if (!list) return;
  // p524 put "+ HR transfer" inside WorkDesk: it moves to the HR group
  list.querySelectorAll('.iba-nav-sub [data-iba-hrreq]').forEach((b) => { if (!b.closest('[data-iba-hr-group]')) (b.closest('li') || b).remove(); });
  const hrFirst = isHrStaff();
  const invoice = list.querySelector('[data-iba-newinv]')?.closest('li');
  const requisition = list.querySelector('[data-iba-newreq]')?.closest('li');
  if (invoice && requisition && invoice.parentElement === requisition.parentElement) {
    const first = hrFirst ? requisition : invoice;
    const second = hrFirst ? invoice : requisition;
    if (first.nextElementSibling !== second) first.after(second);
  }
  let g = list.querySelector(':scope > [data-iba-hr-group]');
  const show = canEnter() || canUseHrForm('extension') || canUseHrForm('contract') || canList() || canSchedule() || canEmp() || canDeploymentReport();
  if (!show) { if (g) g.remove(); return; }
  style();
  if (!g) {
    g = document.createElement('li');
    g.className = 'iba-nav-group' + (window.__ibaNavKey === 'hr-home' ? ' is-open' : '');
    g.setAttribute('data-iba-hr-group', '');
    g.innerHTML = '<button class="iba-nav-btn" data-iba-group-toggle data-iba-sys="hr" type="button">Manpower (HR)</button><ul class="iba-nav-sub"></ul>';
    list.appendChild(g);
  }
  if (hrFirst && list.firstElementChild !== g) list.prepend(g);
  if (!hrFirst && list.lastElementChild !== g) list.append(g);
  const ul = g.querySelector('.iba-nav-sub');
  const want = (canEnter() ? '<li><button type="button" class="iba-direct-nav" data-iba-hrreq title="New manpower transfer request">+ HR transfer request</button></li>' : '') +
    (canUseHrForm('extension') ? '<li><button type="button" data-iba-hrext>' + (isSuper() ? 'Manpower extensions' : '+ Manpower extension request') + '</button></li>' : '') +
    (canUseHrForm('contract') ? '<li><button type="button" data-iba-hrcontract>+ Contractual deployment</button></li>' : '') +
    (canList() ? '<li><button type="button" data-iba-hrlist title="Manpower transfers">HR requests</button></li>' : '') +
    (canSchedule() ? '<li><button type="button" data-iba-hrsched title="Who works where, month by month">Schedule</button></li>' : '') +
    (canEmp() ? '<li><button type="button" data-iba-hremp title="Employee list, CSV import, employee PINs">Employees</button></li>' : '') +
    (canDeploymentReport() ? '<li><button type="button" data-iba-hrdeploy>Manpower by site</button></li>' : '');
  if (ul.dataset.k !== want) { ul.innerHTML = want; ul.dataset.k = want; }
  paintHrBell();
}
document.addEventListener('click', (e) => {
  const button = e.target?.closest?.('[data-iba-hrreq],[data-iba-hrext],[data-iba-hrcontract],[data-iba-hrsched],[data-iba-hrlist],[data-iba-hremp],[data-iba-hrdeploy]');
  if (!button) return;
  e.preventDefault(); e.stopPropagation();
  const deployment = button.hasAttribute('data-iba-hrdeploy');
  const emp = button.hasAttribute('data-iba-hremp'); // p561: Employees opens in the Manpower (HR) page preview pane like the other HR pages
  const extension = button.hasAttribute('data-iba-hrext');
  const contract = button.hasAttribute('data-iba-hrcontract');
  const entry = extension || contract || button.hasAttribute('data-iba-hrreq');
  const schedule = button.hasAttribute('data-iba-hrsched');
  if (deployment ? !canDeploymentReport() : emp ? !(canEmp() && window.ibaHrEmp) : entry ? !canUseHrForm(extension ? 'extension' : contract ? 'contract' : 'transfer') : schedule ? !canSchedule() : !canList()) return;
  const open = deployment ? openDeploymentReport : emp ? () => window.ibaHrEmp.open() : extension ? openExtension : contract ? openContractual : entry ? openEntry : schedule ? openSchedule : openList;
  if (document.body.classList.contains('iba-office-on') || button.closest('#iba-hr-home')) {
    void open();
  } else if (typeof window.ibaOpenShellPage === 'function') {
    void Promise.resolve(window.ibaOpenShellPage('hr-home')).then(() => open());
  } else {
    void open();
  }
}, true);
// p608: reminder link (?go=approve&hr=<key>) opened on a PC = HR Requests with that request selected (phone: js/iba-phone-next.js)
async function openGoHrOnPc() {
  const phone = (() => { try { if (typeof isMobileViewport === 'function') return !!isMobileViewport(); } catch (_) {} return (window.innerWidth || 0) <= 900; })();
  if (phone || !peekGoHr()) return;
  const key = takeGoHr(); if (!key) return;
  try {
    const x = (await hdb().ref(ROOT + '/' + key).once('value')).val();
    if (!x || x.deleted) { toast('That HR request is no longer available.'); return; }
    if (canList()) await openList({ selected: { key, ...x } });
  } catch (e) { console.warn('[hr] reminder link', e); }
}
function boot() {
  window.addEventListener('iba:skill-access', () => { fixMenu(); refreshCount(true); });
  window.addEventListener('iba:page-access', () => { fixMenu(); });
  (function waitUser(n) {
    if (myName() && ready()) { fixMenu(); refreshCount(true); setInterval(() => { fixMenu(); refreshCount(); }, 15000); openGoHrOnPc(); return; }
    if (n < 600) setTimeout(() => waitUser(n + 1), 1000);
  })(0);
}

window.ibaHr = { VERSION, CFG, STEPS, ready, loadAll, changeDates, schedCls, syncMe, republishEmployeeSchedule, empKey, employeeCode, wageGroups, canEmp, canEditEmployees, canSaveEmployee,
  _x: { hdb, splitCsv, openWin, closeWin, toast, esc, myName, sites, day, norm: (v) => norm(v), dropEmployees: () => { empCache = null; try { localStorage.removeItem(EMP_STORE); } catch (_) {} } }, canEnter, canUseHrForm, canList, canSchedule, isHrStaff, isApproverPosition, loadQueue, loadMine, create, canWaiveMd, sign, reject, closeRejected, remove,
  canDeploymentReport, deploymentRows, openDeploymentReport, openEntry, openExtension, openContractual, openList, openSchedule, closePreview, printForm, formHtml, refreshCount, statusLine, stepOf, scheduledDeployment, awaitingRelease, hrStepDone, hrStepLabel, stepLabel, needsHrManager, sendToHrManager, paperBy, legacyDeployed, day, daysBetween, durationDays, durDays,
  remindSigner, canRemindSigner, signerOf, returnHrDates, takeGoHr, peekGoHr, count: () => counts.wait + counts.hr, counts: () => ({ wait: counts.wait, hr: counts.hr }) };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
