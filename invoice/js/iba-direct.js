/* ==========================================================================
   js/iba-direct.js — 18.0.0 patch 511 (martin approved the sample, 14-Dec-2026)
   Direct Approval: invoices that are already SRV'd and only need the COO or a
   manager to approve. Same approval routine as invoices (ESN on Approve, note
   on Reject, vacation stand-ins), but kept in its own Firebase project
   (direct-4a27e). Nothing is written to the main, invoice or payment databases.

   One record per entry: direct_entries/{pushId}
     po, vendor, site, invNo, invDate, amount (number), pdfName, attention,
     queueKey ("<name>|<status>", the only thing lists ask for), note,
     status (For Approval | Approved | Rejected | Done), enteredBy, enteredAt,
     decision {by, at, note, esn}, esn.
   ESN = "D-" + 5 letters + 5 digits shuffled (like the manager ESN), reserved
   write-once at direct_esn/{base}, then "/NAME" and the place as for invoices.

   Desktop: "+ Direct" beside "+ New Requisition" opens the entry window.
            Active Task gets a "Direct N" tab: the window lists what waits for
            you (tick + Approve, or Approve / Reject one) and what came back to
            you (Print ESN, Done).
   Phone:   js/iba-phone-next.js shows a Direct tab beside Urgent | Normal
            using window.ibaDirect.loadQueue / decide.
   PDF:     OneDrive DC Files > Direct Approval > the typed file name.
   Reads:   only queueKey = "me|For Approval" (+ Approved / Rejected for the
            sender), a few KB, on sign-in, when Active Task paints (once a
            minute at most) and after an action.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaDirect) return;
const VERSION = '18.0.0-p516';

// direct-4a27e (Realtime Database only; checked live 14-Dec-2026: us-central1 default URL, rules published by martin)
const CFG = {
  authDomain: 'direct-4a27e.firebaseapp.com',
  databaseURL: 'https://direct-4a27e-default-rtdb.firebaseio.com',
  projectId: 'direct-4a27e'
};
const PDF_BASE = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/DC%20Files/Direct%20Approval/';
const ROOT = 'direct_entries';
// Who may make a Direct entry. martin 14-Dec: "anyone can add direct but for now it's Imran only".
// Matched on the first name; the Super Admin always can. Empty list = everyone.
const ENTRY_FIRST_NAMES = ['imran', 'imram'];
const ESN_ROOT = 'direct_esn';
const MAX_APPROVALS = 3; // martin 14-Dec: up to 3, like invoices

// ---------------------------------------------------------------- helpers
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const money = (v) => Number(num(v)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(v) { // DD-MMM-YY
  if (!v) return '';
  const d = new Date(typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : String(v)));
  return isNaN(d) ? String(v) : String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + '-' + String(d.getFullYear()).slice(2);
}
function ts() { return firebase.database.ServerValue.TIMESTAMP; }
function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
function myName() { const u = user(); return String((u && u.Name) || '').trim(); }
function firstName(n) { return (String(n || '').trim().split(/\s+/)[0] || 'USER').toUpperCase(); }
function A() { return window.ibaApprovals || null; }
function myNames() { try { if (A()) return A().myNames(); } catch (_) {} return [myName()].filter(Boolean); }
function namedForMe(att) { try { if (A()) return A().namedForMe(att); } catch (_) {} return norm(att) === norm(myName()); }
function superName() { try { return (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) ? SUPER_ADMIN_NAME : 'Irwin'; } catch (_) { return 'Irwin'; } }
// p516 (martin): who may add Direct entries is picked in Settings > Skill access ("Direct Approval (entry)").
// Until that rule is set, the old list (Imran) + the Super Admin keep it.
window.ibaSkillAccessExtra = (window.ibaSkillAccessExtra || []).concat([{ id: 'direct_entry', name: 'Direct Approval (entry)', group: 'WorkDesk',
  desc: 'Who may add Direct approval entries (invoices already SRV\'d that only need the COO or a manager). They get + Direct in the side menu, + Direct in the AI Office + menu, and Job Records > Direct Approval with their own entries.', built: 'Super Admin + Imran' }]);
function canEnter() {
  const n = norm(myName());
  if (!n) return false;
  if (n === norm(superName())) return true;
  try { const r = window.ibaSkillAccess && window.ibaSkillAccess.decide ? window.ibaSkillAccess.decide('direct_entry') : null; if (r === true || r === false) return r; } catch (_) {}
  return !ENTRY_FIRST_NAMES.length || ENTRY_FIRST_NAMES.includes(n.split(' ')[0]);
}
function onPhone() { return document.body.classList.contains('iba-phx') || window.matchMedia('(max-width: 760px)').matches; }
function toast(msg) {
  let t = $('iba-dir-toast');
  if (!t) { t = document.createElement('div'); t.id = 'iba-dir-toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 3200);
}
function pdfUrl(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  return PDF_BASE + encodeURIComponent(/\.pdf$/i.test(n) ? n : n + '.pdf');
}
function cleanPdf(name) {
  let n = String(name || '').trim().replace(/^.*[\\/]/, '');
  if (n && !/\.pdf$/i.test(n)) n += '.pdf';
  return n;
}

// ---------------------------------------------------------------- database
let dbi = null;
function ready() { return !!(CFG.databaseURL && window.firebase && firebase.initializeApp); }
function ddb() {
  if (dbi) return dbi;
  if (!ready()) throw new Error('The Direct database is not connected yet.');
  let app;
  try { app = firebase.app('directApproval'); } catch (_) { app = firebase.initializeApp(CFG, 'directApproval'); }
  dbi = app.database();
  return dbi;
}
function listOf(snap) {
  const out = [];
  snap.forEach((c) => { const v = c.val(); if (v && typeof v === 'object') out.push(Object.assign({ key: c.key }, v)); });
  return out;
}
async function byQueue(keys) {
  const ref = ddb().ref(ROOT);
  const snaps = await Promise.all(keys.map((k) => ref.orderByChild('queueKey').equalTo(k).once('value')));
  const seen = new Set(), out = [];
  snaps.forEach((s) => listOf(s).forEach((x) => { if (!seen.has(x.key)) { seen.add(x.key); out.push(x); } }));
  return out;
}
// waiting for me (and whoever I stand in for)
async function loadQueue() {
  const names = myNames();
  if (!names.length || !ready()) return [];
  const list = await byQueue(names.map((n) => n + '|For Approval'));
  return list.filter((x) => x.status === 'For Approval' && namedForMe(x.attention))
    .sort((a, b) => num(a.enteredAt) - num(b.enteredAt));
}
// p516: Job Records > Direct Approval = every entry I made (all statuses, Done too), read only by me
async function loadMine() {
  const n = myName();
  if (!n || !ready()) return [];
  const s = await ddb().ref(ROOT).orderByChild('enteredBy').equalTo(n).once('value');
  return listOf(s).sort((a, b) => num(b.enteredAt) - num(a.enteredAt));
}
// came back to me after a decision
async function loadReturned() {
  const n = myName();
  if (!n || !ready()) return [];
  const list = await byQueue([n + '|Approved', n + '|Rejected']);
  return list.sort((a, b) => num(b.decidedAt) - num(a.decidedAt));
}

// IBA Information: every Direct entry on one PO (shown as its own "Direct approval" folder, never mixed with invoices)
async function searchPo(po) {
  po = String(po || '').trim().replace(/^(po|lpo)[\s#:-]*/i, '');
  if (!/^[0-9A-Za-z_.-]{2,30}$/.test(po) || !ready()) return [];
  const snap = await ddb().ref(ROOT).orderByChild('po').equalTo(po).once('value');
  return listOf(snap).sort((a, b) => num(b.enteredAt) - num(a.enteredAt));
}
function statusLine(e) {
  const d = e.decision || {};
  return [e.status === 'For Approval' ? 'For Approval · with ' + (e.attention || '—') : e.status + (d.by ? ' by ' + d.by : ''), e.status === 'For Approval' ? day(e.enteredAt) : day(e.decidedAt)].filter(Boolean).join(' · ');
}

