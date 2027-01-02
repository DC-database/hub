/* ==========================================================================
   js/iba-office-dna.js — 18.0.0 patch 626: DNA (Delivery Note Approval)
   p660 (Irwin 22-Dec): the scan folders now run everything (03 - INV, 09 - DN, 05 - SRV),
   see the p660 block below. D / DNA list / Confirm and start are gone; the notes under
   1-2 describe the old p626 list, kept only while the PC has an older print helper.
   Super Admin, AI Office only. Loaded by js/iba-office-boot.js after
   js/iba-office.js and js/iba-office-print.js. Own path: it never touches
   invoices without the `dna` record and the old ESN sticker / In Process
   flow skips every DNA invoice (iba-office-print.js dnaSkip).

   1. My invoice tasks: D = DNA. The invoice (any status except In Process,
      With Accounts, Paid) gets the waiting status "DNA" and goes on Ana's
      DNA list. dna.prev keeps its old status, so Remove puts it back.
   2. Ana · DNA list (Ana's card, or the DNA bubble over your avatar): per
      invoice Send to = COO Approval (default, attention = the COO) or
      For Approval (any approver), and an Urgent tick. Every change is saved
      at once. One button: Confirm and start. Then the list is view-only.
   3. After the start Ana watches 09 - DN (DN_XXXX.pdf, never renamed). When
      the folder is quiet for a minute she reads page 1 of every scan
      (Windows OCR through the print helper). The DN is the Subcontract
      Receipt: PO Number (required) + Amount to be paid + vendor + Project No.
      (site) pick the invoice; the Packing Slip (= invoice no., loose match)
      only tells apart several invoices of one PO.
      OCR never guesses. A sure match: the DN page(s) go in front of the
      invoice PDF in DC Files\INVOICE (helper keeps the original first) and the
      invoice moves to its chosen status + attention. A scan she cannot read
      goes to 09 - DN\Manual; Irwin combines it by hand. Ana noted every
      invoice PDF's modified date at the start: a newer date = combined by
      hand, and the invoice moves on the same way.
   4. Approvals: no sticker. Each ESN is stamped on page 1 (the DN page) of the
      combined PDF and saved. Normal approver: Middle, else Right bottom, else
      Right middle. COO: Right bottom, else just above (Right middle). After a
      normal approval the invoice goes by itself to COO Approval (the COO).
      After the COO signs: page 1 prints on A4 Color, then CEO Approval
      (Rafi's summary notes combine same-vendor invoices as today).
   5. Back from approval: a bubble over your avatar counts invoices the COO
      approved (printed, not seen yet) and DNA invoices rejected back to you.
      CEO Approval rows say "DNA · printed <time>"; P = reprint page 1.
   It runs on the primary office PC with the print helper, whenever the PC
   is on; anything missed is done on the next check.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaDna) return;
const VERSION = '18.0.0-p768';
const G = (n) => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
const invDb = () => G('invoiceDb') || window.invoiceDb || null;
const TS = () => { try { return firebase.database.ServerValue.TIMESTAMP; } catch (_) { return Date.now(); } };
const P = () => window.ibaOfficePrint || null;
const O = () => (window.ibaOffice && window.ibaOffice.dna) || null;
const A = () => window.ibaApprovals || null;
const me = () => { const u = G('currentApprover') || window.currentApprover || {}; return String(u.Name || 'Irwin').trim(); };
const isSuper = () => { try { return !window.ibaTestAs && typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } };
const isDna = (r) => !!(r && r.dna && typeof r.dna === 'object');
const st = (r) => norm(r && r.status);
const idOf = (r) => r.po + '/' + r.key;
const safeKey = (v) => String(v || '').replace(/[.#$\[\]\/\\]/g, '_');
const NOT_DNA = ['in process', 'with accounts', 'paid', 'dna', 'epicore close', 'epicor closed'];
const SEEN_KEY = 'iba-dna-seen-v1', PICK_KEY = 'iba-dna-picks-v1', LAST_KEY = 'iba-dna-last-batch-v1';
const QUIET_MS = 60000;      // the scan folder must be unchanged this long before Ana reads it
const TICK_MS = 20000;

function money(v) { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
function amountOf(r) { const v = r.amountPaid != null && String(r.amountPaid).trim() !== '' ? r.amountPaid : r.invValue; const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : null; }
function clock(t) { if (!t) return ''; const d = new Date(Number(t)); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) + ' ' + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? ' AM' : ' PM'); }
function info(r) { try { return (O() && O().poInfo(r.po, r)) || {}; } catch (_) { return {}; } }
function vendorOf(r) { return info(r).vendor || r.vendorName || r.vendor_name || ''; }
function siteOf(r) { return String(info(r).site || r.site || r.site_name || ''); }
function pdfName(r) {
  const f = G('getSharePointPdfBaseName');
  const base = typeof f === 'function' ? f(r.invName) : String(r.invName || '').replace(/\s*\.pdf\s*$/i, '').trim();
  return base && norm(base) !== 'nil' ? base + '.pdf' : '';
}
function cooName() { const f = G('imBatchFixedAttentionForStatus'); return (typeof f === 'function' && f('In Process')) || 'E.Ali'; }
function ceoName() { const f = G('imBatchFixedAttentionForStatus'); return (typeof f === 'function' && f('CEO Approval')) || ''; }
function log(html) { try { O() && O().log(html); } catch (_) {} }
function allRows() { try { return (O() && O().rows()) || []; } catch (_) { return []; } }
function jget(k, d) { try { return JSON.parse(localStorage.getItem(k) || '') || d; } catch (_) { return d; } }
function jset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }

// ------------------------------------------------------------------ the lists
function draftRows() { return allRows().filter((r) => isDna(r) && st(r) === 'dna' && !r.dna.batch).sort((a, b) => (a.dna.order || 0) - (b.dna.order || 0)); }
function batchRows(id) { return id ? allRows().filter((r) => isDna(r) && r.dna.batch === id).sort((a, b) => (a.dna.order || 0) - (b.dna.order || 0)) : []; }
function activeBatchId() {
  const open = allRows().filter((r) => isDna(r) && st(r) === 'dna' && r.dna.batch);
  return open.length ? open.sort((a, b) => (b.dna.startedAt || 0) - (a.dna.startedAt || 0))[0].dna.batch : '';
}
function waitingRows() { const id = activeBatchId(); return batchRows(id).filter((r) => st(r) === 'dna'); }
function backApproved() { const seen = Number(localStorage.getItem(SEEN_KEY) || 0); return allRows().filter((r) => isDna(r) && (r.dna.printedAt || r.dna.phoneAt) && st(r) === 'ceo approval' && Math.max(Number(r.dna.printedAt) || 0, Number(r.dna.phoneAt) || 0) > seen); }
function backRejected() { return allRows().filter((r) => isDna(r) && st(r) === 'rejected' && r.approvalReturnOpen === true); }
function backCount() { return { ok: backApproved().length, rej: backRejected().length }; }
function markSeen() { try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch (_) {} O()?.paintSum?.(); refreshUi(); }
// an approved DNA invoice that Ana still has to stamp / print / move: never a normal Approved task (no Space to In Process)
function holdApproved(r) { return isDna(r) && st(r) === 'approved' && (r.approvalDecision || {}).kind !== 'ceo'; }

// ------------------------------------------------------------------ save helpers
async function saveEntry(r, check, upd, historyText, oldAttention) {
  const ref = invDb().ref('invoice_entries/' + r.po + '/' + r.key);
  const original = (await ref.once('value')).val();
  if (!original || !check(original)) throw new Error('PO ' + r.po + ' changed meanwhile (now ' + ((original && original.status) || 'gone') + ').');
  const next = typeof upd === 'function' ? upd(original) : upd;
  if (next.status && next.status !== original.status) {
    const gate = await A()?.prepareStatusSave?.(r.po, r.key, original, next, next.status);
    if (gate && gate.ok === false) throw new Error(gate.message);
  }
  const res = await ref.transaction((cur) => {
    if (cur === null) return null; // Firebase starts uncached transactions at null and retries with the server value
    if (!check(cur) || cur.status !== original.status) return;
    const out = { ...cur, ...next };
    if (next.dna && cur.dna) out.dna = { ...cur.dna, ...next.dna };
    return out;
  }, undefined, false);
  const saved = res.snapshot.val();
  if (!res.committed || !saved) throw new Error('PO ' + r.po + ' changed meanwhile. Try again.');
  try { O()?.sync(r, saved); } catch (_) {}
  const jobs = [];
  if (next.status || next.attention !== undefined) jobs.push(Promise.resolve().then(() => G('updateInvoiceTaskLookup')?.(r.po, r.key, saved, oldAttention != null ? oldAttention : original.attention)));
  if (historyText) jobs.push(Promise.resolve().then(() => window.logInvoiceHistory?.(r.po, r.key, saved.status, historyText)));
  (await Promise.allSettled(jobs)).forEach((x) => { if (x.status === 'rejected') console.warn('[DNA] follow-up', r.po, x.reason); });
  return saved;
}
function stamp() { return { statusChangedAt: TS(), statusQueueAt: TS(), updatedAt: TS(), lastUpdated: TS(), updatedBy: me() }; }

// ------------------------------------------------------------------ 1. D = DNA (My invoice tasks)
async function mark(list) {
  if (!isSuper()) throw new Error('DNA is for the Super Admin.');
  const done = [], skipped = [];
  let order = Date.now();
  for (const r of list) {
    if (isDna(r) && st(r) === 'dna') { skipped.push('PO ' + r.po + ' is already on the DNA list'); continue; }
    if (NOT_DNA.includes(st(r))) { skipped.push('PO ' + r.po + ' is ' + r.status + ', it cannot be marked DNA'); continue; }
    if (!pdfName(r)) { skipped.push('PO ' + r.po + ' has no invoice PDF name'); continue; }
    try {
      await saveEntry(r, (x) => !NOT_DNA.includes(st(x)), (x) => ({ status: 'DNA', remarks: 'DNA', attention: me(), ...stamp(),
        urgent: null, urgentBy: null, urgentAt: null,
        dna: { prev: { status: x.status || '', remarks: x.remarks || '', attention: x.attention || '' }, route: 'coo', to: cooName(), urgent: false,
          order: order++, addedAt: Date.now(), addedBy: me(), batch: null, places: null, stamps: null, printedAt: null } }),
        'Marked DNA (Delivery Note Approval) by ' + me());
      done.push(r);
    } catch (e) { skipped.push(e.message); }
  }
  if (done.length) log(`<b>Ana</b> added ${done.length} invoice${done.length > 1 ? 's' : ''} to the <b>DNA list</b>.`);
  O()?.paintSum?.(); refreshUi();
  return { done: done.length, skipped };
}
async function setRoute(r, patch) {
  if (!isDna(r) || st(r) !== 'dna' || r.dna.batch) throw new Error('This list is already started.');
  const ref = invDb().ref('invoice_entries/' + r.po + '/' + r.key + '/dna');
  await ref.update(patch); Object.assign(r.dna, patch);
}
async function remove(r) {
  const prev = (r.dna && r.dna.prev) || {};
  await saveEntry(r, (x) => isDna(x) && st(x) === 'dna' && !x.dna.batch,
    { status: prev.status || 'Under Review', remarks: prev.remarks || prev.status || '', attention: prev.attention || '', ...stamp(), dna: null },
    'Removed from the DNA list by ' + me() + ' (back to ' + (prev.status || 'Under Review') + ')');
  refreshUi();
}

// ------------------------------------------------------------------ 2. Confirm and start
let helperOk = null;
async function helperReady() {
  const p = P(); if (!p) throw new Error('The office print module is not loaded.');
  const h = await p.checkHelper();
  if (!h || !h.ok) throw new Error('The print helper is not running on this PC.');
  if (!h.dna) throw new Error('The print helper on this PC has no DNA part yet. Copy the new helper files and run "Install print helper.bat".');
  helperOk = h; return h;
}
async function findInv(r) {
  const name = pdfName(r); if (!name) return { problem: 'No invoice PDF name' };
  const prefix = [siteOf(r), r.po, r.invEntryID].filter(Boolean).join('-');
  const j = await P().helper('/find?kind=inv&name=' + encodeURIComponent(name) + '&prefix=' + encodeURIComponent(prefix));
  if (j.found && j.how === 'exact') return { file: j.found };
  return { problem: j.found ? 'Only a similar PDF name found (' + j.found + ')' : 'Invoice PDF not found in DC Files\\INVOICE' };
}
async function start() {
  if (!isSuper()) throw new Error('DNA is for the Super Admin.');
  if (activeBatchId()) throw new Error('A DNA list is still running. Wait until its invoices are combined.');
  const list = draftRows(); if (!list.length) throw new Error('The DNA list is empty. Press D on invoices in My invoice tasks.');
  for (const r of list) if (r.dna.route === 'fa' && !String(r.dna.to || '').trim()) throw new Error('PO ' + r.po + ': choose who approves it (For Approval).');
  await helperReady();
  const found = [], bad = [];
  for (const r of list) {
    const f = await findInv(r);
    if (!f.file) { bad.push('PO ' + r.po + ' · ' + pdfName(r) + ': ' + f.problem); continue; }
    const s = await P().helper('/dna-stat?file=' + encodeURIComponent(f.file));
    found.push({ r, file: f.file, mtime: s.mtime });
  }
  if (bad.length) throw new Error('Nothing started. Fix these first:\n' + bad.join('\n'));
  const id = 'dna' + Date.now().toString(36), at = Date.now(), up = {};
  for (const { r, file, mtime } of found) {
    const base = 'invoice_entries/' + r.po + '/' + r.key + '/dna/';
    Object.assign(up, { [base + 'batch']: id, [base + 'startedAt']: at, [base + 'startedBy']: me(), [base + 'file']: file, [base + 'invMtime']: mtime });
  }
  await invDb().ref().update(up);
  for (const { r, file, mtime } of found) Object.assign(r.dna, { batch: id, startedAt: at, startedBy: me(), file, invMtime: mtime });
  jset(LAST_KEY, id);
  setMsg('Started. Scan the DN first pages into 09 - DN (DN_XXXX.pdf). Ana reads them when the folder is quiet for a minute.');
  log(`<b>Ana</b> started the DNA list (${found.length} invoice${found.length > 1 ? 's' : ''}). She watches 09 - DN.`);
  refreshUi(); void tick(true);
}
async function cancel() {
  const id = activeBatchId(); if (!id) return;
  const rows = batchRows(id);
  if (rows.some((r) => st(r) !== 'dna')) throw new Error('Some invoices are already combined, so this list cannot be cancelled. Remove the rest by hand.');
  const up = {};
  for (const r of rows) ['batch', 'startedAt', 'startedBy', 'file', 'invMtime'].forEach((k) => { up['invoice_entries/' + r.po + '/' + r.key + '/dna/' + k] = null; });
  await invDb().ref().update(up);
  rows.forEach((r) => { delete r.dna.batch; delete r.dna.startedAt; delete r.dna.file; delete r.dna.invMtime; });
  setMsg('Cancelled. The invoices are back on the DNA list for changes.'); refreshUi();
}

// ------------------------------------------------------------------ 3. matching (OCR never guesses)
const VENDOR_STOP = new Set(['TRADING', 'TRADE', 'CONTRACTING', 'CONT', 'COMPANY', 'CORP', 'WLL', 'LLC', 'EST', 'ESTABLISHMENT', 'SERVICES', 'SERVICE', 'GROUP', 'INDUSTRIES', 'INDUSTRIAL', 'INTERNATIONAL', 'GENERAL', 'QATAR', 'DOHA', 'THE', 'AND', 'FOR', 'BIN', 'IBA']);
function facts(text) {
  text = String(text || '');
  let fixed = text.replace(/[0-9OoIl|,.]*[0-9][0-9OoIl|,.]*/g, (m) => m.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1'));
  fixed = fixed.replace(/(\d)\s+(?=,\d{3})/g, '$1');
  const pos = new Set((fixed.match(/(?<![\d.,])\d{4,7}(?![\d]|[.,]\d)/g) || []));
  const amounts = new Set();
  for (const m of fixed.match(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?:\.\d{1,3})?(?!\d)|(?<![\d.,])\d+\.\d{2,3}(?!\d)/g) || []) { const v = parseFloat(m.replace(/,/g, '')); if (Number.isFinite(v)) amounts.add(v.toFixed(2)); }
  for (const m of fixed.matchAll(/\bQ\.?\s?A?\.?\s?R\.?\s*(\d{1,9})(?![\d]|[.,]\d)/gi)) amounts.add(Number(m[1]).toFixed(2));
  const words = new Set(text.toUpperCase().match(/[A-Z]{3,}/g) || []);
  // Subcontract Receipt: Packing Slip = the invoice no. in the system. Compare letters+digits only.
  const flat = text.toUpperCase().replace(/[^A-Z0-9]/g, ''), flat0 = flat.replace(/O/g, '0').replace(/[IL]/g, '1');
  const nums = new Set((fixed.match(/\d{1,6}/g) || []).map((n) => String(Number(n))));
  const sm = text.match(/PACK[1I]NG\s*SL[1I]P\s*(?:N[O0]\.?)?\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-\/ ]{1,24}?)(?=\s{2,}|\s+[A-Z][a-z]|\s*$|\s+RECEIV)/i);
  const slip = sm ? sm[1].replace(/\s+/g, '') : '';
  return { pos, amounts, words, flat, flat0, nums, slip };
}
function score(f, r) {
  const po = String(r.po || '').replace(/\D/g, '');
  if (!po || !f.pos.has(po)) return 0;
  let s = 10;
  const a = amountOf(r); if (a != null && f.amounts.has(a.toFixed(2))) s += 5;
  const site = String(siteOf(r)).replace(/\D/g, ''); if (site && f.nums && f.nums.has(String(Number(site)))) s += 1;
  const vw = String(vendorOf(r)).toUpperCase().split(/[^A-Z]+/).filter((w) => w.length >= 3 && !VENDOR_STOP.has(w));
  if (vw.length && vw.filter((w) => f.words.has(w)).length >= Math.min(2, vw.length)) s += 3;
  return s;
}
// Packing Slip = invoice no., written many ways (Irwin 21-Dec): "PO + inv", "INV0001234",
// "0001234"; the system may hold "64755-1234", "INV1234" or "1234" (zeros dropped).
// Both sides lose INV, the PO and leading zeros, then compare. Used ONLY to tell apart
// invoices of the same PO; PO + amount to be paid + vendor + site decide everything else.
function core(v, po) {
  let x = String(v || '').toUpperCase().replace(/O/g, '0').replace(/[^A-Z0-9]/g, '');
  x = x.replace(/^(?:INV(?:OICE)?|IN|SI|PS|DN)(?=\d)/, '');
  if (po && x.length > po.length + 1) { if (x.startsWith(po)) x = x.slice(po.length); else if (x.endsWith(po)) x = x.slice(0, -po.length); }
  x = x.replace(/^(?:INV(?:OICE)?)(?=\d)/, '');
  return x.replace(/^0+(?=\d)/, '');
}
function lev1(a, b) {
  if (a === b) return true; if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
  return d + (a.length - i) + (b.length - j) <= 1;
}
function slipFit(f, r) {
  const po = String(r.po || '').replace(/\D/g, ''), inv = core(r.invNumber || r.invoiceNumber || '', po);
  if (inv.length < 2) return 0;
  const digits = (v) => v.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  if (f.slip && /\d/.test(f.slip)) {
    const sl = core(f.slip, po);
    if (sl === inv || (digits(sl).length >= 3 && digits(sl) === digits(inv))) return 2;
    if ((sl.length >= 3 && inv.length >= 3 && (sl.includes(inv) || inv.includes(sl))) || (digits(inv).length >= 4 && lev1(digits(sl), digits(inv)))) return 1;
  }
  // label not read (or OCR put the value elsewhere): look for the invoice no. anywhere on the page
  return inv.length >= 4 && (f.flat0 || '').includes(inv) ? 1 : 0;
}
// scans [{name, text}] x rows -> { pairs: [{scan, row}], unread: [{scan, why}] }
function assign(scans, rows) {
  const pick = new Map(), why = {};
  for (const sc of scans) {
    const f = facts(sc.text); let best = null, bestS = 0, second = 0;
    const poCount = {}; rows.forEach((r) => { if (score(f, r)) poCount[r.po] = (poCount[r.po] || 0) + 1; });
    for (const r of rows) {
      let s = score(f, r);
      if (s && poCount[r.po] > 1) s += [0, 3, 6][slipFit(f, r)]; // packing slip only when one PO has several invoices
      if (s > bestS) { second = bestS; bestS = s; best = r; } else if (s > second) second = s;
    }
    if (best && bestS >= 10 && bestS > second) pick.set(sc.name, best);
    else why[sc.name] = bestS ? 'it fits more than one invoice' : 'no PO from the list could be read';
  }
  const byRow = new Map();
  for (const [name, r] of pick) { const k = idOf(r); (byRow.get(k) || byRow.set(k, []).get(k)).push(name); }
  for (const names of byRow.values()) if (names.length > 1) names.forEach((n) => { pick.delete(n); why[n] = 'two scans look like the same invoice'; });
  return { pairs: [...pick].map(([scan, row]) => ({ scan, row })), unread: Object.keys(why).map((scan) => ({ scan, why: why[scan] })) };
}

