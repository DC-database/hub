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
  { id: 'mgmt', name: 'In Process', sub: 'COO review', col: '#F2B8A0', grp: 'open' },
  { id: 'approval', name: 'Approval', sub: 'For Approval · CEO Approval · Approved', col: '#C9B6FF', grp: 'open' },
  { id: 'me', name: 'IRWIN', sub: 'Under Review · SRV Releases', col: '#CFD3F3', grp: 'open' },
  { id: 'acc', name: 'Accounts', sub: 'With Accounts · Paid', col: '#A8E6C4', grp: 'done' },
];
const LPO_DEPT = { id: 'lpo', name: 'LPO only', sub: 'No invoice in the system', col: '#8FB8DE', grp: 'open' }; // p466
// p471 (martin): a found PO also gets "+ New entry" (invoice handed over by hand); Super Admin only (ibaOfficeCanNewEntry)
function neBtn(po) { const p = String(po || '').replace(/\D/g, ''); return p && window.ibaOfficeCanNewEntry?.() ? `<button type="button" class="oi-result-back oi-ne-btn" data-ne-po="${p}" title="Add a new invoice entry for PO ${p}"><i class="fa-solid fa-file-circle-plus"></i> New entry</button>` : ''; }
function lpoOnlyRow(term) { // a PO number with no invoice / entry: a row whose only document is the LPO (Proc - LPO, by PO number)
  const po = String(term || '').trim().replace(/^(?:lpo|po|purchase order)[\s#:-]*/i, '').toUpperCase();
  if (!/^\d{3,8}$/.test(po)) return null;
  let p = null; try { p = ((0, eval)('typeof allPOData !== "undefined" && allPOData ? allPOData : null') || {})[po] || null; } catch (_) {}
  return { po, key: 'lpo-only-' + po, lpoOnly: true, status: 'LPO only', invNumber: 'No invoice in the system', invEntryID: '',
    vendorName: p ? (p['Supplier Name'] || '') : '', site: p ? (p['Project ID'] || '') : '', invValue: '' };
}
const ACC_ST = /^(with accounts|paid|epicore close|epicor closed)$/i;
const SKIP_ST = /^(cancelled|canceled|closed|original po|retention)$/i;
const APPROVAL_ST = /^(for approval|ceo approval|approved|rejected)$/i;
const ME_ST = /^(under review|for accounts)$/i;

const CSS = `
#iba-oinfo .oi-dir{display:flex;flex-direction:column;gap:8px;margin-top:10px}
#iba-oinfo .oi-dir-row{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(127,227,214,.35)}
#iba-oinfo .oi-dir-m{flex:1;min-width:0}#iba-oinfo .oi-dir-m b{display:block}#iba-oinfo .oi-dir-m small{display:block;opacity:.75;font-size:12px}
#iba-oinfo{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;padding:13px;box-sizing:border-box;background:rgba(5,8,14,.28)}
#iba-oinfo[hidden]{display:none}
#iba-oinfo .oi-win{width:100%;height:100%;min-height:0;display:flex;flex-direction:column;box-sizing:border-box;background:rgba(8,23,35,.94);color:#EDFaff;border:1px solid #4b9cab;border-radius:16px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.55);font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;animation:oiIn .22s ease-out both}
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
#iba-oinfo .oi-win > .oi-scope{margin:10px 14px 0}
#iba-oinfo .oi-scope button[aria-pressed=true]{background:#E0B04F;color:#1B2030;border-color:#E0B04F}
#iba-oinfo form[hidden]{display:none}
#iba-oinfo .oi-po-layout{min-width:0;align-items:stretch}
#iba-oinfo .oi-lst,#iba-oinfo .oi-preview{min-width:0}
#iba-oinfo .oi-lst > .oi-list,#iba-oinfo .oi-g > ul{overflow:auto;min-height:0}
#iba-oinfo .oi-preview .oi-acts{justify-content:flex-start}
#iba-oinfo .oi-acts [aria-pressed=true]{background:#E0B04F;color:#1B2030}
#iba-oinfo .oi-paper{min-width:0}
#iba-oinfo[data-stage=iris]{background:rgba(7,10,14,.86);backdrop-filter:blur(5px);align-items:center}
#iba-oinfo[data-stage=iris] .oi-win{background:transparent;border:0;box-shadow:none;justify-content:center}
#iba-oinfo[data-stage=iris] .oi-head{background:none;border:0;justify-content:center;position:relative}
#iba-oinfo[data-stage=iris] .oi-head .oi-t{position:absolute;left:0;top:10px}
#iba-oinfo[data-stage=iris] .oi-t span,#iba-oinfo[data-stage=iris] .oi-bot{display:none}
#iba-oinfo .oi-orb{display:none;width:190px;height:190px;max-width:55vw;object-fit:contain}
#iba-oinfo[data-stage=iris] .oi-orb{display:block}
#iba-oinfo[data-stage=iris] .oi-x{position:absolute;right:0;top:10px}
#iba-oinfo[data-stage=iris] .oi-status{text-align:center;color:#bee8f5}
#iba-oinfo[data-stage=iris] form,#iba-oinfo[data-stage=iris] .oi-scope,#iba-oinfo[data-stage=iris] .oi-vend{width:min(580px,100%);align-self:center;box-sizing:border-box;justify-content:center}
#iba-oinfo[data-stage=iris] form input{border-color:#3bafbf}
#iba-oinfo[data-stage=iris] .oi-body{border:0;flex:0 1 auto}
#iba-oinfo[data-stage=iris] .oi-folders{width:min(760px,100%);margin:0 auto;grid-template-columns:repeat(auto-fit,minmax(150px,230px))}
#iba-oinfo[data-stage=iris] .oi-fold{height:105px;box-sizing:border-box;background:#203043;color:var(--oi-folder-color,#d2edf5);border:1px solid var(--oi-folder-color,#527889)}
#iba-oinfo[data-stage=iris] .oi-fold::before{background:var(--oi-folder-color,#527889)}
#iba-oinfo[data-stage=iris] .oi-go{background:#101820;color:#eff8ff;border:1px solid #3f697a}
#iba-oinfo[data-stage=detail] .oi-orb,#iba-oinfo[data-stage=detail] .oi-win > .oi-scope,#iba-oinfo[data-stage=detail] .oi-win > form,#iba-oinfo[data-stage=detail] .oi-win > .oi-vend{display:none}
#iba-oinfo[data-stage=detail] .oi-head{background:none;padding:8px 14px}
#iba-oinfo[data-stage=detail] .oi-head .oi-bot,#iba-oinfo[data-stage=detail] .oi-status,#iba-oinfo .oi-docs:empty{display:none}
#iba-oinfo .oi-header-detail[hidden]{display:none}
#iba-oinfo .oi-header-detail{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;flex:1;min-width:0}
#iba-oinfo[data-stage=detail] .oi-t{flex:0 0 auto}
#iba-oinfo[data-stage=detail] .oi-t span{display:none}
#iba-oinfo[data-stage=detail] .oi-x{flex:none;margin-left:auto}
#iba-oinfo[data-stage=detail] .oi-left{overflow:hidden;gap:10px}
#iba-oinfo .oi-detail-header{display:flex;gap:8px 12px;align-items:center;flex-wrap:wrap}
#iba-oinfo .oi-po-sum{display:flex;gap:0;margin-left:auto;align-self:center;border:1px solid #324b5a;border-radius:8px;background:#101a26} /* p364: PO totals beside the close button */
#iba-oinfo .oi-po-sum[hidden]{display:none}
#iba-oinfo.oi-in-iris{position:relative;inset:auto;z-index:auto;flex:1 1 auto;min-height:0;height:100%;padding:0;background:none;display:flex}
#iba-oinfo.oi-in-iris[hidden]{display:none}
#iba-oinfo.oi-in-iris .oi-win{background:transparent;border:0;box-shadow:none;border-radius:0;animation:none}
#iba-oinfo.oi-in-iris :is(.oi-bot,.oi-t,.oi-orb,.oi-scope,.oi-x,form){display:none!important}
#iba-oinfo .oi-po-site{margin-left:auto;align-self:center;color:#ffcf71;font-size:13.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:64ch}
#iba-oinfo .oi-po-site[hidden]{display:none}
#iba-oinfo .oi-paid{display:inline-block;width:max-content;max-width:100%;margin:3px 0 2px;padding:2px 9px;border-radius:999px;background:#0f5d3a;border:1px solid #33d08a;color:#d9ffec!important;font:700 12px/1.5 Inter,"Segoe UI",Arial,sans-serif;letter-spacing:.02em;box-shadow:0 0 10px #33d08a40}
#iba-oinfo .oi-row.oi-has-pay{border-left:4px solid #33d08a!important;background:linear-gradient(90deg,#33d08a1f,transparent 45%)}
#iba-oinfo .oi-pay-none{opacity:.6}
#iba-oinfo .oi-pay-pdf{border-color:#3d9a6a!important;color:#8ff5c3!important}
#iba-oinfo .oi-pay-btn{margin-left:8px;padding:2px 9px;border-radius:99px;border:1px solid #3d9a6a;background:#0f3a26;color:#8ff5c3;font:700 11.5px Inter,system-ui,sans-serif;cursor:pointer}
#iba-oinfo .oi-po-site:not([hidden])+.oi-po-sum{margin-left:0}
#iba-oinfo .oi-po-sum>span{display:flex;flex-direction:column;padding:3px 12px;line-height:1.25;white-space:nowrap}
#iba-oinfo .oi-po-sum>span+span{border-left:1px solid #324b5a}
#iba-oinfo .oi-po-sum small{font-size:9.5px;letter-spacing:.05em;color:#9fb8c8}
#iba-oinfo .oi-po-sum b{font-size:12.5px;color:#eef8ff}
#iba-oinfo .oi-po-sum>span:last-child b{color:#ffcf71}
#iba-oinfo .oi-detail-header h3{margin:0;font-size:14px}
#iba-oinfo .oi-detail-header .oi-result-back{margin:0}
#iba-oinfo .oi-detail-header .oi-ne-btn{background:#2f9e6b;color:#fff;border-color:#2f9e6b;white-space:nowrap}
#iba-oinfo .oi-tab-rail{display:flex;align-items:center;gap:4px;flex:1 1 0;min-width:150px}
#iba-oinfo .oi-tab-arrow{flex:none;width:28px;height:30px;padding:0;color:#dcf5ff;background:#141d2a;border:1px solid #3f697a;border-radius:7px;cursor:pointer}
#iba-oinfo .oi-tab-arrow:disabled{opacity:.32;cursor:default}
#iba-oinfo .oi-result-tabs{display:flex;flex-wrap:nowrap;gap:6px;flex:1 1 0;min-width:0;overflow-x:auto;overflow-y:hidden;scrollbar-width:thin;scrollbar-color:#3f697a transparent;padding-bottom:3px;scroll-behavior:smooth} /* p375: many POs = one sliding row, never pushes the totals / list down */
#iba-oinfo .oi-result-tabs button{flex:none;white-space:nowrap}
#iba-oinfo .oi-header-detail:has(.oi-result-tabs){flex-wrap:nowrap}
#iba-oinfo .oi-header-detail:has(.oi-result-tabs)>.oi-detail-header{flex:none}
#iba-oinfo .oi-header-detail:has(.oi-result-tabs)>.oi-po-site,#iba-oinfo .oi-header-detail:has(.oi-result-tabs)>.oi-po-sum{flex:none}
#iba-oinfo .oi-result-tabs button{color:#dcf5ff;background:#141d2a;border:1px solid #3f697a;border-radius:8px;padding:6px 10px;cursor:pointer}
#iba-oinfo .oi-result-tabs button[aria-pressed=true]{border:2px solid var(--oi-folder-color,#9ce6f3);background:#29394f}
#iba-oinfo .oi-result-tabs small{margin-left:5px;color:#c8e3ed}
@media(max-width:1050px){
  #iba-oinfo .oi-header-detail:has(.oi-result-tabs){flex-wrap:wrap}
  #iba-oinfo .oi-tab-rail{flex:1 1 260px}
}
#iba-oinfo .oi-result-back{align-self:flex-start;padding:3px 8px}
@media(max-width:520px){#iba-oinfo[data-stage=iris] .oi-head .oi-t{display:none}#iba-oinfo[data-stage=iris] .oi-orb{width:132px;height:132px}}
#iba-oinfo .oi-entry[aria-pressed=true]{background:rgba(224,176,79,.18);border-color:#E0B04F}
#iba-oinfo .oi-entry{border:0;background:none;color:inherit;padding:3px 5px;border-radius:5px;text-align:left;cursor:pointer;font:inherit}
@media(max-width:760px){#iba-oinfo .oi-po-layout{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(125px,.7fr) minmax(190px,1fr);overflow:auto}}
#iba-oinfo .oi-material{list-style:none;padding:0;margin:10px 0}
#iba-oinfo .oi-material li{padding:8px 0;border-bottom:1px solid rgba(255,255,255,.15)}
#iba-oinfo .oi-go{border:0;border-radius:11px;background:#E0B04F;color:#1B2030;font:800 13px Inter,sans-serif;padding:0 18px;cursor:pointer}
#iba-oinfo .oi-status{padding:2px 14px 10px;color:#9DA8BD;font-size:12.5px;min-height:20px}
#iba-oinfo .oi-vend{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px}
#iba-oinfo .oi-vend:empty{display:none}
/* p361 (martin): no title and no vendor chips - cleaner window */
#iba-oinfo .oi-t b,#iba-oinfo .oi-vend{display:none!important}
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
:is(#iba-oinfo,#iba-office-iris-workspace) .oi-fold .oi-fold-site{font-size:12px;font-weight:650;opacity:1;margin-top:3px}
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
#iba-oinfo .oi-lpo-only{border:1px solid rgba(127,138,160,.35);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
#iba-oinfo .oi-lpo-only p{margin:0;font-size:13px}
#iba-oinfo .oi-lpo-only button{padding:8px 14px;border-radius:8px;border:1px solid rgba(63,184,200,.6);background:rgba(63,184,200,.12);color:#9FE8F0;font:inherit;font-weight:600;cursor:pointer}
#iba-oinfo .oi-none{color:#7F8AA0;font-size:12.5px;padding:2px 0 4px}
#iba-oinfo .oi-list{display:flex;flex-direction:column;gap:6px}
#iba-oinfo .oi-lh{display:flex;justify-content:space-between;align-items:center;gap:8px;font:800 12px Inter,sans-serif;color:#E0B04F;margin-top:2px}
#iba-oinfo .oi-lh input{background:rgba(0,0,0,.35);border:1px solid rgba(255,255,255,.14);color:#EEF2FA;border-radius:8px;padding:5px 9px;font:600 12px Inter,sans-serif;width:200px;max-width:50%}
#iba-oinfo .oi-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 10px}
#iba-oinfo .oi-row .l{min-width:0}
#iba-oinfo .oi-row .l b{font-size:13px}
#iba-oinfo .oi-row .l small{display:block;color:#9DA8BD;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-oinfo [data-entry-row],#iba-oinfo [data-g-entry-row]{cursor:pointer}
#iba-oinfo .oi-row:has(.oi-entry[aria-pressed=true]){background:rgba(224,176,79,.12);border-color:#E0B04F}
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
/* p364 (martin): the search scan used short, wide folders that then jumped to the tall result folders; now the same folder size and look as the results */
#iba-oinfo .oi-scan{width:min(760px,100%);margin:0 auto;box-sizing:border-box;grid-template-columns:repeat(auto-fit,minmax(150px,230px));justify-content:center;gap:12px;padding:12px 0 5px}
#iba-oinfo .oi-cab{height:105px;box-sizing:border-box;place-items:end start;padding:11px;border-radius:4px 12px 12px 12px;background:#203043;color:var(--oi-scan-color,#d2edf5);border:1px solid var(--oi-scan-color,#527889);font:800 14px Inter,sans-serif;box-shadow:0 6px 16px rgba(0,0,0,.3)}
#iba-oinfo .oi-cab::before{top:-8px;width:46%;height:12px;border-radius:6px 6px 0 0;background:var(--oi-scan-color,#527889)}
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

let el = null, orb = null, st = { scope: '', q: '', hits: [], source: [], vendors: [], vendor: '', dept: '', po: '', entry: null, older: false, ask: null, msg: '', sent: {} };
function ensureStyles() {
  if (!document.getElementById('iba-oinfo-css')) { const s = document.createElement('style'); s.id = 'iba-oinfo-css'; s.textContent = CSS; document.head.appendChild(s); }
}
function build() {
  const host = document.getElementById('iba-office'); if (!host) return null;
  if (el && el.isConnected) return el;
  ensureStyles();
  el = document.createElement('div'); el.id = 'iba-oinfo'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'IBA Information');
  el.innerHTML = `<div class="oi-win">
    <div class="oi-head"><div class="oi-bot"><i><b></b><b></b></i></div><div class="oi-t"><b>IBA Information</b><span>Search invoices or material jobs by reference.</span></div><canvas class="oi-orb" width="240" height="240" aria-hidden="true"></canvas><div class="oi-header-detail" hidden></div><button type="button" class="oi-x" aria-label="Close">✕</button></div>
    <nav class="oi-scope" aria-label="Search area"><button type="button" data-scope="invoice" aria-pressed="false">Invoice</button><button type="button" data-scope="material" aria-pressed="false">Material Stock</button></nav><div class="oi-status" aria-live="polite"></div>
    <form autocomplete="off" hidden><input type="search" aria-label="Search invoices"><button type="button" class="oi-clear" title="Clear the search and the folders">Clear</button><button type="submit" class="oi-go">Ask</button></form>
    <div class="oi-vend"></div>
    <div class="oi-body"><div class="oi-left"><p class="oi-empty">Choose Invoice or Material Stock to start.</p></div></div></div>`;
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
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !irisHost) { e.stopPropagation(); close(); } });
  return el;
}

// ---------------------------------------------------------------- search
function me() { const d = D(); return d ? d.me() : ''; }
function setStage(stage, state = 'idle') {
  if (el.classList.contains('oi-in-iris') && !el.closest('dialog[open]')) { unmount(); return; } // p376: IRIS was closed: never float the folders over the office
  el.dataset.stage = stage;
  const detail = el.querySelector('.oi-header-detail');
  detail.hidden = stage !== 'detail';
  if (detail.hidden) detail.replaceChildren();
  if (stage === 'iris') {
    if (!orb) orb = D()?.irisOrb?.(el.querySelector('.oi-orb')) || null;
    orb?.set(state);
  } else { orb?.stop(); orb = null; }
}
function info(r) { const d = D(); return d ? d.poInfo(r.po, r) : { vendor: '', site: '' }; }
function folderSites(values) {
  const sites = [...new Set(values.map(value => String(value || '').trim().replace(/^Site\s+/i, '')).filter(Boolean))];
  if (!sites.length) return '';
  return `<small class="oi-fold-site">${sites.length > 1 ? 'Sites ' : 'Site '}${esc(sites.join(' · '))}</small>`;
}
function when(r) { const d = D(); return d ? d.dateOf(r) : 0; }
function deptOf(r) {
  const s = String(r.status || '').trim();
  if (r.job) return 'rec';
  if (SKIP_ST.test(s)) return '';
  if (ACC_ST.test(s)) return 'acc';
  if (/^new entry$/i.test(s)) return 'rec';
  if (/^in process$/i.test(s)) return 'mgmt';
  if (APPROVAL_ST.test(s)) return 'approval';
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
let referenceRequest = 0;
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
// p466 (martin): a PO with no invoice in the system (old POs before mid-2025 were cleared, or a new PO) still has its LPO scan:
// "No matching records" for a PO number offers LPO PDF straight from Proc - LPO (same viewer as the LPO button on a row).
let lastTerm = '';
function lpoOffer(term) {
  const po = String(term || '').trim().replace(/^(?:lpo|po)[\s#:-]*/i, '').toUpperCase();
  const left = el && el.querySelector('.oi-left');
  if (!left || !/^\d{3,8}$/.test(po) || !window.ibaPdfPanel?.open) return false;
  left.querySelector('.oi-lpo-only')?.remove();
  const card = document.createElement('div'); card.className = 'oi-lpo-only';
  card.innerHTML = '<p>No invoices for <b>PO ' + esc(po) + '</b> in the system. The LPO scan can still be opened.</p><button type="button" class="pdf"><i class="fa-solid fa-file-pdf"></i> LPO PDF</button>';
  card.querySelector('button').addEventListener('click', () => {
    let site = ''; try { site = String(((0, eval)('typeof allPOData !== "undefined" && allPOData ? allPOData : null') || {})[po]?.['Project ID'] || ''); } catch (_) {}
    window.ibaPdfPanel.open({ kind: 'LPO', name: '', po, site, invEntryID: '', title: 'LPO · PO ' + po });
  });
  left.append(card); return true;
}
async function search(q, scope = st.scope) {
  if (searching) return;
  if (window.ibaReportsBot?.wants(q)) { window.ibaReportsBot.open(String(q).trim()); return; } // p628: Reports bot (Epicor CSV)
  lastTerm = String(q || '');
  if (!scope) { setStatus('Choose Invoice or Material Stock first.'); return; }
  if (scope === 'invoice' && isGuest()) {
    const request = referenceRequest;
    const all = !!window.ibaOfficeGuest?.() || await window.ibaInformationAccess?.canSearchAll(); // p379: AI Office access = full IBA Information
    if (request !== referenceRequest || el.hidden) return;
    if (!all) return guestSearch(referenceTerm(q));
  }
  if (searching) return;
  searching = true;
  const req = ++referenceRequest;
  q = q.trim().replace(/[?!.]+$/, '');
  const fix = scope === 'material' && q.match(/^fix\s+transfer(?:\s+(.+))?$/i);
  if (fix) {
    searching = false;
    if (isGuest()) { setStatus('No matching records found.'); return; }
    if (fix[1] && !trfId(fix[1])) { setStatus('Enter an exact transfer ID, such as TRF-1295.'); return; }
    openTrFix(trfId(fix[1])); return;
  }
  if (scope === 'material') {
    searching = false;
    await searchMaterial(referenceTerm(q), req);
    return;
  }
  q = referenceTerm(q);
  st = Object.assign(st, { q, hits: [], direct: [], source: [], vendors: [], vendor: '', dept: '', po: '', entry: null, older: false, ask: null, msg: '' });
  window.ibaPdfPanel?.close();
  const bot = el.querySelector('.oi-bot'), left = el.querySelector('.oi-left');
  setStage('iris', 'think');
  bot.classList.add('look'); setStatus('Looking through the cabinets…'); el.querySelector('.oi-vend').innerHTML = '';
  paintCabinetScan(left);
  try { window.ibaOfficeKioskBusy = true; } catch (_) {}
  const d = D(); if (d && d.log) d.log(`You asked the info robot: "${esc(q)}"`);
  const t0 = Date.now();
  let hits = [], source = [];
  try {
    source = isGuest() ? await d.guestInformationRows() : d.rows().concat(d.jobs());
    if (isGuest() && !source.length) { searching = false; try { window.ibaOfficeKioskBusy = false; } catch (_) {} return guestSearch(referenceTerm(q)); } // p379: invoice copy not readable on this login -> the simple search
    hits = match(q, source);
    if (d?.searchReceptionRecords) {
      const initial = hits.map(row => ({ row }));
      hits = (await d.searchReceptionRecords(initial, q)).map(result => result.row);
    }
  } catch (e) { console.warn('[info robot] search', e); }
  if (!isGuest()) loadSent(); // your sent requests (small, chat database)
  // p511 Direct approval: a PO number also looks in the Direct database (own folder, not mixed with invoices)
  let direct = [];
  if (/^\d{3,}$/.test(q) && window.ibaDirect && window.ibaDirect.ready()) { try { direct = await window.ibaDirect.searchPo(q); } catch (e) { console.warn('[info robot] direct', e); } }
  await new Promise((ok) => setTimeout(ok, Math.max(0, 1150 - (Date.now() - t0))));
  if (req !== referenceRequest || el.hidden) return;
  bot.classList.remove('look'); try { window.ibaOfficeKioskBusy = false; } catch (_) {}
  orb?.set('idle');
  if (!hits.length) { const lp = lpoOnlyRow(q); if (lp) hits = [lp]; } // p466 (martin): PO with no invoice -> one row with only the LPO scan
  st.hits = hits; st.source = source; st.direct = direct;
  const cnt = {}; hits.forEach((r) => { const v = info(r).vendor || '(no vendor)'; cnt[v] = (cnt[v] || 0) + 1; });
  st.vendors = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map((v) => [v, cnt[v]]);
  searching = false; paint();
}
async function searchMaterial(q, request) {
  setStage('iris', 'think');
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
  } finally { if (request === referenceRequest && !el.hidden) orb?.set('idle'); }
}
function setStatus(t) { const s = el && el.querySelector('.oi-status'); if (s) s.innerHTML = t; }
function shown() { return st.vendor ? st.hits.filter((r) => (info(r).vendor || '(no vendor)') === st.vendor) : st.hits; }
function resultGroups() {
  const groups = new Map(), exact = exactPoSearch();
  const labels = { 'for srv': 'For SRV · Site', 'srv done': 'SRV Done', 'ceo approval': 'CEO Approval', 'for approval': 'For Approval', approved: 'Approved', 'in process': 'In Process', 'for accounts': 'SRV Releases', 'under review': 'Under Review', 'on hold': 'On Hold' };
  for (const row of shown()) {
    const dept = row.lpoOnly ? LPO_DEPT : DEPTS.find((item) => item.id === deptOf(row));
    if (!dept) continue;
    const status = norm(row.status), label = row.job ? 'Reception / WorkDesk' : labels[status] || (/^(ipc application|ipc processed|report)$/.test(status) ? 'WorkDesk · QS' : dept.name);
    const older = !exact && dept.id === 'acc' && when(row) > 0 && when(row) < Date.now() - ACC_DAYS * DAY;
    const name = older ? 'Older Accounts records' : label;
    const id = norm(name);
    if (!groups.has(id)) groups.set(id, { id, name, col: dept.col, rows: [] });
    groups.get(id).rows.push(row);
  }
  return [...groups.values()];
}
function exactPoSearch() { return /^\d+$/.test(st.q) && st.hits.some((row) => String(row.po) === st.q); }
function isSelectedPo(row) { return String(row.po) === String(st.po); }
function resultTabs(selected, groups) {
  const button = (label, total, attr, value, active, color) => `<button type="button" ${attr}="${esc(value)}" aria-pressed="${active}" style="--oi-folder-color:${color}">${esc(label)} <small>${total}</small></button>`;
  if (exactPoSearch()) return groups.filter((g) => g.rows.some(isSelectedPo)).map((g) => button(g.name, g.rows.filter(isSelectedPo).length, 'data-status-tab', g.id, selected.id === g.id, g.col)).join('');
  return groupPos(selected.rows).map(({ po, rows }) => button('PO ' + po, rows.length, 'data-po-folder', po, String(st.po) === po, selected.col)).join('');
}
let tabRailResize = null;
function tabRail(label, tabs) {
  return `<div class="oi-tab-rail">
    <button type="button" class="oi-tab-arrow" aria-label="Scroll tabs left" title="Scroll left" disabled>‹</button>
    <nav class="oi-result-tabs" aria-label="${esc(label)}">${tabs}</nav>
    <button type="button" class="oi-tab-arrow" aria-label="Scroll tabs right" title="Scroll right" disabled>›</button>
  </div>`;
}
function bindTabRail() {
  tabRailResize?.disconnect();
  const rail = el.querySelector('.oi-header-detail .oi-tab-rail');
  if (!rail) return;
  const nav = rail.querySelector('nav');
  const [back, next] = rail.querySelectorAll('.oi-tab-arrow');
  const update = () => {
    back.disabled = nav.scrollLeft < 2;
    next.disabled = nav.scrollWidth - nav.clientWidth - nav.scrollLeft < 2;
  };
  const move = direction => nav.scrollBy({ left: direction * Math.max(50, nav.clientWidth * .8), behavior: 'smooth' });
  back.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  nav.addEventListener('scroll', update, { passive: true });
  nav.addEventListener('wheel', event => {
    if (nav.scrollWidth > nav.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      const canMove = event.deltaY < 0 ? !back.disabled : !next.disabled;
      if (canMove) { event.preventDefault(); nav.scrollLeft += event.deltaY; }
    }
  }, { passive: false });
  tabRailResize = new ResizeObserver(update);
  tabRailResize.observe(nav);
  requestAnimationFrame(() => {
    if (!nav.isConnected) return;
    const active = nav.querySelector('[aria-pressed="true"]');
    if (active) {
      const a = active.getBoundingClientRect(), n = nav.getBoundingClientRect();
      nav.scrollTo({ left: nav.scrollLeft + a.left - n.left - (n.width - a.width) / 2, behavior: 'instant' });
    }
    update();
  });
}
function paint() {
  tabRailResize?.disconnect();
  const left = el.querySelector('.oi-left');
  const vend = el.querySelector('.oi-vend');
  const dirList = st.direct || [];
  if (!st.hits.length && !dirList.length) { setStatus('No matching records found.'); vend.innerHTML = ''; left.replaceChildren(); return; }
  if (st.dept === '__direct') return paintDirect(left, vend);
  st.vendor = ''; // p361: vendor chips removed, always all vendors
  vend.innerHTML = st.vendors.length > 1 ? `<button type="button" data-v=""${st.vendor ? '' : ' class="on"'}>All (${st.hits.length})</button>` + st.vendors.slice(0, 8).map(([v, n]) => `<button type="button" data-v="${esc(v)}"${st.vendor === v ? ' class="on"' : ''}>${esc(v)} (${n})</button>`).join('') : '';
  const groups = resultGroups();
  const name = st.vendor || (st.vendors.length === 1 ? st.vendors[0][0] : `"${st.q}"`);
  const nf = groups.length + (dirList.length ? 1 : 0);
  setStatus(`Found <b>${esc(name)}</b> in ${nf} folder${nf === 1 ? '' : 's'}.`);
  const selected = groups.find(x => x.id === st.dept);
  setStage(selected && st.po ? 'detail' : 'iris');
  if (selected) {
    const title = selected.name;
    if (st.po) {
      el.querySelector('.oi-header-detail').innerHTML = `<div class="oi-detail-header"><button type="button" class="oi-folder-back oi-result-back" data-po-back aria-label="${exactPoSearch() ? 'Back to status folders' : 'Back to PO folders'}">‹ Back</button>
        <h3>PO ${esc(st.po)} · ${esc(info(curList()[0] || { po: st.po }).vendor || title)}</h3>${neBtn(st.po)}</div>
        ${tabRail(exactPoSearch() ? 'Statuses for this PO' : 'POs in this status', resultTabs(selected, groups))}${PO_SUM}`;
      bindTabRail();
      poSum(st.po);
      left.innerHTML = '<div class="oi-po-layout iba-invtask-layout"><section class="oi-lst iba-invtask-work" aria-label="Invoice entries"></section><section class="oi-preview iba-invtask-preview" aria-label="PDF preview"><div class="oi-acts oi-docs"></div><div class="oi-paper iba-invtask-paper">Select an invoice to preview.</div></section></div>';
      paintList('');
    } else {
      const pos = groupPos(selected.rows);
      setStatus(`<b>${esc(title)}</b> · ${selected.rows.length} invoices in ${pos.length} PO${pos.length === 1 ? '' : 's'}.`);
      left.innerHTML = `<button type="button" class="oi-folder-back oi-result-back" aria-label="Back to status folders">‹ Back</button>
        <div class="oi-folders">${pos.map(({ po, rows }) => `<button type="button" class="oi-fold" data-po-folder="${esc(po)}" style="--oi-folder-color:${selected.col}"><span class="n">${rows.length}</span><b>PO ${esc(po)}</b><small>${esc(info(rows[0]).vendor || '')}</small>${folderSites(rows.map(row => info(row).site))}</button>`).join('')}</div>`;
    }
    left.scrollTop = 0;
    el.querySelector('.oi-folder-back')?.focus({ preventScroll: true });
    return;
  }
  const folder = (x) => {
    const first = x.rows[0];
    return `<button type="button" class="oi-fold" data-d="${esc(x.id)}" style="--oi-folder-color:${x.col}"><span class="n">${x.rows.length}</span><b>${esc(x.name)}</b><small>${esc(['PO ' + first.po, first.invNumber, info(first).vendor].filter(Boolean).join(' · '))}</small></button>`;
  };
  const dirFold = dirList.length ? `<button type="button" class="oi-fold" data-direct-fold style="--oi-folder-color:#7FE3D6"><span class="n">${dirList.length}</span><b>Direct approval</b><small>${esc(['PO ' + dirList[0].po, dirList[0].invNo, dirList[0].vendor].filter(Boolean).join(' · '))}</small></button>` : '';
  left.innerHTML = `<div class="oi-folders">${groups.map(folder).join('')}${dirFold}</div>`;
  left.scrollTop = 0;
}
// p511 (martin): Direct approval entries for the searched PO, as an extra folder (not part of the invoices)
function paintDirect(left, vend) {
  const X = window.ibaDirect, list = st.direct || [];
  setStage('iris');
  setStatus(`<b>Direct approval</b> · PO ${esc(st.q)} · ${list.length} entr${list.length === 1 ? 'y' : 'ies'} (not in Invoice Records).`);
  left.innerHTML = `<button type="button" class="oi-folder-back oi-result-back" aria-label="Back to status folders">‹ Back</button>
    <div class="oi-dir">${list.map((e, i) => `<div class="oi-dir-row"><div class="oi-dir-m"><b>${esc(e.invNo || 'Direct entry')} · QAR ${esc(X ? X.money(e.amount) : e.amount)}</b><small>${esc([e.vendor, e.site ? 'Site ' + e.site : ''].filter(Boolean).join(' · '))}</small><small>${esc(X ? X.statusLine(e) : e.status)}${e.esn ? ' · ESN ' + esc(e.esn) : ''}</small></div><button type="button" class="oi-result-back" data-direct-pdf="${i}">PDF</button></div>`).join('')}</div>`;
  left.scrollTop = 0;
  el.querySelector('.oi-folder-back')?.focus({ preventScroll: true });
}
// p364 (martin): PO VALUE / INVOICED / BALANCE on the header line, next to the close button
const PO_SUM = '<span class="oi-po-site" hidden></span><span class="oi-po-sum" hidden><span><small>PO VALUE</small><b></b></span><span><small>INVOICED</small><b></b></span><span><small>BALANCE</small><b></b></span></span>';
const poSums = new Map();
function poSite(po) { // p368 (martin): "Site 175 · Project name" as plain text before the totals
  let p = null; try { p = (0, eval)('typeof allPOData !== "undefined" && allPOData ? allPOData : null')?.[po] || null; } catch (_) {}
  const row = (typeof curList === 'function' ? curList() : []).find((r) => String(r.po) === po) || { po };
  const id = String((p && p['Project ID']) || info(row).site || '').trim();
  let name = String((p && p['Project Name']) || '').trim();
  if (!name && id) { // p372 (martin): PO list has no project name -> the Sites list (site + description, same as Material Stock)
    let sites = null; try { sites = (0, eval)('typeof allSitesCSVData !== "undefined" && Array.isArray(allSitesCSVData) && allSitesCSVData.length ? allSitesCSVData : null'); } catch (_) {}
    if (!sites) { try { sites = JSON.parse(localStorage.getItem('cached_SITES') || '{}').data || []; } catch (_) { sites = []; } }
    const code = id.replace(/^Site\s+/i, '').toLowerCase();
    const hit = sites.find((x) => x && String(x.site || '').replace(/^Site\s+/i, '').trim().toLowerCase() === code);
    name = String((hit && hit.description) || '').trim();
  }
  return [id ? 'Site ' + id.replace(/^Site\s+/i, '') : '', name && name !== id ? name : ''].filter(Boolean).join(' · ');
}
async function poSum(po) {
  po = String(po || '').trim();
  const site = el && el.querySelector('.oi-header-detail .oi-po-site');
  if (site) { try { site.textContent = poSite(po); } catch (_) { site.textContent = ''; } site.hidden = !site.textContent;
    // p374: payments for this PO found in the Accounts emails (Irwin's PC, read once in Payments)
    const n = window.ibaPayEmail?.canSee?.() ? window.ibaPayEmail.count(po) : 0;
    if (n) { const b = document.createElement('button'); b.type = 'button'; b.className = 'oi-pay-btn'; b.textContent = `Payments (${n})`; b.title = 'Cheques and bank transfers for this PO (Accounts emails)'; b.onclick = (e) => { e.stopPropagation(); window.ibaPayEmail.open(po); }; site.append(' ', b); site.hidden = false; } }
  const box = () => el && el.querySelector('.oi-header-detail .oi-po-sum');
  if (!/^\d+$/.test(po) || !window.ibaTrack || !box()) return;
  let data = poSums.get(po);
  if (!data) {
    try { const result = await window.ibaTrack.search({ po }); data = result?.pos?.find((entry) => String(entry.po) === po); if (data) poSums.set(po, data); } catch (_) { data = null; }
  }
  const sum = box(); if (!sum || !data || !el.querySelector('.oi-detail-header h3')?.textContent.includes('PO ' + po)) return; // another PO opened meanwhile
  const values = [data.po_value, data.invoiced, data.balance];
  if (values.every((value) => value == null)) return;
  sum.querySelectorAll('b').forEach((cell, i) => { cell.textContent = values[i] == null ? '-' : 'QAR ' + values[i]; });
  sum.hidden = false;
}
function groupPos(rows) {
  const groups = new Map();
  for (const row of rows) {
    const po = String(row.po || '').trim();
    if (!po) continue;
    if (!groups.has(po)) groups.set(po, []);
    groups.get(po).push(row);
  }
  // p381 (martin): highest PO number first (= newest), lowest last
  const n = (po) => { const m = String(po).match(/\d+/); return m ? +m[0] : -1; };
  return [...groups].map(([po, rows]) => ({ po, rows })).sort((a, b) => n(b.po) - n(a.po) || String(b.po).localeCompare(String(a.po)));
}
function curList() {
  const department = resultGroups().find(group => group.id === st.dept)?.rows || [];
  if (!st.po) return department;
  if (exactPoSearch()) return department.filter(isSelectedPo).sort(bySerial);
  const po = String(st.po), records = new Map();
  for (const row of [...st.source, ...department]) {
    if (String(row.po) !== po || !deptOf(row)) continue;
    const id = `${row.job ? 'job' : 'invoice'}:${row.key || row.invEntryID || row.invNumber || ''}`;
    records.set(id, row);
  }
  return [...records.values()].sort(bySerial);
}
// p365 (martin): a PO's invoices by invoice serial, the last one (INV-23) on top, INV-01 at the bottom; new entries without a serial yet stay on top
function serialNo(r) { const m = /^inv-(\d+)$/i.exec(String(r.invEntryID || '').trim()); return m ? +m[1] : Infinity; }
function bySerial(a, b) { const x = serialNo(a), y = serialNo(b); return x !== y ? (y > x ? 1 : -1) : when(b) - when(a); }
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
  const pays = !r.job && window.ibaPayEmail?.canSee?.() ? window.ibaPayEmail.forInvoice(r) : []; // p378: paid rows stand out
  return `<div class="oi-row${pays.length ? ' oi-has-pay' : ''}" data-entry-row="${i}"><div class="l"><button type="button" class="oi-entry" data-select="${i}" aria-pressed="${st.entry === r}"><b>${esc([invoiceSerial(r), r.invNumber || (r.job ? 'new entry' : '')].filter(Boolean).join(' · ') || 'Invoice record')}</b></button><span class="oi-pill">${esc(r.job ? 'Reception' : norm(r.status) === 'for accounts' ? 'SRV Releases' : r.status || '')}</span>${askPill(r)}
      ${pays.map((p) => `<span class="oi-paid" title="${esc(p.subject || 'Payment')}">✓ PAID · ${esc(window.ibaPayEmail.label(p))}</span>`).join('')}
      <small>${r.lpoOnly ? esc([pi.vendor, pi.site ? 'site ' + pi.site : '', 'LPO scan only'].filter(Boolean).join(' · ')) + '</small>' : ''}${r.lpoOnly ? '<small hidden>' : ''}QAR ${esc(money(r.invValue))}${!r.lpoOnly && !r.job && window.ibaReleaseDate?.(r) ? ' · released <b>' + esc(window.ibaReleaseDate(r)) + '</b>' : ''}${/^(with accounts|paid)$/i.test(String(r.status || '').trim()) && !r.job ? '' : ' · with ' + esc(who || 'nobody')}${r.job && r.job.enteredBy ? ' · entered by <b>' + esc(r.job.enteredBy) + '</b>' : ''}${r.job ? ' · ' + esc(fmt(when(r))) : ''}</small></div>
    <div class="oi-acts">
      ${isGuest() ? '' : `      <button type="button" class="ask" data-ask="remind" data-i="${i}"${canAsk ? '' : ` disabled title="${esc(noAsk)}"`}>Remind</button><button type="button" class="now" data-ask="now" data-i="${i}"${canAsk ? '' : ` disabled title="${esc(noAsk)}"`}>Do this now</button>
      ${r.job ? '' : `<button type="button" data-edit="${i}" title="Edit this invoice here, without leaving the office">Edit</button>`}`}</div>${form}</div>`;
}
let lastFilter = '';
function paintList(filter) {
  lastFilter = filter || '';
  const box = el.querySelector('.oi-lst'); if (!box) return;
  const list = curList(); const t = norm(lastFilter);
  const pick = t ? list.filter((r) => { const pi = info(r); return [r.po, invoiceSerial(r), r.invNumber, pi.vendor, pi.site, r.attention, r.status, r.invValue].some((v) => norm(v).includes(t)); }) : list;
  const hadFocus = document.activeElement && document.activeElement.matches && document.activeElement.matches('.oi-lh input');
  box.innerHTML = `<div class="oi-lh"><span>${pick.length} record${pick.length === 1 ? '' : 's'}</span><input type="search" placeholder="Narrow this PO…" value="${esc(lastFilter)}" aria-label="Narrow the list"></div>
    ${st.msg ? `<div class="oi-msg${st.msg.bad ? ' bad' : ''}">${st.msg.html}</div>` : ''}<div class="oi-list">${pick.map((r) => rowHtml(r, list.indexOf(r))).join('') || '<div class="oi-none">Nothing matches.</div>'}</div>`;
  if (hadFocus) { const i = box.querySelector('.oi-lh input'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}
// p375/376: the payment proof (cheque / bank receipt from the Accounts emails) next to INV / SRV.
// Nothing matched yet = the button still works: it reads the emails now and says what it found.
function payButtons(row, index) {
  const P = window.ibaPayEmail; if (!P || !P.canSee?.() || st.entry?.job) return '';
  const pays = P.forInvoice(row).filter((p) => p.pdf);
  if (pays.length) return pays.map((p, k) => `<button type="button" class="pdf oi-pay-pdf" data-pv="PAY" data-pay="${k}" data-i="${index}" aria-pressed="false" title="${esc(P.label(p))}">PAY PDF${pays.length > 1 ? ' ' + (k + 1) : ''}</button>`).join('');
  if (!P.local?.()) return `<button type="button" class="pdf" disabled title="No payment shared for this invoice yet">PAY PDF</button>`; // p377: CEO / COO
  return `<button type="button" class="pdf oi-pay-none" data-pay-read data-i="${index}" title="No payment found for this invoice yet. Click to read the payment emails now.">PAY PDF</button>`;
}
function refreshPay() {
  const controls = el && el.querySelector('.oi-docs'); if (!controls || !st.entry) return;
  const index = curList().indexOf(st.entry); if (index < 0) return;
  controls.querySelectorAll('[data-pv="PAY"],[data-pay-read]').forEach((b) => b.remove());
  controls.insertAdjacentHTML('beforeend', payButtons(st.entry, index));
}
function selectEntry(index) {
  const row = curList()[index], controls = el.querySelector('.oi-docs');
  if (!row || !controls) return;
  if (st.entry === row && el.querySelector('.oi-paper #iba-pdfp:not([hidden])')) return;
  window.ibaPdfPanel?.close();
  st.entry = row;
  el.querySelector('.oi-paper').innerHTML = '<p class="oi-none">Choose INV PDF, SRV PDF or LPO PDF.</p>';
  for (const button of el.querySelectorAll('[data-select]')) button.setAttribute('aria-pressed', String(+button.dataset.select === index));
  controls.innerHTML = [['INV', hasName(row.invName)], ['SRV', hasName(row.srvName)], ['LPO', !!row.po]]
    .map(([kind, available]) => `<button type="button" class="pdf" data-pv="${kind}" data-i="${index}" aria-pressed="false"${available ? '' : ' disabled'}>${kind} PDF</button>`).join('') +
    payButtons(row, index);
  if (hasName(row.invName)) controls.querySelector('[data-pv="INV"]')?.click();
  else if (row.lpoOnly) controls.querySelector('[data-pv="LPO"]')?.click(); // p466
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


// ---------------------------------------------------------------- p384 (martin): Edit inside the office, no Invoice System window
function editEntry(r) {
  const idb = (() => { try { return (0, eval)('typeof invoiceDb !== "undefined" && invoiceDb ? invoiceDb : null'); } catch (_) { return null; } })();
  if (!idb) { alert('The invoice database is not ready.'); return; }
  document.getElementById('oi-edit')?.remove();
  const pi = info(r), dv = (() => { const t = Date.parse(r.invoiceDate || ''); if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const dlg = document.createElement('dialog'); dlg.id = 'oi-edit'; dlg.className = 'iba-off-box iba-scan-review iba-off-invedit';
  const F = [['invNumber', 'Invoice no.', r.invNumber], ['invoiceDate', 'Invoice date', dv, 'date'], ['invValue', 'Invoice value', r.invValue], ['amountPaid', 'Amount paid', r.amountPaid],
    ['invName', 'Invoice PDF name', r.invName, '', 'w'], ['srvName', 'SRV PDF name', r.srvName, '', 'w'], ['details', 'Details', r.details, '', 'w'], ['note', 'Note', r.note, '', 'w']];
  dlg.innerHTML = `<header><h3>Edit · PO ${esc(r.po)} · ${esc(r.invEntryID || r.invNumber || '')}</h3><button type="button" data-x>Close</button></header>
    <p>${esc(pi.vendor || '')}${pi.site ? ' · Site ' + esc(pi.site) : ''} · <b>${esc(r.status || '')}</b>${r.attention ? ' · with ' + esc(r.attention) : ''}. Saves straight to the invoice. Status and attention move with the office buttons.</p>
    <form class="iba-off-ie-grid" autocomplete="off">${F.map(([n, l, v, t, w]) => `<label${w ? ' class="w"' : ''}>${l}<input name="${n}"${t ? ' type="' + t + '"' : ''} value="${esc(n === 'invValue' || n === 'amountPaid' ? (v ? money(v) : '') : v || '')}"></label>`).join('')}
      <p role="status" class="iba-scan-status w"></p>
      <div class="iba-off-actions w"><button type="button" data-x>Cancel</button><button type="submit" class="iba-off-save">Save</button></div></form>`;
  (el && el.isConnected ? el : document.body).appendChild(dlg);
  const f = dlg.querySelector('form'), msgEl = dlg.querySelector('[role="status"]');
  dlg.querySelectorAll('[data-x]').forEach((x) => { x.onclick = () => dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = (n) => String(f.elements[n].value || '').trim(), numOk = (x) => !x || /^-?\d+(\.\d+)?$/.test(x);
    const upd = {}; F.forEach(([n]) => { upd[n] = (n === 'invValue' || n === 'amountPaid') ? v(n).replace(/[,\s]/g, '') : v(n); });
    if (!upd.invNumber) { msgEl.textContent = 'Fill in the invoice no.'; return; }
    if (!numOk(upd.invValue) || !numOk(upd.amountPaid)) { msgEl.textContent = 'Invoice value and amount paid must be numbers. Nothing was saved.'; return; }
    const btn = f.querySelector('[type="submit"]'); btn.disabled = true; msgEl.textContent = 'Saving…';
    try {
      const path = `invoice_entries/${r.po}/${r.key}`, orig = (await idb.ref(path).once('value')).val();
      if (!orig) throw new Error('This invoice no longer exists.');
      if (!upd.invoiceDate) upd.invoiceDate = orig.invoiceDate || '';
      const changed = Object.keys(upd).filter((k) => String(orig[k] ?? '') !== String(upd[k]));
      if (!changed.length) { dlg.close(); return; }
      const out = {}; changed.forEach((k) => { out[k] = upd[k]; });
      let me = ''; try { me = D()?.me?.() || ''; } catch (_) {}
      Object.assign(out, { lastUpdated: Date.now(), updatedBy: me });
      await idb.ref(path).update(out);
      try { await window.logInvoiceHistory?.(r.po, r.key, orig.status || '', `Edited in IBA Office by ${me} (${changed.join(', ')})`); } catch (_) {}
      try { const all = (0, eval)('typeof allInvoiceData !== "undefined" ? allInvoiceData : null'); if (all && all[r.po] && all[r.po][r.key]) Object.assign(all[r.po][r.key], out); window.__imInvoiceReportingDirty = true; } catch (_) {}
      Object.assign(r, out); dlg.close(); st.msg = { html: `Saved PO <b>${esc(r.po)}</b> ${esc(r.invNumber || '')} (${esc(changed.join(', '))}).` }; paintList(lastFilter);
    } catch (err) { msgEl.textContent = err.message || 'Could not save.'; btn.disabled = false; }
  });
  dlg.showModal(); f.elements.invNumber.focus();
}

// ---------------------------------------------------------------- clicks
function onClick(e) {
  if (e.target === el) { if (!irisHost) close(); return; }
  const b = e.target.closest('button');
  if (b && b.dataset.nePo) { e.preventDefault(); e.stopPropagation(); window.ibaOfficeNewEntry?.({ po: b.dataset.nePo }); return; } // p471 (martin): Add new entry on a found PO
  if (!b) {
    const row = e.target.closest('[data-entry-row]');
    if (row && !e.target.closest('a, input, textarea, select, label, .oi-form, [contenteditable]')) selectEntry(Number(row.dataset.entryRow));
    return;
  }
  if (b.disabled) return;
  if (b.classList.contains('oi-x')) return close();
  if (b.classList.contains('oi-clear')) return clear();
  if (b.dataset.scope) { if (st.scope !== b.dataset.scope) setScope(b.dataset.scope); el.querySelector('form input').focus(); return; }
  if (b.hasAttribute('data-v')) { st.vendor = b.getAttribute('data-v'); st.dept = ''; st.po = ''; st.entry = null; st.older = false; st.ask = null; st.msg = ''; window.ibaPdfPanel?.close(); return paint(); }
  if (b.hasAttribute('data-po-folder')) {
    st.po = b.dataset.poFolder; st.entry = null; st.ask = null; st.msg = '';
    window.ibaPdfPanel?.close(); return paint();
  }
  if (b.hasAttribute('data-status-tab')) {
    st.dept = b.dataset.statusTab; st.entry = null; st.ask = null; st.msg = '';
    window.ibaPdfPanel?.close(); return paint();
  }
  if (b.classList.contains('oi-folder-back')) {
    if (b.hasAttribute('data-po-back')) {
      const previousPo = st.po, previousGroup = st.dept, exact = exactPoSearch();
      if (exact) st.dept = '';
      st.po = ''; st.entry = null; st.ask = null; st.msg = '';
      window.ibaPdfPanel?.close(); paint();
      [...el.querySelectorAll(exact ? '[data-d]' : '[data-po-folder]')].find(folder => exact ? folder.dataset.d === previousGroup : folder.dataset.poFolder === previousPo)?.focus({ preventScroll: true });
      return;
    }
    const previous = st.older ? 'acc' : st.dept;
    const older = String(st.older);
    st.dept = ''; st.older = false; st.ask = null; st.msg = '';
    window.ibaPdfPanel?.close();
    paint();
    [...el.querySelectorAll('.oi-fold')].find(folder => folder.dataset.d === previous && folder.dataset.older === older)?.focus({ preventScroll: true });
    return;
  }
  if (b.hasAttribute('data-direct-fold')) { st.dept = '__direct'; st.po = ''; window.ibaPdfPanel?.close(); return paint(); }
  if (b.hasAttribute('data-direct-pdf')) { const x = (st.direct || [])[+b.dataset.directPdf]; if (x && window.ibaDirect) window.open(window.ibaDirect.pdfUrl(x.pdfName), '_blank', 'noopener'); return; }
  if (b.hasAttribute('data-d')) {
    st.dept = b.dataset.d; st.po = exactPoSearch() ? st.q : ''; st.entry = null; st.ask = null; st.msg = '';
    return paint();
  }
  if (b.hasAttribute('data-select')) return selectEntry(+b.dataset.select);
  if (b.hasAttribute('data-cancel')) { st.ask = null; return paintList(lastFilter); }
  if (!isGuest() && b.hasAttribute('data-send')) return send(+b.getAttribute('data-send'));
  const i = b.hasAttribute('data-i') ? +b.getAttribute('data-i') : b.hasAttribute('data-open') ? +b.getAttribute('data-open') : b.hasAttribute('data-edit') ? +b.getAttribute('data-edit') : -1;
  const r = i >= 0 ? curList()[i] : null; if (!r) return;
  if (!isGuest() && b.hasAttribute('data-edit')) return editEntry(r); // p384
  if (!isGuest() && b.hasAttribute('data-open')) { const d = D(); close(); if (d && d.openRecords) d.openRecords(r.po); return; }
  if (b.hasAttribute('data-pay-read')) {
    const host = el.querySelector('.oi-paper'), say = (t) => { if (host) host.innerHTML = '<p class="oi-none">' + t + '</p>'; };
    window.ibaPdfPanel?.close(); b.disabled = true; say('Reading the payment emails in DC Files\\Email…');
    window.ibaPayEmail.build((t) => say(esc(t))).then(() => {
      refreshPay(); const pay = el.querySelector('.oi-docs [data-pv="PAY"]');
      if (pay) pay.click(); else say('No payment email matches this invoice yet (PO ' + esc(r.po) + ', QAR ' + esc(r.invValue) + '). Open Other actions > Payments to see every email for this PO.');
    }).catch((e) => { b.disabled = false; say(esc(e.message || 'Could not read the payment emails.') + ' Run Install print helper.bat once, then try again.'); });
    return;
  }
  if (b.dataset.pv === 'PAY') {
    const p = window.ibaPayEmail?.forInvoice(r).filter((x) => x.pdf)[+b.dataset.pay || 0], host = el.querySelector('.oi-paper');
    if (p && host) { window.ibaPdfPanel?.close(); host.replaceChildren(); for (const tab of el.querySelectorAll('.oi-docs [data-pv]')) tab.setAttribute('aria-pressed', String(tab === b)); window.ibaPayEmail.preview(p, host, `PAY · PO ${r.po} · ${window.ibaPayEmail.label(p)}`); }
    return;
  }
  if (b.dataset.pv) {
    const P = window.ibaPdfPanel; const pi = info(r);
    const name = b.dataset.pv === 'INV' ? r.invName : b.dataset.pv === 'SRV' ? r.srvName : '';

    if (P) {
      const host = el.querySelector('.oi-paper');
      if (host) { P.close(); host.replaceChildren(); }
      for (const tab of el.querySelectorAll('.oi-docs [data-pv]')) tab.setAttribute('aria-pressed', String(tab === b));
      P.open({ host, kind: b.dataset.pv, name, po: r.po, site: pi.site, invEntryID: r.invEntryID || '', title: `${b.dataset.pv} · PO ${r.po}${r.invNumber ? ' · ' + r.invNumber : ''}` });
    }
    return;
  }
  if (!isGuest() && b.dataset.ask) { st.ask = st.ask && st.ask.i === i && st.ask.kind === b.dataset.ask ? null : { i, kind: b.dataset.ask }; st.msg = ''; paintList(lastFilter); const t = el.querySelector('.oi-form textarea'); if (t) t.focus(); }
}

function setScope(scope, value = el.querySelector('form input').value) {
  referenceRequest++; searching = false;
  setStage('iris');
  st = Object.assign(st, { scope, q: '', hits: [], source: [], vendors: [], vendor: '', dept: '', po: '', entry: null, older: false, ask: null, msg: '' });
  const form = el.querySelector('form'), input = form.querySelector('input');
  form.hidden = !scope;
  input.value = value;
  input.placeholder = scope === 'material' ? 'Item, code, vehicle or transfer' : 'Vendor, PO, invoice no. or site';
  input.setAttribute('aria-label', scope === 'material' ? 'Search Material Stock' : 'Search invoices');
  for (const button of el.querySelectorAll('[data-scope]')) button.setAttribute('aria-pressed', String(button.dataset.scope === scope));
  el.querySelector('.oi-bot').classList.remove('look');
  window.ibaOfficeKioskBusy = false;
  window.ibaPdfPanel?.close();
  setStatus(''); el.querySelector('.oi-vend').replaceChildren();
  el.querySelector('.oi-left').innerHTML = `<p class="oi-empty">${scope === 'invoice' ? 'Search by vendor, PO, invoice number or site.' : scope === 'material' ? 'Search by item, code, vehicle or transfer.' : 'Choose Invoice or Material Stock to start.'}</p>`;
}
function clear() {
  setScope(st.scope, '');
  if (st.scope) el.querySelector('form input').focus();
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
function paintGuestFolders(selected, poIndex = null) {
  tabRailResize?.disconnect();
  const left = el.querySelector('.oi-left');
  setStage(poIndex === null ? 'iris' : 'detail');
  const folder = guestFolders.find((item) => item.id === selected);
  const title = (item) => '<span class="n">' + item.count + '</span><b>' + esc(item.name) + '</b>';
  if (!folder) {
    left.innerHTML = '<div class="oi-folders">' + guestFolders.map((item) =>
      '<button type="button" class="oi-fold" data-g-folder="' + item.id + '" style="background:' + item.col + '">' + title(item) + '</button>'
    ).join('') + '</div>';
  } else if (poIndex !== null && folder.pos?.includes(poIndex)) {
    const po = gPos[poIndex];
    el.querySelector('.oi-header-detail').innerHTML = `<div class="oi-detail-header"><button type="button" class="oi-folder-back oi-result-back" data-g-folder="${esc(folder.id)}" aria-label="Back to PO folders">‹ Back</button><h3>PO ${esc(po.po)} · ${esc(po.vendor || '')}</h3>${neBtn(po.po)}</div>
      ${tabRail('POs in this status', folder.pos.map(i => `<button type="button" data-g-po="${i}" data-g-dept="${esc(folder.id)}" aria-pressed="${i === poIndex}" style="--oi-folder-color:${folder.col}">PO ${esc(gPos[i].po)}</button>`).join(''))}${PO_SUM}`;
    bindTabRail();
    poSum(po.po);
    left.innerHTML = `
      <div class="oi-po-layout iba-invtask-layout"><div class="oi-g iba-invtask-work"><ul>${po.items.map((item, i) => `<li${item.kind === 'invoice' ? ` data-g-entry-row="${poIndex}:${i}"` : ''}><div><button type="button" data-g-select="${poIndex}:${i}"${item.kind === 'invoice' ? '' : ' disabled'}>${esc(item.invoice_no || item.label || item.status || 'New entry')}</button><small>${esc([item.status, item.with ? 'with ' + item.with : '', item.value ? 'QAR ' + item.value : ''].filter(Boolean).join(' · '))}</small></div></li>`).join('')}</ul></div>
      <section class="oi-preview iba-invtask-preview" aria-label="PDF preview"><div class="oi-acts oi-docs"></div><div class="oi-paper iba-invtask-paper">Select an invoice to preview.</div></section></div>`;
  } else if (folder.pos) {
    left.innerHTML = `<button type="button" class="oi-folder-back" data-g-folder="">‹ Back to departments</button><h3>${esc(folder.name)}</h3><div class="oi-folders">${folder.pos.map((i) => `<button type="button" class="oi-fold" data-g-po="${i}" data-g-dept="${esc(folder.id)}" style="background:${folder.col}"><b>PO ${esc(gPos[i].po)}</b><small>${esc(gPos[i].vendor || '')}</small>${folderSites([gPos[i].site])}</button>`).join('')}</div>`;
  } else {
    left.innerHTML = '<div class="oi-open-folder"><aside><button type="button" class="oi-folder-back" data-g-folder="">‹ Back to folders</button>' +
      '<div class="oi-fold oi-folder-selected" style="background:' + folder.col + '">' + title(folder) + '</div></aside>' +
      '<div class="oi-lst oi-g"><h4>' + esc(folder.name) + '</h4><ul>' + folder.html + '</ul></div></div>';
  }
  left.scrollTop = 0;
}
function gMatch(x, q) { return [x.po, x.ref, x.vendor, x.site, x.status, x.attention, x.control, x.product, x.from, x.to, x.step, x.type].some((v) => norm(v).includes(q)); }
async function guestSearch(q) {
  if (searching) return; searching = true;
  q = q.trim().replace(/[?!.]+$/, ''); const req = ++referenceRequest;
  window.ibaPdfPanel?.close();
  const bot = el.querySelector('.oi-bot'), left = el.querySelector('.oi-left');
  setStage('iris', 'think');
  bot.classList.add('look'); setStatus('Searching records…'); el.querySelector('.oi-vend').innerHTML = '';
  paintCabinetScan(left, [...DEPTS.map((dept) => dept.name), 'My tasks']);
  const t0 = Date.now(), nq = norm(q), digits = /^\d{4,}$/.test(q);
  let work = null, track = null;
  await Promise.all([
    (async () => { try { work = window.ibaMyWork ? await window.ibaMyWork(4000) : null; } catch (e) { console.warn('[info guest] my work', e); } })(),
    (async () => { if (!window.ibaTrack) return; try { track = await window.ibaTrack.search({ ...(digits ? { po: q } : { vendor: q }), documentPreview: true }); } catch (e) { track = { mode: 'error', message: 'The site search failed. Try again.' }; console.warn('[info guest] track', e); } })(),
  ]);
  await new Promise((ok) => setTimeout(ok, Math.max(0, 900 - (Date.now() - t0))));
  if (req !== referenceRequest || el.hidden) return;
  bot.classList.remove('look'); searching = false; orb?.set('idle');
  gTasks = ((work && work.tasks) || []).filter((x) => x.kind === 'invoice' && gMatch(x, nq)).slice(0, 60);
  gPos = track && track.mode === 'pos' ? track.pos || [] : [];
  guestFolders = [];
  if (gTasks.length) {
    const html = gTasks.map((x, i) => `<li><div><b>PO ${esc(x.po)}${x.ref ? ' · ' + esc(x.ref) : ''}</b><small>${[x.vendor, x.status, x.site ? 'Site ' + x.site : ''].filter(Boolean).map(esc).join(' · ')}</small></div><button type="button" data-g-task="${i}">Open</button></li>`).join('');
    guestFolders.push({ id: 'tasks', name: 'My tasks', col: '#C9B6FF', count: gTasks.length, html });
  }
  DEPTS.forEach((dept) => {
    let count = 0;
    const pos = [];
    gPos.forEach((p, pi) => {
      const records = p.items.filter((item) => deptOf(item) === dept.id);
      if (!records.length) return;
      count += records.length;
      pos.push(pi);
    });
    if (count) guestFolders.push({ ...dept, name: dept.id === 'me' ? 'Finance' : dept.name, count, pos });
  });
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
    setStatus(suggestions.length ? '' : (track?.mode === 'error' ? 'Search unavailable. Try again.' : 'No matching records found.'));
    if (!suggestions.length && track?.mode !== 'error') lpoOffer(q);
  }
}
function guestDocumentButtons(item, poIndex, itemIndex) {
  const key = poIndex + ':' + itemIndex;
  return [['INV', hasName(item.invName)], ['SRV', hasName(item.srvName)]].map(([kind, available]) =>
    '<button type="button" data-g-pdf="' + key + '" data-g-kind="' + kind + '"' +
    (available ? '' : ' disabled title="No scan available"') + '>' + kind + '</button>'
  ).join('');
}
function guestClick(e) {
  const b = e.target.closest('[data-g-folder],[data-g-task],[data-g-vendor],[data-g-pdf],[data-g-po],[data-g-select],[data-g-entry-row]'); if (!b) return false;
  if (b.hasAttribute('data-g-po')) { window.ibaPdfPanel?.close(); paintGuestFolders(b.dataset.gDept, Number(b.dataset.gPo)); el.querySelector('.oi-folder-back')?.focus(); return true; }
  if (b.hasAttribute('data-g-select') || b.hasAttribute('data-g-entry-row')) {
    if (b.disabled) return true;
    if (b.dataset.gEntryRow && e.target.closest('button, a, input, textarea, select, label')) return false;
    const [poIndex, itemIndex] = (b.dataset.gSelect || b.dataset.gEntryRow).split(':').map(Number), item = gPos[poIndex]?.items[itemIndex];
    if (!item) return true;
    window.ibaPdfPanel?.close();
    el.querySelector('.oi-paper').innerHTML = '<p class="oi-none">Choose INV or SRV to preview the selected invoice.</p>';
    el.querySelector('.oi-docs').innerHTML = guestDocumentButtons(item, poIndex, itemIndex);
    if (hasName(item.invName)) el.querySelector('.oi-docs [data-g-kind="INV"]')?.click();
    return true;
  }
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
  if (b.dataset.gPdf) {
    const [poIndex, itemIndex] = b.dataset.gPdf.split(':').map(Number);
    const po = gPos[poIndex], item = po?.items[itemIndex], kind = b.dataset.gKind;
    if (b.disabled || !item || !['INV', 'SRV', 'LPO'].includes(kind)) return true;
    const name = kind === 'INV' ? item.invName : kind === 'SRV' ? item.srvName : '';
    if (kind !== 'LPO' && !hasName(name)) return true;
    if (!window.ibaPdfPanel) { setStatus('PDF preview is unavailable. Reload and try again.'); return true; }
    const host = el.querySelector('.oi-paper');
    if (host) { window.ibaPdfPanel.close(); host.replaceChildren(); }
    window.ibaPdfPanel.open({ host,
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
        if (q && st.scope) search(q);
      } catch (error) { setStatus(esc(window.ibaInformationAccess?.signInError(error) || 'Could not sign in. Try again.')); }
    });
    el.querySelector('form').append(sign);
    el.querySelector('.oi-left').innerHTML = '<p class="oi-empty">Type a vendor, PO number or transfer reference and press Search.</p>';
    el.addEventListener('click', (e) => { if (guestClick(e)) e.stopImmediatePropagation(); }, true);
    el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); e.stopImmediatePropagation(); const q = el.querySelector('form input').value.trim(); if (q) search(q); }, true);
  }
  return true;
}
// p536 (martin: an HR-only account must not see invoices or Material Stock here): Settings > Page access decides.
// AI Office tab: "IBA Information: Invoice search" and "IBA Information: Material Stock search". No rule = both, as before.
function paScopes() {
  const PA = window.ibaPageAccess; let inv = null, mat = null;
  try { inv = PA && PA.can ? PA.can('office-info') : null; mat = PA && PA.can ? PA.can('office-mat') : null; } catch (_) {}
  return { invoice: inv !== false, material: mat !== false };
}
function allowed() { const a = paScopes(); return a.invoice || a.material; }
function open(q) {
  const ok = paScopes();
  if (!ok.invoice && !ok.material) { try { (window.showToast || window.alert)('IBA Information is not on for your account.'); } catch (_) {} return; }
  if (!(isGuest() ? guestBuild() : build())) return;
  el.hidden = false; setScope('', q || '');
  el.querySelectorAll('[data-scope]').forEach((b) => { b.hidden = !ok[b.dataset.scope]; });
  if (!ok.invoice || !ok.material) { setScope(ok.invoice ? 'invoice' : 'material', q || ''); return; }
  el.querySelector('[data-scope="invoice"]').focus();
  if (!isGuest()) loadSent();
}
function close() { tabRailResize?.disconnect(); if (!el) return; referenceRequest++; searching = false; el.hidden = true; orb?.stop(); orb = null; try { window.ibaOfficeKioskBusy = false; } catch (_) {} if (window.ibaPdfPanel) window.ibaPdfPanel.close(); }
window.addEventListener('iba-pay-email', () => { if (el && !el.hidden && el.querySelector('.oi-lst')) { paintList(lastFilter); if (st.po) poSum(st.po); refreshPay(); } }); // p375: payments read in the background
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
// p372 (martin): IRIS in his office hands invoice searches here, so both browse the same way
// (vendor -> site folders -> PO folders -> PO with sibling PO tabs, invoices newest on top, INV/SRV/PO preview, totals).
// Shown INSIDE the IRIS window (martin: "it should feel I never left IRIS"): the same element is moved into
// IRIS and gets class oi-in-iris (no own title/orb/scope/ask box: IRIS's ask box drives it). unmount() puts it back.
let irisHost = null;
function searchInvoice(q, host, before) {
  if (!build()) return false;
  if (host && !host.closest('dialog[open]')) return false; // p376: only inside an open IRIS window
  if (host && el.parentElement !== host) { host.insertBefore(el, before && before.parentElement === host ? before : null); irisHost = host; el.classList.add('oi-in-iris'); }
  el.hidden = false; setScope('invoice', String(q || ''));
  if (!isGuest()) loadSent();
  if (String(q || '').trim()) void search(String(q), 'invoice');
  return true;
}
function unmount() {
  tabRailResize?.disconnect();
  if (!el || (!irisHost && !el.classList.contains('oi-in-iris'))) return;
  irisHost = null; el.classList.remove('oi-in-iris'); close();
  const home = document.getElementById('iba-office'); if (home) home.appendChild(el);
}
window.ibaOfficeInfo = { allowed, folderColor, searchInvoice, unmount, paintCabinetScan, searchMaterial: irisMaterialSearch, open, close, search: (q) => open(q), isReference, isOpen: () => !!(el && !el.hidden) };
})();