async function create(e) {
  const me = myName();
  if (!me) throw new Error('Please sign in first.');
  if (!canEnter()) throw new Error('You cannot make Direct entries yet.');
  const rec = {
    po: String(e.po || '').trim(),
    vendor: String(e.vendor || '').trim(),
    site: String(e.site || '').trim(),
    invNo: String(e.invNo || '').trim(),
    invDate: String(e.invDate || '').trim(),
    amount: num(e.amount),
    pdfName: cleanPdf(e.pdfName),
    attention: String(e.attention || '').trim(),
    note: String(e.note || '').trim(),
    status: 'For Approval',
    enteredBy: me,
    enteredAt: ts()
  };
  if (!/^[0-9A-Za-z_.-]{2,30}$/.test(rec.po)) throw new Error('Type the PO number.');
  if (!(rec.amount > 0)) throw new Error('Type the amount.');
  if (!rec.pdfName || /[\\/]/.test(rec.pdfName)) throw new Error('Type the PDF file name.');
  if (!rec.attention) throw new Error('Choose who approves it.');
  rec.queueKey = rec.attention + '|For Approval';
  const ref = ddb().ref(ROOT).push();
  await ref.set(rec);
  bump();
  return Object.assign({ key: ref.key }, rec);
}

async function newEsnBase() {
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', D = '0123456789';
  for (let i = 0; i < 30; i++) {
    const c = [];
    for (let j = 0; j < 5; j++) c.push(L.charAt(Math.floor(Math.random() * 26)));
    for (let j = 0; j < 5; j++) c.push(D.charAt(Math.floor(Math.random() * 10)));
    for (let j = c.length - 1; j > 0; j--) { const k = Math.floor(Math.random() * (j + 1)); [c[j], c[k]] = [c[k], c[j]]; }
    const base = c.join('');
    const r = await ddb().ref(ESN_ROOT + '/' + base).transaction((cur) => (cur === null ? { reservedAt: ts() } : undefined));
    if (r.committed) return base;
  }
  throw new Error('Could not make an ESN. Please try again.');
}

// Approve / Reject one entry. Returns the saved entry.
async function decide(entry, action, opts) {
  opts = opts || {};
  if (action !== 'Approved' && action !== 'Rejected') throw new Error('Unknown action.');
  const note = String(opts.note || '').trim();
  if (action === 'Rejected' && !note) throw new Error('Please write a note before rejecting.');
  const ref = ddb().ref(ROOT + '/' + entry.key);
  const cur = (await ref.once('value')).val();
  if (!cur) throw new Error('This entry was deleted.');
  if (cur.status !== 'For Approval') throw new Error('Already ' + (cur.status || 'decided') + (cur.decision && cur.decision.by ? ' by ' + cur.decision.by : '') + '.');
  if (!namedForMe(cur.attention)) throw new Error('This entry is not sent to you.');
  const me = myName();
  const had = approvalsOf(cur);
  if (action === 'Approved' && had.length >= MAX_APPROVALS) throw new Error('This entry already has ' + MAX_APPROVALS + ' approvals.');
  if (action === 'Approved' && had.some((a) => norm(a.by) === norm(me))) throw new Error('You already approved this entry.');
  let esn = '', base = '';
  if (action === 'Approved') {
    base = await newEsnBase();
    esn = 'D-' + base + '/' + firstName(me); // martin 14-Dec: "D-" so a Direct ESN never mixes with invoice ESNs
    try { if (window.ibaEsnWithPlaceAsync) esn = await window.ibaEsnWithPlaceAsync(esn); } catch (_) {}
  }
  const back = cur.enteredBy || me;
  const dec = { by: me, at: ts(), note };
  if (esn) { dec.esn = esn; dec.place = await stickerPlace(cur.attention); }
  const r = await ref.transaction((x) => {
    if (x === null) return null; // p564: first run has an empty local copy; null makes Firebase retry with the real record
    if (!x || x.status !== 'For Approval') return; // someone else was faster
    x.status = action;
    x.decision = dec;
    if (esn) {
      const ap = x.approvals || {}, slot = Object.keys(ap).length + 1;
      if (slot > MAX_APPROVALS) return;
      ap[slot] = { by: dec.by, at: dec.at, esn, place: dec.place };
      x.approvals = ap;
      if (!x.esn) x.esn = esn; // the first ESN (write-once in the rules); all ESNs are in approvals
    }
    x.decidedAt = dec.at;
    x.decidedFrom = x.attention;
    x.attention = back;
    x.queueKey = back + '|' + action;
    return x;
  });
  if (!r.committed) {
    if (base) { try { await ddb().ref(ESN_ROOT + '/' + base).update({ voided: true }); } catch (_) {} }
    const now = r.snapshot && r.snapshot.val();
    throw new Error('Already ' + ((now && now.status) || 'decided') + '.');
  }
  if (base) { try { await ddb().ref(ESN_ROOT + '/' + base).update({ esn, entry: entry.key, po: cur.po, by: me, usedAt: ts() }); } catch (_) {} }
  bump();
  return Object.assign({ key: entry.key }, r.snapshot.val());
}

// Where the ESN sticker goes on the page (martin 14-Dec, as on invoices): a manager = Middle,
// the COO = always Right bottom; when the COO is away, the stand-in's signature goes just above it (Right middle).
const PLACE_CSS = { L: 'left:10mm;bottom:20mm;', M: 'left:50%;bottom:20mm;transform:translateX(-50%);', RB: 'right:10mm;bottom:20mm;', RM: 'right:10mm;bottom:39mm;', RT: 'right:10mm;bottom:58mm;' };
async function stickerPlace(sentTo) {
  const u = user() || {};
  if (COO_RX.test(String(u.Position || ''))) return 'RB';
  let data = null;
  try { data = (typeof allApproverData !== 'undefined' && allApproverData) ? allApproverData : null; } catch (_) {}
  const to = Object.values(data || {}).find((a) => a && norm(a.Name) === norm(sentTo));
  if (to && COO_RX.test(String(to.Position || '')) && norm(sentTo) !== norm(myName())) return 'RM';
  return 'M';
}

function approvalsOf(e) {
  const ap = (e && e.approvals) || {};
  const list = Object.keys(ap).sort((a, b) => a - b).map((k) => Object.assign({ slot: Number(k) }, ap[k]));
  if (!list.length && e && e.status === 'Approved' && e.decision && e.decision.esn) list.push({ slot: 1, by: e.decision.by, at: e.decidedAt, esn: e.decision.esn, place: e.decision.place });
  return list;
}
// After an approval the sender can send the same entry to the next approver (up to 3)
async function sendNext(entry, attention, note) {
  attention = String(attention || '').trim();
  if (!attention) throw new Error('Choose the next approver.');
  const me = myName();
  const ref = ddb().ref(ROOT + '/' + entry.key);
  const r = await ref.transaction((x) => {
    if (x === null) return null; // p564: first run has an empty local copy; null makes Firebase retry with the real record
    if (!x || x.status !== 'Approved') return;
    const n = Object.keys(x.approvals || {}).length;
    if (n >= MAX_APPROVALS) return;
    if (Object.values(x.approvals || {}).some((a) => a && norm(a.by) === norm(attention))) return;
    x.status = 'For Approval';
    x.attention = attention;
    x.queueKey = attention + '|For Approval';
    x.sentAgainAt = Date.now();
    x.sentAgainBy = me;
    if (note) x.note = String(note).trim();
    return x;
  });
  if (!r.committed) throw new Error('Could not send it again (already 3 approvals, already approved by that person, or it changed).');
  bump();
  return Object.assign({ key: entry.key }, r.snapshot.val());
}

