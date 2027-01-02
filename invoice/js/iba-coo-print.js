/* ==========================================================================
   js/iba-coo-print.js — 18.0.0 patch 791
   "COO approved · print page 1" (martin 02-Jan-2027): one window that lists every invoice waiting in
   CEO Approval after the COO's ESN, and prints page 1 (with the COO ESN) of the ticked ones on A4 Color.
   Why: with the "CEO Approval (phone)" switch On, Rafi / Ana put the COO ESN into the invoice PDF and
   print nothing (phoneEsn, no phonePrintedAt). This window gets that paper out whenever it is needed.
   The same window opens from the AI Office Pipeline (stage 6 CEO set) and from the Invoice Management
   side menu (Super Admin). It uses the print helper on this PC, like Ready to Print.
   Reads: the office rows when the office is loaded, else window.ibaInvoiceEntriesLoad() (saved copy +
   changes, never a new full read of invoice_entries). Writes per printed invoice: cooPagePrintedAt/By
   (+ phonePrintedAt for no-paper rows) and one history line.
   p810 (martin): second tab "MD approved": invoices the MD (or martin with "CEO approver: Me (test)") approved in
   the app (status Approved, approvalDecision.kind 'ceo'). Print ticked = the COO ESN (if not in the PDF yet) and
   the MD ESN go into the invoice PDF (helper /dna-save keeps the original), page 1 prints with both, and the
   invoice goes to With Accounts (window.ibaAccountsFlow.action mode 'md').
   ========================================================================== */
