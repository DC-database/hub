/* ==========================================================================
   js/iba-phone-next.js — 18.0.0 patch 489 (martin approved the phone sample, 14-Dec-2026)
   New phone view = IBA Information as the phone app. Plain dark screen, no background photo.
   Header: IRIS orb · IBA Information · your position · initials (menu: Screen Dark / Light, Refresh, Sounds, Logout).
   Invoice | Material switch, 4 tabs: Home · Approve · Folders · Tasks.
     Invoice Approve : invoices sent to you For Approval + CEO Approval for the MD (p810), Urgent | Normal,
                       tick / Select all / one Approve; Reject one by one with a note. Same routine as the
                       desktop (js/iba-approvals.js decide(): ESN, slots, vacation stand-ins).
     Material Approve: COO, the COO's vacation stand-in, or Super Admin. Same transfer engine as before
                       (window.ibaPhone.transfer.run -> handleTransferAction), tick / Select all.
     Folders         : invoice search = window.ibaTrack.search (your sites only, reads one PO at a time),
                       laid out as IBA Information department folders -> PO -> invoices + INV / SRV / LPO.
                       Material search = transfers (window.ibaOfficeMaterialSearch) in step folders + stock per
                       site from the stock copy already on the phone.
     Tasks           : Remind / Do this now requests (js/iba-asks.js), typed-status questions (Reply), your
                       Active task / Active job (window.ibaLiveCounts, memory only). SRV Done, Send items and
                       usage confirm are shown with "do it on your desktop"; Confirm received opens the
                       existing receive screen (js/iba-1705-receive.js).
   Switch: Settings > Phone view (Super Admin). Since p510 the new view is the default for everyone;
           system_settings/phone_view_v1 = 'old' brings back the old phone view for everyone (any other
           value, e.g. empty / 'beta' / 'all' from before, = new). Cached in localStorage for a fast start.
   js/iba-phone.js calls ibaPhoneNext.enter() instead of building the old phone screen when wanted().
   ========================================================================== */
(function () {
'use strict';
if (window.ibaPhoneNext) return;
const VERSION = '18.0.0-p733';
const PATH = 'system_settings/phone_view_v1';
const LS = 'iba-phone-view-v1';
const OFF_LS = 'iba-phone-view-off-v1'; // Super Admin "Old view" on this phone only
const RECENT_LS = 'iba-phx-recent-v1';
const THEME_LS = 'iba-phx-theme-v1'; // 'light' (default for all, p507) | 'dark', per phone
function theme() { try { return localStorage.getItem(THEME_LS) === 'dark' ? 'dark' : 'light'; } catch (_) { return 'light'; } }
function applyTheme() { if (root) root.classList.toggle('light', theme() === 'light'); }
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const fmtQ = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function day(v) { // DD-MMM-YY
  if (!v) return '';
  const d = new Date(typeof v === 'number' ? v : (/^\d+$/.test(String(v)) ? Number(v) : String(v)));
  return isNaN(d) ? String(v) : String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + '-' + String(d.getFullYear()).slice(2);
}
function ampm(t) { const d = new Date(Number(t) || Date.now()); const h = d.getHours(); return (h % 12 || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); }
function when(t) { if (!t) return ''; const d = new Date(Number(t)); return d.toDateString() === new Date().toDateString() ? ampm(t) : day(t); }

function me() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
function myName() { const u = me(); return String((u && u.Name) || '').trim(); }
function superName() { try { if (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) return String(SUPER_ADMIN_NAME); } catch (_) {} return 'Irwin'; }
function isSuper() { return !!myName() && norm(myName()) === norm(superName()); }
function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : null; } catch (_) { return null; } }
const A = () => window.ibaApprovals || null;
const P = () => window.ibaPhone || null;
const $ = (s, r) => (r || document).querySelector(s);

// ---------------------------------------------------------------- the switch
function cachedMode() { try { return localStorage.getItem(LS) === 'old' ? 'old' : 'new'; } catch (_) { return 'new'; } }
function saveMode(v) { try { localStorage.setItem(LS, v === 'old' ? 'old' : 'new'); } catch (_) {} }
function localOff() { try { return sessionStorage.getItem(OFF_LS) === '1'; } catch (_) { return false; } }
function wanted() {
  if (!isSuper() && ['inv', 'mat', 'hr'].some(side => PA()?.mobile?.(mobilePages[side]) === false)) return true;
  if (isSuper() && localOff()) return false;
  return cachedMode() !== 'old'; // p510: new view is the default; 'old' = old view for everyone
}
async function ready(ms) { // read the switch once (a few bytes); the cached value is used if Firebase is slow
  await window.ibaPageAccess?.whenReady?.();
  const d = mainDb(); if (!d) return cachedMode();
  try {
    const v = await Promise.race([d.ref(PATH).once('value').then((s) => s.val()), new Promise((ok) => setTimeout(() => ok(undefined), ms || 2500))]);
    if (v !== undefined) saveMode(v);
  } catch (_) {}
  return cachedMode();
}

// ---------------------------------------------------------------- who may do what
function approversData() { try { return typeof getCachedApproversData === 'function' ? (getCachedApproversData() || {}) : {}; } catch (_) { return {}; } }
const COO_RX = /\b(coo|chief operating officer|chief operations officer)\b/i;
function isCoo() {
  const u = me() || {};
  if (COO_RX.test(String(u.Position || ''))) return true;
  // vacation stand-in for the COO
  let names = [];
  try { names = A() ? A().myNames() : []; } catch (_) {}
  const covered = names.map(norm).filter((n) => n && n !== norm(u.Name));
  if (!covered.length) return false;
  return Object.values(approversData()).some((a) => a && covered.includes(norm(a.Name)) && COO_RX.test(String(a.Position || '')));
}
function canMat() { return sideOk('mat') && (isSuper() || isCoo()); }
const D = () => window.ibaDirect || null; // p511 Direct approval (js/iba-direct.js)
const H = () => window.ibaHr || null; // p524 HR manpower transfers (js/iba-hr.js)
const invoiceApprovalCount = () => canInv() ? st.inv.length + st.dir.length : 0;
const apCount = () => invoiceApprovalCount() + (sideOk('hr') ? st.hr.length : 0);
function canInv() {
  return sideOk('inv') && (st.inv.length > 0 || st.dir.length > 0 || st.invSeen || norm(me()?.Role) === 'admin' || isSuper());
}

// ---------------------------------------------------------------- state
const st = {
  on: false, side: 'inv', view: 'home', detail: null,
  invReady: false, stkReady: false,
  inv: [], dir: [], hr: [], qs: [], invLoading: false, invErr: '', invSeen: false,
  stk: [], stkLoading: false, stkErr: '',
  sel: new Set(), urg: '', note: null, seen: new Set(), pobox: {},
  q: '', track: null, tracking: false, fold: null, po: null,
  mq: '', mres: null, msearching: false, mfold: null, stockOpen: false
};