async function markDone(entry) {
  // martin 14-Dec: an approved entry stays saved as Approved (a rejected one as Rejected); Done only clears it from the lists
  await ddb().ref(ROOT + '/' + entry.key).update({ queueKey: '', doneAt: ts(), doneBy: myName() });
  bump();
}
async function remove(entry) {
  const ref = ddb().ref(ROOT + '/' + entry.key);
  const cur = (await ref.once('value')).val();
  if (cur && cur.status !== 'For Approval') throw new Error('Already ' + cur.status + '. It can no longer be deleted.');
  await ref.remove();
  bump();
}

// ---------------------------------------------------------------- ESN sticker
function qr(text) {
  try {
    if (typeof QRCode !== 'function' || !text) return '';
    const h = document.createElement('div');
    h.style.cssText = 'position:fixed;left:-9999px;top:0;';
    document.body.appendChild(h);
    new QRCode(h, { text: String(text), width: 192, height: 192, correctLevel: QRCode.CorrectLevel ? QRCode.CorrectLevel.M : 0 });
    const c = h.querySelector('canvas'), img = h.querySelector('img');
    const u = (c && c.toDataURL) ? c.toDataURL('image/png') : (img ? img.src : '');
    h.remove();
    return u || '';
  } catch (_) { return ''; }
}
function stickerHtml(e, a, css, F) {
  const code = qr(pdfUrl(e.pdfName) || a.esn);
  const when = (F.stampWhen && a.at) ? F.stampWhen(a.at) : day(a.at);
  const long = String(a.esn).length > 19;
  return '<div class="esa" style="' + css + '">' +
    '<div class="q">' + (code ? '<img src="' + code + '" alt="">' : '<span class="noqr">ESN</span>') + '</div>' +
    '<div class="t"><div class="k">APPROVED</div>' +
    '<div class="big">PO ' + esc(e.po) + ' · DIRECT</div>' +
    '<div class="esn"' + (long ? ' style="font-size:' + Math.max(5, 6.7 * 19 / String(a.esn).length).toFixed(2) + 'pt"' : '') + '>' + esc(a.esn) + '</div>' +
    '<div class="m">' + esc(when) + '</div></div></div>';
}
// every approval on one A4 page, each on its own place (two managers: the second goes Left)
function printSticker(e) {
  const F = window.ibaEsnFlow;
  const list = approvalsOf(e).filter((a) => a.esn);
  if (!list.length) { toast('No ESN to print yet.'); return; }
  if (!F || !F.printStickers) { toast('The ESN printer is not loaded. Please refresh.'); return; }
  const used = new Set(), spare = ['M', 'L', 'RM', 'RT'];
  const parts = list.map((a) => {
    let pl = PLACE_CSS[a.place] ? a.place : 'M';
    if (used.has(pl)) pl = spare.find((x) => !used.has(x)) || pl;
    used.add(pl);
    return stickerHtml(e, a, PLACE_CSS[pl], F);
  });
  F.printStickers(null, '<div class="page">' + parts.join('') + '</div>');
}