(function () {
  'use strict';
  const VERSION = '18.0.0-p824';
  const P = () => window.ibaOfficePrint || null;
  const G = (n) => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
  const safe = (v) => String(v || '').replace(/[.#$\[\]\/\\]/g, '_');
  const invDb = () => G('invoiceDb') || window.invoiceDb || null;
  const me = () => { const u = G('currentApprover') || window.currentApprover || {}; return String(u.Name || 'Irwin').trim(); };
  const isSuper = () => { try { const f = G('imIsCurrentUserSuperAdmin'); return !window.ibaTestAs && typeof f === 'function' && !!f(); } catch (_) { return false; } };
  const esnOf = (r) => String(r.esn || '').trim();
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const money = (v) => { const n = num(v); return n == null ? '' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const when = (t) => { if (!t) return ''; const d = new Date(Number(t)); if (!Number.isFinite(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'Asia/Qatar' }) + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Qatar' }); };

  function poInfo(r) {
    let p = null; try { const all = G('allPOData'); p = (all && all[r.po]) || null; } catch (_) {}
    const ok = (v) => { const s = String(v == null ? '' : v).trim(); return s && !/^(undefined|null|nan)$/i.test(s) ? s : ''; };
    return { vendor: ok(p && (p['Supplier Name'] || p['Supplier'])) || ok(r.vendorName || r.vendor_name || r.vendor || r.supplierName),
             site: ok(p && p['Project ID']) || ok(r.site || r.site_name || r.siteName) };
  }
  function cooName(v) { const p = P(); return !!(p && p.isCooName && p.isCooName(v)); }
  // a COO approval: Rafi's COO route (officeEsnHandoff to CEO Approval), the phone route (phoneEsn), Ana's DN route
  // (decision kind coo) or the approval decision / last approver is the COO
  function cooApproved(r) {
    const esn = esnOf(r); if (!esn) return false;
    if (r.phoneEsn && String(r.phoneEsn).trim() === esn) return true;
    if (r.officeEsnHandoff && r.officeEsnHandoff.esn === esn && r.officeEsnHandoff.to === 'CEO Approval') return true;
    const d = r.approvalDecision || {};
    if (d.kind === 'coo') return true;
    if (d.kind === 'ceo') return false;
    return [d.name, d.nameShort, r.last_approver].filter(Boolean).some(cooName);
  }
  const noPaper = (r) => !!(r.phoneEsn && String(r.phoneEsn).trim() === esnOf(r));
  function printedAt(r) {
    const esn = esnOf(r);
    const t = Math.max(Number(r.cooPagePrintedEsn === esn && r.cooPagePrintedAt) || 0, Number(r.phonePrintedAt) || 0,
      Number(r.dna && String(r.dna.printedEsn || '').trim() === esn && r.dna.printedAt) || 0);
    if (t) return t;
    if (!noPaper(r)) return Number((r.officeEsnHandoff || {}).at) || -1; // paper route: Rafi / Ana printed it when it moved on
    return 0;
  }
  // p810: approved by the MD in the app, waiting for page 1 + With Accounts
  function mdApproved(r) { return !!r && norm(r.status) === 'approved' && (r.approvalDecision || {}).kind === 'ceo' && !!esnOf(r); }
  function cooEsnOf(r) { const h = r.officeEsnHandoff || {}; return String(r.phoneEsn || (h.to === 'CEO Approval' && h.esn) || r.cooPagePrintedEsn || (r.dna && r.dna.printedEsn) || '').trim(); }
  let mode = 'coo';
  function list(all, m) {
    if ((m || mode) === 'md') return (all || []).filter(mdApproved).map((r) => Object.assign({}, r, { __printed: 0 }))
      .sort((a, b) => poInfo(a).vendor.localeCompare(poInfo(b).vendor, 'en', { sensitivity: 'base' }) || String(a.po).localeCompare(String(b.po), 'en', { numeric: true }));
    return (all || []).filter((r) => r && norm(r.status) === 'ceo approval' && cooApproved(r))
      .map((r) => Object.assign({}, r, { __printed: printedAt(r) }))
      // p804 (martin): vendor A-Z (then PO), not printed first; pages print in this order
      .sort((a, b) => (!!a.__printed - !!b.__printed) || poInfo(a).vendor.localeCompare(poInfo(b).vendor, 'en', { sensitivity: 'base' }) || String(a.po).localeCompare(String(b.po), 'en', { numeric: true }));
  }
  function flatten(data) { const out = []; Object.keys(data || {}).forEach((po) => { const g = data[po]; if (g && typeof g === 'object') Object.keys(g).forEach((key) => { const v = g[key]; if (v && typeof v === 'object') out.push(Object.assign({}, v, { po, key })); }); }); return out; }
  async function loadRows(fresh) {
    if (!fresh) { try { const o = window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows(); if (o && o.length) return o; } catch (_) {} }
    if (typeof window.ibaInvoiceEntriesLoad !== 'function') throw new Error('The invoice list is not available on this page.');
    const r = await window.ibaInvoiceEntriesLoad(); return flatten(r && r.data);
  }
  // count for the Pipeline button (office rows only, no read)
  function count(rows) { try { return list(rows || (window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows()) || []).filter((r) => !r.__printed).length; } catch (_) { return 0; } }

  // ------------------------------------------------------------------ printing (print helper on this PC)
  let queue = null;
  async function queueRow(r) {
    try { if (!queue) queue = await P().loadQueue(15 * 60000); } catch (_) { queue = {}; }
    const id = Object.keys(queue || {}).find((k) => { const q = queue[k] || {}; return q.po === r.po && q.key === r.key && q.esn === esnOf(r); });
    return id ? queue[id] : null;
  }
  async function findFile(r, q) {
    const f = r.phoneEsnFile || (r.dna && r.dna.file) || (q && q.file) || '';
    if (f) return f;
    const j = await P().findPdf({ invName: r.invName, site: poInfo(r).site, po: r.po, invEntryID: r.invEntryID });
    if (j.found && j.how === 'exact') return j.found;
    throw new Error(j.found ? 'only a similar PDF name was found (' + j.found + ')' : (j.problem || 'invoice PDF not found in DC Files\\INVOICE'));
  }
  // p810: MD approved -> COO + MD ESN into the PDF, page 1 on paper, then With Accounts
  const RIGHT = ['RB', 'RM', 'RT'];
  async function printMdRow(r) {
    const p = P(), esn = esnOf(r), coo = cooEsnOf(r);
    try { if (!queue) queue = await p.loadQueue(15 * 60000); } catch (_) { queue = {}; }
    const qc = Object.values(queue || {}).find((q) => q && q.po === r.po && q.key === r.key && (!coo || q.esn === coo)) || null;
    const cooPlace = (qc && qc.place) || 'RB', mdPlace = RIGHT[RIGHT.indexOf(cooPlace) + 1] || (cooPlace === 'RB' ? 'RM' : 'RT');
    const file = await findFile(r, qc);
    const raw = await p.helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
    const L = await p.pdfLib(), has = async (bytes, e) => String((await L.PDFDocument.load(bytes, { ignoreEncryption: true })).getKeywords() || '').split(/\s+/).includes('IBA-DNA-ESN:' + safe(e));
    let out = raw;
    if (coo && !(await has(out, coo))) out = await p.stampPage1(out, { po: r.po, key: r.key, esn: coo }, cooPlace, { whole: true, keyword: 'IBA-DNA-ESN:' + safe(coo) });
    if (!(await has(out, esn))) out = await p.stampPage1(out, { po: r.po, key: r.key, esn, approver: r.last_approver || '' }, mdPlace, { whole: true, keyword: 'IBA-DNA-ESN:' + safe(esn) });
    if (out !== raw) {
      if (!p.isPrimary()) throw new Error('use the primary office PC (the PDF is saved back to DC Files)');
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))].map((b) => b.toString(16).padStart(2, '0')).join('');
      await p.helper('/dna-save?file=' + encodeURIComponent(file) + '&sha256=' + sha, { method: 'POST', body: out, headers: { 'Content-Type': 'application/pdf' }, timeout: 120000 });
    }
    const src = await L.PDFDocument.load(out, { ignoreEncryption: true }), one = await L.PDFDocument.create(); const [pg] = await one.copyPages(src, [0]); one.addPage(pg);
    const body = await p.fitA4(await one.save());
    const job = ('md_' + r.po + '_' + r.key + '_' + esn).replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 120);
    const res = await p.helper('/print?job=' + encodeURIComponent(job), { method: 'POST', body, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
    const at = Date.now(), up = { mdPagePrintedAt: at, mdPagePrintedBy: me(), mdPagePrintedEsn: esn, mdEsnFile: file };
    await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update(up);
    try { await window.logInvoiceHistory?.(r.po, r.key, 'Approved', 'Page 1 with the MD ESN ' + esn + (coo ? ' and COO ESN ' + coo : '') + ' printed on ' + (p.PRINTER || 'A4 Color') + (res && res.queue ? ' (' + res.queue + ')' : '') + ', both saved in the invoice PDF, by ' + me()); } catch (_) {}
    const F = window.ibaAccountsFlow;
    if (!F || !F.action) throw new Error('printed, but SRV Releases / With Accounts is not loaded: move it to With Accounts by hand');
    try { await F.action({ originalPO: r.po, originalKey: r.key, po: r.po, key: r.key }, 'md'); }
    catch (e) { throw new Error('printed, but not moved to With Accounts (' + (e.message || e) + ')'); }
    Object.assign(r, up, { __printed: at, __moved: true });
  }
  async function printRow(r) {
    if (mode === 'md') return printMdRow(r);
    const p = P(), esn = esnOf(r), q = await queueRow(r);
    const file = await findFile(r, q);
    const raw = await p.helper('/pdf?kind=inv&file=' + encodeURIComponent(file), { bytes: true, timeout: 60000 });
    const L = await p.pdfLib(), src = await L.PDFDocument.load(raw, { ignoreEncryption: true });
    const has = String(src.getKeywords() || '').split(/\s+/).includes('IBA-DNA-ESN:' + safe(esn));
    let page1;
    if (has) { const one = await L.PDFDocument.create(); const [pg] = await one.copyPages(src, [0]); one.addPage(pg); page1 = await one.save(); } // the ESN is already on page 1 (phone route / Ana's DN page)
    else page1 = await p.stampPage1(raw, { po: r.po, key: r.key, esn, approver: r.last_approver || (r.approvalDecision || {}).name || '' }, (q && q.place) || 'RB'); // paper route: the ESN was only on the paper, stamp it again in the same place
    const body = await p.fitA4(page1);
    const job = ('coo_' + r.po + '_' + r.key + '_' + esn).replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 120);
    const res = await p.helper('/print?job=' + encodeURIComponent(job) + (r.__printed ? '&again=1' : ''), { method: 'POST', body, headers: { 'Content-Type': 'application/pdf' }, timeout: 90000 });
    const at = Date.now(), up = { cooPagePrintedAt: at, cooPagePrintedBy: me(), cooPagePrintedEsn: esn };
    if (noPaper(r) && !r.phonePrintedAt) up.phonePrintedAt = at;
    await invDb().ref('invoice_entries/' + r.po + '/' + r.key).update(up);
    Object.assign(r, up, { __printed: at });
    try { const o = window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows(); const x = o && o.find((y) => y.po === r.po && y.key === r.key); if (x) Object.assign(x, up); } catch (_) {}
    try { await window.logInvoiceHistory?.(r.po, r.key, r.status || 'CEO Approval', 'Page 1 with the COO ESN ' + esn + ' printed on ' + (p.PRINTER || 'A4 Color') + ' (COO approved list' + (res && res.queue ? ', ' + res.queue : '') + ') by ' + me()); } catch (_) {}
  }

  // ------------------------------------------------------------------ window
  let host = null, rowsNow = [], pick = {}, show = 'wait', busy = '', msg = '', helperTxt = '';
  const CSS = `
  .iba-coop{position:fixed;inset:0;z-index:2147482600;display:flex;align-items:center;justify-content:center;background:rgba(6,10,16,.38);font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
  .iba-coop .w{width:min(1180px,96vw);max-height:90vh;display:flex;flex-direction:column;background:rgba(19,27,38,.96);color:#E8EEF5;border:1px solid #33445A;border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .iba-coop header{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid #2A3A4E}
  .iba-coop header b{font-size:17px}.iba-coop header small{color:#9FB0C3}.iba-coop header .x{margin-left:auto}
  .iba-coop .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 18px;border-bottom:1px solid #2A3A4E}
  .iba-coop .bar .sp{flex:1}
  .iba-coop button{font:inherit;border:1px solid #3A4C63;background:#1E2A3A;color:#E8EEF5;border-radius:9px;padding:6px 12px;cursor:pointer}
  .iba-coop button:hover:not(:disabled){border-color:#3FD1C1}.iba-coop button:disabled{opacity:.5;cursor:default}
  .iba-coop button.on{background:#123C3A;border-color:#3FD1C1;color:#BFF5EE}
  .iba-coop button.go{background:#168C7E;border-color:#1FB3A2;color:#fff;font-weight:700}
  .iba-coop .hp{padding:0 18px 8px;color:#9FB0C3;font-size:12.5px}.iba-coop .hp.bad{color:#FFB4A8}
  .iba-coop .msg{padding:8px 18px;color:#BFF5EE}.iba-coop .msg.bad{color:#FFB4A8}
  .iba-coop .tb{overflow:auto;padding:0 18px 16px}
  .iba-coop table{width:100%;border-collapse:collapse}
  .iba-coop th{position:sticky;top:0;background:#17202D;text-align:left;font-weight:600;color:#9FB0C3;padding:8px 6px;border-bottom:1px solid #33445A}
  .iba-coop td{padding:7px 6px;border-bottom:1px solid #243244;vertical-align:middle}
  .iba-coop tbody tr:hover td{background:rgba(63,209,193,.07)}
  .iba-coop .tag{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600;background:#4A2A18;color:#FFC58A}
  .iba-coop .tag.ok{background:#173A2A;color:#8FE3B0}
  .iba-coop .empty{padding:28px;text-align:center;color:#9FB0C3}
  .iba-coop input[type=checkbox]{width:17px;height:17px;accent-color:#3FD1C1}`;
  function shown() { return mode === 'md' ? rowsNow.filter((r) => !r.__moved) : show === 'all' ? rowsNow : rowsNow.filter((r) => !r.__printed); }
  const kid = (r) => r.po + '/' + r.key;
  const ticked = (r) => pick[kid(r)] != null ? pick[kid(r)] : !r.__printed;
  function paint() {
    if (!host) return;
    const L = shown(), wait = rowsNow.filter((r) => !r.__printed).length, n = L.filter(ticked).length, all = L.length && L.every(ticked);
    const tabs = `<button type="button" data-cp-mode="coo" class="${mode === 'coo' ? 'on' : ''}">COO approved</button><button type="button" data-cp-mode="md" class="${mode === 'md' ? 'on' : ''}">MD approved</button><span style="width:14px"></span>`;
    host.querySelector('.bar').innerHTML = tabs + (mode === 'md' ? '<span class="sp"></span>' : `<button type="button" data-cp-show="wait" class="${show === 'wait' ? 'on' : ''}">Not printed (${wait})</button><button type="button" data-cp-show="all" class="${show === 'all' ? 'on' : ''}">All COO approved (${rowsNow.length})</button><span class="sp"></span>`)
      + `<button type="button" data-cp="reload" ${busy ? 'disabled' : ''}>Refresh</button>${L.length ? `<button type="button" data-cp="tickall" ${busy ? 'disabled' : ''}>${all ? 'Untick all' : 'Tick all'}</button>` : ''}<button type="button" class="go" data-cp="print" ${busy || !n ? 'disabled' : ''}>${busy ? esc(busy) : `Print page 1 (${n})`}</button>`;
    const hp = host.querySelector('.hp'); hp.textContent = helperTxt; hp.className = 'hp' + (/not|needs|older/i.test(helperTxt) ? ' bad' : '');
    const m = host.querySelector('.msg'); m.innerHTML = msg; m.className = 'msg' + (/not printed|failed|could not/i.test(msg) ? ' bad' : ''); m.hidden = !msg;
    host.querySelector('.tb').innerHTML = L.length ? '<table><thead><tr><th></th><th>PO</th><th>Invoice</th><th>Vendor</th><th>Site</th><th style="text-align:right">Amount</th>' + (mode === 'md' ? '<th>MD ESN</th><th>COO ESN</th><th>Approved</th><th>Page 1</th>' : '<th>COO ESN</th><th>In CEO Approval</th><th>Page 1</th>') + '</tr></thead><tbody>' + L.map((r) => { const i = poInfo(r), t = r.__printed;
      return `<tr data-k="${esc(kid(r))}"><td><input type="checkbox" data-cp-tick ${ticked(r) ? 'checked' : ''} ${busy ? 'disabled' : ''} aria-label="Print PO ${esc(r.po)}"></td><td><b>${esc(r.po)}</b></td><td>${esc(r.invNumber || '')}</td><td>${esc(i.vendor)}</td><td>${esc(i.site)}</td><td style="text-align:right">${esc(money(r.amountPaid != null && String(r.amountPaid).trim() !== '' ? r.amountPaid : r.invValue))}</td><td>${esc(esnOf(r))}</td>${mode === 'md' ? `<td>${esc(cooEsnOf(r) || '—')}</td>` : ''}<td>${esc(when(r.statusChangedAt))}</td><td>${mode === 'md' ? (r.__moved ? '<span class="tag ok">Printed · With Accounts</span>' : '<span class="tag">Not printed</span>') : t ? `<span class="tag ok">Printed${t > 0 ? ' ' + esc(when(t)) : ''}</span>` : '<span class="tag">Not printed</span>'}</td></tr>`; }).join('') + '</tbody></table>'
      : mode === 'md' ? '<div class="empty">Nothing approved by the MD is waiting for page 1.</div>' : `<div class="empty">${show === 'wait' ? 'Every COO approved invoice in CEO Approval has its page 1 printed.' : 'No COO approved invoices in CEO Approval.'}</div>`;
  }
  async function helperCheck() {
    try { const h = await P().checkHelper(); helperTxt = h && h.ok ? (h.printerFound === false ? 'Print helper connected, but printer ' + (h.printer || 'A4 Color') + ' is not found on this PC.' : 'Print helper connected · printer ' + (h.printer || 'A4 Color') + (h.printerStatus ? ' · Windows says ' + h.printerStatus : ' · ready'))
      : 'Print helper not running on this PC. Print from the office PC, or set the helper up in Ready to Print.'; }
    catch (_) { helperTxt = 'Print helper not running on this PC. Print from the office PC, or set the helper up in Ready to Print.'; }
    paint();
  }
  async function reload(fresh) {
    busy = 'Reading…'; paint();
    try { rowsNow = list(await loadRows(fresh || mode === 'md')); queue = null; msg = ''; } catch (e) { msg = 'The list could not be read: ' + esc(e.message || e); }
    busy = ''; paint();
  }
  async function printTicked() {
    const L = shown().filter(ticked); if (!L.length || busy) return;
    if (mode === 'md' ? !confirm('Print page 1 with the MD ESN (and the COO ESN) for ' + L.length + ' invoice' + (L.length === 1 ? '' : 's') + ' on ' + (P().PRINTER || 'A4 Color') + '?\n\nBoth ESNs are saved in the invoice PDF too. Each printed invoice then goes to With Accounts.') :
        !confirm('Print page 1 with the COO ESN for ' + L.length + ' invoice' + (L.length === 1 ? '' : 's') + ' on ' + (P().PRINTER || 'A4 Color') + '? They print one by one, in the order shown.')) return;
    let ok = 0; const bad = [];
    for (const [i, r] of L.entries()) {
      busy = 'Printing ' + (i + 1) + ' of ' + L.length + '…'; paint();
      try { await printRow(r); ok++; delete pick[kid(r)]; } catch (e) { bad.push('PO ' + r.po + ': ' + (e.message || e)); }
    }
    busy = ''; msg = `Printed page 1 for ${ok} of ${L.length} invoice${L.length === 1 ? '' : 's'}${mode === 'md' ? ' and moved ' + (ok === 1 ? 'it' : 'them') + ' to With Accounts' : ''}.` + (bad.length ? ' Problems: ' + esc(bad.join(' · ')) : '');
    if (mode === 'md') { try { window.ibaOffice?.dna?.log?.(`<b>Rafi</b> printed page 1 of ${ok} MD approved invoice${ok === 1 ? '' : 's'}, now With Accounts.`); } catch (_) {} paint(); return; }
    try { window.ibaOffice?.dna?.log?.(`<b>Rafi</b> printed page 1 of ${ok} COO approved invoice${ok === 1 ? '' : 's'} (CEO Approval).`); window.ibaOffice?.dna?.paintSum?.(); } catch (_) {}
    paint();
  }
  function close() { if (host) { host.remove(); host = null; } document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && host && !busy) { e.stopPropagation(); close(); } }
  const TITLES = { coo: ['COO approved · print page 1', "Invoices in CEO Approval after the COO's ESN. Print page 1 with the ESN for the MD's paper, also when the ESN only went into the PDF (CEO Approval on phone)."],
    md: ['MD approved · print page 1', 'Invoices the MD approved in the app. Print ticked = his ESN (and the COO ESN) go on page 1 and into the invoice PDF, page 1 prints, and the invoice goes to With Accounts.'] };
  function title() { const h = host && host.querySelector('header'); if (!h) return; h.querySelector('b').textContent = TITLES[mode][0]; h.querySelector('small').textContent = TITLES[mode][1]; }
  async function open(opts) {
    mode = opts && opts.mode === 'md' ? 'md' : 'coo';
    if (!isSuper()) { alert('COO approved printing is for the Super Admin.'); return; }
    if (!P()) { alert('The print module is not loaded on this page.'); return; }
    if (!document.getElementById('iba-coop-css')) { const s = document.createElement('style'); s.id = 'iba-coop-css'; s.textContent = CSS; document.head.appendChild(s); }
    close(); pick = {}; show = 'wait'; msg = ''; helperTxt = 'Checking the print helper…';
    host = document.createElement('div'); host.className = 'iba-coop'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'COO approved · print page 1');
    host.innerHTML = '<div class="w"><header><div><b>COO approved · print page 1</b><br><small>Invoices in CEO Approval after the COO\'s ESN. Print page 1 with the ESN for the MD\'s paper, also when the ESN only went into the PDF (CEO Approval on phone).</small></div><button type="button" class="x" data-cp="close" aria-label="Close">✕</button></header><div class="bar"></div><div class="hp"></div><div class="msg" hidden></div><div class="tb"></div></div>';
    document.body.appendChild(host); document.addEventListener('keydown', onKey, true);
    host.addEventListener('click', (e) => {
      if (e.target === host && !busy) return close();
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.cpShow) { show = b.dataset.cpShow; return paint(); }
      if (b.dataset.cpMode && !busy) { mode = b.dataset.cpMode; pick = {}; msg = ''; title(); return reload(false); }
      const a = b.dataset.cp;
      if (a === 'close') { if (!busy) close(); return; }
      if (a === 'reload') return reload(true);
      if (a === 'tickall') { const L = shown(), all = L.every(ticked); L.forEach((r) => { pick[kid(r)] = !all; }); return paint(); }
      if (a === 'print') return printTicked();
    });
    host.addEventListener('change', (e) => { const c = e.target.closest('[data-cp-tick]'); if (!c) return; const tr = c.closest('tr'); pick[tr.dataset.k] = c.checked; paint(); });
    title(); paint(); helperCheck(); await reload(false);
  }

  // ------------------------------------------------------------------ Invoice Management side menu (Super Admin)
  function navTick() {
    const li = document.querySelector('.im-nav-coo-print'); if (!li) return;
    const on = isSuper(); if (li.hidden === on) li.hidden = !on;
    // p824 (martin): the CEO approver test switch here too, so it can be turned on and off without the AI Office
    const t = document.querySelector('.im-nav-ceo-test'); if (!t) return;
    if (t.hidden === on) t.hidden = !on;
    const lb = t.querySelector('[data-ceo-test-label]'), txt = 'CEO approver: ' + (window.ibaCeoTest?.on?.() ? 'Me (test)' : 'MD'); if (lb && lb.textContent !== txt) lb.textContent = txt;
  }
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('[data-iba-ceo-test]'); if (!a) return; e.preventDefault(); e.stopPropagation();
    const T = window.ibaCeoTest; if (!T || !isSuper()) return; const to = !T.on();
    if (!window.confirm(to ? 'CEO approver: Me (test)?\n\nYou count as the COO and the CEO. New CEO Approval invoices come to you instead of the MD.' : 'CEO approver: MD?\n\nOnly the real COO and MD count again. New CEO Approval invoices go to the MD.')) return;
    try { await T.set(to); } catch (err) { window.alert('Could not change it: ' + ((err && err.message) || err)); }
    navTick();
  }, true);
  window.addEventListener('iba:ceo-approver', () => navTick());
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('[data-iba-coo-print]'); if (!a) return; e.preventDefault(); e.stopPropagation(); open(); }, true);
  setInterval(navTick, 4000); setTimeout(navTick, 800);

  window.ibaCooPrint = { VERSION, open, count, list, mdCount: (rows) => { try { return (rows || (window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows()) || []).filter(mdApproved).length; } catch (_) { return 0; } }, _test: { cooApproved, printedAt, printRow, mdApproved, cooEsnOf, setMode: (m) => { mode = m; } } };
})();
