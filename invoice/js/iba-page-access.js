/* js/iba-page-access.js - 18.0.0 patch 530 (martin, sample https://claude.ai/artifact/5Rug2SZn4gEniEvyMhenzo)
   PAGE ACCESS: what each position or person can open, and so what their browser downloads.
     1. Pages = ticks. Main system (WorkDesk / Inventory / Invoice Management / HR) and AI Office.
        A page that is not ticked never shows. An app with no page ticked is never downloaded:
          no WorkDesk + no Invoice Management pages -> no job_entries / invoice task reads
          no Inventory pages                       -> no material database reads
     2. Approvals come from the person's Position (HR transfers, Direct approval) - no tick needed.
     3. No rule for a position / person = exactly as before this patch (nothing changes until the Super Admin saves).
   A person's own rule wins over his position's rule. The Super Admin always has everything.
   Saved in main db system_settings/page_access = { pos: { <position lower>: { name, p: { pageId: 1 } } },
                                                     ppl: { <user key>: { name, p: { ... } } } }
   Read once at sign-in (tiny node) and kept in localStorage so the menu is right before Firebase answers.
   window.ibaPageAccess */
(function () {
  'use strict';
  if (window.ibaPageAccess) return;
  var PATH = 'system_settings/page_access', CACHE = 'iba-page-access-v1';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' '); };

  // ---------------------------------------------------------------- the pages
  var NAV = function (id) { return '#iba-app-shell [data-iba-nav="' + id + '"]:not([data-iba-newinv]):not([data-iba-newreq])'; };
  var APPS = [
    { id: 'wd', where: 'main', name: 'WorkDesk', data: 'invoice', pages: [
      { id: 'dashboard', name: 'Dashboard', sel: NAV('dashboard') },
      { id: 'wd-add-job', name: '+ Add New Job', sel: NAV('wd-add-job') },
      { id: 'wd-newinv', name: '+ New Invoice', sel: '#iba-app-shell [data-iba-newinv]' },
      { id: 'wd-newreq', name: '+ New Requisition', sel: '#iba-app-shell [data-iba-newreq]' },
      // p578 (martin): Direct Approval moved here from Skill access. p584: split - make entries / approve
      { id: 'wd-direct', name: 'Direct Approval: make entries (+ Direct form, own entries)', sel: '#iba-app-shell [data-iba-direct]' },
      { id: 'wd-direct-appr', name: 'Direct Approval: approve (Direct task tab, entries sent to them)' },
      { id: 'wd-active-task', name: 'Active Task', sel: NAV('wd-active-task') },
      { id: 'wd-job-records', name: 'Job Records', sel: NAV('wd-job-records') }] },
    { id: 'inv', where: 'main', name: 'Inventory', data: 'material', pages: [
      { id: 'inv-active-job', name: 'Active Job', sel: NAV('inv-active-job') },
      { id: 'inv-work-history', name: 'Work History', sel: NAV('inv-work-history') },
      { id: 'inv-request-review', name: 'Request Review', sel: NAV('inv-request-review') },
      { id: 'inv-material-stock', name: 'Material Stock', sel: NAV('inv-material-stock') }] },
    { id: 'im', where: 'main', name: 'Invoice Management', data: 'invoice', pages: [
      // p534 (martin): pages the system already fixes are not ticked here: Invoice Entry, Batch Entry, Summary Note,
      // PO Close Out = Super Admin only; Payments = Accounts / Finance admins. Only these two can be narrowed:
      { id: 'im-reporting', name: 'Invoice Records (Admins)', sel: NAV('im-reporting') },
      { id: 'epicore', name: 'Epicore Records (Finance / QS admins)', sel: NAV('epicore') }], fixed: 'Fixed by the system, not ticked here: Invoice Entry, Batch Entry, Summary Note and PO Close Out = Super Admin only; Payments = Accounts / Finance admins.' },
    { id: 'hr', where: 'main', name: 'Manpower (HR)', data: 'hr', pages: [
      { id: 'hr-new', name: '+ HR transfer request', sel: '#iba-app-shell [data-iba-hrreq]' },
      { id: 'hr-extension', name: '+ Manpower extension request', sel: '#iba-app-shell [data-iba-hrext]' },
      { id: 'hr-contract', name: '+ Contractual deployment', sel: '#iba-app-shell [data-iba-hrcontract]' },
      { id: 'hr-deployment', name: 'Manpower by Site (view)', sel: '#iba-app-shell [data-iba-hrdeploy]' },
      { id: 'hr-list', name: 'HR requests', sel: '#iba-app-shell [data-iba-hrlist]' },
      { id: 'hr-schedule', name: 'Schedule (month chart)', sel: '#iba-app-shell [data-iba-hrsched]' },
      { id: 'hr-emp', name: 'Employees (list, CSV import, PINs)', sel: '#iba-app-shell [data-iba-hremp]' }] },
    // p629-631 (Irwin): Reports bot, one tick per report (Finance does not need Material, etc.).
    // Epicor reports read only the CSV folder on that person's PC; Material list reads Material Stock.
    { id: 'rep', where: 'main', name: 'Reports bot', data: '', pages: [
      { id: 'reports-po', name: 'Purchase Order print (Epicor CSV, needs DC Files\\CSV on their PC)' },
      { id: 'reports-committed', name: 'Committed cost by site (Epicor CSV, needs DC Files\\CSV on their PC)' },
      { id: 'reports-balance', name: 'Committed POs by activity / PO balance list (Epicor CSV, needs DC Files\\CSV on their PC)' },
      { id: 'reports-material', name: 'Material list CSV by group (Material Stock)' },
      { id: 'reports-vehicle', name: 'Vehicle costs per fleet no. / plate (Epicor CSV + Fleet.csv, needs DC Files\\CSV on their PC)' },
      { id: 'reports-status', name: 'PO status by site / vendor / PO (phone Reports tab) + PO statement of account (Reports bot, Epicor CSV + invoice records)' }], fixed: 'Each tick is one report in the Reports bot. The bot opens from the assistant, IBA Information and the AI Office command bar when at least one report is ticked.' },
    { id: 'brief', where: 'brief', name: 'Brief sections', data: '', pages: [
      { id: 'brief-invoice', name: 'My invoice and WorkDesk tasks' },
      { id: 'brief-company', name: 'Company invoices: In Process and approvals (Admins)' },
      { id: 'brief-material', name: 'Material transfers and Active Job' }
    ], fixed: 'Brief permissions are separate from search and pages. Each section also needs its matching main-system data access.' },
    { id: 'mobile', where: 'mobile', name: 'Mobile sections', data: '', pages: [
      { id: 'phone-invoice', name: 'Invoice and Direct approvals' },
      { id: 'phone-material', name: 'Material and Inventory' },
      { id: 'phone-manpower', name: 'Manpower and HR approvals' },
      { id: 'phone-reports', name: 'Reports tab (only the reports ticked in Main system > Reports bot)' }
    ], fixed: 'Invoice and Material also require their Main system permissions. An assigned HR approval can appear in Manpower when this mobile section is enabled. Reports tab is off until ticked here.' },
    { id: 'off', where: 'office', name: 'AI Office', data: '', pages: [
      { id: 'office', name: 'Enter the AI Office (PC)' },
      // p611 (martin): Overview = see the whole office; unticked = only their own room (My department). No rule yet = Office setup tick
      { id: 'office-overview', name: 'AI Office: see the whole office (Overview). Unticked = own room only' },
      // p536 (martin): IBA Information searches only what is ticked here
      { id: 'office-info', name: 'IBA Information: Invoice search' },
      { id: 'office-mat', name: 'IBA Information: Material Stock search' }] }
  ];
  var PAGE = {}; APPS.forEach(function (a) { a.pages.forEach(function (p) { p.app = a.id; PAGE[p.id] = p; }); });
  var APP = {}; APPS.forEach(function (a) { APP[a.id] = a; });
  // shell page ids -> our page ids (the three "+" buttons share wd-add-job)
  var SHELL = { 'hr-home': ['hr-new', 'hr-extension', 'hr-contract', 'hr-list', 'hr-schedule', 'hr-emp', 'hr-deployment'], 'wd-add-job': ['wd-add-job', 'wd-newinv', 'wd-newreq'] };

  // ---------------------------------------------------------------- who / rules
  function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) || window.currentApprover || null; } catch (_) { return window.currentApprover || null; } }
  function myKey() { var u = user(), k = u && u.key; if (!k) { try { k = localStorage.getItem('approverKey'); } catch (_) {} } return String(k || '').trim(); }
  function isSuper() {
    try { if (typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin()) return true; } catch (_) {}
    var u = user(); var s = 'Irwin'; try { if (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) s = SUPER_ADMIN_NAME; } catch (_) {}
    return !!(u && norm(u.Name) && norm(u.Name) === norm(s));
  }
  function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : (window.firebase && firebase.apps && firebase.apps.length ? firebase.database() : null); } catch (_) { return null; } }

  var rules = null, loaded = false, waiters = [];
  try { rules = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (_) { rules = null; }
  function settle() { loaded = true; var w = waiters; waiters = []; w.forEach(function (f) { try { f(); } catch (_) {} }); }
  function setRules(v) {
    rules = v || {};
    try { localStorage.setItem(CACHE, JSON.stringify(rules)); } catch (_) {}
    if (!loaded) settle();
    apply();
    try { window.dispatchEvent(new CustomEvent('iba:page-access')); } catch (_) {}
  }
  var reading = false;
  function load() {
    if (reading) return; var d = mainDb(); if (!d) { setTimeout(load, 400); return; }
    reading = true;
    // read once (tiny); a Super Admin edit updates the cache right away for him, others get it at next sign-in
    d.ref(PATH).once('value').then(function (s) { setRules(s.val()); }, function (e) { console.warn('[page access] not read', e); if (!loaded) settle(); });
    setTimeout(function () { if (!loaded) settle(); }, 4000); // never hold the app longer than 4 s
  }
  function whenReady() { return loaded ? Promise.resolve() : new Promise(function (r) { waiters.push(r); load(); }); }

  // the rule for me: my own rule, else my position's rule, else null (= as before)
  function ruleFor(key, position) {
    if (!rules) return null;
    var p = rules.ppl && key && rules.ppl[key];
    if (p && p.p) return p;
    var q = rules.pos && position && rules.pos[norm(position).replace(/[.#$\/\[\]]/g, '_')];
    return (q && q.p) ? q : null;
  }
  function myRule() { if (isSuper()) return null; var u = user(); if (!u) return null; return ruleFor(myKey(), u.Position); }
  // true / false when a rule decides, null = no rule (as before)
  var HR_NEW_PAGES = ['hr-extension', 'hr-contract', 'hr-deployment'];
  var PHONE_PAGES = ['phone-invoice', 'phone-material', 'phone-manpower', 'phone-reports'];
  function mobileValue(p, id) {
    if (p[id] === 0 || p[id] === false) return false;
    if (id === 'phone-reports') return !!p[id]; // p701: only an explicit tick (built for the Managing Director)
    if (id === 'phone-manpower') return true;
    if (id === 'phone-material') return APP.inv.pages.some(function (page) { return !!p[page.id]; });
    return APP.im.pages.some(function (page) { return !!p[page.id]; }) ||
      ['wd-newinv', 'wd-direct', 'wd-direct-appr'].some(function (page) { return !!p[page]; });
  }
  function mobile(id) {
    if (isSuper()) return true;
    var rule = myRule();
    return rule ? mobileValue(rule.p, id) : null;
  }
  function pageValue(pages, id, position) {
    if (Object.prototype.hasOwnProperty.call(pages, id)) return !!pages[id];
    if (id === 'hr-extension' || id === 'hr-contract') return !!pages['hr-new'];
    if (id === 'hr-deployment') return !!pages['hr-emp'] || !!window.ibaHr?.isApproverPosition(position);
    return false;
  }
  function can(id) {
    if (isSuper()) return true;
    var r = myRule(); if (!r) return id === 'office' || id === 'office-overview' ? false : null;
    return pageValue(r.p, id, user()?.Position);
  }
  function appOn(appId) {
    var a = APP[appId]; if (!a) return null;
    var r = myRule(); if (!r) return isSuper() ? true : null;
    return a.pages.some(function (p) { return can(p.id) === true; });
  }
  // data guard: 'invoice' (WorkDesk + Invoice Management), 'material' (Inventory). false = never read it.
  function data(kind) {
    if (isSuper()) return true;
    var r = myRule(); if (!r) return null;
    if (kind === 'invoice' && payOk()) return true; // Payments (fixed for Accounts / Finance) needs the invoice data
    return APPS.some(function (a) { return a.data === kind && a.pages.some(function (p) { return !!r.p[p.id]; }); });
  }
  function payOk() { try { return typeof canCurrentUserAccessPayments === 'function' && !!canCurrentUserAccessPayments(); } catch (_) { return false; } }
  function shellOk(pageId) {
    if (pageId === "hr-home" && window.ibaHr && (window.ibaHr.canList() || window.ibaHr.canSchedule() || window.ibaHr.canDeploymentReport())) return true;
    var ids = SHELL[pageId] || [pageId];
    var known = ids.filter(function (i) { return PAGE[i]; });
    if (!known.length) return true;               // a page this window does not list (Settings, Help ...) stays open
    return known.some(function (i) { return can(i) !== false; });
  }

  // ---------------------------------------------------------------- the menu
  function css() {
    if ($('iba-pa-css')) return;
    var r = 'html body .iba-pa-off{display:none!important}';
    var st = document.createElement('style'); st.id = 'iba-pa-css';
    st.textContent = r + '@layer iba-ui{' + r + '}' +
      '.iba-pa{display:grid;grid-template-columns:240px minmax(0,1fr) 300px;min-height:0;flex:1;height:100%}' +
      'html body #iba-esn .iba-esn-box.iba-pa-box{width:min(1180px,100%);height:min(720px,calc(100vh - 36px))}' +
      'html body #iba-esn .iba-pa-box .iba-esn-body{padding:0;display:flex}' +
      '.iba-pa>div{padding:12px;overflow:auto;min-height:0}.iba-pa>div+div{border-left:1px solid rgba(255,255,255,.1)}' +
      '.iba-pa-t{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#9fb0ba;font-weight:800;margin:6px 4px 6px}' +
      '.iba-pa-w{all:unset;box-sizing:border-box;display:flex;justify-content:space-between;gap:6px;width:100%;padding:7px 10px;border-radius:9px;cursor:pointer;font-size:13.5px}' +
      '.iba-pa-w:hover{background:rgba(255,255,255,.06)}.iba-pa-w.on{background:rgba(63,184,200,.16);outline:1px solid rgba(63,184,200,.7)}' +
      '.iba-pa-w small{color:#9fb0ba}.iba-pa-w em{font-style:normal;font-size:11px;color:#F7A531}' +
      '.iba-pa-add{box-sizing:border-box;width:100%;height:34px;border-radius:9px;border:1px dashed rgba(255,255,255,.3);background:transparent;color:inherit;padding:0 10px;font:inherit;margin-top:4px}' +
      '.iba-pa-tabs{display:flex;gap:6px;margin-bottom:10px;align-items:center}.iba-pa-tabs button{all:unset;cursor:pointer;padding:7px 13px;border-radius:9px;border:1px solid rgba(255,255,255,.14);font-weight:700;font-size:13px}' +
      '.iba-pa-tabs button.on{background:#3FB8C8;border-color:#3FB8C8;color:#06262b}.iba-pa-tabs span{flex:1}' +
      '.iba-pa-tabs .iba-pa-reset{border-color:rgba(247,165,49,.6);color:#F7A531}' +
      '.iba-pa-app{border:1px solid rgba(255,255,255,.1);border-radius:12px;margin-bottom:10px;overflow:hidden}' +
      '.iba-pa-ah{display:flex;align-items:center;gap:10px;padding:9px 12px;background:rgba(255,255,255,.04)}.iba-pa-ah b{flex:1}.iba-pa-ah em{font-style:normal;color:#9fb0ba;font-size:12px}' +
      '.iba-pa-pg{display:grid;grid-template-columns:1fr 1fr;gap:2px 10px;padding:8px 12px 10px 38px}.iba-pa-pg.off{opacity:.4}' +
      '.iba-pa label{display:flex;align-items:center;gap:8px;padding:3px 0;cursor:pointer;color:#e8eef2!important;font-size:13.5px;font-weight:500}' +
      '.iba-pa input[type=checkbox]{accent-color:#3FB8C8;width:16px;height:16px;margin:0}' +
      '.iba-pa-fix{font-size:12px;color:#9fb0ba;padding:0 12px 10px 38px}' +
      '.iba-pa-note{font-size:12.5px;color:#b9c6cd;padding:8px 10px;border-radius:9px;background:rgba(255,255,255,.04);margin-bottom:10px}' +
      '.iba-pa-note.today{background:rgba(247,165,49,.1);border:1px solid rgba(247,165,49,.4);color:#ffd9a3}' +
      '.iba-pa-c{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:10px 12px;margin-bottom:10px}' +
      '.iba-pa-c h4{margin:0 0 6px;font-size:13px}.iba-pa-c ul{margin:0;padding-left:18px;font-size:13px;color:#d4dde2}' +
      '.iba-pa-dl{display:flex;justify-content:space-between;font-size:13px;padding:3px 0}.iba-pa-dl i{font-style:normal}.iba-pa-dl .no{color:#7fe3a8}.iba-pa-dl .yes{color:#ffd59a}' +
      '@media (max-width:900px){.iba-pa{grid-template-columns:1fr}.iba-pa>div+div{border-left:0;border-top:1px solid rgba(255,255,255,.1)}}';
    document.head.appendChild(st);
  }
  function off(el, yes) {
    if (!el) return;
    var li = el.closest('li') || el;
    li.classList.toggle('iba-pa-off', !!yes);
  }
  function apply() {
    css();
    var signed = !!user();
    APPS.forEach(function (a) {
      if (a.where !== 'main') return;
      a.pages.forEach(function (p) {
        if (!p.sel) return;
        var no = signed && can(p.id) === false;
        document.querySelectorAll(p.sel).forEach(function (el) { off(el, no); });
      });
    });
    // a group whose pages are all hidden is hidden too (Invoice Management has Entry / Finance branches)
    var groups = Array.prototype.slice.call(document.querySelectorAll('#iba-app-shell .iba-nav-list .iba-nav-group')).reverse();
    groups.forEach(function (g) {
      var sub = g.querySelector(':scope > .iba-nav-sub'); if (!sub) return;
      var items = Array.prototype.slice.call(sub.children);
      g.classList.toggle('iba-pa-off', items.length > 0 && items.every(function (li) { return li.classList.contains('iba-pa-off'); }));
    });
    // dashboard "SYSTEM" shortcuts + the old welcome buttons
    [['wd', 'workdesk-button'], ['inv', 'inventory-button'], ['im', 'invoice-mgmt-button']].forEach(function (x) {
      var no = signed && appOn(x[0]) === false;
      document.querySelectorAll('[data-iba-dash-park][data-iba-sys="' + x[0] + '"]').forEach(function (el) { el.classList.toggle('iba-pa-off', no); });
      var w = $(x[1]); if (w) w.classList.toggle('iba-pa-off', no);
    });
    paintCard();
  }

  // ---------------------------------------------------------------- page guard + landing
  function firstOpen() {
    var order = ['dashboard', 'wd-active-task', 'wd-job-records', 'wd-add-job', 'inv-active-job', 'inv-request-review', 'inv-material-stock', 'inv-work-history',
      'im-reporting', 'im-invoice-entry', 'im-summary-note', 'im-payments', 'im-batch-entry', 'im-po-closeout', 'epicore'];
    for (var i = 0; i < order.length; i++) if (PAGE[order[i]] && can(order[i]) !== false) return order[i];
    if (payOk()) return 'im-payments';
    return '';
  }
  var landedFor = '';
  function landElsewhere() {
    // nothing in the main system for this person: AI Office (PC), else his HR list, else a short note
    if (landedFor === myKey()) return; landedFor = myKey();
    var tries = 0;
    (function go() {
      var mobile = false; try { mobile = !!(window.ibaOfficeMobileDevice && window.ibaOfficeMobileDevice()); } catch (_) {}
      if (!mobile && can('office') !== false && typeof window.ibaOfficeOpen === 'function' && window.ibaOfficeGuest && (isSuper() || window.ibaOfficeGuest())) { try { window.ibaOfficeOpen(); } catch (_) {} return; }
      if (window.ibaHr?.canList()) { try { window.ibaHr.openList(); } catch (_) {} return; }
      if (window.ibaHr?.canSchedule()) { try { window.ibaHr.openSchedule(); } catch (_) {} return; }
      if (++tries < 8) { setTimeout(go, 700); return; }
      try { (window.ibaToast || alert)('Your account has no pages yet. Please ask the Super Admin for Page access.'); } catch (_) {}
    })();
  }
  function wrapShell() {
    var orig = window.ibaOpenShellPage;
    if (typeof orig !== 'function' || orig.__ibaPa) return !!(orig && orig.__ibaPa);
    var w = function (page) {
      if (page === 'dashboard' && user() && !isSuper() && can('hr-new') === true) return orig.call(this, 'hr-home');
      if (user() && !shellOk(page)) {
        var alt = firstOpen();
        if (alt && alt !== page) return orig.apply(this, [alt].concat(Array.prototype.slice.call(arguments, 1)));
        if (APP.hr.pages.some(function (p) { return can(p.id) === true; })) return orig.call(this, 'hr-home');
        landElsewhere();
        return Promise.resolve(false);
      }
      return orig.apply(this, arguments);
    };
    w.__ibaPa = true;
    window.ibaOpenShellPage = w;
    return true;
  }
  (function keepWrapped() { if (!wrapShell()) setTimeout(keepWrapped, 300); })();
  // clicks on a hidden page's button (e.g. from a shortcut) are stopped too
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('#iba-app-shell [data-iba-nav]');
    if (!b || !user()) return;
    var id = b.hasAttribute('data-iba-newinv') ? 'wd-newinv' : b.hasAttribute('data-iba-newreq') ? 'wd-newreq' : b.getAttribute('data-iba-nav');
    if (PAGE[id] && can(id) === false) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // ---------------------------------------------------------------- Settings card + window (Super Admin)
  function approvers() {
    var m = {}; try { if (typeof ibaApproverMap === 'function') m = ibaApproverMap() || {}; } catch (_) {}
    return Object.keys(m).map(function (k) { return { key: k, name: String(m[k].Name || '').trim(), position: String(m[k].Position || '').trim(), site: String(m[k].Site || '').trim() }; })
      .filter(function (p) { return p.name; });
  }
  function posKey(pos) { return norm(pos).replace(/[.#$\/\[\]]/g, '_'); }
  // "as before" = every main-system page except HR (HR and the AI Office were never for everyone)
  function allPages() { var o = {}; Object.keys(PAGE).forEach(function (k) { var a = PAGE[k].app; if (a !== 'hr' && a !== 'off' && a !== 'mobile') o[k] = 1; }); return o; }
  function paintHrPermissions(sec) {
    var guide = $('iba-hr-access-guide'), hr = window.ibaHr;
    if (!user() || !(isSuper() || hr?.canList() || hr?.canSchedule() || hr?.canEmp() || hr?.canDeploymentReport() ||
      hr?.canUseHrForm?.('extension') || hr?.canUseHrForm?.('contract') || hr?.canEnter())) {
      guide?.remove();
      return;
    }
    if (guide) return;
    guide = document.createElement('details');
    guide.id = 'iba-hr-access-guide';
    guide.className = 'settings-card';
    guide.innerHTML = '<summary><b>ⓘ HR roles and permissions</b></summary>' +
      '<p><strong>Super Admin</strong> can review live HR records, run clearly marked tests with one self-approval, and delete eligible test or unsigned requests. Live request editing and approvals stay with HR and assigned approvers. Employee edits are limited to their test profiles and codes 00117 and 00131.</p>' +
      '<p><strong>Approvers</strong> can approve or reject requests assigned to them. Page access can give them HR Requests, Schedule, and Manpower by Site. The assigned COO can mark the Managing Director signature as not required.</p>' +
      '<p><strong>HR / HR Specialist</strong> can use the request forms, manage live assignments, and maintain employee records according to the permissions granted in Page access. The request shows who created it, and schedule changes record who made them.</p>' +
      '<p>These controls apply inside the IBA app. Firebase database rules are separate.</p>';
    sec.appendChild(guide);
  }
  function paintCard() {
    var sec = $('settings-form') || $('wd-settings'); if (!sec) return;
    paintHrPermissions(sec);
    var card = $('iba-pa-settings-card');
    if (!isSuper()) { if (card) card.remove(); return; }
    if (!card) {
      card = document.createElement('div'); card.id = 'iba-pa-settings-card'; card.className = 'settings-card';
      card.innerHTML = '<div class="settings-card-header"><div class="settings-card-icon"><i class="fa-solid fa-lock"></i></div><div>' +
        '<h2>Page access</h2><p>Super Admin only. Tick the pages each position or person can open in the main system and the AI Office. What is not ticked is never shown and never downloaded. Approvals come from the Position.</p></div></div>' +
        '<p class="iba-pa-card-sum">…</p><div class="settings-action-row"><button class="primary-btn" type="button" data-pa-open><i class="fa-solid fa-lock"></i> Open page access</button></div>';
      var after = $('iba-sa-settings-card');
      if (after && after.parentElement) after.insertAdjacentElement('afterend', card); else sec.appendChild(card);
      card.addEventListener('click', function (e) { if (e.target.closest('[data-pa-open]')) { e.preventDefault(); open(); } });
    }
    var np = Object.keys((rules && rules.pos) || {}).length, nm = Object.keys((rules && rules.ppl) || {}).length;
    var sum = card.querySelector('.iba-pa-card-sum');
    if (sum) sum.innerHTML = (np || nm) ? '<b>' + np + '</b> position' + (np === 1 ? '' : 's') + ' and <b>' + nm + '</b> person' + (nm === 1 ? '' : 's') + ' have their own pages. Everyone else sees the app as before.' : 'Nobody has a rule yet: everyone sees the app as before.';
  }

  function open() {
    if (!isSuper()) { alert('Page access is for the Super Admin only.'); return; }
    var f = window.ibaEsnFlow; if (!f || !f.openWin) { alert('Page access could not open (page not ready). Please try again.'); return; }
    css();
    var ppl = approvers();
    var posCount = {}, posName = {};
    ppl.forEach(function (p) { if (!p.position) return; var k = posKey(p.position); posCount[k] = (posCount[k] || 0) + 1; posName[k] = posName[k] || p.position; });
    var draft = JSON.parse(JSON.stringify(rules || {})); draft.pos = draft.pos || {}; draft.ppl = draft.ppl || {};
    var savedDraft = JSON.stringify({ pos: draft.pos, ppl: draft.ppl });
    Object.keys(draft.pos).forEach(function (k) { if (!posName[k]) posName[k] = draft.pos[k].name || k; });
    var positions = Object.keys(posName).sort(function (a, b) { return posName[a].localeCompare(posName[b]); });
    var cur = positions.length ? { t: 'pos', k: positions[0] } : null, tab = 'main';
    var W = f.openWin('Page access', 'fa-lock',
      '<div class="iba-pa"><div data-pa-who></div><div data-pa-tree></div><div data-pa-side></div></div>' +
      '<datalist id="iba-pa-names">' + ppl.map(function (p) { return '<option value="' + esc(p.name + ' - ' + (p.position || '')) + '"></option>'; }).join('') + '</datalist>',
      '<span class="iba-esn-err" style="flex:1"></span><button type="button" class="secondary-btn" data-esn-x>Cancel</button>' +
      '<button type="button" class="primary-btn" data-pa-save><i class="fa-solid fa-floppy-disk"></i> Save</button>', true);
    W.w.querySelector('.iba-esn-box').classList.add('iba-pa-box');
    var Wh = W.w.querySelector('[data-pa-who]'), Tr = W.w.querySelector('[data-pa-tree]'), Sd = W.w.querySelector('[data-pa-side]');
    function slot() { if (!cur) return null; return cur.t === 'pos' ? draft.pos[cur.k] : draft.ppl[cur.k]; }
    function label() { if (!cur) return ''; return cur.t === 'pos' ? posName[cur.k] : (draft.ppl[cur.k]?.name || ppl.find(function (person) { return person.key === cur.k; })?.name || cur.k); }
    // what this one sees now: own rule, else (for a person) his position's rule, else everything (as before)
    function effective() {
      var s = slot(); if (s && s.p) return { p: s.p, from: 'own' };
      if (cur && cur.t === 'ppl') { var who = ppl.find(function (p) { return p.key === cur.k; }); var q = who && draft.pos[posKey(who.position)]; if (q && q.p) return { p: q.p, from: 'position' }; }
      return { p: allPages(), from: 'today' };
    }
    function drawWho() {
      var h = '<div class="iba-pa-t">Positions</div>';
      positions.forEach(function (k) {
        var mark = draft.pos[k] && !posCount[k] ? '<em style="color:#E5675C">nobody</em>' : draft.pos[k] ? '<em>own pages</em>' : '<small>' + (posCount[k] || 0) + '</small>'; // p536: a saved rule for a position no one has any more (e.g. Logistic after renaming to Logistics)
        h += '<button type="button" class="iba-pa-w' + (cur && cur.t === 'pos' && cur.k === k ? ' on' : '') + '" data-pa-pos="' + esc(k) + '"><span>' + esc(posName[k]) + '</span>' + mark + '</button>';
      });
      h += '<div class="iba-pa-t" style="margin-top:14px">One person</div>';
      Object.keys(draft.ppl).forEach(function (k) {
        h += '<button type="button" class="iba-pa-w' + (cur && cur.t === 'ppl' && cur.k === k ? ' on' : '') + '" data-pa-ppl="' + esc(k) + '"><span>' + esc(draft.ppl[k].name || k) + '</span><em>own pages</em></button>';
      });
      if (cur?.t === 'ppl' && !draft.ppl[cur.k]) {
        h += '<button type="button" class="iba-pa-w on" data-pa-ppl="' + esc(cur.k) + '"><span>' + esc(label()) + '</span></button>';
      }
      h += '<input class="iba-pa-add" list="iba-pa-names" placeholder="Add a person…" data-pa-find>';
      Wh.innerHTML = h;
    }
    function drawTree() {
      if (!cur) { Tr.innerHTML = '<p>No positions found yet. Wait a moment and open again.</p>'; return; }
      var e = effective();
      var position = cur.t === 'pos' ? posName[cur.k] : ppl.find(function (person) { return person.key === cur.k; })?.position;
      e = { ...e, p: { ...e.p } };
      HR_NEW_PAGES.forEach(function (id) { e.p[id] = pageValue(e.p, id, position); });
      PHONE_PAGES.forEach(function (id) { e.p[id] = mobileValue(e.p, id); });
      var note = e.from === 'today' ? '<div class="iba-pa-note today"><b>' + esc(label()) + '</b> has no rule yet: sees the app as before. Change a tick to give ' + (cur.t === 'pos' ? 'this position' : 'this person') + ' own pages.</div>'
        : e.from === 'position' ? '<div class="iba-pa-note">Uses the pages of the position. Change a tick to give this person his own pages.</div>'
        : '<div class="iba-pa-note">Own pages. Only what is ticked shows and is downloaded.</div>';
      var h = '<div class="iba-pa-tabs"><button type="button" data-pa-tab="main" class="' + (tab === 'main' ? 'on' : '') + '">Main system</button>' +
        '<button type="button" data-pa-tab="office" class="' + (tab === 'office' ? 'on' : '') + '">AI Office</button>' +
        '<button type="button" data-pa-tab="brief" class="' + (tab === 'brief' ? 'on' : '') + '">Brief</button>' +
        '<button type="button" data-pa-tab="mobile" class="' + (tab === 'mobile' ? 'on' : '') + '">Mobile</button>' +
        '<button type="button" data-pa-tab="operations" class="' + (tab === 'operations' ? 'on' : '') + '">Tool permissions</button><span></span>' +
        (e.from === 'own' ? '<button type="button" class="iba-pa-reset" data-pa-reset>' + (cur.t === 'pos' ? 'Back to as before' : 'Back to position') + '</button>' : '') + '</div>' + note;
      APPS.forEach(function (a) {
        if (a.where !== tab) return;
        var n = a.pages.filter(function (p) { return e.p[p.id]; }).length;
        h += '<div class="iba-pa-app"><div class="iba-pa-ah"><input type="checkbox" data-pa-app="' + a.id + '"' + (n ? ' checked' : '') + '><b>' + esc(a.name) + '</b><em>' + (n ? n + ' of ' + a.pages.length + ' pages' : 'hidden') + '</em></div>' +
          '<div class="iba-pa-pg' + (n ? '' : ' off') + '">' + a.pages.map(function (p) { return '<label><input type="checkbox" data-pa-pg="' + p.id + '"' + (e.p[p.id] ? ' checked' : '') + '>' + esc(p.name) + '</label>'; }).join('') + '</div>' +
          (a.fixed ? '<div class="iba-pa-fix">' + esc(a.fixed) + '</div>' : '') + '</div>';
      });
      if (tab === 'office') h += '<div class="iba-pa-note">Page access controls Office entry and Overview. Room assignments are managed in Office Setup.</div>' +
        '<div class="settings-action-row"><button type="button" class="secondary-btn" data-pa-info-all>Manage IBA Information — All sites</button></div>';
      if (tab === 'operations') h += '<div class="iba-pa-note">These permissions are assigned to named people. Each list saves independently.</div>' +
        '<div class="iba-pa-app"><div class="iba-pa-ah"><b>Material Stock</b></div><div class="settings-action-row">' +
        '<button type="button" class="secondary-btn" data-pa-operation="inventory">Choose Material Stock tools</button></div></div>' +
        '<div class="iba-pa-app"><div class="iba-pa-ah"><b>ESN Printing</b></div><div class="settings-action-row">' +
        '<button type="button" class="secondary-btn" data-pa-operation="esn">Who can print ESN</button></div></div>' +
        '<div class="iba-pa-app"><div class="iba-pa-ah"><b>LPO Emails</b></div><div class="settings-action-row">' +
        '<button type="button" class="secondary-btn" data-pa-operation="lpo">Who can send LPO emails</button>' +
        '<button type="button" class="secondary-btn" data-pa-operation="lpo-mail">Open LPO emails</button></div></div>';
      Tr.innerHTML = h;
    }
    function drawSide() {
      if (!cur) { Sd.innerHTML = ''; return; }
      var e = effective(), on = function (aid) { return APP[aid].pages.some(function (p) { return e.p[p.id]; }); };
      var menu = APPS.filter(function (a) { return a.id !== 'brief' && on(a.id); }).map(function (a) { return '<li><b>' + esc(a.name) + '</b>: ' + a.pages.filter(function (p) { return e.p[p.id]; }).map(function (p) { return esc(p.name); }).join(', ') + '</li>'; }).join('') || '<li>Nothing</li>';
      var inv = on('wd') || on('im'), mat = on('inv');
      var dl = [['Jobs and invoices', inv ? 'yes' : 'never'], ['Material (Inventory)', mat ? 'yes' : 'never'], ['HR requests', on('hr') ? 'yes' : 'only waiting for him']];
      Sd.innerHTML = '<div class="iba-pa-t">What ' + esc(label()) + ' gets</div>' +
        '<div class="iba-pa-c"><h4>Menu</h4><ul>' + menu + '</ul></div>' +
        '<div class="iba-pa-c"><h4>Approvals (automatic, from the Position)</h4><ul><li>HR transfers waiting for his signature</li><li>Direct approval sent to him</li><li>Invoice and job approvals need <b>Active Task</b> ticked</li></ul></div>' +
        '<div class="iba-pa-c"><h4>Downloads</h4>' + dl.map(function (x) { return '<div class="iba-pa-dl"><span>' + x[0] + '</span><i class="' + (x[1] === 'never' ? 'no' : 'yes') + '">' + x[1] + '</i></div>'; }).join('') + '</div>';
    }
    function all() { drawWho(); drawTree(); drawSide(); }
    function own() { // make sure the current one has its own pages (starting from what it sees now)
      var s = slot(); if (s && s.p) return s;
      var e = effective(); var n = { name: label(), p: JSON.parse(JSON.stringify(e.p)) };
      if (cur.t === 'pos') draft.pos[cur.k] = n; else draft.ppl[cur.k] = n;
      return n;
    }
    W.w.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t.closest('[data-pa-info-all]')) { window.ibaInformationAccess?.openSettings(); return; }
      var operation = t.closest('[data-pa-operation]')?.dataset.paOperation;
      if (operation) {
        var handler = { inventory: window.ibaInvPerm?.open, esn: window.ibaEsnFlow?.openSettings,
          lpo: window.ibaLpoMail?.openSettings, 'lpo-mail': window.ibaLpoMail?.open }[operation];
        if (!handler) { W.err('This tool has not loaded. Try again.'); return; }
        if (JSON.stringify({ pos: draft.pos, ppl: draft.ppl }) !== savedDraft) {
          W.err('Save your Page access changes before opening another permission list.');
          return;
        }
        W.close();
        Promise.resolve().then(function () {
          return operation === 'inventory' ? handler(cur?.t === 'ppl' ? cur.k : undefined) : handler();
        }).catch(function () {
          (window.ibaToast || alert)('Could not open this permissions list.');
        });
        return;
      }
      var b = t.closest('[data-pa-pos]'); if (b) { cur = { t: 'pos', k: b.getAttribute('data-pa-pos') }; all(); return; }
      b = t.closest('[data-pa-ppl]'); if (b) { cur = { t: 'ppl', k: b.getAttribute('data-pa-ppl') }; all(); return; }
      b = t.closest('[data-pa-tab]'); if (b) { tab = b.getAttribute('data-pa-tab'); drawTree(); return; }
      if (t.closest('[data-pa-reset]')) { if (cur.t === 'pos') delete draft.pos[cur.k]; else delete draft.ppl[cur.k]; all(); return; }
      if (t.closest('[data-pa-save]')) { save(); }
    });
    W.w.addEventListener('change', function (ev) {
      var t = ev.target;
      if (t.matches('[data-pa-find]')) {
        var v = norm(t.value), who = ppl.find(function (p) { return norm(p.name + ' - ' + (p.position || '')) === v || norm(p.name) === v; });
        if (!who) { W.err('Pick a name from the list.'); return; }
        W.err(''); cur = { t: 'ppl', k: who.key };
        all(); return;
      }
      if (t.matches('[data-pa-app]')) { var s = own(), a = APP[t.getAttribute('data-pa-app')]; a.pages.forEach(function (p) { if (t.checked) s.p[p.id] = 1; else if (HR_NEW_PAGES.includes(p.id) || PHONE_PAGES.includes(p.id) || p.id === 'office-overview') s.p[p.id] = 0; else delete s.p[p.id]; }); all(); return; }
      if (t.matches('[data-pa-pg]')) { var s2 = own(), id = t.getAttribute('data-pa-pg'); if (t.checked) s2.p[id] = 1; else if (HR_NEW_PAGES.includes(id) || PHONE_PAGES.includes(id) || id === 'office-overview') s2.p[id] = 0; else delete s2.p[id]; all(); return; }
    });
    function save() {
      var d = mainDb(); if (!d) { W.err('Not connected. Try again.'); return; }
      // Firebase drops empty objects: keep a marker so "nothing ticked" stays a rule
      ['pos', 'ppl'].forEach(function (g) { Object.keys(draft[g]).forEach(function (k) { var r = draft[g][k]; if (!r.p || !Object.keys(r.p).length) r.p = { _none: 1 }; }); });
      var out = { pos: draft.pos, ppl: draft.ppl, by: (user() && user().Name) || '', at: Date.now() };
      W.err('Saving…');
      d.ref(PATH).set(out).then(function () { setRules(out); W.close(); try { (window.ibaToast || alert)('Page access saved. People get it at their next sign-in or refresh.'); } catch (_) {} },
        function (e) { W.err('Not saved: ' + (e && e.message || e)); });
    }
    all();
  }

  // ---------------------------------------------------------------- start
  function boot() {
    load(); apply();
    var list = document.querySelector('#iba-app-shell .iba-nav-list');
    if (list) { var t = 0; new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = 0; apply(); }, 250); }).observe(list, { childList: true, subtree: true }); }
    // settings card + re-apply after sign-in (the user is known only then)
    var seen = '';
    setInterval(function () { var k = user() ? myKey() : ''; if (k !== seen) { seen = k; apply(); } }, 1000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.ibaPageAccess = { VERSION: '18.0.0-p647', PATH: PATH, APPS: APPS, can: can, app: appOn, data: data, mobile: mobile, shellOk: shellOk, ready: function () { return loaded; }, whenReady: whenReady, open: open, apply: apply, firstOpen: firstOpen, rules: function () { return rules; } };
})();
