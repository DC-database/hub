/* ==========================================================================
   js/iba-office-info.js — 18.0.0 patch 163 (martin picked sample A "Folders on the desk")
   The info robot's own search window. Click the big robot in the hall: a window opens in the
   middle of the office (over the 3D view, not in the side panel) with the robot head and a
   search box. Type a vendor, PO, invoice no. or site and press Search: the robot looks
   through the cabinets (short animation, the 3D robot spins), then lays ONE folder per
   department where it was found:
     Not paid yet:   Reception (new entries) · QS / Site (For SRV, Report, On hold...) ·
                     Management (CEO Approval, In Process) · IRWIN (your desk)
     Accounts:       With Accounts / Paid, last 3 months only; "Older records" shows the rest.
   Click a folder = its invoices. Each row: INV / SRV / LPO (PDF preview on the right with Print,
   js/iba-1800-pdfpanel.js), Remind / Do this now (a request card with a sound on that
   person's screen, js/iba-asks.js), Open (Invoice Records with that PO).
   Data = the office's saved invoice copy (window.ibaInvoiceEntriesLoad, no new reads). The
   only extra read is your own sent requests (iba_asks_sent/{you}, chat database, a few KB).
   Guests use the same folder presentation for their own tasks and permitted tracking results.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaOfficeInfo) return;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const D = () => window.ibaOfficeData || null;
const DAY = 864e5, ACC_DAYS = 92;
const DEPTS = [
  { id: 'rec', name: 'Reception', sub: 'New entries', col: '#9FD7E0', grp: 'open' },
  { id: 'qs', name: 'QS / Site', sub: 'For SRV · Report · On hold', col: '#F3D48F', grp: 'open' },
  { id: 'mgmt', name: 'Management', sub: 'CEO Approval · In Process', col: '#F2B8A0', grp: 'open' },
  { id: 'me', name: 'IRWIN', sub: 'Your desk · For Approval', col: '#C9B6FF', grp: 'open' },
  { id: 'acc', name: 'Accounts', sub: 'With Accounts · Paid', col: '#A8E6C4', grp: 'done' },
];
const ACC_ST = /^(with accounts|paid|epicore close|epicor closed)$/i;
const SKIP_ST = /^(cancelled|canceled|closed|original po|retention)$/i;
const MGMT_ST = /^(ceo approval|in process)$/i;
const ME_ST = /^(under review|for approval)$/i;

const CSS = `
#iba-oinfo{position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(5,8,14,.28)}
#iba-oinfo[hidden]{display:none}
#iba-oinfo .oi-win{width:min(1060px,100%);max-height:min(720px,100%);display:flex;flex-direction:column;background:rgba(22,28,44,.93);color:#EEF2FA;border:1px solid rgba(255,255,255,.14);border-radius:18px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.55);font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;animation:oiIn .22s ease-out both}
@keyframes oiIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
#iba-oinfo .oi-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.12);background:linear-gradient(180deg,rgba(224,176,79,.14),transparent)}
#iba-oinfo .oi-bot{width:46px;height:46px;border-radius:50%;background:#F5F5F7;display:grid;place-items:center;flex:none;box-shadow:0 0 0 3px rgba(224,176,79,.55)}
#iba-oinfo .oi-bot i{width:31px;height:21px;border-radius:7px;background:#131826;display:flex;align-items:center;justify-content:center;gap:5px}
#iba-oinfo .oi-bot i b{width:6px;height:6px;border-radius:50%;background:#E0B04F}
#iba-oinfo .oi-bot.look i b{animation:oiLook 1s ease-in-out infinite}
@keyframes oiLook{0%,100%{transform:translateX(-2px)}50%{transform:translateX(2px)}}
#iba-oinfo .oi-t{flex:1;min-width:0}
#iba-oinfo .oi-t b{display:block;font:700 16px "Space Grotesk",Inter,sans-serif}
#iba-oinfo .oi-t span{color:#9DA8BD;font-size:12px}
#iba-oinfo .oi-x{border:1px solid rgba(255,255,255,.16);background:none;color:#EEF2FA;width:32px;height:32px;border-radius:9px;cursor:pointer;font-size:15px}
#iba-oinfo form{display:flex;gap:8px;padding:12px 14px 6px}
#iba-oinfo form input{flex:1;min-width:0;background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);color:#EEF2FA;border-radius:11px;padding:10px 12px;font:600 14px Inter,sans-serif;outline:none}
#iba-oinfo form input:focus{border-color:#E0B04F}
#iba-oinfo .oi-clear{border:1px solid rgba(255,255,255,.18);border-radius:11px;background:rgba(255,255,255,.06);color:#EEF2FA;font:800 13px Inter,sans-serif;padding:0 14px;cursor:pointer}
#iba-oinfo .oi-scope{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
#iba-oinfo .oi-scope button{padding:8px 12px;border:1px solid rgba(120,202,207,.5);border-radius:9px;background:#20343d;color:#eff8fa;cursor:pointer}
#iba-oinfo .oi-material{list-style:none;padding:0;margin:10px 0}
#iba-oinfo .oi-material li{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.15)}
#iba-oinfo .oi-go{border:0;border-radius:11px;background:#E0B04F;color:#1B2030;font:800 13px Inter,sans-serif;padding:0 18px;cursor:pointer}
#iba-oinfo .oi-status{padding:2px 14px 10px;color:#9DA8BD;font-size:12.5px;min-height:20px}
#iba-oinfo .oi-vend{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px}
#iba-oinfo .oi-vend:empty{display:none}
#iba-oinfo .oi-vend button{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#EEF2FA;border-radius:999px;padding:4px 11px;font:700 12px Inter,sans-serif;cursor:pointer}
#iba-oinfo .oi-vend button.on{background:#E0B04F;color:#1B2030;border-color:#E0B04F}
#iba-oinfo .oi-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr);border-top:1px solid rgba(255,255,255,.12)}
#iba-oinfo .oi-left{padding:14px;min-width:0;display:flex;flex-direction:column;gap:12px;overflow:auto}
#iba-oinfo .oi-empty{margin:auto;color:#9DA8BD;text-align:center;max-width:42ch;font-size:13px;padding:30px 0}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold{all:unset;cursor:pointer;position:relative;border-radius:4px 12px 12px 12px;padding:24px 11px 11px;min-height:92px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;color:#1B2030;transform-origin:bottom;animation:oiDrop .45s cubic-bezier(.2,1.4,.4,1) both;box-shadow:0 6px 16px rgba(0,0,0,.3)}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold::before{content:"";position:absolute;top:-8px;left:0;width:46%;height:12px;border-radius:6px 6px 0 0;background:inherit;filter:brightness(.88)}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold b{font:800 14px Inter,sans-serif}
#iba-oinfo .oi-fold small{font-size:11.5px;opacity:.82}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold .n{position:absolute;top:8px;right:9px;font:800 12px Inter,sans-serif;background:rgba(0,0,0,.18);border-radius:10px;padding:1px 8px}
#iba-oinfo .oi-open-folder{display:grid;grid-template-columns:minmax(125px,185px) minmax(0,1fr);gap:16px;align-items:start}
#iba-oinfo .oi-open-folder .oi-lst{min-width:0;animation:oiIn .25s ease-out both}
#iba-oinfo .oi-folder-back{display:block;margin:0 0 16px;padding:6px 10px;border:1px solid #567686;border-radius:8px;background:#20343d;color:#eff8fa;cursor:pointer}
#iba-oinfo .oi-folder-selected{cursor:default;min-height:65px}
@media(max-width:620px){
  #iba-oinfo .oi-open-folder{grid-template-columns:minmax(0,1fr)}
  #iba-oinfo .oi-folder-selected{max-width:220px}
}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold:focus-visible{outline:3px solid #E0B04F;outline-offset:2px}
@keyframes oiDrop{from{opacity:0;transform:translateY(-22px) rotate(-6deg)}to{opacity:1;transform:none}}
#iba-oinfo .oi-grp{font:800 11px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#9DA8BD;display:flex;justify-content:space-between;gap:8px;align-items:center}
#iba-oinfo .oi-older{border:1px dashed rgba(255,255,255,.22);background:none;color:#C7CFDD;border-radius:9px;padding:5px 10px;cursor:pointer;font:700 12px Inter,sans-serif;text-transform:none;letter-spacing:0}
#iba-oinfo .oi-none{color:#7F8AA0;font-size:12.5px;padding:2px 0 4px}
#iba-oinfo .oi-list{display:flex;flex-direction:column;gap:6px}
#iba-oinfo .oi-lh{display:flex;justify-content:space-between;align-items:center;gap:8px;font:800 12px Inter,sans-serif;color:#E0B04F;margin-top:2px}
#iba-oinfo .oi-lh input{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);color:#EEF2FA;border-radius:8px;padding:5px 9px;font:600 12px Inter,sans-serif;width:200px;max-width:50%}
#iba-oinfo .oi-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px}
#iba-oinfo .oi-row .l{min-width:0}
#iba-oinfo .oi-row .l b{font-size:13px}
#iba-oinfo .oi-row .l small{display:block;color:#9DA8BD;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-oinfo .oi-pill{display:inline-block;font:700 10.5px Inter,sans-serif;padding:1px 7px;border-radius:9px;background:rgba(255,255,255,.1);margin-left:6px}
#iba-oinfo .oi-ask{display:inline-block;font:700 10.5px Inter,sans-serif;padding:1px 7px;border-radius:9px;margin-left:6px;background:rgba(224,176,79,.2);color:#F3D48F}
#iba-oinfo .oi-ask.yes{background:rgba(63,184,200,.2);color:#9FE8F0}
#iba-oinfo .oi-ask.done{background:rgba(76,195,138,.2);color:#A8E6C4}
#iba-oinfo .oi-acts{display:flex;gap:5px;flex-wrap:wrap;justify-content:flex-end}
#iba-oinfo .oi-acts button{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#EEF2FA;border-radius:8px;padding:4px 9px;font:700 11.5px Inter,sans-serif;cursor:pointer}
#iba-oinfo .oi-acts button:disabled{opacity:.35;cursor:default}
#iba-oinfo .oi-acts .pdf{border-color:rgba(63,184,200,.6);color:#9FE8F0}
#iba-oinfo .oi-acts .ask{border-color:rgba(224,176,79,.6);color:#F3D48F}
#iba-oinfo .oi-acts .now{border-color:rgba(229,72,77,.7);color:#FFB3B5}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-scan{display:grid;grid-template-columns:repeat(auto-fit,minmax(65px,1fr));gap:12px 8px;padding:14px 2px 5px}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-cab{min-height:47px;position:relative;display:grid;place-items:end center;padding:5px;border-radius:3px 8px 8px 8px;background:var(--oi-scan-color,#afc3d2);color:#122135;font:800 10px Inter,sans-serif;opacity:.42;transition:opacity .2s}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-cab::before{content:"";position:absolute;top:-5px;left:0;width:40%;height:7px;border-radius:3px 4px 0 0;background:inherit;filter:brightness(.89)}
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-cab.hot{animation:oiShake .35s ease-in-out 2;opacity:1;box-shadow:0 0 13px #93edff6b}
@keyframes oiShake{25%{transform:translateX(-2px)}75%{transform:translateX(2px)}}
#iba-oinfo .oi-form{display:flex;flex-direction:column;gap:8px;background:rgba(224,176,79,.08);border:1px solid rgba(224,176,79,.4);border-radius:10px;padding:10px;margin:2px 0 4px}
#iba-oinfo .oi-form textarea{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);color:#EEF2FA;border-radius:8px;padding:7px 9px;font:13px Inter,sans-serif;min-height:52px;resize:vertical}
#iba-oinfo .oi-form .r{display:flex;gap:6px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
#iba-oinfo .oi-form .r span{flex:1;color:#C7CFDD;font-size:12px}
#iba-oinfo .oi-form button{border:0;border-radius:8px;padding:6px 12px;font:800 12px Inter,sans-serif;cursor:pointer;background:rgba(255,255,255,.1);color:#EEF2FA}
#iba-oinfo .oi-form button.send{background:#E0B04F;color:#1B2030}
#iba-oinfo .oi-form button.send.now{background:#E5484D;color:#fff}
#iba-oinfo .oi-msg{font-size:12.5px;padding:8px 10px;border-radius:10px;background:rgba(76,195,138,.15);border:1px solid rgba(76,195,138,.5)}
#iba-oinfo .oi-msg.bad{background:rgba(229,72,77,.15);border-color:rgba(229,72,77,.5)}
@media (max-width:760px){#iba-oinfo{padding:8px;align-items:flex-end}#iba-oinfo .oi-folders{grid-template-columns:repeat(2,minmax(0,1fr))}#iba-oinfo .oi-lh input{width:120px}}
@media (prefers-reduced-motion:reduce){#iba-oinfo *,#iba-office-iris-workspace .oi-cab.hot,#iba-office-iris-workspace .oi-fold{animation:none!important}}
`;

let el = null, st = { q: '', hits: [], vendors: [], vendor: '', dept: '', older: false, ask: null, msg: '', sent: {} };
function ensureStyles() {
  if (!document.getElementById('iba-oinfo-css')) { const s = document.createElement('style'); s.id = 'iba-oinfo-css'; s.textContent = CSS; document.head.appendChild(s); }
}
function build() {
  const host = document.getElementById('iba-office'); if (!host) return null;
  if (el && el.isConnected) return el;
  ensureStyles();
  el = document.createElement('div'); el.id = 'iba-oinfo'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'IBA Information');
  el.innerHTML = `<div class="oi-win">
    <div class="oi-head"><div class="oi-bot"><i><b></b><b></b></i></div><div class="oi-t"><b>IBA Information</b><span>Search invoices or material jobs by reference.</span></div><button type="button" class="oi-x" aria-label="Close">✕</button></div>
    <form autocomplete="off"><input type="search" aria-label="Search invoice or material references" placeholder="e.g. Khalifa · 67486 · vehicle 36588 · TRF-1295"><button type="button" class="oi-clear" title="Clear the search and the folders">Clear</button><button type="submit" class="oi-go">Search</button></form>
    <div class="oi-status"></div><div class="oi-vend"></div>
    <div class="oi-body"><div class="oi-left"><p class="oi-empty">Type a vendor and press Search. I look in every cabinet and put a folder on the desk for each department that has it.</p></div></div></div>`;
  host.appendChild(el);
  el.addEventListener('click', onClick);
  el.addEventListener('pointerover', (e) => { // p257: start reading the INV / SRV PDF when the mouse reaches its button
    const b = e.target.closest && e.target.closest('[data-pv]'); if (!b || b.disabled || !window.ibaPdfPanel?.prefetch) return;
    const kind = b.dataset.pv; if (kind !== 'INV' && kind !== 'SRV') return;
    const r = curList()[+b.getAttribute('data-i')]; if (!r) return; const pi = info(r);
    window.ibaPdfPanel.prefetch({ kind, name: kind === 'INV' ? r.invName : r.srvName, po: r.po, site: pi.site, invEntryID: r.invEntryID || '' });
  });
  el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const q = el.querySelector('form input').value.trim(); if (q) search(q); });
  el.addEventListener('input', (e) => { if (e.target.matches('.oi-lh input')) paintList(e.target.value); });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  return el;
}

// ---------------------------------------------------------------- search
function me() { const d = D(); return d ? d.me() : ''; }
function info(r) { const d = D(); return d ? d.poInfo(r.po, r) : { vendor: '', site: '' }; }
function when(r) { const d = D(); return d ? d.dateOf(r) : 0; }
function deptOf(r) {
  const s = String(r.status || '').trim();
  if (r.job) return 'rec';
  if (SKIP_ST.test(s)) return '';
  if (ACC_ST.test(s)) return 'acc';
  if (/^new entry$/i.test(s)) return 'rec';
  if (MGMT_ST.test(s)) return 'mgmt';
  if (ME_ST.test(s) || (me() && norm(r.attention) === norm(me()))) return 'me';
  return 'qs';
}
function match(term, guestRows) {
  const d = D(); if (!d) return [];
  const all = guestRows ?? d.rows().concat(d.jobs());
  const sm = term.match(/^(?:site|project)\s*(?:no\.?|#)?\s*(.+)$/i); const siteQ = sm ? norm(sm[1]) : '';
  const q = norm(term), digits = /^\d{4,}$/.test(term.trim());
  const F = window.ibaFuzzy && typeof window.ibaFuzzy.score === 'function' ? window.ibaFuzzy : null; const vs = {};
  return all.filter((r) => {
    if (digits) return String(r.po) === term.trim() || norm(r.invNumber) === q;
    const pi = info(r);
    if (siteQ) return norm(pi.site) === siteQ || norm(pi.site).includes(siteQ);
    if ([pi.vendor, pi.site, r.invNumber, invoiceSerial(r), r.po, r.invName].some((v) => norm(v).includes(q))) return true;
    if (F && pi.vendor) { if (vs[pi.vendor] == null) { try { vs[pi.vendor] = F.score(term, pi.vendor); } catch (_) { vs[pi.vendor] = 0; } } return vs[pi.vendor] >= .55; }
    return false;
  }).filter((r) => deptOf(r)).sort((a, b) => when(b) - when(a));
}
let searching = false;
const TRF_RE = /^(TRF|STK|USE|RET)[-\s]?(X?\d+)$/i;
function trfId(q) { const m = String(q || '').trim().match(TRF_RE); if (!m) return ''; const n = m[2].toUpperCase(); return m[1].toUpperCase() + '-' + (/^\d+$/.test(n) ? n.padStart(4, '0') : n); }
let reference = '', referenceRequest = 0;
function referenceTerm(query) {
  return query.replace(/^(?:find\s+)?(?:po|purchase order|transfer|vehicle|plate|material(?: stock)?|item|stock)(?:\s+(?:number|no\.?|code))?\s*[:#-]?\s+/i, '').trim();
}
function isReference(query) {
  const q = String(query || '').trim().replace(/[?!.]+$/, '');
  return /^fix\s+transfer(?:\s+.+)?$/i.test(q)
    || /^(?:find\s+)?(?:po|purchase order|transfer|vehicle|plate|material(?: stock)?|item|stock)\s+.+$/i.test(q)
    || !!trfId(q) || /^(?=.*\d)[a-z\d]+(?:[-/][a-z\d]+)*$/i.test(q);
}
function openTrFix(cid) {
  if (!window.ibaTrFix || typeof window.ibaTrFix.open !== 'function') { setStatus('Fix transfer is not loaded on this page.'); return; }
  const d = D(); if (d && d.log) d.log(cid ? `Info robot opened <b>Fix transfer</b> for ${esc(cid)}.` : 'Info robot opened <b>Fix transfer</b>.');
  window.ibaTrFix.open(cid || '');
}
async function search(q, scope) {
  if (searching) return;
  if (isGuest() && !await window.ibaInformationAccess?.canSearchAll()) return guestSearch(q);
  if (searching) return;
  searching = true;
  const req = ++referenceRequest;
  q = q.trim().replace(/[?!.]+$/, '');
  const fix = !scope && q.match(/^fix\s+transfer(?:\s+(.+))?$/i);
  if (fix) {
    searching = false;
    if (isGuest()) { setStatus('No matching records found.'); return; }
    if (fix[1] && !trfId(fix[1])) { setStatus('Enter an exact transfer ID, such as TRF-1295.'); return; }
    openTrFix(trfId(fix[1])); return;
  }
  if (!scope && isReference(q)) {
    reference = referenceTerm(q);
    setStatus('Where should I search for <b>' + esc(reference) + '</b>?');
    el.querySelector('.oi-vend').innerHTML = '';
    el.querySelector('.oi-left').innerHTML = '<div class="oi-scope"><button type="button" data-scope="invoice">Invoice Management</button><button type="button" data-scope="material">Material Stock</button></div>';
    searching = false; return;
  }
  if (scope === 'material') {
    searching = false;
    await searchMaterial(q, req);
    return;
  }
  st = Object.assign(st, { q, hits: [], vendors: [], vendor: '', dept: '', older: false, ask: null, msg: '' });
  const bot = el.querySelector('.oi-bot'), left = el.querySelector('.oi-left');
  bot.classList.add('look'); setStatus('Looking through the cabinets…'); el.querySelector('.oi-vend').innerHTML = '';
  paintCabinetScan(left);
  try { window.ibaOfficeKioskBusy = true; } catch (_) {}
  const d = D(); if (d && d.log) d.log(`You asked the info robot: "${esc(q)}"`);
  const t0 = Date.now();
  let hits = [];
  try {
    hits = match(q, isGuest() ? await d.guestInformationRows() : undefined);
    if (d?.searchReceptionRecords) {
      const initial = hits.map(row => ({ row }));
      hits = (await d.searchReceptionRecords(initial, q)).map(result => result.row);
    }
  } catch (e) { console.warn('[info robot] search', e); }
  if (!isGuest()) loadSent(); // your sent requests (small, chat database)
  await new Promise((ok) => setTimeout(ok, Math.max(0, 1150 - (Date.now() - t0))));
  bot.classList.remove('look'); try { window.ibaOfficeKioskBusy = false; } catch (_) {}
  if (req !== referenceRequest || el.hidden) { searching = false; return; }
  st.hits = hits;
  const cnt = {}; hits.forEach((r) => { const v = info(r).vendor || '(no vendor)'; cnt[v] = (cnt[v] || 0) + 1; });
  st.vendors = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map((v) => [v, cnt[v]]);
  searching = false; paint();
}
async function searchMaterial(q, request) {
  setStatus('Searching Material Stock jobs…');
  el.querySelector('.oi-vend').innerHTML = '';
  const body = el.querySelector('.oi-left');
  body.textContent = '';
  try {
    if (!window.ibaOfficeMaterialSearch) throw new Error('Material Stock search is not loaded.');
    const result = await window.ibaOfficeMaterialSearch(q, trfId(q));
    if (request !== referenceRequest || el.hidden) return;
    if (result.error) throw new Error(result.error);
    const rows = result.transfers ? result.transfers.filter((x) => x.found && !x.hidden).flatMap((x) =>
      x.items.map((item) => ({ control: x.control, products: item.product || item.product_id, from: x.from, to: x.to, status: item.step, waiting_for: item.waiting_for }))) : result.items || [];
    setStatus(rows.length ? '<b>Material Stock</b> · ' + (result.total ?? rows.length) + ' result(s)' : 'No matching Material Stock jobs you can view.');
    body.innerHTML = (rows.length ? '<ul class="oi-material">' + rows.map((row) =>
      '<li><b>' + esc(row.control) + '</b> · ' + esc(row.products || '') + '<br><small>' +
      esc([row.from && row.to ? row.from + ' → ' + row.to : '', row.status, row.waiting_for ? 'With ' + row.waiting_for : ''].filter(Boolean).join(' · ')) + '</small></li>').join('') + '</ul>' : '')
      + (result.note ? '<p class="oi-empty">' + esc(result.note) + '</p>' : '');
  } catch (error) {
    if (request === referenceRequest && !el.hidden) setStatus(esc(error.message || 'Material Stock search failed.'));
  }
}
function setStatus(t) { const s = el && el.querySelector('.oi-status'); if (s) s.innerHTML = t; }
function shown() { return st.vendor ? st.hits.filter((r) => (info(r).vendor || '(no vendor)') === st.vendor) : st.hits; }
function inDept(id, older) {
  const now = Date.now();
  return shown().filter((r) => deptOf(r) === id && (id !== 'acc' || (older ? when(r) < now - ACC_DAYS * DAY : when(r) >= now - ACC_DAYS * DAY || !when(r))));
}
function paint() {
  const left = el.querySelector('.oi-left');
  const vend = el.querySelector('.oi-vend');
  if (!st.hits.length) { setStatus('No matching records found.'); vend.innerHTML = ''; left.replaceChildren(); return; }
  vend.innerHTML = st.vendors.length > 1 ? `<button type="button" data-v=""${st.vendor ? '' : ' class="on"'}>All (${st.hits.length})</button>` + st.vendors.slice(0, 8).map(([v, n]) => `<button type="button" data-v="${esc(v)}"${st.vendor === v ? ' class="on"' : ''}>${esc(v)} (${n})</button>`).join('') : '';
  const found = DEPTS.filter((x) => inDept(x.id).length);
  const oldAcc = inDept('acc', true);
  const name = st.vendor || (st.vendors.length === 1 ? st.vendors[0][0] : `"${st.q}"`);
  setStatus(found.length ? `Found <b>${esc(name)}</b> in ${found.length} department${found.length === 1 ? '' : 's'}.` : `Found <b>${esc(name)}</b> only in older Accounts records.`);
  const selected = st.older ? DEPTS.find(x => x.id === 'acc') : found.find(x => x.id === st.dept);
  if (selected) {
    const title = st.older ? 'Older Accounts records' : selected.name;
    left.innerHTML = `<div class="oi-open-folder">
      <aside><button type="button" class="oi-folder-back">‹ Back to folders</button>
      <div class="oi-fold oi-folder-selected" style="background:${selected.col}"><span class="n">${curList().length}</span><b>${esc(title)}</b></div></aside>
      <div class="oi-lst"></div></div>`;
    paintList('');
    left.scrollTop = 0;
    left.querySelector('.oi-folder-back').focus({ preventScroll: true });
    return;
  }
  const folder = (x, older = false) => {
    const title = older ? 'Older Accounts records' : x.name;
    return `<button type="button" class="oi-fold" data-d="${x.id}" data-older="${older}" style="background:${x.col}"><span class="n">${inDept(x.id, older).length}</span><b>${esc(title)}</b><small>${esc(x.sub)}</small></button>`;
  };
  const accounts = DEPTS.find(x => x.id === 'acc');
  left.innerHTML = `<div class="oi-folders">${found.map(x => folder(x)).join('')}${oldAcc.length ? folder(accounts, true) : ''}</div>`;
  left.scrollTop = 0;
}
function curList() { return st.older ? inDept('acc', true) : st.dept ? inDept(st.dept) : []; }
function money(v) { const d = D(); return d && d.money ? d.money(v) : String(v || ''); }
function fmt(t) { if (!t) return ''; const d = new Date(t); return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-'); }
function hasName(n) { const s = String(n || '').trim(); return !!s && !/^nil$/i.test(s); }
function askOf(r) { const list = Object.values(st.sent || {}).filter((a) => a && a.po === String(r.po) && (a.key === r.key || (!a.key && r.job))); list.sort((a, b) => (b.at || 0) - (a.at || 0)); return list[0] || null; }
function askPill(r) {
  const a = askOf(r); if (!a) return '';
  if (a.state === 'done') return `<span class="oi-ask done">Done by ${esc(a.to)} ${esc(fmtTime(a.doneAt))}</span>`;
  if (a.state === 'yes') return `<span class="oi-ask yes">${esc(a.to)} is working on it</span>`;
  return `<span class="oi-ask">${a.kind === 'now' ? 'Do this now' : 'Reminder'} sent · waiting</span>`;
}
function fmtTime(t) { if (!t) return ''; const d = new Date(t); const h = d.getHours(); return (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); }
function invoiceSerial(row) {
  const serial = String(row.invEntryID || '').trim();
  return /^inv-\d+$/i.test(serial) ? serial.toUpperCase() : '';
}
function rowHtml(r, i) {
  const pi = info(r), who = String(r.attention || '').trim(), paid = /^paid$/i.test(String(r.status || '')), mine = norm(who) === norm(me());
  const canAsk = who && !mine && !paid && !!window.ibaAsks;
  const noAsk = !who ? 'Nobody is named on this invoice' : mine ? 'This one is with you' : paid ? 'Already paid' : 'Requests are not loaded';
  const form = st.ask && st.ask.i === i ? `<div class="oi-form" style="grid-column:1/-1"><div class="r"><span><b>${st.ask.kind === 'now' ? 'Do this now' : 'Remind'}</b> → ${esc(who)}'s screen, with a sound. They answer Yes, it stays in their tasks until they press Complete.</span></div>
      <textarea maxlength="300" placeholder="Note (optional), e.g. please send the SRV today">${esc(st.ask.note || '')}</textarea>
      <div class="r"><button type="button" data-cancel>Cancel</button><button type="button" class="send${st.ask.kind === 'now' ? ' now' : ''}" data-send="${i}">Send to ${esc(who)}</button></div></div>` : '';
  return `<div class="oi-row"><div class="l"><b>${esc(['PO ' + r.po, invoiceSerial(r), r.invNumber || (r.job ? 'new entry' : '')].filter(Boolean).join(' · '))}</b><span class="oi-pill">${esc(r.job ? 'Reception' : r.status || '')}</span>${askPill(r)}
      <small>QAR ${esc(money(r.invValue))} · ${esc(pi.vendor || '')}${pi.site ? ' · site ' + esc(pi.site) : ''} · with ${esc(who || 'nobody')} · ${esc(fmt(when(r)))}</small></div>
    <div class="oi-acts">${[['INV', r.invName], ['SRV', r.srvName]].filter(([kind, name]) => kind === "INV" || hasName(name)).map(([kind, name]) => `<button type="button" class="pdf" data-pv="${kind}" data-i="${i}"${hasName(name) ? '' : ' disabled title="No invoice scan"'}>${kind}</button>`).join('')}
<button type="button" class="pdf" data-pv="LPO" data-i="${i}" title="The LPO of PO ${esc(r.po)}">LPO</button>
      ${isGuest() ? '' : `      <button type="button" class="ask" data-ask="remind" data-i="${i}"${canAsk ? '' : ` disabled title="${esc(noAsk)}"`}>Remind</button><button type="button" class="now" data-ask="now" data-i="${i}"${canAsk ? '' : ` disabled title="${esc(noAsk)}"`}>Do this now</button>
      ${r.job ? '' : `<button type="button" data-open="${i}" title="Invoice Records with this PO">Open</button>`}`}</div>${form}</div>`;
}
let lastFilter = '';
function paintList(filter) {
  lastFilter = filter || '';
  const box = el.querySelector('.oi-lst'); if (!box) return;
  const list = curList(); const t = norm(lastFilter);
  const pick = t ? list.filter((r) => { const pi = info(r); return [r.po, invoiceSerial(r), r.invNumber, pi.vendor, pi.site, r.attention, r.status, r.invValue].some((v) => norm(v).includes(t)); }) : list;
  const dep = st.older ? 'Accounts · older than 3 months' : (DEPTS.find((x) => x.id === st.dept) || {}).name || '';
  const MAX = 120, rows = pick.slice(0, MAX);
  const hadFocus = document.activeElement && document.activeElement.matches && document.activeElement.matches('.oi-lh input');
  box.innerHTML = `<div class="oi-lh"><span>${esc(dep)} · ${pick.length} invoice${pick.length === 1 ? '' : 's'}${pick.length > MAX ? ' · newest ' + MAX : ''}</span><input type="search" placeholder="Narrow: PO, inv no., site…" value="${esc(lastFilter)}" aria-label="Narrow the list"></div>
    ${st.msg ? `<div class="oi-msg${st.msg.bad ? ' bad' : ''}">${st.msg.html}</div>` : ''}<div class="oi-list">${rows.map((r) => rowHtml(r, list.indexOf(r))).join('') || '<div class="oi-none">Nothing matches.</div>'}</div>`;
  const rendered = box.querySelector('.oi-list');
  const groups = new Map();
  rows.forEach((row, index) => {
    if (!groups.has(row.po)) groups.set(row.po, []);
    groups.get(row.po).push({ row, element: rendered.children[index] });
  });
  for (const [po, entries] of groups) {
    const first = entries[0].row, meta = info(first);
    const details = document.createElement('details');
    details.open = groups.size === 1;
    const card = D()?.officePoCard(po, meta.vendor, meta.site, entries.filter(({ row }) => !row.job).length);
    if (!card) break;
    details.append(card, ...entries.map(({ element }) => element));
    rendered.append(details);
  }
  if (hadFocus) { const i = box.querySelector('.oi-lh input'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

// ---------------------------------------------------------------- requests (js/iba-asks.js)
async function loadSent() { try { if (window.ibaAsks && window.ibaAsks.sentList) { st.sent = await window.ibaAsks.sentList(); if (el && !el.hidden && (st.dept || st.older)) paintList(lastFilter); } } catch (e) { console.warn('[info robot] sent list', e); } }
async function send(i) {
  const r = curList()[i]; if (!r || !st.ask) return; const pi = info(r);
  const ta = el.querySelector('.oi-form textarea'); const note = ta ? ta.value.trim() : '';
  const kind = st.ask.kind;
  const b = el.querySelector('[data-send]'); if (b) { b.disabled = true; b.textContent = 'Sending…'; }
  try {
    const a = await window.ibaAsks.send({ kind, to: String(r.attention || '').trim(), po: String(r.po), key: r.job ? '' : r.key, inv: r.invNumber || '', vendor: pi.vendor || '', site: pi.site || '', status: r.job ? 'Reception · New entry' : (r.status || ''), value: r.invValue ? money(r.invValue) : '', note });
    st.sent[a.id] = a; st.ask = null;
    st.msg = { html: `<b>${kind === 'now' ? 'Do this now' : 'Reminder'}</b> sent to <b>${esc(a.to)}</b>'s screen with a sound. PO ${esc(r.po)}${r.invNumber ? ' · ' + esc(r.invNumber) : ''}. You get a message here when they press Complete.` };
    const d = D(); if (d && d.log) d.log(`Info robot sent <b>${kind === 'now' ? 'Do this now' : 'Remind'}</b> to <b>${esc(a.to)}</b> for PO ${esc(r.po)}.`);
  } catch (e) { st.msg = { bad: true, html: 'Not sent: ' + esc((e && e.message) || e) }; }
  paintList(lastFilter);
}


// ---------------------------------------------------------------- clicks
function onClick(e) {
  if (e.target === el) { close(); return; }
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.classList.contains('oi-x')) return close();
  if (b.classList.contains('oi-clear')) return clear();
  if (b.dataset.scope && reference) return search(reference, b.dataset.scope);
  if (b.hasAttribute('data-v')) { st.vendor = b.getAttribute('data-v'); st.dept = ''; st.older = false; st.ask = null; st.msg = ''; return paint(); }
  if (b.classList.contains('oi-folder-back')) {
    const previous = st.older ? 'acc' : st.dept;
    const older = String(st.older);
    st.dept = ''; st.older = false; st.ask = null; st.msg = '';
    window.ibaPdfPanel?.close();
    paint();
    [...el.querySelectorAll('.oi-fold')].find(folder => folder.dataset.d === previous && folder.dataset.older === older)?.focus({ preventScroll: true });
    return;
  }
  if (b.classList.contains('oi-fold')) {
    st.older = b.dataset.older === 'true'; st.dept = b.dataset.d; st.ask = null; st.msg = '';
    return paint();
  }
  if (b.hasAttribute('data-cancel')) { st.ask = null; return paintList(lastFilter); }
  if (!isGuest() && b.hasAttribute('data-send')) return send(+b.getAttribute('data-send'));
  const i = b.hasAttribute('data-i') ? +b.getAttribute('data-i') : b.hasAttribute('data-open') ? +b.getAttribute('data-open') : -1;
  const r = i >= 0 ? curList()[i] : null; if (!r) return;
  if (!isGuest() && b.hasAttribute('data-open')) { const d = D(); close(); if (d && d.openRecords) d.openRecords(r.po); return; }
  if (b.dataset.pv) {
    const P = window.ibaPdfPanel; const pi = info(r);
    const name = b.dataset.pv === 'INV' ? r.invName : b.dataset.pv === 'SRV' ? r.srvName : '';

    if (P) P.open({ kind: b.dataset.pv, name, po: r.po, site: pi.site, invEntryID: r.invEntryID || '', title: `${b.dataset.pv} · PO ${r.po}${r.invNumber ? ' · ' + r.invNumber : ''}` });
    return;
  }
  if (!isGuest() && b.dataset.ask) { st.ask = st.ask && st.ask.i === i && st.ask.kind === b.dataset.ask ? null : { i, kind: b.dataset.ask }; st.msg = ''; paintList(lastFilter); const t = el.querySelector('.oi-form textarea'); if (t) t.focus(); }
}

const EMPTY = '<p class="oi-empty">Type a vendor and press Search. I look in every cabinet and put a folder on the desk for each department that has it.</p>';
function clear() {
  if (searching) return;
  reference = ''; referenceRequest++;
  st = Object.assign(st, { q: '', hits: [], vendors: [], vendor: '', dept: '', older: false, ask: null, msg: '' });
  const inp = el.querySelector('form input'); inp.value = ''; setStatus(''); el.querySelector('.oi-vend').innerHTML = '';
  el.querySelector('.oi-left').innerHTML = EMPTY; if (window.ibaPdfPanel) window.ibaPdfPanel.close(); try { inp.focus(); } catch (_) {}
}
// ---------------------------------------------------------------- p250 guest version (martin picked "My work and my sites")
// A guest (Skill access 'IBA Office (guest)') searches only: their own tasks (Active Task / Active Job already in
// memory, no download) + invoices of their own site(s) through the same search as "Where is my invoice?"
// (window.ibaTrack.search: site access checked, reads only the POs found) + Material Stock jobs they may view.
// Never the whole invoice list, never other sites.
const isGuest = () => { try { return !!(window.ibaOfficeIsGuest && window.ibaOfficeIsGuest()); } catch (_) { return false; } };
const G_CSS = `
#iba-oinfo .oi-g h4{margin:4px 0 8px;font:800 13px Inter,sans-serif;color:#E0B04F;letter-spacing:.02em}
#iba-oinfo .oi-g ul{list-style:none;margin:0 0 14px;padding:0;display:flex;flex-direction:column;gap:6px}
#iba-oinfo .oi-g li{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:8px 10px}
#iba-oinfo .oi-g li div{flex:1;min-width:0}
#iba-oinfo .oi-g li b{display:block;font:700 13.5px Inter,sans-serif}
#iba-oinfo .oi-g li small{color:#B6C0D3;font-size:12px}
#iba-oinfo .oi-g .oi-po{background:rgba(224,176,79,.08);border-color:rgba(224,176,79,.3)}
#iba-oinfo .oi-g button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#EEF2FA;border-radius:8px;padding:5px 10px;font:700 12px Inter,sans-serif;cursor:pointer;flex:none}
#iba-oinfo .oi-g .oi-sugg{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px}
#iba-oinfo .oi-g p{color:#B6C0D3;font-size:13px;margin:0 0 14px}`;
let gTasks = [], gPos = [], guestFolders = [];
function paintGuestFolders(selected) {
  const left = el.querySelector('.oi-left');
  const folder = guestFolders.find((item) => item.id === selected);
  const title = (item) => '<span class="n">' + item.count + '</span><b>' + esc(item.name) + '</b>';
  if (!folder) {
    left.innerHTML = '<div class="oi-folders">' + guestFolders.map((item) =>
      '<button type="button" class="oi-fold" data-g-folder="' + item.id + '" style="background:' + item.col + '">' + title(item) + '</button>'
    ).join('') + '</div>';
  } else {
    left.innerHTML = '<div class="oi-open-folder"><aside><button type="button" class="oi-folder-back" data-g-folder="">‹ Back to folders</button>' +
      '<div class="oi-fold oi-folder-selected" style="background:' + folder.col + '">' + title(folder) + '</div></aside>' +
      '<div class="oi-lst oi-g"><h4>' + esc(folder.name) + '</h4><ul>' + folder.html + '</ul></div></div>';
  }
  left.querySelectorAll('[data-office-po]').forEach(group => {
    const po = gPos[Number(group.dataset.officePo)];
    const card = po && D()?.officePoCard(po.po, po.vendor, po.site, po.items.filter(item => item.kind === 'invoice').length, po);
    if (card) group.prepend(card);
  });
  left.scrollTop = 0;
}
function gMatch(x, q) { return [x.po, x.ref, x.vendor, x.site, x.status, x.attention, x.control, x.product, x.from, x.to, x.step, x.type].some((v) => norm(v).includes(q)); }
async function guestSearch(q) {
  if (searching) return; searching = true;
  q = q.trim().replace(/[?!.]+$/, ''); const req = ++referenceRequest;
  window.ibaPdfPanel?.close();
  const bot = el.querySelector('.oi-bot'), left = el.querySelector('.oi-left');
  bot.classList.add('look'); setStatus('Searching records…'); el.querySelector('.oi-vend').innerHTML = '';
  paintCabinetScan(left, ['Reception', 'QS / Site', 'Management', 'Finance', 'Accounts', 'My tasks', 'Material']);
  const t0 = Date.now(), nq = norm(q), digits = /^\d{4,}$/.test(q), trf = trfId(q);
  let work = null, track = null, mat = null;
  await Promise.all([
    (async () => { try { work = window.ibaMyWork ? await window.ibaMyWork(4000) : null; } catch (e) { console.warn('[info guest] my work', e); } })(),
    (async () => { if (trf || !window.ibaTrack) return; try { track = await window.ibaTrack.search({ ...(digits ? { po: q } : { vendor: q }), documentPreview: true }); } catch (e) { track = { mode: 'error', message: 'The site search failed. Try again.' }; console.warn('[info guest] track', e); } })(),
    (async () => { if (!trf && !/^(vehicle|plate|material|item|stock)\b/i.test(q)) return; try { mat = await window.ibaOfficeMaterialSearch(referenceTerm(q), trf); } catch (e) { mat = { error: 'Material Stock search failed.' }; } })(),
  ]);
  await new Promise((ok) => setTimeout(ok, Math.max(0, 900 - (Date.now() - t0))));
  bot.classList.remove('look'); searching = false; if (req !== referenceRequest || el.hidden) return;
  gTasks = ((work && work.tasks) || []).filter((x) => gMatch(x, nq)).slice(0, 60);
  const jobs = ((work && work.jobs) || []).filter((x) => gMatch(x, nq)).slice(0, 40);
  gPos = track && track.mode === 'pos' ? track.pos || [] : [];
  guestFolders = [];
  if (gTasks.length || jobs.length) {
    const html = gTasks.map((x, i) => `<li><div><b>PO ${esc(x.po)}${x.ref ? ' · ' + esc(x.ref) : ''}</b><small>${[x.vendor, x.status, x.site ? 'Site ' + x.site : ''].filter(Boolean).map(esc).join(' · ')}</small></div><button type="button" data-g-task="${i}">Open</button></li>`).join('') + jobs.map((x) => `<li><div><b>${esc(x.type || 'Transfer')} ${esc(x.control)}</b><small>${[x.product, x.step, (x.from || x.to) ? (x.from || '?') + ' → ' + (x.to || '?') : ''].filter(Boolean).map(esc).join(' · ')}</small></div><button type="button" data-g-job="${esc(x.control)}">Open</button></li>`).join('');
    guestFolders.push({ id: 'tasks', name: 'My tasks', col: '#C9B6FF', count: gTasks.length + jobs.length, html });
  }
  DEPTS.forEach((dept) => {
    let count = 0;
    const html = gPos.map((p, pi) => {
      const records = p.items.map((item, index) => ({ item, index })).filter(({ item }) => deptOf(item) === dept.id);
      if (!records.length) return '';
      count += records.length;
      return '<li class="oi-po"><details data-office-po="' + pi + '"><ul>' +
        records.map(({ item, index }) => {
          const summary = [item.status, item.with ? 'with ' + item.with : '', item.since ? 'since ' + item.since : '', item.value ? 'QAR ' + item.value : ''];
          const label = item.kind === 'invoice' ? 'Invoice ' + (item.invoice_no || '') : (item.label || item.status || 'New entry');
          return '<li><div><b>' + esc(label) + '</b><small>' + summary.filter(Boolean).map(esc).join(' · ') + '</small></div>' +
            (item.kind === 'invoice' ? guestDocumentButtons(item, pi, index) : '') + '</li>';
        }).join('') + '</ul></details></li>';
    }).join('');
    if (count) guestFolders.push({ ...dept, name: dept.id === 'me' ? 'Finance' : dept.name, count, html });
  });
  if (mat && !mat.error) {
    const rows = mat.transfers ? mat.transfers.filter((t) => t.found && !t.hidden).flatMap((t) => t.items.map((it) => [t.control, it.product || it.product_id, t.from, t.to, it.step, it.waiting_for])) : (mat.items || []).map((it) => [it.control, it.products, it.from, it.to, it.status, it.waiting_for]);
    if (rows.length) {
      const html = rows.slice(0, 40).map((r) => '<li><div><b>' + esc(r[0] || '') + '</b><small>' + r.slice(1).filter(Boolean).map(esc).join(' · ') + '</small></div></li>').join('');
      guestFolders.push({ id: 'material', name: 'Material Stock', col: '#9FD7E0', count: Math.min(rows.length, 40), html });
    }
  }
  const suggestions = track?.mode === 'suggest' ? track.suggestions || [] : [];
  if (guestFolders.length) paintGuestFolders();
  else left.replaceChildren();
  if (suggestions.length) {
    left.insertAdjacentHTML('beforeend', '<div class="oi-g"><h4>Choose a vendor</h4><div class="oi-sugg">' +
      suggestions.map((v) => '<button type="button" data-g-vendor="' + esc(v) + '">' + esc(v) + '</button>').join('') + '</div></div>');
  }
  if (guestFolders.length) {
    const count = guestFolders.reduce((total, folder) => total + folder.count, 0);
    setStatus(count + ' matching records.' + (track?.more ? ' Search by PO number to narrow the results.' : ''));
  } else {
    setStatus(suggestions.length ? '' : (track?.mode === 'error' || mat?.error ? 'Search unavailable. Try again.' : 'No matching records found.'));
  }
}
function guestDocumentButtons(item, poIndex, itemIndex) {
  const key = poIndex + ':' + itemIndex;
  return [['INV', hasName(item.invName)], ['SRV', hasName(item.srvName)], ['LPO', true]].map(([kind, available]) =>
    '<button type="button" data-g-pdf="' + key + '" data-g-kind="' + kind + '"' +
    (available ? '' : ' disabled title="No scan available"') + '>' + kind + '</button>'
  ).join('');
}
function guestClick(e) {
  const b = e.target.closest('[data-g-folder],[data-g-task],[data-g-job],[data-g-vendor],[data-g-pdf]'); if (!b) return false;
  if (b.hasAttribute('data-g-folder')) {
    window.ibaPdfPanel?.close();
    const selected = b.dataset.gFolder;
    const previous = el.querySelector('.oi-folder-selected b')?.textContent;
    paintGuestFolders(selected);
    const focus = selected ? el.querySelector('.oi-folder-back') :
      [...el.querySelectorAll('[data-g-folder]')].find((button) => button.querySelector('b')?.textContent === previous);
    focus?.focus({ preventScroll: true });
    return true;
  }
  if (b.dataset.gVendor) { el.querySelector('form input').value = b.dataset.gVendor; guestSearch(b.dataset.gVendor); return true; }
  if (b.dataset.gTask) { const x = gTasks[+b.dataset.gTask]; if (x && window.ibaTaskActions) { close(); try { window.ibaOffice && window.ibaOffice.close && window.ibaOffice.close(); } catch (_) {} window.ibaTaskActions.open({ key: x.key, po: x.po, ref: x.ref, kind: x.kind, status: x.status }); } return true; }
  if (b.dataset.gJob) { close(); try { window.ibaOffice && window.ibaOffice.close && window.ibaOffice.close(); } catch (_) {} if (window.ibaTaskActions && window.ibaTaskActions.openJob) window.ibaTaskActions.openJob(b.dataset.gJob); return true; }
  if (b.dataset.gPdf) {
    const [poIndex, itemIndex] = b.dataset.gPdf.split(':').map(Number);
    const po = gPos[poIndex], item = po?.items[itemIndex], kind = b.dataset.gKind;
    if (b.disabled || !item || !['INV', 'SRV', 'LPO'].includes(kind)) return true;
    const name = kind === 'INV' ? item.invName : kind === 'SRV' ? item.srvName : '';
    if (kind !== 'LPO' && !hasName(name)) return true;
    if (!window.ibaPdfPanel) { setStatus('PDF preview is unavailable. Reload and try again.'); return true; }
    window.ibaPdfPanel.open({
      kind, name, po: po.po, site: po.site, invEntryID: item.invEntryID || '',
      url: kind === 'INV' ? item.pdf : kind === 'SRV' ? item.srv : '',
      title: kind + ' · PO ' + po.po + (item.invoice_no ? ' · ' + item.invoice_no : '')
    });
    return true;
  }
  return false;
}
function guestBuild() {
  if (!build()) return false;
  if (!document.getElementById('iba-oinfo-gcss')) { const s = document.createElement('style'); s.id = 'iba-oinfo-gcss'; s.textContent = G_CSS; document.head.appendChild(s); }
  if (!el.dataset.guest) {
    el.dataset.guest = '1';
    el.querySelector('.oi-t span').textContent = 'Search invoice or material records.';
    el.querySelector('form input').placeholder = 'Vendor, PO number or TRF-1295';
    const sign = document.createElement('button');
    sign.type = 'button';
    sign.textContent = 'IBA sign-in';
    sign.addEventListener('click', async () => {
      try {
        await window.ibaInformationAccess?.signIn();
        const q = el.querySelector('form input').value.trim();
        if (q) search(q);
      } catch (error) { setStatus(esc(window.ibaInformationAccess?.signInError(error) || 'Could not sign in. Try again.')); }
    });
    el.querySelector('form').append(sign);
    el.querySelector('.oi-left').innerHTML = '<p class="oi-empty">Type a vendor, PO number or transfer reference and press Search.</p>';
    el.addEventListener('click', (e) => { if (guestClick(e)) e.stopImmediatePropagation(); }, true);
    el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); const q = el.querySelector('form input').value.trim(); if (q) search(q); }, true);
  }
  return true;
}
function open(q) {
  if (isGuest()) { if (!guestBuild()) return; el.hidden = false; const inp = el.querySelector('form input'); if (q) { inp.value = q; search(q); } setTimeout(() => { try { inp.focus(); inp.select(); } catch (_) {} }, 60); return; }
  if (!build()) return; el.hidden = false;
  const inp = el.querySelector('form input');
  if (q) { inp.value = q; search(q); }
  setTimeout(() => { try { inp.focus(); inp.select(); } catch (_) {} }, 60);
  loadSent();
}
function close() { if (!el) return; referenceRequest++; el.hidden = true; try { window.ibaOfficeKioskBusy = false; } catch (_) {} if (window.ibaPdfPanel) window.ibaPdfPanel.close(); }
window.addEventListener('iba-asks-back', () => { if (el && !el.hidden) loadSent(); });
function paintCabinetScan(host, labels = DEPTS.map(department => department.name)) {
  ensureStyles();
  const scan = document.createElement('div');
  scan.className = 'oi-scan';
  labels.forEach((label, index) => {
    const cabinet = document.createElement('div');
    cabinet.className = 'oi-cab';
    cabinet.textContent = label;
    const color = folderColor(label);
    if (color) cabinet.style.setProperty('--oi-scan-color', color);
    scan.append(cabinet);
    setTimeout(() => cabinet.classList.add('hot'), index * 200);
  });
  host.replaceChildren(scan);
}
async function irisMaterialSearch(query, host) {
  const reference = referenceTerm(query);
  host.textContent = 'Searching Material Stock…';
  try {
    if (!window.ibaOfficeMaterialSearch) throw new Error('Material Stock search is not loaded.');
    const result = await window.ibaOfficeMaterialSearch(reference, trfId(reference));
    if (!host.closest('dialog')?.open) return;
    if (result.error) throw new Error(result.error);
    const rows = result.transfers
      ? result.transfers.filter(transfer => transfer.found && !transfer.hidden).flatMap(transfer =>
          transfer.items.map(item => [transfer.control, item.product || item.product_id, transfer.from, transfer.to, item.step, item.waiting_for]))
      : (result.items || []).map(item => [item.control, item.products, item.from, item.to, item.status, item.waiting_for]);
    host.replaceChildren();
    const summary = document.createElement('p');
    summary.textContent = rows.length ? rows.length + ' Material Stock result(s)' : 'No matching Material Stock records you can view.';
    host.append(summary);
    if (rows.length) {
      const list = document.createElement('ul');
      for (const row of rows) {
        const item = document.createElement('li');
        item.textContent = row.filter(Boolean).join(' · ');
        list.append(item);
      }
      host.append(list);
    }
  } catch (error) { if (host.closest('dialog')?.open) host.textContent = error.message || 'Material Stock search failed.'; }
}
function folderColor(name) {
  return DEPTS.find(department => department.name === (name === 'Finance' ? 'Accounts' : name))?.col;
}
window.ibaOfficeInfo = { folderColor, paintCabinetScan, searchMaterial: irisMaterialSearch, open, close, search: (q) => open(q), isReference, isOpen: () => !!(el && !el.hidden) };
})();