// ---------------------------------------------------------------- styles
const CSS = `
@layer iba-ui {
html body:not(#iba-no1):not(#iba-no2) .iba-nav-sub .iba-direct-nav { color: #7FE3D6 !important; -webkit-text-fill-color: #7FE3D6 !important; font-weight: 700 !important; }
html body:not(#iba-no1):not(#iba-no2) #active-task-filters > button.iba-dir-tab { --tab-color: #3FB8C8; --tab-text: #06151a; font-weight: 700 !important; }
}
#iba-dir-dim{position:fixed;inset:0;z-index:2147481500;background:rgba(4,10,16,.45);display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
#iba-dir-dim[hidden]{display:none}
#iba-dir-dim *{box-sizing:border-box}
.iba-dir-win{width:min(660px,100%);max-height:calc(100vh - 40px);overflow:auto;background:rgba(30,42,52,.96);border:1px solid rgba(255,255,255,.12);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.45);padding:20px 22px;color:#EAF4F7;font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;animation:ibaDirIn .2s ease-out}
.iba-dir-win.wide{width:min(1180px,100%)}
@keyframes ibaDirIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.iba-dir-win h2{margin:0;font:700 20px "Space Grotesk",Inter,sans-serif;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7}
.iba-dir-win h3{margin:16px 0 8px;font-size:13px;font-weight:700;color:#b9c8d3;-webkit-text-fill-color:#b9c8d3}
.iba-dir-hd{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.iba-dir-pill{font-size:11px;font-weight:800;padding:3px 10px;border-radius:999px;background:rgba(63,184,200,.16);color:#7FE3D6;-webkit-text-fill-color:#7FE3D6}
.iba-dir-pill.u{background:none;border:1px solid rgba(247,165,49,.5);color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-dir-x{margin-left:auto;background:none;border:0;color:#A7B6C4;font-size:22px;line-height:1;cursor:pointer;padding:4px 8px}
.iba-dir-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.iba-dir-f{display:flex;flex-direction:column;gap:5px;font-size:12px;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4;margin-bottom:12px}
.iba-dir-grid .iba-dir-f{margin-bottom:0}
.iba-dir-f input,.iba-dir-f select,.iba-dir-f textarea{height:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(8,16,28,.85);color:#fff;-webkit-text-fill-color:#fff;font:inherit;font-size:14px;outline:none;width:100%}
.iba-dir-f textarea{height:auto;padding:9px 12px;resize:vertical}
.iba-dir-f :is(input,select,textarea):focus{border-color:#3FB8C8;box-shadow:0 0 0 3px rgba(63,184,200,.18)}
.iba-dir-f select option{background:#13222E;color:#fff}
.iba-dir-hint{font-size:12px;color:#8FA3B3;-webkit-text-fill-color:#8FA3B3}
.iba-dir-hint.ok{color:#7FE3D6;-webkit-text-fill-color:#7FE3D6}
.iba-dir-hint.bad{color:#FCA5A5;-webkit-text-fill-color:#FCA5A5}
.iba-dir-line{display:flex;gap:8px}
.iba-dir-line input{flex:1}
.iba-dir-seg{display:flex;gap:6px;height:40px}
.iba-dir-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:40px;padding:0 16px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#2D5166;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7;font:700 14px Inter,sans-serif;cursor:pointer;white-space:nowrap;text-decoration:none}
.iba-dir-btn:disabled{opacity:.45;cursor:default}
.iba-dir-btn.t{color:#3FB8C8;-webkit-text-fill-color:#3FB8C8;background:#25465B}
.iba-dir-btn.ok{background:#3FB8C8;border-color:#3FB8C8;color:#06151a;-webkit-text-fill-color:#06151a;font-weight:800}
.iba-dir-btn.rej{background:none;border-color:rgba(229,103,92,.45);color:#E5675C;-webkit-text-fill-color:#E5675C}
.iba-dir-btn.ghost{background:none}
.iba-dir-seg .iba-dir-btn{flex:1}
.iba-dir-seg .iba-dir-btn[aria-pressed=true]{background:#294A5E;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7}
.iba-dir-seg .iba-dir-btn.u{background:none;border-color:rgba(247,165,49,.45);color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-dir-seg .iba-dir-btn.u[aria-pressed=true]{background:rgba(247,165,49,.16)}
.iba-dir-ft{display:flex;align-items:center;gap:10px;margin-top:6px}
.iba-dir-ft .iba-dir-hint{flex:1}
.iba-dir-err{color:#FCA5A5;-webkit-text-fill-color:#FCA5A5;font-size:13px;min-height:18px}
.iba-dir-two{display:flex;gap:18px;align-items:flex-start}
.iba-dir-list{flex:1.45;min-width:0}
.iba-dir-side{flex:1;min-width:0;background:rgba(20,32,42,.7);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:16px;position:sticky;top:0}
.iba-dir-bar{display:flex;align-items:center;gap:10px;background:#1A2C39;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:6px 6px 6px 10px;margin-bottom:8px;font-size:13px;color:#cfe3ea;-webkit-text-fill-color:#cfe3ea}
.iba-dir-bar .iba-dir-btn{margin-left:auto;height:36px}
.iba-dir-row{display:grid;grid-template-columns:30px 64px minmax(0,1.6fr) minmax(0,1fr) 104px 80px 96px;gap:8px;align-items:center;padding:9px 10px;border-radius:12px;background:#1F3342;border:1px solid rgba(255,255,255,.08);margin-bottom:6px;cursor:pointer;font-size:13px}
.iba-dir-row.hd{background:none;border:0;cursor:default;font-size:11px;font-weight:700;color:#8FA3B3;-webkit-text-fill-color:#8FA3B3;letter-spacing:.04em;padding-top:0;padding-bottom:2px}
.iba-dir-row.sel{background:#294B60;border-color:rgba(63,184,200,.6)}
.iba-dir-row .r{text-align:right;font-weight:700}
.iba-dir-row .c{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iba-dir-row .m{color:#A7B6C4;-webkit-text-fill-color:#A7B6C4;font-size:12px}
.iba-dir-tick{width:22px;height:22px;border-radius:50%;border:2px solid #3a4b58;background:none;padding:0;cursor:pointer;display:grid;place-items:center}
.iba-dir-tick[aria-pressed=true]{background:#3FB8C8;border-color:#3FB8C8}
.iba-dir-tick[aria-pressed=true]::after{content:"";width:9px;height:5px;border:solid #06151a;border-width:0 0 2.5px 2.5px;transform:rotate(-45deg) translate(1px,-1px)}
.iba-dir-tag{font-size:11px;font-weight:700;border-radius:999px;padding:2px 8px;white-space:nowrap;justify-self:start;border:1px solid rgba(255,255,255,.18);color:#cfe3ea;-webkit-text-fill-color:#cfe3ea}
.iba-dir-tag.u{border-color:rgba(247,165,49,.5);color:#F7A531;-webkit-text-fill-color:#F7A531}
.iba-dir-tag.t{border-color:rgba(63,184,200,.5);color:#3FB8C8;-webkit-text-fill-color:#3FB8C8}
.iba-dir-tag.r{border-color:rgba(229,103,92,.5);color:#E5675C;-webkit-text-fill-color:#E5675C}
.iba-dir-amt{font:700 28px "Space Grotesk",Inter,sans-serif;margin:6px 0 10px}
.iba-dir-amt small{font:600 13px Inter,sans-serif;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4}
.iba-dir-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:10px}
.iba-dir-meta div{background:#25465B;border-radius:10px;padding:7px 10px;min-width:0}
.iba-dir-meta small{display:block;font-size:11px;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4}
.iba-dir-meta b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.iba-dir-note{background:#25465B;border-radius:10px;padding:8px 10px;font-size:13px;color:#c5d3dc;-webkit-text-fill-color:#c5d3dc;margin-bottom:10px;white-space:pre-wrap}
.iba-dir-acts{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:10px}
.iba-dir-empty{text-align:center;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4;padding:26px 10px;border:1px dashed rgba(255,255,255,.14);border-radius:14px}
#iba-dir-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);opacity:0;z-index:2147481600;background:#1F3342;border:1px solid rgba(63,184,200,.5);color:#EAF4F7;padding:10px 16px;border-radius:12px;font:600 14px Inter,sans-serif;transition:opacity .2s,transform .2s;pointer-events:none;max-width:90vw}
#iba-dir-toast.on{opacity:1;transform:translate(-50%,0)}
#iba-dir-rec{margin-top:12px;font:500 13px Inter,system-ui,sans-serif;color:#EAF4F7}
#iba-dir-rec .iba-dir-rechead{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
#iba-dir-rec .iba-dir-rechead>div{flex:1 1 260px;min-width:0}
#iba-dir-rec .iba-dir-rechead b{display:block;font-size:16px;color:#7FE3D6;-webkit-text-fill-color:#7FE3D6}
#iba-dir-rec .iba-dir-rechead small{color:#A7B6C4;-webkit-text-fill-color:#A7B6C4}
#iba-dir-rec input[type=search]{height:36px;min-width:240px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:#0E1B2B;color:#fff;-webkit-text-fill-color:#fff}
#iba-dir-rec [data-rec-n]{color:#A7B6C4;-webkit-text-fill-color:#A7B6C4;font-size:12px}
#iba-dir-rec button{height:30px;padding:0 10px;border-radius:8px;border:1px solid rgba(63,184,200,.55);background:rgba(63,184,200,.14);color:#7FE3D6;-webkit-text-fill-color:#7FE3D6;font-weight:700;font-size:12px;cursor:pointer;white-space:nowrap}
#iba-dir-rec .iba-dir-recwrap{overflow:auto;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(10,16,22,.72)}
#iba-dir-rec table{width:100%;border-collapse:collapse}
#iba-dir-rec th{position:sticky;top:0;background:#13212d;text-align:left;font-size:11.5px;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4;padding:9px 10px;font-weight:700}
#iba-dir-rec td{padding:9px 10px;border-top:1px solid rgba(255,255,255,.07);vertical-align:top;color:#EAF4F7;-webkit-text-fill-color:#EAF4F7}
#iba-dir-rec .n{text-align:right;white-space:nowrap}
#iba-dir-rec td.esn{font-family:ui-monospace,Menlo,monospace;font-size:12px;white-space:nowrap}
#iba-dir-rec td.acts{white-space:nowrap}
#iba-dir-rec td.acts button+button{margin-left:6px}
#iba-dir-rec .iba-dir-recnote{margin-top:4px;font-size:12px;color:#c5d3dc;-webkit-text-fill-color:#c5d3dc}
#iba-dir-rec .iba-dir-recempty{text-align:center;padding:26px 10px;color:#A7B6C4;-webkit-text-fill-color:#A7B6C4}
#iba-dir-rec .iba-dir-tag.ok{border-color:rgba(63,184,120,.55);color:#8FE3B0;-webkit-text-fill-color:#8FE3B0}
#iba-dir-rec tr::before,#iba-dir-rec tr::after{content:none!important;display:none!important}
@layer iba-ui{html body:not(#iba-no1):not(#iba-no2) #iba-dir-rec tr::before,html body:not(#iba-no1):not(#iba-no2) #iba-dir-rec tr::after{content:none!important;display:none!important}}
#report-tabs .iba-dir-rectab{color:#7FE3D6!important;-webkit-text-fill-color:#7FE3D6!important}
#report-tabs .iba-dir-rectab.active{color:#06151a!important;-webkit-text-fill-color:#06151a!important;background:#3FB8C8!important}
@media (max-width:900px){.iba-dir-two{flex-direction:column}.iba-dir-side{width:100%;position:static}.iba-dir-row{grid-template-columns:30px 60px minmax(0,1fr) 96px}.iba-dir-row>:nth-child(4),.iba-dir-row>:nth-child(6),.iba-dir-row>:nth-child(7){display:none}}
@media (max-width:560px){.iba-dir-grid{grid-template-columns:1fr}}
`;
function style() {
  if ($('iba-dir-css')) return;
  const s = document.createElement('style'); s.id = 'iba-dir-css'; s.textContent = CSS;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------- window
let dim = null;
// p536 (martin): only one form window at a time - opening this one closes New invoice / Add New Job / New Requisition / delivery / the other pop-up
function closeOtherForms(keep) {
  try { const m = document.getElementById('standard-job-modal'); if (m && !m.classList.contains('hidden') && window.closeStandardJobModal) window.closeStandardJobModal(); } catch (_) {}
  try { const t = document.getElementById('transfer-job-modal'); if (t && !t.classList.contains('hidden') && window.closeTransferModal) window.closeTransferModal(); } catch (_) {}
  try { const ig = document.getElementById('iba-ig-host'); if (ig && getComputedStyle(ig).display !== 'none') window.ibaInvGuide?.close?.(); } catch (_) {}
  ['iba-dir-dim', 'iba-hr-dim'].forEach((id) => { if (id === keep) return; const d = document.getElementById(id); if (d && !d.hidden) { d.hidden = true; d.innerHTML = ''; } });
}
// and the other way round: a side-menu job button (+ Add New Job / + New Invoice / + New Requisition) closes Direct / HR
document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('[data-iba-nav="wd-add-job"],[data-iba-newinv],[data-iba-newreq],[data-iba-nav="inv-active-job"]'); if (b) closeOtherForms(''); }, true);
function openWin(html, wide) {
  style();
  closeOtherForms('iba-dir-dim');
  if (!dim) {
    dim = document.createElement('div'); dim.id = 'iba-dir-dim'; dim.hidden = true;
    dim.addEventListener('mousedown', (e) => { if (e.target === dim) closeWin(); });
    dim.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWin(); });
    document.body.appendChild(dim);
  }
  dim.innerHTML = '<div class="iba-dir-win' + (wide ? ' wide' : '') + '" role="dialog" aria-modal="true">' + html + '</div>';
  dim.hidden = false;
  const x = dim.querySelector('.iba-dir-x'); if (x) x.onclick = closeWin;
  return dim.firstChild;
}
function closeWin() { if (dim) { dim.hidden = true; dim.innerHTML = ''; } }

