/* ==========================================================================
   js/iba-office-print.js — 18.0.0 patch 145 (ESN printing on A4 Color)
   IBA Office (Super Admin only). Loaded by js/iba-office.js when the office opens.

   1. Trigger: every office refresh between 8:30 AM and 6:00 PM (Qatar time) the
      bot looks in the saved invoice copy for invoices that are Approved, have an
      ESN, are back with you (Attention = you or your stand-in) and are not site
      flow. Each one gets ONE queue row per ESN in
      system_settings/office_print_queue/{PO}_{key} (Firebase transaction), so
      re-saves never stage it again. A later approval (new ESN) stages it again.
      Approvals from before the first run are not staged by themselves (they may
      already be on paper): the tray offers "Add older approved". New approvals
      print automatically when the PDF name matches exactly and the helper is ready.
   2. The printer in your office = "Ready to Print". Each row: the PDF found in
      DC Files\INVOICE (or the problem / a pick list), the ESN position (COO
      starts at right bottom and other approvers start in the middle), Preview,
      Print, Skip. Missing or ambiguous PDFs stay in the tray for manual handling.
   3. Print: page 1 only + the same QR sticker as the Print ESN window, drawn into
      the page (pdf-lib), sent to the small Windows helper, which prints it on
      A4 Color. Queue row -> printed, a history line on the invoice and an
      office log line. "Print again" asks first. The invoice status is not changed.
   The Windows helper (others\print-helper\iba-print-helper.ps1) is the only
   thing that touches your PC: it reads the INVOICE folder and prints.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOfficePrint) return;
const VERSION = '18.0.0-p821';
const HELPER_MIN = '18.0.0-p151'; // patch 151: helper that checks the Windows queue
const ROOT = 'system_settings/office_print_queue';
const HELPER = 'http://localhost:47123';
const TOKEN_KEY = 'iba-print-helper-token-v1';
const PRINTER = 'A4 Color';
const PDFLIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
const PLACES = [['M', 'Middle'], ['RB', 'Right bottom'], ['RM', 'Right middle'], ['RT', 'Right top'], ['L', 'Left']];
// mm from the paper edges, same as the Print ESN window (js/iba-1702-esn.js PLACE_CSS)
const PLACE_MM = { L: { left: 10, bottom: 20 }, M: { center: true, bottom: 20 }, RB: { right: 10, bottom: 20 }, RM: { right: 10, bottom: 39 }, RT: { right: 10, bottom: 58 } };
const STICKER_W = 46, STICKER_H = 14.6;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
const G = (n) => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
const mainDb = () => G('db') || window.db || null;
const invDb = () => G('invoiceDb') || window.invoiceDb || null;
const me = () => { const u = G('currentApprover') || window.currentApprover || {}; return String(u.Name || 'Irwin').trim(); };
const safe = (v) => String(v || '').replace(/[.#$\[\]\/\\]/g, '_');
const idOf = (po, key) => safe(po) + '_' + safe(key);
const placeName = (k) => (PLACES.find((p) => p[0] === k) || [k, k])[1];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function money(v) { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
function qatarNow() { try { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()); const h = +p.find((x) => x.type === 'hour').value, m = +p.find((x) => x.type === 'minute').value; return h * 60 + m; } catch (_) { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); } }
function inHours() { // p409: Friday off, Thursday until 2 PM (bot work hours)
  if (typeof window.ibaOfficeWorkHours === 'function' && !window.ibaOfficeWorkHours()) return false;
  const t = qatarNow(); return t >= 8 * 60 + 30 && t < 18 * 60; }
function clock(t) { if (!t) return ''; const d = new Date(Number(t)); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? ' AM' : ' PM'); }

// ---------------------------------------------------------------- who / which
function forMe(att) { const A = window.ibaApprovals; try { if (A && A.namedForMe) return A.namedForMe(att); } catch (_) {} return norm(att).includes(norm(me())); }
function approvedAt(r) { const d = r.approvalDecision || {}; return Number(d.timestamp) || Number(r.statusChangedAt) || 0; }
function slots(r) { const n = Number(r.approvalCount); return n > 0 ? n : 1; }
const RIGHT_SLOTS = ['RB', 'RM', 'RT'];
const nameKey = value => norm(value).replace(/[^a-z0-9]/g, '');
function isCooName(value) {
  const key = nameKey(value);
  if (!key) return false;
  if (/^(?:engr?|mr)?eali$/.test(key)) return true;
  // p817 (martin): while the "CEO approver · Me (test)" switch is On, the Super Admin also counts as the COO, so a test
  // COO Approval he approves himself goes on to CEO Approval like the real COO's
  try { if (window.ibaCeoTest?.on?.() && key === nameKey(window.SUPER_ADMIN_NAME || (typeof SUPER_ADMIN_NAME !== 'undefined' ? SUPER_ADMIN_NAME : 'Irwin'))) return true; } catch (_) {}
  let directory = typeof window.getApproversDataSafe === 'function' ? window.getApproversDataSafe() : null;
  if (!directory || !Object.keys(directory).length) directory = G('allApproverData') || {};
  return Object.values(directory).some(person => person && nameKey(person.Name || person.name) === key &&
    /\b(coo|chief operating officer|chief operations officer)\b/.test(norm(person.Position || person.position)));
}
function isCooApproval(invoice) {
  const decision = invoice.approvalDecision || {};
  if (decision.kind === 'coo') return true; // p817: approved from COO Approval status = the COO step, whoever was named
  const names = [decision.name, decision.nameShort].filter(Boolean);
  if (!names.length) names.push(invoice.last_approver);
  return names.some(isCooName);
}
function retainedCooApproval(invoice) {
  return !!invoice && norm(invoice.status) === 'approved' && isCooName(invoice.attention) && isCooApproval(invoice);
}
function occupiedPlaces(previous) {
  if (!previous) return [];
  return [...new Set([...(Array.isArray(previous.occupied) ? previous.occupied : []),
    previous.prev?.place, previous.place].filter(place => PLACES.some(([key]) => key === place)))];
}
function defaultPlace(coo, occupied) {
  const choices = coo ? RIGHT_SLOTS : ['M', ...RIGHT_SLOTS];
  return choices.find(place => !occupied.includes(place)) || '';
}
// p626 DNA (Delivery Note Approval): DNA invoices never get a sticker. js/iba-office-dna.js stamps their ESN on the
// DN page of the combined PDF instead. Only a CEO decision on a DNA invoice follows the normal Ready to Print path.
function dnaSkip(r) { return !!(r && r.dna && (r.approvalDecision || {}).kind !== 'ceo'); } // r.dna = record, or true on a task-index row
// p843 (martin): while Test mode is On only martin's own test approvals run through COO -> pit stop -> CEO.
// A real COO approval (approved by anyone but the Super Admin) is left alone by Rafi and Ana until Test mode is Off.
function testHold(r) {
  try {
    if (!r || !window.ibaCeoTest?.on?.() || !isCooApproval(r)) return false;
    const d = r.approvalDecision || {}, who = d.name || d.nameShort || r.last_approver || '';
    return nameKey(who) !== nameKey(window.SUPER_ADMIN_NAME || (typeof SUPER_ADMIN_NAME !== 'undefined' ? SUPER_ADMIN_NAME : 'Irwin'));
  } catch (_) { return false; }
}
function wants(r) {
  if (testHold(r)) return false; // p843
  if (r && (r.approvalDecision || {}).kind === 'ceo') return false; // p810 (martin): MD approved in the app = "MD approved · print page 1" list (js/iba-coo-print.js), printed by hand, then With Accounts
  if (r && window.ibaDna?.dnWaits?.(r)) return false; // p660: an Approved invoice now waits for its delivery note scan (ESN stamped on the DN page), no sticker
  return r && !dnaSkip(r) && norm(r.status) === 'approved' && String(r.esn || '').trim() && r.approvalFlow !== 'site' && !r.esnState && (forMe(r.attention) || retainedCooApproval(r));
}

// ---------------------------------------------------------------- queue
let Qd = {}, meta = {}, ctx = { log: () => {} }, busyIds = {};
const isPrimary = () => !!window.ibaSessionLock?.isPrimary();
// 18.0.0 patch 161 (martin): a page that went to the printer must never stay in Ready to Print. If the "printed" mark
// could not be saved (connection dropped right after printing), it is kept here and saved on the next read.
const PENDING_KEY = 'iba-rtp-printed-pending-v1';
function pendingGet() { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {}; } catch (_) { return {}; } }
function pendingSet(o) { try { if (Object.keys(o).length) localStorage.setItem(PENDING_KEY, JSON.stringify(o)); else localStorage.removeItem(PENDING_KEY); } catch (_) {} }
function writePrintReceipt(ref, receipt) {
  return ref.transaction((row) => {
    if (!row) return row;
    if (receipt.esn && row.esn !== receipt.esn) return;
    return { ...row, ...receipt };
  }, undefined, false);
}
async function markPrinted(ref, id, upd) { let err = null; for (let i = 0; i < 3; i++) { try { const result = await writePrintReceipt(ref, upd); const p = pendingGet(); delete p[id]; pendingSet(p); return result.committed && !!result.snapshot.val(); } catch (e) { err = e; await new Promise((ok) => setTimeout(ok, 1200 * (i + 1))); } }
  const p = pendingGet(); p[id] = upd; pendingSet(p); console.warn('[ready to print] printed mark not saved yet', id, err); return false; }
// p393: the background check (every 3 min) reuses the queue it already has for up to 15 min instead of
// downloading the whole queue each time. Safe: every stage/claim is a Firebase transaction on its own row.
let queueAt = 0;
async function loadQueue(reuseMs) {
  const d = mainDb(); if (!d) return Qd;
  if (reuseMs && queueAt && Date.now() - queueAt < reuseMs && !Object.keys(pendingGet()).length) return Qd;
  const pend = pendingGet(); if (isPrimary()) for (const id of Object.keys(pend)) { try { await writePrintReceipt(d.ref(`${ROOT}/${id}`), pend[id]); delete pend[id]; } catch (_) {} } pendingSet(pend);
  const v = (await d.ref(ROOT).once('value')).val() || {};
  meta = v._meta || {}; delete v._meta; Object.keys(pend).forEach((id) => { if (v[id]) Object.assign(v[id], pend[id]); }); Qd = v; queueAt = Date.now(); return Qd;
}
function rowsOf(state) { return Object.keys(Qd).map((k) => Object.assign({ id: k }, Qd[k])).filter((x) => !state || x.state === state || (state === 'staged' && (x.state === 'error' || x.state === 'printing'))); }
function count() { return rowsOf('staged').length; }

// p768 (martin): "CEO Approval (phone)" switch, beside Ana's COO switch. On = a COO approval is not printed: its ESN goes
// into the invoice PDF in DC Files\INVOICE (the helper keeps the original 7 days) and the invoice goes to CEO Approval.
// Off (default) = paper as before. true / false, or null when it could not be read yet (then COO rows wait, nothing is guessed).
let phoneCfg = null, phoneAt = 0;
async function ceoPhone(force) {
  if (!force && phoneCfg !== null && Date.now() - phoneAt < 120000) return phoneCfg;
  try { phoneCfg = (await mainDb().ref('system_settings/office_pipeline/ceoPhone').once('value')).val() === true; phoneAt = Date.now(); }
  catch (e) { console.warn('[ready to print] CEO Approval (phone) switch not read', e); if (force) return null; }
  return phoneCfg;
}
const esnMarker = (esn) => 'IBA-DNA-ESN:' + safe(esn); // same marker Ana uses, so an ESN is never stamped twice
async function pdfHasEsn(bytes, esn) { const L = await pdfLib(), d = await L.PDFDocument.load(bytes, { ignoreEncryption: true }); return String(d.getKeywords() || '').split(/\s+/).includes(esnMarker(esn)); }
async function sha256(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

async function handoffPrinted(row) {
  if (!isPrimary() || !row.handoffPending || row.state !== 'printed') return;
  const lookup = G('updateInvoiceTaskLookup');
  const coo = Object.values(G('allApproverData') || {}).find((person) =>
    /^e\s*\.?\s*ali$/i.test(String(person?.Name || '').trim()) && /\bcoo\b|chief operating officer/i.test(person.Position || ''));
  if (!coo || !lookup) throw new Error('The E. Ali COO account or active task lookup is unavailable.');
  const invoiceRef = invDb().ref(`invoice_entries/${row.po}/${row.key}`);
  const at = Date.now();
  const historyKey = invoiceRef.child('history').push().key;
  // p764 (martin): a COO approval (manual COO Approval, p698/699) is the last approval before the CEO. Once its ESN
  // page is printed it goes on to CEO Approval, the same as Ana's DN scan route does. Before p764 it stayed Approved.
  const fixedAtt = G('imBatchFixedAttentionForStatus');
  const ceo = String((typeof fixedAtt === 'function' && fixedAtt('CEO Approval')) || '').trim();
  const result = await invoiceRef.transaction((current) => {
    if (!current) return current;
    if (current.officeEsnHandoff?.esn === row.esn) return current;
    if (!wants(current) || String(current.esn).trim() !== row.esn) return;
    if (isCooApproval(current)) return { ...current, status: 'CEO Approval', remarks: 'CEO Approval', ...(row.noPaper ? { attention: me(), ceoHold: { at, by: me(), esn: row.esn } } : ceo ? { attention: ceo } : {}), // p842: phone route waits in the pit stop
      statusChangedAt: at, statusQueueAt: at, updatedAt: at, lastUpdated: at, updatedBy: me(), approvalReturnOpen: false,
      urgent: null, urgentBy: null, urgentAt: null,
      ...(row.noPaper ? { phoneEsn: row.esn, phoneEsnAt: at, phoneEsnFile: row.file || '', phonePrintedAt: null } : {}),
      officeEsnHandoff: { esn: row.esn, previousAttention: current.attention || '', at, to: 'CEO Approval' },
      history: { ...current.history, [historyKey]: { action: 'CEO Approval', by: me(), timestamp: at,
        note: row.noPaper ? `Rafi put COO ESN ${row.esn} in the invoice PDF (not printed, CEO Approval on phone). Waiting in the pit stop for ${me()} to send it to the MD.` : `Rafi printed COO ESN ${row.esn}. Sent to CEO Approval${ceo ? ' (' + ceo + ')' : ''}.` } } };
    return { ...current, status: 'In Process', remarks: 'In Process', attention: coo.Name.trim(),
      statusChangedAt: at, statusQueueAt: at, updatedAt: at, lastUpdated: at, updatedBy: me(), approvalReturnOpen: false,
      officeEsnHandoff: { esn: row.esn, previousAttention: current.attention || '', at },
      history: { ...current.history, [historyKey]: { action: 'In Process', by: me(), timestamp: at,
        note: `Rafi printed ESN ${row.esn}. Handed over to ${coo.Name.trim()} (COO).` } } };
  }, undefined, false);
  const current = result.snapshot.val();
  if (current?.officeEsnHandoff?.esn === row.esn && (norm(current.status) === 'ceo approval' || (norm(current.status) === 'in process' && current.attention === coo.Name.trim()))) {
    await lookup(row.po, row.key, current, current.officeEsnHandoff.previousAttention);
    G('updateLocalInvoiceCache')?.(row.po, row.key, current);
  }
  await mainDb().ref(`${ROOT}/${row.id}`).transaction((entry) => entry?.esn === row.esn ? { ...entry, handoffPending: null } : undefined, undefined, false);
}

async function retryHandoffs(rows) {
  for (const row of rowsOf('printed').filter((entry) => entry.handoffPending)) {
    try { await handoffPrinted(row); } catch (error) { console.warn('[ESN handoff]', row.po, error); }
  }
  // p764: COO-approved invoices whose ESN page Rafi printed before p764 stayed Approved (the handoff skipped them).
  // Same ESN printed + still Approved with the COO decision = move them on to CEO Approval now.
  for (const r of rows || []) {
    const q = Qd[idOf(r.po, r.key)];
    if (!q || q.state !== 'printed' || q.handoffPending || q.esn !== String(r.esn || '').trim() || !wants(r) || !isCooApproval(r)) continue;
    try { await handoffPrinted({ id: idOf(r.po, r.key), ...q, handoffPending: true }); } catch (error) { console.warn('[ESN handoff] COO catch-up', r.po, error); }
  }
}

async function stage(r, why, autoPrint) {
  const id = idOf(r.po, r.key), esn = String(r.esn).trim();
  // fresh read of the one invoice: the saved copy can be minutes old
  let inv = r; try { const s = (await invDb().ref(`invoice_entries/${r.po}/${r.key}`).once('value')).val(); if (s) inv = Object.assign({ po: r.po, key: r.key }, s); } catch (_) {}
  if (!wants(inv) || String(inv.esn).trim() !== esn) return false;
  const pi = (ctx && ctx.poInfo) ? ctx.poInfo(r.po, inv) : {};
  const coo = isCooApproval(inv);
  const res = await mainDb().ref(`${ROOT}/${id}`).transaction((cur) => {
    if (cur && cur.esn === esn) return; // already staged / printed / skipped for this ESN
    const occupied = occupiedPlaces(cur?.state === 'printed' ? cur : cur?.prev ? { ...cur.prev, occupied: cur.occupied } : null);
    return { esn, state: 'staged', place: defaultPlace(coo, occupied), occupied, po: String(r.po), key: String(r.key), invNumber: inv.invNumber || '', invName: inv.invName || '', invEntryID: inv.invEntryID || '',
      vendor: pi.vendor || inv.vendorName || '', site: String(pi.site || inv.site || ''), value: inv.invValue || '', approver: inv.last_approver || '', coo, approvals: slots(inv), autoPrint: !!autoPrint,
      stagedAt: Date.now(), stagedBy: why || 'bot', prev: cur && cur.state === 'printed' ? { esn: cur.esn || '', printedAt: cur.printedAt || 0, place: cur.place || '' } : null };
  });
  if (res.snapshot) { const cur = res.snapshot.val(); if (cur) Qd[id] = cur; } // p393: keep the in-memory queue right even when nothing changed
  return res.committed;
}
// rows = every invoice in the office's saved copy (no extra download)
let scanning = false, olderN = 0, olderList = [];
async function scan(rows, c, force, reuseMs) {
  if (c) ctx = c; if (scanning || !isPrimary()) return 0; scanning = true; let n = 0;
  try {
    await loadQueue(reuseMs);
    await retryHandoffs(rows);
    if (!meta.startedAt) { meta.startedAt = Date.now(); try { await mainDb().ref(ROOT + '/_meta').update({ startedAt: meta.startedAt, by: me() }); } catch (_) {} }
    const cand = (rows || []).filter((r) => wants(r) && !((Qd[idOf(r.po, r.key)] || {}).esn === String(r.esn).trim()));
    olderList = cand.filter((r) => approvedAt(r) && approvedAt(r) < meta.startedAt); olderN = olderList.length;
    if (!inHours() && !force) return 0;
    for (const r of cand.filter((x) => !(approvedAt(x) && approvedAt(x) < meta.startedAt))) { try { if (await stage(r, null, true)) n++; } catch (e) { console.warn('[ready to print] stage', r.po, e); } }
    await autoPrintPending();
    if (n && ctx && ctx.log) ctx.log(`<b>Rafi</b> put ${n} approved invoice${n > 1 ? 's' : ''} on <b>Ready to Print</b>. Exact PDF matches print automatically; unresolved PDFs stay in the tray.`);
    if (n && ctx && ctx.botSay) ctx.botSay('Rafi', `${n} ready to print`);
  } finally { scanning = false; }
  return n;
}

// ---------------------------------------------------------------- helper on the PC
function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } }
async function helper(path, opts) {
  opts = opts || {}; const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opts.timeout || 20000);
  try {
    const res = await fetch(HELPER + path, { method: opts.method || 'GET', body: opts.body, signal: ctl.signal, headers: Object.assign({ 'X-IBA-Token': token() }, opts.headers || {}) });
    if (opts.bytes) { if (!res.ok) throw new Error((await res.text()) || ('Helper error ' + res.status)); return new Uint8Array(await res.arrayBuffer()); }
    const j = await res.json().catch(() => ({ ok: false, error: 'Helper answered in a way I did not understand.' }));
    if (!res.ok || j.ok === false) throw new Error(j.error || ('Helper error ' + res.status));
    return j;
  } catch (e) { if (e.name === 'AbortError') throw new Error('The print helper did not answer in time.'); if (e instanceof TypeError) throw new Error('The print helper is not running on this PC.'); throw e; }
  finally { clearTimeout(t); }
}
let health = null;
async function checkHelper() { try { health = await helper('/health', { timeout: 4000 }); } catch (e) { health = { ok: false, error: e.message }; } return health; }
function baseName(name) { const f = G('getSharePointPdfBaseName'); if (typeof f === 'function') return f(name); return String(name || '').replace(/\s*\.pdf\s*$/i, '').replace(/\s+/g, ' ').trim(); }
async function findPdf(x) {
  const name = baseName(x.invName);
  if (!name || norm(name) === 'nil') return { found: null, candidates: [], problem: 'This invoice has no invoice name (Nil), so there is no PDF to look for.' };
  const prefix = [x.site, x.po, x.invEntryID].filter(Boolean).join('-');
  const j = await helper('/find?name=' + encodeURIComponent(name + '.pdf') + '&prefix=' + encodeURIComponent(prefix));
  return { found: j.found || null, how: j.how || '', candidates: j.candidates || [], problem: j.found ? '' : (j.candidates && j.candidates.length ? 'No PDF with exactly this name. Pick the right one.' : 'No PDF with this name in DC Files\\INVOICE.') };
}
async function findSrvPdf(name, opts) { // p607: opts.timeout (the SRV name check must not hold Space for 20 s)
  const expected = String(name || '').trim().replace(/\.pdf$/i, '') + '.pdf';
  const result = await helper('/find?kind=srv&name=' + encodeURIComponent(expected), opts && opts.timeout ? { timeout: opts.timeout } : undefined);
  return result.how === 'exact' && result.found ? result.found.split(/[\\/]/).pop() : null;
}
function scanBatch(body) {
  return helper('/scan-batch', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
}

// ---------------------------------------------------------------- the sticker (same look as design A)
let libP = null;
function pdfLib() { if (window.PDFLib) return Promise.resolve(window.PDFLib); if (libP) return libP; libP = new Promise((ok, bad) => { const s = document.createElement('script'); s.src = PDFLIB; s.onload = () => ok(window.PDFLib); s.onerror = () => { libP = null; bad(new Error('The PDF tool did not load. Check the internet connection.')); }; document.head.appendChild(s); }); return libP; }
function drawEsnQr(page, value, x, y, size, color) {
  if (typeof QRCode !== 'function' || !value) return false;
  const scratch = document.createElement('div');
  let matrix;
  try {
    const qr = new QRCode(scratch, { text: String(value), width: 256, height: 256,
      correctLevel: QRCode.CorrectLevel ? QRCode.CorrectLevel.M : 0 });
    matrix = qr._oQRCode;
  } catch (_) { return false; }
  const count = matrix?.getModuleCount?.();
  if (!count || typeof matrix.isDark !== 'function') return false;
  const moduleSize = size / (count + 8), quiet = 4 * moduleSize;
  for (let row = 0; row < count; row++) {
    let start = -1;
    for (let col = 0; col <= count; col++) {
      const dark = col < count && matrix.isDark(row, col);
      if (dark && start < 0) start = col;
      if (!dark && start >= 0) {
        page.drawRectangle({ x: x + quiet + start * moduleSize,
          y: y + quiet + (count - row - 1) * moduleSize,
          width: (col - start) * moduleSize, height: moduleSize, color });
        start = -1;
      }
    }
  }
  return true;
}
async function stickerFor(x) {
  let list = [];
  try { list = (await window.handlePrintSticker(x.key, 'Invoice', x.po, { position: '4', collect: true })) || []; } catch (e) { console.warn('[ready to print] stickers', e); }
  const E = window.ibaEsnFlow; if (E && E.addTimes && list.length) { try { await E.addTimes(list); } catch (_) {} }
  const s = list.find((y) => String(y.esn || '').trim() === x.esn) || list.find((y) => String(y.esn || '').endsWith(x.esn)) || null;
  if (s) return s;
  return { esn: x.esn, approverName: x.approver || '', poDisplay: x.po, invoiceOrdinal: '01', when: '' };
}
const MM = 72 / 25.4;
// p626: opt.whole = stamp page 1 and keep every page (DNA saves the stamped PDF back to OneDrive);
// opt.keyword = a marker in the PDF keywords so the same ESN is never stamped twice.
async function stampPage1(bytes, x, place, opt) {
  opt = opt || {};
  const L = await pdfLib();
  const { PDFDocument, PDFName, PDFObjectCopier, rgb, StandardFonts,
    pushGraphicsState, popGraphicsState, concatTransformationMatrix } = L;
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  if (!src.getPageCount()) throw new Error('The PDF has no pages.');
  let out, page;
  if (opt.whole) { out = src; page = src.getPage(0); }
  else {
    out = await PDFDocument.create();
    [page] = await out.copyPages(src, [0]);
    out.addPage(page);
    const outputIntents = PDFName.of('OutputIntents');
    const profile = src.catalog.get(outputIntents);
    if (profile) out.catalog.set(outputIntents, PDFObjectCopier.for(src.context, out.context).copy(profile));
  }
  const box = page.getCropBox ? page.getCropBox() : page.getMediaBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  const side = rot === 90 || rot === 270;
  const Wv = side ? box.height : box.width, Hv = side ? box.width : box.height;
  // Convert from the visible page coordinates to the original page's crop and rotation.
  const matrices = {
    0: [1, 0, 0, 1, box.x, box.y],
    90: [0, 1, -1, 0, box.x + box.width, box.y],
    180: [-1, 0, 0, -1, box.x + box.width, box.y + box.height],
    270: [0, -1, 1, 0, box.x, box.y + box.height]
  };
  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...(matrices[rot] || matrices[0])));
  const s = await stickerFor(x);
  const P = PLACE_MM[place] || PLACE_MM.M, w = STICKER_W * MM, h = STICKER_H * MM;
  const left = P.center ? (Wv - w) / 2 : P.right != null ? Wv - P.right * MM - w : P.left * MM, bottom = P.bottom * MM;
  const ink = rgb(0.067, 0.067, 0.067), green = rgb(0.06, 0.42, 0.18);
  const bold = await out.embedFont(StandardFonts.HelveticaBold), mono = await out.embedFont(StandardFonts.CourierBold);
  page.drawRectangle({ x: left, y: bottom, width: w, height: h, color: rgb(1, 1, 1), borderColor: ink, borderWidth: 0.4 * MM });
  const qs = 12.6 * MM, pad = 1 * MM, qx = left + pad, qy = bottom + (h - qs) / 2;
  if (!drawEsnQr(page, s.pdf || s.esn, qx, qy, qs, ink)) page.drawText('ESN', { x: qx + 2, y: qy + qs / 2 - 3, size: 6.5, font: bold, color: ink });
  const div = qx + qs + pad; page.drawLine({ start: { x: div, y: bottom }, end: { x: div, y: bottom + h }, thickness: 0.4 * MM, color: ink });
  const tx = div + 1.5 * MM, tw = left + w - tx - 1.2 * MM; let ty = bottom + h - 0.8 * MM;
  const fit = (text, font, size) => { let z = size; while (z > 4 && font.widthOfTextAtSize(text, z) > tw) z -= 0.2; return z; };
  const line = (text, font, size, color, gap) => { const z = fit(text, font, size); ty -= z * 0.95; page.drawText(text, { x: tx, y: ty, size: z, font, color }); ty -= gap || 0; };
  line('APPROVED', bold, 9.1, green, 0.4 * MM);
  line('PO ' + String(s.poDisplay || x.po) + ' · INV ' + String(s.invoiceOrdinal || '01').padStart(2, '0'), bold, 7, ink, 0.35 * MM);
  line(String(s.esn || x.esn), mono, 6.7, ink, 0.6 * MM);
  page.drawLine({ start: { x: tx, y: ty }, end: { x: left + w - 1.2 * MM, y: ty }, thickness: 0.2 * MM, color: rgb(0.53, 0.53, 0.53) });
  ty -= 0.4 * MM; line(String(s.when || s.date || ''), bold, 5.8, ink);
  page.pushOperators(popGraphicsState());
  if (opt.keyword) out.setKeywords([...String(out.getKeywords() || '').split(/\s+/).filter(Boolean), opt.keyword]);
  return await out.save();
}

// p756 (martin): a scanned page 1 printed at actual size (helper p681 'noscale') lost its edges in the strip the
// printer can't ink. p758 (martin "try fit"): p756 only fixed pages bigger than A4 and the left side was still cut,
// so EVERY page 1 is now fitted inside A4 with a 10 mm safe margin on each side (about 90%, centred, same shape).
// 10 mm, not 5: the A4 Color driver also seems to enlarge the page ~2.7% (ESN drifted toward the corner on the scan).
const A4W = 595.28, A4H = 841.89, SAFE_MM = 10; // p759: the ESN is stamped BEFORE this fit, so it shrinks and moves with the page
// p797 (martin: the COO approved page 1 came out "so small", ESN box 41 mm instead of 46): p758 shrank EVERY page to ~90%,
// also pages that already have their own white border. Now the printed part of the page (ink, found by drawing the page
// small with pdf.js) must sit 10 mm inside the paper: the page shrinks only as much as that needs (never enlarged),
// and moves a little if the ink is off-centre. No pdf.js, or it fails = the old p758 fit.
async function inkBox(bytes, Wv, Hv) {
  if (!window.pdfjsLib) return null;
  try {
    const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise, pg = await doc.getPage(1);
    const v0 = pg.getViewport({ scale: 1 }), sc = Math.min(1, 700 / Math.max(v0.width, v0.height)), v = pg.getViewport({ scale: sc });
    const c = document.createElement('canvas'); c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: x, viewport: v }).promise; try { doc.destroy(); } catch (_) {}
    const W = c.width, H = c.height, d = x.getImageData(0, 0, W, H).data, col = new Uint16Array(W), row = new Uint16Array(H);
    for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const k = (y * W + i) * 4; if (d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11 < 200) { col[i]++; row[y]++; } }
    const MIN = 3; // a column / row counts as printed with 3+ dark dots (scanner dust is ignored)
    let l = 0, r = W - 1, t = 0, b = H - 1;
    while (l < W && col[l] < MIN) l++; while (r > l && col[r] < MIN) r--; while (t < H && row[t] < MIN) t++; while (b > t && row[b] < MIN) b--;
    if (l >= r || t >= b) return null;
    const fx = Wv / W, fy = Hv / H; // canvas dots -> page points (visible page, top-left origin)
    return { l: l * fx, r: (r + 1) * fx, t: t * fy, b: (b + 1) * fy };
  } catch (e) { console.warn('[ready to print] ink check skipped', e); return null; }
}
async function fitA4(bytes) {
  const L = await pdfLib();
  const src = await L.PDFDocument.load(bytes, { ignoreEncryption: true });
  if (!src.getPageCount()) throw new Error('The PDF has no pages.');
  const pg = src.getPage(0), box = pg.getCropBox ? pg.getCropBox() : pg.getMediaBox();
  const rot = ((pg.getRotation().angle % 360) + 360) % 360, side = rot === 90 || rot === 270;
  const Wv = side ? box.height : box.width, Hv = side ? box.width : box.height;
  const land = Wv > Hv, TW = land ? A4H : A4W, TH = land ? A4W : A4H, M = SAFE_MM * 72 / 25.4;
  const ink = await inkBox(bytes, Wv, Hv);
  let s, dx, dy;
  if (ink) {
    s = Math.min(1, (TW - 2 * M) / (ink.r - ink.l), (TH - 2 * M) / (ink.b - ink.t));
    dx = (TW - Wv * s) / 2; dy = (TH - Hv * s) / 2;
    const iL = dx + ink.l * s, iR = dx + ink.r * s, iTop = dy + (Hv - ink.t) * s, iBot = dy + (Hv - ink.b) * s; // on the A4 sheet, y up
    if (iL < M) dx += M - iL; else if (iR > TW - M) dx -= iR - (TW - M);
    if (iBot < M) dy += M - iBot; else if (iTop > TH - M) dy -= iTop - (TH - M);
  } else {
    s = Math.min(1, (TW - 2 * M) / Wv, (TH - 2 * M) / Hv); dx = (TW - Wv * s) / 2; dy = (TH - Hv * s) / 2;
  }
  const out = await L.PDFDocument.create(), page = out.addPage([TW, TH]);
  const emb = await out.embedPage(pg, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
  const w = box.width * s, h = box.height * s; // unrotated size after scaling
  // /Rotate turns the page clockwise; drawPage turns counter-clockwise around (x, y)
  const at = { 0: [dx, dy, 0], 90: [dx, dy + w, -90], 180: [dx + w, dy + h, 180], 270: [dx + h, dy, 90] }[rot] || [dx, dy, 0];
  page.drawPage(emb, { x: at[0], y: at[1], xScale: s, yScale: s, rotate: L.degrees(at[2]) });
  console.info('[ready to print] page 1 ' + Math.round(Wv / 72 * 25.4) + 'x' + Math.round(Hv / 72 * 25.4) + ' mm printed at ' + Math.round(s * 1000) / 10 + '%' + (ink ? ' (printed part kept ' + SAFE_MM + ' mm inside the paper)' : ' (fitted with ' + SAFE_MM + ' mm margins, ink not checked)'));
  return await out.save();
}

// ---------------------------------------------------------------- preview (pdf.js, already on the page)
async function renderPreview(bytes, canvas) {
  if (!window.pdfjsLib) throw new Error('The PDF viewer is not loaded on this page.');
  const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise; const p = await doc.getPage(1);
  const v0 = p.getViewport({ scale: 1 }), sc = Math.min(2, 760 / v0.width), v = p.getViewport({ scale: sc });
  canvas.width = Math.round(v.width); canvas.height = Math.round(v.height); await p.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
}

// ---------------------------------------------------------------- print one
async function prepare(x, place) {
  let file = x.file || '';
  if (!file) { const f = await findPdf(x); if (!f.found) { const err = new Error(f.problem); err.candidates = f.candidates; throw err; } file = f.found; }
  const raw = await helper('/pdf?file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
  const bytes = await fitA4((await pdfHasEsn(raw, x.esn)) ? await firstPage(raw) : await stampPage1(raw, x, place)); // p768: an ESN already in the PDF is not stamped again
  // p759: ESN stamped on the page first, then page + ESN fitted inside A4 together (p758 stamped after the fit, so the ESN sat lower than the page, on the signature line)
  return { file, bytes };
}
async function firstPage(bytes) { const L = await pdfLib(), src = await L.PDFDocument.load(bytes, { ignoreEncryption: true }), out = await L.PDFDocument.create(); const [p] = await out.copyPages(src, [0]); out.addPage(p); return out.save(); }
// p768: the ESN into the real invoice PDF, no paper. Only an exact PDF name (or the one martin picked) is written.
async function phoneStampOne(x, place) {
  if (!isPrimary()) { ctx.log('Use the primary office PC for the ESN queue.'); return false; }
  if (busyIds[x.id]) return false; busyIds[x.id] = true;
  const ref = mainDb().ref(`${ROOT}/${x.id}`);
  try {
    if (!(await claim(x, false))) { await loadQueue(); return false; }
    setRow(x.id, 'Step 1 of 3 · Getting the PDF…', 20);
    const inv = (await invDb().ref(`invoice_entries/${x.po}/${x.key}`).once('value')).val() || {};
    if (String(inv.esn || '').trim() !== x.esn || !wants(inv) || !isCooApproval(inv)) throw new Error('This invoice is no longer waiting with this COO ESN. Refresh the office.');
    let file = x.file || '';
    if (!file) { const f = await findPdf(x); if (!f.found || f.how !== 'exact') { const err = new Error(f.found ? 'Only a similar PDF name was found (' + f.found + '). Pick the right one.' : f.problem); err.candidates = f.found ? [f.found, ...f.candidates.filter((n) => n !== f.found)] : f.candidates; throw err; } file = f.found; }
    const raw = await helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
    if (!(await pdfHasEsn(raw, x.esn))) {
      setRow(x.id, 'Step 2 of 3 · Putting the ESN in the invoice PDF…', 50);
      const out = await stampPage1(raw, x, place, { whole: true, keyword: esnMarker(x.esn) });
      if (!isPrimary()) throw new Error('This browser is no longer the primary office session.');
      await helper('/dna-save?file=' + encodeURIComponent(file) + '&sha256=' + (await sha256(raw)), { method: 'POST', body: out, headers: { 'Content-Type': 'application/pdf' }, timeout: 120000 });
    }
    const upd = { esn: x.esn, state: 'printed', noPaper: true, queue: '', place, file, printedAt: Date.now(), printedBy: me(), printer: null, error: null, claimAt: null, claimBy: null, handoffPending: true };
    Object.assign(Qd[x.id] = Qd[x.id] || {}, x, upd);
    setRow(x.id, 'Step 3 of 3 · Moving to the pit stop…', 85);
    if (await markPrinted(ref, x.id, upd)) await handoffPrinted({ ...x, ...upd });
    ctx.log(`<b>Rafi</b> put the COO ESN in the PDF of PO ${esc(x.po)} ${esc(x.invNumber || '')} (${esc(placeName(place))}), no paper. Waiting in the <b>pit stop</b> (send it to CEO Approval from there).`);
    setRow(x.id, 'Done · moved to History', 100);
    return true;
  } catch (e) {
    console.warn('[ready to print] phone stamp', x.po, e);
    if ((Qd[x.id] || {}).state === 'printed') return true; // the PDF is done; retryHandoffs moves the status on the next check
    try { await ref.update({ state: 'error', error: String(e.message || e).slice(0, 300), claimAt: null, claimBy: null }); Object.assign(Qd[x.id] || {}, { state: 'error', error: e.message }); } catch (_) {}
    if (e.candidates) tmp[x.id] = { candidates: e.candidates };
    ctx.log(`PO ${esc(x.po)}: ESN not put in the PDF. ${esc(e.message || e)}`);
    return false;
  } finally { busyIds[x.id] = false; paint(); if (ctx.refreshSum) ctx.refreshSum(); }
}
const isCooRow = (x) => x.coo != null ? !!x.coo : isCooName(x.approver);
async function claim(x, again) {
  const ref = mainDb().ref(`${ROOT}/${x.id}`), who = me();
  const r = await ref.transaction((cur) => {
    // 18.0.0 patch 156: Firebase first runs this with the copy kept in the browser, which is often empty (null).
    // Returning nothing then cancels the claim without asking the server, so the print stopped with
    // "already printed or printing". Now an empty copy sends a claim; the server re-runs this with the real row.
    if (cur === null) return Object.assign({}, Qd[x.id] || {}, { esn: x.esn, state: 'printing', claimAt: Date.now(), claimBy: who });
    if (!cur || cur.esn !== x.esn) return;
    const stale = cur.state === 'printing' && Date.now() - Number(cur.claimAt || 0) > 5 * 60000;
    if (cur.state === 'staged' || cur.state === 'error' || stale || (again && cur.state === 'printed') || (again && cur.state === 'skipped')) return Object.assign({}, cur, { state: 'printing', claimAt: Date.now(), claimBy: who });
    return;
  });
  return r.committed;
}
async function printOne(x, place, again) {
  if (!isPrimary()) { ctx.log('Print ESNs from the primary office PC.'); return; }
  if (!again && isCooRow(x)) { // p768
    const phone = await ceoPhone(true);
    if (phone === null) { ctx.log(`PO ${esc(x.po)}: the CEO Approval (phone) switch could not be read. Try again.`); return; }
    if (phone) return phoneStampOne(x, place);
  }
  if (busyIds[x.id]) return; busyIds[x.id] = true;
  const ref = mainDb().ref(`${ROOT}/${x.id}`); let sent = false, inv = {};
  try {
    if (!(await claim(x, again))) { await loadQueue(); paint(); ctx.log(`PO ${esc(x.po)}: already printed or printing. Nothing sent.`); return; }
    setRow(x.id, 'Step 1 of 4 · Getting the PDF…', 15);
    // the invoice must still be approved with this ESN
    inv = (await invDb().ref(`invoice_entries/${x.po}/${x.key}`).once('value')).val() || {};
    if (String(inv.esn || '').trim() !== x.esn || (!wants(inv) && !(again && inv.officeEsnHandoff?.esn === x.esn))) throw new Error('This invoice is no longer eligible for this ESN print. Refresh the office.');
    setRow(x.id, 'Step 2 of 4 · Putting the ESN on page 1…', 40);
    const p = await prepare(x, place);
    if (!isPrimary()) throw new Error('This browser is no longer the primary office session.');
    setRow(x.id, 'Step 3 of 4 · Sending page 1 to ' + PRINTER + '…', 65);
    const res = await helper('/print?job=' + encodeURIComponent(x.id + '_' + x.esn.replace(/[^A-Za-z0-9]/g, '')) + (again ? '&again=1' : ''), { method: 'POST', body: p.bytes, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
    sent = true; x.queue = (res && res.queue) || '';
    // p161: the page is on its way: mark it printed FIRST (with retries), before anything else can go wrong
    const upd = { esn: x.esn, state: 'printed', queue: x.queue || '', place, file: p.file, printedAt: Date.now(), printedBy: me(), printer: PRINTER, noPaper: null, error: null, claimAt: null, claimBy: null, again: again ? (Number(x.again || 0) + 1) : (x.again || 0), handoffPending: !again || !!x.handoffPending };
    Object.assign(Qd[x.id] = Qd[x.id] || {}, x, upd); const savedPrint = await markPrinted(ref, x.id, upd);
    setRow(x.id, 'Step 4 of 4 · In the Windows print queue' + (x.queue ? ': ' + x.queue : '') + '…', 90);
    try { if (window.logInvoiceHistory) await window.logInvoiceHistory(x.po, x.key, inv.status || 'Approved', `${again ? 'Printed again' : 'Printed'}: ESN ${x.esn} on page 1 (${placeName(place)}) to ${PRINTER} by ${me()} · IBA Office`); } catch (_) {}
    if (savedPrint) await handoffPrinted({ ...x, ...upd });
    ctx.log(`<b>Rafi</b> printed PO ${esc(x.po)} ${esc(x.invNumber || '')} page 1 with the ESN (${esc(placeName(place))}) on ${PRINTER}${x.queue ? ' · Windows: ' + esc(x.queue) : ''}.`);
    if (ctx.botWalk) ctx.botWalk('Rafi', 'Printed PO ' + x.po);
    setRow(x.id, 'Done · moved to History', 100); showDone = true; await new Promise((ok) => setTimeout(ok, 1500));
  } catch (e) {
    console.warn('[ready to print] print', x.po, e);
    if (sent) { try { ctx.log(`PO ${esc(x.po)}: printed. (A small step after printing failed: ${esc(e.message || e)})`); } catch (_) {} return; } // p161: paper went out = never back to the list
    try { await ref.update({ state: 'error', error: String(e.message || e).slice(0, 300), claimAt: null, claimBy: null }); Object.assign(Qd[x.id] || {}, { state: 'error', error: e.message }); } catch (_) {}
    if (e.candidates) tmp[x.id] = { candidates: e.candidates };
    ctx.log(`PO ${esc(x.po)}: not printed. ${esc(e.message || e)}`);
  } finally { busyIds[x.id] = false; paint(); if (ctx.refreshSum) ctx.refreshSum(); }
}

let autoPrintNotice = '';
function noteAutoPrint(message) {
  if (message === autoPrintNotice) return;
  autoPrintNotice = message;
  if (message && ctx && ctx.log) ctx.log(`<b>Rafi</b> automatic print paused: ${esc(message)}.`);
}
// Auto-print bot-staged approvals. Older approvals the user explicitly added
// remain manual, as do rows with an uncertain PDF match.
async function autoPrintPending() {
  if (!isPrimary() || !inHours() || !mainDb()) return 0;
  const h = await checkHelper();
  if (!h || !h.ok) { noteAutoPrint(h && h.error ? h.error : 'The print helper is not ready. Check its key and connection in Ready to Print.'); return 0; }
  // p768: COO approvals with the phone switch On need no printer, so they go first
  const cooWait = Object.keys(Qd).map((id) => Object.assign({ id }, Qd[id] || {})).filter((x) => x.state === 'staged' && x.stagedBy !== 'you (older)' && isCooRow(x) && x.place !== '');
  const phone = cooWait.length ? await ceoPhone(true) : false;
  if (phone && h.folderFound !== false) for (const x of cooWait) if (inHours() && !busyIds[x.id]) await phoneStampOne(x, x.place || 'RB');
  if (h.printerFound === false || h.folderFound === false || h.sumatraFound === false) { noteAutoPrint('The helper cannot find the configured printer, invoice folder, or PDF tool.'); return 0; }
  if (h.printerBad) { noteAutoPrint(`Windows says ${h.printer || PRINTER} is ${h.printerStatus}`); return 0; }
  noteAutoPrint('');
  let printed = 0;
  const pending = Object.keys(Qd).map((id) => Object.assign({ id }, Qd[id] || {}))
    .filter((x) => x.state === 'staged' && x.stagedBy !== 'you (older)')
    .sort((a, b) => Number(a.stagedAt || 0) - Number(b.stagedAt || 0));
  for (const x of pending) {
    if (!inHours() || busyIds[x.id] || x.place === '') continue;
    if (isCooRow(x) && phone !== false) continue; // p768: done above, or the switch could not be read
    let f;
    try { f = await findPdf(x); } catch (e) { console.warn('[ready to print] auto PDF lookup', x.po, e); continue; }
    if (!f.found) { if (f.candidates && f.candidates.length) tmp[x.id] = { candidates: f.candidates }; setRow(x.id, f.problem || 'Choose the matching PDF to print manually.'); continue; } // never guess between similarly named PDFs
    x.file = f.found;
    try { await mainDb().ref(`${ROOT}/${x.id}/file`).set(f.found); } catch (e) { console.warn('[ready to print] save PDF match', x.po, e); continue; }
    await printOne(x, x.place || 'M', false);
    printed++;
  }
  return printed;
}

// ---------------------------------------------------------------- tray UI
let tmp = {}, showDone = false, body = null;
// 18.0.0 patch 156: each print shows its progress (bar + step); when it is done the row moves to History.
// 18.0.0 patch 157: the step is also kept for the Bot tasks panel (Rafi's card).
let prog = {};
function setRow(id, txt, pct) { prog[id] = { txt, pct: pct == null ? (prog[id] && prog[id].pct) || 0 : pct, at: Date.now() }; if (pct != null && ctx && ctx.refreshSum) { try { ctx.refreshSum(); } catch (_) {} } const tr = body && body.querySelector(`tr[data-id="${CSS.escape(id)}"]`); if (!tr) return; const el = tr.querySelector('.iba-rtp-msg'); if (el) el.textContent = txt;
  if (pct == null) return; let bar = tr.querySelector('.iba-rtp-prog'); if (!bar && el) { bar = document.createElement('div'); bar.className = 'iba-rtp-prog'; bar.style.cssText = 'height:6px;border-radius:4px;background:rgba(127,140,160,.25);margin-top:4px;overflow:hidden'; bar.innerHTML = '<i style="display:block;height:100%;width:0;border-radius:4px;background:#3FD1C1;transition:width .4s"></i>'; el.parentNode.insertBefore(bar, el.nextSibling); }
  if (bar) { bar.firstChild.style.width = Math.max(0, Math.min(100, pct)) + '%'; if (pct >= 100) bar.firstChild.style.background = '#4CC26A'; } }
async function open(c) {
  ctx = c || ctx; body = ctx.body; tmp = {};
  ctx.title('Printer · Ready to Print');
  ctx.note('New approved invoices with an ESN print automatically when the PDF name matches exactly. Missing or ambiguous PDFs stay here for you to pick and print.');
  body.innerHTML = '<div class="iba-rtp-load">Reading the list…</div>'; ctx.show();
  await Promise.all([loadQueue(), checkHelper()]);
  paint();
}
function oldHelper() { return health && health.ok && String(health.version || '') < HELPER_MIN; }
function sessionBar() {
  if (!isSessionAdmin()) return '';
  if (isPrimary()) return '<div class="iba-rtp-head">Primary office session · ESN automation enabled</div>';
  return '<div class="iba-rtp-head">Secondary session <button type="button" data-rtp="primary">Make this the primary office PC</button></div>';
}
// p757 (martin): "Printed today" = every ESN page 1 printed today (Ready to Print + Ana's DNA page 1), with ticks,
// so the whole day can go to the printer again in one go. Starts empty each day (Qatar time).
let todayPick = {}, todayDay = '', todayBusy = '';
function todayStart() { const day = 86400000, offset = 3 * 3600000, now = Date.now(); return Math.floor((now + offset) / day) * day - offset; }
function printedToday() {
  const since = todayStart(), now = Date.now() + 60000;
  const rtp = rowsOf('printed').filter((row) => !row.noPaper && Number(row.printedAt) >= since && Number(row.printedAt) <= now)
    .map((row) => ({ id: 'rtp:' + row.id, kind: 'rtp', at: Number(row.printedAt), po: row.po, inv: row.invNumber || '', vendor: row.vendor || '', esn: row.esn || '', place: placeName(row.place), again: row.again || 0, row }));
  let dna = [];
  try { dna = (window.ibaDna && window.ibaDna.printedSince ? window.ibaDna.printedSince(since) : []).map((r) => ({ id: 'dna:' + r.po + '/' + r.key, kind: 'dna', at: Number(r.dna.printedAt), po: r.po, inv: r.invNumber || r.invoiceNumber || '', vendor: (window.ibaDna.vendorOf && window.ibaDna.vendorOf(r)) || r.vendorName || r.vendor_name || '', esn: r.esn || '', place: 'DN page', again: 0, row: r })); } catch (_) {}
  const seen = new Set(rtp.map((x) => x.po + '|' + x.esn));
  return rtp.concat(dna.filter((x) => !seen.has(x.po + '|' + x.esn))).sort((a, b) => a.at - b.at);
}
function recentPrints() {
  const day = new Date(todayStart()).toISOString().slice(0, 10); if (day !== todayDay) { todayDay = day; todayPick = {}; }
  const list = printedToday(), ready = health && health.ok;
  const on = (x) => todayPick[x.id] !== false, n = list.filter(on).length;
  const clk = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit' });
  return `<div class="iba-rtp-head"><b>Printed today (${list.length})</b><span>Clears every day · Qatar time · prints in this order, top first</span>${list.length ? `<button type="button" data-rtp="todayall">${n === list.length ? 'Untick all' : 'Tick all'}</button><button type="button" data-rtp="todayagain" class="is-go" ${ready && n && !todayBusy ? '' : 'disabled'}>${todayBusy ? esc(todayBusy) : `Print ticked again (${n})`}</button>` : ''}</div>` +
    (list.length ? '<div class="iba-off-rows"><table class="iba-off-tray iba-rtp-today"><thead><tr><th></th><th>Printed</th><th>PO</th><th>Invoice</th><th>Vendor</th><th>ESN</th><th>Where</th></tr></thead><tbody>' + list.map((x) =>
      `<tr data-today="${esc(x.id)}"><td><input type="checkbox" data-today-tick ${on(x) ? 'checked' : ''} aria-label="Print PO ${esc(x.po)} again"></td><td>${esc(clk.format(x.at))}${x.again ? `<br><small>again ×${x.again}</small>` : ''}</td><td><b>${esc(x.po)}</b></td><td>${esc(x.inv)}</td><td>${esc(x.vendor)}</td><td>${esc(x.esn)}</td><td>${esc(x.place)}</td></tr>`).join('') + '</tbody></table></div>' :
      '<div class="iba-off-empty">No ESN pages printed today yet.</div>');
}
async function printTodayAgain(b) {
  const list = printedToday().filter((x) => todayPick[x.id] !== false);
  if (!list.length) return;
  if (!confirm(`Print page 1 again for ${list.length} invoice${list.length === 1 ? '' : 's'} on ${PRINTER}? They print one by one, in the order shown.`)) return;
  if (todayBusy) return; let ok = 0; const bad = [];
  const say = (t) => { todayBusy = t; const btn = body && body.querySelector('[data-rtp="todayagain"]'); if (btn) { btn.disabled = true; btn.textContent = t; } };
  try { for (const [i, x] of list.entries()) {
    say(`Printing ${i + 1} of ${list.length}…`);
    try {
      if (x.kind === 'rtp') { const cur = Object.assign({ id: x.row.id }, Qd[x.row.id] || x.row); await printOne(cur, cur.place || 'M', true); if ((Qd[x.row.id] || {}).state === 'printed') ok++; else bad.push('PO ' + x.po); }
      else { const res = await window.ibaDna.reprint([x.row]); ok += res.n; bad.push(...res.errors); }
    } catch (e) { bad.push('PO ' + x.po + ': ' + (e.message || e)); }
  } } finally { todayBusy = ''; }
  ctx.log(`<b>Rafi</b> printed ${ok} of today's page${list.length === 1 ? '' : 's'} again on ${PRINTER}.${bad.length ? ' Not printed: ' + esc(bad.join(' · ')) : ''}`);
  paint();
}
function isSessionAdmin() {
  return !window.ibaTestAs && typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin();
}
function helperBar() {
  if (health && health.ok) {
    const bad = health.printerFound === false || health.printerBad || health.folderFound === false || health.sumatraFound === false || oldHelper();
    const prn = health.printerFound === false ? `<em>not found on this PC</em>${health.printers && health.printers.length ? ` (printers here: ${esc(health.printers.join(', '))})` : ''}` : health.printerStatus ? `Windows says <b>${esc(health.printerStatus)}</b>${health.waiting ? ` · ${health.waiting} page(s) waiting in its queue` : ''}` : 'ready';
    return `<div class="iba-rtp-helper ${bad ? 'is-bad' : 'is-ok'}">Print helper connected · printer <b>${esc(health.printer || PRINTER)}</b> · ${prn}${health.folderFound === false ? ' · <em>INVOICE folder not found</em>' : ''}${health.sumatraFound === false ? ' · <em>SumatraPDF.exe missing</em>' : ''}`
      + `${oldHelper() ? ' · <em>an older helper is still running: double-click others\\print-helper\\Install print helper.bat once (it restarts it)</em>' : ''}`
      + ` <button type="button" data-rtp="test">Test print</button> <button type="button" data-rtp="check">Check again</button></div>`;
  }
  const tokenBad = health && /token/i.test(health.error || '');
  return `<div class="iba-rtp-helper is-bad"><b>${tokenBad ? 'The helper needs its key.' : 'Print helper not running on this PC.'}</b> ${tokenBad ? 'Paste the key it showed when it started:' : 'Run others\\print-helper\\Install print helper.bat once (after that it starts with Windows by itself), paste its key, then press Check:'} <input type="password" class="iba-rtp-token" placeholder="Helper key" value="${esc(token())}" aria-label="Helper key"> <button type="button" data-rtp="check">Check</button></div>`;
}
// patch 151: one plain A4 test page through the same road (helper -> SumatraPDF -> Windows queue -> printer)
async function testPrint(b) {
  b.disabled = true; b.textContent = 'Printing test…';
  try {
    const L = await pdfLib(); const doc = await L.PDFDocument.create(); const pg = doc.addPage([595.28, 841.89]); const f = await doc.embedFont(L.StandardFonts.HelveticaBold);
    const when = clock(Date.now());
    pg.drawText('IBA Office · test page', { x: 60, y: 760, size: 22, font: f, color: L.rgb(0.06, 0.42, 0.18) });
    pg.drawText(`Printer: ${PRINTER} · ${when} · ${me()}`, { x: 60, y: 730, size: 12, font: f });
    pg.drawText('If you can read this on paper, Ready to Print can print.', { x: 60, y: 700, size: 12, font: f });
    const bytes = await doc.save();
    const r = await helper('/print?job=test_' + Date.now() + '&again=1', { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
    ctx.log(`Test page sent to ${esc(r.printer || PRINTER)} · Windows: ${esc(r.queue || 'ok')}.`);
  } catch (e) { ctx.log(`Test page NOT printed: ${esc(e.message || e)}`); }
  await checkHelper(); paint();
}
function paint() {
  // p519: the pop-up box is shared with Rina's Under Review list etc. Only redraw while it still shows Ready to Print.
  if (!body || !body.isConnected || !body.querySelector('.iba-rtp-head, .iba-rtp-load')) return;
  const open = rowsOf('staged').sort((a, b) => String(a.site).localeCompare(String(b.site), undefined, { numeric: true }) || String(a.po).localeCompare(String(b.po), undefined, { numeric: true }));
  const done = rowsOf().filter((x) => x.state === 'printed' || x.state === 'skipped').sort((a, b) => (b.printedAt || b.skippedAt || 0) - (a.printedAt || a.skippedAt || 0)).slice(0, 40);
  const ready = health && health.ok;
  const row = (x) => { const t = tmp[x.id] || {}; const place = t.place || (x.place ?? 'M'); const cands = t.candidates || [];
    const st = x.place === '' ? 'Choose a free ESN position before printing.' : x.state === 'printing' ? (busyIds[x.id] ? 'Printing…' : 'Stopped half-way. If the page came out, click "It printed".') : x.state === 'error' ? `<span class="iba-rtp-err">${esc(x.error || 'Did not print')}</span>` : '';
    const fileCell = x.file ? `<span title="Picked">${esc(x.file)}</span>` : cands.length ? `<select data-f="file"><option value="">Pick the PDF…</option>${cands.map((n) => `<option>${esc(n)}</option>`).join('')}</select>` : `<span class="iba-rtp-name">${esc(baseName(x.invName) || '(no name)')}.pdf</span>`;
    return `<tr data-id="${esc(x.id)}"><td><b>${esc(x.po)}</b><br><small>${esc(x.invNumber || '')}</small></td><td>${esc(x.vendor || '')}<br><small>Site ${esc(x.site || '')}</small></td><td class="n">${esc(money(x.value))}</td>
      <td><span class="iba-rtp-esn">${esc(x.esn)}</span><br><small>${esc(x.approver || '')}${x.approvals > 1 ? ` · approval ${x.approvals}` : ''}${x.prev ? ' · earlier ESN printed ' + esc(clock(x.prev.printedAt)) : ''}</small></td>
      <td>${fileCell}<br><small class="iba-rtp-msg">${st}</small></td>
      <td><select data-f="place">${place === '' ? '<option value="" selected disabled>Choose a position</option>' : ''}${PLACES.map(([k, l]) => `<option value="${k}" ${k === place ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
      <td class="iba-rtp-act"><button type="button" data-rtp="preview" ${ready && place ? '' : 'disabled'}>Preview</button><button type="button" data-rtp="print" class="is-go" ${ready && x.state !== 'printing' && place ? '' : 'disabled'}>Print</button><button type="button" data-rtp="skip">Skip</button>${x.state === 'printing' || x.state === 'error' ? '<button type="button" data-rtp="done" title="The page came out of the printer: move this row to History">It printed</button><button type="button" data-rtp="reset" title="Forget this row, so Rafi picks the invoice up again by himself">Reset</button>' : ''}</td></tr>`; };
  const doneRow = (x) => `<tr data-id="${esc(x.id)}"><td><b>${esc(x.po)}</b><br><small>${esc(x.invNumber || '')}</small></td><td>${esc(x.vendor || '')}</td><td>${esc(x.esn)}</td><td>${x.state === 'printed' ? `${x.noPaper ? 'ESN in the PDF, no paper' : 'Printed'} ${esc(clock(x.printedAt))} · ${esc(placeName(x.place))}${x.again ? ' · again ×' + x.again : ''}${x.queue ? `<br><small>${esc(x.queue)}</small>` : ''}` : 'Skipped ' + esc(clock(x.skippedAt))}</td><td class="iba-rtp-act">${x.state === 'printed' ? `<button type="button" data-rtp="again" ${ready ? '' : 'disabled'}>${x.noPaper ? 'Print page 1' : 'Print again'}</button>` : '<button type="button" data-rtp="unskip">Back to the list</button>'}<button type="button" data-rtp="reset" title="For a test: forget this print, so Rafi picks the invoice up again and prints it by himself">Reset</button></td></tr>`;
  body.innerHTML = sessionBar() + helperBar() + recentPrints()
    + `<div class="iba-rtp-head"><span>${open.length} ready to print${inHours() ? '' : ' · the bot looks for new ones 8:30 AM – 6:00 PM'}</span>${olderN ? `<button type="button" data-rtp="older" title="Approved before Ready to Print started; they may already be on paper">Add older approved (${olderN})</button>` : ''}<button type="button" data-rtp="basket">Print basket</button></div>`
    + (open.length ? `<div class="iba-off-rows"><table class="iba-off-tray iba-rtp"><thead><tr><th>PO</th><th>Vendor · Site</th><th>Value</th><th>ESN</th><th>PDF (DC Files\\INVOICE)</th><th>ESN place</th><th></th></tr></thead><tbody>${open.map(row).join('')}</tbody></table></div>` : '<div class="iba-off-empty">Nothing waiting. New approvals land here by themselves.</div>')
    + `<div class="iba-rtp-prev" hidden><div class="iba-rtp-prevh"><b></b><button type="button" data-rtp="closeprev">Close preview</button></div><canvas></canvas></div>`
    + `<details class="iba-rtp-done" ${showDone ? 'open' : ''}><summary>History · printed and skipped (${done.length})</summary>${done.length ? `<table class="iba-off-tray"><tbody>${done.map(doneRow).join('')}</tbody></table>` : '<div class="iba-off-empty">None yet.</div>'}</details>`;
}
function rowOf(el) { const tr = el.closest('tr[data-id]'); return tr ? Object.assign({ id: tr.dataset.id }, Qd[tr.dataset.id] || {}) : null; }
async function onClick(e) {
  if (!body || !body.contains(e.target)) return;
  const b = e.target.closest('[data-rtp]'); if (!b) return; const act = b.dataset.rtp, x = rowOf(b);
  if (act === 'primary') {
    if (!isSessionAdmin() || !confirm('Make this browser the primary office PC for ESN printing?')) return;
    try { await window.ibaSessionLock.setPrimary(); } catch (error) { ctx.log(esc(error.message)); }
    return;
  }
  if (!isPrimary() && ['older', 'print', 'again', 'done', 'skip', 'reset', 'unskip', 'todayagain'].includes(act)) { ctx.log('Use the primary office PC to change the ESN print queue.'); return; }
  if (act === 'check') { const t = body.querySelector('.iba-rtp-token'); if (t) { try { localStorage.setItem(TOKEN_KEY, t.value.trim()); } catch (_) {} } b.textContent = 'Checking…'; await checkHelper(); paint(); return; }
  if (act === 'basket') { if (ctx.basket) ctx.basket(); return; }
  if (act === 'test') return testPrint(b);
  if (act === 'todayall') { const l = printedToday(), all = l.every((x) => todayPick[x.id] !== false); l.forEach((x) => { todayPick[x.id] = !all; }); paint(); return; }
  if (act === 'todayagain') return printTodayAgain(b);
  if (act === 'closeprev') { body.querySelector('.iba-rtp-prev').hidden = true; return; }
  if (act === 'older') { b.disabled = true; b.textContent = 'Adding…'; let n = 0; for (const r of olderList) { try { if (await stage(r, 'you (older)')) n++; } catch (_) {} } olderN = 0; olderList = []; ctx.log(`Added ${n} older approved invoice${n === 1 ? '' : 's'} to Ready to Print.`); paint(); if (ctx.refreshSum) ctx.refreshSum(); return; }
  if (!x) return;
  const place = (tmp[x.id] && tmp[x.id].place) || x.place || 'M';
  if (act === 'preview') {
    const pv = body.querySelector('.iba-rtp-prev'); b.disabled = true; b.textContent = 'Making…';
    try { const p = await prepare(x, place); pv.hidden = false; pv.querySelector('b').textContent = `PO ${x.po} · ${p.file} · ESN ${placeName(place)}`; await renderPreview(p.bytes, pv.querySelector('canvas')); pv.scrollIntoView({ block: 'nearest' }); }
    catch (err) { if (err.candidates) { tmp[x.id] = Object.assign(tmp[x.id] || {}, { candidates: err.candidates }); } ctx.log(`PO ${esc(x.po)}: ${esc(err.message)}`); paint(); return; }
    finally { b.disabled = false; b.textContent = 'Preview'; }
    return;
  }
  if (act === 'print') { if (!x.file && tmp[x.id] && tmp[x.id].candidates && tmp[x.id].candidates.length) { ctx.log(`PO ${esc(x.po)}: pick the PDF first.`); return; } return printOne(x, place, false); }
  if (act === 'again') { if (!confirm(x.noPaper ? `PO ${x.po}: print page 1 with the ESN on ${PRINTER}?` : `PO ${x.po} was printed ${clock(x.printedAt)}. Print page 1 again on ${PRINTER}?`)) return; return printOne(x, x.place || 'M', true); }
  if (act === 'done') { const upd = { esn: x.esn, handoffPending: true, state: 'printed', printedAt: Date.now(), printedBy: me(), printer: PRINTER, error: null, claimAt: null, claimBy: null, byHand: true }; Object.assign(Qd[x.id] = Qd[x.id] || {}, upd); const saved = await markPrinted(mainDb().ref(`${ROOT}/${x.id}`), x.id, upd);
    if (saved) try { await handoffPrinted({ ...x, ...upd }); } catch (error) { console.warn('[ESN handoff]', x.po, error); }
    ctx.log(`PO ${esc(x.po)}: marked as printed (moved to History).`); showDone = true; paint(); if (ctx.refreshSum) ctx.refreshSum(); return; }
  if (act === 'skip') { await mainDb().ref(`${ROOT}/${x.id}`).update({ state: 'skipped', skippedAt: Date.now(), skippedBy: me() }); Object.assign(Qd[x.id], { state: 'skipped', skippedAt: Date.now() }); ctx.log(`PO ${esc(x.po)}: skipped (not printed).`); paint(); if (ctx.refreshSum) ctx.refreshSum(); return; }
  // 18.0.0 patch 156: Reset = forget this row in Ready to Print. Rafi checks again right away and, if the invoice is
  // still Approved with an ESN for you (8:30 AM - 6:00 PM), stages and prints it by himself - a test of the automatic road.
  if (act === 'reset') {
    b.disabled = true; b.textContent = 'Resetting…';
    try { await mainDb().ref(`${ROOT}/${x.id}`).remove(); delete Qd[x.id]; delete tmp[x.id]; } catch (err) { ctx.log(`PO ${esc(x.po)}: reset failed. ${esc(err.message || err)}`); paint(); return; }
    ctx.log(`PO ${esc(x.po)}: reset. <b>Rafi</b> checks again now and prints it by himself if it is still Approved with an ESN for you${inHours() ? '' : ' (he only does this 8:30 AM - 6:00 PM)'}.`);
    paint(); if (ctx.refreshSum) ctx.refreshSum();
    try { if (window.ibaOffice && window.ibaOffice.refresh) window.ibaOffice.refresh(); } catch (_) {}
    return;
  }
  if (act === 'unskip') { await mainDb().ref(`${ROOT}/${x.id}`).update({ state: 'staged', skippedAt: null, skippedBy: null }); Object.assign(Qd[x.id], { state: 'staged' }); showDone = true; paint(); if (ctx.refreshSum) ctx.refreshSum(); }
}
async function onChange(e) {
  if (body && body.contains(e.target) && e.target.matches('[data-today-tick]')) { const tr = e.target.closest('tr[data-today]'); if (tr) { todayPick[tr.dataset.today] = e.target.checked; paint(); } return; }
  if (!isPrimary() || !body || !body.contains(e.target)) return; const t = e.target; const x = rowOf(t); if (!x) return;
  if (t.dataset.f === 'place') { tmp[x.id] = Object.assign(tmp[x.id] || {}, { place: t.value }); try { await mainDb().ref(`${ROOT}/${x.id}/place`).set(t.value); Qd[x.id].place = t.value; } catch (_) {} }
  if (t.dataset.f === 'file' && t.value) { try { await mainDb().ref(`${ROOT}/${x.id}/file`).set(t.value); Qd[x.id].file = t.value; } catch (_) {} ctx.log(`PO ${esc(x.po)}: PDF picked: ${esc(t.value)}.`); paint(); }
}
document.addEventListener('click', onClick);
document.addEventListener('change', onChange);
document.addEventListener('toggle', (e) => { if (e.target && e.target.classList && e.target.classList.contains('iba-rtp-done')) showDone = e.target.open; }, true);

// 18.0.0 patch 157: for the office Bot tasks panel (Rafi's card, IRWIN print history, Rina's PDF watch).
function list() { return rowsOf().map((x) => Object.assign(x, { prog: prog[x.id] || null, candidates: (tmp[x.id] && tmp[x.id].candidates) || [] })); }
async function resetRow(id) {
  if (!isPrimary()) throw new Error('Use the primary office PC to reset ESN printing.');
  const x = Qd[id]; await mainDb().ref(`${ROOT}/${id}`).remove(); delete Qd[id]; delete tmp[id]; delete prog[id];
  if (ctx && ctx.log && x) ctx.log(`PO ${esc(x.po)}: reset. <b>Rafi</b> checks again now and prints it by himself if it is still Approved with an ESN for you${inHours() ? '' : ' (he only does this 8:30 AM - 6:00 PM)'}.`);
  try { if (window.ibaOffice && window.ibaOffice.refresh) window.ibaOffice.refresh(); } catch (_) {}
}
async function skipRow(id) { if (!isPrimary()) throw new Error('Use the primary office PC to skip ESN printing.'); await mainDb().ref(`${ROOT}/${id}`).update({ state: 'skipped', skippedAt: Date.now(), skippedBy: me() }); if (Qd[id]) Object.assign(Qd[id], { state: 'skipped', skippedAt: Date.now() }); }
function helperState() { return health; }
let backgroundBusy = false;
async function backgroundScan() {
  if (!isPrimary() || !mainDb() || backgroundBusy || typeof window.ibaInvoiceEntriesLoad !== 'function') return;
  if (window.ibaOfficeBotHome?.has?.('Rafi')) return; // p402: Rafi (printing bot) is at home sleeping: no queue scan
  if (!inHours() || !(!window.ibaDlMeter || window.ibaDlMeter.backgroundOk())) return; // p395: download fail-safe; p393: no queue download outside office hours (it read the whole queue every 3 min, day and night)
  backgroundBusy = true;
  try {
    const saved = inHours() ? await window.ibaInvoiceEntriesLoad({ background: true }) : null;
    const rows = [];
    for (const [po, invoices] of Object.entries(saved?.data || {})) {
      for (const [key, record] of Object.entries(invoices || {})) {
        if (record && typeof record === 'object' && wants(record)) rows.push({ ...record, po, key });
      }
    }
    if (inHours() && (!saved?.data || saved.info?.mode === 'cached')) {
      const userKey = safe(me()).replace(/\s+/g, '_');
      const tasks = (await invDb().ref(`invoice_tasks_by_user/${userKey}`).once('value')).val() || {};
      const seen = new Set(rows.map((row) => idOf(row.po, row.key)));
      for (const [key, task] of Object.entries(tasks)) {
        if (task?.po && wants(task) && !seen.has(idOf(task.po, key))) rows.push({ ...task, key });
      }
    }
    await scan(rows, undefined, false, 15 * 60000);
    paint();
  } catch (error) { console.warn('[ESN background scan]', error); }
  finally { backgroundBusy = false; }
}
setTimeout(backgroundScan, 15000);
setInterval(backgroundScan, 180000);
// p389: martin picks the pull-out printer once; Sami remembers it (this PC)
const PULL_PRINTER_KEY = 'iba-pullout-printer-v1';
function pullPrinter() { try { return localStorage.getItem(PULL_PRINTER_KEY) || 'THE NEW BLACK'; } catch (_) { return 'THE NEW BLACK'; } }
function setPullPrinter(name) { try { if (name) localStorage.setItem(PULL_PRINTER_KEY, String(name)); } catch (_) {} }
async function printDailyPullOut(day, rows, opt) {
  opt = opt || {};
  const want = opt.printer || pullPrinter();
  const h = await checkHelper();
  if (!h.ok) throw new Error('The print helper is not running on this PC.');
  if (!h.dailyPullOutPrinter) throw new Error('The pull-out needs the updated local print helper.');
  if (want !== h.dailyPullOutPrinter && !h.pullOutPick) throw new Error('To print on ' + want + ', update the print helper (run "Install print helper.bat" again).');
  if (Array.isArray(h.printers) && h.printers.length && !h.printers.includes(want)) throw new Error('Windows has no printer called ' + want + '. Pick another one with "Print pull-out".');
  const lib = await pdfLib(), doc = await lib.PDFDocument.create();
  const [year, month, date] = day.split('-');
  const titleDate = year + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1] + '-' + date;
  const perPage = 31;
  for (let start = 0; start < rows.length; start += perPage) {
    const canvas = document.createElement('canvas');
    canvas.width = 1190; canvas.height = 1684;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#111'; g.font = 'bold 44px Arial'; g.fillText('Daily PO Pull-out', 65, 92);
    g.font = '26px Arial';
    g.fillText(titleDate + '  |  ' + rows.length + ' POs  |  Page ' + (start / perPage + 1) + ' of ' + Math.ceil(rows.length / perPage), 65, 140);
    const columns = [65, 205, 650, 800];
    g.font = 'bold 26px Arial';
    ['PO number', 'Vendor', 'Site', 'Invoice references'].forEach((label, i) => g.fillText(label, columns[i], 196));
    g.font = '24px Arial';
    rows.slice(start, start + perPage).forEach((row, index) => {
      const y = 236 + index * 43;
      g.fillStyle = '#ddd'; g.fillRect(65, y - 29, 1060, 1);
      g.fillStyle = '#111';
      [row.po, row.supplier, row.project, (row.refs || []).join(', ')].forEach((value, i) =>
        g.fillText(String(value || '—'), columns[i], y, (columns[i + 1] || 1125) - columns[i] - 14));
    });
    const png = await doc.embedPng(canvas.toDataURL('image/png'));
    const page = doc.addPage([595, 842]);
    page.drawImage(png, { x: 0, y: 0, width: 595, height: 842 });
  }
  const bytes = await doc.save();
  const q = '/print-pullout?job=daily-pullout-' + encodeURIComponent(day) +
    (want !== h.dailyPullOutPrinter || h.pullOutPick ? '&printer=' + encodeURIComponent(want) : '') + (opt.force ? '&again=1' : '');
  const receipt = await helper(q, { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
  if (receipt.printer !== want) throw new Error('The helper printed on ' + receipt.printer + ', not ' + want + '.');
  // forced by martin (he is at the printer): the page was handed to Windows, take it as printed
  if (!receipt.accepted && !opt.force) {
    throw new Error('Windows did not show the page in the ' + want + ' queue. Use "Print pull-out" to print it by hand.');
  }
  return { printer: want, queue: receipt.queue || '' };
}

// p798 (martin): the collected PO Pull Out list prints only when he presses "Print list and clear".
// Two tables on A4: Pulled (marked Inactive) and Not found in Progress-PO (with the PO's previous invoice).
async function printPullList(job, s, opt) {
  opt = opt || {};
  const want = opt.printer || pullPrinter();
  const h = await checkHelper();
  if (!h.ok) throw new Error('The print helper is not running on this PC.');
  if (!h.dailyPullOutPrinter) throw new Error('The pull-out needs the updated local print helper.');
  if (want !== h.dailyPullOutPrinter && !h.pullOutPick) throw new Error('To print on ' + want + ', update the print helper (run "Install print helper.bat" again).');
  if (Array.isArray(h.printers) && h.printers.length && !h.printers.includes(want)) throw new Error('Windows has no printer called ' + want + '. Pick another printer.');
  const lib = await pdfLib(), doc = await lib.PDFDocument.create();
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date());
  const A = { cols: [60, 250, 370, 650, 760], head: ['Collected', 'PO', 'Vendor', 'Site', 'Invoice no.'], get: (r) => [r.collected, r.po, r.vendor, r.site ? 'Site ' + r.site : '', r.inv] };
  const B = { small: true, cols: [50, 205, 290, 500, 585, 735, 875, 1035], head: ['Collected', 'PO', 'Vendor', 'Site', 'Prev. invoice', 'Prev. amount', 'Prev. status', 'Date'], get: (r) => [r.collected, r.po, r.vendor, r.site ? 'Site ' + r.site : '', r.prevInv, r.prevAmount, r.prevStatus, r.prevDate] };
  // flatten into lines so pages break anywhere
  const lines = [];
  lines.push({ t: 'h', text: 'Pulled · marked Inactive (' + s.pulled.length + ')', def: A });
  if (s.pulled.length) { lines.push({ t: 'th', def: A }); s.pulled.forEach((r) => lines.push({ t: 'tr', def: A, r })); } else lines.push({ t: 'p', text: 'None.' });
  if (s.notFound.length) {
    lines.push({ t: 'gap' });
    lines.push({ t: 'h', text: 'Not found in Progress-PO (' + s.notFound.length + ')', def: B });
    lines.push({ t: 'th', def: B }); s.notFound.forEach((r) => lines.push({ t: 'tr', def: B, r }));
  }
  const H = { h: 58, th: 42, tr: 40, p: 40, gap: 24 }, TOP = 200, BOTTOM = 1620;
  const pages = []; let cur = [], y = TOP;
  for (const ln of lines) {
    if (y + H[ln.t] > BOTTOM && cur.length) { pages.push(cur); cur = []; y = TOP; if (ln.t === 'tr') { cur.push({ t: 'th', def: ln.def, y }); y += H.th; } }
    cur.push(Object.assign({}, ln, { y })); y += H[ln.t];
  }
  if (cur.length) pages.push(cur);
  for (let pi = 0; pi < pages.length; pi++) {
    const canvas = document.createElement('canvas');
    canvas.width = 1190; canvas.height = 1684;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#111'; g.font = 'bold 44px Arial'; g.fillText('PO Pull Out list', 60, 92);
    g.font = '24px Arial';
    g.fillText('Printed ' + now + '  |  ' + s.pulled.length + ' pulled · ' + s.notFound.length + ' not found  |  Page ' + (pi + 1) + ' of ' + pages.length, 60, 138);
    for (const ln of pages[pi]) {
      const cols = ln.def ? ln.def.cols : [];
      const cell = (vals, font) => { g.font = font; vals.forEach((v, i) => g.fillText(String(v == null || v === '' ? '—' : v), cols[i], ln.y + 28, (cols[i + 1] || 1140) - cols[i] - 10)); };
      g.fillStyle = '#111';
      if (ln.t === 'h') { g.font = 'bold 30px Arial'; g.fillText(ln.text, 60, ln.y + 36); }
      else if (ln.t === 'p') { g.font = 'italic 22px Arial'; g.fillStyle = '#555'; g.fillText(ln.text, 60, ln.y + 28); }
      else if (ln.t === 'th') { g.fillStyle = '#eef1f4'; g.fillRect(50, ln.y, 1090, H.th - 2); g.fillStyle = '#111'; cell(ln.def.head, ln.def.small ? 'bold 18px Arial' : 'bold 20px Arial'); }
      else if (ln.t === 'tr') { g.fillStyle = '#ddd'; g.fillRect(50, ln.y + H.tr - 1, 1090, 1); g.fillStyle = '#111'; cell(ln.def.get(ln.r), ln.def.small ? '18px Arial' : '20px Arial'); }
    }
    const png = await doc.embedPng(canvas.toDataURL('image/png'));
    const page = doc.addPage([595, 842]);
    page.drawImage(png, { x: 0, y: 0, width: 595, height: 842 });
  }
  const bytes = await doc.save();
  const q = '/print-pullout?job=' + encodeURIComponent(job) +
    (want !== h.dailyPullOutPrinter || h.pullOutPick ? '&printer=' + encodeURIComponent(want) : '') + (opt.force ? '&again=1' : '');
  const receipt = await helper(q, { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
  if (receipt.printer !== want) throw new Error('The helper printed on ' + receipt.printer + ', not ' + want + '.');
  if (!receipt.accepted && !opt.force) throw new Error('Windows did not show the page in the ' + want + ' queue.');
  return { printer: want, queue: receipt.queue || '' };
}

window.ibaOfficePrint = { VERSION, testHold, ceoPhone, helper, isPrimary, isCooName, PLACES, dnaSkip, printDailyPullOut, printPullList, pullPrinter, setPullPrinter, scan, count, open, loadQueue, stampPage1, pdfLib, checkHelper, inHours, fitA4, PRINTER, findPdf, findSrvPdf, scanBatch, list, resetRow, skipRow, helperState, retainedCooApproval, printOne: (id) => { const x = Object.assign({ id }, Qd[id] || {}); return x.place === '' ? Promise.resolve(false) : printOne(x, x.place || 'M', false); } };
console.info('%cIBA Office Ready to Print ' + VERSION + ' loaded', 'color:#138A97;font-weight:700');
})();