// ------------------------------------------------------------------ PDF work
async function sha256(bytes) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
async function readInv(r) {
  let file = r.dna && r.dna.file;
  if (!file) { const f = await findInv(r); if (!f.file) throw new Error(f.problem); file = f.file; }
  const bytes = await P().helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
  return { file, bytes, sha: await sha256(bytes) };
}
async function keywords(bytes) { const L = await P().pdfLib(); const d = await L.PDFDocument.load(bytes, { ignoreEncryption: true }); return String(d.getKeywords() || '').split(/\s+/).filter(Boolean); }
async function savePdf(file, sha, bytes, scan) {
  return P().helper('/dna-save?file=' + encodeURIComponent(file) + '&sha256=' + sha + (scan ? '&scan=' + encodeURIComponent(scan) : ''),
    { method: 'POST', body: bytes, headers: { 'Content-Type': 'application/pdf' }, timeout: 120000 });
}
async function combine(r, scan) {
  const inv = await readInv(r);
  const marker = 'IBA-DNA:' + safeKey(scan);
  if (!(await keywords(inv.bytes)).some((k) => k.startsWith('IBA-DNA:'))) {
    const L = await P().pdfLib();
    const dnBytes = await P().helper('/dna-scan?file=' + encodeURIComponent(scan), { bytes: true, timeout: 60000 });
    const dn = await L.PDFDocument.load(dnBytes, { ignoreEncryption: true }), src = await L.PDFDocument.load(inv.bytes, { ignoreEncryption: true });
    const out = await L.PDFDocument.create();
    (await out.copyPages(dn, dn.getPageIndices())).forEach((p) => out.addPage(p));
    (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    out.setTitle(src.getTitle() || pdfName(r).replace(/\.pdf$/i, ''));
    out.setKeywords([marker]);
    await savePdf(inv.file, inv.sha, await out.save(), scan);
  }
  await route(r, 'DN page ' + scan + ' combined into the invoice PDF by Ana');
}
async function route(r, why) {
  const to = r.dna.route === 'fa' ? String(r.dna.to || '').trim() : cooName();
  const status = r.dna.route === 'fa' ? 'For Approval' : 'COO Approval';
  const urgent = r.dna.urgent === true;
  await saveEntry(r, (x) => isDna(x) && st(x) === 'dna' && x.dna.batch === r.dna.batch,
    { status, remarks: status, attention: to, ...stamp(), approvalReturnOpen: false, urgent, urgentBy: urgent ? me() : null, urgentAt: urgent ? Date.now() : null,
      dna: { combinedAt: Date.now(), combinedHow: why } },
    why + '; sent to ' + to + ' (' + status + (urgent ? ', Urgent' : '') + ')');
  log(`<b>Ana</b> PO ${esc(r.po)}: DN combined, sent to <b>${esc(to)}</b> (${esc(status)}).`);
}

// ------------------------------------------------------------------ 4. ESN stamps on the DN page
function freePlace(coo, places) {
  const used = new Set(Object.keys(places || {}).filter((k) => places[k]));
  const order = coo ? ['RB', 'RM', 'RT'] : ['M', 'RB', 'RM', 'RT'];
  return order.find((p) => !used.has(p)) || '';
}
function isCooDecision(r) {
  const d = r.approvalDecision || {};
  if (d.kind) return d.kind === 'coo';
  return !!(P() && P().isCooName && P().isCooName(d.name || r.last_approver));
}
async function stampEsn(r) {
  const esn = String(r.esn || '').trim(); if (!esn) return;
  const key = safeKey(esn), coo = isCooDecision(r);
  let done = (r.dna.stamps || {})[key];
  if (!done) {
    const place = freePlace(coo, r.dna.places);
    if (!place) throw new Error('PO ' + r.po + ': no free ESN place on the DN page.');
    const inv = await readInv(r);
    const marker = 'IBA-DNA-ESN:' + key;
    if (!(await keywords(inv.bytes)).includes(marker)) {
      const bytes = await P().stampPage1(inv.bytes, { po: r.po, key: r.key, esn, approver: r.last_approver || (r.approvalDecision || {}).name || '' }, place, { whole: true, keyword: marker });
      await savePdf(inv.file, inv.sha, bytes, '');
    }
    done = { place, at: Date.now(), coo, by: r.last_approver || '' };
    const up = { ['dna/stamps/' + key]: done, ['dna/places/' + place]: esn };
    await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update(up);
    r.dna.stamps = { ...(r.dna.stamps || {}), [key]: done }; r.dna.places = { ...(r.dna.places || {}), [place]: esn };
    log(`<b>Ana</b> PO ${esc(r.po)}: ESN ${esc(esn)} stamped on the DN page (${place === 'M' ? 'middle' : place === 'RB' ? 'right bottom' : 'above right bottom'}).`);
  }
  if (!coo) {
    const to = cooName();
    await saveEntry(r, (x) => holdApproved(x) && String(x.esn || '').trim() === esn,
      { status: 'COO Approval', remarks: 'COO Approval', attention: to, ...stamp(), approvalReturnOpen: false },
      'ESN ' + esn + ' stamped on the DN page; sent to the COO (' + to + ') by Ana');
    return;
  }
  // p768: CEO Approval (phone) On = the ESN is in the PDF, nothing is printed
  const phone = await P().ceoPhone(true);
  if (phone === null) throw new Error('the CEO Approval (phone) switch could not be read. Ana tries again.');
  if (!phone) await printFirst(r, false);
  const ceo = ceoName();
  await saveEntry(r, (x) => holdApproved(x) && String(x.esn || '').trim() === esn,
    { status: 'CEO Approval', remarks: 'CEO Approval', ...(ceo ? { attention: ceo } : {}), ...stamp(), approvalReturnOpen: false, urgent: null, urgentBy: null, urgentAt: null,
      ...(phone ? { phoneEsn: esn, phoneEsnAt: Date.now(), phonePrintedAt: null, dna: { phoneAt: Date.now() } } : {}) },
    'COO ESN ' + esn + ' stamped on the DN page, ' + (phone ? 'not printed (CEO Approval on phone)' : 'page 1 printed on A4 Color') + '; sent to CEO Approval by Ana');
  O()?.paintSum?.();
}
async function printFirst(r, again) {
  if (!again && r.dna.printedAt && r.dna.printedEsn === String(r.esn || '').trim()) return;
  const L = await P().pdfLib(), inv = await readInv(r);
  const src = await L.PDFDocument.load(inv.bytes, { ignoreEncryption: true }), one = await L.PDFDocument.create();
  const [pg] = await one.copyPages(src, [0]); one.addPage(pg);
  const job = ('dna_' + r.po + '_' + r.key + '_' + String(r.esn || '').replace(/[^A-Za-z0-9]/g, '')).replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 120);
  const body = P().fitA4 ? await P().fitA4(await one.save()) : await one.save(); // p756/p758: page 1 fitted inside A4 with a 10 mm safe margin (edges were cut)
  const res = await P().helper('/print?job=' + encodeURIComponent(job) + (again ? '&again=1' : ''), { method: 'POST', body, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
  const up = { 'dna/printedAt': Date.now(), 'dna/printedBy': me(), 'dna/printedEsn': String(r.esn || '').trim(), 'dna/printQueue': String(res.queue || '') };
  await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update(up);
  Object.assign(r.dna, { printedAt: up['dna/printedAt'], printedEsn: up['dna/printedEsn'] });
  try { await window.logInvoiceHistory?.(r.po, r.key, r.status, (again ? 'Reprinted' : 'Printed') + ' DNA page 1 on A4 Color (' + (res.queue || 'sent') + ')'); } catch (_) {}
  log(`<b>Ana</b> PO ${esc(r.po)}: page 1 ${again ? 'reprinted' : 'printed'} on <b>A4 Color</b>.`);
}
// p768: invoices that went to CEO Approval without paper (phone switch On) and have no printed page 1 yet
function phoneNoPaper() { return allRows().filter((r) => st(r) === 'ceo approval' && r.phoneEsn && r.phoneEsn === String(r.esn || '').trim() && !r.phonePrintedAt && !(isDna(r) && r.dna.printedEsn === r.phoneEsn)); }
async function printPhone(r) {
  if (isDna(r)) return printFirst(r, false);
  const file = r.phoneEsnFile || (await findInv(r)).file; if (!file) throw new Error('PO ' + r.po + ': invoice PDF not found in DC Files\\INVOICE.');
  const L = await P().pdfLib(), src = await L.PDFDocument.load(await P().helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 }), { ignoreEncryption: true }), one = await L.PDFDocument.create();
  const [pg] = await one.copyPages(src, [0]); one.addPage(pg);
  const job = ('phone_' + r.po + '_' + r.key + '_' + r.phoneEsn).replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 120);
  await P().helper('/print?job=' + encodeURIComponent(job), { method: 'POST', body: await P().fitA4(await one.save()), headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
  const at = Date.now(); await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update({ phonePrintedAt: at }); r.phonePrintedAt = at;
  try { await window.logInvoiceHistory?.(r.po, r.key, r.status, 'Page 1 with the COO ESN printed on A4 Color (CEO Approval back to paper)'); } catch (_) {}
}
async function reprint(list) {
  await helperReady();
  let n = 0; const errors = [];
  for (const r of list) {
    if (!isDna(r)) { errors.push('PO ' + r.po + ' is not a DNA invoice'); continue; }
    try { await printFirst(r, true); n++; } catch (e) { errors.push('PO ' + r.po + ': ' + e.message); }
  }
  return { n, errors };
}

// ==========================================================================
// 18.0.0 patch 660 (Irwin 22-Dec): the scan folders run the pipeline by themselves.
// No D, no DNA list, no Start / Confirm, no Space. Irwin only decides at the start
// (Rina: For SRV / Report + attention). Every scan folder moves invoices on:
//   03 - INV -> any Under Review invoice: renamed + moved to DC Files\INVOICE (Rina's list then shows it ready to send)
//   09 - DN  -> Report / Approved / SRV Done (and old DNA rows): DN page combined in front of the invoice PDF
//               (an approver's ESN stamped on the DN page), then COO Approval when the COO switch is on,
//               else In Process (ESN page printed on A4 Color for the paper)
//   05 - SRV -> CEO Approval only (summary note by vendor, single by PO + vendor + amount): renamed with the
//               SRV name, moved to DC Files\SRV, status With Accounts. A scan that fits an invoice in another
//               status is never moved: the office says which one.
// Totals per folder, a scan with 2 POs inside is held, and every automatic move has Undo in Today's moves.
// The COO switch (system_settings/office_pipeline/coo) is checked when the DN scan is combined.
// Runs on the primary office PC with the print helper p660 (scanAuto). An older helper = old buttons stay.
// ==========================================================================
const PIPE = 'system_settings/office_pipeline';
const LOG_KEY = 'iba-scanflow-log-v1', STATE_KEY = 'iba-scanflow-state-v1', MT_KEY = 'iba-scanflow-invmtime-v1', HELPER_KEY = 'iba-scanflow-helper-v1';
const DN_STATUSES = ['report', 'approved', 'srv done', 'for srv']; // p672 (Irwin): For SRV too - a site that forgot SRV Done never got its DN combined; the scan closes the SRV step
const SRV_HOLD = ['under review', 'for srv', 'report', 'report approval', 'for approval', 'approved', 'srv done', 'dna', 'coo approval', 'in process'];
const mainDb = () => G('db') || window.db || null;
let cfg = { coo: true, at: 0 }, cfgAt = 0;
function helperNew() { try { return localStorage.getItem(HELPER_KEY) === '1'; } catch (_) { return false; } }
function on() { return isSuper() && helperNew(); }
function cooOn() { return cfg.coo !== false; }
function phoneOn() { return cfg.ceoPhone === true; }
async function loadCfg(force) {
  if (!force && Date.now() - cfgAt < 120000) return cfg;
  cfgAt = Date.now();
  try { const v = (await mainDb().ref(PIPE).once('value')).val() || {}; cfg = { coo: v.coo !== false, ceoPhone: v.ceoPhone === true, at: Number(v.at) || 0, by: v.by || '' }; } catch (e) { console.warn('[scan folders] settings', e); }
  return cfg;
}
async function setCoo(val) {
  await mainDb().ref(PIPE).update({ coo: !!val, at: Date.now(), by: me() });
  cfg.coo = !!val; cfgAt = Date.now();
  log(`<b>Ana</b>: COO Approval (ESN) switched <b>${val ? 'on' : 'off'}</b>. Delivery notes now go to ${val ? 'COO Approval' : 'In Process'}.`);
}
async function setPhone(val) {
  await mainDb().ref(PIPE).update({ ceoPhone: !!val, ceoPhoneAt: Date.now(), ceoPhoneBy: me() });
  cfg.ceoPhone = !!val; await P().ceoPhone(true);
  log(`<b>Ana</b>: CEO Approval (phone) switched <b>${val ? 'on' : 'off'}</b>. COO-approved invoices ${val ? 'are not printed; the ESN goes into the PDF' : 'print page 1 with the ESN again'}.`);
}
const typeUrgent = (r) => /^(advance|ipc)$/.test(norm(r.group || r.invoiceGroup)) || /\bipc\b/i.test(String(r.invoiceConvertedFrom || r.convertedFromFor || ''));
function stateGet() { const d = jget(STATE_KEY, {}); const today = new Date().toDateString(); if (d.day !== today) return { day: today, inv: { moved: 0, left: [] }, srv: { moved: 0, left: [] }, dn: { moved: 0, left: [] } }; return d; }
let S = stateGet();
function stateSave() { jset(STATE_KEY, S); }
function logGet() { return jget(LOG_KEY, []); }
function logAdd(e) { const l = logGet(); l.unshift(Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now() }, e)); jset(LOG_KEY, l.slice(0, 300)); }
function logSet(id, patch) { const l = logGet(); const x = l.find((q) => q.id === id); if (x) Object.assign(x, patch); jset(LOG_KEY, l); }
const isCooDec = (r) => { const d = r.approvalDecision || {}; if (d.kind) return d.kind === 'coo' || d.kind === 'ceo'; return !!(P() && P().isCooName && P().isCooName(d.name || r.last_approver)); };
// waiting for a delivery note scan
function dnWaits(r) {
  if (!r || !pdfName(r)) return false;
  if (st(r) === 'dna') return true; // old D list rows
  if (!DN_STATUSES.includes(st(r))) return false;
  if (isDna(r) && r.dna.combinedAt) return false; // already combined (approved again = ESN stamping)
  if (st(r) === 'approved' && isCooDec(r)) return false;
  return true;
}
function dnRows() { return allRows().filter(dnWaits); }
function dnMain() { return dnRows().filter((r) => st(r) !== 'for srv'); } // p672: counts / table = the 3 normal statuses (For SRV is only matched, it still waits on the site)
function ceoGroups() {
  const out = new Map();
  for (const r of allRows()) {
    if (st(r) !== 'ceo approval') continue;
    const note = String(window.ibaSumNoteOf?.(r) || '').trim();
    const k = note ? 'n:' + norm(note) : 'r:' + idOf(r);
    (out.get(k) || out.set(k, { note, items: [] }).get(k)).items.push(r);
  }
  return [...out.values()];
}
function count() { return on() ? dnMain().length : draftRows().length + waitingRows().length; }