// approvers who can receive a Direct entry: the COO and managers
const COO_RX = /\b(coo|chief operating officer|chief operations officer)\b/i;
async function approverChoices() {
  try { if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(); } catch (_) {}
  let data = null;
  try { data = (typeof allApproverData !== 'undefined' && allApproverData) ? allApproverData : null; } catch (_) {}
  try { if (!data && typeof allApproverDataCache !== 'undefined') data = allApproverDataCache; } catch (_) {}
  const out = [], seen = new Set();
  Object.values(data || {}).forEach((u) => {
    if (!u || !u.Name) return;
    if (norm(u.Status) === 'disabled' || norm(u.Status) === 'inactive') return;
    const pos = String(u.Position || '');
    // martin 14-Dec: the COO and all managers (MEP, Finance Manager, Project Director...); not the Managing Director / CEO
    const coo = COO_RX.test(pos), mgr = (/manager|director/i.test(pos)) && !/managing director|\bceo\b|chief executive/i.test(pos);
    if (!coo && !mgr) return;
    const n = String(u.Name).trim();
    if (seen.has(n)) return; seen.add(n);
    out.push({ name: n, pos: pos.trim(), coo });
  });
  return out.sort((a, b) => (b.coo - a.coo) || a.name.localeCompare(b.name));
}

async function poInfo(po) {
  po = String(po || '').trim();
  if (!po) return null;
  let d = null;
  try { if (typeof getInvoicePurchaseOrderDetails === 'function') d = await getInvoicePurchaseOrderDetails(po); } catch (_) {}
  try { if ((!d || !Object.keys(d).length) && typeof allPOData !== 'undefined' && allPOData) d = allPOData[po] || null; } catch (_) {}
  if (!d) return null;
  const vendor = d['Supplier Name'] || d['Supplier Name:'] || d.vendor || '';
  const site = d['Project ID'] || d['Project ID:'] || d.site || '';
  return (vendor || site) ? { vendor: String(vendor).trim(), site: String(site).trim() } : null;
}

// ---------------------------------------------------------------- entry window
async function openEntry(prefill) {
  if (!myName()) { toast('Please sign in first.'); return; }
  if (!canEnter()) { toast('Direct entries are not open for you yet.'); return; }
  if (!ready()) { toast('The Direct database is not connected yet.'); return; }
  const p = prefill || {};
  const w = openWin(`
    <div class="iba-dir-hd"><h2>New Direct approval</h2><span class="iba-dir-pill">Direct</span><button type="button" class="iba-dir-x" aria-label="Close">×</button></div>
    <p class="iba-dir-hint" style="margin:-6px 0 14px">For invoices already SRV'd that only need the COO or a manager. Saved in the Direct database, not in Invoice Records.</p>
    <div class="iba-dir-grid">
      <label class="iba-dir-f">PO number<input data-f="po" autocomplete="off" value="${esc(p.po || '')}"><span class="iba-dir-hint" data-po-hint></span></label>
      <label class="iba-dir-f">Invoice no.<input data-f="invNo" autocomplete="off"></label>
      <label class="iba-dir-f">Vendor<input data-f="vendor" autocomplete="off"></label>
      <label class="iba-dir-f">Site<input data-f="site" autocomplete="off"></label>
      <label class="iba-dir-f">Amount (QAR)<input data-f="amount" inputmode="decimal" autocomplete="off"></label>
      <label class="iba-dir-f">Invoice date<input data-f="invDate" type="date"></label>
    </div>
    <label class="iba-dir-f" style="margin-top:12px">PDF file name (one PDF, already in DC Files › Direct Approval)
      <span class="iba-dir-line"><input data-f="pdfName" autocomplete="off" placeholder="e.g. 4471-INV-2291.pdf"><button type="button" class="iba-dir-btn t" data-open-pdf>Open PDF</button></span>
      <span class="iba-dir-hint">Open PDF checks the name: the PDF should open from OneDrive.</span>
    </label>
    <div class="iba-dir-grid">
      <label class="iba-dir-f">Send to<select data-f="attention"><option value="">Loading…</option></select></label>
    </div>
    <label class="iba-dir-f" style="margin-top:12px">Note to approver (optional)<textarea data-f="note" rows="2"></textarea></label>
    <div class="iba-dir-err" data-err></div>
    <div class="iba-dir-ft"><span class="iba-dir-hint">After Send: For Approval</span><button type="button" class="iba-dir-btn ghost" data-cancel>Cancel</button><button type="button" class="iba-dir-btn ok" data-send>Send for approval</button></div>`);
  const f = (k) => w.querySelector('[data-f="' + k + '"]');
  w.querySelector('[data-cancel]').onclick = closeWin;
  w.querySelector('[data-open-pdf]').onclick = () => {
    const u = pdfUrl(cleanPdf(f('pdfName').value));
    if (!u) { w.querySelector('[data-err]').textContent = 'Type the PDF file name first.'; return; }
    window.open(u, '_blank', 'noopener');
  };
  const hint = w.querySelector('[data-po-hint]');
  let lastPo = '';
  const look = async () => {
    const po = f('po').value.trim();
    if (!po || po === lastPo) return;
    lastPo = po; hint.className = 'iba-dir-hint'; hint.textContent = 'Looking up PO ' + po + '…';
    const r = await poInfo(po);
    if (f('po').value.trim() !== po) return;
    if (r) {
      if (!f('vendor').value.trim() || f('vendor').dataset.auto) { f('vendor').value = r.vendor; f('vendor').dataset.auto = '1'; }
      if (!f('site').value.trim() || f('site').dataset.auto) { f('site').value = r.site; f('site').dataset.auto = '1'; }
      hint.className = 'iba-dir-hint ok'; hint.textContent = 'Found: ' + [r.vendor, r.site ? 'Site ' + r.site : ''].filter(Boolean).join(' · ');
    } else { hint.className = 'iba-dir-hint bad'; hint.textContent = 'PO not in the PO list. Type the vendor and site.'; }
  };
  f('po').addEventListener('change', look);
  f('po').addEventListener('blur', look);
  ['vendor', 'site'].forEach((k) => f(k).addEventListener('input', () => { delete f(k).dataset.auto; }));
  setTimeout(() => f('po').focus(), 50);
  if (p.po) look();
  approverChoices().then((list) => {
    const sel = f('attention');
    sel.innerHTML = '<option value="">Choose…</option>' + list.map((a) => `<option value="${esc(a.name)}">${esc(a.name)}${a.pos ? ' · ' + esc(a.pos) : ''}</option>`).join('');
    const coo = list.filter((a) => a.coo);
    if (coo.length === 1) sel.value = coo[0].name;
    if (!list.length) sel.innerHTML = '<option value="">No COO or manager found</option>';
  });
  w.querySelector('[data-send]').onclick = async (ev) => {
    const b = ev.currentTarget, err = w.querySelector('[data-err]');
    err.textContent = '';
    const v = (k) => f(k).value;
    const d = v('invDate');
    b.disabled = true; b.textContent = 'Sending…';
    try {
      const rec = await create({ po: v('po'), vendor: v('vendor'), site: v('site'), invNo: v('invNo'), invDate: d, amount: v('amount'), pdfName: v('pdfName'), attention: v('attention'), note: v('note') });
      closeWin();
      toast('Sent to ' + rec.attention + ' for approval · PO ' + rec.po);
    } catch (e) {
      err.textContent = (e && e.message) || 'Could not save. Please try again.';
      b.disabled = false; b.textContent = 'Send for approval';
    }
  };
}