// ---------------------------------------------------------------- styles
const STYLE = `
body.iba-phx #iba-phone{display:none!important}
#iba-phx{position:fixed;inset:0;z-index:2000;display:none;flex-direction:column;background:linear-gradient(180deg,#2E4B5E 0,#273F50 60%,#213746);color:#FFFFFF;font:15px/1.5 Inter,"Segoe UI",Arial,sans-serif;-webkit-text-size-adjust:100%;padding-top:env(safe-area-inset-top,0px)}
body.iba-phx #iba-phx{display:flex}
#iba-phx *{box-sizing:border-box;min-width:0;-webkit-text-fill-color:currentColor}
#iba-phx button{all:unset;box-sizing:border-box;cursor:pointer;font:inherit;color:inherit;-webkit-tap-highlight-color:transparent}
#iba-phx button:focus-visible,#iba-phx input:focus-visible,#iba-phx textarea:focus-visible{outline:2px solid #5CD3E3;outline-offset:2px}
#iba-phx input,#iba-phx textarea{font:inherit;color:#FFFFFF;margin:0;box-shadow:none}
#iba-phx h2,#iba-phx h3,#iba-phx h4,#iba-phx p{margin:0;color:inherit}
#iba-phx,#iba-phx *{scrollbar-width:none;-ms-overflow-style:none}#iba-phx::-webkit-scrollbar,#iba-phx ::-webkit-scrollbar{display:none;width:0;height:0}
#iba-phx .top{display:flex;align-items:center;gap:11px;padding:12px 18px 8px}
#iba-phx .top b{display:block;font:700 17px "Space Grotesk",Inter,sans-serif}
#iba-phx .top small{color:#D0DCE5;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .av{margin-left:auto;width:36px;height:36px;border-radius:50%;background:#3F6178;border:1px solid rgba(255,255,255,.2);display:grid;place-items:center;font-weight:700;font-size:13px;color:#5CD3E3;flex:none}
#iba-phx canvas.orb{width:56px;height:56px;flex:none;display:block;margin:-6px -4px -6px -8px}
#iba-phx canvas.orb.big{width:104px;height:104px;margin:-10px -10px -10px -14px}
#iba-phx .empty canvas.orb{margin:0 auto 6px}
#iba-phx .side{position:relative;isolation:isolate;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin:0 16px 6px;background:#22394A;border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:3px}
#iba-phx .side::before{content:"";position:absolute;z-index:-1;inset:3px auto 3px 3px;width:calc(50% - 3px);border-radius:9px;background:#F5A524;transition:transform .2s ease,background-color .2s ease}
#iba-phx .side[data-active="mat"]::before{transform:translateX(100%);background:#FF6F8E}
#iba-phx .side button{display:flex;align-items:center;justify-content:center;gap:7px;padding:7px;border-radius:9px;font-size:13px;font-weight:700;color:#E6F0F5;min-height:40px;line-height:22px}
#iba-phx .side button[aria-pressed=true]{color:#1A1206}
#iba-phx .side[data-active="mat"] button[aria-pressed=true]{color:#2A0610}
@media (prefers-reduced-motion:reduce){#iba-phx .side::before{transition:none}}
#iba-phx .body{flex:1;overflow-y:auto;padding:4px 16px 18px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
/* p704 (martin): no pull-down-to-reload; reload only with the menu's Reload button */
html.iba-phx-on,body.iba-phx{overscroll-behavior-y:none!important}#iba-phx .body,#iba-phx .sheet{overscroll-behavior-y:contain}
#iba-phx .body::-webkit-scrollbar{display:none}
#iba-phx .view{animation:phxIn .22s ease-out}
@keyframes phxIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
#iba-phx .ask{display:flex;align-items:center;gap:8px;background:#33536A;border:1px solid rgba(63,184,200,.5);border-radius:16px;padding:6px 6px 6px 14px;margin:6px 0 16px}
#iba-phx .ask input{flex:1;background:none;border:0;font:500 16px Inter,sans-serif;outline:none;padding:8px 0;width:auto}
#iba-phx .ask input::placeholder{color:#AFC0CC;-webkit-text-fill-color:#AFC0CC}
#iba-phx .ask button{background:#5CD3E3;color:#06151a;font-weight:800;border-radius:11px;padding:0 14px;height:40px;line-height:40px}
/* p729 (martin): PO folder cards show the site like the AI Office */
#iba-phx .fold small.site{margin-top:2px;font-weight:700;opacity:.85}
#iba-phx .scan-say{text-align:center;margin:4px 0 24px;font-weight:600;opacity:.85}
#iba-phx .folds.scan .fold{min-height:84px;opacity:.45;animation:phxScan 1.6s ease-in-out infinite;pointer-events:none}
#iba-phx .folds.scan.miss .fold{animation-name:phxScanMiss;background:#F2A0A0}
@keyframes phxScan{0%,55%,100%{opacity:.45;transform:none;box-shadow:0 10px 24px rgba(0,0,0,.35)}65%{opacity:1;transform:translateY(-10px) rotate(-1.5deg);box-shadow:0 16px 30px rgba(0,0,0,.45),0 0 18px rgba(147,237,255,.45)}75%{opacity:1;transform:translateY(-10px) rotate(1.5deg)}85%{opacity:.9;transform:translateY(-4px)}}
@keyframes phxScanMiss{0%,60%,100%{opacity:.5;transform:none}70%{opacity:1;transform:translateX(-4px)}80%{opacity:1;transform:translateX(4px)}90%{transform:translateX(-2px)}}
@media (prefers-reduced-motion:reduce){#iba-phx .folds.scan .fold{animation:none;opacity:.7}}
#iba-phx .chips{display:flex;gap:4px 18px;flex-wrap:wrap;margin:-6px 4px 16px}
/* p717 (martin): recent searches = plain bold text, no chip box */
#iba-phx .chips button{background:none!important;border:0!important;box-shadow:none!important;border-radius:0;padding:4px 0;font-size:14px;font-weight:700;color:#8FE3EE!important}
#iba-phx .hello{text-align:center;margin:4px 0 14px}
#iba-phx .hello canvas.orb{width:136px;height:136px;margin:0 auto 6px}
#iba-phx canvas[data-head]{opacity:.5;filter:grayscale(1);transition:opacity .25s,filter .25s}
#iba-phx.iris-in-header canvas[data-head]{opacity:1;filter:none}
#iba-phx.iris-moving.iris-in-header canvas[data-head],#iba-phx.iris-moving canvas[data-center-orb]{visibility:hidden}
#iba-phx .folder-orb{display:flex;justify-content:center}
#iba-phx .folder-orb canvas.orb{width:136px;height:136px;margin:0}
#iba-phx .side button{position:relative}
#iba-phx .side[hidden],#iba-phx .side button[hidden]{display:none!important}
#iba-phx .side[data-n="3"]{grid-template-columns:repeat(3,minmax(0,1fr))}
#iba-phx .side[data-n="3"]::before{width:calc(33.333% - 2px)}
#iba-phx .side[data-pos]::before{transform:translateX(calc(var(--i,0) * 100%))!important}
#iba-phx .side[data-active="hr"]::before{background:#3FB8C8}
#iba-phx .side[data-active="none"]::before{opacity:0}
#iba-phx .seg.five button{padding:8px 2px;font-size:12px;min-width:0}
#iba-phx .seg.five button em{margin-left:2px}
#iba-phx .side[data-active="hr"] button[aria-pressed=true]{color:#06151a}
#iba-phx .side-count{position:absolute;top:-7px;right:0;min-width:21px;height:21px;padding:0 4px;border:2px solid #132634;border-radius:99px;background:#F2C14E;color:#182330;font:800 11px/17px Inter,sans-serif}
#iba-phx .up-count{color:#F2C14E}
#iba-phx button.up-more{display:block;margin-left:auto;padding:0 6px;min-height:44px;color:#5CD3E3;font-size:13px;font-weight:700;text-decoration:underline;text-underline-offset:3px}
#iba-phx .hello h2{font:700 22px/1.15 "Space Grotesk",Inter,sans-serif}
#iba-phx .hello p{margin:2px 0 0;color:#D0DCE5;font-size:13px}
#iba-phx .sec{display:flex;justify-content:space-between;align-items:baseline;margin:18px 0 8px;gap:8px}
#iba-phx .sec h3{font-size:13px;font-weight:700;color:#E2EAF0}
#iba-phx .sec button{color:#5CD3E3;font-size:13px;font-weight:600;padding:4px}
#iba-phx .tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#iba-phx .tile{box-shadow:0 4px 14px rgba(0,0,0,.18);background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:12px 10px;text-align:left;min-height:92px;display:flex;flex-direction:column;justify-content:space-between}
#iba-phx .tile .n{font:700 26px/1 "Space Grotesk",Inter,sans-serif}
#iba-phx .tile .n.o{color:#FFB347}#iba-phx .tile .n.t{color:#5CD3E3}
#iba-phx .tile small{color:#D0DCE5;font-size:12px;line-height:1.25}
#iba-phx .tile.off{opacity:.45}
#iba-phx .row{display:flex;gap:12px;align-items:center;background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:11px 12px;margin-bottom:8px;width:100%;text-align:left}
#iba-phx .ic{width:36px;height:36px;border-radius:11px;background:#1F4152;display:grid;place-items:center;flex:none;color:#5CD3E3;font-weight:800;font-size:12px}
#iba-phx .ic.o{background:#4A3A1E;color:#FFB347}
#iba-phx .row .m{flex:1}
#iba-phx .row .m b{display:block;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .row .m small{color:#D0DCE5;font-size:12px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .row .r{text-align:right;font-size:12px;color:#D0DCE5;white-space:nowrap}
#iba-phx .row .r b{display:block;color:#FFFFFF;font-size:14px}
#iba-phx .seg{display:flex;background:#22394A;border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:3px;margin:4px 0 12px}
#iba-phx .seg button{flex:1;text-align:center;padding:8px;border-radius:9px;font-size:13px;font-weight:700;color:#D0DCE5;min-height:38px;line-height:22px}
#iba-phx .seg button[aria-pressed=true]{background:#46677E;color:#FFFFFF}
#iba-phx .seg button.u[aria-pressed=true]{color:#FFB347}
#iba-phx .seg em{font-style:normal;color:#FFB347;margin-left:4px}
#iba-phx .seg em.t{color:#5CD3E3}
#iba-phx .ac{box-shadow:0 4px 14px rgba(0,0,0,.18);background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:18px;padding:14px;margin-bottom:10px;transition:transform .25s,opacity .25s}
#iba-phx .ac.gone{transform:translateX(40px);opacity:0}
#iba-phx .ac.sel{border-color:rgba(63,184,200,.6)}
#iba-phx .ac .h{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}
#iba-phx .ac .amt{font:700 24px/1.05 "Space Grotesk",Inter,sans-serif;white-space:nowrap}
#iba-phx .ac .amt small{font:600 12px Inter,sans-serif;color:#D0DCE5;margin-left:4px}
#iba-phx .tag{font-size:11px;font-weight:700;border-radius:999px;padding:3px 9px;white-space:nowrap;border:1px solid rgba(255,255,255,.2);color:#E6F0F5}
#iba-phx .tag.u{color:#FFB347;border-color:rgba(247,165,49,.5)}
#iba-phx .tag.t{color:#5CD3E3;border-color:rgba(63,184,200,.5)}
#iba-phx .ac h4{margin:6px 0 2px;font-size:15px;font-weight:700}
#iba-phx .muted{color:#D0DCE5;font-size:12px}
#iba-phx .meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:10px 0 12px}
#iba-phx .meta.two{grid-template-columns:1fr 1fr}
#iba-phx .meta div,#iba-phx .meta label{background:#33536A;border-radius:10px;padding:7px 8px;display:block}
#iba-phx .meta small{display:block;color:#D0DCE5;font-size:11px}
#iba-phx .meta b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
#iba-phx .meta input{background:none;border:0;padding:0;font:600 13px Inter,sans-serif;width:100%;outline:none}
#iba-phx .meta input.bad{color:#E5675C}
#iba-phx .note{font-size:13px;color:#DCE6ED;background:#33536A;border-radius:10px;padding:8px 10px;margin:-4px 0 12px;white-space:pre-wrap}
#iba-phx .btns{display:grid;grid-template-columns:auto minmax(0,1fr) minmax(0,1.3fr);gap:8px}
#iba-phx .btns.b2{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr)}
#iba-phx .btns.b1{grid-template-columns:minmax(0,1fr)}
#iba-phx .btn{border-radius:12px;min-height:44px;line-height:42px;padding:0 14px;font-weight:700;font-size:14px;border:1px solid rgba(255,255,255,.2);background:#3F6178;text-align:center;white-space:nowrap}
#iba-phx .btn.pdf{color:#5CD3E3}
#iba-phx .btn.rej{color:#E5675C;border-color:rgba(229,103,92,.4);background:none}
#iba-phx .btn.ok{background:#5CD3E3;border-color:#5CD3E3;color:#06151a}
#iba-phx .btn.or{background:#FFB347;border-color:#FFB347;color:#1e1405}
#iba-phx .btn:disabled,#iba-phx .btn[disabled]{opacity:.4;cursor:default}
#iba-phx .tick{width:26px;height:26px;border-radius:50%;border:2px solid #8CA3B3;flex:none;display:grid;place-items:center;padding:0;margin-right:10px}
#iba-phx .tick[aria-pressed=true]{background:#5CD3E3;border-color:#5CD3E3}
#iba-phx .tick[aria-pressed=true]::after{content:"";width:10px;height:6px;border:solid #06151a;border-width:0 0 2.5px 2.5px;transform:rotate(-45deg) translate(1px,-1px)}
#iba-phx .selbar{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;background:#365670;border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:6px 6px 6px 10px;margin-bottom:10px}
#iba-phx .selbar .all{display:flex;align-items:center;font-size:13px;font-weight:600;color:#E6F0F5;min-height:40px}
#iba-phx .selbar .all .tick{width:22px;height:22px;margin-right:8px}
#iba-phx .selbar .go{margin-left:auto;min-height:40px;line-height:38px}
/* p814: MD summary notes, PO box, manpower form */
#iba-phx .sn{display:block;width:100%;background:#2F4D61;border:1px solid rgba(92,211,227,.35);border-radius:16px;padding:12px 14px;margin-bottom:10px}
#iba-phx .sn .r{display:flex;justify-content:space-between;align-items:center;gap:8px}
#iba-phx .sn b.l{font:700 15px "Space Grotesk",Inter,sans-serif}#iba-phx .sn .amt{font-weight:700}
#iba-phx .sn small{color:#C3D3DE;font-size:12px}
#iba-phx .tick.lock{opacity:.35;border-style:dashed}
#iba-phx .mdp{background:#fff;color:#0F1F2B;border-radius:12px;padding:14px 12px;margin-bottom:10px;font-size:12px}#iba-phx .mdp *{color:inherit}
#iba-phx .mdp .lg{font:800 18px Arial,sans-serif;color:#0E4C7A}#iba-phx .mdp .ti{display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin:4px 0 10px}#iba-phx .mdp h2{font:800 22px/1.1 Arial,sans-serif}#iba-phx .mdp h2 span{color:#0E4C7A}#iba-phx .mdp .ti p{text-align:right;font-size:11px}
#iba-phx .mdp .cds{display:grid;grid-template-columns:1.3fr 1fr 1fr;border:1px solid #C9D5DE;border-radius:8px;margin-bottom:10px}#iba-phx .mdp .cds div{padding:6px 7px;border-right:1px solid #C9D5DE}#iba-phx .mdp .cds .cu{border:0;background:#E9F2F8}#iba-phx .mdp small{display:block;font-size:8.5px;color:#556;font-weight:700;letter-spacing:.03em}#iba-phx .mdp .cds b{font-size:13px}
#iba-phx .mdp table{width:100%;border-collapse:collapse;font-size:10.5px}#iba-phx .mdp th{background:#0E4C7A;color:#fff;font-size:8.5px;padding:6px 3px;text-align:left}#iba-phx .mdp td{padding:7px 3px;border-bottom:1px solid #DDE5EB;vertical-align:middle}#iba-phx .mdp .r{text-align:right}#iba-phx .mdp .c{text-align:center}#iba-phx .mdp td.d{font-size:10px}
#iba-phx .mdp .lk{color:#0E7FA0;font-weight:700;text-decoration:underline}#iba-phx .mdp .pill{background:#E4EEF5;border-radius:4px;padding:1px 4px;font-weight:700}#iba-phx .mdp .ok{color:#1B8A4B;display:inline;font-size:11px}#iba-phx .mdp .tick{margin:0 auto;width:24px;height:24px}
#iba-phx .mdp .wd{display:flex;justify-content:space-between;gap:10px;margin-top:10px;font-size:10px}#iba-phx .mdp .wd b{font-size:17px}
#iba-phx .mdp .sg{display:grid;grid-template-columns:1fr 1fr;gap:14px;font-size:10px}#iba-phx .mdp .sg>div{border-top:1px solid #334;padding-top:3px;position:relative;margin-top:66px}#iba-phx .mdp .sg img{position:absolute;left:2px;bottom:16px;height:74px;max-width:60%}#iba-phx .mdp .sg i{position:absolute;left:58%;bottom:18px;font-size:8px;color:#1a3e8a;font-style:normal}
#iba-phx .mdp .esn{position:absolute;left:0;right:0;bottom:18px;border:1.5px dashed #0a7a8a;color:#0a7a8a;border-radius:4px;padding:2px 4px;font-size:8px;font-weight:700;text-align:center}
#iba-phx .mdp .pp{margin-top:12px;border:1px solid #C9D5DE;border-radius:8px;overflow:hidden}#iba-phx .mdp .pp p{padding:5px 7px;font-size:8px;color:#556;font-weight:700;background:#F1F5F8}#iba-phx .mdp .pp th{background:#F1F5F8;color:#556}
#iba-phx .mdbar{position:sticky;bottom:0;z-index:3;display:grid;grid-template-columns:1fr 1.4fr;gap:8px;padding:8px;margin:0 -8px;background:#2B4759;border-radius:14px 14px 0 0;box-shadow:0 -4px 14px rgba(0,0,0,.18)}#iba-phx.light .mdbar{background:#E8EFF4}#iba-phx .mdp,#iba-phx .mdbar{max-width:900px;margin-left:auto;margin-right:auto}#iba-phx .mdbar .btn{line-height:1.25;padding:10px 12px;white-space:normal}#iba-phx .mdp tr.nok td{color:#9AA7B1;text-decoration:line-through}#iba-phx .mdp tr.nok td.c{text-decoration:none}#iba-phx .mdp .nk{display:block;color:#C0392B;font-size:9px;font-weight:700;text-decoration:none}@media (orientation:landscape) and (max-height:620px){#iba-phx.snfull .top,#iba-phx.snfull .side,#iba-phx.snfull .nav{display:none!important}#iba-phx.snfull .body{padding-top:6px}#iba-phx .snhint{display:none}#iba-phx .mdbar{padding:5px 8px;gap:6px}#iba-phx .mdbar .btn{min-height:0;padding:5px 10px;font-size:13px}}
@media (max-width:380px){#iba-phx .mdp{padding:12px 8px}#iba-phx .mdp .cds{grid-template-columns:1fr 1fr}#iba-phx .mdp .cds>div:first-child{grid-column:1/-1;border-right:0;border-bottom:1px solid #C9D5DE}#iba-phx .mdp .bd{display:none}#iba-phx .mdp .dd{display:block!important;color:#667;font-size:9px}#iba-phx .mdp table{font-size:10px}#iba-phx .mdp td,#iba-phx .mdp th{padding:6px 2px}#iba-phx .mdp .tick{width:22px;height:22px}#iba-phx .mdbar{grid-template-columns:1fr 1.6fr}}
#iba-phx .pobox{background:#284457;border:1px solid rgba(255,255,255,.14);border-radius:12px;padding:8px 10px;margin:0 0 12px;font-size:13px}
#iba-phx .pobox .g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}
#iba-phx .pobox small{display:block;color:#B8CAD6;font-size:11px}#iba-phx .pobox .ok{color:#7EE2A8}
#iba-phx .pobox ol{margin:6px 0 0;padding-left:18px}#iba-phx .pobox ol button{text-decoration:underline;color:#5CD3E3}
#iba-phx.light .sn{background:#F3F8FB;border-color:rgba(31,163,181,.35)}#iba-phx.light .pobox{background:#EEF4F8;border-color:#D5E0E8}#iba-phx.light .sn small,#iba-phx.light .pobox small{color:#5B6E7C}
#iba-phx .trk{display:flex;align-items:center;gap:8px;margin:10px 0}
#iba-phx .trk .e{flex:1}#iba-phx .trk .e small{display:block;color:#D0DCE5;font-size:11px}#iba-phx .trk .e b{font-size:13px}
#iba-phx .trk .e:last-child{text-align:right}
#iba-phx .trk .ln{flex:1.2;height:2px;background:repeating-linear-gradient(90deg,#5CD3E3 0 6px,transparent 6px 11px);position:relative}
#iba-phx .trk .ln::after{content:"";position:absolute;right:-2px;top:-4px;width:10px;height:10px;border-radius:50%;background:#FFB347}
#iba-phx .steps{display:flex;gap:4px;margin:8px 0 2px}
#iba-phx .steps i{flex:1;height:4px;border-radius:3px;background:#2A4152}
#iba-phx .steps i.on{background:#5CD3E3}#iba-phx .steps i.now{background:#FFB347}
#iba-phx .folds{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 10px;margin-top:14px}
#iba-phx .fold{position:relative;text-align:left;padding:22px 12px 12px;border-radius:4px 14px 14px 14px;background:var(--c);color:#16202a;min-height:96px;box-shadow:0 10px 24px rgba(0,0,0,.35);display:block}
#iba-phx .fold::before{content:"";position:absolute;left:0;top:-9px;width:46%;height:12px;border-radius:8px 10px 0 0;background:var(--c);filter:brightness(.88)}
#iba-phx .fold b{display:block;font-size:15px;color:#16202a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:26px}
#iba-phx .fold small{font-size:12px;opacity:.75;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .fold .n{position:absolute;right:10px;top:8px;font:700 20px "Space Grotesk",Inter,sans-serif}
#iba-phx .back{color:#5CD3E3;font-weight:700;padding:6px 0;margin-bottom:6px;display:inline-block}
#iba-phx .posum{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:8px 0 12px}
#iba-phx .posum div{background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:8px}
#iba-phx .posum small{display:block;color:#D0DCE5;font-size:11px}#iba-phx .posum b{font-size:13px}
#iba-phx .docs{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}
#iba-phx .docs button{background:#33536A;border:1px solid rgba(255,255,255,.2);border-radius:9px;padding:6px 10px;font-size:12px;font-weight:700;color:#5CD3E3;min-height:34px;line-height:20px}
#iba-phx .docs button.rm{color:#FFB347}
#iba-phx .docs button:disabled{opacity:.35;cursor:default}
#iba-phx .tk{background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:12px 14px;margin-bottom:10px}
#iba-phx .tk .h{display:flex;justify-content:space-between;gap:8px;align-items:center}#iba-phx .tk .docs:empty{display:none}#iba-phx .tk.last{background:#1E4A57!important;border:2px solid #1FA3B5!important}#iba-phx .tk .last-tx{margin:2px 0 2px;font-size:12.5px;font-weight:700;color:#8FE3EE}#iba-phx.light .tk.last{background:#E3F4F7!important}#iba-phx.light .tk .last-tx{color:#13788A}#iba-phx .tk .tap{display:block;width:100%;text-align:left;background:none;border:0;padding:0;margin:0;color:inherit;font:inherit;cursor:pointer}
#iba-phx .tk .h b{font-size:14px}
#iba-phx .tk .h .ser{display:inline-block;font:800 11px/1 Inter,sans-serif;letter-spacing:.3px;color:#FFB347;background:rgba(255,179,71,.14);border:1px solid rgba(255,179,71,.45);border-radius:6px;padding:4px 6px;margin-right:8px;vertical-align:2px}
#iba-phx.light .tk .h .ser{color:#B86400;background:#FFF1DD;border-color:rgba(194,111,0,.35)}
#iba-phx .tk p{margin:4px 0 10px;color:#DCE6ED;font-size:13px}
#iba-phx .desk{display:flex;gap:10px;align-items:center;font-size:12.5px;color:#D0DCE5;background:#33536A;border:1px dashed rgba(255,255,255,.2);border-radius:10px;padding:8px 10px}
#iba-phx .desk svg{flex:none}
#iba-phx .desk.done{border-style:solid;color:#5CC98A}
#iba-phx .stock{background:#3B5C73;border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:12px 14px;margin-bottom:12px}
#iba-phx .stock .h{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
#iba-phx .stock .h b{font-size:15px}#iba-phx .stock .h small{color:#D0DCE5;font-size:12px;white-space:nowrap}
#iba-phx .bar{display:grid;grid-template-columns:84px minmax(0,1fr) 74px;gap:8px;align-items:center;font-size:12px;margin-top:8px;color:#DCE6ED}
#iba-phx .bar span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .bar i{display:block;height:8px;border-radius:5px;background:#33536A;overflow:hidden}
#iba-phx .bar i s{display:block;height:100%;background:#5CD3E3;border-radius:5px}
#iba-phx .bar span:last-child{text-align:right;font-weight:600;color:#FFFFFF}
#iba-phx .empty{text-align:center;color:#D0DCE5;padding:36px 10px}
#iba-phx .empty .orb{margin:0 auto 14px}
#iba-phx .msg{color:#D0DCE5;font-size:13px;margin:6px 0 10px}
#iba-phx .msg.bad{color:#E5675C}
#iba-phx .nav{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:8px 10px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid rgba(255,255,255,.2);background:#22394A}
#iba-phx .nav button{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px;font-weight:600;color:#B5C4D0;min-height:48px;position:relative;text-align:center}
#iba-phx .nav button[hidden]{display:none}
#iba-phx .nav button svg{width:22px;height:22px}
#iba-phx .nav button[aria-current=page]{color:#5CD3E3}
#iba-phx .nav .bd{position:absolute;top:0;left:calc(50% + 6px);background:#FFB347;color:#1e1405;font-size:10px;font-weight:800;border-radius:999px;padding:0 5px;line-height:16px}
#iba-phx .nav .bd:empty{display:none}
#iba-phx .dim{position:absolute;inset:0;background:rgba(0,0,0,.32);display:flex;align-items:flex-end;z-index:5}
#iba-phx .dim[hidden]{display:none}
#iba-phx .sheet{width:100%;max-height:88%;overflow:auto;background:#33546B;border-top:1px solid rgba(63,184,200,.35);border-radius:22px 22px 0 0;padding:16px 16px calc(22px + env(safe-area-inset-bottom,0px));animation:phxUp .22s ease-out}
@keyframes phxUp{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
#iba-phx .sheet h4{margin:0 0 4px;font:700 18px "Space Grotesk",Inter,sans-serif}
#iba-phx .sheet p{margin:0 0 12px;color:#D0DCE5;font-size:13px}
#iba-phx .sheet textarea{width:100%;background:#365670;border:1px solid rgba(255,255,255,.2);border-radius:12px;font:16px Inter,sans-serif;padding:10px;margin:0 0 6px;resize:none;height:auto}
#iba-phx .sheet .err{color:#E5675C;font-size:12px;min-height:16px;margin-bottom:6px}
#iba-phx .sheet ul{list-style:none;margin:0 0 12px;padding:0}
#iba-phx .sheet li{background:#33536A;border-radius:10px;padding:8px 10px;margin-bottom:6px;font-size:13px}
#iba-phx .sheet li b{display:block}
#iba-phx .sheet li code{color:#5CD3E3;font-weight:700}
#iba-phx .sheet li.bad{color:#E5675C}
#iba-phx .menu button{display:block;width:100%;padding:13px 12px;border-radius:12px;background:#33536A;margin-bottom:8px;font-weight:600}
#iba-phx .toast{position:absolute;left:16px;right:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));background:#3B5C73;border:1px solid #5CD3E3;border-radius:14px;padding:10px 14px;font-size:13px;z-index:6}
#iba-phx .toast[hidden]{display:none}
/* Light screen (p505, martin: Settings choice Dark / Light). Same layout, only colours. */
#iba-phx.light{background:linear-gradient(180deg,#F4F8FA 0,#EAF1F5 55%,#E1EBF0);color:#0F2230;color-scheme:light}
/* p714/p721 (martin): light screen. IRIS carries a dark page: dark while the big IRIS is in the middle (Home, Folders), light page with only a dark header when IRIS sits in the header. Cards / boxes stay white with dark text. */
#iba-phx .irisdark{display:none}
#iba-phx.light .irisdark{display:block;position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(180deg,#0E2230 0,#132A3B 55%,#16304A)}
#iba-phx.light.iris-in-header .irisdark{clip-path:circle(0px at 36px 36px)}
/* p722 (martin): solid dark header, straight edge, no fade over the text below */
#iba-phx.light>.top{background:#0E2230;color:#EAF1F5;position:relative}
/* p724 (martin): gap between the dark header and the Invoice / Material / Manpower switch */
#iba-phx.light>.side{margin-top:14px}
#iba-phx.light:not(.iris-in-header){color:#EAF1F5}
#iba-phx.light>.top small{color:#B9CCD8!important}#iba-phx.light:not(.iris-in-header) :is(.hello p,.empty,.empty p,.up-more){color:#B9CCD8!important}#iba-phx.light:not(.iris-in-header) .view>.msg,#iba-phx.light:not(.iris-in-header) .view>.muted,#iba-phx.light:not(.iris-in-header) .view>p:not(.note){color:#D0DCE5!important}#iba-phx.light:not(.iris-in-header) .view>p.note{color:#2C4252!important}#iba-phx.light:not(.iris-in-header) .hleg{color:#B9CCD8!important}#iba-phx.light:not(.iris-in-header) .view>.msg.bad{color:#FF9A8F!important}#iba-phx.light:not(.iris-in-header) .sec h3{color:#DCE8EF!important}
#iba-phx.light:not(.iris-in-header) .tile.off{opacity:1;background:rgba(255,255,255,.08)!important;border-color:rgba(255,255,255,.12)!important;box-shadow:none!important;color:rgba(234,241,245,.6)!important}
#iba-phx.light:not(.iris-in-header) .tile.off *{color:inherit!important}
#iba-phx.light.iris-in-header .chips button{color:#13788A!important}
#iba-phx.light :is(.ac,.ask,.av,.bar i,.btn,.desk,.docs button,.hgw,.hmon button,.menu,.menu button,.meta div,.meta label,.nav,.note,.posum div,.row,.rp-big,.rp-box,.rp-card,.rp-chips button,.rp-inv .c,.rp-inv .dot,.rp-out,.rp-out tr,.rp-out tr.cb-grand,.rp-out tr.cb-sub,.rp-out tr.cc-grand,.rp-out tr.cc-tot,.rp-pick,.rp-po,.rp-pohead,.rp-pop,.rp-psheet,.rp-row .seq,.rp-seg,.rp-site,.rp-sites button,.rp-tile,.rp-tile.tb.on,.rq-card,.rq-card.tot,.rq-fold,.seg,.seg button[aria-pressed=true],.selbar,.sheet,.sheet li,.sheet textarea,.side,.stock,.tile,.tk,.toast,.vq-card,.vq-facts span,.vq-fold,.vq-hero,.vq-kpis div,.vq-po){color:#0F2230}
#iba-phx.light input,#iba-phx.light textarea{color:#0F2230}
#iba-phx.light .top small,#iba-phx.light .hello p,#iba-phx.light .tile small,#iba-phx.light .row .m small,#iba-phx.light .row .r,#iba-phx.light .ac .amt small,#iba-phx.light .muted,#iba-phx.light .meta small,#iba-phx.light .trk .e small,#iba-phx.light .posum small,#iba-phx.light .stock .h small,#iba-phx.light .empty,#iba-phx.light .msg,#iba-phx.light .sheet p,#iba-phx.light .seg button{color:#56697A}
#iba-phx.light .sec h3{color:#3C5162}
#iba-phx.light .row .r b,#iba-phx.light .bar span:last-child,#iba-phx.light .seg button[aria-pressed=true]{color:#0F2230}
#iba-phx.light .note,#iba-phx.light .tk p,#iba-phx.light .bar{color:#3C5162}
#iba-phx.light .av{background:#FFFFFF;border-color:rgba(15,34,48,.14);color:#1A8FA0}
#iba-phx.light .side,#iba-phx.light .seg{background:#DCE7ED;border-color:rgba(15,34,48,.1)}
#iba-phx.light .side button{color:#3C5162}
#iba-phx.light .seg button[aria-pressed=true]{background:#FFFFFF;box-shadow:0 1px 3px rgba(15,34,48,.12)}
#iba-phx.light .side-count{border-color:#F4F8FA}
#iba-phx.light .ask{background:#FFFFFF;border-color:rgba(31,163,181,.55);box-shadow:0 2px 8px rgba(15,34,48,.06)}
#iba-phx.light .ask input::placeholder{color:#8696A3;-webkit-text-fill-color:#8696A3}
#iba-phx.light .ask button,#iba-phx.light .btn.ok,#iba-phx.light .tick[aria-pressed=true]{background:#1FA3B5;border-color:#1FA3B5;color:#FFFFFF}
#iba-phx.light .tick[aria-pressed=true]::after{border-color:#FFFFFF}
#iba-phx.light .tick{border-color:#A9B8C3}

#iba-phx.light .tile,#iba-phx.light .row,#iba-phx.light .ac,#iba-phx.light .posum div,#iba-phx.light .tk,#iba-phx.light .stock{background:#FFFFFF;border-color:rgba(15,34,48,.09);box-shadow:0 2px 10px rgba(15,34,48,.07)}
#iba-phx.light .ac.sel{border-color:rgba(31,163,181,.7)}
#iba-phx.light .meta div,#iba-phx.light .meta label,#iba-phx.light .note,#iba-phx.light .docs button,#iba-phx.light .desk,#iba-phx.light .bar i,#iba-phx.light .sheet li,#iba-phx.light .menu button{background:#EEF3F6}
#iba-phx.light .docs button,#iba-phx.light .desk{border-color:rgba(15,34,48,.12)}
#iba-phx.light .desk{color:#56697A}
#iba-phx.light .ic{background:#DDF2F5;color:#1A8FA0}
#iba-phx.light .ic.o{background:#FCEBD2;color:#C26F00}
#iba-phx.light .tile .n.t,#iba-phx.light .seg em.t,#iba-phx.light .btn.pdf,#iba-phx.light .back,#iba-phx.light .sec button,#iba-phx.light .docs button,#iba-phx.light button.up-more,#iba-phx.light .tag.t,#iba-phx.light .sheet li code,#iba-phx.light .nav button[aria-current=page]{color:#1A8FA0}
#iba-phx.light .tile .n.o,#iba-phx.light .seg em,#iba-phx.light .seg button.u[aria-pressed=true],#iba-phx.light .tag.u,#iba-phx.light .docs button.rm,#iba-phx.light .up-count{color:#C26F00}
#iba-phx.light .tag{color:#3C5162;border-color:rgba(15,34,48,.16)}
#iba-phx.light .btn{background:#EEF3F6;border-color:rgba(15,34,48,.12)}
#iba-phx.light .btn.rej{background:none;color:#C9473C;border-color:rgba(201,71,60,.45)}
#iba-phx.light .btn.ok{background:#1FA3B5}
#iba-phx.light .btn.or{background:#F29A1F;border-color:#F29A1F;color:#1e1405}
#iba-phx.light .selbar{background:#FFFFFF;border-color:rgba(15,34,48,.1);box-shadow:0 2px 8px rgba(15,34,48,.08)}
#iba-phx.light .selbar .all{color:#2C4252}
#iba-phx.light .steps i{background:#D5E0E7}
#iba-phx.light .fold{box-shadow:0 8px 18px rgba(15,34,48,.16)}
#iba-phx.light .nav{background:#FFFFFF;border-top-color:rgba(15,34,48,.1)}
#iba-phx.light .nav button{color:#6B7D8B}
#iba-phx.light .dim{background:rgba(15,34,48,.25)}
#iba-phx.light .sheet{background:#FFFFFF;border-top-color:rgba(31,163,181,.4)}
#iba-phx.light .sheet textarea{background:#F4F8FA;border-color:rgba(15,34,48,.14)}
#iba-phx.light .toast{background:#FFFFFF;border-color:#1FA3B5;box-shadow:0 6px 18px rgba(15,34,48,.15)}
#iba-phx.light .menu .scr{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}
#iba-phx .menu .scr{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}
#iba-phx .menu .scr button{margin:0;text-align:center}
#iba-phx .menu .scr .ver{display:flex;flex-direction:column;justify-content:center;font-size:13px;line-height:1.3}#iba-phx .menu .scr .ver span{font-size:11.5px;opacity:.7}
#iba-phx .menu .scr button[aria-pressed=true]{background:#3FB8C8;color:#06151a}
#iba-phx.light .menu .scr button[aria-pressed=true]{background:#1FA3B5;color:#FFFFFF}
/* p725 (martin): header IRIS = dead star (fully grey, dim) while the big IRIS is in the middle */
#iba-phx:not(.iris-in-header) canvas[data-head]{filter:grayscale(1) brightness(.75) contrast(.9)!important;opacity:.45}
#iba-phx.light.iris-in-header canvas[data-head]{filter:none}
#iba-phx .hsig-history summary{cursor:pointer;font-size:13px;font-weight:700}
#iba-phx .hsig-history summary span{font-weight:500;opacity:.7}
#iba-phx .hsig-history ul{list-style:none;margin:10px 0 0;padding:0}
#iba-phx .hsig-history li{display:grid;gap:3px;padding:7px 0;font-size:12px;border-top:1px solid rgba(53,86,106,.16)}
#iba-phx .hsig-history li code{white-space:normal;overflow-wrap:anywhere;user-select:text}
/* p559 Manpower (HR) side: month Gantt, request steps, reminders (martin's phone sample) */
#iba-phx .tile .n.r{color:#FF8A80}
#iba-phx .tag.r{color:#FF8A80;border-color:rgba(224,100,90,.55)}
#iba-phx .note.r{color:#FFD2CD;background:rgba(224,100,90,.18);margin:8px 0 6px}
#iba-phx .btn.wa{background:#25D366;border-color:#25D366;color:#06210f}
#iba-phx button.hcard{display:block;width:100%;text-align:left;color:inherit;font:inherit}
#iba-phx .hmon{display:flex;align-items:center;gap:8px;margin:4px 0 8px}
#iba-phx .hmon b{font:700 17px/1 "Space Grotesk",Inter,sans-serif;min-width:92px;text-align:center}
#iba-phx .hmon button{min-width:38px;min-height:38px;border-radius:10px;border:1px solid rgba(255,255,255,.2);font-size:20px;font-weight:700;color:#5CD3E3}
#iba-phx .hmon button.now{margin-left:auto;font-size:13px;padding:0 12px}
#iba-phx .seg.hseg{overflow-x:auto;scrollbar-width:none}#iba-phx .seg.hseg::-webkit-scrollbar{display:none}
#iba-phx .seg.hseg button{flex:1 0 auto;padding:8px 12px}
#iba-phx .hgw{display:flex;background:#2F4D61;border:1px solid rgba(255,255,255,.18);border-radius:14px;overflow:hidden}
#iba-phx .hgn{flex:none;width:104px;border-right:1px solid rgba(255,255,255,.18)}
#iba-phx .hgh,#iba-phx .hgd{height:26px;font-size:10.5px;color:#D0DCE5;display:flex;align-items:center}
#iba-phx .hgh{padding-left:8px;font-weight:700}
#iba-phx .hgr,#iba-phx .hgl{height:40px;border-top:1px solid rgba(255,255,255,.12)}
#iba-phx .hgr{padding:5px 6px 0 8px;line-height:1.15}
#iba-phx .hgr b{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .hgr small{font-size:10.5px;color:#D0DCE5}
#iba-phx .hgs{overflow-x:auto;flex:1;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}
#iba-phx .hgd span{flex:none;width:18px;text-align:center}
#iba-phx .hgd span.td{color:#FF6B5E;font-weight:700}
#iba-phx .hgl{position:relative;background:repeating-linear-gradient(90deg,transparent 0 17px,rgba(255,255,255,.06) 17px 18px)}
#iba-phx .gb{position:absolute;top:10px;height:20px;border-radius:6px;font-style:normal;font-size:10px;font-weight:700;line-height:20px;padding:0 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;color:#06151a;background:#5CD3E3;z-index:2}
#iba-phx .gb.o{background:#F7A531;color:#2a1800}#iba-phx .gb.r{background:#E0645A;color:#fff}#iba-phx .gb.g{background:#8C9BA6;color:#fff}
#iba-phx .gb.n,#iba-phx .gb.w{background:transparent;border:1.5px solid #5CD3E3;color:#5CD3E3;line-height:17px}
#iba-phx .gb.w{border-color:#F7A531;color:#F7A531;border-style:dashed}
#iba-phx .gb.gx{background:transparent;border:1.5px dashed rgba(255,255,255,.45);z-index:1;pointer-events:none}
#iba-phx .hgl .tl{position:absolute;top:0;bottom:0;width:2px;background:#FF6B5E;z-index:3;pointer-events:none}
#iba-phx .hhint{font-size:11.5px;color:#D0DCE5;margin:8px 0}
#iba-phx .hleg{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:11.5px;color:#D0DCE5;margin-bottom:10px}
#iba-phx .hleg i{display:inline-block;width:14px;height:9px;border-radius:3px;margin-right:5px;vertical-align:middle;background:#5CD3E3}
#iba-phx .hleg i.o{background:#F7A531}#iba-phx .hleg i.r{background:#E0645A}#iba-phx .hleg i.g{background:#8C9BA6}#iba-phx .hleg i.n{background:transparent;border:1.5px solid #5CD3E3}#iba-phx .hleg i.w{background:transparent;border:1.5px dashed #F7A531}
#iba-phx .htrk{display:flex;gap:5px;margin:12px 0 4px}
#iba-phx .htrk i{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.18)}
#iba-phx .htrk i.d{background:#5CD3E3}#iba-phx .htrk i.c{background:#F7A531}#iba-phx .htrk i.x{background:#E0645A}
#iba-phx .hstp{display:flex;justify-content:space-between;font-size:11px;color:#D0DCE5;margin-bottom:10px}
#iba-phx .hstp span{flex:1;text-align:center}#iba-phx .hstp span:first-child{text-align:left}#iba-phx .hstp span:last-child{text-align:right}
#iba-phx .htask{display:block;margin-bottom:6px}
#iba-phx .emp{display:grid;grid-template-columns:56px 1fr auto;gap:8px;font-size:13px;padding-top:8px;border-top:1px solid rgba(255,255,255,.12);margin-top:8px}
#iba-phx .emp span:first-child,#iba-phx .emp span:last-child{color:#D0DCE5;font-size:12px}
#iba-phx .emp small{display:block;color:#D0DCE5;font-size:11.5px}
#iba-phx .empd{font-size:12px;color:#D0DCE5;margin:2px 0 4px 64px}
#iba-phx .hr-wage-group{min-width:0;margin:10px 0}
#iba-phx .hr-wage-title{display:flex;justify-content:space-between;gap:8px;align-items:baseline;font-size:13px}
#iba-phx .hr-person{display:grid;grid-template-columns:26px minmax(0,1fr);gap:8px;margin:6px 0;padding:8px 0;border-top:1px solid rgba(120,145,164,.25)}
#iba-phx .hr-person-num{font-weight:700;font-variant-numeric:tabular-nums;color:inherit}
#iba-phx .hr-person-body{min-width:0;overflow-wrap:anywhere}
#iba-phx .hr-person-body>small{display:block;margin-top:3px}
#iba-phx .hr-person-body .empd{margin:4px 0}
#iba-phx .empd .was{display:block;color:#AFC0CC;text-decoration:line-through}
#iba-phx .empd .note{margin:6px 0 0}
#iba-phx .emp+.empd+.btns{margin-top:6px}
#iba-phx.light .tile .n.r,#iba-phx.light .tag.r{color:#C0392B}
#iba-phx.light .tag.r{border-color:rgba(192,57,43,.4)}
#iba-phx.light .note.r{color:#8E2A20;background:rgba(224,100,90,.12)}
#iba-phx.light .hmon button{border-color:rgba(15,34,48,.14);color:#1A8FA0;background:#fff}
#iba-phx.light .hgw{background:#FFFFFF;border-color:rgba(15,34,48,.1)}
#iba-phx.light .hgn{border-color:rgba(15,34,48,.1)}
#iba-phx.light .hgr,#iba-phx.light .hgl{border-color:rgba(15,34,48,.08)}
#iba-phx.light .hgl{background:repeating-linear-gradient(90deg,transparent 0 17px,rgba(15,34,48,.05) 17px 18px)}
#iba-phx.light .hgh,#iba-phx.light .hgd,#iba-phx.light .hgr small,#iba-phx.light .hhint,#iba-phx.light .hleg,#iba-phx.light .hstp,#iba-phx.light .emp span:first-child,#iba-phx.light .emp span:last-child,#iba-phx.light .emp small,#iba-phx.light .empd{color:#56697A}
#iba-phx.light .gb{background:#1FA3B5;color:#fff}#iba-phx.light .gb.o{background:#F7A531;color:#2a1800}#iba-phx.light .gb.r{background:#E0645A}#iba-phx.light .gb.g{background:#9AA7B0}
#iba-phx.light .gb.n{background:transparent;border-color:#1FA3B5;color:#1A8FA0}#iba-phx.light .gb.w{background:transparent;border-color:#D18A1F;color:#B26F00}
#iba-phx.light .gb.gx{background:transparent;border-color:rgba(15,34,48,.35)}
#iba-phx.light .hleg i.t{background:#1FA3B5}#iba-phx.light .hleg i.n{background:transparent;border-color:#1FA3B5}
#iba-phx.light .htrk i{background:rgba(15,34,48,.12)}#iba-phx.light .htrk i.d{background:#1FA3B5}
#iba-phx.light .emp{border-color:rgba(15,34,48,.1)}
#iba-phx.light .empd .was{color:#7D8C98}
#iba-phx .menu small{display:block;margin:2px 2px 6px;font-size:12px;opacity:.75}
@media (prefers-reduced-motion:reduce){#iba-phx .view,#iba-phx .sheet{animation:none!important}}
`;
const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/></svg>',
  approve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 12l2 2 4-4"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h6l2 2h10v10H3z"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  reports: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>', // p701
  desk: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>'
};
const DESK = (t) => `<div class="desk">${ICON.desk}${esc(t)}</div>`;

