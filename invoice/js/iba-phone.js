/* ==========================================================================
   js/iba-phone.js — 14.0.0 patch 5
   Phone workspace. On a phone the desktop pages, side menu and dashboard are
   not shown. The phone gets a small workspace of its own:

     Invoice side   : Approve (invoices waiting for you) · Records · Messages · Logout
     Inventory side : Approve (Pending Admin requests)   · Item search · Messages · Logout

   - The header shows the IBA mark, your name and an Invoice | Inventory
     switch with only the sides you use.
   - Invoice decisions use the same routine as the desktop (js/iba-approvals.js).
   - Inventory decisions use the existing transfer engine (handleTransferAction).
   - Chrome's "Desktop site" mode still gets the full desktop.
   ========================================================================== */
(function () {
    'use strict';

    const VERSION = '18.0.0-p489';
    const STALE_MS = 60 * 1000;

    const state = {
        on: false,
        side: '',
        tab: 'approve',
        inv: { list: [], loading: false, loadedAt: 0, error: '' },
        qs: [], // 17.0.5 patch 33: typed-status questions waiting for me (js/iba-1705-reply.js)
        stk: { list: [], loading: false, loadedAt: 0, error: '' },
        recordsReady: false,
        invSeen: false
    };

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------
    function A() { return window.ibaApprovals; }
    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }
    function $(id) { return document.getElementById(id); }
    function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
    function myName() { const u = user(); return String((u && u.Name) || '').trim(); }
    function norm(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' '); }
    function money(v) { return A() ? A().money(v) : String(v || ''); }
    function qtyText(v) {
        const n = parseFloat(v);
        if (!Number.isFinite(n)) return '0';
        return Number.isInteger(n) ? String(n) : n.toLocaleString('en-US', { maximumFractionDigits: 3 });
    }

    // signed in and the desktop pages are showing (not the sign-in screen)
    function signedInView() {
        return document.body.classList.contains('iba-shell-on');
    }

    function isPhone() {
        try {
            if (typeof isMobileViewport === 'function') return !!isMobileViewport();
        } catch (_) {}
        return (window.innerWidth || 0) <= 900;
    }

    function isSuperAdmin() {
        const name = norm((user() || {}).Name);
        let superName = 'irwin';
        try { if (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) superName = norm(SUPER_ADMIN_NAME); } catch (_) {}
        return !!name && name === superName;
    }

    function canRecords() {
        const u = user() || {};
        const role = norm(u.Role);
        let vacation = false;
        try { vacation = typeof isVacationDelegateUser === 'function' && !!isVacationDelegateUser(); } catch (_) {}
        return role === 'admin' || isSuperAdmin() || vacation;
    }

    function myNames() {
        if (A()) return A().myNames();
        return [myName()].filter(Boolean);
    }

    function isMeOrDelegated(name) {
        const n = norm(name);
        if (!n) return false;
        return myNames().some(m => norm(m) === n);
    }

    // Inventory requests are approved by admins (the transfer form only lists
    // admins as Approver), or by someone standing in for an admin on vacation.
    // Others never load the transfer list on the phone.
    function mayApproveInventory() {
        const u = user() || {};
        if (norm(u.Role) === 'admin') return true;
        let data = null;
        try { if (typeof getCachedApproversData === 'function') data = getCachedApproversData(); } catch (_) {}
        if (!data) return false;
        const covered = myNames().map(norm).filter(n => n && n !== norm(u.Name));
        if (!covered.length) return false;
        return Object.values(data).some(a => a && covered.includes(norm(a.Name)) && norm(a.Role) === 'admin');
    }

    // Sides this person uses. Inventory (Item search) is for everyone; the
    // invoice side shows for Records access or when an invoice waits for them.
    function sides() {
        const out = [];
        // Once invoice work showed up in this session the side stays, so it
        // does not vanish right after the last approval.
        if (state.inv.list.length > 0) state.invSeen = true;
        // 17.0.5 patch 117: everyone has the invoice side (Home: my tasks,
        // where is my invoice); Approve / Records tabs only when they apply
        out.push('invoice');
        out.push('inventory');
        return out;
    }

    // ------------------------------------------------------------------
    // Shell
    // ------------------------------------------------------------------
    function build() {
        let root = $('iba-phone');
        if (root) return root;
        root = document.createElement('div');
        root.id = 'iba-phone';
        root.className = 'iba-ph';
        root.innerHTML = `
          <header class="iba-ph-head">
            <div class="iba-ph-brand">
              <span class="iba-ph-mark" aria-hidden="true">IBA</span>
              <div class="iba-ph-who">
                <strong id="iba-ph-name"></strong>
                <small id="iba-ph-pos"></small>
              </div>
              <span class="iba-ph-date" id="iba-ph-date" aria-label="Today"></span>
            </div>
            <button type="button" class="iba-ph-icon iba-ph-ai" id="iba-ph-ai" aria-label="IBA Assistant" title="IBA Assistant" hidden><i class="fa-solid fa-robot"></i></button>
            <button type="button" class="iba-ph-icon iba-ph-sound" id="iba-ph-sound" data-iba-sound-btn aria-label="Sounds"><i class="fa-solid fa-volume-high"></i></button>
            <button type="button" class="iba-ph-icon" id="iba-ph-refresh" aria-label="Refresh"><i class="fa-solid fa-rotate-right"></i></button>
            <button type="button" class="iba-ph-icon" data-iba-view="desktop" aria-label="Desktop view" title="Desktop view (tablet)" hidden><i class="fa-solid fa-desktop"></i></button>
          </header>
          <div class="iba-ph-switch" id="iba-ph-switch" role="tablist" aria-label="Workspace"></div>
          <main class="iba-ph-main" id="iba-ph-main">
            <section class="iba-ph-pane" data-pane="invoice-home"></section>
            <section class="iba-ph-pane" data-pane="invoice-approve"></section>
            <section class="iba-ph-pane" data-pane="invoice-records">
              <form class="iba-ph-search" id="iba-ph-rec-form" autocomplete="off">
                <div class="iba-ph-search-row">
                  <i class="fa-solid fa-magnifying-glass"></i>
                  <input type="search" id="iba-ph-rec-term" placeholder="PO, vendor or invoice no." enterkeyhint="search">
                </div>
                <div class="iba-ph-search-row2">
                  <select id="iba-ph-rec-status" aria-label="Status"><option value="">All statuses</option></select>
                  <button type="submit" class="iba-ph-btn is-primary">Search</button>
                </div>
              </form>
              <div id="iba-ph-rec-host" class="iba-ph-rec-host"></div>
            </section>
            <section class="iba-ph-pane" data-pane="inventory-approve"></section>
            <section class="iba-ph-pane" data-pane="inventory-search"><div id="iba-ph-find-host"></div></section>
          </main>
          <nav class="iba-ph-tabs" id="iba-ph-tabs" aria-label="Phone menu"></nav>
          <div class="iba-ph-sheet hidden" id="iba-ph-sheet" role="dialog" aria-modal="true">
            <div class="iba-ph-sheet-box">
              <div class="iba-ph-sheet-grip"></div>
              <h3 id="iba-ph-sheet-title"></h3>
              <div id="iba-ph-sheet-body" class="iba-ph-sheet-body"></div>
              <textarea id="iba-ph-sheet-note" rows="3"></textarea>
              <div class="iba-ph-sheet-err" id="iba-ph-sheet-err" role="alert"></div>
              <div class="iba-ph-sheet-actions">
                <button type="button" class="iba-ph-btn is-ghost" data-sheet="cancel">Cancel</button>
                <button type="button" class="iba-ph-btn is-primary" data-sheet="ok">OK</button>
              </div>
            </div>
          </div>`;
        document.body.appendChild(root);

        $('iba-ph-refresh').addEventListener('click', () => refresh(true));
        // 15.0.0 patch 23: the assistant on the phone (shown by the assistant
        // itself when the user may use it)
        $('iba-ph-ai').addEventListener('click', () => { if (window.ibaAssistant) window.ibaAssistant.open(); });
        // 15.0.0 patch 13: sounds on / off on the phone (same switch as Settings on the desktop)
        $('iba-ph-sound').addEventListener('click', () => {
            if (typeof window.toggleSystemAudio === 'function') window.toggleSystemAudio();
            if (typeof window.ibaPaintSoundButtons === 'function') window.ibaPaintSoundButtons();
        });
        if (typeof window.ibaPaintSoundButtons === 'function') window.ibaPaintSoundButtons();
        $('iba-ph-switch').addEventListener('click', e => {
            const b = e.target.closest('[data-side]');
            if (!b) return;
            setSide(b.getAttribute('data-side'));
        });
        $('iba-ph-tabs').addEventListener('click', e => {
            const b = e.target.closest('[data-tab]');
            if (!b) return;
            const id = b.getAttribute('data-tab');
            if (id === 'messages') { openMessages(); return; }
            if (id === 'logout') { logout(); return; }
            if (id === 'receive') { if (window.ibaReceive) window.ibaReceive.open(); return; }
            // 17.0.5 patch 151: Home is always My tasks (invoice side)
            if (id === 'home' && state.side !== 'invoice') { state.tab = 'home'; setSide('invoice'); return; }
            setTab(id);
        });
        $('iba-ph-rec-form').addEventListener('submit', e => { e.preventDefault(); runRecordsSearch(); });
        root.addEventListener('click', onPaneClick);
        root.addEventListener('change', onPaneChange);
        root.addEventListener('input', onPaneInput);
        return root;
    }

    function paintHeader() {
        const u = user() || {};
        $('iba-ph-name').textContent = u.Name || 'User';
        $('iba-ph-pos').textContent = u.Position || '';
    }

    function paintSwitch() {
        const list = sides();
        const sw = $('iba-ph-switch');
        if (list.length < 2) {
            sw.innerHTML = '';
            sw.classList.add('hidden');
            return;
        }
        sw.classList.remove('hidden');
        sw.innerHTML = list.map(s => {
            const n = s === 'invoice' ? state.inv.list.length + state.qs.length : state.stk.list.length;
            return `<button type="button" role="tab" data-side="${s}" class="${s === state.side ? 'is-on' : ''}" aria-selected="${s === state.side}">
                ${s === 'invoice' ? '<i class="fa-solid fa-file-invoice"></i> Invoice' : '<i class="fa-solid fa-boxes-stacked"></i> Inventory'}
                ${n ? `<span class="iba-ph-count">${n}</span>` : ''}
            </button>`;
        }).join('');
    }

    function tabsFor(side) {
        if (side === 'invoice') {
            const n = state.inv.list.length + state.qs.length;
            const t = [{ id: 'home', icon: 'fa-house', label: 'Home' }];
            // 17.0.5 patch 182 (martin): Approve stays in the bar for approvers even at 0 (badge only when > 0)
            if (n || state.invSeen || canRecords()) t.push({ id: 'approve', icon: 'fa-file-signature', label: 'Approval', count: n });
            if (canRecords()) t.push({ id: 'records', icon: 'fa-folder-open', label: 'Records' });
            return t;
        }
        const t = [];
        if (mayApproveInventory()) t.push({ id: 'approve', icon: 'fa-clipboard-check', label: 'Approval', count: state.stk.list.length });
        // 17.0.5 patch 175: Receive a delivery by scan (js/iba-1705-receive.js)
        if (window.ibaReceive) t.push({ id: 'receive', icon: 'fa-barcode', label: 'Receive' });
        t.push({ id: 'search', icon: 'fa-magnifying-glass', label: 'Item search' });
        return t;
    }

    // 17.0.5 patch 151: app-like bottom bar. Big round Home (= My tasks) in
    // the middle, the side's own tabs on the left, Messages + Logout right.
    function paintTabs() {
        const left = tabsFor(state.side).filter(t => t.id !== 'home').slice(0, 3);
        while (left.length < 2) left.push(null);
        try { $('iba-ph-tabs').classList.toggle('is-six', left.length > 2); } catch (_) {}
        const homeOn = state.side === 'invoice' && state.tab === 'home';
        const tabs = left.concat([
            { id: 'home', icon: 'fa-house', label: 'Home', mid: true },
            { id: 'messages', icon: 'fa-comments', label: 'Messages', dm: true },
            { id: 'logout', icon: 'fa-right-from-bracket', label: 'Logout' }
        ]);
        $('iba-ph-tabs').innerHTML = tabs.map(t => !t ? '<span class="iba-ph-tab-gap" aria-hidden="true"></span>' : `
            <button type="button" data-tab="${t.id}" class="${(t.mid ? homeOn : t.id === state.tab) ? 'is-on' : ''}${t.mid ? ' is-mid' : ''}">
              <span class="iba-ph-tab-ic"><i class="fa-solid ${t.icon}"></i>
                ${t.count ? `<span class="iba-ph-badge">${t.count}</span>` : ''}
                ${t.dm ? '<span class="iba-ph-badge dm-unread-badge" style="display:none">0</span>' : ''}
              </span>
              <span class="iba-ph-tab-label">${t.label}</span>
            </button>`).join('');
        try { if (typeof dmUpdateBadges === 'function') dmUpdateBadges(); } catch (_) {}
    }

    function showPane() {
        const pane = `${state.side}-${state.tab}`;
        document.querySelectorAll('#iba-phone .iba-ph-pane').forEach(p => {
            p.classList.toggle('is-on', p.getAttribute('data-pane') === pane);
        });
        const main = $('iba-ph-main');
        if (main) main.scrollTop = 0;
    }

    // 14.0.0 patch 7: each side has its own background photo, chosen in
    // Settings (Shell Backgrounds > Phone). "none" = plain dark.
    // 17.0.0 patch 21: small cover screens (Z Flip 7 / 8) get their own photo
    // 17.0.2: the cover screen is found by its shape too: small and roughly
    // square (the Z Flip cover browser can be wider than 480 px). Fold inner
    // screens are wider than 600 px, so they keep the normal phone view.
    const COVER_MQ = '(max-width: 480px) and (max-height: 560px), (max-width: 600px) and (max-height: 700px) and (min-aspect-ratio: 3/4) and (max-aspect-ratio: 4/3)';
    function onCoverScreen() { try { return !!(window.matchMedia && window.matchMedia(COVER_MQ).matches); } catch (_) { return false; } }
    function paintPhoneBg() {
        const root = $('iba-phone');
        if (!root) return;
        const cover = onCoverScreen();
        root.classList.toggle('is-cover', cover);
        let url = '';
        try {
            if (typeof window.ibaShellBackgroundFor === 'function') {
                url = String(window.ibaShellBackgroundFor(cover ? 'phone-cover' : (state.side === 'inventory' ? 'phone-inventory' : 'phone-invoice')) || '');
            }
        } catch (_) {}
        const has = !!url && url !== 'none' && /^https?:\/\//i.test(url);
        root.classList.toggle('has-photo', has);
        if (has) root.style.setProperty('--ph-photo', 'url("' + url.replace(/"/g, '%22') + '")');
        else root.style.removeProperty('--ph-photo');
    }

    // 17.0.5 patch 162: today's date in the top bar, right of the name, after a divider
    function paintDate() {
        const el = $('iba-ph-date');
        if (!el) return;
        const d = new Date();
        const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        el.innerHTML = W[d.getDay()] + '<br>' + String(d.getDate()).padStart(2, '0') + ' ' + M[d.getMonth()];
    }
    function setSide(side) {
        paintDate();
        if (!sides().includes(side)) side = sides()[0];
        state.side = side;
        try { const rt = $('iba-phone'); if (rt) rt.setAttribute('data-side', side); } catch (_) {} // p159: yellow / pink family
        paintPhoneBg();
        try {
            window.__ibaActiveModule = side === 'inventory' ? 'inventory' : 'invoice';
            document.body.classList.toggle('inventory-mode', side === 'inventory');
        } catch (_) {}
        const allowed = tabsFor(side).map(t => t.id);
        if (!allowed.includes(state.tab)) state.tab = allowed[0];
        paintSwitch();
        setTab(state.tab);
    }

    function setTab(tab) {
        state.tab = tab;
        paintTabs();
        showPane();
        if (state.side === 'invoice' && tab === 'home') renderHome();
        if (state.side === 'invoice' && tab === 'approve') { renderInvoiceApprove(); if (stale(state.inv)) loadInvoice(); }
        if (state.side === 'invoice' && tab === 'records') openRecords();
        if (state.side === 'inventory' && tab === 'approve') { renderInventoryApprove(); if (stale(state.stk)) loadInventory(); }
        if (state.side === 'inventory' && tab === 'search') openSearch();
    }

    // 17.0.5 patch 117: Home page (js/iba-1705-mhome.js)
    function renderHome() {
        const pane = document.querySelector('#iba-phone [data-pane="invoice-home"]');
        if (!pane) return;
        if (window.ibaPhoneHome) { try { window.ibaPhoneHome.render(pane); } catch (e) { console.warn('[phone] home', e); } }
        else if (!pane.innerHTML.trim()) pane.innerHTML = '<div class="iba-ph-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>Loading…</p></div>';
    }

    function stale(bucket) { return !bucket.loading && (Date.now() - bucket.loadedAt > STALE_MS); }

    // 17.0.5 patch 33: a question answered here leaves the list at once
    window.addEventListener('iba-reply-sent', (e) => {
        const d = (e && e.detail) || {};
        state.qs = state.qs.filter((t) => !(String(t.originalPO) === String(d.po) && String(t.originalKey) === String(d.key)));
        if (!state.on) return;
        paintSwitch();
        paintTabs();
        if (state.side === 'invoice' && state.tab === 'approve') renderInvoiceApprove();
    });

    function refresh(force) {
        if (force) { state.inv.loadedAt = 0; state.stk.loadedAt = 0; }
        if (state.side === 'invoice' && state.tab === 'records') { runRecordsSearch(); }
        if (state.side === 'invoice' && state.tab === 'home' && window.ibaPhoneHome) window.ibaPhoneHome.refresh();
        if (state.side === 'inventory' && state.tab === 'search') {
            try { if (typeof window.openInventoryMobileMaterialFinder === 'function') window.openInventoryMobileMaterialFinder(); } catch (_) {}
        }
        loadInvoice(force);
        loadInventory(force);
    }

    // ------------------------------------------------------------------
    // Enter / leave the phone workspace
    // ------------------------------------------------------------------
    // 18.0.0 patch 99: remember ?go=approve from the link (it survives the sign-in) and use it once
    var GO_KEY = 'iba-go-approve-v1';
    try {
        var sp = new URLSearchParams(location.search || '');
        if (/^approv/i.test(sp.get('go') || '')) {
            sessionStorage.setItem(GO_KEY, String(Date.now()));
            sp.delete('go');
            // 18.0.0 patch 608: HR reminder link also names the request (&hr=<key>); js/iba-hr.js + iba-phone-next.js open it
            if (sp.get('hr')) { sessionStorage.setItem('iba-go-hr-v1', String(sp.get('hr')).slice(0, 64) + '|' + Date.now()); sp.delete('hr'); }
            if (sp.get('direct')) { sessionStorage.setItem('iba-go-direct-v1', String(sp.get('direct')).slice(0, 64) + '|' + Date.now()); sp.delete('direct'); }
            var q = sp.toString();
            history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash);
        }
    } catch (_) {}
    function goApprove() {
        try {
            var t = Number(sessionStorage.getItem(GO_KEY) || 0);
            sessionStorage.removeItem(GO_KEY);
            return t > 0 && Date.now() - t < 30 * 60000;
        } catch (_) { return false; }
    }

    async function enter() {
        if (state.on) return;
        if (!isPhone() || !myName()) return;
        state.on = true;
        // 18.0.0 patch 489: new phone view (IBA Information) when Settings > Phone view turns it on (js/iba-phone-next.js)
        const next = window.ibaPhoneNext;
        if (next) {
            try { await next.ready(); } catch (_) {}
            if (!state.on) return;
            if (next.wanted()) { document.body.classList.add('iba-phone'); next.enter(); return; }
        }
        build();
        document.body.classList.add('iba-phone');
        paintPhoneBg();
        paintHeader();
        // While the lists load, show a neutral "Loading" page (nothing else
        // is opened yet, so no other data is downloaded).
        state.side = 'invoice';
        state.tab = 'approve';
        $('iba-ph-switch').classList.add('hidden');
        $('iba-ph-tabs').innerHTML = '';
        showPane();
        const first = document.querySelector('#iba-phone [data-pane="invoice-approve"]');
        if (first) first.innerHTML = '<div class="iba-ph-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>Loading your work…</p></div>';
        try { if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(); } catch (_) {}
        await Promise.all([loadInvoice(true), loadInventory(true)]);
        // 17.0.5 patch 117: everyone lands on Home (approvals show on top of it)
        state.tab = 'home';
        // 18.0.0 patch 99: the WhatsApp approval link (?go=approve) lands on the Approval tab
        if (goApprove() && (state.inv.list.length + state.qs.length)) state.tab = 'approve';
        setSide('invoice');
    }

    function leave() {
        if (!state.on) return;
        state.on = false;
        document.body.classList.remove('iba-phone');
        try { if (window.ibaPhoneNext) window.ibaPhoneNext.leave(); } catch (_) {}
    }

    function openMessages() {
        try {
            if (typeof dmOpen === 'function') dmOpen();
            else if (typeof initDirectMessages === 'function') { initDirectMessages(); if (typeof dmOpen === 'function') dmOpen(); }
        } catch (e) { console.warn('[phone] messages', e); }
    }

    function logout() {
        try { if (typeof handleLogout === 'function') { handleLogout(); return; } } catch (_) {}
        try { localStorage.removeItem('approverKey'); } catch (_) {}
        location.reload();
    }

    // ------------------------------------------------------------------
    // Bottom sheet (confirm / note)
    // ------------------------------------------------------------------
    function sheet(opts) {
        return new Promise(resolve => {
            const box = $('iba-ph-sheet');
            $('iba-ph-sheet-title').textContent = opts.title || '';
            $('iba-ph-sheet-body').innerHTML = opts.body || '';
            const note = $('iba-ph-sheet-note');
            note.value = '';
            note.placeholder = opts.placeholder || 'Note for the sender (optional)';
            note.classList.toggle('hidden', opts.note === false);
            const err = $('iba-ph-sheet-err');
            err.textContent = '';
            const ok = box.querySelector('[data-sheet="ok"]');
            const cancel = box.querySelector('[data-sheet="cancel"]');
            ok.textContent = opts.okLabel || 'OK';
            ok.className = 'iba-ph-btn ' + (opts.tone === 'danger' ? 'is-danger' : 'is-primary');
            cancel.classList.toggle('hidden', opts.cancel === false);
            box.classList.remove('hidden');
            if (opts.requireNote) setTimeout(() => note.focus(), 80);
            const done = val => {
                box.classList.add('hidden');
                ok.onclick = null; cancel.onclick = null; box.onclick = null;
                resolve(val);
            };
            ok.onclick = () => {
                const v = String(note.value || '').trim();
                if (opts.requireNote && !v) {
                    err.textContent = opts.requireMessage || 'Please write a note.';
                    note.focus();
                    return;
                }
                done({ ok: true, note: v });
            };
            cancel.onclick = () => done({ ok: false });
            box.onclick = e => { if (e.target === box) done({ ok: false }); };
        });
    }

    function busy(on, text) {
        let el = $('iba-ph-busy');
        if (!el) {
            el = document.createElement('div');
            el.id = 'iba-ph-busy';
            el.className = 'iba-ph-busy hidden';
            el.innerHTML = '<div><i class="fa-solid fa-spinner fa-spin"></i><span></span></div>';
            $('iba-phone').appendChild(el);
        }
        el.querySelector('span').textContent = text || 'Saving…';
        el.classList.toggle('hidden', !on);
    }

    // ------------------------------------------------------------------
    // Invoice approvals
    // ------------------------------------------------------------------
    async function loadInvoice(force) {
        if (!A()) return;
        if (state.inv.loading) return;
        if (!force && !stale(state.inv)) return;
        state.inv.loading = true;
        state.inv.error = '';
        if (state.side === 'invoice' && state.tab === 'approve') renderInvoiceApprove();
        try {
            const R = window.ibaReply;
            const [list, qs] = await Promise.all([
                A().loadMyInvoiceApprovals(),
                (R && R.myQuestions) ? R.myQuestions().catch((e) => { console.warn('[phone] questions', e); return state.qs; }) : Promise.resolve([])
            ]);
            state.inv.list = list;
            state.qs = qs || [];
            state.inv.loadedAt = Date.now();
        } catch (e) {
            console.warn('[phone] invoice approvals', e);
            state.inv.error = 'Could not load your approvals. Tap refresh to try again.';
        } finally {
            state.inv.loading = false;
        }
        if (!state.on) return;
        paintSwitch();
        paintTabs();
        if (state.side === 'invoice' && state.tab === 'approve') renderInvoiceApprove();
        if (state.side === 'invoice' && state.tab === 'home') renderHome();
    }

    // 17.0.5 patch 151: big, plain card. Tick + status, amount on the right,
    // then vendor, PO + INV, site; View PDF (always the invoice) / Reject / Approve.
    function invCard(t) {
        const pdf = A().pdfUrl(t);
        const ceo = t.kind === 'ceo';
        const amount = t.amountPaid || t.amount || '';
        return `
          <article class="iba-ph-card is-apv" data-inv="${esc(t.key)}">
            <div class="iba-ph-top2">
              <label class="iba-ph-tick" aria-label="Select"><input type="checkbox" class="iba-ph-sel" data-kind="inv" value="${esc(t.key)}"><span></span></label>
              <span class="iba-ph-card-kicker">${ceo ? '<span class="iba-ph-chip is-gold">CEO Approval</span>' : '<span class="iba-ph-chip">For Approval</span>'}</span>
              <div class="iba-ph-amount"><strong>${esc(money(amount))}</strong><small>QAR</small></div>
              <h3>${esc(t.vendorName || 'Unknown vendor')}</h3>
              <div class="iba-ph-ln">PO ${esc(t.po)} · INV ${esc(t.invNumber || '—')}</div>
              <div class="iba-ph-ln"><i class="fa-solid fa-location-dot"></i> Site ${esc(t.site || '—')}</div>
            </div>
            ${t.note ? `<p class="iba-ph-note">${esc(t.note)}</p>` : ''}
            <div class="iba-ph-acts">
              ${pdf ? `<a class="iba-ph-btn is-pdf" href="${esc(pdf)}" target="_blank" rel="noopener"><i class="fa-regular fa-file-pdf"></i> View PDF</a>` : '<span class="iba-ph-btn is-pdf is-off">No PDF</span>'}
              <button type="button" class="iba-ph-btn is-ghost-danger" data-act="inv-reject" data-key="${esc(t.key)}">Reject</button>
              <button type="button" class="iba-ph-btn is-primary" data-act="inv-approve" data-key="${esc(t.key)}">Approve</button>
            </div>
          </article>`;
    }

    function renderInvoiceApprove() {
        const pane = document.querySelector('#iba-phone [data-pane="invoice-approve"]');
        if (!pane) return;
        const list = state.inv.list;
        let html = (state.qs.length && window.ibaReply) ? window.ibaReply.phoneCardsHtml(state.qs) : '';
        html += `<div class="iba-ph-title"><h2>Invoices to approve</h2><span>${state.inv.loading ? 'Loading…' : (list.length + ' waiting')}</span></div>`;
        if (state.inv.error) html += `<div class="iba-ph-empty is-error"><i class="fa-solid fa-triangle-exclamation"></i><p>${esc(state.inv.error)}</p></div>`;
        if (!list.length && !state.inv.loading && !state.inv.error) {
            html += `<div class="iba-ph-empty"><i class="fa-solid fa-circle-check"></i><p>Nothing is waiting for your approval.</p></div>`;
        }
        if (list.length) {
            // 15.0.0 patch 9: Urgent | Normal (Note says "urgent")
            const urgent = list.filter((t) => A().isUrgent(t));
            const normal = list.filter((t) => !A().isUrgent(t));
            if (!state.inv.urg || (state.inv.urg === 'urgent' && !urgent.length) || (state.inv.urg === 'normal' && !normal.length)) state.inv.urg = urgent.length ? 'urgent' : 'normal';
            const shown = state.inv.urg === 'urgent' ? urgent : normal;
            html += `<div class="iba-ph-urg" role="tablist">
                <button type="button" role="tab" data-act="inv-urg" data-urg="urgent" class="is-urgent${state.inv.urg === 'urgent' ? ' is-on' : ''}"><i class="fa-solid fa-bolt"></i> Urgent <b>${urgent.length}</b></button>
                <button type="button" role="tab" data-act="inv-urg" data-urg="normal" class="${state.inv.urg === 'normal' ? 'is-on' : ''}"><i class="fa-regular fa-clock"></i> Normal <b>${normal.length}</b></button>
              </div>`;
            if (shown.length) {
                html += bulkBar('inv');
                html += shown.map(invCard).join('');
            } else {
                html += `<div class="iba-ph-empty"><i class="fa-solid fa-circle-check"></i><p>Nothing ${state.inv.urg === 'urgent' ? 'urgent' : 'normal'} is waiting.</p></div>`;
            }
        }
        pane.innerHTML = html;
        updateBulk('inv');
    }

    function bulkBar(kind) {
        return `
          <div class="iba-ph-bulk" data-bulk="${kind}">
            <label class="iba-ph-tick"><input type="checkbox" class="iba-ph-all" data-kind="${kind}"><span></span></label>
            <span class="iba-ph-bulk-text" data-bulk-count="${kind}">Select all</span>
            <button type="button" class="iba-ph-btn is-primary is-small" data-act="${kind}-approve-selected" disabled><i class="fa-solid fa-check-double"></i> Approve selected</button>
          </div>`;
    }

    function selected(kind) {
        return Array.from(document.querySelectorAll(`#iba-phone .iba-ph-sel[data-kind="${kind}"]:checked`)).map(c => c.value);
    }

    function updateBulk(kind) {
        const sel = selected(kind);
        const all = document.querySelectorAll(`#iba-phone .iba-ph-sel[data-kind="${kind}"]`);
        const btn = document.querySelector(`#iba-phone [data-act="${kind}-approve-selected"]`);
        const txt = document.querySelector(`#iba-phone [data-bulk-count="${kind}"]`);
        const allBox = document.querySelector(`#iba-phone .iba-ph-all[data-kind="${kind}"]`);
        // 17.0.5 patch 159: short "Approve" button + a counter next to Select all
        if (btn) { btn.disabled = sel.length === 0; btn.innerHTML = `<i class="fa-solid fa-check-double"></i> Approve${sel.length ? ' ' + sel.length : ''}`; }
        if (txt) txt.innerHTML = sel.length ? `Selected <span class="iba-ph-bcnt">${sel.length}</span>` : `Select all <span class="iba-ph-bcnt">${all.length}</span>`;
        if (allBox) allBox.checked = all.length > 0 && sel.length === all.length;
        document.querySelectorAll(`#iba-phone .iba-ph-sel[data-kind="${kind}"]`).forEach(c => {
            const card = c.closest('.iba-ph-card');
            if (card) card.classList.toggle('is-picked', c.checked);
        });
    }

    function findInv(key) { return state.inv.list.find(t => t.key === key) || null; }

    async function approveInvoices(keys) {
        const tasks = keys.map(findInv).filter(Boolean);
        if (!tasks.length) return;
        const one = tasks.length === 1;
        const total = tasks.reduce((s, t) => s + (parseFloat(String(t.amountPaid || t.amount || 0).replace(/,/g, '')) || 0), 0);
        const body = one
            ? `<p><strong>${esc(tasks[0].vendorName)}</strong><br>PO ${esc(tasks[0].po)} · INV ${esc(tasks[0].invNumber || '—')} · QAR ${esc(money(tasks[0].amountPaid || tasks[0].amount))}</p><p class="iba-ph-hint">The invoice gets its own ESN and goes back to ${esc(A().senderName())}.</p>`
            : `<p><strong>${tasks.length} invoices</strong> · total QAR ${esc(money(total))}</p><p class="iba-ph-hint">Each invoice gets its own ESN and goes back to ${esc(A().senderName())}.</p>`;
        const r = await sheet({ title: one ? 'Approve this invoice?' : `Approve ${tasks.length} invoices?`, body, okLabel: 'Approve', placeholder: 'Note for the sender (optional)' });
        if (!r.ok) return;
        busy(true, 'Approving…');
        const results = [];
        const failed = [];
        // 15.0.0 patch 9: three invoices at a time instead of one by one; each
        // still gets its own ESN and slot (both are claimed safely in Firebase).
        let next = 0, doneCount = 0;
        const worker = async () => {
            while (next < tasks.length) {
                const t = tasks[next++];
                try { results.push(await A().decide(t, 'Approved', { note: r.note })); }
                catch (e) { failed.push(`${t.po} / ${t.invNumber || ''}: ${e && e.message ? e.message : e}`); }
                doneCount += 1;
                busy(true, `Approving ${doneCount} of ${tasks.length}…`);
            }
        };
        busy(true, `Approving 0 of ${tasks.length}…`);
        await Promise.all(Array.from({ length: Math.min(3, tasks.length) }, worker));
        busy(false);
        const done = new Set(results.map(x => x.po + '_' + x.key));
        state.inv.list = state.inv.list.filter(t => !done.has(t.key));
        paintSwitch(); paintTabs(); renderInvoiceApprove();
        await showResults(results, failed);
        try { if (A().settle) await A().settle(); } catch (_) {}
        loadInvoice(true);
    }

    async function rejectInvoice(key) {
        const t = findInv(key);
        if (!t) return;
        const r = await sheet({
            title: 'Reject this invoice?',
            body: `<p><strong>${esc(t.vendorName)}</strong><br>PO ${esc(t.po)} · INV ${esc(t.invNumber || '—')}</p><p class="iba-ph-hint">It goes back to ${esc(A().senderName())} with your note. No ESN is given.</p>`,
            okLabel: 'Reject', tone: 'danger', requireNote: true,
            placeholder: 'Why is it rejected? (required)',
            requireMessage: 'Please write a note for the sender before rejecting.'
        });
        if (!r.ok) return;
        busy(true, 'Rejecting…');
        try {
            const res = await A().decide(t, 'Rejected', { note: r.note });
            state.inv.list = state.inv.list.filter(x => x.key !== key);
            busy(false);
            paintSwitch(); paintTabs(); renderInvoiceApprove();
            await showResults([res], []);
        } catch (e) {
            busy(false);
            await sheet({ title: 'Not rejected', body: `<p>${esc(e && e.message ? e.message : e)}</p>`, note: false, cancel: false, okLabel: 'OK' });
        }
        loadInvoice(true);
    }

    async function showResults(results, failed) {
        const approved = results.filter(r => r.action === 'Approved');
        const rejected = results.filter(r => r.action === 'Rejected');
        let body = '';
        if (approved.length) {
            body += `<ul class="iba-ph-results">${approved.map(r => `<li><i class="fa-solid fa-circle-check"></i><div><strong>${esc(r.vendorName || 'Invoice')}</strong><span>PO ${esc(r.po)} · INV ${esc(r.invNumber || '—')}</span><code>${esc(r.esn)}</code></div></li>`).join('')}</ul>`;
        }
        if (rejected.length) {
            body += `<ul class="iba-ph-results">${rejected.map(r => `<li class="is-rej"><i class="fa-solid fa-circle-xmark"></i><div><strong>${esc(r.vendorName || 'Invoice')}</strong><span>PO ${esc(r.po)} · INV ${esc(r.invNumber || '—')} · rejected</span></div></li>`).join('')}</ul>`;
        }
        if (failed.length) {
            body += `<div class="iba-ph-failed"><strong>Not done (${failed.length})</strong><ul>${failed.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>`;
        }
        if (results.length) body += `<p class="iba-ph-hint">Sent back to ${esc(results[0].sender || A().senderName())}.</p>`;
        if (approved.length) body += `<button type="button" class="iba-ph-btn is-wa" id="iba-ph-wa"><i class="fa-brands fa-whatsapp"></i> Send to WhatsApp (optional)</button>`;
        const title = approved.length && !rejected.length ? (approved.length === 1 ? 'Approved' : `${approved.length} approved`)
            : (rejected.length && !approved.length ? 'Rejected' : (results.length ? 'Done' : 'Nothing was saved'));
        const p = sheet({ title, body, note: false, cancel: false, okLabel: 'Done' });
        const wa = $('iba-ph-wa');
        if (wa) wa.onclick = () => A().sendWhatsApp(approved);
        await p;
    }

    // ------------------------------------------------------------------
    // Inventory approvals (Pending Admin step)
    // ------------------------------------------------------------------
    function inventoryTypes() {
        try { if (Array.isArray(window.INVENTORY_TYPES)) return window.INVENTORY_TYPES; } catch (_) {}
        return ['Transfer', 'Restock', 'Return', 'Usage'];
    }

    function assignedToCurrentApprover(entry) {
        const name = norm(myName());
        return !!name && norm(entry.approver) === name;
    }

    function isMyInventoryApproval(e, assignedOnly) {
        if (!e || !inventoryTypes().includes(e.for || e.jobType)) return false;
        const st = String(e.remarks || '').trim();
        if (st !== 'Pending Admin' && st !== 'Pending') return false;
        if (assignedOnly) return assignedToCurrentApprover(e);
        return isMeOrDelegated(e.approver) || isMeOrDelegated(e.attention);
    }

    // 18.0.0 patch 489: shared with the new phone view (COO material approvals)
    async function fetchInventoryApprovals(force, assignedOnly = false) {
        if (typeof ensureAllEntriesFetched === 'function') {
            await ensureAllEntriesFetched(!!force, { mode: 'inventory' });
        }
        let src = [];
        try { if (typeof inventorySystemEntries !== 'undefined' && Array.isArray(inventorySystemEntries)) src = inventorySystemEntries; } catch (_) {}
        if (!src.length) { try { if (typeof allSystemEntries !== 'undefined' && Array.isArray(allSystemEntries)) src = allSystemEntries; } catch (_) {} }
        return src.filter(e => isMyInventoryApproval(e, assignedOnly))
            .sort((a, b) => (Number(b.timestamp || 0) - Number(a.timestamp || 0)));
    }

    async function loadInventory(force) {
        if (state.stk.loading) return;
        if (!mayApproveInventory()) { state.stk.list = []; return; }
        if (!force && !stale(state.stk)) return;
        state.stk.loading = true;
        state.stk.error = '';
        if (state.side === 'inventory' && state.tab === 'approve') renderInventoryApprove();
        try {
            state.stk.list = await fetchInventoryApprovals(!!force && state.stk.loadedAt > 0);
            state.stk.loadedAt = Date.now();
        } catch (e) {
            console.warn('[phone] inventory approvals', e);
            state.stk.error = 'Could not load inventory requests. Tap refresh to try again.';
        } finally {
            state.stk.loading = false;
        }
        if (!state.on) return;
        paintSwitch();
        paintTabs();
        if (state.side === 'inventory' && state.tab === 'approve') renderInventoryApprove();
    }

    function requestedQty(t) {
        const a = parseFloat(t.approvedQty);
        if (Number.isFinite(a) && a > 0) return a;
        const o = parseFloat(t.orderedQty != null ? t.orderedQty : t.requiredQty);
        return Number.isFinite(o) ? o : 0;
    }

    // 17.0.5 patch 151: logistics card. Requestor + type + big TRF no.,
    // the item (name with its details), the road FROM -> TO with the truck
    // heading to TO, then Requested vs Approve (- / +), Reject / Approve.
    function routeHtml(t) {
        const type = t.for || t.jobType;
        const from = t.fromLocation || t.fromSite || '';
        const to = t.toLocation || t.toSite || '';
        const end = (cls, label, v) => `<div class="iba-ph-end ${cls}"><i></i><small>${label}</small><b>${esc(v || '—')}</b></div>`;
        if (type === 'Usage') return `<div class="iba-ph-route is-one">${end('is-from', 'Used at', from)}</div>`;
        if (type === 'Restock') return `<div class="iba-ph-route is-one">${end('is-to', 'Into', to)}</div>`;
        // 17.0.5 patch 159 (martin's tracker look): ticked dot, dashes to the truck, grey dashes to the destination
        const when = (typeof window.ibaDay === 'function' && (t.timestamp || t.date)) ? window.ibaDay(t.timestamp || t.date) : '';
        const site = (v) => esc(/^\s*site\b/i.test(String(v || '')) ? v : 'Site ' + (v || '—'));
        return `<div class="iba-ph-trk"><div class="iba-ph-trk-line"><span class="iba-ph-trk-dot is-a"><i class="fa-solid fa-check"></i></span><span class="iba-ph-trk-dash"></span><span class="iba-ph-trk-truck"><i class="fa-solid fa-truck"></i></span><span class="iba-ph-trk-dash is-b"></span><span class="iba-ph-trk-dot is-b"></span></div>` +
            `<div class="iba-ph-trk-ends"><div><small>${when ? 'Requested ' + esc(when) : 'Requested'}</small><b>${site(from)}</b></div><div><small>Waiting your approval</small><b>${site(to)}</b></div></div></div>`;
    }

    function stkCard(t) {
        const type = t.for || t.jobType || 'Transfer';
        const req = requestedQty(t);
        const who = t.requestor || t.requestedBy || '';
        return `
          <article class="iba-ph-card is-stk is-apv" data-stk="${esc(t.key)}">
            <div class="iba-ph-top3">
              <label class="iba-ph-tick" aria-label="Select"><input type="checkbox" class="iba-ph-sel" data-kind="stk" value="${esc(t.key)}"><span></span></label>
              <span class="iba-ph-who2">${who ? `<i class="fa-solid fa-user"></i> <b>${esc(who)}</b>` : ''}<span class="iba-ph-chip is-type-${esc(String(type).toLowerCase())}">${esc(type)}</span></span>
              <b class="iba-ph-trf">${esc(t.controlNumber || t.ref || '')}</b>
            </div>
            <div class="iba-ph-item"><span class="iba-ph-ith"><i class="fa-solid fa-cubes-stacked"></i></span>
              <div><b>${esc(t.productName || 'Unknown item')}</b>${t.details ? `<small>${esc(t.details)}</small>` : ''}</div></div>
            ${routeHtml(t)}
            <div class="iba-ph-qty3">
              <div class="iba-ph-req"><small>Required qty</small><b>${esc(qtyText(req))}</b></div>
              <div class="iba-ph-step"><label for="iba-ph-qty-${esc(t.key)}">Adjusted qty</label>
                <div>
                <input type="number" inputmode="decimal" min="0" step="any" max="${esc(req)}" id="iba-ph-qty-${esc(t.key)}" class="iba-ph-qty-in" data-key="${esc(t.key)}" value="${esc(req)}">
                </div>
                <span class="iba-ph-qty-hint" data-qty-hint="${esc(t.key)}"></span></div>
            </div>
            <div class="iba-ph-acts is-2">
              <button type="button" class="iba-ph-btn is-ghost-danger" data-act="stk-reject" data-key="${esc(t.key)}">Reject</button>
              <button type="button" class="iba-ph-btn is-primary" data-act="stk-approve" data-key="${esc(t.key)}">Approve</button>
            </div>
          </article>`;
    }

    function renderInventoryApprove() {
        const pane = document.querySelector('#iba-phone [data-pane="inventory-approve"]');
        if (!pane) return;
        const list = state.stk.list;
        let html = `<div class="iba-ph-title"><h2>Requests to approve</h2><span>${state.stk.loading ? 'Loading…' : (list.length + ' waiting')}</span></div>`;
        if (state.stk.error) html += `<div class="iba-ph-empty is-error"><i class="fa-solid fa-triangle-exclamation"></i><p>${esc(state.stk.error)}</p></div>`;
        if (!list.length && !state.stk.loading && !state.stk.error) {
            html += `<div class="iba-ph-empty"><i class="fa-solid fa-circle-check"></i><p>No transfer, restock, usage or return request is waiting for you.</p></div>`;
        }
        if (list.length) {
            html += bulkBar('stk');
            html += list.map(stkCard).join('');
        }
        pane.innerHTML = html;
        updateBulk('stk');
    }

    function findStk(key) { return state.stk.list.find(t => t.key === key) || null; }

    function qtyFor(key) {
        const el = document.querySelector(`#iba-phone .iba-ph-qty-in[data-key="${CSS.escape(key)}"]`);
        const t = findStk(key);
        const req = t ? requestedQty(t) : 0;
        if (!el) return req;
        const v = parseFloat(el.value);
        return Number.isFinite(v) ? v : NaN;
    }

    // Read the request fresh. Only the approval step may be decided here;
    // if someone else already moved it on, nothing is done.
    async function freshTransfer(key) {
        const dbx = (typeof inventoryDb !== 'undefined' && inventoryDb) ? inventoryDb : ((typeof getInventoryDatabase === 'function') ? getInventoryDatabase() : null);
        if (!dbx) throw new Error('Inventory database is not available.');
        const snap = await dbx.ref(`transfer_entries/${key}`).once('value');
        const t = snap.val();
        if (!t) throw new Error('This request was not found. It may have been deleted.');
        const st = String(t.remarks || '').trim();
        if (st !== 'Pending Admin' && st !== 'Pending') throw new Error(`Already processed (now ${st || t.status || 'changed'}).`);
        return Object.assign({}, t, { key });
    }

    function fillTransferInputs(key, qty, note) {
        const set = (id, v) => { const el = $(id); if (el) el.value = v; };
        set('transfer-modal-key', key);
        set('transfer-modal-qty', qty);
        set('transfer-modal-note', note || '');
        set('transfer-modal-date', (window.ibaLocalISO ? window.ibaLocalISO() : new Date().toISOString().split('T')[0]));
    }

    async function runTransfer(key, action, qty, note, assignedOnly = false) {
        if (typeof window.handleTransferAction !== 'function') throw new Error('The inventory engine is not loaded. Please refresh.');
        const fresh = await freshTransfer(key);
        if (assignedOnly && !assignedToCurrentApprover(fresh)) {
            throw new Error('This request is no longer assigned to you for approval.');
        }
        fillTransferInputs(key, qty, note);
        const ok = await window.handleTransferAction(action, {
            skipConfirm: true, silent: true, deferRefresh: true, keepModalOpen: true, prefetchedTask: fresh
        });
        if (ok === false) throw new Error('Not saved. Please check the request on the desktop.');
        return fresh;
    }

    async function approveInventory(keys) {
        const items = keys.map(findStk).filter(Boolean);
        if (!items.length) return;
        const bad = [];
        const plan = items.map(t => {
            const q = qtyFor(t.key);
            const req = requestedQty(t);
            if (!(q > 0)) bad.push(`${t.productName}: enter a quantity above 0`);
            else if (q > req) bad.push(`${t.productName}: cannot approve more than ${qtyText(req)}`);
            return { t, q, req };
        });
        if (bad.length) {
            await sheet({ title: 'Check the quantity', body: `<ul class="iba-ph-plain">${bad.map(b => `<li>${esc(b)}</li>`).join('')}</ul>`, note: false, cancel: false, okLabel: 'OK' });
            return;
        }
        const one = plan.length === 1;
        const body = `<ul class="iba-ph-plain">${plan.map(p => `<li><strong>${esc(p.t.productName)}</strong> · ${esc(p.t.for || p.t.jobType)} · ${esc(qtyText(p.q))}</li>`).join('')}</ul>`;
        const r = await sheet({ title: one ? 'Approve this request?' : `Approve ${plan.length} requests?`, body, okLabel: 'Approve', placeholder: 'Note (optional)' });
        if (!r.ok) return;
        const done = [];
        const failed = [];
        for (let i = 0; i < plan.length; i++) {
            busy(true, `Approving ${i + 1} of ${plan.length}…`);
            try {
                await runTransfer(plan[i].t.key, 'Approved', plan[i].q, r.note || 'Phone approval');
                done.push(plan[i]);
            } catch (e) {
                failed.push(`${plan[i].t.productName}: ${e && e.message ? e.message : e}`);
            }
        }
        busy(false);
        const doneKeys = new Set(done.map(p => p.t.key));
        state.stk.list = state.stk.list.filter(t => !doneKeys.has(t.key));
        paintSwitch(); paintTabs(); renderInventoryApprove();
        let msg = '';
        if (done.length) msg += `<ul class="iba-ph-results">${done.map(p => `<li><i class="fa-solid fa-circle-check"></i><div><strong>${esc(p.t.productName)}</strong><span>${esc(p.t.for || p.t.jobType)} · ${esc(qtyText(p.q))} approved</span></div></li>`).join('')}</ul>`;
        if (failed.length) msg += `<div class="iba-ph-failed"><strong>Not done (${failed.length})</strong><ul>${failed.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>`;
        await sheet({ title: done.length ? (done.length === 1 ? 'Approved' : `${done.length} approved`) : 'Nothing was saved', body: msg, note: false, cancel: false, okLabel: 'Done' });
    }

    async function rejectInventory(key) {
        const t = findStk(key);
        if (!t) return;
        const r = await sheet({
            title: 'Reject this request?',
            body: `<p><strong>${esc(t.productName)}</strong><br>${esc(t.for || t.jobType)} · ${esc(t.controlNumber || t.ref || '')} · ${esc(qtyText(requestedQty(t)))}</p>`,
            okLabel: 'Reject', tone: 'danger', requireNote: true,
            placeholder: 'Why is it rejected? (required)',
            requireMessage: 'Please write a note before rejecting.'
        });
        if (!r.ok) return;
        busy(true, 'Rejecting…');
        try {
            await runTransfer(key, 'Rejected', requestedQty(t), r.note);
            state.stk.list = state.stk.list.filter(x => x.key !== key);
            busy(false);
            paintSwitch(); paintTabs(); renderInventoryApprove();
        } catch (e) {
            busy(false);
            await sheet({ title: 'Not rejected', body: `<p>${esc(e && e.message ? e.message : e)}</p>`, note: false, cancel: false, okLabel: 'OK' });
        }
    }

    // ------------------------------------------------------------------
    // Records (view only) — reuses the existing Invoice Records search and
    // its phone cards.
    // ------------------------------------------------------------------
    function openRecords() {
        try { if (typeof openMobileInvoiceRecordsRoute === 'function') openMobileInvoiceRecordsRoute(); } catch (e) { console.warn('[phone] records route', e); }
        try { if (typeof imEnsureMobileInvoiceRecordsShell === 'function') imEnsureMobileInvoiceRecordsShell(); } catch (_) {}
        const host = $('iba-ph-rec-host');
        const view = $('im-reporting-mobile-view');
        if (host && view && view.parentNode !== host) host.appendChild(view);
        if (view) {
            view.classList.remove('hidden');
            view.style.setProperty('display', 'block', 'important');
            if (!view.innerHTML.trim()) view.innerHTML = emptyRecords();
        }
        if (!state.recordsReady) {
            state.recordsReady = true;
            const src = $('im-reporting-status-filter');
            const dst = $('iba-ph-rec-status');
            if (src && dst && src.options && src.options.length) {
                dst.innerHTML = Array.from(src.options).map(o => `<option value="${esc(o.value)}">${esc(o.value ? o.textContent : 'All statuses')}</option>`).join('');
            } else if (dst) {
                dst.innerHTML = ['', 'For Approval', 'CEO Approval', 'Approved', 'Rejected', 'For SRV', 'Pending', 'In Process', 'On Hold', 'Report', 'With Accounts', 'Paid']
                    .map(v => `<option value="${esc(v)}">${esc(v || 'All statuses')}</option>`).join('');
            }
            const saved = (() => { try { return sessionStorage.getItem('imReportingSearch') || ''; } catch (_) { return ''; } })();
            if (saved && $('iba-ph-rec-term')) $('iba-ph-rec-term').value = saved;
        }
    }

    function emptyRecords() {
        return '<div class="iba-ph-empty"><i class="fa-solid fa-magnifying-glass"></i><p>Search by PO, vendor or invoice number.</p></div>';
    }

    async function runRecordsSearch() {
        const term = String(($('iba-ph-rec-term') || {}).value || '').trim();
        const status = String(($('iba-ph-rec-status') || {}).value || '');
        const set = (id, v) => { const el = $(id); if (el) el.value = v; };
        set('im-reporting-search', term);
        set('im-reporting-status-filter', status);
        set('im-reporting-site-filter', '');
        set('im-reporting-month-filter', '');
        set('im-reporting-year-filter', '');
        set('im-mobile-inline-search-term', term);
        set('im-mobile-inline-status-filter', status);
        try { sessionStorage.setItem('imReportingSearch', term); } catch (_) {}
        const view = $('im-reporting-mobile-view');
        if (!term && !status) {
            if (view) view.innerHTML = emptyRecords();
            return;
        }
        if (view) view.innerHTML = '<div class="iba-ph-empty"><i class="fa-solid fa-spinner fa-spin"></i><p>Searching…</p></div>';
        try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch (_) {}
        try {
            if (typeof populateInvoiceReporting === 'function') await populateInvoiceReporting(term);
        } catch (e) {
            console.warn('[phone] records search', e);
            if (view) view.innerHTML = '<div class="iba-ph-empty is-error"><i class="fa-solid fa-triangle-exclamation"></i><p>Search failed. Please try again.</p></div>';
        }
        // The search renders into the phone cards; keep them in the phone pane.
        const v2 = $('im-reporting-mobile-view');
        const host = $('iba-ph-rec-host');
        if (v2 && host && v2.parentNode !== host) host.appendChild(v2);
    }

    // ------------------------------------------------------------------
    // Item search — reuses the existing Item Finder (search, scan, photo,
    // stock, movement history, add to request).
    // ------------------------------------------------------------------
    function openSearch() {
        try {
            window.__ibaActiveModule = 'inventory';
            document.body.classList.add('inventory-mode');
            if (typeof window.openInventoryMobileMaterialFinder === 'function') window.openInventoryMobileMaterialFinder();
        } catch (e) { console.warn('[phone] item search', e); }
        const host = $('iba-ph-find-host');
        const sec = $('wd-inv-mobile-material-finder');
        if (host && sec && sec.parentNode !== host) host.appendChild(sec);
        if (sec) { sec.classList.remove('hidden'); sec.classList.add('is-open'); }
        if (!sec && host && !host.innerHTML.trim()) {
            host.innerHTML = '<div class="iba-ph-empty is-error"><i class="fa-solid fa-triangle-exclamation"></i><p>Item search is not available. Please refresh.</p></div>';
        }
    }

    // ------------------------------------------------------------------
    // Pane events
    // ------------------------------------------------------------------
    function onPaneClick(e) {
        const b = e.target.closest('[data-act]');
        if (!b || !b.closest('#iba-phone')) return;
        const act = b.getAttribute('data-act');
        const key = b.getAttribute('data-key');
        if (act === 'inv-urg') { state.inv.urg = b.getAttribute('data-urg') === 'urgent' ? 'urgent' : 'normal'; renderInvoiceApprove(); return; }
        if (act === 'inv-approve') approveInvoices([key]);
        else if (act === 'inv-reject') rejectInvoice(key);
        else if (act === 'inv-approve-selected') approveInvoices(selected('inv'));
        else if (act === 'stk-approve') approveInventory([key]);
        else if (act === 'stk-reject') rejectInventory(key);
        else if (act === 'stk-approve-selected') approveInventory(selected('stk'));
        else if (act === 'stk-minus' || act === 'stk-plus') {
            // 17.0.5 patch 151: - / + by 1, never below 1 or above the requested qty
            const el = document.querySelector(`#iba-phone .iba-ph-qty-in[data-key="${CSS.escape(key)}"]`);
            const it = findStk(key);
            if (!el || !it) return;
            const req = requestedQty(it);
            let v = parseFloat(el.value);
            if (!Number.isFinite(v)) v = req;
            v = act === 'stk-plus' ? Math.min(req, Math.floor(v) + 1) : Math.max(Math.min(1, req), Math.ceil(v) - 1);
            el.value = String(v);
            onPaneInput({ target: el });
        }
    }

    function onPaneChange(e) {
        const t = e.target;
        if (!t) return;
        if (t.classList.contains('iba-ph-all')) {
            const kind = t.getAttribute('data-kind');
            document.querySelectorAll(`#iba-phone .iba-ph-sel[data-kind="${kind}"]`).forEach(c => { c.checked = t.checked; });
            updateBulk(kind);
        } else if (t.classList.contains('iba-ph-sel')) {
            updateBulk(t.getAttribute('data-kind'));
        }
    }

    function onPaneInput(e) {
        const t = e.target;
        if (!t || !t.classList.contains('iba-ph-qty-in')) return;
        const key = t.getAttribute('data-key');
        const it = findStk(key);
        const req = it ? requestedQty(it) : 0;
        const v = parseFloat(t.value);
        const hint = document.querySelector(`#iba-phone [data-qty-hint="${CSS.escape(key)}"]`);
        const bad = !(v > 0) || v > req;
        t.classList.toggle('is-bad', bad);
        t.classList.toggle('is-lower', !bad && v < req);
        if (hint) { try { hint.style.setProperty('color', '#FF8A8A', 'important'); } catch (_) {} }
        if (hint) hint.textContent = bad ? (v > req ? `max ${qtyText(req)}` : 'above 0') : '' /* p160: no "lowered from" (martin) */;
    }

    // ------------------------------------------------------------------
    // Hooks
    // ------------------------------------------------------------------
    function hookLogin() {
        const orig = window.handleSuccessfulLogin;
        if (typeof orig !== 'function' || orig.__ibaPhone) return;
        const wrapped = function () {
            if (!isPhone()) return orig.apply(this, arguments);
            // On a phone, do not open the desktop dashboard behind the phone
            // workspace (saves the dashboard's Firebase downloads).
            const openPage = window.ibaOpenShellPage;
            window.ibaOpenShellPage = function () { return Promise.resolve(); };
            let result;
            try { result = orig.apply(this, arguments); }
            finally {
                const restore = () => { window.ibaOpenShellPage = openPage; };
                if (result && typeof result.then === 'function') result.then(restore, restore);
                else restore();
            }
            const go = () => { enter(); };
            if (result && typeof result.then === 'function') result.then(go, go);
            else go();
            return result;
        };
        wrapped.__ibaPhone = true;
        window.handleSuccessfulLogin = wrapped;
    }

    function boot() {
        hookLogin();
        // 14.0.0 patch 6: follow the window size both ways. Shrinking a signed-in
        // desktop window to phone width opens the phone workspace; widening it
        // again goes back to the desktop page that was open. Waits until the
        // resizing stops, so dragging the window edge does not flip it back and
        // forth.
        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                // p834 (martin): turning the phone while the manpower form is in Full screen keeps the form (no jump to Invoice Management)
                if (state.on && !isPhone() && document.querySelector('#iba-phx [data-hrfull]')) return;
                if (state.on && !isPhone()) {
                    leave();
                    try {
                        if (typeof window.ibaOpenShellPage === 'function') window.ibaOpenShellPage(window.__ibaNavKey || 'dashboard');
                    } catch (_) {}
                } else if (!state.on && isPhone() && myName() && signedInView()) {
                    enter();
                }
            }, 300);
        });
        window.addEventListener('iba:backgrounds-changed', () => { if (state.on) paintPhoneBg(); });
        // folding / unfolding switches between the cover and the main screen
        try {
            const mq = window.matchMedia(COVER_MQ);
            const repaint = () => { if (state.on) paintPhoneBg(); };
            if (mq.addEventListener) mq.addEventListener('change', repaint); else if (mq.addListener) mq.addListener(repaint);
        } catch (_) {}
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState !== 'visible' || !state.on) return;
            if (state.side === 'invoice' && state.tab === 'approve') loadInvoice(false);
            if (state.side === 'inventory' && state.tab === 'approve') loadInventory(false);
        });
        console.info(`%cIBA phone workspace ${VERSION} loaded`, 'color:#138A97;font-weight:700');
    }

    window.ibaPhone = {
        VERSION,
        enter, leave, refresh, setSide, setTab,
        isOn: () => state.on,
        approvals: () => ({ list: state.inv.list.slice(), qs: state.qs.slice(), loading: state.inv.loading, urgent: state.inv.list.filter((t) => A() && A().isUrgent(t)).length }),
        inventoryWaiting: () => state.stk.list.length,
        // 18.0.0 patch 489: used by the new phone view (js/iba-phone-next.js)
        inventoryApprovals: (force) => fetchInventoryApprovals(force),
        newPhoneInventoryApprovals: (force) => fetchInventoryApprovals(force, isSuperAdmin()),
        transfer: { run: runTransfer, requestedQty: requestedQty },
        goApprove: goApprove,
        openMessages,
        state: () => ({ side: state.side, tab: state.tab, invoices: state.inv.list.length, inventory: state.stk.list.length })
    };

    boot();
})();