// ---------------------------------------------------------------- desktop list window
const ui = { wait: [], back: [], sel: null, ticks: new Set(), loading: false };
function statusTag(e) {
  if (e.status === 'Approved') return '<span class="iba-dir-tag t">Approved</span>';
  if (e.status === 'Rejected') return '<span class="iba-dir-tag r">Rejected</span>';
  return '<span class="iba-dir-tag">For Approval</span>'; // martin 14-Dec: no Normal / Urgent for Direct
}
function rowHtml(e, tickable) {
  const k = esc(e.key);
  return `<div class="iba-dir-row${ui.sel === e.key ? ' sel' : ''}" data-open="${k}">
    ${tickable ? `<button type="button" class="iba-dir-tick" data-tick="${k}" aria-pressed="${ui.ticks.has(e.key)}" aria-label="Tick"></button>` : '<span></span>'}
    <b>${esc(e.po)}</b><span class="c">${esc(e.vendor || '—')}</span><span class="c">${esc(e.invNo || '—')}</span>
    <span class="r">${esc(money(e.amount))}</span><span class="m">${esc(day(e.status === 'For Approval' ? e.enteredAt : e.decidedAt))}</span>${statusTag(e)}</div>`;
}
function sideHtml() {
  const all = ui.wait.concat(ui.back);
  const e = all.find((x) => x.key === ui.sel) || all[0];
  if (!e) return '<div class="iba-dir-empty">Nothing here. Direct entries sent to you, and your own entries after a decision, show up here.</div>';
  ui.sel = e.key;
  const mine = e.status === 'For Approval';
  const dec = e.decision || {};
  return `<div style="display:flex;gap:8px;align-items:center"><span class="iba-dir-pill">Direct</span>${mine ? '' : statusTag(e)}</div>
    <h2 style="margin-top:8px">${esc(e.vendor || 'Vendor')}</h2>
    <div class="iba-dir-amt">${esc(money(e.amount))} <small>QAR</small></div>
    <div class="iba-dir-meta"><div><small>PO</small><b>${esc(e.po)}</b></div><div><small>Invoice</small><b>${esc(e.invNo || '—')}</b></div>
      <div><small>Site</small><b>${esc(e.site || '—')}</b></div><div><small>Sent by · on</small><b>${esc(e.enteredBy || '—')} · ${esc(day(e.enteredAt))}</b></div>
      ${e.invDate ? `<div><small>Invoice date</small><b>${esc(day(e.invDate))}</b></div>` : ''}${mine ? '' : `<div><small>${esc(e.status)} by · on</small><b>${esc(dec.by || '—')} · ${esc(day(e.decidedAt))}</b></div>`}</div>
    ${e.note ? `<div class="iba-dir-note">${esc(e.note)}</div>` : ''}
    ${!mine && dec.note ? `<div class="iba-dir-note"><b>Note:</b> ${esc(dec.note)}</div>` : ''}
    ${approvalsOf(e).length ? `<div class="iba-dir-note"><b>Approvals ${approvalsOf(e).length} of ${MAX_APPROVALS}</b>${approvalsOf(e).map((a) => `<br>${esc(a.by)} · ${esc(day(a.at))} · ${esc(a.esn)}`).join('')}</div>` : ''}
    <button type="button" class="iba-dir-btn t" style="width:100%;margin-bottom:10px" data-pdf="${esc(e.key)}">Open PDF · ${esc(e.pdfName || '')}</button>
    <div class="iba-dir-err" data-err></div>
    ${mine ? `<label class="iba-dir-f">Note (needed to reject)<textarea rows="2" data-note></textarea></label>
      <div class="iba-dir-acts"><button type="button" class="iba-dir-btn rej" data-rej="${esc(e.key)}">Reject</button><button type="button" class="iba-dir-btn ok" data-ok="${esc(e.key)}">Approve</button></div>`
    : `${e.status === 'Approved' && approvalsOf(e).length < MAX_APPROVALS ? `<label class="iba-dir-f">Send to the next approver (optional)<span class="iba-dir-line"><select data-next-to><option value="">Loading…</option></select><button type="button" class="iba-dir-btn t" data-next="${esc(e.key)}">Send</button></span></label>` : ''}
      <div class="iba-dir-acts">${approvalsOf(e).length ? `<button type="button" class="iba-dir-btn t" data-print="${esc(e.key)}">Print ESN</button>` : '<span></span>'}<button type="button" class="iba-dir-btn ok" data-done="${esc(e.key)}">Done</button></div>`}`;
}
function listHtml() {
  const hd = '<div class="iba-dir-row hd"><span></span><span>PO</span><span>VENDOR</span><span>INVOICE</span><span style="text-align:right">QAR</span><span>DATE</span><span>STATUS</span></div>';
  const n = [...ui.ticks].filter((k) => ui.wait.some((x) => x.key === k)).length;
  const tot = ui.wait.filter((x) => ui.ticks.has(x.key)).reduce((a, x) => a + num(x.amount), 0);
  let h = '';
  if (ui.loading && !ui.wait.length && !ui.back.length) return '<div class="iba-dir-empty">Loading…</div>';
  h += `<h3>Waiting for your approval (${ui.wait.length})</h3>`;
  h += ui.wait.length ? `<div class="iba-dir-bar"><button type="button" class="iba-dir-tick" data-all aria-pressed="${n > 0 && n === ui.wait.length}" aria-label="Tick all"></button>Tick rows to approve together<button type="button" class="iba-dir-btn ok" data-many${n ? '' : ' disabled'}>Approve${n ? ' ' + n + ' · ' + money(tot) : ' ticked'}</button></div>` + hd + ui.wait.map((e) => rowHtml(e, true)).join('')
    : '<div class="iba-dir-empty">Nothing is waiting for you.</div>';
  if (ui.back.length) h += `<h3>Back to you (${ui.back.length})</h3>` + hd + ui.back.map((e) => rowHtml(e, false)).join('');
  return h;
}
function paintList() {
  const w = dim && dim.querySelector('.iba-dir-win.wide');
  if (!w) return;
  w.querySelector('[data-list]').innerHTML = listHtml();
  w.querySelector('[data-side]').innerHTML = sideHtml();
  const nx = w.querySelector('[data-next-to]');
  if (nx) {
    const cur = ui.back.find((x) => x.key === ui.sel), done = new Set(approvalsOf(cur).map((a) => norm(a.by)));
    approverChoices().then((list) => {
      if (!nx.isConnected) return;
      nx.innerHTML = '<option value="">Choose…</option>' + list.filter((a) => !done.has(norm(a.name))).map((a) => `<option value="${esc(a.name)}">${esc(a.name)}${a.pos ? ' · ' + esc(a.pos) : ''}</option>`).join('');
    });
  }
  if (!ui.wait.concat(ui.back).length) w.querySelector('[data-side]').style.display = 'none';
  else w.querySelector('[data-side]').style.display = '';
}
async function reloadList() {
  ui.loading = true; paintList();
  try {
    const [w, b] = await Promise.all([loadQueue(), loadReturned()]);
    ui.wait = w; ui.back = b;
    counts.n = w.length + b.length; counts.at = Date.now(); paintTab();
    window.dispatchEvent(new CustomEvent('iba-direct-count', { detail: { wait: w.length, back: b.length } }));
  } catch (e) { toast((e && e.message) || 'Could not load Direct approvals.'); }
  ui.loading = false; paintList();
}
async function openList() {
  if (!ready()) { toast('The Direct database is not connected yet.'); return; }
  const w = openWin(`<div class="iba-dir-hd"><h2>Direct approvals</h2><span class="iba-dir-pill">Direct</span><button type="button" class="iba-dir-btn ghost" style="margin-left:auto;height:34px" data-new>+ Direct</button><button type="button" class="iba-dir-x" style="margin-left:0" aria-label="Close">×</button></div>
    <div class="iba-dir-two"><div class="iba-dir-list" data-list></div><div class="iba-dir-side" data-side></div></div>`, true);
  const nb = w.querySelector('[data-new]');
  if (canEnter()) nb.onclick = () => openEntry(); else nb.remove();
  w.addEventListener('click', onListClick);
  await reloadList();
}
async function onListClick(ev) {
  const t = ev.target.closest('button, .iba-dir-row'); if (!t) return;
  const d = t.dataset, w = dim.querySelector('.iba-dir-win');
  const find = (k) => ui.wait.concat(ui.back).find((x) => x.key === k);
  const err = (m) => { const e = w.querySelector('[data-side] [data-err]'); if (e) e.textContent = m; else toast(m); };
  if (d.tick) { ev.stopPropagation(); ui.ticks.has(d.tick) ? ui.ticks.delete(d.tick) : ui.ticks.add(d.tick); return paintList(); }
  if (d.all !== undefined) { const on = ui.wait.length && ui.wait.every((x) => ui.ticks.has(x.key)); ui.wait.forEach((x) => (on ? ui.ticks.delete(x.key) : ui.ticks.add(x.key))); return paintList(); }
  if (d.open) { ui.sel = d.open; return paintList(); }
  if (d.pdf) { const e = find(d.pdf); if (e) window.open(pdfUrl(e.pdfName), '_blank', 'noopener'); return; }
  if (d.print) { return printSticker(find(d.print)); }
  if (d.next) {
    const e = find(d.next), to = String((w.querySelector('[data-next-to]') || {}).value || '');
    if (!e) return;
    if (!to) { err('Choose the next approver.'); return; }
    t.disabled = true;
    try { await sendNext(e, to); ui.sel = null; toast('Sent to ' + to + ' for approval ' + (approvalsOf(e).length + 1) + ' of ' + MAX_APPROVALS); }
    catch (x) { err((x && x.message) || 'Could not send.'); t.disabled = false; return; }
    return reloadList();
  }
  if (d.done) {
    const e = find(d.done); if (!e) return;
    t.disabled = true;
    try { await markDone(e); ui.back = ui.back.filter((x) => x !== e); ui.sel = null; toast('Done · PO ' + e.po); }
    catch (x) { err((x && x.message) || 'Could not save.'); }
    return paintList();
  }
  if (d.ok || d.rej) {
    const e = find(d.ok || d.rej); if (!e) return;
    const note = String((w.querySelector('[data-side] [data-note]') || {}).value || '').trim();
    if (d.rej && !note) { err('Write a note for the sender first.'); return; }
    t.disabled = true;
    try {
      const r = await decide(e, d.ok ? 'Approved' : 'Rejected', { note });
      ui.wait = ui.wait.filter((x) => x.key !== e.key); ui.ticks.delete(e.key); ui.sel = null;
      toast(d.ok ? 'Approved · ESN ' + r.esn : 'Rejected · note sent back to ' + (r.attention || 'the sender'));
    } catch (x) { err((x && x.message) || 'Could not save.'); t.disabled = false; return; }
    return reloadList();
  }
  if (d.many !== undefined) {
    const list = ui.wait.filter((x) => ui.ticks.has(x.key));
    if (!list.length) return;
    if (!confirm('Approve ' + list.length + ' Direct entr' + (list.length === 1 ? 'y' : 'ies') + ', total QAR ' + money(list.reduce((a, x) => a + num(x.amount), 0)) + '? Each gets its own ESN.')) return;
    t.disabled = true;
    const bad = [];
    for (let i = 0; i < list.length; i++) {
      t.textContent = 'Approving ' + (i + 1) + ' of ' + list.length + '…';
      try { await decide(list[i], 'Approved', {}); } catch (x) { bad.push('PO ' + list[i].po + ': ' + ((x && x.message) || x)); }
    }
    ui.ticks.clear();
    toast((list.length - bad.length) + ' approved' + (bad.length ? ' · ' + bad.length + ' not saved' : ''));
    if (bad.length) alert(bad.join('\n'));
    return reloadList();
  }
}