// ---------------------------------------------------------------- p714 IRIS core (orange threads + blue plasma web)
function makeCore(w) {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const big = w > 200, nT = big ? 70 : w > 120 ? 46 : 26, nW = big ? 150 : w > 120 ? 100 : 46;
  const T = []; for (let i = 0; i < nT; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - u * u), ax = [Math.cos(a) * r, u, Math.sin(a) * r];
    const b = Math.abs(ax[0]) < .9 ? [1, 0, 0] : [0, 1, 0]; let e1 = [ax[1] * b[2] - ax[2] * b[1], ax[2] * b[0] - ax[0] * b[2], ax[0] * b[1] - ax[1] * b[0]]; const l = Math.hypot(...e1); e1 = e1.map((q) => q / l);
    const e2 = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]]; T.push({ e1, e2, s: rnd() * 6.28, len: 1.5 + rnd() * 4, sp: (rnd() - .5) * .9, rr: .82 + rnd() * .2, j: rnd() * 6 }); }
  const P = []; for (let i = 0; i < nW; i++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - u * u), q = 1.0 + rnd() * .6; P.push({ p: [Math.cos(a) * r * q, u * q, Math.sin(a) * r * q], j: rnd() * 6.28 }); }
  const E = []; P.forEach((A, i) => { const ds = P.map((B, k) => [k, (A.p[0] - B.p[0]) ** 2 + (A.p[1] - B.p[1]) ** 2 + (A.p[2] - B.p[2]) ** 2]).sort((m, n) => m[1] - n[1]); for (let k = 1; k <= 2; k++) if (ds[k][0] > i) E.push([i, ds[k][0], rnd() - .5, rnd() - .5]); });
  return { T, P, E };
}
function newCore(g, c, R, px, t, state, lite, NC) {
  const k = state === 'think' ? 3 : state === 'speak' ? 1.6 : 1, v = state === 'speak' ? Math.abs(Math.sin(t * 7)) : 0;
  const ry = t * .35 * k, rx = .35, cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
  const rot = (p) => { const X = p[0] * cy + p[2] * sy; let Z = -p[0] * sy + p[2] * cy; const Y = p[1] * cx - Z * sx; Z = p[1] * sx + Z * cx; return [X, Y, Z]; };
  g.save(); if (!lite) g.globalCompositeOperation = 'lighter';

  /* blue plasma web around the core */
  const pts = NC.P.map((n) => { const w = 1 + .07 * Math.sin(t * 1.3 * k + n.j) + v * .08 * Math.sin(t * 9 + n.j); return rot(n.p.map((q) => q * w)); });
  const BL = lite ? '20,100,200' : '80,170,255';
  for (const pass of lite ? [1] : [0, 1]) { g.lineWidth = (pass ? .9 : 3) * px;
    for (const e of NC.E) { const A = pts[e[0]], B = pts[e[1]], z = ((A[2] + B[2]) / 2 + 1.6) / 3.2, fl = .55 + .45 * Math.sin(t * 6 * k + e[0]);
      g.strokeStyle = `rgba(${BL},${(lite ? .6 : .85) * z * fl * (pass ? 1 : .3)})`; g.beginPath(); g.moveTo(c + A[0] * R, c + A[1] * R);
      const mx = (A[0] + B[0]) / 2 + e[2] * .15 + .04 * Math.sin(t * 3 * k + e[0]), my = (A[1] + B[1]) / 2 + e[3] * .15;
      g.quadraticCurveTo(c + mx * R, c + my * R, c + B[0] * R, c + B[1] * R); g.stroke(); } }
  for (let i = 0; i < pts.length; i += 2) { const p = pts[i], z = (p[2] + 1.6) / 3.2; g.fillStyle = lite ? `rgba(20,90,180,${.3 + z * .5})` : `rgba(210,235,255,${.2 + z * .7})`; g.fillRect(c + p[0] * R, c + p[1] * R, (1 + z) * px * 1.4, (1 + z) * px * 1.4); }
  if (Math.random() < .25 * k) { let a = pts[(Math.random() * pts.length) | 0]; g.strokeStyle = lite ? 'rgba(20,90,180,.7)' : 'rgba(230,245,255,.7)'; g.lineWidth = 1.2 * px; g.beginPath(); g.moveTo(c + a[0] * R, c + a[1] * R); for (let s = 0; s < 4; s++) { a = [a[0] + (Math.random() - .5) * .25, a[1] + (Math.random() - .5) * .25]; g.lineTo(c + a[0] * R, c + a[1] * R); } g.stroke(); }
  /* hot core glow */
  const hg = g.createRadialGradient(c, c, 0, c, c, R * .7); hg.addColorStop(0, lite ? 'rgba(255,170,40,.35)' : `rgba(255,240,200,${.75 + v * .25})`); hg.addColorStop(.35, lite ? 'rgba(255,140,0,.25)' : 'rgba(255,160,40,.4)'); hg.addColorStop(1, 'rgba(255,120,0,0)');
  g.fillStyle = hg; g.beginPath(); g.arc(c, c, R * .7 * (1 + v * .15), 0, 6.283); g.fill();

  /* orange light-thread sphere */
  g.lineWidth = .9 * px;
  for (const h of NC.T) { const s0 = h.s + t * h.sp * k; g.beginPath();
    for (let i = 0; i <= 22; i++) { const a = s0 + h.len * i / 22, w = h.rr * (1 + .05 * Math.sin(a * 3 + t * 2.5 * k + h.j) + v * .1 * Math.sin(a * 5 + t * 16));
      const p = rot([(h.e1[0] * Math.cos(a) + h.e2[0] * Math.sin(a)) * w, (h.e1[1] * Math.cos(a) + h.e2[1] * Math.sin(a)) * w, (h.e1[2] * Math.cos(a) + h.e2[2] * Math.sin(a)) * w]);
      i ? g.lineTo(c + p[0] * R, c + p[1] * R) : g.moveTo(c + p[0] * R, c + p[1] * R); }
    g.strokeStyle = lite ? `rgba(235,${105 + (h.j * 10 | 0)},0,.7)` : `rgba(255,${110 + (h.j * 12 | 0)},30,.42)`; g.stroke(); }
  g.restore();
}

// ---------------------------------------------------------------- IRIS orb (same Jarvis orb as the AI Office: js/iba-office.js irisOrb, p464)
function irisOrb(canvas, still = false) {
  const g = canvas.getContext('2d'), COL_D = { idle: [95, 225, 242], think: [242, 193, 78], speak: [111, 227, 166], miss: [255, 82, 82] },
    COL_L = { idle: [14, 138, 162], think: [205, 140, 10], speak: [24, 150, 95] }; // light screen: deeper rings so they show on white (p511)
  const lite = () => false; /* p714: the light screen has a dark page too, so the dark-screen colours fit both */ let COL = COL_D; const NC = makeCore(canvas.width);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; let state = canvas.hasAttribute('data-miss') ? 'miss' : canvas.hasAttribute('data-think') ? 'think' : 'idle', cur = [...COL.idle], raf = 0, t0 = performance.now(), live = true;
  function draw(now) {
    if (!live) return; COL = lite() ? COL_L : COL_D; const t = (now - t0) / 1000, w = canvas.width, c = w / 2, want = COL[state] || COL.idle;
    for (let i = 0; i < 3; i++) cur[i] += (want[i] - cur[i]) * .07; const [r, gg, b] = cur.map(Math.round), R = w * .27, px = w / 240;
    const amp = (state === 'speak' ? 14 + 10 * Math.abs(Math.sin(t * 7)) : state === 'think' ? 7 : 4) * px;
    g.clearRect(0, 0, w, w);
    const h = g.createRadialGradient(c, c, R * .4, c, c, R * 1.7); h.addColorStop(0, `rgba(${r},${gg},${b},.32)`); h.addColorStop(1, COL === COL_L ? `rgba(${r},${gg},${b},0)` : 'rgba(0,0,0,0)'); g.fillStyle = h; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 3; k++) { g.beginPath();
      for (let a = 0; a <= Math.PI * 2 + .01; a += Math.PI / 90) { const rr = R * (1.08 + k * .13) + Math.sin(a * (3 + k) + t * (1.2 + k * .4)) * amp * (1 - k * .25), sp = state === 'think' ? t * (k % 2 ? -1 : 1) * .8 : 0;
        const x = c + Math.cos(a + sp) * rr, y = c + Math.sin(a) * rr; a === 0 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.strokeStyle = `rgba(${r},${gg},${b},${.55 - k * .15})`; g.lineWidth = (3 - k * .7) * px; g.stroke(); }
    { const sp = state === 'think' ? 2.4 : state === 'speak' ? 1.5 : 1, col = (a) => `rgba(${r},${gg},${b},${a})`;
      g.save(); g.translate(c, c);
      const RT = Math.min(c - 3 * px, R * 1.78); g.rotate(-t * .05 * sp);
      for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2, L = (i % 6 === 0 ? 7 : 3.5) * px; g.beginPath(); g.moveTo(Math.cos(a) * RT, Math.sin(a) * RT); g.lineTo(Math.cos(a) * (RT - L), Math.sin(a) * (RT - L)); g.strokeStyle = col(i % 6 === 0 ? .75 : .38); g.lineWidth = (i % 6 === 0 ? 1.6 : 1) * px; g.stroke(); }
      g.rotate(t * .05 * sp);
      g.setLineDash([3 * px, 6 * px]); g.beginPath(); g.arc(0, 0, R * 1.62, 0, Math.PI * 2); g.lineDashOffset = -t * 12 * sp * px; g.strokeStyle = col(.4); g.lineWidth = px; g.stroke(); g.setLineDash([]);
      for (const [rad, spd, len, wdt, al] of [[R * 1.5, .9, 1.1, 2.4, .85], [R * 1.5, .9, .5, 2.4, .5], [R * 1.7, -.55, .8, 1.4, .6]]) {
        const a0 = t * spd * sp + (al === .5 ? Math.PI : 0); g.beginPath(); g.arc(0, 0, rad, a0, a0 + len); g.strokeStyle = col(al); g.lineWidth = wdt * px; g.lineCap = 'round'; g.stroke(); }
      g.restore(); }
    /* p714 (martin): no solid ball any more: orange light-thread core inside a blue plasma web */
    newCore(g, c, R, px, t, state, false, NC);
    raf = reduce || still ? 0 : requestAnimationFrame(draw);
  }
  raf = requestAnimationFrame(draw);
  return { set(s) { state = s; if (reduce) requestAnimationFrame(draw); }, stop() { live = false; cancelAnimationFrame(raf); } };
}
let orbs = [], headOrb = null;
/* p731 (martin): Reports make the small header IRIS think (and go red on an error) before the answer shows */
let headMood = '';
function irisMood(m) { headMood = m && m !== 'idle' ? m : ''; try { if (headOrb && root.classList.contains('iris-in-header')) headOrb.set(m || 'idle'); } catch (_) {} }
function startOrbs(scope) {
  orbs.forEach((o) => o.stop()); orbs = [];
  if (!st.on) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  (scope || root).querySelectorAll('canvas.orb:not([data-head])').forEach((cv) => { const w = Math.round((cv.hasAttribute('data-center-orb') ? 136 : cv.classList.contains('big') ? 104 : 56) * dpr * zoomNow()); cv.width = cv.height = w; orbs.push(irisOrb(cv)); });
  if (!headOrb) { const cv = root.querySelector('canvas[data-head]'); const w = Math.round(56 * dpr * zoomNow()); cv.width = cv.height = w; headOrb = irisOrb(cv, !root.classList.contains('iris-in-header')); if (headMood && root.classList.contains('iris-in-header')) headOrb.set(headMood); }
}
let irisFlight = null;
function centerOrb(thinking = false) {
  return `<canvas class="orb big" data-center-orb aria-hidden="true"${thinking === 'miss' ? ' data-miss' : thinking ? ' data-think' : ''}></canvas>`;
}
function activeOrb() {
  return root.querySelector('[data-center-orb]') || root.querySelector('[data-head]');
}
function moveIris(from, to, previousBounds) {
  if (!from || !to || from.hasAttribute('data-center-orb') === to.hasAttribute('data-center-orb')) return;
  if (!from.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const a = previousBounds, b = to.getBoundingClientRect();
  if (!a.width || a.bottom <= 0 || a.top >= window.innerHeight || !b.width) return;
  const copy = from.cloneNode();
  copy.getContext('2d').drawImage(from, 0, 0);
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px',
    width: a.width + 'px', height: a.height + 'px', pointerEvents: 'none', zIndex: '2100' });
  document.body.appendChild(copy);

  if (irisFlight) irisFlight.cancel();
  root.classList.add('iris-moving');
  const dx = b.left + b.width / 2 - a.left - a.width / 2;
  const dy = b.top + b.height / 2 - a.top - a.height / 2;
  const animation = copy.animate([{ transform: 'none' },
    { transform: `translate(${dx}px,${dy}px) scale(${b.width / a.width})` }],
    { duration: 480, easing: 'cubic-bezier(.25,.8,.3,1)' });
  irisFlight = animation;
  darkFollow(a, b, to.hasAttribute('data-center-orb'));
  const finish = () => {
    copy.remove();
    if (irisFlight !== animation) return;
    irisFlight = null;
    root.classList.remove('iris-moving');
  };
  animation.finished.then(finish, finish);
}
/* p721 (martin): on the light screen the dark page travels with IRIS: it shrinks into IRIS as IRIS flies up to the header and spreads out of IRIS when IRIS comes back to the middle */
function darkFollow(a, b, toCenter) {
  const el = root && root.querySelector('.irisdark');
  if (!el || !root.classList.contains('light') || !el.animate) return;
  const z = zoomNow(), R = root.getBoundingClientRect();
  const pt = (r) => [((r.left + r.width / 2) - R.left) / z, ((r.top + r.height / 2) - R.top) / z, r.width / 2 / z];
  const [ax, ay, ar] = pt(a), [bx, by, br] = pt(b), far = Math.hypot(R.width / z, R.height / z) + 40;
  const kf = toCenter ? [{ clipPath: `circle(${ar}px at ${ax}px ${ay}px)` }, { clipPath: `circle(${far}px at ${bx}px ${by}px)` }]
    : [{ clipPath: `circle(${far}px at ${ax}px ${ay}px)` }, { clipPath: `circle(${br}px at ${bx}px ${by}px)` }];
  el.animate(kf, { duration: 520, easing: toCenter ? 'cubic-bezier(.5,0,.75,0)' : 'cubic-bezier(.25,.8,.3,1)' });
}
function stopOrbs() { orbs.forEach((o) => o.stop()); orbs = []; if (headOrb) { headOrb.stop(); headOrb = null; } }
// bigger on phones (martin, Z Flip 8: "all a bit tiny"): the screen is drawn as if it were about 375 px wide
const wideLow = () => (window.innerWidth || 0) > (window.innerHeight || 0) && (window.innerHeight || 0) < 620; // p837: phone turned (Duo landscape)
function zoomNow() { if (root && root.classList.contains('snfull') && wideLow()) return Math.max(1.2, Math.min(1.5, (window.innerWidth || 700) / 600)); /* p839: big enough to read, bars hidden */ const w = Math.min(window.innerWidth || 390, 700); return Math.max(1.1, Math.min(1.3, w / 375)); }
function applyZoom() { if (root) root.style.zoom = String(zoomNow()); }
window.addEventListener('resize', () => { if (st.on) applyZoom(); });

// ---------------------------------------------------------------- shell
let root = null;
function build() {
  if (root) return root;
  if (!document.getElementById('iba-phx-css')) {
    const s = document.createElement('style'); s.id = 'iba-phx-css'; s.textContent = STYLE; document.head.appendChild(s);
    const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap'; document.head.appendChild(f);
  }
  root = document.createElement('div');
  root.id = 'iba-phx';
  if (theme() === 'light') root.classList.add('light');
  root.innerHTML = `<div class="irisdark" aria-hidden="true"></div><div class="top"><canvas class="orb" data-head></canvas><div style="flex:1"><b>IBA Information</b><small data-who></small></div><button type="button" class="av" data-menu aria-label="Menu"></button></div>
    <div class="side" data-active="inv" role="group" aria-label="Invoice or Material">
      <button type="button" data-side="inv" aria-pressed="true"><i class="fa-solid fa-file-invoice" aria-hidden="true"></i> Invoice<span class="side-count" hidden></span></button>
      <button type="button" data-side="mat" aria-pressed="false"><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i> Material<span class="side-count" hidden></span></button>
      <button type="button" data-side="hr" aria-pressed="false" hidden><i class="fa-solid fa-people-arrows" aria-hidden="true"></i> Manpower<span class="side-count" hidden></span></button>
    </div>
    <div class="body" data-body></div>
    <nav class="nav" aria-label="Phone menu">
      <button type="button" data-v="home">${ICON.home}Home</button>
      <button type="button" data-v="approve">${ICON.approve}Approve<span class="bd" data-bd="approve"></span></button>
      <button type="button" data-v="search">${ICON.search}Folders</button>
      <button type="button" data-v="tasks">${ICON.tasks}Tasks<span class="bd" data-bd="tasks"></span></button>
      <button type="button" data-v="reports" hidden>${ICON.reports}Reports</button>
    </nav>
    <div class="dim" data-dim hidden><div class="sheet" data-sheet></div></div>
    <div class="toast" data-toast hidden></div>`;
  document.body.appendChild(root);
  root.addEventListener('click', onClick);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('input', onInput);
  return root;
}

// ---------------------------------------------------------------- data
async function loadInv(force) {
  if (!A() || st.invLoading) return;
  st.invLoading = true; st.invErr = '';
  try {
    const R = window.ibaReply;
    const hrP = (PA()?.mobile?.('phone-manpower') !== false && H()?.ready()) ? H().loadQueue().catch((e) => { console.warn('[phone next] hr', e); return st.hr; }) : Promise.resolve([]);
    const [list, qs, dir] = await Promise.all([
      sideOk('inv') ? A().loadMyInvoiceApprovals() : Promise.resolve([]),
      (sideOk('inv') && R?.myQuestions) ? R.myQuestions().catch(() => st.qs) : Promise.resolve([]),
      (sideOk('inv') && D()?.ready()) ? D().loadQueue().catch((e) => { console.warn('[phone next] direct', e); return st.dir; }) : Promise.resolve([])
    ]);
    st.dir = dir || [];
    st.hr = (await hrP) || [];
    st.inv = (list || []).filter(Boolean); // p810 (martin): the MD approves CEO Approval on the phone too (was: paper only)
    st.qs = qs || [];
    st.invReady = true;
    if (st.inv.length || st.dir.length) st.invSeen = true;
  } catch (e) {
    console.warn('[phone next] approvals', e);
    st.invErr = 'Could not load your approvals. Tap your initials > Refresh.';
  } finally { st.invLoading = false; }
  if (st.on) paint();
}
async function loadStk(force) {
  if (st.stkLoading) return;
  if (!canMat()) { st.stk = []; return; }
  if (!P() || !P().newPhoneInventoryApprovals) {
    st.stk = [];
    st.stkErr = 'Material approvals are unavailable. Reload the app.';
    if (st.on) paint();
    return;
  }
  st.stkLoading = true; st.stkErr = '';
  try { st.stk = await P().newPhoneInventoryApprovals(!!force); st.stkReady = true; }
  catch (e) { console.warn('[phone next] material approvals', e); st.stkErr = 'Could not load material requests.'; }
  finally { st.stkLoading = false; }
  if (st.on) paint();
}
function live() { try { return (window.ibaLiveCounts && window.ibaLiveCounts.items()) || null; } catch (_) { return null; } }
function liveTasks() { const l = live(); return (l && l.tasks) ? l.tasks.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)) : []; }
function liveJobs() { const l = live(); return (l && l.jobs) ? l.jobs.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)) : []; }
function asks() { try { return (window.ibaAsks ? window.ibaAsks.list() : []).filter((a) => a && (a.state === 'new' || a.state === 'yes') && a.status !== 'game'); } catch (_) { return []; } }
// invoice-side tasks: Active task rows that are not For Approval (those are in Approve) and not inventory
function invTasks() { return liveTasks().filter((t) => !/^(for approval|coo approval|ceo approval)$/i.test(String(t.status || '').trim())); }
function invTaskCount() { return asks().length + st.qs.length + invTasks().length; }
function matJobs() { return liveJobs(); }

// ---------------------------------------------------------------- folders (invoice)
const DEPTS = [
  { id: 'rec', name: 'Reception', sub: 'New entries', c: '#9FD7E0' },
  { id: 'qs', name: 'QS / Site', sub: 'For SRV · Report · On hold', c: '#F3D48F' },
  { id: 'mgmt', name: 'In Process', sub: 'COO review', c: '#F2B8A0' },
  { id: 'approval', name: 'Approval', sub: 'For Approval · Approved', c: '#C9B6FF' },
  { id: 'me', name: 'Finance', sub: 'Under Review · SRV Releases', c: '#CFD3F3' },
  { id: 'acc', name: 'Accounts', sub: 'With Accounts · Paid', c: '#A8E6C4' }
];
/* p730 (martin): while IRIS searches, the folders shuffle like the AI Office archive scan: random folders lift, light up and shake back and forth; red when nothing is found */
function scanFolds(list, miss) {
  return '<div class="folds scan' + (miss ? ' miss' : '') + '" aria-hidden="true">' + list.map((f) => {
    const d = (Math.random() * 1.6).toFixed(2), du = (1.1 + Math.random() * 1.1).toFixed(2);
    return '<div class="fold" style="--c:' + f.c + ';animation-delay:-' + d + 's;animation-duration:' + du + 's"><b>' + esc(f.name) + '</b><small>' + esc(f.sub) + '</small></div>';
  }).join('') + '</div>';
}
function deptOf(it) {
  const s = String(it.status || '').trim();
  if (it.job || it.kind === 'reception' || /^at reception/i.test(s)) return 'rec';
  if (/^(cancelled|canceled|closed|original po|retention)$/i.test(s)) return '';
  if (/^(with accounts|paid|epicore close|epicor closed)$/i.test(s)) return 'acc';
  if (/^new entry$/i.test(s)) return 'rec';
  if (/^in process$/i.test(s)) return 'mgmt';
  if (/^(for approval|coo approval|ceo approval|approved|rejected)$/i.test(s)) return 'approval';
  if (/^(under review|for accounts)$/i.test(s)) return 'me';
  return 'qs';
}
function trackPos() { return st.track && st.track.mode === 'pos' ? (st.track.pos || []) : []; }
function deptGroups() {
  return DEPTS.map((d) => {
    const pos = [];
    let n = 0;
    trackPos().forEach((p, pi) => { const k = (p.items || []).filter((it) => deptOf(it) === d.id).length; if (k) { n += k; pos.push(pi); } });
    return Object.assign({}, d, { n, pos });
  }).filter((d) => d.n);
}
/* p726 (martin): IRIS takes time to think before the answer shows: a random 5, 7, 9, 12 or 15 seconds (or longer if the search itself is slower) */
const THINK_S = [4, 6, 8]; /* p728 (martin): 4, 6 or 8 seconds */
const thinkSeq = {};
/* p727 (martin): the app's success / error sounds when IRIS gives the answer (menu Sounds On/Off still rules) */
function irisSound(ok) { try { if (window.armSearchIntent) window.armSearchIntent(); const f = ok ? window.playSystemSuccess : window.playSystemError; if (typeof f === 'function') f(); } catch (_) {} }
function thinkTimer(kind) { const id = (thinkSeq[kind] = (thinkSeq[kind] || 0) + 1), ms = THINK_S[Math.floor(Math.random() * THINK_S.length)] * 1000, t0 = Date.now();
  return { id, wait: () => new Promise((ok) => setTimeout(ok, Math.max(0, ms - (Date.now() - t0)))), live: () => id === thinkSeq[kind],
    /* p727 (martin): nothing found = IRIS turns red and keeps looking 3 to 5 more seconds before saying so */
    miss: async () => { st.irisMiss = kind; if (st.on) paint(); await new Promise((ok) => setTimeout(ok, (3 + Math.floor(Math.random() * 3)) * 1000)); if (st.irisMiss === kind) st.irisMiss = ''; } }; }
