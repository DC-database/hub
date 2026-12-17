/* js/iba-office-boot.js — 18.0.0 patch 132: "Office" menu button for the Super Admin only.
   Tiny: every 2 s it checks if the signed-in user is the Super Admin and shows/hides the button.
   The office itself (js/iba-office.js + css/iba-office.css) is downloaded only on the first click,
   so nothing of the office runs for anyone else. Open from the console: window.ibaOfficeOpen()
   18.0.0 patch 172 (martin): the Super Admin can also turn the office on for chosen people / positions in
   Skill access ("IBA Office" row, system_settings/skill_access/iba_office, same window as the skills).
   Those people get a GUEST office: their own tasks only (Active Task + Active Job, already loaded),
   the buttons they already have, search and chat. No bots, no setup, no extra Firebase reads. */
(function () {
    'use strict';
    var V = '18.0.0-p574', hudV = '18.0.0-p605', layoutV = V + '-office-copy', realV = '18.0.0-p598-office-copy', loading = null;
    window.ibaSkillAccessExtra = (window.ibaSkillAccessExtra || []).concat([{ id: 'iba_office', name: 'IBA Office (guest)', group: 'Office',
        desc: 'Who sees the Office menu. They get their own desk only: their tasks and transfers, the buttons they already have, INV / SRV in the side panel. No bots.', built: 'Only the Super Admin' },
        // p176: who may type "PO report N" / "Vendor report X" in the office (no rule = CEO, COO, Managing Director, Finance by Position)
        { id: 'office_report', name: 'Office: PO / Vendor report', group: 'Office',
        desc: 'PO and vendor reports inside the office (A4, history, totals). Each report reads only the POs asked for. Also shows the Reports button in the office dock.', built: 'Super Admin, CEO, COO, Managing Director, Finance' }]);
    function isSuper() {
        try { if (window.ibaTestAs) return false; return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; }
    }
    // p172: Super Admin = full office; a person ticked in Skill access "IBA Office" = guest office
    function isGuest() {
        // p524 (martin): HR staff (Skill access "HR schedule") get the guest office too: they land in it on sign-in
        try { if (isSuper()) return false; var P = window.ibaPageAccess, pc = P && P.can ? P.can('office') : null; if (pc !== null) return pc; var a = window.ibaSkillAccess; return !!(a && a.decide && (a.decide('iba_office') === true)); } catch (_) { return false; }
    }
    // p488 (martin): phone / tablet = no AI Office for anyone except the Super Admin, even people ticked in Skill access.
    // Desktop keeps the guest office for the people he allowed.
    function mobileDevice() {
        try {
            if (/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || '')) return true;
            if (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent || '')) return true; // iPad in desktop mode
            return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
        } catch (_) { return false; }
    }
    window.ibaOfficeMobileDevice = mobileDevice;
    function allowed() { return isSuper() || (isGuest() && !mobileDevice()); }
    window.ibaOfficeGuest = isGuest;
    function script(src) {
        return new Promise(function (ok, no) {
            var s = document.createElement('script');
            s.src = src; s.onload = ok; s.onerror = function () { no(new Error('Could not load ' + src)); };
            document.head.appendChild(s);
        });
    }
    var coreLoading = null;
    function loadCore() {
        if (!coreLoading) coreLoading = Promise.resolve()
            .then(function () {
                if (window.ibaOffice?.ready) return;
                return script('js/iba-office-layout.js?t=' + Date.now()).catch(function () { window.IBA_OFFICE_LAYOUT ||= null; })
                    .then(function () { return script('js/iba-office.js?v=18.0.0-p611-office-copy'); });
            })
            .then(function () { if (!window.ibaOfficePrint) return script('js/iba-office-print.js?v=18.0.0-p607'); })
            .catch(function (e) { coreLoading = null; throw e; });
        return coreLoading;
    }
    var visualsLoaded = false;
    function load() {
        if (visualsLoaded) return Promise.resolve();
        if (loading) return loading;
        loading = new Promise(function (res, rej) {
            var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/iba-office.css?v=' + V; document.head.appendChild(l);
            function three() {
                if (window.THREE) return Promise.resolve();
                return import('https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js').then(function (mod) { window.THREE = mod; }).catch(function () {
                    return import('https://unpkg.com/three@0.187.0/build/three.module.js').then(function (mod) { window.THREE = mod; });
                });
            }
            // p161: Irwin's own arrangement from Build mode (js/iba-office-layout.js). Always fetched fresh (no ?v= to bump);
            // when the file is not there the office uses the original plan.
            var hudLoad = null;
            loadCore().then(three)
              .then(function () { // p460 (martin: "on reload it shows the old style first"): the new menu loads right away, next to the 3D files, so it is ready when the office opens
                hudLoad = script('js/iba-office-hud.js?v=' + hudV).catch(function (e) { console.warn('IBA Office: new menu not loaded, old menu kept', e); });
                return script('js/iba-office-3d.js?v=' + V); })
              .then(function () { return script('js/iba-office-real.js?v=' + realV).catch(function (e) { console.warn('IBA Office: realistic office not loaded, classic office only', e); }); }) // p180
              .then(function () { return script('js/iba-office-arcade.js?v=' + V).catch(function () {}); }) // basement basketball physics + scoreboard
              .then(function () { return script('js/iba-office-basement.js?v=' + V).catch(function () {}); }) // Build basement (move / add furniture)
              .then(function () { return script('js/iba-office-homebuild.js?v=' + layoutV).catch(function () {}); }) // p430: Build house (martin's private house)
              .then(function () { return script('js/iba-office-info.js?v=18.0.0-p599'); }) // p163: info robot search window (p181: transfers)
              .then(function () { return hudLoad; }) // p460: started early (see above)
              .then(function () { visualsLoaded = true; res(); }).catch(function (e) { loading = null; rej(e); });
        });
        return loading;
    }
    // p176: My Desk (js/iba-desk.js + css/iba-desk.css) is small and loads without the 3D office (phone opens it first)
    var deskLoading = null;
    function loadDesk() {
        if (window.ibaDesk) return Promise.resolve();
        if (deskLoading) return deskLoading;
        deskLoading = new Promise(function (res, rej) {
            var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'css/iba-desk.css?v=' + V; document.head.appendChild(l);
            var s = document.createElement('script'); s.src = 'js/iba-desk.js?v=' + V; s.onload = res; s.onerror = function () { deskLoading = null; rej(new Error('Could not load My Desk')); }; document.head.appendChild(s);
        });
        return deskLoading;
    }
    function openDesk() { if (!allowed()) return Promise.resolve(); return loadDesk().then(function () { if (window.ibaDesk) window.ibaDesk.open({ inOffice: false }); }); }
    window.ibaDeskOpen = openDesk;
    let openingOffice = false;
    window.ibaOfficeCanOpen = allowed;
    function openOffice() {
        if (!allowed() || openingOffice) return;
        openingOffice = true;
        loadDesk().catch(function () {});
        load().then(function () {
            if (!allowed()) return;
            if (window.ibaDesk) try { window.ibaDesk.close(); } catch (_) {}
            return window.ibaOffice?.open();
        }).catch(function (e) { console.warn('Office: could not load', e); })
          .finally(function () { openingOffice = false; });
    }
    // 18.0.0 patch 576 (martin: "most PCs are slow, keep it on their PC so there is no need to download it"):
    // on a PC, a little after sign-in, the office code and three.js are fetched quietly one by one; the install
    // helper (sw.js) keeps them on this PC, so opening the office later does not wait for the download.
    // Only for people who may open the office, only when sw.js is running, once per page, never on a phone.
    var JSM_ADDONS = ['controls/OrbitControls.js', 'loaders/GLTFLoader.js', 'environments/RoomEnvironment.js', 'geometries/RoundedBoxGeometry.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js',
        'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/GTAOPass.js', 'postprocessing/UnrealBloomPass.js', 'postprocessing/OutputPass.js'];
    function warmList() {
        var three = 'https://cdn.jsdelivr.net/npm/three@0.187.0/';
        return ['js/iba-office.js?v=18.0.0-p611-office-copy', 'js/iba-office-print.js?v=18.0.0-p607', 'css/iba-office.css?v=' + V,
            three + 'build/three.module.js', 'js/iba-office-hud.js?v=' + hudV, 'js/iba-office-3d.js?v=' + V, 'js/iba-office-real.js?v=' + realV,
            'js/iba-office-arcade.js?v=' + V, 'js/iba-office-basement.js?v=' + V, 'js/iba-office-homebuild.js?v=' + layoutV,
            'js/iba-office-info.js?v=18.0.0-p599'].concat(JSM_ADDONS.map(function (p) { return three + 'examples/jsm/' + p; }));
    }
    var warmed = false;
    function warm() {
        if (warmed || loading || visualsLoaded) return;
        try { if (!navigator.serviceWorker || !navigator.serviceWorker.controller || !allowed() || mobileDevice()) return; } catch (_) { return; }
        warmed = true;
        var list = warmList(), i = 0;
        (function next() {
            if (i >= list.length || loading || visualsLoaded) return;
            var url = list[i++];
            fetch(url, { priority: 'low' }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).catch(function () {})
                .then(function () { setTimeout(next, 300); });
        })();
    }
    var warmTimer = setInterval(function () {
        if (warmed) { clearInterval(warmTimer); return; }
        if (!allowed() || mobileDevice()) return;
        clearInterval(warmTimer);
        setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 10000 }); else warm(); }, 15000);
    }, 5000);
    window.ibaOfficeWarm = warm;
    function paint() {
        if (!allowed() && window.ibaOffice) window.ibaOffice.close();
    }
    window.addEventListener('keydown', function (event) {
        if (event.key !== 'F8' || event.ctrlKey || event.altKey || event.shiftKey ||
            event.defaultPrevented || event.metaKey || event.repeat ||
            event.isComposing || !allowed() || openingOffice) return;
        // 18.0.0 patch 258 (martin): F8 again = back to the invoice system (closes the office)
        if (document.getElementById('iba-office')?.matches(':not([hidden])')) {
            var top = document.querySelector('dialog[open]');
            if (top && top.id !== 'iba-office-iris-workspace') return; // a window inside the office is open: leave it alone
            event.preventDefault();
            if (top) top.close();
            if (window.ibaOffice && window.ibaOffice.close) window.ibaOffice.close();
            return;
        }
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        openOffice();
    }, true);
    // 18.0.0 patch 155: "My office" card on the phone Home (Super Admin only). Tap = the same office,
    // zoomed on your room; one finger moves, two fingers pinch to zoom / twist to turn.
    var PHONE_CSS = '#iba-office-phone{display:flex;align-items:center;gap:12px;width:100%;margin:12px 0 0;padding:12px 14px;min-height:64px;' +
        'border-radius:16px;border:1px solid rgba(227,201,138,.55);background:#161B24;color:#EEF2F7;text-align:left;cursor:pointer;font:inherit}' +
        '#iba-office-phone>i:first-child{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:rgba(227,201,138,.14);color:#E3C98A;font-size:18px;flex:none}' +
        '#iba-office-phone span{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1}' +
        '#iba-office-phone b{font-size:15px;color:#E3C98A}#iba-office-phone small{font-size:12px;color:#A9B4C2;line-height:1.35}' +
        '#iba-office-phone em{font-style:normal;color:#EEF2F7;font-weight:700}#iba-office-phone>i:last-child{color:#E3C98A;flex:none}' +
        '#iba-office-phone[disabled]{opacity:.6}';
    function phoneText() {
        try {
            if (!isSuper()) return 'Tap to open your desk: For Approval, For SRV and your other tasks';
            var s = window.ibaOffice && window.ibaOffice.summary ? window.ibaOffice.summary() : null;
            if (!s || !s.at) return 'Tap to open your desk: approvals, tasks, transfers. The office is one tap away';
            var n = function (id) { var c = s.cabs.filter(function (q) { return q.id === id; })[0]; return c ? c.n : 0; };
            var t = new Date(s.at), hh = t.getHours(), mm = ('0' + t.getMinutes()).slice(-2);
            var rina = s.bots.filter(function (b) { return b.name === 'Rina'; })[0];
            return 'Your desk <em>' + n('tray') + '</em> · Ready to Print <em>' + n('rtp') + '</em> · For Approval <em>' + n('me') + '</em><br>' +
                (rina ? 'Rina: ' + String(rina.status || '').replace(/[<>&]/g, '') + ' · ' : '') + 'as of ' + ((hh % 12) || 12) + ':' + mm + (hh < 12 ? ' AM' : ' PM');
        } catch (_) { return 'Tap to open'; }
    }
    function phoneCard() {
        var ph = document.getElementById('iba-phone');
        var card = document.getElementById('iba-office-phone');
        if (!ph || !allowed()) { if (card) card.remove(); return; } // p176: guests too (their My Desk)
        var counts = ph.querySelector('.iba-mh-counts');
        if (!counts) return;
        if (!document.getElementById('iba-office-phone-css')) { var st = document.createElement('style'); st.id = 'iba-office-phone-css'; st.textContent = PHONE_CSS; document.head.appendChild(st); }
        if (!card || card.previousElementSibling !== counts) {
            if (card) card.remove();
            card = document.createElement('button'); card.type = 'button'; card.id = 'iba-office-phone';
            card.innerHTML = '<i class="fa-solid fa-building"></i><span><b>My Desk</b><small></small></span><i class="fa-solid fa-chevron-right"></i>';
            // p176 (martin): the phone opens MY DESK first (no 3D, no office timers); "View the office" on the desk loads the office
            card.addEventListener('click', function () { card.disabled = true; card.querySelector('small').textContent = 'Opening your desk...'; openDesk().catch(function (e) { console.warn('My Desk: could not load', e); }).then(function () { card.disabled = false; card.querySelector('small').innerHTML = phoneText(); }); });
            counts.parentNode.insertBefore(card, counts.nextSibling);
        }
        if (!card.disabled) { var h = phoneText(); if (card.querySelector('small').innerHTML !== h) card.querySelector('small').innerHTML = h; }
    }
    var phoneWatch = null;
    function watchPhone() {
        var ph = document.getElementById('iba-phone'); if (!ph || phoneWatch) return;
        var queued = false;
        phoneWatch = new MutationObserver(function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; phoneCard(); }); });
        phoneWatch.observe(ph, { childList: true, subtree: true });
    }
    window.ibaOfficeOpen = function () { openOffice(); }; // p176: ({ full: true }) from My Desk = the same office
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint); else paint();
    var backgroundAt = 0, backgroundBusy = false;
    // p393 (martin): the bots work only on Irwin's office PC (the primary session) and only in office hours,
    // 8:00 AM - 6:00 PM Qatar, Saturday - Thursday. Home PC, phone and dead hours = no automation at all.
    // One check every 5 minutes (was every minute) to keep the WorkDesk database downloads low.
    function qatarParts() {
        try {
            var p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Qatar', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
            var g = function (t) { var x = p.find(function (q) { return q.type === t; }); return x ? x.value : ''; };
            return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(g('weekday')), min: (+g('hour') % 24) * 60 + (+g('minute')) };
        } catch (_) { var d = new Date(); return { day: d.getDay(), min: d.getHours() * 60 + d.getMinutes() }; }
    }
    // p409 (martin): bot work hours = Sat-Wed 8 AM-6 PM, Thursday 8 AM-2 PM, Friday off. Outside them the bots are at home.
    function officeHours() { var q = qatarParts(); return q.day !== 5 && q.min >= 8 * 60 && q.min < (q.day === 4 ? 14 : 18) * 60; }
    window.ibaOfficeWorkHours = officeHours;
    function officePc() { try { return !!(window.ibaSessionLock && window.ibaSessionLock.isPrimary && window.ibaSessionLock.isPrimary()); } catch (_) { return false; } }
    // p395: and the download fail-safe (js/iba-dl-guard.js) has not paused background reads today
    // p428 (martin): a phone is for walking around the world only: no bots, no automation, no record downloads there
    window.ibaOfficeViewOnly = function () { try { return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820); } catch (_) { return false; } };
    window.ibaOfficeAutomationAllowed = function () { return isSuper() && officePc() && officeHours() && !window.ibaOfficeViewOnly() && (!window.ibaDlMeter || window.ibaDlMeter.backgroundOk()); };
    function runBackground() {
        if (!isSuper() || backgroundBusy || Date.now() < backgroundAt || !window.ibaReceptionBatch) return;
        if (!window.ibaOfficeAutomationAllowed()) return;
        backgroundAt = Date.now() + 300000;
        backgroundBusy = true;
        var tick = function () { return loadCore().then(function () {
            if (window.ibaOfficeAutomationAllowed()) return window.ibaOffice?.backgroundTick?.();
        }); };
        var task = navigator.locks ? navigator.locks.request('iba-invoice-office-automation', { ifAvailable: true },
            function (lock) { if (lock) return tick(); }) : tick();
        task.catch(function (error) { console.warn('Office automation:', error); })
            .finally(function () { backgroundBusy = false; });
    }
    setInterval(function () { paint(); watchPhone(); phoneCard(); runBackground(); }, 2000);
})();