// ---------------------------------------------------------------- Active Task tab + side menu
const counts = { n: 0, at: 0, busy: false };
function bump() { counts.at = 0; setTimeout(refreshCount, 300); REC.list = null; if (REC.on) setTimeout(() => showRec(true), 400); }
async function refreshCount(force) {
  if (!myName() || !ready() || counts.busy) return;
  if (!force && counts.at && Date.now() - counts.at < 60000) return paintTab();
  counts.busy = true;
  try {
    const [w, b] = await Promise.all([loadQueue(), loadReturned()]);
    counts.n = w.length + b.length; counts.at = Date.now();
    window.dispatchEvent(new CustomEvent('iba-direct-count', { detail: { wait: w.length, back: b.length } }));
  } catch (e) { console.warn('[direct] count', e); counts.at = Date.now(); }
  counts.busy = false;
  paintTab();
}
function paintTab() {
  const bar = $('active-task-filters'); if (!bar) return;
  let b = bar.querySelector('.iba-dir-tab');
  if (!counts.n) { if (b) b.remove(); return; }
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'iba-dir-tab blink-tab';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopImmediatePropagation(); openList(); }, true);
    bar.appendChild(b);
  }
  const html = 'Direct <span class="notification-badge wd-at-count" style="background-color:#1b2430;color:#ffffff;-webkit-text-fill-color:#ffffff;">' + counts.n + '</span>';
  if (b.innerHTML !== html) b.innerHTML = html;
  const nb = bar.querySelector('button[disabled]');
  if (nb && /No Tasks/i.test(nb.textContent)) nb.style.display = 'none';
}
function fixMenu() {
  const nr = document.querySelector('.iba-nav-sub [data-iba-newreq]');
  if (!nr) return;
  const ul = nr.closest('ul') || nr.parentElement.parentElement;
  const have = ul && ul.querySelector('[data-iba-direct]');
  if (!canEnter()) { if (have) (have.closest('li') || have).remove(); return; }
  if (have) return;
  // martin 14-Dec: + Direct on its own line BELOW + New Requisition (not beside it)
  const li = document.createElement('li');
  li.className = 'iba-dir-navli';
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'iba-direct-nav'; b.setAttribute('data-iba-direct', ''); b.textContent = '+ Direct';
  b.title = 'New Direct approval (already SRV, needs COO / manager)';
  li.appendChild(b);
  nr.parentElement.after(li);
}
document.addEventListener('click', (e) => {
  const t = e.target && e.target.closest && e.target.closest('[data-iba-direct]');
  if (!t) return;
  e.preventDefault(); e.stopPropagation();
  openEntry();
}, true);