async function runTrack(q) {
  q = String(q || '').trim().replace(/[?!.]+$/, '').replace(/^(po|lpo)[\s#:-]*/i, '');
  st.q = q; st.fold = null; st.po = null; st.track = null; st.lastInv = '';
  if (!q) { paint(); return; }
  remember(q, 'inv');
  if (!window.ibaTrack) { st.track = { mode: 'error', message: 'Search is not loaded yet. Try again in a moment.' }; paint(); return; }
  st.tracking = true; st.dirHits = []; paint();
  const tk = thinkTimer('inv');
  // p511 Direct approval: a PO number also looks in the Direct database (own folder, not mixed with invoices)
  const dirP = (/^\d{3,}$/.test(q) && D() && D().ready()) ? D().searchPo(q).catch(() => []) : Promise.resolve([]);
  try { st.track = await window.ibaTrack.search(/^\d{3,}$/.test(q) ? { po: q, documentPreview: true } : { vendor: q, documentPreview: true }); }
  catch (e) { console.warn('[phone next] search', e); st.track = { mode: 'error', message: 'The search failed. Try again.' }; }
  st.dirHits = await dirP;
  await tk.wait(); if (!tk.live()) return;
  { const t = st.track, miss = !(st.dirHits || []).length && (!t || (t.mode !== 'pos' && t.mode !== 'suggest')); if (miss) { await tk.miss(); if (!tk.live()) return; } irisSound(!miss); }
  st.tracking = false;
  if (st.on) paint();
}
function recent(side) { try { return JSON.parse(localStorage.getItem(RECENT_LS + (side || st.side)) || '[]').slice(0, 3); } catch (_) { return []; } }
function remember(q, side) { side = side || st.side; try { const l = [q].concat(recent(side).filter((x) => norm(x) !== norm(q))).slice(0, 3); localStorage.setItem(RECENT_LS + side, JSON.stringify(l)); } catch (_) {} }

// ---------------------------------------------------------------- folders (material)
const MFOLDS = [
  { id: 'src', name: 'Source site', sub: 'Pending Source', c: '#F3D48F' },
  { id: 'adm', name: 'COO approval', sub: 'Pending Admin', c: '#C9B6FF' },
  { id: 'road', name: 'On the road', sub: 'In Transit · to receive', c: '#9FD7E0' },
  { id: 'use', name: 'Confirm usage', sub: 'Pending Confirmation', c: '#F2B8A0' },
  { id: 'done', name: 'Completed', sub: 'Received · Closed', c: '#A8E6C4' }
];
const MSTEP = ['src', 'adm', 'road', 'done'];
function stepOf(s) {
  const x = norm(s);
  if (x === 'pending source') return 'src';
  if (x === 'pending admin' || x === 'pending') return 'adm';
  if (x === 'in transit' || x === 'approved') return 'road';
  if (x === 'pending confirmation') return 'use';
  return 'done';
}
const TRF_RE = /^\s*(trf|stk|use|ret|rst)[\s#:-]*([a-z0-9]+)\s*$/i;
function trfId(q) { const m = String(q || '').match(TRF_RE); if (!m) return ''; const n = m[2].toUpperCase(); return m[1].toUpperCase() + '-' + (/^\d+$/.test(n) ? n.padStart(4, '0') : n); }
async function runMat(q) {
  q = String(q || '').trim();
  st.mq = q; st.mfold = null; st.mres = null; st.stockOpen = false;
  if (!q) { paint(); return; }
  remember(q, 'mat');
  if (!window.ibaOfficeMaterialSearch) { st.mres = { error: 'Material search is not loaded yet. Try again in a moment.' }; paint(); return; }
  st.msearching = true; paint();
  const tk = thinkTimer('mat');
  try {
    const r = await window.ibaOfficeMaterialSearch(q, trfId(q));
    if (r && r.error) st.mres = { error: r.error };
    else {
      const rows = r && r.transfers ? r.transfers.filter((x) => x.found && !x.hidden).flatMap((x) => (x.items || []).map((it) => ({
        control: x.control || it.control, type: it.type || x.type || 'Transfer', products: it.product || it.product_id || '', from: it.from || x.from || '', to: it.to || x.to || '',
        status: it.step || '', waiting_for: it.waiting_for || '', created: it.created || '', qty: it.qty_ordered || '' })))
        : ((r && r.items) || []);
      st.mres = { rows, note: (r && r.note) || '' };
    }
  } catch (e) { console.warn('[phone next] material search', e); st.mres = { error: 'Material search failed. Try again.' }; }
  await tk.wait(); if (!tk.live()) return;
  { const miss = !st.mres || st.mres.error || !(st.mres.rows || []).length; if (miss) { await tk.miss(); if (!tk.live()) return; } irisSound(!miss); }
  st.msearching = false;
  if (st.on) paint();
}
// stock: the copy already on this phone (Item search / Material Stock loaded it); nothing is downloaded here
function stockList() {
  try { if (typeof allMaterialStockData !== 'undefined' && Array.isArray(allMaterialStockData) && allMaterialStockData.length) return allMaterialStockData; } catch (_) {}
  try { const c = JSON.parse(localStorage.getItem('cached_MATERIAL_STOCK') || '{}'); if (Array.isArray(c.data) && c.data.length) return c.data; } catch (_) {}
  return null;
}
function stockFor(q) {
  const list = stockList(); if (!list) return null;
  const words = norm(q).split(' ').filter((w) => w.length > 1);
  if (!words.length || trfId(q)) return null;
  const pname = (i) => String(i.productName || i.ProductName || i.name || '').trim();
  const pid = (i) => String(i.productID || i.productId || i.ProductID || '').trim();
  const hits = list.filter((i) => i && i.sites && (pname(i) || pid(i)) && words.every((w) => norm(pid(i) + ' ' + pname(i) + ' ' + (i.details || '')).includes(w)));
  if (!hits.length) return null;
  const it = hits[0];
  const rows = Object.keys(it.sites).map((k) => [k, num(it.sites[k])]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return { name: pname(it) || pid(it), code: pid(it), unit: String(it.unit || ''), rows, more: hits.length - 1 };
}

// ---------------------------------------------------------------- views
function greet() { const h = (window.ibaQatarNow ? window.ibaQatarNow() : new Date()).getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
function chips(attr) { const r = recent(attr === 'data-mq' ? 'mat' : 'inv'); return r.length ? `<div class="chips">${r.map((x) => `<button type="button" ${attr}="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''; }
const isUrg = (t) => { try { return !!(A() && A().isUrgent(t)); } catch (_) { return false; } };
const amtOf = (t) => t.amountPaid || t.amount || t.invValue || '';
const money = (v) => { try { return A() ? A().money(v) : fmtQ(num(v)); } catch (_) { return String(v || ''); } };

function vHome() {
  const tc = invTaskCount(), ap = invoiceApprovalCount();
  const tiles = [
    canInv() ? `<button type="button" class="tile" data-go="approve"><span class="n o">${ap}</span><small>Waiting for your approval</small></button>` : `<div class="tile off"><span class="n">–</span><small>No approvals for you</small></div>`,
    `<button type="button" class="tile" data-go="tasks"><span class="n t">${tc}</span><small>Tasks sent to you</small></button>`,
    `<button type="button" class="tile" data-go="search"><span class="n">${trackPos().length || '–'}</span><small>${trackPos().length ? 'POs in your last search' : 'Search folders'}</small></button>`
  ].join('');
  return `${greeting('Ask me about any vendor, PO, invoice or site.')}
    <form class="ask" data-form="inv"><input type="search" name="q" placeholder="PO number or vendor" aria-label="Ask IBA Information" enterkeyhint="search" autocomplete="off"><button type="submit">Ask</button></form>
    ${chips('data-q')}
    <div class="tiles">${tiles}</div>${repDoor()}
    ${upNext(false)}`;
}
function vHomeMat() {
  const canApprove = canMat(), jobs = matJobs();
  const road = jobs.filter((j) => stepOf(j.step) === 'road').length;
  const tiles = [
    canApprove ? `<button type="button" class="tile" data-go="approve"><span class="n o">${st.stk.length}</span><small>Waiting for your approval</small></button>` : `<div class="tile off"><span class="n">–</span><small>COO or Super Admin approval</small></div>`,
    `<button type="button" class="tile" data-go="tasks"><span class="n t">${jobs.length}</span><small>Material jobs for you</small></button>`,
    `<button type="button" class="tile" data-go="tasks"><span class="n">${road}</span><small>On the road to you</small></button>`
  ].join('');
  return `${greeting('Ask me about any item, stock, vehicle or transfer.')}
    <form class="ask" data-form="mat"><input type="search" name="q" placeholder="Item, vehicle or TRF no." aria-label="Ask about material" enterkeyhint="search" autocomplete="off"><button type="submit">Ask</button></form>
    ${chips('data-mq')}
    <div class="tiles">${tiles}</div>${repDoor()}
    ${upNext(false)}`;
}

function greeting(message) {
  const orb = centerOrb();
  const first = myName().split(/\s+/)[0];
  return `<div class="hello">${orb}<h2>${greet()}${first ? ', ' + esc(first) : ''}</h2><p>${esc(message)}</p></div>`;
}
function nextItems() {
  const item = (kind, key, tag, title, sub) => ({ kind, key: String(key), tag, title, sub });
  if (st.side === 'mat') {
    const approvals = canMat() ? st.stk : [];
    const keys = new Set(approvals.map((t) => String(t.key)));
    return [
      ...approvals.map((t) => item('stock', t.key, 'TRF', t.productName || 'Material request', t.controlNumber)),
      ...matJobs().filter((t) => !keys.has(String(t.key))).map((t) => item('job', t.key, 'TRF', t.product || t.type, [t.control, t.step].filter(Boolean).join(' · ')))
    ];
  }
  return [
    ...st.inv.slice().sort((a, b) => isUrg(b) - isUrg(a)).map((t) => item('invoice', t.key, 'INV', t.vendorName || 'Invoice', ['PO ' + t.po, t.invNumber, isUrg(t) ? 'Urgent' : t.kind === 'ceo' ? 'CEO Approval' : 'For Approval'].filter(Boolean).join(' · '))),
    ...st.dir.map((t) => item('direct', t.key, 'DIR', t.vendor || 'Direct approval', ['PO ' + t.po, t.invNo, 'Direct'].filter(Boolean).join(' · '))),
    ...asks().map((t) => item('ask', t.id, 'ASK', t.kind === 'now' ? 'Do this now' : 'Reminder', ['PO ' + t.po, t.inv, t.status].filter(Boolean).join(' · '))),
    ...st.qs.map((t) => item('question', t.key, 'ASK', t.vendorName || 'Question', t.status)),
    ...invTasks().map((t) => item('task', t.key, /srv/i.test(t.status) ? 'SRV' : 'INV', t.status || t.type || 'Task', [t.po ? 'PO ' + t.po : '', t.vendor, t.ref].filter(Boolean).join(' · ')))
  ];
}
function upNext(full) {
  const items = nextItems(), count = items.length;
  const rows = (full ? items : items.slice(0, 3)).map((t) => `<button type="button" class="row" data-next-kind="${t.kind}" data-next-key="${esc(t.key)}"><span class="ic">${t.tag}</span><span class="m"><b>${esc(t.title)}</b><small>${esc(t.sub || '')}</small></span><span class="r" aria-hidden="true">›</span></button>`).join('');
  return `${full ? '<button type="button" class="back" data-go="home">‹ Home</button>' : ''}
    <div class="sec"><h3>Up next</h3><span class="up-count">${count}</span></div>
    ${rows || '<div class="empty">Nothing is waiting for you.</div>'}
    ${!full && count ? `<button type="button" class="up-more" data-go="next" aria-label="More… Show all ${count} Up next items">More…</button>` : ''}`;
}
function vNextDetail() {
  const { kind, key, from } = st.detail;
  let content = '';
  if (kind === 'invoice' && canInv()) {
    const t = st.inv.find((x) => String(x.key) === key);
    if (t) content = invCard(t);
  } else if (kind === 'direct') {
    const t = st.dir.find((x) => String(x.key) === key);
    if (t) content = dirCard(t);
  } else if (kind === 'stock' && canMat()) {
    const t = st.stk.find((x) => String(x.key) === key);
    if (t) content = stkCard(t);
  } else if (kind === 'job') {
    content = vTasksMat(key);
  } else {
    content = vTasks({ kind, key });
  }
  return `<button type="button" class="back" data-go="${from}">‹ Up next</button>${content || '<div class="empty">This request is no longer waiting.</div>'}`;
}

// approve
function selBar(kind, list) {
  const keys = list.map((x) => kind + x.key), n = keys.filter((k) => st.sel.has(k)).length, all = n > 0 && n === keys.length;
  const tot = kind === 'i' || kind === 'd' ? list.filter((x) => st.sel.has(kind + x.key)).reduce((a, x) => a + num(kind === 'd' ? x.amount : amtOf(x)), 0) : 0;
  return `<div class="selbar"><button type="button" class="all" data-all="${kind}"><span class="tick" aria-pressed="${all}"></span>Select all ${list.length}</button><button type="button" class="btn ok go" data-many="${kind}"${n ? '' : ' disabled'}>Approve${n ? ' ' + n : ''}${tot ? ' · ' + fmtQ(tot) : ''}</button></div>`;
}
function invCard(t) {
  const k = 'i' + t.key, pdf = A() ? A().pdfUrl(t) : '', ceo = t.kind === 'ceo', lock = !tickOk(t);
  return `<article class="ac${st.sel.has(k) ? ' sel' : ''}" data-card="${esc(k)}"><div class="h"><div style="display:flex;align-items:center"><button type="button" class="tick${lock ? ' lock' : ''}" data-tick="${esc(k)}" aria-pressed="${st.sel.has(k)}" aria-label="${lock ? 'Open the invoice first' : 'Select'}"></button><div class="amt">${esc(money(amtOf(t)))}<small>QAR</small></div></div><span>${t.dna ? '<span class="tag t">DNA</span> ' : ''}${isUrg(t) ? '<span class="tag u">Urgent</span>' : `<span class="tag${t.kind === 'ceo' ? ' u' : ''}">${t.kind === 'ceo' ? 'CEO Approval' : /^coo approval$/i.test(String(t.status || '')) ? 'COO Approval' : 'For Approval'}</span>`}</span></div>
    <h4>${esc(t.vendorName || 'Unknown vendor')}</h4>
    <div class="meta"><div><small>PO</small><b>${esc(t.po)}</b></div><div><small>Invoice</small><b>${esc(t.invNumber || '—')}</b></div><div><small>Site</small><b>${esc(t.site || '—')}</b></div></div>
    ${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}${ceo ? poBox(t) : ''}
    <div class="btns"><button type="button" class="btn pdf" data-${ceo ? 'view' : 'pdfurl'}="${esc(ceo ? t.key : pdf || '')}"${pdf ? '' : ' disabled'}>${ceo ? 'View invoice' : 'PDF'}</button><button type="button" class="btn rej" data-rej="${esc(t.key)}">Reject</button><button type="button" class="btn ok" data-ok="${esc(t.key)}">Approve</button></div></article>`;
}
// p814 (martin): the MD's CEO Approval invoices come as summary notes, like his PDFs: vendor summary (2+ invoices of one vendor),
// site summary (one-invoice vendors of one site), else single. He opens a note, views each invoice, ticks it and approves the ticked ones;
// the rest stay in CEO Approval. A tick unlocks only after he opened that invoice (or it has no PDF).
const tickOk = () => true; // p837 (martin): no need to open each invoice first; the summary lines start ticked OK
function ceoNotes(list) {
  const low = (v) => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase(), vend = new Map(), out = [], one = [];
  // p829: invoices of one real Summary Note (the one martin printed and signed) stay together first
  const byNote = new Map(); list.forEach((t) => { const n = String(t.summaryNote || '').trim(); if (n) { if (!byNote.has(n)) byNote.set(n, []); byNote.get(n).push(t); } });
  const inNote = new Set(); [...byNote].sort((a, b) => a[0].localeCompare(b[0])).forEach(([n, rows]) => { if (rows.length < 2) return; const vs = new Set(rows.map((t) => low(t.vendorName))); out.push({ id: 'n:' + n, kind: vs.size === 1 ? 'vendor' : 'site', label: vs.size === 1 ? rows[0].vendorName : n, note: n, rows }); rows.forEach((t) => inNote.add(t)); });
  list = list.filter((t) => !inNote.has(t));
  list.forEach((t) => { const v = low(t.vendorName) || '?'; if (!vend.has(v)) vend.set(v, []); vend.get(v).push(t); });
  [...vend].sort((a, b) => a[0].localeCompare(b[0])).forEach(([v, rows]) => { if (rows.length > 1 && v !== '?') out.push({ id: 'v:' + v, kind: 'vendor', label: rows[0].vendorName, rows }); else one.push(...rows); });
  const site = new Map(); one.forEach((t) => { const s = low(t.site) || '?'; if (!site.has(s)) site.set(s, []); site.get(s).push(t); });
  [...site].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true })).forEach(([s, rows]) => rows.forEach((t) => out.push({ id: 'i:' + t.key, kind: 'single', label: t.vendorName, rows: [t] }))); // p842 (martin): no site summary any more: vendor summary note or single, singles sorted by site
  // p842 (martin): sorted by site so the MD can sign site by site (a note on several sites goes under its main site)
  const siteOf = (g) => { const c = new Map(); g.rows.forEach((t) => { const k = String(t.site || '').trim(); c.set(k, (c.get(k) || 0) + 1); }); return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en', { numeric: true }))[0][0] || '~'; };
  return out.map((g, i) => ({ g, i, s: siteOf(g) })).sort((a, b) => a.s.localeCompare(b.s, 'en', { numeric: true }) || a.i - b.i).map((x) => x.g);
}
// p840 (martin): the MD's note IS the Payment Summary page, drawn here from the invoices waiting (same look as the printed one):
// tap a PO number = open that invoice (unlocks its tick), tick in the OK column, Approve / Reject the ticked ones. Prepared By shows
// martin's signature (system_settings/md_summary_sig, saved by his office PC, js/iba-17-p27.js) and the day the invoices were sent.
let mdSig = null;
function loadSig() { if (mdSig !== null) return; mdSig = ''; try { const d = mainDb(); d && d.ref('system_settings/md_summary_sig/png').once('value').then((x) => { mdSig = x.val() || ''; if (st.note) paint(); }); } catch (_) {} }
const ORD = (i) => { const n = i + 1, s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
function words(n) { let w = ''; try { w = typeof numberToWords === 'function' ? numberToWords(n) : ''; } catch (_) {} if (!w) return ''; return /riyal/i.test(w) ? w : w + ' Qatari Riyals Only'; }
function mdPage(g) {
  loadSig();
  const rows = g.rows, okr = (t) => st.sel.has('i' + t.key), tot = rows.filter(okr).reduce((a, t) => a + num(amtOf(t)), 0), off = rows.filter((t) => !okr(t)), offTot = off.reduce((a, t) => a + num(amtOf(t)), 0), sites = new Set(rows.map((t) => t.site).filter(Boolean)).size;
  const pos = [...new Set(rows.map((t) => String(t.po)))], mine = new Set(rows.map((t) => String(t.key)));
  pos.forEach((po) => { if (!st.pobox[po]) loadPoBox(po); });
  const per = pos.map((po) => { const c = st.pobox[po] || {}, prev = (c.prev || []).filter((x) => !mine.has(po + '_' + x.key)).reduce((a, x) => a + x.amt, 0), now = rows.filter((t) => String(t.po) === po && okr(t)).reduce((a, t) => a + num(amtOf(t)), 0); return { po, prev, now, value: c.value || 0, ready: c.prev != null }; });
  const prevAll = per.reduce((a, x) => a + x.prev, 0), sent = Math.max(0, ...rows.map((t) => Number(t.requestedAt) || 0)) || Date.now();
  const vend = g.kind === 'vendor';
  // p842 (martin): payment history = the earlier invoices of each PO (With Accounts / Paid, word Previous), each with its link
  const hl = pos.flatMap((po) => ((st.pobox[po] || {}).prev || []).filter((x) => !mine.has(po + '_' + x.key)).map((x) => ({ po, ...x })));
  const hist = hl.length ? `<p style="margin-top:10px">PAYMENT HISTORY · PREVIOUS INVOICES</p><table><thead><tr><th>PO</th><th>INVOICE</th><th>DATE</th><th class="r">AMOUNT</th></tr></thead><tbody>${hl.map((x) => `<tr><td>${esc(x.po)}</td><td>${x.url ? `<a class="lk" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.inv || 'Invoice')}</a>` : esc(x.inv || '')}</td><td>${esc(x.date ? day(x.date) : '')}</td><td class="r">${esc(fmtQ(x.amt))}</td></tr>`).join('')}</tbody></table>` : '';
  const tr = rows.map((t, i) => { const k = 'i' + t.key, lock = false, on = st.sel.has(k);
    return `<tr${on ? '' : ' class="nok"'}><td>${ORD(i)}</td><td><button type="button" class="lk" data-view="${esc(t.key)}">${esc(t.po)}</button>${st.seen.has(String(t.key)) ? ' <small class="ok">✓</small>' : ''}</td><td><span class="pill">${esc(t.site || '')}</span></td><td class="d">${vend ? '' : '<b>' + esc(t.vendorName || '') + '</b><br>'}${esc(t.invNumber || '')}<span class="dd" style="display:none">${esc(t.invoiceDate ? day(t.invoiceDate) : '')}</span></td><td class="bd">${esc(t.invoiceDate ? day(t.invoiceDate) : '')}</td><td class="r">${esc(money(amtOf(t)))}</td><td class="c"><button type="button" class="tick${lock ? ' lock' : ''}" data-tick="${esc(k)}" aria-pressed="${on}" aria-label="${on ? 'OK' : 'Not OK'}"></button>${on ? '' : '<small class="nk">Not OK</small>'}</td></tr>`; }).join('');
  return `<div class="mdp"><div class="lg">IBA</div><div class="ti"><h2>Payment <span>Summary</span></h2><p>Date <b>${esc(day(Date.now()))}</b><br>${rows.length} invoices · ${sites} site${sites === 1 ? '' : 's'}</p></div>
    <div class="cds"><div><small>SUMMARY FOR</small><b>${esc(vend ? rows[0].vendorName || '' : g.label || '')}</b></div><div><small>PREVIOUS PAYMENT</small><b>${esc(fmtQ(prevAll))}</b></div><div class="cu"><small>CURRENT PAYMENT</small><b>${esc(fmtQ(tot))}</b></div></div>
    <table><thead><tr><th>S/N</th><th>P.O. NO.</th><th>SITE</th><th>BILL DESCRIPTION</th><th class="bd">BILL DATE</th><th class="r">AMOUNT</th><th>OK</th></tr></thead><tbody>${tr}</tbody></table>
    <div class="wd"><div><small>AMOUNT IN WORDS</small>${esc(words(tot))}</div><div class="r"><small>TOTAL · QAR</small><b>${esc(fmtQ(tot))}</b>${off.length ? `<small class="nk">${off.length} not OK · ${esc(fmtQ(offTot))} left out</small>` : ''}</div></div>
    <div class="sg"><div>${mdSig ? `<img alt="" src="${esc(mdSig)}">` : ''}<i>Irwin<br>${esc(day(sent))}</i><b>Prepared By</b></div><div><span class="esn">Your ESN goes here when you approve</span><b>Managing Director</b></div></div>
    <div class="pp"><p>FOR REFERENCE ONLY · NOT PART OF THE PAYMENT</p><table><thead><tr><th>PER PO · QAR</th><th class="r">PREVIOUS</th><th class="r">THIS NOTE</th><th class="r">TOTAL</th></tr></thead><tbody>${per.map((x) => `<tr><td><b>PO ${esc(x.po)}</b>${x.value ? '<br><small>PO value ' + esc(fmtQ(x.value)) + '</small>' : ''}</td><td class="r">${x.ready ? esc(fmtQ(x.prev)) : '…'}</td><td class="r">${esc(fmtQ(x.now))}</td><td class="r"><b>${esc(fmtQ(x.prev + x.now))}</b></td></tr>`).join('')}</tbody></table>${hist}</div></div>`;
}
function noteCard(g) {
  const tot = g.rows.reduce((a, t) => a + num(amtOf(t)), 0), seen = g.rows.filter((t) => st.seen.has(String(t.key))).length;
  const sub = g.kind === 'vendor' ? [...new Set(g.rows.map((t) => t.site).filter(Boolean))].map((x) => 'Site ' + x).join(' · ') : [...new Set(g.rows.map((t) => t.vendorName).filter(Boolean))].join(' · ');
  return `<button type="button" class="sn" data-sn-open="${esc(g.id)}"><div class="r"><span class="tag${g.kind === 'vendor' ? ' u' : ' t'}">${g.kind === 'vendor' ? 'Vendor summary' : 'Site summary'}</span><span class="amt">${esc(fmtQ(tot))} <small>QAR</small></span></div>
    <div class="r" style="margin-top:6px"><b class="l">${esc(g.label || '')}</b><small>${g.rows.length} invoices${seen ? ' · ' + seen + ' viewed' : ''}</small></div>${sub ? `<small>${esc(sub)}</small>` : ''}<div style="margin-top:8px;color:#5CD3E3;font-weight:700;font-size:13px">Open note ›</div></button>`;
}
function vNote(g, seg) {
  const n = g.rows.filter((t) => st.sel.has('i' + t.key)).length, tot = g.rows.filter((t) => st.sel.has('i' + t.key)).reduce((a, t) => a + num(amtOf(t)), 0);
  return `<button type="button" class="back" data-sn-close>‹ All approvals</button><p class="muted snhint" style="margin:0 0 10px">All lines are OK. Tap a PO number to see that invoice. Untick a line to leave it out; it goes back with your note.</p>
    ${mdPage(g)}<div class="mdbar"><button type="button" class="btn rej" data-sn-rej="${esc(g.id)}">Reject all ${g.rows.length}</button><button type="button" class="btn ok" data-sn-ok="${esc(g.id)}"${n ? '' : ' disabled'}>${n ? 'Approve ' + n + ' · ' + esc(fmtQ(tot)) : 'Nothing ticked'}${n && n < g.rows.length ? '<small style="display:block;font-weight:600;font-size:11px">' + (g.rows.length - n) + ' not OK go back</small>' : ''}</button></div>`;
}
// p814: PO box on each CEO card: PO value, the earlier invoices of this PO (With Accounts or Paid, same rule as the Summary Note Per PO box) with links,
// this invoice, total and balance. Reads only invoice_entries/<PO>, once per PO. The word is "Previous", never "Paid".
let poBase = null;
async function loadPoBox(po) {
  const c = st.pobox[po] = { loading: true };
  try {
    if (!poBase) poBase = Promise.resolve(window.ensureInvoicePOBaseDataFetched ? window.ensureInvoicePOBaseDataFetched() : null).catch(() => null);
    const d = (() => { try { return (typeof invoiceDb !== 'undefined' && invoiceDb) || window.invoiceDb; } catch (_) { return window.invoiceDb; } })();
    const all = d ? ((await d.ref('invoice_entries/' + po).once('value')).val() || {}) : {};
    await Promise.race([poBase, new Promise((ok) => setTimeout(ok, 6000))]);
    const pd = (() => { try { return (typeof allPOData !== 'undefined' && allPOData) || window.allPOData || {}; } catch (_) { return window.allPOData || {}; } })();
    const row = pd[po] || pd[String(po).toUpperCase()] || null, pay = (v) => num(v && (v.amountPaid || v.amtPaid || v.paidAmount));
    c.value = row ? num(row.Amount || row['PO Amount'] || row['PO Value']) : 0;
    c.prev = Object.entries(all).filter(([, v]) => { const s = String((v && v.status) || '').toLowerCase(); return /with accounts/.test(s) || (/\bpaid\b/.test(s) && !/unpaid/.test(s)); })
      .map(([k, v]) => ({ key: k, amt: pay(v), inv: v.invNumber || '', date: v.invoiceDate || '', url: A() ? A().pdfUrl(v) : '' })).filter((x) => x.amt > 0)
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  } catch (e) { c.err = true; }
  c.loading = false; if (st.view === 'approve') paint();
}
function poBox(t) {
  const po = String(t.po || ''); if (!po) return '';
  const c = st.pobox[po]; if (!c) { loadPoBox(po); return '<div class="pobox"><small>Reading PO ' + esc(po) + '…</small></div>'; }
  if (c.loading) return '<div class="pobox"><small>Reading PO ' + esc(po) + '…</small></div>';
  if (c.err) return '<div class="pobox"><small>Could not read PO ' + esc(po) + '.</small></div>';
  const prev = c.prev.filter((x) => String(po + '_' + x.key) !== String(t.key)), p = prev.reduce((a, x) => a + x.amt, 0), now = num(amtOf(t)), tot = p + now, bal = c.value ? c.value - tot : null;
  return `<div class="pobox"><div class="g"><div><small>PO value</small><b>${c.value ? esc(fmtQ(c.value)) : '—'}</b></div><div><small>Previous (${prev.length})</small><b>${esc(fmtQ(p))}</b></div>
    <div><small>This invoice</small><b>${esc(fmtQ(now))}</b></div><div><small>Total</small><b>${esc(fmtQ(tot))}</b></div>
    ${bal != null ? `<div><small>Balance</small><b class="${Math.abs(bal) < 1 ? 'ok' : ''}">${Math.abs(bal) < 1 ? 'PO complete · 0.00' : esc(fmtQ(bal))}</b></div>` : ''}</div>
    ${prev.length ? `<ol>${prev.map((x) => `<li>${x.url ? `<button type="button" data-pdfurl="${esc(x.url)}">${esc(x.inv || 'Invoice')}</button>` : esc(x.inv || 'Invoice')} · ${esc(fmtQ(x.amt))}</li>`).join('')}</ol>` : ''}</div>`;
}
const ceoSingles = () => { const sh = shownInv(); return sh.some((t) => t.kind === 'ceo') ? ceoNotes(sh.filter((t) => t.kind === 'ceo')).filter((x) => x.kind === 'single').map((x) => x.rows[0]) : sh; }; // p814
const shownInv = () => st.inv.filter((t) => st.urg === 'urgent' ? isUrg(t) : !isUrg(t));
function dirCard(t) {
  const k = 'd' + t.key, pdf = D() ? D().pdfUrl(t.pdfName) : '';
  return `<article class="ac${st.sel.has(k) ? ' sel' : ''}" data-card="${esc(k)}"><div class="h"><div style="display:flex;align-items:center"><button type="button" class="tick" data-tick="${esc(k)}" aria-pressed="${st.sel.has(k)}" aria-label="Select"></button><div class="amt">${esc(money(t.amount))}<small>QAR</small></div></div><span class="tag t">Direct</span></div>
    <h4>${esc(t.vendor || 'Unknown vendor')}</h4><span class="muted">Sent by ${esc(t.enteredBy || '—')}${t.enteredAt ? ' · ' + esc(day(t.enteredAt)) : ''}${D() && D().approvalsOf(t).length ? ' · approval ' + (D().approvalsOf(t).length + 1) + ' of ' + D().MAX_APPROVALS : ''}</span>
    <div class="meta"><div><small>PO</small><b>${esc(t.po)}</b></div><div><small>Invoice</small><b>${esc(t.invNo || '—')}</b></div><div><small>Site</small><b>${esc(t.site || '—')}</b></div></div>
    ${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}
    <div class="btns"><button type="button" class="btn pdf" data-pdfurl="${esc(pdf || '')}"${pdf ? '' : ' disabled'}>PDF</button><button type="button" class="btn rej" data-drej="${esc(t.key)}">Reject</button><button type="button" class="btn ok" data-dok="${esc(t.key)}">Approve</button></div></article>`;
}
// p524: HR manpower transfer request waiting for my signature (COO / Managing Director / HR Manager)
function hrWageGroups(employees, render) {
  return H().wageGroups(employees).map(group =>
    `<section class="hr-wage-group"><div class="hr-wage-title note"><b>${esc(group.label)}</b><span>${group.employees.length} ${group.employees.length === 1 ? 'employee' : 'employees'}</span></div>
      ${group.employees.map(employee => `<div class="hr-person"><span class="hr-person-num">${employee.number}.</span><div class="hr-person-body">
        <b>${esc(employee.name || '—')}</b><small class="muted">${esc([H().employeeCode(employee.code), employee.designation].filter(Boolean).join(' · '))}</small>
        ${render(employee)}</div></div>`).join('')}</section>`).join('');
}
function hrCard(t) {
  const k = 'h' + t.key, emps = Object.values(t.employees || {}), X = H(), stp = X ? X.stepOf(t) : null;
  return `<article class="ac" data-card="${esc(k)}"><div class="h"><b>${esc(t.reqNo || '')}</b><span class="tag u">${esc(stp ? stp.label : t.status || '')}</span></div>
    <h4>${esc([t.toSite && t.toSite.code, t.toSite && t.toSite.name].filter(Boolean).join(' · ') || 'Transfer')}</h4><span class="muted">From ${esc([t.fromSite && t.fromSite.code, t.fromSite && t.fromSite.name].filter(Boolean).join(' · ') || '—')} · by ${esc(t.createdBy || 'HR')}</span>
    <div class="meta"><div><small>Start</small><b>${esc(day(t.startDay))}</b></div><div><small>Completion</small><b>${esc(day(t.endDay))}</b></div><div><small>People</small><b>${emps.length}</b></div></div>
    ${hrWageGroups(emps, e => `<small>${esc(e.task || t.task || '')}</small>`)}
    <button type="button" class="btn" style="width:100%;margin-bottom:8px" data-hr-form="${esc(t.key)}">View form</button>
    <div class="btns b2"><button type="button" class="btn rej" data-hrej="${esc(t.key)}">Reject</button><button type="button" class="btn ok" data-hok="${esc(t.key)}">Approve</button></div>
    ${stp?.k === 'coo' && !t.extension && !Object.keys(t.signs || {}).length ? `<button type="button" class="btn" data-hreturn="${esc(t.key)}">Return to HR for changes</button>` : ''}</article>`;
}
async function returnHr(key) {
  const request = st.hr.find(x => String(x.key) === String(key));
  if (!request || !H()) return;
  const reason = await noteSheet(`Return ${esc(request.reqNo || 'this request')} to HR?`, 'Tell HR what dates need to change.');
  if (reason == null) return;
  try {
    await H().returnHrDates(key, reason);
    st.hr = st.hr.filter(x => x !== request);
    paint();
    toast('Returned to HR for changes');
    loadInv(true);
  } catch (error) { toast(error.message || 'Could not return the request.'); }
}
// p814 (martin): the MD sees the printed HR form (COO's ESN already in its box) before he approves
const hrRec = (key) => st.hr.find((x) => String(x.key) === String(key)) || st.hrAll.find((x) => String(x.key) === String(key));
function hrForm(key) {
  const t = hrRec(key); if (!t || !H() || !H().formHtml) return toast('The form is not ready yet.');
  const mine = st.hr.some((x) => x === t); // p829: from the schedule the form is view only (Approve / Reject only while it waits for me)
  sheet(`<h4>${esc(t.reqNo || 'Transfer')} · form</h4><div class="hrwrap" style="overflow:hidden;border-radius:10px;background:#fff;margin:8px 0"><iframe class="hrform" sandbox="allow-same-origin" title="Manpower form" style="width:1100px;height:800px;border:0;transform-origin:0 0;display:block"></iframe></div>
    ${mine ? `<div class="btns b2"><button type="button" class="btn rej" data-hrej="${esc(t.key)}">Reject</button><button type="button" class="btn ok" data-hok="${esc(t.key)}">Approve</button></div>` : ''}<button type="button" class="btn" style="width:100%;margin-top:8px" data-hr-full="${esc(t.key)}">Full screen</button><button type="button" class="btn" style="width:100%;margin-top:8px" data-x>Close</button>`);
  const f = root.querySelector('[data-sheet] iframe.hrform'); if (!f) return;
  // the A4 landscape form is drawn 1100 px wide and shrunk to the phone width, so the COO / MD boxes show without side scrolling
  f.onload = () => { try { const w = f.parentNode.clientWidth || 340, h = Math.max(500, f.contentDocument.documentElement.scrollHeight), k = w / 1100; f.style.height = h + 'px'; f.style.transform = 'scale(' + k + ')'; f.parentNode.style.height = Math.ceil(h * k) + 'px'; } catch (_) {} };
  f.srcdoc = H().formHtml(t);
}
// p816 (martin): the form in full screen. Fit = whole width of the phone; Zoom = real size, move around with the finger. Turn the phone for a bigger view.
function hrFull(key) {
  const t = hrRec(key); if (!t || !H() || !H().formHtml) return;
  let o = root.querySelector('[data-hrfull]'); if (o) o.remove();
  o = document.createElement('div'); o.setAttribute('data-hrfull', ''); o.style.cssText = 'position:fixed;inset:0;z-index:50;background:#0F2230;display:flex;flex-direction:column;padding-top:env(safe-area-inset-top)';
  o.innerHTML = `<div style="display:flex;align-items:center;gap:8px;padding:8px 10px"><b style="flex:1;font-size:15px;color:#fff">${esc(t.reqNo || 'Form')}</b><button type="button" class="btn" data-hrturn style="padding:0 14px;min-height:38px;line-height:38px">Turn</button><button type="button" class="btn" data-hrzoom style="padding:0 14px;min-height:38px;line-height:38px">Zoom</button><button type="button" class="btn ok" data-hrclose style="padding:0 14px;min-height:38px;line-height:38px">Close</button></div>
    <div data-hrbox style="flex:1;overflow:auto;-webkit-overflow-scrolling:touch;background:#fff"><div data-hrin><iframe sandbox="allow-same-origin" title="Manpower form" style="width:1100px;height:800px;border:0;transform-origin:0 0;display:block;background:#fff"></iframe></div></div>`;
  root.appendChild(o);
  const box = o.querySelector('[data-hrbox]'), inner = o.querySelector('[data-hrin]'), f = o.querySelector('iframe'); let zoom = false, h = 800, turn = null;
  // p833 (martin): a normal phone held upright shows the form sideways (landscape) so it fills the screen; a wide screen (phone turned, Fold / Duo open, tablet) shows it straight. Turn = switch by hand.
  const upright = () => innerWidth < innerHeight && innerWidth < 700;
  const fit = () => {
    const W = box.clientWidth || 360, Hh = box.clientHeight || 600, rot = turn == null ? upright() : turn;
    const k = zoom ? 1 : rot ? Math.min(Hh / 1100, W / h) : Math.min(W / 1100, Hh / h); // p840 (martin, iPhone Duo): Fit = the whole page on screen, upright and turned
    f.style.transform = rot ? 'translateX(' + (h * k) + 'px) rotate(90deg) scale(' + k + ')' : 'scale(' + k + ')';
    inner.style.width = Math.ceil((rot ? h : 1100) * k) + 'px'; inner.style.height = Math.ceil((rot ? 1100 : h) * k) + 'px'; inner.style.margin = zoom ? '0' : '0 auto';
    o.querySelector('[data-hrzoom]').textContent = zoom ? 'Fit' : 'Zoom';
  };
  f.onload = () => { try { h = Math.max(300, f.contentDocument.body.scrollHeight + 28); f.style.height = h + 'px'; } catch (_) {} fit(); };
  f.srcdoc = H().formHtml(t);
  const onR = () => { if (!o.isConnected) return removeEventListener('resize', onR); fit(); }; addEventListener('resize', onR);
  o.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); if (b.hasAttribute('data-hrclose')) { o.remove(); removeEventListener('resize', onR); dispatchEvent(new Event('resize')); /* p834: still turned after Close = the app follows the screen as usual */ } else if (b.hasAttribute('data-hrzoom')) { zoom = !zoom; fit(); } else if (b.hasAttribute('data-hrturn')) { turn = !(turn == null ? upright() : turn); fit(); } });
  fit();
}
async function approveHr(key) {
  const t = st.hr.find((x) => String(x.key) === String(key)); if (!t || !H()) return;
  const pending = sheet(`<h4>Approve ${esc(t.reqNo || 'this transfer')}?</h4><p>${esc(Object.keys(t.employees || {}).length)} people to ${esc((t.toSite && t.toSite.code) || '')} · ${esc(day(t.startDay))} to ${esc(day(t.endDay))}. An ESN is registered.</p>
    ${H().canWaiveMd?.(t) ? '<label><input type="checkbox" data-waive-md> Managing Director signature not required</label>' : ''}
    <div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn ok" data-y>Approve</button></div>`);
  const checkbox = root.querySelector('[data-sheet] [data-waive-md]');
  if (!(await pending)) return;
  try {
    const stp = H().stepOf(t), r = await H().sign(t, 'screen', { waiveMd: Boolean(checkbox?.checked) });
    vanish(['h' + t.key], () => { st.hr = st.hr.filter((x) => x !== t); paint(); toast('Approved · ' + ((stp && r.signs && r.signs[stp.k] && r.signs[stp.k].esn) || 'ESN registered')); });
  } catch (e) { toast('Not approved: ' + ((e && e.message) || e)); }
  loadInv(true);
}
async function rejectHr(key) {
  const t = st.hr.find((x) => String(x.key) === String(key)); if (!t || !H()) return;
  const note = await noteSheet(`Reject ${esc(t.reqNo || 'this transfer')}?`, `Write a short note for ${esc(t.createdBy || 'HR')}.`);
  if (note == null) return;
  try { await H().reject(t, note); vanish(['h' + t.key], () => { st.hr = st.hr.filter((x) => x !== t); paint(); toast('Rejected · note sent back'); }); }
  catch (e) { toast('Not rejected: ' + ((e && e.message) || e)); }
  loadInv(true);
}
// p565: Manpower side Approve = HR transfers waiting for my signature (same cards as before)
// p566 (martin): ONE Approve page for every side: Urgent | Normal | Direct | Material | Manpower.
// The top switch lights nothing when you open Approve; picking a tab lights its side (Invoice / Material / Manpower).
const AP_SIDE = { urgent: 'inv', normal: 'inv', direct: 'inv', mat: 'mat', hr: 'hr' };
function apTabs() {
  const nu = canInv() ? st.inv.filter(isUrg).length : 0, nn = canInv() ? st.inv.length - nu : 0, nd = canInv() ? st.dir.length : 0;
  const nm = canMat() ? st.stk.length : 0, nh = st.hr.length;
  const tabs = [];
  if (canInv()) tabs.push(['urgent', 'Urgent', nu, 'u'], ['normal', 'Normal', nn, ''], ['direct', 'Direct', nd, '']);
  if (canMat()) tabs.push(['mat', 'Material', nm, '']);
  if (sideOk('hr')) tabs.push(['hr', 'Manpower', nh, '']);
  return tabs;
}
// p829 (martin): Approve follows the top switch. Invoice = Urgent | Normal | Direct, Material = Material, Manpower = Manpower only.
function apSideTabs() { return apTabs().filter((x) => AP_SIDE[x[0]] === st.side); }
function apSideCount() { return apSideTabs().reduce((a, x) => a + (Number(x[2]) || 0), 0); }
const AP_NONE = { inv: 'No invoice approvals for you on the phone.', mat: 'No material approvals for you on the phone.', hr: 'No manpower transfers for you to sign.' };
function apSeg(tabs) {
  return `<div class="seg ap${tabs.length > 4 ? ' five' : ''}">${tabs.map(([k, l, n, c]) => `<button type="button"${c ? ' class="' + c + '"' : ''} data-urg="${k}" aria-pressed="${st.urg === k}">${l}<em${k === 'urgent' ? '' : ' class="t"'}>${n || ''}</em></button>`).join('')}</div>`;
}
function vApproveAll() {
  const tabs = apSideTabs();
  if (!tabs.length) return `<div class="empty">${AP_NONE[st.side] || 'No approvals for you on the phone.'}</div>`;
  if (!tabs.some((x) => x[0] === st.urg) || (!st.apPick && !(tabs.find((x) => x[0] === st.urg) || [])[2])) { const f = tabs.find((x) => x[2]) || tabs[0]; st.urg = f[0]; }
  const seg = apSeg(tabs);
  if (st.urg === 'mat') { const h = vApproveMat(); const i = h.indexOf('</div>') + 6; return h.slice(0, i) + seg + h.slice(i); }
  if (st.urg === 'hr') return `<div class="sec" style="margin-top:4px"><h3>Manpower transfers to sign</h3>${st.invLoading || st.hrLoading ? '<span class="muted">Loading…</span>' : ''}</div>` + seg + (st.hr.length ? st.hr.map(hrCard).join('') : '<div class="empty">No HR transfer is waiting.</div>');
  return vApprove(seg);
}
function vApprove(seg) {
  if (!canInv()) return '<div class="empty">No invoice approvals for you on the phone.</div>';
  const nu = st.inv.filter(isUrg).length, nn = st.inv.length - nu, nd = st.dir.length, nh = st.hr.length;
  seg = seg || apSeg(apSideTabs());
  const dirOn = st.urg === 'direct';
  const sh = dirOn ? st.dir : shownInv();
  const head = `<div class="sec" style="margin-top:4px"><h3>${dirOn ? 'Direct approvals sent to you' : (st.inv.some((t) => t.kind === 'ceo') ? 'Sent to you for approval' : 'Sent to you For Approval')}</h3>${st.invLoading ? '<span class="muted">Loading…</span>' : ''}</div>`;
  if (st.invErr) return head + `<p class="msg bad">${esc(st.invErr)}</p>`;
  if (!st.inv.length && !nd) return head + seg + `<div class="empty">${st.invLoading ? 'Loading your approvals…' : 'Nothing is waiting for your approval.'}</div>`;
  if (dirOn) return head + seg + (sh.length ? selBar('d', sh) + sh.map(dirCard).join('') : '<div class="empty">No Direct approval is waiting.</div>');
  if (!sh.length) return head + seg + `<div class="empty">Nothing ${st.urg} is waiting.</div>`;
  const ceo = sh.filter((t) => t.kind === 'ceo');
  if (ceo.length) { // p814
    const notes = ceoNotes(ceo), g = st.note && notes.find((x) => x.id === st.note);
    if (g && g.kind !== 'single') return head + vNote(g, seg);
    st.note = null;
    const rest = sh.filter((t) => t.kind !== 'ceo'), sn = notes.filter((x) => x.kind !== 'single'), one = notes.filter((x) => x.kind === 'single').map((x) => x.rows[0]);
    return head + seg + (sn.length ? `<div class="sec"><h3>Summary notes</h3></div>` + sn.map(noteCard).join('') : '') +
      (one.length ? `<div class="sec"><h3>Single invoices</h3></div>` + selBar('i', one) + one.map(invCard).join('') : '') +
      (rest.length ? `<div class="sec"><h3>Other approvals</h3></div>` + rest.map(invCard).join('') : '');
  }
  const groups = A().groupInvoiceApprovals(sh);
  // p626: one Select all for the whole tab, then a Select all per vendor group
  return head + seg + selBar('i', sh) +
    groups.map((group, index) => `<section style="margin-bottom:16px"><div class="sec" style="flex-wrap:wrap;gap:6px">
      <h3>${esc(group.label)}</h3><button type="button" class="all" data-inv-group="${index}" aria-pressed="${group.rows.every(row => st.sel.has('i' + row.key))}">Select all ${group.rows.length}</button>
      </div>${group.sites.map(([site, rows]) => `<div>${site ? `<div class="muted" style="padding:4px 0">Site ${esc(site)}</div>` : ''}${rows.map(invCard).join('')}</div>`).join('')}</section>`).join('');
}
function reqQty(t) { const a = parseFloat(t.approvedQty); if (isFinite(a) && a > 0) return a; const o = parseFloat(t.orderedQty != null ? t.orderedQty : t.requiredQty); return isFinite(o) ? o : 0; }
function qtyText(v) { const n = parseFloat(v); if (!isFinite(n)) return '0'; return Number.isInteger(n) ? String(n) : n.toLocaleString('en-US', { maximumFractionDigits: 3 }); }
const qtyIn = {};
function stkCard(t) {
  const k = 'm' + t.key, type = t.for || t.jobType || 'Transfer', from = t.fromLocation || t.fromSite || '', to = t.toLocation || t.toSite || '';
  const q = qtyIn[t.key] != null ? qtyIn[t.key] : String(reqQty(t));
  const route = type === 'Usage' ? `<p class="muted" style="margin:10px 0">Used at ${esc(from || '—')}</p>` : type === 'Restock' ? `<p class="muted" style="margin:10px 0">Into ${esc(to || '—')}</p>`
    : `<div class="trk"><div class="e"><small>From</small><b>${esc(from || '—')}</b></div><div class="ln"></div><div class="e"><small>To</small><b>${esc(to || '—')}</b></div></div>`;
  return `<article class="ac${st.sel.has(k) ? ' sel' : ''}" data-card="${esc(k)}"><div class="h"><div style="display:flex;align-items:center"><button type="button" class="tick" data-tick="${esc(k)}" aria-pressed="${st.sel.has(k)}" aria-label="Select"></button><span class="tag t">${esc(type)}</span></div><b>${esc(t.controlNumber || t.ref || '')}</b></div>
    <h4>${esc(t.productName || 'Unknown item')}</h4><span class="muted">${t.details ? esc(t.details) + ' · ' : ''}Requested by ${esc(t.requestor || t.requestedBy || '—')}${t.timestamp ? ' · ' + esc(day(t.timestamp)) : ''}</span>
    ${route}
    <div class="meta two"><div><small>Requested</small><b>${esc(qtyText(reqQty(t)))}</b></div><label><small>Approve qty</small><input type="number" inputmode="decimal" min="0" step="any" data-qty="${esc(t.key)}" value="${esc(q)}"></label></div>
    <div class="btns b2"><button type="button" class="btn rej" data-mrej="${esc(t.key)}">Reject</button><button type="button" class="btn ok" data-mok="${esc(t.key)}">Approve</button></div></article>`;
}
function vApproveMat() {
  if (!canMat()) return '<div class="empty">Material requests are approved by the COO, their delegate, or Super Admin.</div>';
  const head = `<div class="sec" style="margin-top:4px"><h3>Material requests · Pending Admin</h3>${st.stkLoading ? '<span class="muted">Loading…</span>' : ''}</div>`;
  if (st.stkErr) return head + `<p class="msg bad">${esc(st.stkErr)}</p>`;
  if (!st.stk.length) return head + `<div class="empty">${st.stkLoading ? 'Loading…' : 'No material request is waiting.'}</div>`;
  return head + selBar('m', st.stk) + st.stk.map(stkCard).join('');
}

// folders (invoice)
function vSearch() {
  const form = `<form class="ask" data-form="inv"><input type="search" name="q" value="${esc(st.q)}" placeholder="PO number or vendor" aria-label="Search" enterkeyhint="search" autocomplete="off"><button type="submit">Ask</button></form>`;
  if (st.tracking) return form + '<p class="scan-say">' + (st.irisMiss === 'inv' ? 'Still looking… checking every cabinet again' : 'Looking through the cabinets…') + '</p>' + scanFolds(DEPTS, st.irisMiss === 'inv');
  const t = st.track;
  if (!t) return form + chips('data-q') + '<div class="empty">Type a PO number or a vendor. The folders show where each invoice is.</div>';
  if (t.mode === 'suggest') return form + `<p class="msg">${esc(t.message || 'Which vendor?')}</p><div class="chips" style="margin:0">${(t.suggestions || []).map((v) => `<button type="button" data-q="${esc(v)}">${esc(v)}</button>`).join('')}</div>`;
  const dh = st.dirHits || [];
  if (st.fold === '__direct') {
    return `<button type="button" class="back" data-back="all">‹ All folders</button><div class="sec" style="margin-top:0"><h3>Direct approval · PO ${esc(st.q)}</h3></div><span class="muted">Not in Invoice Records</span>
      ${dh.map((e) => `<div class="tk"><div class="h"><b>${esc(e.invNo || 'Direct entry')}</b><span class="tag${e.status === 'Rejected' ? ' u' : ' t'}">${esc(e.status)}</span></div>
        <p>${esc(['QAR ' + D().money(e.amount), e.vendor, D().statusLine(e)].filter(Boolean).join(' · '))}${e.esn ? '<br>ESN ' + esc(D().approvalsOf(e).map((a) => a.esn).join(', ')) : ''}</p>
        <div class="docs"><button type="button" data-pdfurl="${esc(D().pdfUrl(e.pdfName))}">PDF</button></div></div>`).join('')}`;
  }
  const dirFold = dh.length ? `<button type="button" class="fold" style="--c:#7FE3D6" data-fold="__direct"><span class="n">${dh.length}</span><b>Direct approval</b><small>${esc(['PO ' + dh[0].po, dh[0].vendor].filter(Boolean).join(' · '))}</small></button>` : '';
  if (t.mode !== 'pos' && dirFold) return form + `<div class="sec" style="margin-top:0"><h3>Found in Direct approval</h3><button type="button" data-clear>Clear</button></div><div class="folds">${dirFold}</div>`;
  if (t.mode !== 'pos') return form + `<p class="msg${t.mode === 'error' ? ' bad' : ''}"><b>Nothing found.</b> ${esc(t.message && !/^nothing found\.?$/i.test(t.message) ? t.message : '')}</p>` + (/^\d{3,}$/.test(st.q) ? `<div class="docs"><button type="button" data-lpo="${esc(st.q)}">LPO</button></div>` : '');
  const pos = trackPos();
  if (st.po != null && pos[st.po]) {
    const p = pos[st.po], f = DEPTS.find((d) => d.id === st.fold);
    const items = poItems(p);
    const sum = p.po_value || p.invoiced ? `<div class="posum"><div><small>PO value</small><b>${esc(p.po_value || '—')}</b></div><div><small>Invoiced</small><b>${esc(p.invoiced || '—')}</b></div><div><small>Balance</small><b>${esc(p.balance || '—')}</b></div></div>` : '';
    return `<button type="button" class="back" data-back="fold">‹ ${esc(f ? f.name : 'Folders')}</button>
      <div class="sec" style="margin-top:0"><h3 style="font-size:16px;color:inherit">PO ${esc(p.po)} · ${esc(p.vendor || '')}</h3></div>${p.site ? `<span class="muted">Site ${esc(p.site)}</span>` : ''}${sum}
      ${items.map((it, i) => {
        const done = /^(with accounts|paid|approved)$/i.test(String(it.status || ''));
        const sr = isSuper() && it.with && !/^accounts$/i.test(it.with) && !done;
        const last = st.lastInv === p.po + ':' + i;
        return `<div class="tk${last ? ' last' : ''}"><button type="button" class="tap" data-tap="${i}" aria-label="Open the PDF of ${esc(it.invoice_no || 'this invoice')}"><div class="h"><b><span class="ser">${serial(it._n)}</span>${esc(it.invoice_no || 'New entry')}</b><span class="tag${done ? ' t' : ' u'}">${esc(it.status || '')}</span></div>
          <p>${esc([it.value ? 'QAR ' + it.value : '', it.since || it.entered || '', it.with ? 'with ' + it.with : ''].filter(Boolean).join(' · '))}</p></button>${last ? '<div class="last-tx">You opened this last</div>' : ''}
          <div class="docs">${payBtns(p, it, i)}${sr ? `<button type="button" class="rm" data-remind="${i}">Remind</button>` : ''}</div></div>`;
      }).join('') || '<div class="empty">Nothing here.</div>'}`;
  }
  if (st.fold) {
    const f = DEPTS.find((d) => d.id === st.fold) || {};
    const list = pos.map((p, pi) => ({ p, pi, n: (p.items || []).filter((it) => deptOf(it) === st.fold).length })).filter((x) => x.n);
    return `<button type="button" class="back" data-back="all">‹ All folders</button><div class="sec" style="margin-top:0"><h3>${esc(f.name || '')} · ${esc(f.sub || '')}</h3></div>
      <div class="folds">${list.map((x) => `<button type="button" class="fold" style="--c:${f.c}" data-po="${x.pi}"><span class="n">${x.n}</span><b>PO ${esc(x.p.po)}</b><small>${esc(x.p.vendor || '')}</small>${x.p.site ? `<small class="site">Site ${esc(String(x.p.site).replace(/^Site\s+/i, ''))}</small>` : ''}</button>`).join('')}</div>`;
  }
  const g = deptGroups();
  return form + `<div class="sec" style="margin-top:0"><h3>${g.length ? 'Found in ' + g.length + ' department' + (g.length === 1 ? '' : 's') : 'No open records'}</h3><button type="button" data-clear>Clear</button></div>
    <div class="folds">${g.map((d) => `<button type="button" class="fold" style="--c:${d.c}" data-fold="${d.id}"><span class="n">${d.n}</span><b>${esc(d.name)}</b><small>${esc(d.sub)}</small></button>`).join('')}${dirFold}</div>
    ${t.more ? `<p class="msg" style="margin-top:12px">Search by PO number to narrow the results.</p>` : ''}`;
}
// folders (material)
function trfCard(r) {
  const s = stepOf(r.status), i = MSTEP.indexOf(s);
  const steps = s === 'use' ? '' : `<div class="steps">${MSTEP.map((x, k) => `<i class="${s === 'done' || k < i ? 'on' : k === i ? 'now' : ''}"></i>`).join('')}</div>`;
  return `<div class="ac"><div class="h"><b>${esc(r.control || '')}</b><span class="tag${s === 'done' ? ' t' : s === 'adm' ? ' u' : ''}">${esc(r.status || '')}</span></div>
    <h4>${esc(r.products || r.type || '')}${r.qty ? ' · ' + esc(qtyText(r.qty)) : ''}</h4>
    ${r.to ? `<div class="trk"><div class="e"><small>From</small><b>${esc(r.from || '—')}</b></div><div class="ln"></div><div class="e"><small>To</small><b>${esc(r.to)}</b></div></div>` : (r.from ? `<span class="muted">${esc(r.type || '')} · ${esc(r.from)}</span>` : '')}
    ${steps}<span class="muted">${esc([r.created, r.waiting_for && s !== 'done' ? 'with ' + r.waiting_for : ''].filter(Boolean).join(' · '))}</span></div>`;
}
function myJobRows() { return matJobs().map((j) => ({ control: j.control, type: j.type, products: j.product, from: j.from, to: j.to, status: j.step, created: day(j.at), qty: j.qty, waiting_for: 'you' })); }
function vSearchMat() {
  const form = `<form class="ask" data-form="mat"><input type="search" name="q" value="${esc(st.mq)}" placeholder="Item, vehicle or TRF no." aria-label="Search material" enterkeyhint="search" autocomplete="off"><button type="submit">Ask</button></form>`;
  if (st.msearching) return form + '<p class="scan-say">' + (st.irisMiss === 'mat' ? 'Still looking… checking every transfer again' : 'Looking through the transfers…') + '</p>' + scanFolds(MFOLDS, st.irisMiss === 'mat');
  const rows = st.mq ? ((st.mres && st.mres.rows) || []) : myJobRows();
  if (st.mfold) {
    const f = MFOLDS.find((x) => x.id === st.mfold) || {};
    return `<button type="button" class="back" data-mback>‹ All folders</button><div class="sec" style="margin-top:0"><h3>${esc(f.name)} · ${esc(f.sub)}</h3></div>${rows.filter((r) => stepOf(r.status) === st.mfold).map(trfCard).join('') || '<div class="empty">Nothing here.</div>'}`;
  }
  if (st.mres && st.mres.error) return form + `<p class="msg bad">${esc(st.mres.error)}</p>`;
  const sk = st.mq ? stockFor(st.mq) : null;
  const max = sk && sk.rows.length ? Math.max.apply(null, sk.rows.map((r) => r[1])) : 1;
  const stock = sk ? `<div class="stock"><div class="h"><b>${esc(sk.name)}</b><small>${esc(sk.code)} · stock now</small></div>${sk.rows.map(([n, v]) => `<div class="bar"><span>${esc(n)}</span><i><s style="width:${Math.max(3, Math.round(v / max * 100))}%"></s></i><span>${esc(qtyText(v))} ${esc(sk.unit)}</span></div>`).join('') || '<p class="muted" style="margin-top:6px">No stock at any site.</p>'}${sk.more ? `<p class="muted" style="margin-top:6px">${sk.more} more item${sk.more === 1 ? '' : 's'} match. Type more of the name to pick another.</p>` : ''}</div>` : '';
  const exact = st.mq && trfId(st.mq) ? rows.filter((r) => norm(r.control) === norm(trfId(st.mq))) : [];
  if (exact.length) return form + `<div class="sec" style="margin-top:0"><h3>Transfer found</h3><button type="button" data-mclear>Clear</button></div>` + exact.map(trfCard).join('');
  const title = st.mq ? (rows.length ? 'Transfers for “' + esc(st.mq) + '”' : 'Nothing found for “' + esc(st.mq) + '”') : (rows.length ? 'Your material jobs' : 'Type an item, vehicle or TRF no.');
  return form + (st.mq ? '' : chips('data-mq')) + stock + `<div class="sec" style="margin-top:0"><h3>${title}</h3>${st.mq ? '<button type="button" data-mclear>Clear</button>' : ''}</div>
    ${rows.length ? `<div class="folds">${MFOLDS.map((f) => { const n = rows.filter((r) => stepOf(r.status) === f.id).length; return n ? `<button type="button" class="fold" style="--c:${f.c}" data-mf="${f.id}"><span class="n">${n}</span><b>${esc(f.name)}</b><small>${esc(f.sub)}</small></button>` : ''; }).join('')}</div>` : ''}
    ${st.mres && st.mres.note ? `<p class="msg" style="margin-top:12px">${esc(st.mres.note)}</p>` : ''}`;
}

// tasks
function vTasks(detail) {
  const out = [];
  const only = (list, kind, field = 'key') => detail
    ? list.filter((item) => detail.kind === kind && String(item[field]) === detail.key)
    : list;
  const a = only(asks(), 'ask', 'id');
  if (a.length) {
    out.push('<div class="sec" style="margin-top:4px"><h3>Sent to you</h3></div>');
    a.forEach((x) => out.push(`<div class="tk"><div class="h"><b>${x.kind === 'now' ? 'Do this now' : 'Reminder'}</b><span class="tag t">${esc(when(x.at))}</span></div>
      <p>${esc(['PO ' + x.po, x.inv, x.vendor, x.status].filter(Boolean).join(' · '))}${x.note ? '<br>' + esc(x.note) : ''}<br><span class="muted">From ${esc(x.from)}</span></p>
      ${x.state === 'new' ? `<div class="btns b2"><button type="button" class="btn" data-later="${esc(x.id)}">Later</button><button type="button" class="btn ok" data-yes="${esc(x.id)}">Yes, on it</button></div>` : `<div class="btns b1"><button type="button" class="btn or" data-done="${esc(x.id)}">Complete</button></div>`}</div>`));
  }
  const questions = only(st.qs, 'question');
  if (questions.length) {
    out.push('<div class="sec"><h3>Questions for you</h3></div>');
    questions.forEach((q) => out.push(`<div class="tk"><div class="h"><b>${esc(q.vendorName || 'Invoice')}</b><span class="tag u">${esc(q.status || '')}</span></div>
      <p>${esc(['PO ' + q.po, q.ref ? 'INV ' + q.ref : '', q.site ? 'Site ' + q.site : ''].filter(Boolean).join(' · '))}${q.note ? '<br>' + esc(q.note) : ''}</p>
      <div class="btns b1"><button type="button" class="btn ok iba-reply-btn" data-reply-key="${esc(q.key)}">Reply</button></div></div>`));
  }
  const t = only(invTasks(), 'task');
  if (t.length) {
    out.push('<div class="sec"><h3>Your active tasks</h3></div>');
    t.forEach((x) => {
      const srv = /srv/i.test(x.status || '');
      out.push(`<div class="tk"><div class="h"><b>${esc(x.status || x.type || 'Task')}</b><span class="tag${srv ? ' u' : ''}">${esc(day(x.at))}</span></div>
        <p>${esc([x.po ? 'PO ' + x.po : '', x.vendor, x.ref ? 'INV ' + x.ref : '', x.amount ? 'QAR ' + money(x.amount) : ''].filter(Boolean).join(' · '))}</p>
        ${DESK(srv ? 'Mark SRV Done on your desktop. The phone shows it so you know it is waiting.' : 'Do this one on your desktop.')}</div>`);
    });
  }
  return out.join('') || '<div class="empty">Nothing is waiting for you.</div>';
}
function vTasksMat(key) {
  const jobs = matJobs().filter((t) => key === undefined || String(t.key) === key);
  if (!jobs.length) return '<div class="empty">No material jobs for you.</div>';
  return '<div class="sec" style="margin-top:4px"><h3>Material jobs for you</h3></div>' + jobs.map((j) => {
    const s = stepOf(j.step);
    const act = s === 'road' ? (window.ibaReceive ? `<div class="btns b1"><button type="button" class="btn ok" data-recv="${esc(j.control)}">Confirm received</button></div>` : DESK('Confirm received on your desktop.'))
      : s === 'adm' && canMat() ? `<div class="btns b1"><button type="button" class="btn ok" data-go="approve">Open in Approve</button></div>`
      : s === 'src' ? DESK('Send the items and print the delivery note on your desktop.')
      : s === 'use' ? DESK('Confirm the used quantity on your desktop.') : '';
    return `<div class="tk"><div class="h"><b>${esc(j.step || j.type)}</b><span class="tag t">${esc(j.control)}</span></div>
      <p>${esc([j.product, j.qty ? qtyText(j.qty) : '', j.from && j.to ? j.from + ' → ' + j.to : (j.from || j.to)].filter(Boolean).join(' · '))}</p>${act}</div>`;
  }).join('');
}

// ---------------------------------------------------------------- paint
function initials() { const n = myName().split(/\s+/).filter(Boolean); return ((n[0] || '?')[0] + (n[1] ? n[1][0] : (n[0] || '').slice(1, 2))).toUpperCase(); }
// ---------------------------------------------------------------- p540: Page access + HR on the phone
// martin (15-Dec-2026): the phone follows Settings > Page access: no invoice pages = no Invoice side (and no invoice reads),
// no Inventory pages = no Material side. HR people get an HR side: view only (home, schedule, search, one request,
// WhatsApp / email reminder). New requests and paper ticks stay on the PC.
const PA = () => window.ibaPageAccess || null;
const mobilePages = { inv: 'phone-invoice', mat: 'phone-material', hr: 'phone-manpower' };
function hrOk() {
  const X = H(); if (!X || !X.ready()) return false;
  if (isSuper()) return true;
  const P = PA(); const app = P && P.app ? P.app('hr') : null;
  if (app === true) return true;
  return !!(X.isHrStaff && X.isHrStaff()) || st.hr.length > 0;
}
function sideOk(side) {
  const P = PA();
  if (P?.mobile?.(mobilePages[side]) === false) return false;
  if (side === 'hr') return hrOk();
  if (side === 'mat') return P?.data?.('material') !== false && P?.app?.('inv') !== false;
  if (P?.data?.('invoice') === false) return false;
  if (P?.app?.('im') === false) {
    return ['wd-newinv', 'wd-direct', 'wd-direct-appr'].some(page => P.can?.(page) === true);
  }
  return true;
}
st.hrAll = []; st.hrLoaded = false; st.hrLoading = false; st.hrq = ''; st.hrKey = '';
async function loadHrAll(force) {
  const X = H(); if (!sideOk('hr') || !X || !X.ready() || st.hrLoading || (st.hrLoaded && !force)) return;
  st.hrLoading = true;
  try {
    const [a, b, c] = await Promise.all([X.loadQueue().catch(() => []), X.loadMine().catch(() => []), X.loadAll && X.canSchedule && X.canSchedule() ? X.loadAll().catch(() => null) : null]);
    const seen = new Set(); st.hrAll = [];
    a.concat(b, c || []).forEach((x) => { if (x && !x.deleted && !seen.has(x.key)) { seen.add(x.key); st.hrAll.push(x); } });
    st.hrAll.sort((x, y) => String(y.startDay || '').localeCompare(String(x.startDay || '')));
    st.hr = a; st.hrLoaded = true;
  } catch (e) { console.warn('[phone next] hr list', e); }
  st.hrLoading = false; if (st.side === 'hr') paint();
}
const ymdNow = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const ymdTomorrow = () => { const d = new Date(Date.now() + 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const siteTxt = (s) => [s && s.code, s && s.name].filter(Boolean).join(' · ');
function hrPeople() {
  const out = [];
  st.hrAll.forEach((x) => {
    if (x.status === 'Rejected' || x.cancelled || x.extension || x.removed || x.returnedForDates ||
      (x.requireScheduleRelease && !H()?.scheduledDeployment(x))) return;
    Object.keys(x.employees || {}).forEach((k) => { const e = x.employees[k] || {}; out.push({ x, e, k, a: e.startDay || x.startDay || '', b: e.endDay || x.endDay || '', status: x.status || '', ended: e.ended || null, oa: e.origStart || '', ob: e.origEnd || '' }); });
  });
  return out;
}
function hrTag(x) {
  const X = H(), stp = X ? X.stepOf(x) : null;
  if (stp) return `<span class="tag u">${esc(stp.k === 'md' ? 'MD' : stp.k === 'hrm' ? 'HR Mgr' : stp.label)} to sign</span>`;
  if (x.cancelled) return '<span class="tag r">Cancelled</span>';
  // p700: approved by the MD but HR has yet to press Ready for deployment (same as the PC)
  if (X && X.needsHrManager && X.needsHrManager(x)) return '<span class="tag u">Needs HR Manager</span>'; // p804
  if (X && X.awaitingRelease && X.awaitingRelease(x)) return '<span class="tag u">Waiting for HR to deploy</span>';
  if (x.status === 'Rejected') return '<span class="tag r">Rejected</span>';
  if (String(x.endDay || '') === ymdTomorrow()) return '<span class="tag r">Ends tomorrow</span>';
  if (String(x.endDay || '') < ymdNow()) return '<span class="tag">Done</span>';
  if (String(x.startDay || '') > ymdNow()) return '<span class="tag t">Next</span>';
  return `<span class="tag t">${esc(x.status || 'Active')}</span>`;
}
function hrRow(x) {
  const n = Object.keys(x.employees || {}).length;
  return `<button type="button" class="row" data-hr-open="${esc(x.key)}"><span class="ic"><i class="fa-solid fa-people-arrows" aria-hidden="true"></i></span><span class="m"><b>${esc(x.reqNo || 'Manpower request')} · ${esc(siteTxt(x.toSite) || 'Transfer')}</b><small>${n} ${n === 1 ? 'person' : 'people'} · ${esc(day(x.startDay))} to ${esc(day(x.endDay))}</small></span>${hrTag(x)}</button>`;
}
const hrSearchBox = () => `<form class="ask" data-form="hr"><input type="search" name="q" value="${esc(st.hrq)}" placeholder="Name, code, site or HR number" aria-label="Search manpower" enterkeyhint="search" autocomplete="off" data-hrq><button type="submit">Find</button></form>`;
// p559 (martin's phone sample): counters, search, "Needs you" (signatures, last day tomorrow with reminder buttons, rejected), then Active
function vHomeHr() {
  if (!st.hrLoaded) { loadHrAll(); return greeting('Ask me about any employee, site or transfer.') + '<div class="empty">Loading manpower requests…</div>'; }
  const today = ymdNow(), tom = ymdTomorrow(), X = H();
  const active = st.hrAll.filter((x) => !x.extension && X?.scheduledDeployment(x) && String(x.startDay || '') <= today && String(x.endDay || '') >= today);
  const ending = hrPeople().filter((p) => p.b === tom && !p.ended);
  const waiting = st.hrAll.filter((x) => X && X.stepOf(x));
  const tiles = `<button type="button" class="tile" data-hr-list="wait"><span class="n o">${waiting.length}</span><small>Waiting signature</small></button>
    <button type="button" class="tile" data-go="tasks"><span class="n t">${active.length}</span><small>Active</small></button>
    <button type="button" class="tile" data-hr-list="end"><span class="n r">${ending.length}</span><small>Ending tomorrow</small></button>`;
  const meN = norm(myName());
  /* p719 (martin): people with access but no part in a request (e.g. Super Admin) are spectators: only the person who made it, its signers and HR get it under "Needs you" */
  const mine = (x) => !!meN && (norm(x.createdBy) === meN || !!(X && X.isHrStaff && X.isHrStaff()));
  const rej = st.hrAll.filter((x) => x.status === 'Rejected' && !x.closed && mine(x) && Date.now() - Number((x.decision && x.decision.at) || x.updatedAt || 0) < 14 * 864e5);
  const signRows = st.hr.map(hrCard).join('');
  const waitRows = waiting.filter((x) => !st.hr.some((t) => String(t.key) === String(x.key))).map((x) => `<button type="button" class="ac hcard" data-hr-open="${esc(x.key)}"><div class="h"><b>${esc(x.reqNo || '')}</b>${hrTag(x)}</div><span class="muted">Site ${esc(siteTxt(x.toSite) || '—')} · ${Object.keys(x.employees || {}).length} people · ${esc(day(x.startDay))} to ${esc(day(x.endDay))}</span></button>`).join('');
  const endRows = ending.filter((p) => mine(p.x)).map((p) => `<article class="ac"><div class="h"><b>${esc(p.e.name || p.e.code || '—')}</b><span class="tag r">Ends tomorrow</span></div><span class="muted">${esc(p.x.reqNo || '')} · Site ${esc(siteTxt(p.x.toSite))} · last day ${esc(day(p.b))}</span>
      <div class="btns b2"><button type="button" class="btn wa" data-hr-wa="${esc(p.x.key)}|${esc(p.k)}">WhatsApp</button><button type="button" class="btn" data-hr-mail="${esc(p.x.key)}|${esc(p.k)}">Email again</button></div></article>`).join('');
  const rejRows = rej.map((x) => `<button type="button" class="ac hcard" data-hr-open="${esc(x.key)}"><div class="h"><b>${esc(x.reqNo || '')}</b><span class="tag r">Rejected</span></div><span class="muted">${esc((x.decision && x.decision.by) || '')}${x.decision && x.decision.note ? ': ' + esc(x.decision.note) : ''}</span></button>`).join('');
  const needs = signRows + endRows + rejRows; /* p718 (martin): requests waiting on someone else's signature are not "needs you" */
  const recentApprovals = st.hrAll
    .filter(request => !request.test && !request.cancelled && request.status !== 'Rejected' && request.signs?.coo &&
      (norm(request.createdBy) === meN || Object.values(request.signs).some(signature => norm(signature?.by) === meN)))
    .map(request => ({ request, at: Math.max(...Object.values(request.signs).map(signature => Number(signature?.at) || 0)) }))
    .filter(({ at }) => Date.now() - at < 7 * 864e5)
    .sort((a, b) => b.at - a.at).slice(0, 5)
    .map(({ request, at }) => `<button type="button" class="row" data-hr-open="${esc(request.key)}"><span class="ic"><i class="fa-solid fa-check" aria-hidden="true"></i></span><span class="m"><b>${esc(request.reqNo)} · ${request.status === 'Active' ? 'Fully approved' : 'COO approved'}</b><small>${esc(siteTxt(request.toSite))} · ${esc(day(at))}</small></span>${hrTag(request)}</button>`).join('');
  return `${greeting('Ask me about any employee, site or transfer.')}
    <div class="tiles">${tiles}</div>${hrSearchBox()}
    ${recentApprovals ? '<div class="sec"><h3>Recent approvals</h3></div>' + recentApprovals : ''}
    <div class="sec"><h3>Needs you</h3></div>${needs || '<div class="empty">Nothing needs you right now.</div>'}
    ${waitRows ? '<div class="sec"><h3>Waiting on others</h3></div>' + waitRows : ''}
    <div class="sec"><h3>Active</h3></div>${active.map(hrRow).join('') || '<div class="empty">No one is on a transfer today.</div>'}`;
}
// p559: month Gantt like the desktop schedule. One row per person, swipe sideways, red line = today, tap a bar for the request.
st.hrMon = ''; st.hrSite = '';
const HR_DW = 18;
function vSchedHr() {
  if (!st.hrLoaded) { loadHrAll(); return '<div class="empty">Loading the schedule…</div>'; }
  const X = H(), today = ymdNow(), tom = ymdTomorrow();
  if (!/^\d{4}-\d{2}$/.test(st.hrMon)) st.hrMon = today.slice(0, 7);
  const [Y, M] = st.hrMon.split('-').map(Number), n = new Date(Y, M, 0).getDate();
  const first = st.hrMon + '-01', last = st.hrMon + '-' + String(n).padStart(2, '0');
  const mName = new Date(Y, M - 1, 1).toLocaleString('en-GB', { month: 'short' }) + ' ' + Y;
  const siteOf = (p) => String((p.x.toSite && (p.x.toSite.code || p.x.toSite.name)) || '');
  const all = hrPeople().filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.a) && /^\d{4}-\d{2}-\d{2}$/.test(p.b) && p.a <= last && p.b >= first);
  const sites = [...new Set(all.map(siteOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (st.hrSite && !sites.includes(st.hrSite)) st.hrSite = '';
  const rows = new Map();
  all.filter((p) => !st.hrSite || siteOf(p) === st.hrSite).forEach((p) => { const id = String(p.e.code || p.e.name || p.k); if (!rows.has(id)) rows.set(id, { name: p.e.name || p.e.code || '—', code: p.e.code || '', bars: [] }); rows.get(id).bars.push(p); });
  const list = [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
  const dayIx = (d) => d < first ? 0 : d > last ? n - 1 : Number(d.slice(8)) - 1;
  const pos = (a, b) => { const i = dayIx(a), j = dayIx(b); return `left:${i * HR_DW + 1}px;width:${(j - i + 1) * HR_DW - 2}px`; };
  const short = (p) => { const stp = X && X.stepOf ? X.stepOf(p.x) : null; return stp ? (stp.k === 'md' ? 'MD' : stp.k === 'hrm' ? 'HR Mgr' : stp.label) : ''; };
  const MAP = { act: 't', soon: 'o', end: 'r', done: 'g', next: 'n', wait: 'w' };
  const bar = (p) => {
    const c = X && X.schedCls ? X.schedCls(p, today, tom) : 'act', site = siteOf(p);
    const lab = c === 'next' ? 'next: ' + site : c === 'done' ? 'done' : c === 'end' ? 'ended' : c === 'wait' ? 'waits ' + short(p) : (p.x.reqNo || site);
    const ghost = p.oa && p.ob && (p.oa !== p.a || p.ob !== p.b) && p.oa <= last && p.ob >= first ? `<i class="gb gx" style="${pos(p.oa, p.ob)}" aria-hidden="true"></i>` : '';
    return ghost + `<button type="button" class="gb ${MAP[c] || 't'}" style="${pos(p.a, p.b)}" data-hr-open="${esc(p.x.key)}" aria-label="${esc((p.e.name || p.e.code || '') + ', ' + (p.x.reqNo || '') + ', ' + day(p.a) + ' to ' + day(p.b))}">${esc(lab)}</button>`;
  };
  const tIn = today >= first && today <= last, tl = tIn ? `<i class="tl" style="left:${dayIx(today) * HR_DW + HR_DW / 2 - 1}px"></i>` : '';
  const days = Array.from({ length: n }, (_, i) => `<span${tIn && i === dayIx(today) ? ' class="td"' : ''}>${i + 1}</span>`).join('');
  const seg = sites.length > 1 ? `<div class="seg hseg">${[''].concat(sites).map((x) => `<button type="button" data-hr-site="${esc(x)}" aria-pressed="${st.hrSite === x}">${x ? esc(x) : 'All sites'}</button>`).join('')}</div>` : '';
  const head = `<div class="hmon"><button type="button" data-hr-mon="-1" aria-label="Previous month">‹</button><b>${esc(mName)}</b><button type="button" data-hr-mon="1" aria-label="Next month">›</button>${st.hrMon !== today.slice(0, 7) ? '<button type="button" class="now" data-hr-mon="0">Today</button>' : ''}</div>`;
  if (!list.length) return head + seg + '<div class="empty">No one is scheduled this month.</div>';
  if (tIn) setTimeout(() => { const g = root && root.querySelector('.hgs'); if (g && !g.dataset.sc) { g.dataset.sc = '1'; g.scrollLeft = Math.max(0, dayIx(today) * HR_DW - 90); } }, 0);
  return head + seg + `<div class="hgw"><div class="hgn"><div class="hgh">${esc(mName)}</div>${list.map((r) => `<div class="hgr"><b>${esc(r.name)}</b><small>${esc(r.code)}</small></div>`).join('')}</div>
    <div class="hgs"><div class="hgd" style="width:${n * HR_DW}px">${days}</div>${list.map((r) => `<div class="hgl" style="width:${n * HR_DW}px">${tl}${r.bars.map(bar).join('')}</div>`).join('')}</div></div>
    <p class="hhint">Swipe sideways for the whole month. Red line = today. Dashed = first dates before a change. Tap a bar for details and the signed form.</p>
    <div class="hleg"><span><i class="t"></i>Active</span><span><i class="o"></i>Ending soon</span><span><i class="n"></i>Next</span><span><i class="w"></i>Waiting signatures</span><span><i class="g"></i>Completed</span><span><i class="r"></i>Ended early</span></div>`;
}
function vSearchHr() {
  if (!st.hrLoaded) loadHrAll();
  const q = norm(st.hrq);
  const hits = !q ? [] : st.hrAll.filter((x) => norm([x.reqNo, siteTxt(x.toSite), siteTxt(x.fromSite), x.task, x.createdBy].concat(Object.values(x.employees || {}).flatMap((e) => [e.name, e.code, e.designation, e.task])).join(' ')).includes(q));
  return hrSearchBox()
    + (!q ? '<div class="empty">Type a name, employee code, site or HR number.</div>' : hits.length ? hits.map(hrRow).join('') : '<div class="empty">Nothing found for that.</div>');
}
function vHrDetail() {
  const mine = st.hr.find((r) => String(r.key) === String(st.hrKey));
  const x = mine || st.hrAll.find((r) => String(r.key) === String(st.hrKey));
  if (!x) return '<button type="button" class="back" data-hr-back>‹ Back</button><div class="empty">This request is not loaded.</div>';
  const X = H(), stp = X ? X.stepOf(x) : null, emps = Object.keys(x.employees || {}).map((k) => Object.assign({ k }, x.employees[k] || {}));
  const signs = x.signs || {}, STP = X ? X.STEPS : [], idx = stp ? STP.findIndex((s) => s.k === stp.k) : -1;
  // p700: HR step matches the PC (HR confirmation / Deployment confirmed; old requests before the step count as deployed)
  const waitHr = !!(X && X.awaitingRelease && X.awaitingRelease(x));
  const stepDone = (s) => s.k === 'hrm' && X && X.hrStepDone ? X.hrStepDone(x) : !!signs[s.k] || (s.k === 'md' && !!x.mdWaiver);
  const stepLabel = (s) => X && X.stepLabel ? X.stepLabel(x, s) : s.k === 'hrm' && X && X.hrStepLabel ? X.hrStepLabel(x) : s.label + (signs[s.k] ? ' ✓' : s.k === 'md' && x.mdWaiver ? ' · Waived' : '');
  const trk = STP.length ? `<div class="htrk">${STP.map((s, i) => `<i class="${stepDone(s) ? 'd' : x.status === 'Rejected' && x.decision && x.decision.step === s.st ? 'x' : i === idx || (s.k === 'hrm' && waitHr) ? 'c' : ''}"></i>`).join('')}</div>
    <div class="hstp">${STP.map((s) => `<span>${esc(stepLabel(s))}</span>`).join('')}</div>` : '';
  const signed = STP.filter((s) => signs[s.k]).map((s) => {
    const approval = signs[s.k];
    return `<li><b>${esc(s.label)}</b><span>${approval.how === 'screen' ? 'Approved' : esc(X && X.paperBy ? X.paperBy(approval, s) : 'Signed on paper')} · ${esc(day(approval.at))}</span>${approval.esn ? '<code>' + esc(approval.esn) + '</code>' : ''}</li>`;
  });
  const tasks = [...new Set(emps.map((e) => e.task || x.task).filter(Boolean))];
  const today = ymdNow();
  const person = (e) => {
    const a = e.startDay || x.startDay, b = e.endDay || x.endDay, moved = e.origStart && e.origEnd && (e.origStart !== a || e.origEnd !== b);
    const note = e.ended ? `<div class="note r">Ended early ${esc(day(e.ended.day))}${e.ended.reason ? ': ' + esc(e.ended.reason) : ''}</div>` : moved ? `<small class="was">Was ${esc(day(e.origStart))} to ${esc(day(e.origEnd))}</small>` : '';
    const live = x.status !== 'Rejected' && !x.cancelled && !stp && !waitHr && !e.ended && String(b) >= today;
    return `${tasks.length > 1 && e.task ? '<small>' + esc(e.task) + '</small>' : ''}
      <div class="empd">${esc(day(a))} to ${esc(day(b))}${note}</div>
      ${live ? `<div class="btns b2"><button type="button" class="btn wa" data-hr-wa="${esc(x.key)}|${esc(e.k)}">WhatsApp</button><button type="button" class="btn" data-hr-mail="${esc(x.key)}|${esc(e.k)}">Email again</button></div>` : ''}`;
  };
  return `<button type="button" class="back" data-hr-back>‹ Back</button>
    <article class="ac"><div class="h"><b>${esc(x.reqNo || 'Manpower request')}</b>${hrTag(x)}</div>
    <h4>Site ${esc(siteTxt(x.toSite) || '—')}</h4><span class="muted">From ${esc(siteTxt(x.fromSite) || '—')} · by ${esc(x.createdBy || 'HR')}</span>
    ${trk}
    <div class="meta"><div><small>Start</small><b>${esc(day(x.startDay))}</b></div><div><small>Completion</small><b>${esc(day(x.endDay))}</b></div><div><small>Duration</small><b>${esc(window.ibaHr && window.ibaHr.durDays ? window.ibaHr.durDays(x) : (x.days != null ? x.days + ' days' : '—'))}</b></div></div>
    ${x.status === 'Rejected' && x.decision ? `<div class="note r">Rejected by ${esc(x.decision.by || '')}${x.decision.note ? ': ' + esc(x.decision.note) : ''}</div>` : ''}
    ${x.comments ? `<div class="note">${esc(x.comments)}</div>` : ''}
    <button type="button" class="btn" style="width:100%;margin:8px 0" data-hr-form="${esc(x.key)}">View form</button>
    ${mine ? `<div class="btns b2"><button type="button" class="btn rej" data-hrej="${esc(x.key)}">Reject</button><button type="button" class="btn ok" data-hok="${esc(x.key)}">Approve</button></div>` : ''}
    ${!mine && X && X.canRemindSigner && X.canRemindSigner(x) ? `<p class="muted">Waiting for ${esc(X.signerOf(x).name)} (${esc(X.signerOf(x).st.label)}). The reminder sends a link to the approval page; they approve in the app.</p><div class="btns b2"><button type="button" class="btn wa" data-hr-rem-wa="${esc(x.key)}">Remind on WhatsApp</button><button type="button" class="btn" data-hr-rem-mail="${esc(x.key)}">Remind by email</button></div>` : ''}</article>
    <article class="ac">${tasks.length === 1 ? `<b class="htask">${esc(tasks[0])}</b>` : ''}${hrWageGroups(emps, person)}</article>
    ${x.mdWaiver ? `<p class="note">Managing Director signature marked not required by ${esc(x.mdWaiver.by)} · ${esc(day(x.mdWaiver.at))}</p>` : ''}
    ${signed.length ? `<details class="ac hsig-history"><summary>Approval history <span>(${signed.length})</span></summary><ul>${signed.join("")}</ul></details>` : ''}`;
}
function hrRemindText(x, e) {
  const last = day(e.endDay || x.endDay), site = siteTxt(x.toSite);
  return `Reminder from IBA HR: ${e.name || e.code || ''}, your work at ${site || 'the site'} ends on ${last}.${String(e.endDay || x.endDay) === ymdTomorrow() ? ' Tomorrow is your last day there.' : ''} (${x.reqNo || ''})`;
}
function hrRemind(kind, ref) {
  const [key, ek] = String(ref || '').split('|');
  const x = st.hrAll.find((r) => String(r.key) === key); if (!x) return;
  const e = (x.employees || {})[ek] || {};
  const text = hrRemindText(x, e);
  if (kind === 'wa') { const ph = String(e.mobile || e.phone || '').replace(/[^0-9]/g, ''); window.open('https://wa.me/' + (ph ? ph : '') + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); return; }
  const to = String(e.email || '').trim();
  location.href = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent('Reminder: ' + (x.reqNo || 'manpower transfer')) + '&body=' + encodeURIComponent(text);
}
function paint() {
  if (!root) return;
  { const f = !!st.note && st.view === 'approve'; if (root.classList.contains('snfull') !== f) { root.classList.toggle('snfull', f); applyZoom(); } } // p837: an open note gets the whole screen when the phone is turned
  const u = me() || {};
  root.querySelector('[data-who]').textContent = u.Position || myName();
  root.querySelector('[data-menu]').textContent = initials();
  root.querySelector('.side').dataset.active = st.side;
  const okSides = ['inv', 'mat', 'hr'].filter(sideOk);
  if (!okSides.includes(st.side)) {
    st.side = okSides[0] || '';
    st.view = 'home';
    root.querySelector('.side').dataset.active = st.side;
  }
  root.querySelector('.side').hidden = okSides.length < 2;
  root.querySelectorAll('[data-side]').forEach((b) => { b.hidden = !sideOk(b.dataset.side); });
  root.querySelector('.nav').hidden = !okSides.length;
  if (!okSides.length) {
    root.querySelector('[data-body]').innerHTML = '<div class="view"><div class="empty">No mobile sections are available.</div></div>';
    return;
  }
  { const sd = root.querySelector('.side'); sd.dataset.n = String(okSides.length); sd.dataset.pos = '1'; sd.style.setProperty('--i', String(Math.max(0, okSides.indexOf(st.side)))); }
  root.querySelectorAll('[data-side]').forEach((b) => {
    if (b.dataset.side === 'hr') { b.setAttribute('aria-pressed', String(st.side === 'hr')); const bg = b.querySelector('.side-count'); if (bg) { bg.textContent = st.hr.length || ''; bg.hidden = !st.hr.length; } return; }
    const mat = b.dataset.side === 'mat', badge = b.querySelector('.side-count');
    b.setAttribute('aria-pressed', String(b.dataset.side === st.side));
    badge.hidden = (mat ? !canMat() || !st.stkReady || !!st.stkErr || !st.stk.length : !st.invReady || !!st.invErr || !invoiceApprovalCount()); // p829: counts show on every page (Approve now lists one side)
    badge.textContent = mat ? (canMat() ? st.stk.length : 0) : invoiceApprovalCount();
    b.setAttribute('aria-label', (mat ? 'Material' : 'Invoice') + (badge.hidden ? '' : ', ' + badge.textContent + ' pending'));
  });
  /* p829 (martin): Approve keeps the picked side lit (was p566: nothing lit until a tab is picked) */
  const m = st.side === 'mat', canAp = m ? canMat() : canInv();

  const apN = m ? st.stk.length : apCount(), tkN = m ? matJobs().length : invTaskCount();
  const nav = root.querySelector('.nav');
  nav.querySelector('[data-v=approve]').hidden = !(canAp || canInv() || canMat());
  nav.style.gridTemplateColumns = 'repeat(' + (!nav.querySelector('[data-v=approve]').hidden ? 4 : 3) + ',minmax(0,1fr))';
  nav.querySelectorAll('[data-v]').forEach((b) => { if (b.dataset.v === (st.view === 'reports' ? 'home' : st.view)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  nav.querySelector('[data-bd=approve]').textContent = apN || '';
  nav.querySelector('[data-bd=tasks]').textContent = tkN || '';
  const hrS = st.side === 'hr';
  nav.querySelector('[data-v=search]').lastChild.textContent = hrS ? 'Search' : 'Folders';
  nav.querySelector('[data-v=tasks]').childNodes.forEach((n) => { if (n.nodeType === 3) n.textContent = hrS ? 'Schedule' : 'Tasks'; });
  { const ab = nav.querySelector('[data-v=approve]'); ab.hidden = !apSideTabs().length; /* p831 (martin): Approve only when the picked side has approvals for you */ nav.style.gridTemplateColumns = 'repeat(' + (ab.hidden ? 3 : 4) + ',minmax(0,1fr))'; nav.querySelector('[data-bd=approve]').textContent = apSideCount() || ''; } // p829: Approve shows the picked side only
  if (hrS) nav.querySelector('[data-bd=tasks]').textContent = '';
  /* p701: Reports tab (js/iba-phone-reports.js) - Super Admin or Page access "Reports tab (phone)" + a report tick */
  { const rb = nav.querySelector('[data-v=reports]'); rb.hidden = true; /* p831 (martin): Reports opens from Home only (Invoice / Material), never on Manpower */ nav.style.gridTemplateColumns = 'repeat(' + nav.querySelectorAll('[data-v]:not([hidden])').length + ',minmax(0,1fr))'; if (st.view === 'reports' && (!repOk() || hrS)) st.view = 'home'; }
  if (st.view === 'reports') { root.querySelector('.side').hidden = true; }
  const V = hrS ? { home: vHomeHr, approve: vApproveAll, search: vSearchHr, tasks: vSchedHr, hrd: vHrDetail } : m ? { home: vHomeMat, approve: vApproveAll, search: vSearchMat, tasks: vTasksMat } : { home: vHome, approve: vApproveAll, search: vSearch, tasks: vTasks };
  if (repOk() && !hrS) V.reports = vReports;
  if (!V[st.view] && (hrS || !['next', 'detail'].includes(st.view))) st.view = 'home';
  const body = root.querySelector('[data-body]');
  const previousOrb = body.dataset.v ? activeOrb() : null;
  const previousBounds = previousOrb && previousOrb.getBoundingClientRect();
  const keep = body.dataset.v === st.side + st.view ? body.scrollTop : 0;
  const foldersOrb = st.view === 'search'
    ? '<div class="folder-orb">' + centerOrb(st.irisMiss === (m ? 'mat' : 'inv') ? 'miss' : (m ? st.msearching : st.tracking)) + '</div>' : '';
  body.innerHTML = '<div class="view">' + foldersOrb
    + (st.view === 'next' ? upNext(true) : st.view === 'detail' ? vNextDetail() : V[st.view]()) + '</div>';
  const nextOrb = activeOrb();
  const headerActive = nextOrb.hasAttribute('data-head');
  if (root.classList.contains('iris-in-header') !== headerActive) {
    root.classList.toggle('iris-in-header', headerActive);
    if (headOrb) { headOrb.stop(); headOrb = null; }
  }
  if (body.dataset.v === st.side + st.view) { body.firstChild.style.animation = 'none'; body.scrollTop = keep; }
  if (body.dataset.v !== st.side + st.view) body.scrollTop = 0;
  body.dataset.v = st.side + st.view;
  moveIris(previousOrb, nextOrb, previousBounds);
  startOrbs(body);
}
function go(v) { if (v === 'approve' && st.view !== 'approve') st.apPick = false; st.view = v; paint(); const b = root && root.querySelector('[data-body]'); if (b) b.scrollTop = 0; }
let tt = 0;
function toast(t) { const el = root.querySelector('[data-toast]'); el.textContent = t; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => { el.hidden = true; }, 3200); }
let sheetDone = null;
async function tapInv(i) {
  const p = trackPos()[st.po], it = p && poItems(p)[i];
  if (!it) return;
  const inv = docUrl('INV', it), srv = docUrl('SRV', it), opts = [];
  if (inv) opts.push(['INV', 'Invoice PDF']); if (srv) opts.push(['SRV', 'SRV PDF']); if (p.po) opts.push(['LPO', 'LPO']);
  if (!opts.length) return toast('No PDF for this invoice yet.');
  /* p733 (martin): like Reports, the invoice you opened last stays marked (teal box + "You opened this last") */
  const mark = () => { st.lastInv = p.po + ':' + i; root.querySelectorAll('.tk').forEach((el) => { const b = el.querySelector('[data-tap]'), on = !!b && Number(b.dataset.tap) === i; el.classList.toggle('last', on); const t = el.querySelector('.last-tx'); if (on && !t) b.insertAdjacentHTML('afterend', '<div class="last-tx">You opened this last</div>'); if (!on && t) t.remove(); }); };
  const run = (k) => { mark(); return k === 'LPO' ? openLpo(p.po) : openUrl(k === 'INV' ? inv : srv); };
  if (opts.length === 1) return run(opts[0][0]);
  const pick = await sheet(`<h4>${esc(it.invoice_no || 'Invoice')}</h4><p>${esc(['PO ' + p.po, it.status, it.value ? 'QAR ' + it.value : ''].filter(Boolean).join(' · '))}</p><div class="menu">${opts.map(([k, l]) => `<button type="button" data-y="${k}">${l}</button>`).join('')}<button type="button" data-x>Close</button></div>`);
  if (pick === 'INV' || pick === 'SRV' || pick === 'LPO') run(pick);
}
function docUrl(kind, it) {
  const url = kind === 'INV' ? it.pdf : it.srv;
  if (url) return url;
  try { if (window.ibaPdfPanel && window.ibaPdfPanel.url) { const nm = kind === 'INV' ? it.invName : it.srvName; if (nm) return window.ibaPdfPanel.url(kind, nm) || ''; } } catch (_) {}
  return '';
}
function sheet(html) { return new Promise((resolve) => { root.querySelector('[data-sheet]').innerHTML = html; root.querySelector('[data-dim]').hidden = false; sheetDone = resolve; }); }
function shut(v) { root.querySelector('[data-dim]').hidden = true; const f = sheetDone; sheetDone = null; if (f) f(v || null); }
function vanish(keys, then) { keys.forEach((k) => { const c = root.querySelector('[data-card="' + CSS.escape(k) + '"]'); if (c) c.classList.add('gone'); }); setTimeout(then, 260); }
function openUrl(u) { if (!u) return; try { window.open(u, '_blank', 'noopener'); } catch (_) { location.href = u; } }

// ---------------------------------------------------------------- actions
async function approveInv(keys) {
  const list = keys.map((k) => st.inv.find((t) => String(t.key) === String(k))).filter(Boolean);
  if (!list.length || !A()) return;
  const tot = list.reduce((a, t) => a + num(amtOf(t)), 0), one = list.length === 1, x = list[0];
  const sender = (() => { try { return A().senderName(); } catch (_) { return 'the sender'; } })();
  const ok = await sheet(`<h4>${one ? 'Approve QAR ' + esc(money(amtOf(x))) + '?' : 'Approve ' + list.length + ' invoices?'}</h4><p>${one ? esc(x.vendorName || '') + ' · PO ' + esc(x.po) + ' · ' + esc(x.invNumber || '—') + '. It gets your ESN and goes back to ' + esc(sender) + '.' : 'Total QAR ' + esc(fmtQ(tot)) + '. Each gets its own ESN and goes back to ' + esc(sender) + '.'}</p><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn ok" data-y>Approve${one ? '' : ' ' + list.length}</button></div>`);
  if (!ok) return;
  toast('Approving 0 of ' + list.length + '…');
  const results = [], failed = [];
  let next = 0, done = 0;
  const worker = async () => {
    while (next < list.length) {
      const t = list[next++];
      try { results.push(await A().decide(t, 'Approved', { note: '' })); }
      catch (e) { failed.push(`PO ${t.po} · ${t.invNumber || ''}: ${(e && e.message) || e}`); }
      done += 1; toast('Approving ' + done + ' of ' + list.length + '…');
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
  const okKeys = new Set(results.map((r) => r.po + '_' + r.key));
  const gone = list.filter((t) => okKeys.has(t.key) || okKeys.has(String(t.key)));
  vanish(gone.map((t) => 'i' + t.key), () => {
    st.inv = st.inv.filter((t) => !gone.includes(t)); gone.forEach((t) => st.sel.delete('i' + t.key)); paint();
    results.length && !failed.length ? toast(results.length === 1 ? 'Approved · ' + (results[0].esn || 'ESN registered') : results.length + ' approved · ESNs registered') : null;
    if (failed.length || results.length > 1) resultSheet(results, failed);
  });
  try { if (A().settle) await A().settle(); } catch (_) {}
  loadInv(true);
}
async function resultSheet(results, failed) {
  const ok = results.filter((r) => r.action === 'Approved');
  const p = sheet(`<h4>${ok.length ? ok.length + ' approved' : 'Nothing was saved'}</h4><ul>${ok.map((r) => `<li><b>${esc(r.vendorName || 'Invoice')}</b>PO ${esc(r.po)} · ${esc(r.invNumber || '—')} · <code>${esc(r.esn || '')}</code></li>`).join('')}${failed.map((f) => `<li class="bad">${esc(f)}</li>`).join('')}</ul>
    <div class="btns ${ok.length ? 'b2' : 'b1'}">${ok.length ? '<button type="button" class="btn" data-wa>Send to WhatsApp</button>' : ''}<button type="button" class="btn ok" data-y>Done</button></div>`);
  const wa = root.querySelector('[data-wa]'); if (wa) wa.onclick = () => { try { A().sendWhatsApp(ok); } catch (_) {} };
  await p;
}
async function rejectInv(key) {
  const t = st.inv.find((x) => String(x.key) === String(key)); if (!t || !A()) return;
  const sender = (() => { try { return A().senderName(); } catch (_) { return 'the sender'; } })();
  const note = await noteSheet(`Reject ${esc(t.invNumber || 'this invoice')}?`, `Write a short note for ${esc(sender)}. No ESN is given.`);
  if (note == null) return;
  try {
    await A().decide(t, 'Rejected', { note });
    vanish(['i' + t.key], () => { st.inv = st.inv.filter((x) => x !== t); st.sel.delete('i' + t.key); paint(); toast('Rejected · note sent back'); });
  } catch (e) { toast('Not rejected: ' + ((e && e.message) || e)); }
  loadInv(true);
}
// p511 Direct approval: same sheets as invoices, saved in the Direct database
async function approveDir(keys) {
  const list = keys.map((k) => st.dir.find((t) => String(t.key) === String(k))).filter(Boolean);
  if (!list.length || !D()) return;
  const one = list.length === 1, x = list[0], tot = list.reduce((a, t) => a + num(t.amount), 0);
  const ok = await sheet(`<h4>${one ? 'Approve QAR ' + esc(money(x.amount)) + '?' : 'Approve ' + list.length + ' Direct entries?'}</h4><p>${one ? esc(x.vendor || '') + ' · PO ' + esc(x.po) + ' · ' + esc(x.invNo || '—') + '. It gets your ESN and goes back to ' + esc(x.enteredBy || 'the sender') + '.' : 'Total QAR ' + esc(fmtQ(tot)) + '. Each gets its own ESN and goes back to its sender.'}</p><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn ok" data-y>Approve${one ? '' : ' ' + list.length}</button></div>`);
  if (!ok) return;
  const done = [], failed = [];
  for (let i = 0; i < list.length; i++) {
    toast('Approving ' + (i + 1) + ' of ' + list.length + '…');
    try { done.push(await D().decide(list[i], 'Approved', {})); } catch (e) { failed.push(`PO ${list[i].po} · ${list[i].invNo || ''}: ${(e && e.message) || e}`); }
  }
  const gone = list.filter((t) => done.some((r) => r.key === t.key));
  vanish(gone.map((t) => 'd' + t.key), () => {
    st.dir = st.dir.filter((t) => !gone.includes(t)); gone.forEach((t) => st.sel.delete('d' + t.key)); paint();
    if (failed.length) sheet(`<h4>${done.length} approved</h4><ul>${failed.map((f) => `<li class="bad">${esc(f)}</li>`).join('')}</ul><div class="btns b1"><button type="button" class="btn ok" data-y>OK</button></div>`);
    else toast(done.length === 1 ? 'Approved · ' + (done[0].esn || 'ESN registered') : done.length + ' approved · ESNs registered');
  });
  loadInv(true);
}
async function rejectDir(key) {
  const t = st.dir.find((x) => String(x.key) === String(key)); if (!t || !D()) return;
  const note = await noteSheet(`Reject ${esc(t.invNo || 'this entry')}?`, `Write a short note for ${esc(t.enteredBy || 'the sender')}. No ESN is given.`);
  if (note == null) return;
  try {
    await D().decide(t, 'Rejected', { note });
    vanish(['d' + t.key], () => { st.dir = st.dir.filter((x) => x !== t); st.sel.delete('d' + t.key); paint(); toast('Rejected · note sent back'); });
  } catch (e) { toast('Not rejected: ' + ((e && e.message) || e)); }
  loadInv(true);
}
function noteSheet(title, text) {
  const p = sheet(`<h4>${title}</h4><p>${text}</p><textarea rows="3" data-note placeholder="Reason"></textarea><div class="err" data-err></div><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn rej" style="background:rgba(229,103,92,.12)" data-note-ok>Reject</button></div>`);
  setTimeout(() => { const n = root.querySelector('[data-note]'); if (n) n.focus(); }, 80);
  return p;
}
async function approveStk(keys) {
  const T = P() && P().transfer; if (!T) { toast('The inventory engine is not loaded. Please refresh.'); return; }
  const list = keys.map((k) => st.stk.find((t) => String(t.key) === String(k))).filter(Boolean);
  if (!list.length) return;
  const bad = [];
  const plan = list.map((t) => { const q = parseFloat(qtyIn[t.key] != null ? qtyIn[t.key] : reqQty(t)), r = reqQty(t); if (!(q > 0)) bad.push(`${t.productName}: enter a quantity above 0`); else if (q > r) bad.push(`${t.productName}: no more than ${qtyText(r)}`); return { t, q }; });
  if (bad.length) { await sheet(`<h4>Check the quantity</h4><ul>${bad.map((b) => `<li class="bad">${esc(b)}</li>`).join('')}</ul><div class="btns b1"><button type="button" class="btn ok" data-y>OK</button></div>`); return; }
  const ok = await sheet(`<h4>Approve ${plan.length === 1 ? 'this request' : plan.length + ' requests'}?</h4><ul>${plan.map((p) => `<li><b>${esc(p.t.productName || 'Item')}</b>${esc(p.t.for || p.t.jobType || '')} · ${esc(p.t.controlNumber || '')} · ${esc(qtyText(p.q))}</li>`).join('')}</ul><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn ok" data-y>Approve${plan.length > 1 ? ' ' + plan.length : ''}</button></div>`);
  if (!ok) return;
  const done = [], failed = [];
  for (let i = 0; i < plan.length; i++) {
    toast('Approving ' + (i + 1) + ' of ' + plan.length + '…');
    try { await T.run(plan[i].t.key, 'Approved', plan[i].q, 'Phone approval', isSuper()); done.push(plan[i].t); }
    catch (e) { failed.push(`${plan[i].t.productName}: ${(e && e.message) || e}`); }
  }
  vanish(done.map((t) => 'm' + t.key), () => {
    st.stk = st.stk.filter((t) => !done.includes(t)); done.forEach((t) => { st.sel.delete('m' + t.key); delete qtyIn[t.key]; }); paint();
    if (failed.length) sheet(`<h4>${done.length} approved</h4><ul>${failed.map((f) => `<li class="bad">${esc(f)}</li>`).join('')}</ul><div class="btns b1"><button type="button" class="btn ok" data-y>OK</button></div>`);
    else toast(done.length === 1 ? 'Material request approved' : done.length + ' material requests approved');
  });
}
async function rejectStk(key) {
  const T = P() && P().transfer; const t = st.stk.find((x) => String(x.key) === String(key)); if (!T || !t) return;
  const note = await noteSheet('Reject ' + esc(t.controlNumber || 'this request') + '?', esc(t.productName || '') + ' · ' + esc(qtyText(reqQty(t))) + '. Write a short note.');
  if (note == null) return;
  try { await T.run(key, 'Rejected', reqQty(t), note, isSuper()); vanish(['m' + key], () => { st.stk = st.stk.filter((x) => x !== t); st.sel.delete('m' + key); paint(); toast('Material request rejected'); }); }
  catch (e) { toast('Not rejected: ' + ((e && e.message) || e)); }
}
// p538 (martin): every entry of a PO gets a series number INV-01, INV-02 ... in the order it came in (oldest = 01),
// shown newest first, so the person sees the whole picture of the PO (which one is old, which is current).
function poItems(p) {
  const all = (p && p.items || []).map((it, k) => ({ it, k }));
  all.sort((a, b) => ((a.it.in_t || 0) - (b.it.in_t || 0)) || (b.k - a.k));
  all.forEach((x, n) => { x.it._n = n + 1; });
  return all.reverse().map((x) => x.it).filter((it) => !st.fold || deptOf(it) === st.fold);
}
// p558 (martin): PAY receipt on the phone = its normal SharePoint link (DC Files\Email PDF), like INV / SRV / LPO
function paysOf(p, it) { const P = window.ibaPayEmail; if (!P || !P.canSee?.() || !P.url || !it.key) return []; try { return P.forInvoice({ po: p.po, key: it.key }).filter((x) => x.pdf); } catch (_) { return []; } }
function payBtns(p, it, i) { return paysOf(p, it).map((x, k, all) => `<button type="button" data-paypdf="${i}:${k}" title="${esc(window.ibaPayEmail.label(x))}">PAY${all.length > 1 ? ' ' + (k + 1) : ''}</button>`).join(''); }
const serial = (n) => 'INV-' + String(n || 0).padStart(2, '0');
async function remind(i) {
  const p = trackPos()[st.po], it = p && poItems(p)[i];
  if (!it || !window.ibaAsks) return;
  const ok = await sheet(`<h4>Remind ${esc(it.with)}?</h4><p>A request card pops up on their screen with a sound: PO ${esc(p.po)} · ${esc(it.invoice_no || '')} · ${esc(it.status || '')}.</p><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn or" data-y>Send reminder</button></div>`);
  if (!ok) return;
  try { await window.ibaAsks.send({ to: it.with, kind: 'remind', po: p.po, key: it.key || '', inv: it.invoice_no || '', vendor: p.vendor || '', site: p.site || '', status: it.status || '', value: it.value || '' }); toast('Reminder sent with a sound'); }
  catch (e) { toast('Not sent: ' + ((e && e.message) || e)); }
}
/* p701: Reports tab */
const RP = () => window.ibaPhoneReports;
function repOk() { try { return !!RP() && RP().allowed(); } catch (_) { return false; } }
function vReports() { const r = RP(); r.setPaint(() => { if (st.view === 'reports') paint(); }); return '<button type="button" class="back" data-go="home">‹ Home</button>' + r.view(); }
// p831 (martin): the Reports door sits on Home (Invoice and Material sides)
const repDoor = () => repOk() ? `<button type="button" class="btn" style="width:100%;margin:10px 0 4px" data-go="reports">${ICON.reports.replace('<svg ', '<svg width="18" height="18" style="vertical-align:-4px" ')}<span style="margin-left:8px">Reports</span></button>` : '';
function superMe() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
async function menu() {
  const ver = esc(String(window.IBA_SYSTEM_VERSION || '') + (window.IBA_PATCH ? ' · patch ' + window.IBA_PATCH : '') + (window.IBA_PATCH_DATE ? ' · ' + window.IBA_PATCH_DATE : ''));
  const sup = superMe();
  const inst = (() => { try { return window.ibaApp && !window.ibaApp.standalone(); } catch (_) { return false; } })();
  const admin = sup ? `<small>Admin · only you see this</small><button type="button" data-y="pwd">Passwords</button><button type="button" data-y="access">Page access</button><button type="button" data-y="ceotest">Test mode: ${window.ibaCeoTest?.on?.() ? 'On' : 'Off'}</button>` : '';
  const v = await sheet(`<h4>${esc(myName())}</h4><p>${esc((me() || {}).Position || '')}</p><div class="menu"><small>Version</small><div class="scr"><div class="ver"><b>${ver || 'Unknown'}</b><span>Tap Reload after an update</span></div><button type="button" data-y="reload">Reload</button></div>${inst ? '<button type="button" data-y="install">Install app on this phone</button>' : ''}${admin}<small>Screen</small><div class="scr"><button type="button" data-y="dark" aria-pressed="${theme() === 'dark'}">Dark</button><button type="button" data-y="light" aria-pressed="${theme() === 'light'}">Light</button></div><button type="button" data-y="refresh">Refresh</button><small>Sounds (clicks and alerts in the app)</small><div class="scr"><button type="button" data-y="snd-on" aria-pressed="${!window.isAudioMuted}">On</button><button type="button" data-y="snd-off" aria-pressed="${!!window.isAudioMuted}">Off</button></div><button type="button" data-y="logout">Logout</button><button type="button" data-x>Close</button></div>`);
  if (v === 'dark' || v === 'light') { try { localStorage.setItem(THEME_LS, v); } catch (_) {} applyTheme(); toast(v === 'light' ? 'Light screen on' : 'Dark screen on'); return; }
  if (v === 'refresh') { refresh(); toast('Refreshing…'); }
  if (v === 'reload') { toast('Reloading the newest version…'); try { if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map((r) => r.update().catch(() => {}))); } } catch (_) {} setTimeout(() => { const u = new URL(location.href); u.searchParams.set('r', Date.now().toString(36)); location.replace(u.toString()); }, 300); return; }
  if (v === 'install') { try { window.ibaApp.guide(true); } catch (_) { toast('Use the browser menu: Add to Home Screen.'); } return; }
  if (v === 'pwd') { try { window.ibaPwd.openAdmin(); } catch (e) { toast('Passwords could not open.'); } return; }
  if (v === 'ceotest') { // p822 (martin): the test switch on the phone too (same as Ana · Scan folders)
    const T = window.ibaCeoTest; if (!T) return toast('Not ready yet, try again.'); const to = !T.on();
    const ok = await sheet(`<h4>Turn Test mode ${to ? 'ON' : 'OFF'}?</h4><p>${to ? 'You approve as the COO and the CEO.' : 'The real COO and MD approve again.'}</p><div class="btns b2"><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn ok" data-y>${to ? 'Turn on' : 'Turn off'}</button></div>`);
    if (!ok) return; try { await T.set(to); toast('Test mode ' + (to ? 'on' : 'off')); } catch (e) { toast('Could not change it: ' + ((e && e.message) || e)); } return;
  }
  if (v === 'access') { try { window.ibaPageAccess.open(); } catch (e) { toast('Page access could not open.'); } return; }
  if (v === 'snd-on' || v === 'snd-off') { const off = v === 'snd-off'; try { if (!!window.isAudioMuted !== off && typeof window.toggleSystemAudio === 'function') window.toggleSystemAudio(); } catch (_) {} toast(off ? 'Sounds off' : 'Sounds on'); }
  if (v === 'old') { try { sessionStorage.setItem(OFF_LS, '1'); } catch (_) {} location.reload(); }
  if (v === 'logout') { try { if (typeof handleLogout === 'function') { handleLogout(); return; } } catch (_) {} try { localStorage.removeItem('approverKey'); } catch (_) {} location.reload(); }
}

const LPO_FOLDER = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/Proc%20-%20LPO/';
function safeLpoUrl(value) {
  try {
    const url = new URL(value);
    if (url.href.startsWith(LPO_FOLDER) && /\.pdf$/i.test(url.pathname)) return url.href;
  } catch (_) {}
  return '';
}
async function openLpo(po) {
  let links = [], indexUnavailable = false;
  try {
    if (!window.ibaFindLpo?.phoneLinks) throw new Error('LPO index unavailable');
    const matches = await Promise.race([window.ibaFindLpo.phoneLinks(po), new Promise((_, no) => setTimeout(() => no(new Error('LPO lookup timed out')), 6000))]);
    links = (matches || []).map(file => ({ label: file.label, url: safeLpoUrl(file.url) })).filter(file => file.url);
  } catch (_) { indexUnavailable = true; }
  const body = links.length
    ? '<ul>' + links.map(file => `<li><b>${esc(file.label)}</b><div class="btns"><a href="${esc(file.url)}" target="_blank" rel="noopener noreferrer">Open LPO PDF in SharePoint</a></div></li>`).join('') + '</ul>'
    : `<p>${indexUnavailable ? 'The phone could not reach the LPO name list.' : 'This PO has no LPO file name on the list yet (the office PC sends the names from Proc - LPO while it is on).'} Open the folder and search for <b>${esc(po)}</b>.</p>
      <div class="btns"><a href="${LPO_FOLDER}" target="_blank" rel="noopener noreferrer">Open Proc - LPO folder</a></div>`;
  await sheet(`<h4>LPO · PO ${esc(po)}</h4>${body}<div class="btns b1"><button type="button" class="btn" data-x>Close</button></div>`);
}

// ---------------------------------------------------------------- events
function onClick(e) {
  const b = e.target.closest('button'); if (!b || !root.contains(b)) { if (e.target.matches && e.target.matches('[data-dim]')) shut(null); return; }
  if (b.classList.contains('iba-reply-btn')) return; // js/iba-1705-reply.js opens Reply
  const d = b.dataset;
  if (b.disabled) return;
  if (st.view === 'reports' && d.v === undefined && RP() && RP().click(b)) return; // p701
  if (d.x !== undefined) return shut(null);
  if (d.y !== undefined) return shut(d.y || true);
  if (d.noteOk !== undefined) { const n = root.querySelector('[data-note]'); const v = String((n && n.value) || '').trim(); if (!v) { root.querySelector('[data-err]').textContent = 'Please write a note.'; if (n) n.focus(); return; } return shut(v); }
  if (d.menu !== undefined) return menu();
  if (d.side && !sideOk(d.side)) return;
  if (d.side && st.view === 'approve') { st.side = d.side; st.apPick = true; st.sel.clear(); st.note = null; const tb = apSideTabs(); const k = d.side === 'mat' ? 'mat' : d.side === 'hr' ? 'hr' : ((tb.find((x) => AP_SIDE[x[0]] === 'inv' && x[2]) || ['urgent'])[0]); if (tb.some((x) => x[0] === k)) st.urg = k; paint(); return; }
  if (d.side) { if (st.side !== d.side) { st.side = d.side; st.sel.clear(); if (!['approve', 'tasks', 'search', 'home'].includes(st.view)) st.view = 'home'; /* p531 (martin): stay on the same page when switching Invoice / Material */ } paint(); return; }
  if (d.hrOpen) { st.hrFrom = st.view; st.hrKey = d.hrOpen; return go('hrd'); }
  if (d.hrBack !== undefined) return go(st.hrFrom && st.hrFrom !== 'hrd' ? st.hrFrom : 'home');
  if (d.hrRemWa || d.hrRemMail) { const x = st.hrAll.find((r) => String(r.key) === String(d.hrRemWa || d.hrRemMail)); if (x && H()) { try { const w = H().remindSigner(x, d.hrRemWa ? 'wa' : 'mail'); if (w) toast(w); } catch (er) { toast(er.message); } } return; } // p608
  if (d.hrWa) return hrRemind('wa', d.hrWa);
  if (d.hrMail) return hrRemind('mail', d.hrMail);
  if (d.hrList) { st.hrq = ''; return go(d.hrList === 'end' ? 'tasks' : 'home'); }
  if (d.hrMon !== undefined) { const k = Number(d.hrMon); if (!k) st.hrMon = ''; else { const [y, m] = (st.hrMon || ymdNow().slice(0, 7)).split('-').map(Number), t = new Date(y, m - 1 + k, 1); st.hrMon = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'); } return paint(); }
  if (d.hrSite !== undefined) { st.hrSite = d.hrSite; return paint(); }
  if (d.nextKind) { st.detail = { kind: d.nextKind, key: d.nextKey, from: st.view }; return go('detail'); }
  if (d.v) { if (d.v === 'search') { if (st.side === 'mat') st.mfold = null; } return go(d.v); }
  if (d.go) return go(d.go);
  if (d.q !== undefined) { st.view = 'search'; runTrack(d.q); return; }
  if (d.mq !== undefined) { st.view = 'search'; runMat(d.mq); return; }
  if (d.clear !== undefined) { st.q = ''; st.track = null; st.fold = null; st.po = null; return paint(); }
  if (d.mclear !== undefined) { st.mq = ''; st.mres = null; st.mfold = null; return paint(); }
  if (d.fold) { st.fold = d.fold; st.po = null; return go('search'); }
  if (d.po !== undefined) { st.po = Number(d.po); return go('search'); }
  if (d.back) { if (d.back === 'all') { st.fold = null; st.po = null; } else st.po = null; return go('search'); }
  if (d.mf) { st.mfold = d.mf; return go('search'); }
  if (d.mback !== undefined) { st.mfold = null; return go('search'); }
  if (d.urg) { st.sel.clear(); st.urg = d.urg; st.apPick = true; const sd = AP_SIDE[d.urg]; if (sd && sideOk(sd)) st.side = sd; return paint(); } // p566 (martin): the tab lights its side on the top switch
  if (d.snOpen) { st.note = d.snOpen; st.sel.clear(); { const g0 = ceoNotes(shownInv().filter((t) => t.kind === 'ceo')).find((x) => x.id === d.snOpen); if (g0) g0.rows.forEach((t) => st.sel.add('i' + t.key)); } go('approve'); if (innerWidth > innerHeight && innerHeight < 620) setTimeout(() => { const m = document.querySelector('#iba-phx .mdp'); if (m) m.scrollIntoView({ block: 'start' }); }, 60); return; } // p814 · p837 landscape: page starts at the top
  if (d.snClose !== undefined) { st.note = null; st.sel.clear(); return go('approve'); }
  if (d.view) { const t = st.inv.find((x) => String(x.key) === String(d.view)); if (t) { st.seen.add(String(t.key)); openUrl(A() ? A().pdfUrl(t) : ''); paint(); } return; }
  if (d.snRej) { const g = ceoNotes(shownInv().filter((t) => t.kind === 'ceo')).find((x) => x.id === d.snRej); if (!g) return paint(); return (async () => { for (const t of g.rows.slice()) await rejectInv(t.key); })(); } // p837: Reject all = whole note
  if (d.snAll || d.snOk) { const g = ceoNotes(shownInv().filter((t) => t.kind === 'ceo')).find((x) => x.id === (d.snAll || d.snOk)); if (!g) return paint();
    if (d.snOk) { const okK = g.rows.filter((t) => st.sel.has('i' + t.key)).map((t) => t.key), back = g.rows.filter((t) => !st.sel.has('i' + t.key)); return (async () => { for (const t of back) await rejectInv(t.key); await approveInv(okK); })(); } // p837: not-OK lines go back (with a note), the rest approved
    const ok = g.rows.filter(tickOk).map((t) => 'i' + t.key), on = ok.length && ok.every((k) => st.sel.has(k)); ok.forEach((k) => (on ? st.sel.delete(k) : st.sel.add(k))); return paint(); }
  if (d.hrForm) return hrForm(d.hrForm);
  if (d.hrFull) return hrFull(d.hrFull);
  if (d.tick && d.tick[0] === 'i' && !tickOk(st.inv.find((x) => 'i' + x.key === d.tick))) return toast('Open the invoice first (View invoice), then tick it.');
  if (d.tick) { st.sel.has(d.tick) ? st.sel.delete(d.tick) : st.sel.add(d.tick); return paint(); }
  if (d.all) { const list = d.all === 'i' ? ceoSingles().filter(tickOk) : d.all === 'd' ? st.dir : st.stk, keys = list.map((x) => d.all + x.key), on = keys.length && keys.every((k) => st.sel.has(k)); keys.forEach((k) => (on ? st.sel.delete(k) : st.sel.add(k))); return paint(); }
  if (d.invGroup !== undefined) {
    const group = A().groupInvoiceApprovals(shownInv())[Number(d.invGroup)];
    if (!group) return;
    const keys = group.rows.map(row => 'i' + row.key);
    const selected = keys.every(key => st.sel.has(key));
    keys.forEach(key => selected ? st.sel.delete(key) : st.sel.add(key));
    return paint();
  }
  if (d.many) { const pre = d.many, keys = pre === 'i' ? shownInv().filter(t => st.sel.has('i' + t.key)).map(t => t.key) : [...st.sel].filter((k) => k[0] === pre).map((k) => k.slice(1)); return pre === 'i' ? approveInv(keys) : pre === 'd' ? approveDir(keys) : approveStk(keys); }
  if (d.dok) return approveDir([d.dok]);
  if (d.hok) return approveHr(d.hok);
  if (d.hrej) return rejectHr(d.hrej);
  if (d.hreturn) return returnHr(d.hreturn);
  if (d.drej) return rejectDir(d.drej);
  if (d.ok) return approveInv([d.ok]);
  if (d.rej) return rejectInv(d.rej);
  if (d.mok) return approveStk([d.mok]);
  if (d.mrej) return rejectStk(d.mrej);
  if (d.pdfurl !== undefined) return openUrl(d.pdfurl);
  if (d.doc) {
    const p = trackPos()[st.po], it = p && poItems(p)[Number(d.i)];
    if (!it) return;
    const u = docUrl(d.doc, it);
    return u ? openUrl(u) : toast('No ' + d.doc + ' PDF for this invoice yet.');
  }
  /* p732 (martin): tap an invoice = pop-up Invoice PDF / SRV PDF / LPO (only what this invoice has); only one = it opens right away */
  if (d.tap !== undefined) return tapInv(Number(d.tap));
  if (d.lpo) return openLpo(d.lpo);
  if (d.paypdf) { const [i, k] = d.paypdf.split(':').map(Number); const p = trackPos()[st.po], it = p && poItems(p)[i], x = it && paysOf(p, it)[k]; return x ? openUrl(window.ibaPayEmail.url(x)) : toast('No PAY PDF for this invoice yet.'); }
  if (d.remind !== undefined) return remind(Number(d.remind));
  if (d.yes) { try { window.ibaAsks.answer(d.yes, 'yes'); } catch (_) {} toast('The sender sees you are on it'); setTimeout(paint, 600); return; }
  if (d.later) { toast('Kept in your tasks'); return; }
  if (d.done) { b.disabled = true; b.textContent = 'Sending…'; try { window.ibaAsks.answer(d.done, 'done'); } catch (_) {} toast('Completed · the sender is told'); setTimeout(paint, 800); return; }
  if (d.recv) { if (window.ibaReceive) window.ibaReceive.open(d.recv); return; }
}
function onSubmit(e) {
  if (st.view === 'reports' && e.target.closest('form[data-rp-form]')) { e.preventDefault(); try { document.activeElement && document.activeElement.blur(); } catch (_) {} RP().submit(e.target.closest('form')); return; } // p701
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const q = String((f.querySelector('input') || {}).value || '').trim();
  try { document.activeElement && document.activeElement.blur(); } catch (_) {}
  st.view = 'search';
  if (f.dataset.form === 'hr') { st.hrq = q; return go('search'); }
  if (f.dataset.form === 'mat') runMat(q); else runTrack(q);
}
function onInput(e) {
  if (st.view === 'reports' && e.target && e.target.matches && e.target.matches('[data-rp-q]')) { RP().input(e.target); return; } // p701
  const t = e.target; if (!t || !t.dataset || t.dataset.qty === undefined) return;
  qtyIn[t.dataset.qty] = t.value;
  const it = st.stk.find((x) => String(x.key) === String(t.dataset.qty)), v = parseFloat(t.value);
  t.classList.toggle('bad', !(v > 0) || (it && v > reqQty(it)));
}

// ---------------------------------------------------------------- enter / leave
function refresh() { paint(); loadInv(true); loadStk(true); if (st.side === 'hr') loadHrAll(true); }
let tick = 0;
async function enter() {
  if (st.on) return;
  st.on = true;
  build();
  document.body.classList.add('iba-phx');
  /* p705 (martin): iPhone users get the "Add to Home Screen" steps once (Android has its own install offer); later from the menu */
  try { if (window.ibaApp && !window.ibaApp.standalone() && !localStorage.getItem('iba-phx-install-hint-v1')) setTimeout(() => { /* p709 (martin): iPhone AND Android get the install steps once */ if (!st.on) return; localStorage.setItem('iba-phx-install-hint-v1', String(Date.now())); window.ibaApp.guide(true); }, 2500); } catch (_) {} document.documentElement.classList.add('iba-phx-on');
  applyZoom();
  await PA()?.whenReady?.();
  if (!st.on) return;
  st.view = 'home'; st.side = ['inv', 'mat', 'hr'].find(sideOk) || 'inv';
  root.classList.remove('iris-in-header', 'iris-moving');
  delete root.querySelector('[data-body]').dataset.v;
  st.invReady = false; st.stkReady = false;
  paint();
  try { if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(); } catch (_) {}
  await Promise.all([loadInv(true), loadStk(true)]);
  // WhatsApp approval link (?go=approve) lands on Approve
  // p608: HR reminder link (?go=approve&hr=<key>) lands on Approve > Manpower with that request on top
  let goHr = '';
  try { if (H() && H().peekGoHr && H().peekGoHr()) { goHr = H().takeGoHr() || ''; if (P() && P().goApprove) P().goApprove(); } } catch (_) {}
  let goDirect = '';
  try {
    const [key, at] = (sessionStorage.getItem('iba-go-direct-v1') || '').split('|');
    sessionStorage.removeItem('iba-go-direct-v1');
    if (key && Date.now() - Number(at) < 30 * 60000) goDirect = key;
  } catch (_) {}
  if (goDirect && !goHr) {
    P()?.goApprove?.();
    const i = st.dir.findIndex(entry => String(entry.key) === goDirect);
    if (i >= 0) {
      st.dir.unshift(st.dir.splice(i, 1)[0]);
      st.view = 'approve'; st.urg = 'direct'; st.apPick = true; st.side = 'inv';
    } else toast('That Direct request is no longer waiting for you.');
  } else if (goHr) {
    const i = st.hr.findIndex((x) => String(x.key) === goHr);
    if (i >= 0) { st.hr.unshift(st.hr.splice(i, 1)[0]); st.view = 'approve'; st.urg = 'hr'; st.apPick = true; if (sideOk('hr')) st.side = 'hr'; }
    else { try { st.hrKey = goHr; st.hrFrom = 'home'; st.side = sideOk('hr') ? 'hr' : st.side; await loadHrAll(true); if (st.hrAll.some((x) => String(x.key) === goHr)) st.view = 'hrd'; else toast('That HR request is no longer waiting for you.'); } catch (_) {} }
  } else
  try { if (P() && P().goApprove && P().goApprove() && st.inv.length) st.view = 'approve'; } catch (_) {}
  paint();
  clearInterval(tick);
  tick = setInterval(() => { if (st.on && document.visibilityState === 'visible' && root && root.querySelector('[data-dim]').hidden && !root.contains(document.activeElement)) { if (st.view === 'home' || st.view === 'tasks' || st.view === 'next') paint(); else { const nav = root.querySelector('.nav'); nav.querySelector('[data-bd=tasks]').textContent = (st.side === 'mat' ? matJobs().length : invTaskCount()) || ''; } } }, 20000);
}
function leave() {
  if (!st.on) return;
  st.on = false; clearInterval(tick); stopOrbs();
  if (irisFlight) irisFlight.cancel();
  document.body.classList.remove('iba-phx'); document.documentElement.classList.remove('iba-phx-on');
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && st.on) { loadInv(false); loadStk(false); if (st.side === 'hr') loadHrAll(true); } });
window.addEventListener('iba-pay-email', () => { if (st.on && st.po != null) paint(); }); // p558: PAY buttons once the shared payments list arrives
window.addEventListener('iba:page-access', () => {
  if (!st.on) return;
  if (!sideOk('inv')) { st.inv = []; st.dir = []; st.qs = []; st.invSeen = false; }
  if (!sideOk('mat')) st.stk = [];
  if (PA()?.mobile?.('phone-manpower') === false) { st.hr = []; st.hrAll = []; st.hrLoaded = false; }
  refresh();
});
window.addEventListener('iba-reply-sent', (e) => { const d = (e && e.detail) || {}; st.qs = st.qs.filter((t) => !(String(t.originalPO) === String(d.po) && String(t.originalKey) === String(d.key))); if (st.on) paint(); });

// ---------------------------------------------------------------- Settings › Phone view (Super Admin, PC)
function paintSettings() {
  const sec = document.getElementById('wd-settings'); if (!sec) return;
  let card = document.getElementById('iba-phx-settings-card');
  if (!isSuper()) { if (card) card.remove(); return; }
  if (!card) {
    card = document.createElement('div'); card.id = 'iba-phx-settings-card'; card.className = 'settings-card';
    card.innerHTML = '<div class="settings-card-header"><div class="settings-card-icon"><i class="fa-solid fa-mobile-screen"></i></div><div><h2>Phone view</h2><p>The phone app is the new IBA Information view. Go back to the old view only if something is wrong.</p></div></div>' +
      '<div class="settings-action-row" style="flex-wrap:wrap;gap:14px"><label><input type="radio" name="iba-phx-mode" value="new"> New view (default)</label><label><input type="radio" name="iba-phx-mode" value="old"> Go back to the old view</label><span class="iba-phx-msg"></span></div>';
    const after = document.getElementById('iba-d2-settings-card') || document.getElementById('iba-sa-settings-card');
    if (after && after.parentElement) after.insertAdjacentElement('afterend', card); else (sec.querySelector('#settings-form') || sec).appendChild(card);
    card.addEventListener('change', (e) => {
      if (!e.target.matches('input[name=iba-phx-mode]')) return;
      const d = mainDb(), v = e.target.value, msg = card.querySelector('.iba-phx-msg');
      if (!d) { msg.textContent = 'Firebase not ready.'; return; }
      d.ref(PATH).set(v === 'old' ? 'old' : null).then(() => {
        saveMode(v);
        msg.textContent = v === 'old' ? 'Everyone has the old phone view (phones pick it up on next open).' : 'Everyone has the new phone view.';
      }, () => { msg.textContent = 'Could not save.'; });
    });
  }
  const m = cachedMode();
  card.querySelectorAll('input[name=iba-phx-mode]').forEach((r) => { r.checked = r.value === m; });
}
let watching = false;
function watch() {
  if (watching) return; const d = mainDb(); if (!d || !isSuper()) return;
  watching = true;
  d.ref(PATH).on('value', (s) => { saveMode(s.val()); paintSettings(); });
}
setInterval(() => {
  if (!myName()) return;
  if (isSuper() && document.getElementById('wd-settings') && !document.body.classList.contains('iba-phone')) { watch(); if (!document.getElementById('iba-phx-settings-card')) paintSettings(); }
}, 2000);

window.ibaPhoneNext = { VERSION, wanted, ready, enter, leave, refresh, isOn: () => st.on, _st: st, irisMood, thinkMs: () => THINK_S[Math.floor(Math.random() * THINK_S.length)] * 1000, irisSound: (ok) => irisSound(ok) };
console.info('%cIBA phone view (new) ' + VERSION + ' loaded', 'color:#3FB8C8;font-weight:700');
})();