// ------------------------------------------------------------------ the bot (primary office PC, helper on)
let ticking = false, msg = '', lastSeen = { sig: '', at: 0 }, ocrCache = {}, unreadNow = [], lastInvAt = 0, lastSrvAt = 0, lastMtAt = 0, helperMsg = '';
function setMsg(t) { msg = t; const el = document.querySelector('#iba-dna [data-dna-msg]'); if (el) el.textContent = t; paintScans(); }
// p668 (Irwin): the 09 - DN card lists every scan in the folder (waiting / reading / matched / problem) and what was combined today
let dnScans = [];
function scanState(name, state, cls) { const x = dnScans.find((q) => q.name === name); if (x) { x.state = state; x.cls = cls || ''; } paintScans(); }
function hhmmOf(t) { try { return t ? new Date(Number(t)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; } catch (_) { return ''; } }
// p671 (Irwin "not professional"): the card only says how many + "See all"; the lists open full width under the cards
let dnFull = false;
function dnDone() {
  const today = new Date().toDateString();
  return logGet().filter((e) => e.kind === 'dn' && !e.undone && new Date(e.at).toDateString() === today)
    .map((e) => ({ file: e.scan || '(by hand)', po: String(e.po || ''), vendor: (String(e.text || '').match(/^09 - DN: PO \S+ (.*?): /) || [])[1] || '', to: e.to || '', id: e.po + '/' + e.key, pdf: e.file || '', at: e.at }));
}
function scansHtml() {
  const done = dnDone(), n = dnScans.length;
  if (!n && !done.length) return '';
  return `<div class="dn-sum"><span>${n ? `<b>${n}</b> in 09 - DN now` : 'Folder empty'} · <b>${done.length}</b> combined today</span><button type="button" class="sm" data-dnfull>${dnFull ? 'Hide list' : 'See all'}</button></div>`;
}
function fullHtml() {
  if (!dnFull) return '';
  const done = dnDone();
  const row = (x) => { const r = x.id ? allRows().find((q) => idOf(q) === x.id) : null; return r; };
  let h = `<h3>Delivery notes today <button type="button" class="sm" data-dnfull style="margin-left:auto">Hide</button></h3>`;
  if (dnScans.length) h += `<div class="dn-h">In 09 - DN now · ${dnScans.length}</div><table><thead><tr><th>Scan</th><th>Scanned</th><th>What is happening</th></tr></thead><tbody>${dnScans.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(hhmmOf(x.mtime))}</td><td class="${esc(x.cls || '')}">${esc(x.state || 'Waiting')}</td></tr>`).join('')}</tbody></table>`;
  h += `<div class="dn-h" style="margin-top:12px">Combined today · ${done.length}</div>` + (done.length ? `<table><thead><tr><th>Scan</th><th>Combined</th><th>PO</th><th>Vendor</th><th>Site</th><th class="n">Amount</th><th>Priority</th><th>Status now</th><th>Attention</th><th></th></tr></thead><tbody>${done.map((x) => { const r = row(x), s = r ? String(r.status || '') : x.to;
    return `<tr><td><b>${esc(x.file)}</b></td><td>${esc(hhmmOf(x.at))}</td><td>${esc(x.po)}</td><td>${esc((r && vendorOf(r)) || x.vendor)}</td><td>${esc(r ? siteOf(r) : '')}</td><td class="n">${esc(r ? money(amountOf(r)) : '')}</td><td>${r ? (r.urgent === true || typeUrgent(r) || (r.dna && r.dna.urgent) ? '<span class="pill u">Urgent</span>' : `<span class="muted">Normal</span> <button type="button" class="sm" data-dnurg="${esc(x.id)}" title="Forgot to mark it at the start? Make it Urgent now (the approver sees it Urgent)">Make urgent</button>`) : ''}</td><td><span class="pill ${/coo approval/i.test(s) ? 'coo' : /in process/i.test(s) ? 'ip' : 'wait'}">${esc(s)}</span></td><td>${esc((r && r.attention) || '')}</td><td>${x.pdf ? `<button type="button" class="sm" data-dnpdf="${esc(x.pdf)}" title="${esc(x.pdf)}">Open PDF</button>` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="muted">None yet.</p>');
  return `<div class="dn-full">${h}</div>`;
}
// p670 (Irwin): the invoice's status + attention NOW (live office rows), so you can see it really moved
function dnNow(x) { const r = x.id ? allRows().find((q) => idOf(q) === x.id) : null; if (!r) return x.to ? `<span class="pill wait">${esc(x.to)}</span>` : ''; const s = String(r.status || ''); return `<span class="pill ${/coo approval/i.test(s) ? 'coo' : /in process/i.test(s) ? 'ip' : 'wait'}">${esc(s)}</span>${r.attention ? '<small class="muted"> ' + esc(r.attention) + '</small>' : ''}`; }
// p739 (Irwin): mark an invoice Urgent from Combined today when it was missed at the start.
// Same flag the ⚡ tick and Advance / IPC use (urgent + urgentBy + urgentAt), kept until CEO Approval like the type ones,
// copied to the approver's task list so the COO sees it Urgent in COO Approval.
async function makeUrgent(id) {
  const r = allRows().find((q) => idOf(q) === id); if (!r) throw new Error('Invoice not found in the list. Refresh and try again.');
  const ref = invDb().ref('invoice_entries/' + r.po + '/' + r.key);
  const cur = (await ref.once('value')).val(); if (!cur) throw new Error('PO ' + r.po + ' is gone.');
  if (cur.urgent === true) { Object.assign(r, { urgent: true }); return; }
  const upd = { urgent: true, urgentBy: me(), urgentAt: Date.now(), urgentWhy: 'type', lastUpdated: Date.now() };
  await ref.update(upd);
  Object.assign(r, upd);
  try { const f = G('updateInvoiceTaskLookup'); if (typeof f === 'function') await f(r.po, r.key, Object.assign({}, cur, upd), String(cur.attention || '').trim()); } catch (_) {}
  try { await window.logInvoiceHistory?.(r.po, r.key, cur.status || '', 'Marked URGENT by ' + me() + ' (missed at the start, from the delivery note list)'); } catch (_) {}
  try { const all = G('allInvoiceData'); if (all && all[r.po] && all[r.po][r.key]) Object.assign(all[r.po][r.key], upd); } catch (_) {}
  try { O()?.sync(r, Object.assign({}, cur, upd)); } catch (_) {}
  log(`<b>Ana</b> PO ${esc(r.po)} ${esc(vendorOf(r))}: marked <b>Urgent</b>.`);
}
// p739: the app's table rules (in a CSS layer, !important) painted this window's header row white; an inline !important wins
function fixHeads(root) { (root || dlg)?.querySelectorAll?.('th').forEach((th) => { th.style.setProperty('background', '#0f1a2a', 'important'); th.style.setProperty('color', '#9fb3c8', 'important'); }); }
async function openDnPdf(file) {
  const w = window.open('', '_blank'); // open now (a click), fill after the read, so the browser does not block it
  try { const bytes = await P().helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    if (w) w.location.href = url; else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 600000); }
  catch (e) { try { w && w.close(); } catch (_) {} setMsg('Could not open ' + file + ': ' + (e.message || e)); }
}
function paintScans() { const el = document.querySelector('#iba-dna [data-dna-scans]'); if (el) el.innerHTML = scansHtml(); const f = document.querySelector('#iba-dna [data-dna-full]'); if (f) { f.innerHTML = fullHtml(); fixHeads(f); } }
async function tick(force) {
  if (ticking || !isSuper() || !P() || !P().isPrimary() || !O()) return;
  ticking = true;
  try {
    let h; try { h = await P().checkHelper(); } catch (_) { h = null; }
    const ok = !!(h && h.ok), auto = !!(ok && h.scanAuto);
    try { localStorage.setItem(HELPER_KEY, auto ? '1' : '0'); } catch (_) {}
    helperMsg = !ok ? 'The print helper is not running on this PC, so the scan folders wait.' : !auto ? 'The print helper on this PC is older than patch 660. Copy the new helper files and run "Install print helper.bat". Until then the old Start / Space buttons work.' : '';
    if (!ok) return;
    if (auto) {
      await loadCfg(force);
      if (force || Date.now() - lastInvAt > 30000) { lastInvAt = Date.now(); try { await invTick(); } catch (e) { S.inv.err = e.message; console.warn('[scan folders] inv', e); } }
      try { await dnTick(force); } catch (e) { setMsg(e.message); console.warn('[scan folders] dn', e); }
      if (force || Date.now() - lastSrvAt > 30000) { lastSrvAt = Date.now(); try { await srvTick(); } catch (e) { S.srv.err = e.message; console.warn('[scan folders] srv', e); } }
      stateSave();
    } else {
      const id = activeBatchId(); if (id) { try { await helperReady(); await watchScans(id, force); } catch (e) { setMsg(e.message); } }
    }
    const stampRows = allRows().filter((r) => holdApproved(r) && String(r.esn || '').trim());
    for (const r of stampRows) {
      try {
        const fresh = (await invDb().ref('invoice_entries/' + r.po + '/' + r.key).once('value')).val();
        if (!fresh || !holdApproved(fresh)) { if (fresh) O()?.sync(r, fresh); continue; }
        O()?.sync(r, fresh); await stampEsn(r);
      } catch (e) { console.warn('[DNA] stamp', r.po, e); log(`<b>Ana</b> PO ${esc(r.po)}: ${esc(e.message)}`); }
    }
  } finally { ticking = false; refreshUi(); try { O()?.paintSum?.(); } catch (_) {} }
}
async function autoCall(kind, items) {
  return P().helper('/scan-auto', { method: 'POST', body: JSON.stringify({ kind, items }), headers: { 'Content-Type': 'application/json' }, timeout: 150000 });
}
function amounts(list) { return [...new Set(list.map((v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; }).filter((v) => v != null))]; }

// ---- 03 - INV
async function invTick() {
  const busyRun = (O().busyRun && O().busyRun()) || new Set();
  const list = allRows().filter((r) => st(r) === 'under review' && !busyRun.has(r.po + '/' + r.key));
  const items = list.map((r) => {
    const name = O().invName(r);
    return { name: String(name).replace(/\.pdf$/i, '') + '.pdf', po: r.po, key: r.key,
      match: { type: 'invoice', pos: [String(r.po || '').trim()].filter(Boolean), vendor: String(vendorOf(r)).slice(0, 120), inv: String(r.invNumber || '').trim(), amounts: amounts([r.invValue, r.amountPaid]) } };
  }).filter((x) => x.name.length > 4);
  const res = await autoCall('inv', items.map(({ name, match }) => ({ name, match })));
  S.inv.err = '';
  S.inv.left = (res.left || []).map((x) => ({ file: x.file, why: x.why, two: !!x.two }));
  S.inv.waitingScans = Math.max(0, (res.scanned || 0) - (res.ready || 0));
  for (const m of res.moved || []) {
    const it = items.find((x) => x.name === m.target); if (!it) continue;
    const r = list.find((q) => q.po === it.po && q.key === it.key);
    S.inv.moved++;
    const base = m.target.replace(/\.pdf$/i, '');
    if (r && norm(r.invName) !== norm(base)) { try { await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update({ invName: base }); r.invName = base; } catch (e) { console.warn('[scan folders] invName', e); } }
    try { await window.logInvoiceHistory?.(it.po, it.key, 'Under Review', 'Invoice scan ' + m.source + ' matched by the bot: renamed ' + m.target + ' in DC Files\\INVOICE'); } catch (_) {}
    logAdd({ kind: 'inv', po: it.po, key: it.key, source: m.source, target: m.target, text: `03 - INV: ${m.source} → ${m.target}` });
  }
  if ((res.moved || []).length) { log(`<b>Rina</b> matched ${res.moved.length} invoice scan${res.moved.length > 1 ? 's' : ''} in 03 - INV: renamed and moved. Ready to send in her list.`); try { O().trayPdfRecheck?.(); } catch (_) {} }
  if (res.more) lastInvAt = 0; // more scans to read: next tick reads them
}

// ---- 05 - SRV (CEO Approval only; For Accounts names from before p660 still count)
async function srvTick() {
  const groups = [];
  for (const g of ceoGroups()) {
    const row = g.items[0];
    let name = O().srvName(row, g.note); name = await O().freeSrvName(name, g.items);
    if (!name || norm(name) === 'nil') continue;
    groups.push({ g, name: String(name).replace(/\.pdf$/i, '') + '.pdf', ceo: true });
  }
  const acc = new Map();
  for (const r of allRows()) { if (st(r) !== 'for accounts' || !String(r.srvName || '').trim() || norm(r.srvName) === 'nil') continue; const k = norm(r.srvName); (acc.get(k) || acc.set(k, { g: { note: String(window.ibaSumNoteOf?.(r) || ''), items: [] }, name: String(r.srvName).replace(/\.pdf$/i, '') + '.pdf' }).get(k)).g.items.push(r); }
  groups.push(...acc.values());
  const items = groups.map(({ g, name }) => {
    const summary = !!g.note || g.items.length > 1;
    const sum = (f) => g.items.reduce((t, r) => t + (parseFloat(String(r[f] == null ? '' : r[f]).replace(/,/g, '')) || 0), 0);
    return { name, match: { type: summary ? 'summary' : 'single', pos: [...new Set(g.items.map((r) => String(r.po || '').trim()).filter(Boolean))], vendor: String(vendorOf(g.items[0])).slice(0, 120),
      inv: summary ? '' : String(g.items[0].invNumber || ''), amounts: summary ? amounts([sum('invValue'), sum('amountPaid')]) : amounts([g.items[0].invValue, g.items[0].amountPaid]) } };
  });
  // invoices in other statuses: a scan that fits one is not moved, Irwin is told
  const holds = allRows().filter((r) => SRV_HOLD.includes(st(r))).map((r) => ({ name: 'HOLD-' + safeKey(r.po + '-' + r.key) + '.pdf',
    hold: `looks like PO ${r.po} (${vendorOf(r) || 'vendor ?'}), but that invoice is still ${r.status}, not CEO Approval. Not moved: fix its status first`,
    match: { type: 'single', pos: [String(r.po || '').trim()], vendor: String(vendorOf(r)).slice(0, 120), inv: String(r.invNumber || ''), amounts: amounts([r.invValue, r.amountPaid]) } }));
  if (!items.length && !holds.length) { S.srv.left = []; return; }
  const res = await autoCall('srv', items.concat(holds));
  S.srv.err = '';
  S.srv.left = (res.left || []).map((x) => ({ file: x.file, why: x.why, hold: !!x.hold }));
  for (const m of res.moved || []) {
    const x = groups.find((q) => q.name === m.target); if (!x) continue;
    S.srv.moved++;
    const what = x.g.note ? 'Summary ' + x.g.note + ' (' + x.g.items.length + ')' : 'PO ' + x.g.items[0].po;
    if (x.ceo) {
      try { await O().toAccounts(x.g, m.target.replace(/\.pdf$/i, '')); }
      catch (e) { log(`<b>Sami</b> moved ${esc(m.source)} to DC Files\\SRV as ${esc(m.target)} but could not mark ${esc(what)} With Accounts: ${esc(e.message)}. Use Undo or fix it by hand.`); }
    }
    logAdd({ kind: 'srv', ceo: !!x.ceo, note: x.g.note, items: x.g.items.map((r) => ({ po: r.po, key: r.key })), source: m.source, target: m.target, text: `05 - SRV: ${what}: ${m.source} → ${m.target} · With Accounts` });
  }
  if ((res.moved || []).length) log(`<b>Sami</b> matched ${res.moved.length} SRV scan${res.moved.length > 1 ? 's' : ''} in 05 - SRV: renamed, moved to DC Files\\SRV, With Accounts.`);
  const holdsNow = S.srv.left.filter((x) => x.hold);
  if (holdsNow.length) log(`<b>Sami</b> did not move ${holdsNow.map((x) => esc(x.file) + ': ' + esc(x.why)).join(' · ')}.`);
  if (res.more) lastSrvAt = 0;
}

// ---- 09 - DN
async function baselineMtimes(rows) {
  const mt = jget(MT_KEY, {}); let n = 0;
  for (const r of rows) {
    const k = idOf(r); if (mt[k] || n >= 8) continue; n++;
    try { const f = await findInv(r); if (f.file) { const s = await P().helper('/dna-stat?file=' + encodeURIComponent(f.file)); mt[k] = { file: f.file, mtime: s.mtime }; } } catch (_) {}
  }
  const ids = new Set(rows.map(idOf)); Object.keys(mt).forEach((k) => { if (!ids.has(k)) delete mt[k]; });
  jset(MT_KEY, mt); return mt;
}
async function dnTick(force) {
  let rows = dnRows();
  if (!rows.length) { setMsg('Nothing is waiting for a delivery note.'); S.dn.left = []; return; }
  const mt = await baselineMtimes(rows);
  const j = await P().helper('/dna-scans');
  const scans = j.scans || [];
  // combined by hand (scan was in 09 - DN\Manual): the invoice PDF got a newer date than when the bot first saw it
  let handDone = 0;
  if ((j.manual || []).length && (force || Date.now() - lastMtAt > 60000)) {
    lastMtAt = Date.now();
    for (const r of rows) {
      const b = mt[idOf(r)]; if (!b) continue;
      try { const s = await P().helper('/dna-stat?file=' + encodeURIComponent(b.file)); if (s.mtime > Number(b.mtime) + 1000) { await routeAuto(r, 'DN combined by hand (the invoice PDF date changed)', ''); handDone++; } } catch (e) { console.warn('[DNA] stat', r.po, e); }
    }
    rows = dnRows();
    // p684 (Irwin): one scan in Manual and one invoice combined by hand = that scan is finished: clear it (moves to done, deleted a day later)
    if (handDone === 1 && j.manual.length === 1) { try { await manualDone(j.manual[0], true); j.manual = []; } catch (e) { console.warn('[DNA] manual clear', e); } }
  }
  dnManual = (j.manual || []).slice();
  S.dn.left = (S.dn.left || []).filter((x) => dnManual.includes(x.file)); // p684: a note only while its scan is still in Manual
  S.dn.manual = dnManual.length;
  { const old = new Map(dnScans.map((x) => [x.name, x])); dnScans = scans.map((s) => { const o = old.get(s.name); return o && o.mtime === s.mtime ? o : { name: s.name, mtime: s.mtime, state: 'Waiting for the scanner to finish', cls: '' }; }); }
  if (!scans.length) { setMsg(`${rows.length} waiting for a delivery note. ` + ((j.manual || []).length ? (j.manual.length + ' scan(s) in 09 - DN\\Manual to combine by hand.') : 'No scans in 09 - DN.')); return; }
  const sig = scans.map((s) => s.name + ':' + s.sig).join('|');
  if (sig !== lastSeen.sig) lastSeen = { sig, at: Date.now() };
  const newest = Math.max(...scans.map((s) => Number(s.mtime) || 0));
  const quietFor = Math.min(Date.now() - lastSeen.at, (Number(j.now) || Date.now()) - newest);
  if (quietFor < 30000 && !force) { setMsg(scans.length + ' scan(s) in 09 - DN. Ana reads them when the scanner has finished.'); return; }
  const read = [];
  for (const s of scans) {
    if (!ocrCache[s.sig]) { scanState(s.name, 'Reading page 1…', 'dn-rd'); try { ocrCache[s.sig] = (await P().helper('/dna-ocr?file=' + encodeURIComponent(s.name), { timeout: 90000 })).text || ''; } catch (e) { ocrCache[s.sig] = ''; } }
    scanState(s.name, 'Read · matching', 'dn-rd');
    read.push({ name: s.name, text: ocrCache[s.sig] });
  }
  const picks = jget(PICK_KEY, {});
  const forced = read.filter((s) => picks[s.name]).map((s) => ({ scan: s.name, row: rows.find((r) => idOf(r) === picks[s.name]) })).filter((x) => x.row);
  const a = assign(read.filter((s) => !picks[s.name]), rows.filter((r) => !forced.some((x) => x.row === r)));
  let n = 0; const errors = [];
  for (const { scan, row } of [...forced, ...a.pairs]) {
    scanState(scan, 'Matched PO ' + row.po + ' · combining…', 'dn-rd');
    try { const invFile = await combineAuto(row, scan); n++; S.dn.moved++; delete picks[scan];
      S.dn.done = [{ file: scan, po: String(row.po), vendor: vendorOf(row), to: (cooOn() ? 'COO Approval · ' + cooName() : 'In Process'), id: idOf(row), pdf: invFile || '', at: Date.now() }].concat(S.dn.done || []).slice(0, 100); stateSave();
      dnScans = dnScans.filter((x) => x.name !== scan); paintScans(); }
    catch (e) { errors.push(scan + ' → PO ' + row.po + ': ' + e.message); scanState(scan, 'PO ' + row.po + ': ' + e.message, 'dn-bad'); }
  }
  jset(PICK_KEY, picks);
  const moved = [];
  for (const u of a.unread) {
    try { await P().helper('/dna-manual?file=' + encodeURIComponent(u.scan), { method: 'POST' }); moved.push(u.scan + ' (' + u.why + ')'); dnScans = dnScans.filter((x) => x.name !== u.scan); }
    catch (e) { errors.push(u.scan + ': ' + e.message); scanState(u.scan, 'Not read (' + u.why + '): ' + e.message, 'dn-bad'); }
  }
  unreadNow = moved; S.dn.left = moved.map((t) => ({ file: t.split(' (')[0], why: (t.match(/\((.*)\)$/) || [])[1] || '' }));
  lastSeen = { sig: '', at: 0 };
  setMsg((n ? n + ' combined and sent on. ' : '') + (moved.length ? moved.length + ' not read, moved to 09 - DN\\Manual: ' + moved.join(', ') + '. Combine them by hand; the bot sends the invoice on when its PDF date changes. ' : '') + (errors.length ? 'Problems: ' + errors.join(' · ') : ''));
  if (moved.length) log(`<b>Ana</b> could not read ${moved.length} DN scan${moved.length > 1 ? 's' : ''}: moved to 09 - DN\\Manual.`);
}
// ---- p761 (martin): Irwin's handwritten signature on the SRV he put in 09 - DN.
// Only when ALL are true: the PDF was made by Epicor (Crystal Reports: Stock Receipt Voucher or Subcontract
// Receipt, never a paper scan), the invoice is SRV Done, the newest "SRV Done" in its history was saved by
// Irwin himself (not "(DN scan)", not another user), this PC is logged in as Irwin, and the PC print helper
// has the signature picture (D:\IBA OFFICE\print-helper\signature\srv-signature.png, never on GitHub).
// Placed on every page at the bottom-left line (Store Keeper / Procurement) where martin picked it, with
// "Irwin" + today's date beside it. Returns the line name, or '' when not signed.
const SIGNER = 'irwin';
let sigPng = null, sigMissAt = 0;
async function srvDoneByIrwin(r) {
  if (st(r) !== 'srv done' || norm(me()) !== SIGNER) return false;
  let h = null;
  try { h = (await invDb().ref('invoice_entries/' + r.po + '/' + r.key + '/history').once('value')).val(); } catch (_) { return false; }
  const done = Object.values(h || {}).filter((x) => x && typeof x === 'object' && norm(x.status) === 'srv done')
    .sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
  const by = done.length ? String(done[0].updatedBy || done[0].by || '') : String(r.srvDoneBy || '');
  return norm(by) === SIGNER;
}
async function signature() {
  if (sigPng) return sigPng;
  if (Date.now() - sigMissAt < 600000) return null;
  try { sigPng = await P().helper('/dna-signature', { bytes: true, timeout: 15000 }); return sigPng; }
  catch (_) { sigMissAt = Date.now(); return null; }
}
// p765 (martin): Report invoices too. After the report Irwin makes the SRV himself and puts SRV + report in
// 09 - DN, so a Report invoice is signed when its Invoice Value has a value (empty / 0 = skipped).
// Epicor PDF = every page (as SRV Done); any other file (paper scan with the report pages) = page 1 only (the SRV).
function hasInvValue(r) { const n = parseFloat(String(r && r.invValue != null ? r.invValue : '').replace(/,/g, '')); return Number.isFinite(n) && n !== 0; }
async function signSrv(L, r, dn) {
  const made = String((dn.getCreator && dn.getCreator()) || '') + ' ' + String((dn.getProducer && dn.getProducer()) || '');
  const epicor = /crystal/i.test(made);
  const report = st(r) === 'report' && norm(me()) === SIGNER;
  if (report) { if (!hasInvValue(r)) return ''; }
  else if (!epicor || !(await srvDoneByIrwin(r))) return '';
  const png = await signature();
  if (!png) { log(`<b>Ana</b> PO ${esc(r.po)}: SRV not signed: the signature picture is not on this PC's print helper.`); return ''; }
  const img = await dn.embedPng(png), font = await dn.embedFont(L.StandardFonts.Helvetica), ink = L.rgb(0.08, 0.12, 0.43);
  const H = 130, W = H * img.width / img.height;
  const day = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar', day: '2-digit', month: '2-digit', year: 'numeric' });
  const pages = report && !epicor ? dn.getPages().slice(0, 1) : dn.getPages();
  for (const page of pages) {
    const { height } = page.getSize(), lineY = height - 802; // Epicor A4 form: the signature lines sit 802 pt from the top
    page.drawImage(img, { x: 14, y: lineY - 26, width: W, height: H });
    page.drawText('Irwin', { x: 14 + W + 4, y: lineY + 10, size: 6.5, font, color: ink });
    page.drawText(day, { x: 14 + W + 4, y: lineY + 3, size: 6.5, font, color: ink });
  }
  log(`<b>Ana</b> PO ${esc(r.po)}: your signature put on the SRV (${pages.length} page${pages.length > 1 ? 's' : ''}${report ? ', Report invoice' : ''}).`);
  return 'Store Keeper / Procurement';
}
async function combineAuto(r, scan) {
  const inv = await readInv(r);
  let signed = '';
  const marker = 'IBA-DNA:' + safeKey(scan);
  if (!(await keywords(inv.bytes)).some((k) => k.startsWith('IBA-DNA:'))) {
    const L = await P().pdfLib();
    const dnBytes = await P().helper('/dna-scan?file=' + encodeURIComponent(scan), { bytes: true, timeout: 60000 });
    const dn = await L.PDFDocument.load(dnBytes, { ignoreEncryption: true }), src = await L.PDFDocument.load(inv.bytes, { ignoreEncryption: true });
    signed = await signSrv(L, r, dn); // p761: Irwin's signature on his own Epicor SRV
    const out = await L.PDFDocument.create();
    (await out.copyPages(dn, dn.getPageIndices())).forEach((p) => out.addPage(p));
    (await out.copyPages(src, src.getPageIndices())).forEach((p) => out.addPage(p));
    out.setTitle(src.getTitle() || pdfName(r).replace(/\.pdf$/i, ''));
    out.setKeywords(signed ? [marker, 'IBA-SRV-SIGNED'] : [marker]);
    await savePdf(inv.file, inv.sha, await out.save(), scan);
  }
  await routeAuto(r, 'DN page ' + scan + ' combined into the invoice PDF by Ana' + (signed ? '; Irwin\'s signature put on the SRV (' + signed + ' line)' : ''), scan, inv.file);
  return inv.file;
}
// after the DN is in front: approver ESN on the DN page, then COO Approval (switch on) or In Process
async function routeAuto(r, why, scan, file) {
  const legacy = isDna(r) && st(r) === 'dna';
  const fa = legacy && r.dna.route === 'fa' && String(r.dna.to || '').trim();
  const coo = cooOn();
  const prev = { status: r.status || '', remarks: r.remarks || '', attention: r.attention || '' };
  if (!file) { try { file = (await findInv(r)).file || ''; } catch (_) { file = ''; } }
  let stamped = '';
  const esn = String(r.esn || '').trim();
  if (st(r) === 'approved' && esn) { // the site approver's ESN goes on the DN page (middle), no sticker
    const key = safeKey(esn);
    if (!((r.dna || {}).stamps || {})[key]) {
      const inv = await readInv(Object.assign({}, r, { dna: Object.assign({}, r.dna || {}, { file }) }));
      const mk = 'IBA-DNA-ESN:' + key;
      if (!(await keywords(inv.bytes)).includes(mk)) await savePdf(inv.file, inv.sha, await P().stampPage1(inv.bytes, { po: r.po, key: r.key, esn, approver: r.last_approver || (r.approvalDecision || {}).name || '' }, 'M', { whole: true, keyword: mk }), '');
      stamped = esn;
    }
  }
  const status = fa ? 'For Approval' : coo ? 'COO Approval' : 'In Process';
  const to = fa ? String(r.dna.to).trim() : cooName();
  const urgent = r.urgent === true || typeUrgent(r) || !!(r.dna && r.dna.urgent);
  const dnaPatch = { combinedAt: Date.now(), combinedHow: why, file: file || (r.dna && r.dna.file) || '', auto: true, route: fa ? 'fa' : coo ? 'coo' : 'ip' };
  if (!isDna(r)) Object.assign(dnaPatch, { prev, to, urgent, order: Date.now(), addedAt: Date.now(), addedBy: me() });
  if (stamped) { dnaPatch.stamps = Object.assign({}, (r.dna || {}).stamps || {}, { [safeKey(stamped)]: { place: 'M', at: Date.now(), coo: false, by: r.last_approver || '' } }); dnaPatch.places = Object.assign({}, (r.dna || {}).places || {}, { M: stamped }); }
  const before = st(r);
  const srvSkip = before === 'for srv'; // p672: the site never marked SRV Done; the delivery note proves it, so this save closes it
  const saved = await saveEntry(r, (x) => st(x) === before,
    { status, remarks: status, attention: to, ...stamp(), approvalReturnOpen: false, ...(srvSkip ? { srvDoneBy: me() + ' (DN scan)', srvDoneAt: Date.now() } : {}), urgent: urgent || null, urgentBy: urgent ? me() : null, urgentAt: urgent ? Date.now() : null, dna: dnaPatch },
    why + (srvSkip ? '; SRV Done was not marked' + (prev.attention ? ' by ' + prev.attention : '') + ', closed by the DN scan' : '') + (stamped ? '; ESN ' + stamped + ' stamped on the DN page' : '') + '; sent to ' + to + ' (' + status + (urgent ? ', Urgent' : '') + ')');
  try { O()?.sync(r, saved); } catch (_) {}
  if (status === 'In Process' && stamped) { try { await printFirst(r, false); } catch (e) { log(`<b>Ana</b> PO ${esc(r.po)}: page 1 not printed (${esc(e.message)}). Press P in CEO Approval later or print by hand.`); } }
  logAdd({ kind: 'dn', po: r.po, key: r.key, file: file || '', scan: scan || '', prev, legacy, to: status, text: `09 - DN: PO ${r.po} ${vendorOf(r)}: ${prev.status} → ${status}${scan ? ' (' + scan + ')' : ' (by hand)'}` });
  log(`<b>Ana</b> PO ${esc(r.po)}: DN combined, sent to <b>${esc(to)}</b> (${esc(status)}).`);
}

// ---- Undo (Today's moves)
async function undo(id) {
  const e = logGet().find((x) => x.id === id); if (!e || e.undone) throw new Error('Already undone.');
  if (e.kind === 'inv') {
    const r = allRows().find((q) => q.po === e.po && q.key === e.key);
    if (r && st(r) !== 'under review') throw new Error('PO ' + e.po + ' is already ' + r.status + '. Fix it by hand.');
    const res = await P().helper('/scan-undo', { method: 'POST', body: JSON.stringify({ kind: 'inv', target: e.target, source: e.source }), headers: { 'Content-Type': 'application/json' } });
    S.inv.moved = Math.max(0, S.inv.moved - 1);
    logSet(id, { undone: Date.now(), back: res.back });
  } else if (e.kind === 'srv') {
    const res = await P().helper('/scan-undo', { method: 'POST', body: JSON.stringify({ kind: 'srv', target: e.target, source: e.source }), headers: { 'Content-Type': 'application/json' } });
    if (e.ceo) for (const it of e.items || []) {
      const r = allRows().find((q) => q.po === it.po && q.key === it.key) || { po: it.po, key: it.key };
      try {
        const ceo = ceoName();
        await saveEntry(r, (x) => st(x) === 'with accounts' && norm(String(x.srvName || '').replace(/\.pdf$/i, '')) === norm(e.target.replace(/\.pdf$/i, '')),
          { status: 'CEO Approval', remarks: 'CEO Approval', ...(ceo ? { attention: ceo } : {}), srvName: null, releaseDate: null, ...stamp() }, 'Undo in AI Office: SRV scan ' + e.target + ' put back in 05 - SRV, back to CEO Approval');
        if (e.note) { try { await G('saveInvoiceNoteToIndex')?.(e.note, { po: it.po, invoiceKey: it.key, status: 'CEO Approval', srvName: '', source: 'scan-undo' }); } catch (_) {} }
      } catch (err) { log(`Undo PO ${esc(it.po)}: ${esc(err.message)}`); }
    }
    S.srv.moved = Math.max(0, S.srv.moved - 1);
    logSet(id, { undone: Date.now(), back: res.back });
  } else if (e.kind === 'dn') {
    const r = allRows().find((q) => q.po === e.po && q.key === e.key);
    if (!r || norm(r.status) !== norm(e.to)) throw new Error('PO ' + e.po + ' moved on (now ' + ((r && r.status) || '?') + '). Fix it by hand.');
    if (e.file) await P().helper('/dna-undo?file=' + encodeURIComponent(e.file) + (e.scan ? '&scan=' + encodeURIComponent(e.scan) : ''), { method: 'POST', timeout: 60000 });
    const back = e.legacy ? { status: 'DNA', remarks: 'DNA', attention: me(), ...stamp(), dna: { combinedAt: null, combinedHow: null, stamps: null, places: null, auto: null } }
      : { status: e.prev.status, remarks: e.prev.remarks || e.prev.status, attention: e.prev.attention, ...stamp(), dna: null };
    await saveEntry(r, (x) => norm(x.status) === norm(e.to), back, 'Undo in AI Office: delivery note taken off again (back to ' + back.status + ')');
    S.dn.moved = Math.max(0, S.dn.moved - 1);
    logSet(id, { undone: Date.now() });
  }
  stateSave(); refreshUi(); try { O()?.paintSum?.(); } catch (_) {}
}
// COO back: COO Approval rows not signed yet -> In Process (paper)
function cooWaiting() { return allRows().filter((r) => st(r) === 'coo approval'); }
async function moveToInProcess(list) {
  let n = 0; const errs = [];
  for (const r of list) {
    try { await saveEntry(r, (x) => st(x) === 'coo approval', { status: 'In Process', remarks: 'In Process', attention: cooName(), ...stamp(), approvalReturnOpen: false }, 'COO is back: moved from COO Approval to In Process (paper) in AI Office'); n++; }
    catch (e) { errs.push('PO ' + r.po + ': ' + e.message); }
  }
  return { n, errs };
}

// ------------------------------------------------------------------ old p626 list watch (only with a helper older than p660)
async function watchScans(id, force) {
  let rows = batchRows(id).filter((r) => st(r) === 'dna');
  for (const r of rows) {
    if (!r.dna.file || !r.dna.invMtime) continue;
    try { const s = await P().helper('/dna-stat?file=' + encodeURIComponent(r.dna.file)); if (s.mtime > Number(r.dna.invMtime) + 1000) await route(r, 'DN combined by hand (the invoice PDF date changed)'); } catch (e) { console.warn('[DNA] stat', r.po, e); }
  }
  rows = rows.filter((r) => st(r) === 'dna'); if (!rows.length) return;
  const j = await P().helper('/dna-scans'); const scans = j.scans || []; if (!scans.length) return;
  const sig = scans.map((s) => s.name + ':' + s.sig).join('|'); if (sig !== lastSeen.sig) lastSeen = { sig, at: Date.now() };
  const newest = Math.max(...scans.map((s) => Number(s.mtime) || 0));
  if (Math.min(Date.now() - lastSeen.at, (Number(j.now) || Date.now()) - newest) < QUIET_MS && !force) return;
  const read = []; for (const s of scans) { if (!ocrCache[s.sig]) { try { ocrCache[s.sig] = (await P().helper('/dna-ocr?file=' + encodeURIComponent(s.name), { timeout: 90000 })).text || ''; } catch (_) { ocrCache[s.sig] = ''; } } read.push({ name: s.name, text: ocrCache[s.sig] }); }
  const a = assign(read, rows);
  for (const { scan, row } of a.pairs) { try { await combine(row, scan); } catch (e) { log(`<b>Ana</b> ${esc(scan)}: ${esc(e.message)}`); } }
  for (const u of a.unread) { try { await P().helper('/dna-manual?file=' + encodeURIComponent(u.scan), { method: 'POST' }); } catch (_) {} }
  lastSeen = { sig: '', at: 0 };
}
setInterval(() => { void tick(false); }, TICK_MS);
setTimeout(() => { void tick(false); }, 8000);
setInterval(() => { try { refreshUi(); } catch (_) {} }, 30000);

// ------------------------------------------------------------------ totals for Rina's list and the cards
function counts() {
  return { inv: { moved: S.inv.moved || 0, left: (S.inv.left || []).length, under: allRows().filter((r) => st(r) === 'under review').length },
    dn: { waiting: dnMain().length, forSrv: dnRows().length - dnMain().length, left: Math.max((S.dn.left || []).length, S.dn.manual || 0), moved: S.dn.moved || 0 },
    srv: { waiting: ceoGroups().length, left: (S.srv.left || []).length, moved: S.srv.moved || 0 } };
}
function line() { const c = counts(); return `INV: ${c.inv.moved} matched today${c.inv.left ? ', ' + c.inv.left + ' need you' : ''} · DN: ${c.dn.waiting} waiting · SRV: ${c.srv.waiting} in CEO Approval${c.srv.left ? ', ' + c.srv.left + ' need you' : ''} · COO switch ${cooOn() ? 'on' : 'off'}`; }
function totalsHtml(scanned, ok, left, labels) {
  return `<div class="sf-tot"><div><b>${scanned}</b><span>${labels[0]}</span></div><div class="ok"><b>${ok}</b><span>${labels[1]}</span></div><div class="${left ? 'w' : ''}"><b>${left}</b><span>${labels[2]}</span></div></div>`;
}
// p669 (Irwin): a DN that could not be read sits in 09 - DN\Manual: combine it by hand (renaming does nothing there)
let dnManual = [];
function dnLeftHtml(list) {
  const why = new Map((list || []).map((x) => [x.file, x.why]));
  const files = dnManual.length ? dnManual : (list || []).map((x) => x.file);
  return files.map((f) => `<div class="sf-note w"><b>${esc(f)}</b> ${why.get(f) ? esc(why.get(f)) + '. ' : ''}In 09 - DN\\Manual: put its page(s) in front of the invoice PDF by hand; the bot sends the invoice on when the PDF date changes. <button type="button" class="sm" data-dnmandone="${esc(f)}">Combined: clear it</button></div>`).join('');
}
// p684: the scan in Manual is finished (combined by hand): the helper moves it to 09 - DN\done (deleted a day later)
async function manualDone(file, auto) {
  await P().helper('/dna-manual-done?file=' + encodeURIComponent(file), { method: 'POST' });
  dnManual = dnManual.filter((f) => f !== file); S.dn.left = (S.dn.left || []).filter((x) => x.file !== file); S.dn.manual = dnManual.length; stateSave();
  log(`<b>Ana</b>: ${esc(file)} in 09 - DN\\Manual cleared${auto ? ' (its invoice was combined by hand)' : ''}.`);
}
function leftHtml(list) { return (list || []).map((x) => `<div class="sf-note ${x.two || x.hold ? 'e' : 'w'}"><b>${esc(x.file)}</b> ${esc(x.why)}.${x.two ? ' It stays in the scan folder.' : x.hold ? '' : ' Rename it by hand (or fix the invoice) and it is picked up again.'}</div>`).join(''); }
function invHtml() {
  const c = counts();
  return `<style>${SF_CSS}</style>` + totalsHtml(c.inv.moved + c.inv.left, c.inv.moved, c.inv.left, ['Scanned today', 'Matched, renamed, moved', 'Need your rename']) + leftHtml(S.inv.left) + (S.inv.err ? `<div class="sf-note e">${esc(S.inv.err)}</div>` : '') + (helperMsg ? `<div class="sf-note e">${esc(helperMsg)}</div>` : '');
}
const SF_CSS = `.sf-tot{display:flex;gap:10px;margin:8px 0 10px}.sf-tot>div{flex:1;border-radius:12px;padding:9px 13px;border:1px solid #ffffff1f;background:#ffffff08}.sf-tot b{display:block;font-size:22px;line-height:1.1}.sf-tot span{font-size:12px;color:#9fb3c8}.sf-tot .ok b{color:#76d1a0}.sf-tot .w b{color:#F7A531}
.sf-note{border-radius:9px;padding:7px 11px;margin:6px 0;font-size:12.5px;border:1px solid #F7A53155;background:#F7A53114}.sf-note.e{border-color:#e5737355;background:#e5737314}`;

// ------------------------------------------------------------------ the window (Ana · Scan folders)
const CSS = `#iba-dna{width:min(1180px,94vw);max-height:88vh;overflow:auto;background:rgba(20,32,48,.97);color:#e9eef5;border:1px solid #ffffff30;border-radius:16px;padding:18px 20px;font:14px/1.4 system-ui,Segoe UI,Arial,sans-serif}
#iba-dna::backdrop{background:rgba(5,10,18,.35)}
#iba-dna h2{margin:0 0 2px;font-size:18px}#iba-dna h3{margin:18px 0 6px;font-size:15px;display:flex;align-items:center;gap:8px}
#iba-dna .sub{color:#9fb3c8;font-size:12.5px;margin-bottom:8px}#iba-dna header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px}
#iba-dna table{width:100%;border-collapse:collapse;font-size:13px}#iba-dna th{color:#9fb3c8;font-weight:600;text-align:left;padding:6px 8px;border-bottom:1px solid #ffffff22}
#iba-dna td{padding:6px 8px;border-bottom:1px solid #ffffff12;vertical-align:middle}
#iba-dna button{font:inherit;font-size:12.5px;font-weight:600;padding:6px 12px;border-radius:8px;border:1px solid #ffffff30;background:#ffffff10;color:#e9eef5;cursor:pointer}
#iba-dna button.go{background:#1f9aa8;border-color:#1f9aa8;color:#fff}#iba-dna button:disabled{opacity:.45;cursor:default}#iba-dna button.sm{padding:3px 9px;font-size:11.5px}
#iba-dna select{background:#0a1426;color:#e9eef5;border:1px solid #ffffff30;border-radius:6px;padding:4px 6px;font-size:12.5px}
#iba-dna input[type=checkbox]{width:16px;height:16px;accent-color:#1f9aa8}
#iba-dna .bar{display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:10px}#iba-dna .bar .l{margin-right:auto;color:#9fb3c8;font-size:12.5px}
#iba-dna .msg{white-space:pre-line;font-size:12.5px;color:#c5d0df;background:#0a1426aa;border:1px solid #ffffff1c;border-radius:8px;padding:8px 11px;margin-top:8px}
#iba-dna .pill{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11.5px;font-weight:700;border:1px solid #ffffff30;margin-right:4px}
#iba-dna .coo{background:#a98bff33;border-color:#a98bff;color:#cdbcff}#iba-dna .ip{background:#f2c57833;border-color:#f2c578;color:#f7d79b}
#iba-dna .u{background:#e5737333;border-color:#e57373;color:#ffb0b0}#iba-dna .ok{background:#76d1a033;border-color:#76d1a0;color:#a9efc8}#iba-dna .wait{background:#5cc6c633;border-color:#5cc6c6;color:#8fe3e3}
#iba-dna .muted{color:#9fb3c8}#iba-dna .x{font-size:20px;line-height:1;padding:2px 10px}
#iba-dna .sw{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:12px;border:1px solid #ffffff1f;background:#ffffff08;margin:6px 0 4px}
#iba-dna .sw b{font-size:14.5px}#iba-dna .sw small{display:block;color:#9fb3c8;font-size:12px}
#iba-dna .tg{width:50px;height:27px;border-radius:14px;background:#43546a;position:relative;flex:none;padding:0;border:0}#iba-dna .tg:after{content:'';position:absolute;left:3px;top:3px;width:21px;height:21px;border-radius:50%;background:#fff;transition:left .15s}
#iba-dna .tg.on{background:#1f9aa8}#iba-dna .tg.on:after{left:26px}
#iba-dna .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}#iba-dna .card{border:1px solid #ffffff1f;border-radius:12px;padding:10px 12px;background:#ffffff06}
#iba-dna .card h4{margin:0 0 2px;font-size:14px}#iba-dna .card .f{font:700 11px system-ui;color:#3FB8C8;letter-spacing:.08em}
#iba-dna .undone{opacity:.5;text-decoration:line-through}
#iba-dna .cooback{border:1px solid #a98bff66;border-radius:12px;padding:10px 12px;margin-top:8px;background:#a98bff10}
#iba-dna .dn-sum{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;font-size:12.5px;color:#c5d0df}#iba-dna .dn-full{margin-top:6px}#iba-dna td.n,#iba-dna th.n{text-align:right}#iba-dna .dn-h{font:700 11.5px system-ui;color:#9fb3c8;margin:0 0 3px}#iba-dna .dn-l table{font-size:12px}#iba-dna .dn-l td{padding:4px 6px}
#iba-dna .dn-ok{color:#a9efc8}#iba-dna .dn-rd{color:#8fe3e3}#iba-dna .dn-bad{color:#ffb0b0}` + SF_CSS;
let dlg = null, cooAsk = null, phoneAsk = null;
function moneyRows(list) { return list.map((r) => `<tr><td>${esc(r.po)}</td><td>${esc(vendorOf(r))}</td><td>${esc(siteOf(r))}</td><td>${esc(money(amountOf(r)))}</td><td><span class="pill wait">${esc(r.status)}</span>${r.urgent || typeUrgent(r) ? '<span class="pill u">Urgent</span>' : ''}</td></tr>`).join(''); }
function html() {
  if (!on()) return oldHtml();
  const c = counts(), back = { ok: backApproved(), rej: backRejected() }, dn = dnMain(), groups = ceoGroups();
  let out = `<header><div><h2>Ana · Scan folders</h2><div class="sub">The scan folders move the invoices on by themselves. You only decide at the start (Rina: For SRV / Report + attention).</div></div><button type="button" class="x" data-close aria-label="Close">×</button></header>`;
  out += `<div class="sw"><button type="button" class="tg ${cooOn() ? 'on' : ''}" data-coo aria-pressed="${cooOn()}" aria-label="COO Approval (ESN)"></button><div><b>COO Approval (ESN) · ${cooOn() ? 'On' : 'Off'}</b><small>On = the COO is away and signs by ESN: after the delivery note scan, invoices go to COO Approval. Off = normal paper: they go to In Process. Checked when each delivery note is combined.</small></div></div>`;
  if (cooAsk) out += `<div class="cooback"><b>COO is back.</b> ${cooAsk.length} invoice${cooAsk.length === 1 ? ' is' : 's are'} in COO Approval and not signed yet. Move them to In Process so you can hand over the paper?
    <table><thead><tr><th></th><th>PO</th><th>Vendor</th><th>Site</th><th>Amount</th></tr></thead><tbody>${cooAsk.map((r) => `<tr><td><input type="checkbox" data-cooask="${esc(idOf(r))}" checked></td><td>${esc(r.po)}</td><td>${esc(vendorOf(r))}</td><td>${esc(siteOf(r))}</td><td>${esc(money(amountOf(r)))}</td></tr>`).join('')}</tbody></table>
    <div class="bar"><span class="l">ESN-signed ones are already Approved, so they are not listed.</span><button type="button" data-cookeep>Keep in COO Approval</button><button type="button" class="go" data-coomove>Move ticked to In Process</button></div></div>`;
  // p768 (martin): same kind of switch for the MD
  out += `<div class="sw"><button type="button" class="tg ${phoneOn() ? 'on' : ''}" data-ceophone aria-pressed="${phoneOn()}" aria-label="CEO Approval (phone)"></button><div><b>CEO Approval (phone) · ${phoneOn() ? 'On' : 'Off'}</b><small>On = the MD signs PDFs on his phone: after the COO's ESN nothing is printed, the ESN goes into the invoice PDF and the invoice goes to CEO Approval. Off = normal paper: page 1 with the ESN prints on A4 Color. Keep it Off for now: the PDFs for the MD Approval folder are not made yet.</small></div></div>`;
  { const t = !!(window.ibaCeoTest && window.ibaCeoTest.on()); // p810 (martin): try the MD's in-app approval yourself first
    out += `<div class="sw"><button type="button" class="tg ${t ? 'on' : ''}" data-ceotest aria-pressed="${t}" aria-label="CEO approver: Me (test)"></button><div><b>CEO approver · ${t ? 'Me (test)' : 'MD'}</b><small>Me (test) = invoices that go to CEO Approval from now on are sent to you, and you approve them on your phone or PC the way the MD will (your ESN). Then print them from "MD approved · print page 1" and they go to With Accounts. MD = normal: CEO Approval goes to the MD.</small></div></div>`; }
  if (phoneAsk) out += `<div class="cooback"><b>Back to paper.</b> ${phoneAsk.length} invoice${phoneAsk.length === 1 ? '' : 's'} in CEO Approval ${phoneAsk.length === 1 ? 'has' : 'have'} the COO's ESN only in the PDF. Print page 1 for the paper?
    <table><thead><tr><th></th><th>PO</th><th>Vendor</th><th>Site</th><th>Amount</th></tr></thead><tbody>${phoneAsk.map((r) => `<tr><td><input type="checkbox" data-phoneask="${esc(idOf(r))}" checked></td><td>${esc(r.po)}</td><td>${esc(vendorOf(r))}</td><td>${esc(siteOf(r))}</td><td>${esc(money(amountOf(r)))}</td></tr>`).join('')}</tbody></table>
    <div class="bar"><span class="l"></span><button type="button" data-phonekeep>Do not print</button><button type="button" class="go" data-phoneprint>Print ticked</button></div></div>`;
  if (helperMsg) out += `<div class="sf-note e">${esc(helperMsg)}</div>`;
  out += `<div class="grid">
    <div class="card"><div class="f">03 - INV</div><h4>New invoices</h4><div class="muted" style="font-size:12px">${c.inv.under} Under Review. Matches any of them, renames, moves to DC Files\\INVOICE.</div>${totalsHtml(c.inv.moved + c.inv.left, c.inv.moved, c.inv.left, ['Scanned today', 'Matched', 'Need you'])}${leftHtml(S.inv.left)}${S.inv.err ? `<div class="sf-note e">${esc(S.inv.err)}</div>` : ''}<button type="button" data-rina>Open Rina's list</button></div>
    <div class="card"><div class="f">09 - DN</div><h4>Delivery notes</h4><div class="muted" style="font-size:12px">${c.dn.waiting} waiting (Report / Approved / SRV Done)${c.dn.forSrv ? ' + ' + c.dn.forSrv + ' still For SRV (matched too: the scan marks them SRV Done)' : ''}. Combined, then ${cooOn() ? 'COO Approval' : 'In Process'}.</div>${totalsHtml(c.dn.moved + c.dn.left, c.dn.moved, c.dn.left, ['Scanned today', 'Combined', 'In Manual'])}${dnLeftHtml(S.dn.left)}<div class="msg" data-dna-msg>${esc(msg || 'Watching 09 - DN.')}</div><div data-dna-scans>${scansHtml()}</div></div>
    <div class="card"><div class="f">05 - SRV</div><h4>MD signed</h4><div class="muted" style="font-size:12px">${groups.length} in CEO Approval (summary notes count once). Matched only against CEO Approval, then With Accounts.</div>${totalsHtml(c.srv.moved + c.srv.left, c.srv.moved, c.srv.left, ['Scanned today', 'With Accounts', 'Need you'])}${leftHtml(S.srv.left)}${S.srv.err ? `<div class="sf-note e">${esc(S.srv.err)}</div>` : ''}</div>
  </div>`;
  out += `<div data-dna-full>${fullHtml()}</div>`;
  out += `<div class="bar"><span class="l">Scans are read when the scanner has finished (about 30 seconds). Nothing happens to scans you have not made: the rest simply wait.</span><button type="button" data-check>Check now</button></div>`;
  out += `<h3>Waiting for a delivery note (09 - DN) · ${dn.length}</h3>` + (dn.length ? `<table><thead><tr><th>PO</th><th>Vendor</th><th>Site</th><th>Amount</th><th>Status</th></tr></thead><tbody>${moneyRows(dn.slice(0, 60))}</tbody></table>${dn.length > 60 ? `<p class="muted">… ${dn.length - 60} more</p>` : ''}` : '<p class="muted">None.</p>');
  // p662 (Irwin): what still waits for the MD-signed SRV scan, so a missed scan shows
  const sum = (l) => l.reduce((a, r) => a + (parseFloat(String(amountOf(r) || '').replace(/,/g, '')) || 0), 0);
  out += `<h3>Waiting for the MD-signed SRV (05 - SRV) · ${groups.length}</h3>` + (groups.length ? `<table><thead><tr><th>Scan as</th><th>PO</th><th>Vendor</th><th>Site</th><th>Amount</th></tr></thead><tbody>${groups.slice(0, 80).map((g) => g.note
    ? `<tr><td><span class="pill coo">Multi</span> ${esc(g.note)}</td><td>${esc(g.items.map((r) => r.po).join(', '))}</td><td>${esc(vendorOf(g.items[0]))}</td><td>${esc([...new Set(g.items.map(siteOf))].join(', '))}</td><td>${esc(money(sum(g.items)))} · ${g.items.length} inv.</td></tr>`
    : `<tr><td><span class="pill wait">Scan</span> single</td><td>${esc(g.items[0].po)}</td><td>${esc(vendorOf(g.items[0]))}</td><td>${esc(siteOf(g.items[0]))}</td><td>${esc(money(amountOf(g.items[0])))}</td></tr>`).join('')}</tbody></table>${groups.length > 80 ? `<p class="muted">… ${groups.length - 80} more</p>` : ''}` : '<p class="muted">None.</p>');
  out += `<h3>Back from approval</h3>`;
  out += back.ok.length || back.rej.length ? `<table><thead><tr><th></th><th>PO</th><th>Vendor</th><th>Amount</th><th>What happened</th></tr></thead><tbody>` +
    back.ok.map((r) => `<tr><td><span class="pill ok">✓</span></td><td>${esc(r.po)}</td><td>${esc(vendorOf(r))}</td><td>${esc(money(amountOf(r)))}</td><td>COO approved · ${r.dna.printedAt ? 'page 1 printed ' + esc(clock(r.dna.printedAt)) : 'ESN in the PDF, not printed'} · now CEO Approval <button type="button" class="sm" data-reprint="${esc(idOf(r))}">${r.dna.printedAt ? 'Reprint' : 'Print'} page 1</button></td></tr>`).join('') +
    back.rej.map((r) => `<tr><td><span class="pill u">✕</span></td><td>${esc(r.po)}</td><td>${esc(vendorOf(r))}</td><td>${esc(money(amountOf(r)))}</td><td>Rejected by ${esc(r.last_approver || '')}: ${esc(r.approvalNote || (r.approvalDecision || {}).remarks || '')}. Send it again with A in My invoice tasks.</td></tr>`).join('') + '</tbody></table>'
    : '<p class="muted">Nothing new.</p>';
  const lg = logGet().filter((x) => new Date(x.at).toDateString() === new Date().toDateString());
  out += `<h3>Today's moves · ${lg.length}</h3>` + (lg.length ? `<table><thead><tr><th>Time</th><th>What the bot did</th><th></th></tr></thead><tbody>${lg.map((x) => `<tr class="${x.undone ? 'undone' : ''}"><td class="muted">${esc(clock(x.at).split(' ').slice(2).join(' '))}</td><td>${esc(x.text)}${x.undone ? ' · undone' + (x.back ? ' (back as ' + esc(x.back) + ')' : '') : ''}</td><td>${x.undone ? '' : `<button type="button" class="sm" data-undo="${esc(x.id)}">Undo</button>`}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nothing yet today.</p>');
  return out;
}
function oldHtml() {
  return `<header><div><h2>Ana · Scan folders</h2><div class="sub">Delivery Note Approval</div></div><button type="button" class="x" data-close aria-label="Close">×</button></header>
    <div class="sf-note e">${esc(helperMsg || 'The scan folders run by themselves on the primary office PC with the print helper of patch 660. Open the AI Office there.')}</div>
    <div class="msg" data-dna-msg>${esc(msg || '')}</div><div class="bar"><button type="button" data-check>Check now</button></div>`;
}
function rowById(k) { return allRows().find((r) => idOf(r) === k); }
function paint() { if (!dlg || !dlg.open) return; const top = dlg.scrollTop; dlg.innerHTML = html(); fixHeads(); dlg.scrollTop = top; }
let lastCount = '';
function refreshUi() { paint(); const k = JSON.stringify(backCount()); if (k !== lastCount) { lastCount = k; try { window.dispatchEvent(new Event('iba-dna-count')); } catch (_) {} } }
async function open() {
  if (!isSuper()) return;
  if (!document.getElementById('iba-dna-css')) { const s = document.createElement('style'); s.id = 'iba-dna-css'; s.textContent = CSS; document.head.appendChild(s); }
  await loadCfg(true);
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.id = 'iba-dna'; document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { markSeen(); cooAsk = null; phoneAsk = null; });
    dlg.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.hasAttribute('data-close')) { dlg.close(); return; }
      if (b.hasAttribute('data-dnfull')) { dnFull = !dnFull; paintScans(); if (dnFull) document.querySelector('#iba-dna [data-dna-full]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      if (b.hasAttribute('data-dnurg')) { b.disabled = true; b.textContent = 'Saving…'; try { await makeUrgent(b.getAttribute('data-dnurg')); paintScans(); } catch (err) { b.disabled = false; b.textContent = 'Make urgent'; setMsg('Could not mark it Urgent: ' + (err.message || err)); } return; }
      if (b.hasAttribute('data-dnmandone')) { b.disabled = true; try { await manualDone(b.getAttribute('data-dnmandone'), false); refreshUi(); } catch (err) { b.disabled = false; setMsg('Could not clear it: ' + (err.message || err) + ' (restart the print helper once so it knows this button).'); } return; }
      if (b.hasAttribute('data-dnpdf')) { openDnPdf(b.getAttribute('data-dnpdf')); return; }
      if (b.hasAttribute('data-rina')) { dlg.close(); try { window.ibaOffice?.openRina?.(); } catch (_) {} return; }
      b.disabled = true;
      try {
        if (b.hasAttribute('data-coo')) {
          const now = !cooOn(); await setCoo(now);
          cooAsk = now ? null : cooWaiting(); if (cooAsk && !cooAsk.length) cooAsk = null;
        }
        else if (b.hasAttribute('data-ceophone')) {
          if (!P().isPrimary()) throw new Error('Use the primary office PC for this switch.');
          const now = !phoneOn();
          if (now && !confirm('Switch CEO Approval (phone) On?\n\nCOO-approved invoices will not be printed any more. The PDFs for the MD Approval folder are not made yet, so use this only for a test.')) { b.disabled = false; return; }
          await setPhone(now);
          phoneAsk = now ? null : phoneNoPaper(); if (phoneAsk && !phoneAsk.length) phoneAsk = null;
        }
        else if (b.hasAttribute('data-ceotest')) {
          const now = !(window.ibaCeoTest && window.ibaCeoTest.on());
          if (!window.ibaCeoTest) throw new Error('Reload the page (the approval module is not loaded).');
          if (now && !confirm('CEO approver = Me (test)?\n\nInvoices sent to CEO Approval from now on go to YOU instead of the MD, until you switch back. Invoices already with the MD stay with him.')) { b.disabled = false; return; }
          await window.ibaCeoTest.set(now);
        }
        else if (b.hasAttribute('data-phonekeep')) phoneAsk = null;
        else if (b.hasAttribute('data-phoneprint')) {
          const list = [...dlg.querySelectorAll('[data-phoneask]:checked')].map((x) => rowById(x.dataset.phoneask)).filter(Boolean); let n = 0; const errs = [];
          for (const r of list) { try { await printPhone(r); n++; } catch (e) { errs.push('PO ' + r.po + ': ' + e.message); } }
          phoneAsk = null; setMsg(n + ' printed on A4 Color.' + (errs.length ? ' ' + errs.join(' · ') : ''));
        }
        else if (b.hasAttribute('data-cookeep')) cooAsk = null;
        else if (b.hasAttribute('data-coomove')) {
          const ids = [...dlg.querySelectorAll('[data-cooask]:checked')].map((x) => x.dataset.cooask);
          const res = await moveToInProcess(ids.map(rowById).filter(Boolean));
          cooAsk = null; setMsg(res.n + ' moved to In Process.' + (res.errs.length ? ' ' + res.errs.join(' · ') : ''));
          log(`<b>Ana</b>: COO is back, ${res.n} invoice${res.n === 1 ? '' : 's'} moved from COO Approval to In Process.`);
        }
        else if (b.hasAttribute('data-check')) await tick(true);
        else if (b.dataset.undo) { if (confirm('Undo this move? The scan goes back to its scan folder and the invoice to its old status.')) await undo(b.dataset.undo); }
        else if (b.dataset.reprint) { const res = await reprint([rowById(b.dataset.reprint)].filter(Boolean)); setMsg(res.errors.join(' · ') || 'Reprinted.'); }
      } catch (err) { setMsg(err.message); alert(err.message); }
      paint();
    });
  }
  dlg.innerHTML = html(); fixHeads();
  if (!dlg.open) dlg.showModal();
}

// p757 (martin): Ready to Print "Printed today" lists DNA page 1 prints too, so all of today's ESN pages can be printed again
function printedSince(t) { return allRows().filter((r) => isDna(r) && Number(r.dna.printedAt) >= t && String(r.dna.printedEsn || '').trim() === String(r.esn || '').trim()); }
window.ibaDna = { VERSION, mark, open, count, backCount, markSeen, holdApproved, isDna, reprint, printedSince, rowById, vendorOf, tick, list: draftRows, dnWaits: (r) => on() && dnWaits(r), // p660
  undo, counts, cooOn, setCoo, phoneOn, setPhone, _test: { stampEsn, phoneNoPaper, printPhone, facts, score, assign, freePlace, slipFit, core, dnWaits, ceoGroups } };
// p660: scan folders run the pipeline (My invoice tasks, Rina's list, bot tiles ask here)
window.ibaScanFlow = { on, cooOn, setCoo, counts, line, invHtml, tick, undo, open, log: logGet };
console.info('%cIBA DNA ' + VERSION + ' loaded', 'color:#138A97;font-weight:700');
})();