// ---------------------------------------------------------------- Job Records > Direct Approval (p516)
const REC = { on: false, list: null, q: '', busy: false };
function recPanel() {
  let p = $('iba-dir-rec');
  if (!p) {
    const host = $('reporting-printable-area');
    if (!host || !host.parentNode) return null;
    p = document.createElement('div'); p.id = 'iba-dir-rec'; p.hidden = true;
    host.parentNode.insertBefore(p, host);
    p.addEventListener('input', (e) => { if (e.target.matches('[data-rec-q]')) { REC.q = e.target.value; paintRecRows(); } });
    p.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const k = t.dataset.recPdf || t.dataset.recPrint || t.dataset.recOpen;
      const it = (REC.list || []).find((x) => x.key === k);
      if (t.hasAttribute('data-rec-reload')) { REC.list = null; showRec(true); return; }
      if (!it) return;
      if (t.dataset.recPdf) { const u = pdfUrl(it.pdfName); if (u) window.open(u, '_blank', 'noopener'); }
      else if (t.dataset.recPrint) printSticker(it);
    });
  }
  return p;
}
function recStatus(e) {
  const done = e.doneAt ? ' · Done' : '';
  if (e.status === 'Approved') return '<span class="iba-dir-tag ok">Approved' + done + '</span>';
  if (e.status === 'Rejected') return '<span class="iba-dir-tag r">Rejected' + done + '</span>';
  return '<span class="iba-dir-tag">For Approval</span>';
}
function paintRecRows() {
  const p = $('iba-dir-rec'); if (!p) return;
  const body = p.querySelector('tbody'); if (!body) return;
  const q = norm(REC.q);
  const rows = (REC.list || []).filter((e) => !q || norm([e.po, e.vendor, e.site, e.invNo, e.pdfName, e.attention, e.status, e.esn, approvalsOf(e).map((a) => a.by + ' ' + a.esn).join(' ')].join(' ')).includes(q));
  const cnt = p.querySelector('[data-rec-n]'); if (cnt) cnt.textContent = rows.length + ' of ' + (REC.list || []).length;
  body.innerHTML = rows.length ? rows.map((e) => {
    const aps = approvalsOf(e);
    return '<tr><td>' + esc(day(e.enteredAt)) + '</td><td><b>' + esc(e.po) + '</b></td><td>' + esc(e.vendor || '') + '</td><td>' + esc(e.site || '') + '</td><td>' + esc(e.invNo || '') + '</td>' +
      '<td class="n">' + esc(money(e.amount)) + '</td>' +
      '<td>' + (aps.length ? aps.map((a) => esc(a.by) + ' · ' + esc(day(a.at))).join('<br>') : esc(e.attention || '')) + '</td>' +
      '<td>' + recStatus(e) + (e.status === 'Rejected' && e.decision && e.decision.note ? '<div class="iba-dir-recnote">' + esc(e.decision.note) + '</div>' : '') + '</td>' +
      '<td class="esn">' + (aps.filter((a) => a.esn).map((a) => esc(a.esn)).join('<br>') || '—') + '</td>' +
      '<td class="acts"><button type="button" data-rec-pdf="' + esc(e.key) + '" title="' + esc(e.pdfName) + '">PDF</button>' + (aps.some((a) => a.esn) ? '<button type="button" data-rec-print="' + esc(e.key) + '">Print ESN</button>' : '') + '</td></tr>';
  }).join('') : '<tr><td colspan="10" class="iba-dir-recempty">' + (REC.list && REC.list.length ? 'Nothing matches the search.' : 'No Direct entries made by you yet.') + '</td></tr>';
}
async function showRec(on) {
  REC.on = !!on;
  const p = recPanel(), area = $('reporting-printable-area'), strip = $('job-records-summary-strip'), sb = document.querySelector('#wd-reporting .wd-premium-searchbar');
  document.querySelectorAll('#report-tabs .iba-dir-rectab').forEach((b) => b.classList.toggle('active', REC.on));
  if (REC.on) document.querySelectorAll('#report-tabs button:not(.iba-dir-rectab)').forEach((b) => b.classList.remove('active'));
  [area, strip, sb].forEach((x) => { if (x) x.style.display = REC.on ? 'none' : ''; });
  if (!p) return;
  p.hidden = !REC.on;
  if (!REC.on) return;
  p.innerHTML = '<div class="iba-dir-rechead"><div><b>Direct Approval</b><small>Only the entries you made. Saved in the Direct database, not in Invoice Records.</small></div>' +
    '<input type="search" data-rec-q placeholder="Search PO, vendor, site, ESN…" value="' + esc(REC.q) + '"><span data-rec-n></span><button type="button" data-rec-reload>Reload</button></div>' +
    '<div class="iba-dir-recwrap"><table class="iba-dir-rectable"><thead><tr><th>Entered</th><th>PO</th><th>Vendor</th><th>Site</th><th>Invoice no.</th><th class="n">Amount</th><th>Sent to / approved by</th><th>Status</th><th>ESN</th><th></th></tr></thead><tbody><tr><td colspan="10" class="iba-dir-recempty">Loading…</td></tr></tbody></table></div>';
  if (!REC.list && !REC.busy) {
    REC.busy = true;
    try { REC.list = await loadMine(); } catch (err) { REC.list = []; toast('Could not load Direct entries: ' + (err && err.message || err)); }
    REC.busy = false;
  }
  paintRecRows();
}
function paintRecTab() {
  const tabs = $('report-tabs');
  if (!tabs) return;
  const have = tabs.querySelector('.iba-dir-rectab');
  if (!canEnter() || document.body.classList.contains('inventory-mode')) { if (have) have.remove(); if (REC.on) showRec(false); return; }
  if (!have) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'iba-dir-rectab'; b.textContent = 'Direct Approval';
    tabs.appendChild(b);
  }
  const b = tabs.querySelector('.iba-dir-rectab');
  b.classList.toggle('active', REC.on);
  // a person who only has this tab (no other Job Records) lands on it
  if (!REC.on && !tabs.querySelector('button:not(.iba-dir-rectab)') && $('wd-reporting') && !$('wd-reporting').classList.contains('hidden')) showRec(true);
}
document.addEventListener('click', (e) => {
  const t = e.target && e.target.closest && e.target.closest('#report-tabs button');
  if (!t) return;
  if (t.classList.contains('iba-dir-rectab')) { e.preventDefault(); e.stopPropagation(); showRec(true); return; }
  if (REC.on) showRec(false);
}, true);
document.addEventListener('click', (e) => { // leaving Job Records closes the Direct view
  const n = e.target && e.target.closest && e.target.closest('[data-iba-nav]');
  if (n && REC.on && n.getAttribute('data-iba-nav') !== 'wd-job-records') showRec(false);
}, true);

function boot() {
  style();
  fixMenu();
  const bar = $('active-task-filters');
  if (bar) new MutationObserver(() => { if (!bar.querySelector('.iba-dir-tab')) { paintTab(); refreshCount(false); } }).observe(bar, { childList: true });
  const rt = $('report-tabs');
  if (rt) new MutationObserver(() => paintRecTab()).observe(rt, { childList: true });
  const wr = $('wd-reporting');
  if (wr) new MutationObserver(() => paintRecTab()).observe(wr, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('iba:skill-access', () => { fixMenu(); paintRecTab(); });
  (function waitUser(n) {
    if (myName()) { fixMenu(); paintRecTab(); refreshCount(true); return; }
    if (n < 240) setTimeout(() => waitUser(n + 1), 500);
  })(0);
  console.info('%cIBA Direct approval ' + VERSION + ' loaded', 'color:#138A97;font-weight:700');
}

window.ibaDirect = { VERSION, count: () => counts.n, CFG, MAX_APPROVALS, approvalsOf, sendNext, ready, canEnter, searchPo, statusLine, loadQueue, loadReturned, create, decide, markDone, remove, pdfUrl, printSticker, openEntry, openList, refreshCount, money, day, loadMine, showRecords: showRec };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
})();
