/* js/iba-desk.js — 18.0.0 patch 176 (martin): MY DESK, the work layer of the AI Office.
   The main system stays the data centre; My Desk shows only the work where Attention is the signed-in person:
     - URGENT · For Approval (own red box on top) and For Approval: tick boxes + "Approve ticked (N)" (one Yes),
       Reject one by one with a note. Uses window.ibaApprovals.decide (same routine as Active Task, own ESN).
     - For SRV, SRV Done, In Process, other tasks: the usual Active Task buttons (window.ibaTaskActions).
     - Transfer approval (the approver, normally E.Ali): grouped by TRF number. Tick whole TRFs ("Approve ticked
       TRFs"), or open a TRF and tick / change qty / reject single items. Uses handleTransferAction (Active Job).
       No other transfer steps are shown here.
     - INV / SRV open in the side panel (window.ibaPdfPanel, the person's own DC Files folder).
   No new Firebase reads: the lists come from window.ibaMyWork (Active Task + Inventory Active Job, already in memory).
   Each approve reads only that one invoice / transfer before saving (same as Active Task).
   Phone: the office card opens My Desk first (no 3D, no office timers); "View the office" loads the full office.
   PC: Office top bar "My Desk" and your own avatar open it over the office; Irwin also gets the count tiles + tools.
   window.ibaDesk.open({ inOffice }) / close() */
(function () {
    'use strict';
    if (window.ibaDesk) return;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (s) => String(s == null ? '' : s).trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' ');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    function me() { try { if (typeof currentApprover !== 'undefined' && currentApprover) return currentApprover; } catch (_) {} return window.currentApprover || {}; }
    function myName() { return String(me().Name || '').trim(); }
    function isSuper() { try { if (window.ibaTestAs) return false; return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
    function isPhone() { const b = document.body; return !!(b && (b.classList.contains('iba-mobile-ui') || b.classList.contains('iba-phone'))) || window.innerWidth < 700; }
    function money(v) { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && String(v).trim() !== '' ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
    function days(at) { const t = Number(at) || 0; if (!t) return null; return Math.max(0, Math.floor((Date.now() - t) / 864e5)); }
    function ageTxt(at) { const d = days(at); return d === null ? '' : d === 0 ? 'today' : d + ' day' + (d === 1 ? '' : 's'); }
    function list(name) { try { const v = (0, eval)(name); return Array.isArray(v) ? v : []; } catch (_) { return []; } }
    const userTasks = () => list('typeof userActiveTasks !== "undefined" ? userActiveTasks : []');
    const invTasks = () => list('typeof inventoryActiveTasks !== "undefined" ? inventoryActiveTasks : []');
    const fullOf = (t) => userTasks().find((x) => x && String(x.key || '') === String(t.key || '')) || null;
    function urgent(t) {
        const f = fullOf(t) || {}; const x = Object.assign({}, f, t, { note: t.note || f.note || '' });
        try { if (typeof window.ibaIsUrgent === 'function') return !!window.ibaIsUrgent(x); } catch (_) {}
        return x.urgent === true || /\burgent\b/i.test(String(x.note || ''));
    }
    function isApproval(t) {
        const st = norm(t.status);
        if (t.kind !== 'invoice' || (st !== 'for approval' && st !== 'ceo approval')) return false;
        const a = window.ibaApprovals;
        try { return a ? !!a.canDecide({ status: t.status, attention: t.attention }) : false; } catch (_) { return false; }
    }
    // the approver's step of a transfer / restock / usage / return (Admin authorizes)
    function isTrfApproval(j) { const s = norm(j.step); return s === 'pending admin' || s === 'pending'; }
    const GROUPS = [
        ['srv', 'For SRV', (t) => /^for srv$/.test(norm(t.status))],
        ['srvdone', 'SRV Done', (t) => norm(t.status) === 'srv done'],
        ['proc', 'In Process', (t) => norm(t.status) === 'in process'],
        ['foracc', 'For Accounts', (t) => norm(t.status) === 'for accounts'],
        ['other', 'Other tasks', () => true]
    ];

    // ---------- page ----------
    let root = null, S = { tasks: [], jobs: [], done: {}, inOffice: false, loading: false, at: 0 };
    function build() {
        if (root) return root;
        root = document.createElement('div');
        root.id = 'iba-desk'; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'My Desk');
        root.innerHTML = '<div class="ibd-top"><div class="ibd-title"><b>My Desk</b><span class="ibd-hello"></span></div>' +
            '<div class="ibd-ctl"><button type="button" data-d="iris" class="ibd-iris" title="Open IRIS">IRIS</button><button type="button" data-d="refresh">Refresh</button>' +
            '<button type="button" data-d="invoice-monitor" class="ibd-invoice-monitor" hidden>Open Invoice System</button><button type="button" data-d="office" class="ibd-office">View the office</button><button type="button" data-d="close" class="ibd-x">Close</button></div></div>' +
            '<div class="ibd-tiles" hidden></div><div class="ibd-body"></div><div class="ibd-toast" aria-live="polite"></div>';
        document.body.appendChild(root);
        root.addEventListener('click', (event) => {
            if (event.target.closest('[data-d="invoice-monitor"]')) window.ibaOfficeOpenInvoiceMonitor?.();
            else onClick(event);
        });
        root.addEventListener('change', onChange);
        root.addEventListener('submit', (e) => { const f = e.target.closest('.ibd-srvform'); if (!f) return; e.preventDefault(); const po = f.querySelector('.ibd-srvpo').value.replace(/\D/g, ''); if (po) srvFind(po); });
        document.addEventListener('keydown', (e) => { if (!root.hidden && e.key === 'Escape' && !document.body.classList.contains('iba-ai-acting')) close(); });
        return root;
    }
    function toast(h) { const t = root.querySelector('.ibd-toast'); t.innerHTML = h; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 4200); }

    async function load(fresh) {
        if (S.loading) return; S.loading = true;
        const body = root.querySelector('.ibd-body');
        if (!S.at) body.innerHTML = '<p class="ibd-empty">Loading your work…</p>';
        try {
            if (fresh) { try { if (typeof populateActiveTasks === 'function') await Promise.race([Promise.resolve(populateActiveTasks(false)), wait(9000)]); } catch (_) {} }
            const w = window.ibaMyWork ? await window.ibaMyWork(9000) : null;
            if (!w) { body.innerHTML = '<p class="ibd-empty">Your tasks are not ready yet. Wait a few seconds and press Refresh.</p>'; return; }
            S.tasks = (w.tasks || []).filter((t) => !S.done[t.key]);
            S.jobs = (w.jobs || []).filter((j) => !S.done[j.key] && isTrfApproval(j));
            S.at = Date.now();
            paint();
        } catch (e) { console.warn('My Desk: load failed', e); body.innerHTML = '<p class="ibd-empty">Could not load your work. Press Refresh.</p>'; }
        finally { S.loading = false; }
    }

    // ---------- p306 (martin): invoice no. for the SRV ----------
    // Copy inv no. on every invoice card, and (Super Admin) "SRV for any PO" box on top: one PO's invoice nos.
    // with Copy buttons, read from that one PO only (invoice_entries/PO + its Reception jobs), no big read.
    function invNoOf(t) { const f = fullOf(t) || {}; return String(t.invNumber || f.invNumber || t.ref || '').trim(); }
    function copyInvBtn(t) { const v = t.kind === 'invoice' ? invNoOf(t) : ''; return v ? '<button type="button" class="ibd-copy" data-copyinv="' + esc(v) + '" title="Copy the invoice no. (for the SRV)">Copy inv no.</button>' : ''; }
    function copySrvBtn(t) {
        const name = t.kind === 'invoice' && String(t.srvName || fullOf(t)?.srvName || '').trim();
        return name ? '<button type="button" class="ibd-copy" data-copysrv="' + esc(name) + '">Copy SRV name</button>' : '';
    }
    function accountsBtns(t, i) {
        if (!isSuper() || t.kind !== 'invoice' || !window.ibaAccountsFlow) return '';
        const status = norm(t.status);
        const button = (action, label) => `<button type="button" data-accounts="${action}" data-i="${i}">${label}</button>`;
        let html = status === 'in process' ? button('ceo', 'CEO Approval') : '';
        if (window.ibaAccountsFlow.canSend(status)) html += button('choose', 'For Accounts');
        return html;
    }
    function copyText(v, btn) {
        const done = () => { if (btn) { const o = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = o; }, 1200); } toast('Copied <b>' + esc(v) + '</b>'); };
        const old = () => { const a = document.createElement('textarea'); a.value = v; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (_) {} a.remove(); done(); };
        try { navigator.clipboard.writeText(v).then(done, old); } catch (_) { old(); }
    }
    const gv = (n) => { try { return (0, eval)('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
    async function invNosForPO(po) {
        po = String(po || '').replace(/\D/g, ''); const out = { po, vendor: '', site: '', list: [] }; if (!po) return out;
        const pd = (gv('allPOData') || {})[po] || {}; out.vendor = String(pd['Supplier Name'] || pd['Supplier Name:'] || ''); out.site = String(pd['Project ID'] || pd['Project ID:'] || '');
        let inv = null; const rf = gv('imReadPOInvoicesFresh'); try { if (typeof rf === 'function') inv = await rf(po); } catch (_) {}
        if (!inv) { const all = gv('allInvoiceData'); inv = (all && all[po]) || {}; }
        const closed = /^(with accounts|cancelled|paid|closed|original po|report approved)$/i;
        Object.keys(inv || {}).forEach((k) => { const v = inv[k] || {}; const no = String(v.invNumber || '').trim(); if (!no) return;
            if (!out.vendor) out.vendor = String(v.vendor_name || ''); if (!out.site) out.site = String(v.site_name || '');
            out.list.push({ no, what: [v.invEntryID, v.status, v.attention ? 'att ' + v.attention : ''].filter(Boolean).join(' · '), open: !closed.test(String(v.status || '').trim()), t: Number(v.lastUpdated) || Date.parse(v.invoiceDate || '') || 0 }); });
        try { const d = gv('db'); if (d && d.ref) { const sn = await d.ref('job_entries').orderByChild('po').equalTo(po).once('value'); const j = (sn && sn.val()) || {};
            Object.keys(j).forEach((k) => { const v = j[k] || {}; const no = String(v.ref || '').trim(); if (!no || v.convertedToInvoice || v.archived || !/^\s*invoice\s*$/i.test(String(v.for || ''))) return;
                out.list.push({ no, what: 'Reception · ' + (v.remarks || v.status || 'New Entry') + (v.attention ? ' · att ' + v.attention : ''), open: true, t: (Number(v.timestamp) || 0) + 1 }); }); } } catch (_) {}
        const seen = new Set(); out.list = out.list.filter((x) => !seen.has(x.no) && seen.add(x.no)).sort((a, b) => (b.open - a.open) || (b.t - a.t));
        return out;
    }
    window.ibaInvNosForPO = invNosForPO;
    function srvBoxHtml() {
        if (!isSuper()) return '';
        return '<section class="ibd-grp ibd-srvfind"><header><h3>SRV for any PO</h3><span class="ibd-n">copy the invoice no.</span></header>' +
            '<form class="ibd-srvform"><input type="text" inputmode="numeric" class="ibd-srvpo" placeholder="PO number, e.g. 67619" aria-label="PO number"><button type="submit">Find</button></form><div class="ibd-srvres"></div></section>';
    }
    async function srvFind(po) {
        const box = root.querySelector('.ibd-srvres'); if (!box) return;
        box.innerHTML = '<p class="ibd-empty"><i class="fa-solid fa-spinner fa-spin"></i> Reading PO ' + esc(po) + '…</p>';
        const r = await invNosForPO(po);
        if (!r.list.length) { box.innerHTML = '<p class="ibd-empty">No invoice no. found for PO ' + esc(r.po || po) + '.</p>'; return; }
        box.innerHTML = '<div class="ibd-c-main"><b>PO ' + esc(r.po) + (r.vendor ? ' · ' + esc(r.vendor) : '') + '</b><small>' + (r.site ? 'Site ' + esc(r.site) : '') + '</small></div><ul>' +
            r.list.map((x) => '<li class="ibd-card"><div class="ibd-c-main"><b>' + esc(x.no) + '</b><small>' + esc(x.what) + '</small></div><div class="ibd-acts"><button type="button" class="ibd-copy" data-copyinv="' + esc(x.no) + '">Copy</button></div></li>').join('') + '</ul>';
    }

    // ---------- cards ----------
    function pdfBtns(t, i) {
        if (!window.ibaPdfPanel || t.kind !== 'invoice') return '';
        const f = fullOf(t) || {}; const inv = t.invName || f.invName || '', srv = t.srvName || f.srvName || '';
        const ok = (name) => !!String(name || '').trim() && !/^(nil|n\/?a)$/i.test(String(name).trim());
        return [['INV', inv], ['SRV', srv]].filter(([kind, name]) => kind === "INV" || ok(name)).map(([kind, name]) =>
            `<button type="button" class="ibd-pdf" data-pdf="${kind}" data-i="${i}"${ok(name) ? '' : ' disabled title="No invoice scan"'}>${kind}</button>`).join('');
    }
    function head(t) {
        const bits = [t.ref, t.site ? 'Site ' + t.site : '', t.amount ? 'QAR ' + money(t.amount) : '', ageTxt(t.at)].filter(Boolean).map(esc).join(' · ');
        return '<div class="ibd-c-main"><b>PO ' + esc(t.po || '—') + (t.vendor ? ' · ' + esc(t.vendor) : '') + (urgent(t) ? ' <span class="ibd-urg">URGENT</span>' : '') + '</b><small>' + esc(t.status || '') + (bits ? ' · ' + bits : '') + '</small></div>';
    }
    function apvCard(t, i, g) {
        return '<li class="ibd-card" data-i="' + i + '"><label class="ibd-tick"><input type="checkbox" class="ibd-apv" data-g="' + g + '" data-i="' + i + '" checked aria-label="Tick PO ' + esc(t.po) + '"></label>' + head(t) +
            '<div class="ibd-acts">' + pdfBtns(t, i) + copyInvBtn(t) + '<button type="button" class="ibd-ok" data-apv1="' + i + '">Approve</button><button type="button" class="ibd-no" data-rej="' + i + '">Reject</button><button type="button" data-open="' + i + '">Open</button></div><div class="ibd-note"></div></li>';
    }
    function taskCard(t, i) {
        let acts = '';
        try { acts = (window.ibaTaskActions && window.ibaTaskActions.html(t, isPhone())) || ''; } catch (_) {}
        // the phone keeps SRV Done too (martin's sample)
        if (isPhone() && /^for srv$/.test(norm(t.status)) && acts.indexOf('data-task-act="srv"') === -1) {
            const q = esc(JSON.stringify({ key: t.key || '', po: t.po || '', ref: t.ref || '', kind: t.kind || '', status: t.status || '', vendor: t.vendor || '', at: t.at || 0 }));
            acts = '<button type="button" class="iba-ai-mini iba-ai-act is-srv" data-task-act="srv" data-task="' + q + '">SRV Done</button>' + acts;
        }
        return '<li class="ibd-card" data-i="' + i + '">' + head(t) + '<div class="ibd-acts">' + pdfBtns(t, i) + copyInvBtn(t) + copySrvBtn(t) + acts + accountsBtns(t, i) + '<button type="button" data-open="' + i + '">Open</button></div><div class="ibd-note"></div></li>';
    }
    function section(id, title, n, inner, foot, cls) {
        return '<section class="ibd-grp' + (cls ? ' ' + cls : '') + '" data-grp="' + id + '"><header><h3>' + title + '</h3><span class="ibd-n">' + n + '</span></header><ul>' + inner + '</ul>' + (foot || '') + '</section>';
    }
    function apvFoot(g, n) {
        return '<div class="ibd-foot"><button type="button" class="ibd-ok ibd-big" data-apvall="' + g + '">' + (g === 'u' ? 'Approve urgent' : 'Approve ticked') + ' (' + n + ')</button>' +
            '<div class="ibd-ask" data-ask="' + g + '" hidden><span></span><button type="button" class="ibd-ok" data-apvyes="' + g + '">Yes, approve</button><button type="button" data-apvno="' + g + '">Cancel</button></div></div>';
    }

    // transfers grouped by TRF number
    function trfGroups() {
        const by = new Map();
        S.jobs.forEach((j, i) => { const c = j.control || j.key; if (!by.has(c)) by.set(c, []); by.get(c).push(Object.assign({ i }, j)); });
        return [...by.entries()];
    }
    function trfHtml() {
        const gs = trfGroups(); if (!gs.length) return '';
        const n = S.jobs.length;
        const blocks = gs.map(([c, items]) => {
            const a = items[0];
            const rows = items.map((j) => '<div class="ibd-it" data-j="' + j.i + '"><label class="ibd-tick"><input type="checkbox" class="ibd-tri" data-c="' + esc(c) + '" data-j="' + j.i + '" checked></label>' +
                '<span class="ibd-it-n">' + esc(j.product || j.type || 'Item') + '</span><input class="ibd-qty" type="number" step="any" min="0" data-j="' + j.i + '" value="' + esc(j.qty || '') + '" aria-label="Approved qty for ' + esc(j.product || 'item') + '">' +
                '<button type="button" class="ibd-no ibd-sm" data-trej="' + j.i + '">Reject</button><div class="ibd-note"></div></div>').join('');
            return '<div class="ibd-trf" data-c="' + esc(c) + '"><div class="ibd-trf-h"><label class="ibd-tick"><input type="checkbox" class="ibd-trpick" data-c="' + esc(c) + '" checked></label>' +
                '<div class="ibd-c-main"><b>' + esc(a.type || 'Transfer') + ' ' + esc(c) + ' · ' + items.length + ' item' + (items.length === 1 ? '' : 's') + '</b><small>' +
                esc([(a.from || '?') + ' → ' + (a.to || '?'), a.requestor ? 'asked by ' + a.requestor : '', ageTxt(a.at)].filter(Boolean).join(' · ')) + '</small></div>' +
                '<button type="button" class="ibd-no ibd-sm" data-trejall="' + esc(c) + '">Reject TRF</button></div>' +
                '<details class="ibd-items"><summary>Pick items one by one</summary>' + rows +
                '<div class="ibd-foot"><button type="button" class="ibd-ok" data-trfitems="' + esc(c) + '">Approve ticked items (' + items.length + ')</button></div></details><div class="ibd-note"></div></div>';
        }).join('');
        return '<section class="ibd-grp is-trf" data-grp="trf"><header><h3>Transfer approval</h3><span class="ibd-n">' + gs.length + ' TRF · ' + n + ' item' + (n === 1 ? '' : 's') + '</span></header>' + blocks +
            '<div class="ibd-foot"><button type="button" class="ibd-ok ibd-big" data-trfall>Approve ticked TRFs (' + gs.length + ')</button>' +
            '<div class="ibd-ask" data-ask="trf" hidden><span></span><button type="button" class="ibd-ok" data-trfyes>Yes, approve</button><button type="button" data-apvno="trf">Cancel</button></div></div></section>';
    }

    function tilesHtml() {
        if (!S.inOffice || !isSuper() || !window.ibaOffice || !window.ibaOffice.summary) return '';
        let s = null; try { s = window.ibaOffice.summary(); } catch (_) {}
        if (!s) return '';
        const n = (id) => { const c = (s.cabs || []).find((q) => q.id === id); return c ? c.n : 0; };
        const T = [['tray', 'Under Review · your tray'], ['me', 'For Approval'], ['md', 'CEO Approval'], ['acc', 'With Accounts'], ['rtp', 'Ready to Print']];
        return T.map(([id, l]) => '<button type="button" class="ibd-tile" data-cab="' + id + '"><b>' + n(id) + '</b><span>' + l + '</span></button>').join('') +
            '<div class="ibd-tools"><button type="button" data-tool="csv">Copy Under Review CSV</button><button type="button" data-tool="accounts-csv">Copy With Accounts CSV</button><button type="button" data-tool="scan-inv">INV scan batch</button><button type="button" data-tool="scan-srv">SRV scan batch</button><button type="button" data-tool="queue">Which POs to pull</button><button type="button" data-tool="pull">Open PO Pull Out</button></div>';
    }

    function paint() {
        const t = S.tasks, apv = [], rest = [];
        t.forEach((x, i) => (isApproval(x) ? apv : rest).push(i));
        const urg = apv.filter((i) => urgent(t[i])), nor = apv.filter((i) => !urgent(t[i]));
        let h = '';
        if (urg.length) h += section('u', '⚠ URGENT · For Approval', urg.length, urg.map((i) => apvCard(t[i], i, 'u')).join(''), apvFoot('u', urg.length), 'is-urgent');
        if (nor.length) h += section('n', 'For Approval', nor.length, nor.map((i) => apvCard(t[i], i, 'n')).join(''), apvFoot('n', nor.length));
        h += trfHtml();
        const left = new Set(rest);
        GROUPS.forEach(([id, title, test]) => {
            const ids = [...left].filter((i) => test(t[i])); ids.forEach((i) => left.delete(i));
            if (ids.length) h += section(id, title, ids.length, ids.map((i) => taskCard(t[i], i)).join(''));
        });
        const total = t.length + S.jobs.length;
        if (!total) h = '<p class="ibd-empty">Nothing is waiting for you. ☕</p>';
        const keepSrv = root.querySelector('.ibd-srvfind');
        root.querySelector('.ibd-body').innerHTML = (keepSrv ? '<div class="ibd-srvslot"></div>' : srvBoxHtml()) + h;
        if (keepSrv) root.querySelector('.ibd-srvslot').replaceWith(keepSrv);
        const first = myName().replace(/^(?:engr?\.?|eng\.)\s*/i, '').split(/\s+/)[0] || '';
        const hr = new Date().getHours();
        root.querySelector('.ibd-hello').textContent = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + first : '') + ' · ' + total + ' thing' + (total === 1 ? '' : 's') + ' under your name';
        const tiles = root.querySelector('.ibd-tiles'), th = tilesHtml(); tiles.innerHTML = th; tiles.hidden = !th;
    }

    // ---------- actions ----------
    function cardNote(el, html, kind) { const n = el && el.querySelector(':scope > .ibd-note'); if (!n) return; n.className = 'ibd-note' + (kind ? ' is-' + kind : ''); n.innerHTML = html; }
    function markDone(el, html) { if (!el) return; el.classList.add('is-done'); el.querySelectorAll('input,button').forEach((b) => { b.disabled = true; }); cardNote(el, html, 'done'); }
    function ticked(g) { return [...root.querySelectorAll('.ibd-apv[data-g="' + g + '"]:checked')].map((c) => Number(c.dataset.i)); }
    function recount(g) {
        const b = root.querySelector('[data-apvall="' + g + '"]'); if (!b) return;
        const n = ticked(g).length; b.textContent = (g === 'u' ? 'Approve urgent' : 'Approve ticked') + ' (' + n + ')'; b.disabled = !n;
    }
    async function approveList(ids) {
        const apv = window.ibaApprovals; if (!apv || !apv.decide) { toast('Approvals are not loaded on this page. Refresh the app.'); return; }
        const results = [];
        for (const i of ids) {
            const t = S.tasks[i], li = root.querySelector('.ibd-card[data-i="' + i + '"]'); if (!t || S.done[t.key]) continue;
            cardNote(li, '<i class="fa-solid fa-spinner fa-spin"></i> Approving…');
            try { const r = await apv.decide(fullOf(t) || t, 'Approved', {}); results.push(r); S.done[t.key] = 1; markDone(li, '✓ Approved' + (r && r.esn ? ' · ESN ' + esc(r.esn) : '')); }
            catch (e) { cardNote(li, esc((e && e.message) || String(e)), 'error'); }
        }
        if (results.length) { try { apv.decisionToast(results); } catch (_) {} try { apv.refreshAfterDecision(); } catch (_) {} toast(results.length + ' approved. They went back to ' + esc(results[0].sender || 'the sender') + '.'); }
    }
    function askReject(el, onSend) {
        const n = el.querySelector(':scope > .ibd-note');
        n.className = 'ibd-note is-ask';
        n.innerHTML = '<textarea rows="2" placeholder="Why? The sender sees this note (required)"></textarea><div><button type="button" class="ibd-no" data-send>Send reject</button><button type="button" data-cancel>Cancel</button></div>';
        const ta = n.querySelector('textarea'); ta.focus();
        n.querySelector('[data-cancel]').onclick = () => { n.className = 'ibd-note'; n.innerHTML = ''; };
        n.querySelector('[data-send]').onclick = async () => { const note = ta.value.trim(); if (!note) { ta.focus(); ta.placeholder = 'Please write a note before rejecting'; return; } n.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving…'; await onSend(note); };
    }
    async function rejectOne(i, li) {
        const t = S.tasks[i], apv = window.ibaApprovals; if (!t || !apv) return;
        askReject(li, async (note) => {
            try { const r = await apv.decide(fullOf(t) || t, 'Rejected', { note }); S.done[t.key] = 1; markDone(li, '✗ Rejected, sent back to ' + esc((r && r.sender) || 'the sender')); try { apv.decisionToast([r]); apv.refreshAfterDecision(); } catch (_) {} }
            catch (e) { cardNote(li, esc((e && e.message) || String(e)), 'error'); }
        });
    }
    // one transfer line through the Active Job routine (reads that one transfer, then saves)
    async function trfDo(j, status, qty, note) {
        if (typeof window.handleTransferAction !== 'function') throw new Error('Inventory is not loaded on this page. Open Inventory once and try again.');
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        set('transfer-modal-key', j.key); set('transfer-modal-qty', qty == null ? (j.qty || '') : qty); set('transfer-modal-note', note || '');
        const ok = await window.handleTransferAction(status, { silent: true, skipConfirm: true, keepModalOpen: true, deferRefresh: true });
        if (!ok) throw new Error('Not saved. Open it in Active Job to see why.');
    }
    async function trfApprove(items) {
        let n = 0;
        for (const j of items) {
            const row = root.querySelector('.ibd-it[data-j="' + j.i + '"]'); if (S.done[j.key]) continue;
            const q = row ? row.querySelector('.ibd-qty') : null; const qty = q && q.value !== '' ? Number(q.value) : null;
            if (qty !== null && !(qty > 0)) { cardNote(row, 'Qty must be above 0 (or press Reject).', 'error'); continue; }
            cardNote(row, '<i class="fa-solid fa-spinner fa-spin"></i>');
            try { await trfDo(j, 'Approved', qty, ''); S.done[j.key] = 1; n++; markDone(row, '✓ Approved'); }
            catch (e) { cardNote(row, esc((e && e.message) || String(e)), 'error'); }
        }
        try { if (typeof populateActiveTasks === 'function') setTimeout(() => { try { Promise.resolve(populateActiveTasks()).catch(() => {}); } catch (_) {} }, 50); } catch (_) {}
        return n;
    }
    function trfItems(c) { return S.jobs.map((j, i) => Object.assign({ i }, j)).filter((j) => String(j.control || j.key) === String(c)); }
    function trfMark(c) { const box = root.querySelector('.ibd-trf[data-c="' + CSS.escape(c) + '"]'); if (!box) return; const left = trfItems(c).filter((j) => !S.done[j.key]).length; if (!left) markDone(box, '✓ Done'); }

    async function onClick(e) {
        const b = e.target.closest('button'); if (!b || b.disabled) return;
        const d = b.dataset;
        if (d.copyinv) return copyText(d.copyinv, b);
        if (d.copysrv) return copyText(d.copysrv, b);
        if (d.accounts) {
            const task = S.tasks[Number(d.i)], card = b.closest('.ibd-card');
            if (!task || !card || !isSuper()) return;
            if (d.accounts === 'choose') {
                cardNote(card, `<button type="button" data-accounts="wait" data-i="${Number(d.i)}">Wait for SRV PDF</button> <button type="button" data-accounts="nil" data-i="${Number(d.i)}">NIL — no scan</button>`, 'ask');
                return;
            }
            if (d.accounts === 'nil' && !confirm('No SRV scan is required. Move this invoice straight to With Accounts?')) return;
            if (d.accounts === 'ceo' && !confirm('Send this invoice for CEO Approval?')) return;
            b.disabled = true;
            try {
                const status = await window.ibaAccountsFlow.action({ ...task, ...(fullOf(task) || {}) }, d.accounts);
                if (status === 'For Accounts') { task.status = status; paint(); }
                else { S.tasks.splice(Number(d.i), 1); paint(); }
                toast('Saved · ' + esc(status));
                setTimeout(() => load(true), 1200);
            } catch (error) { b.disabled = false; cardNote(card, esc(error.message), 'error'); }
            return;
        }
        if (d.d === 'close') return close();
        if (d.d === 'refresh') { S.done = {}; return load(true); }
        if (d.d === 'iris') {
            if (S.inOffice && window.ibaOfficeOpenIris) { close(); return window.ibaOfficeOpenIris(); }
            return openIris();
        }
        if (d.d === 'office') { close(); if (window.ibaOfficeOpen) window.ibaOfficeOpen({ full: true }); return; }
        if (d.cab) { close(); if (window.ibaOfficeDesk) window.ibaOfficeDesk.openCab(d.cab); return; }
        if (d.tool) { if (!window.ibaOfficeDesk) return; if (!['csv', 'accounts-csv'].includes(d.tool)) close(); return window.ibaOfficeDesk.tool(d.tool); }
        if (d.pdf) { const t = S.tasks[Number(d.i)]; if (!t || !window.ibaPdfPanel) return; const f = fullOf(t) || {};
            return window.ibaPdfPanel.open({ kind: d.pdf, name: d.pdf === 'INV' ? (t.invName || f.invName) : (t.srvName || f.srvName), po: t.po, site: t.site, invEntryID: t.invEntryID || f.invEntryID || '', title: d.pdf + ' · PO ' + t.po }); }
        if (d.open !== undefined) { const t = S.tasks[Number(d.open)]; if (!t || !window.ibaTaskActions) return; close(); if (window.ibaOffice && window.ibaOffice.close) try { window.ibaOffice.close(); } catch (_) {}
            return window.ibaTaskActions.open({ key: t.key, po: t.po, ref: t.ref, kind: t.kind, status: t.status }); }
        if (d.taskAct && window.ibaTaskActions) { await window.ibaTaskActions.run(b); setTimeout(() => load(false), 1500); return; }
        if (d.apv1 !== undefined) return approveList([Number(d.apv1)]);
        if (d.rej !== undefined) return rejectOne(Number(d.rej), b.closest('.ibd-card'));
        if (d.apvall) { const ids = ticked(d.apvall); if (!ids.length) return; const ask = root.querySelector('[data-ask="' + d.apvall + '"]');
            const sum = ids.reduce((s, i) => s + (Number(String(S.tasks[i].amount || '').replace(/,/g, '')) || 0), 0);
            ask.querySelector('span').textContent = 'Approve ' + ids.length + (d.apvall === 'u' ? ' urgent' : '') + ' invoice' + (ids.length === 1 ? '' : 's') + (sum ? ', total QAR ' + money(sum) : '') + '?'; ask.hidden = false; return; }
        if (d.apvno) { const a = root.querySelector('[data-ask="' + d.apvno + '"]'); if (a) a.hidden = true; return; }
        if (d.apvyes) { const g = d.apvyes; root.querySelector('[data-ask="' + g + '"]').hidden = true; b.disabled = true; await approveList(ticked(g)); recount(g); return; }
        // transfers
        if (d.trfall !== undefined) { const cs = [...root.querySelectorAll('.ibd-trpick:checked')].map((c) => c.dataset.c); if (!cs.length) return;
            const n = cs.reduce((s, c) => s + trfItems(c).filter((j) => !S.done[j.key]).length, 0);
            const ask = root.querySelector('[data-ask="trf"]'); ask.querySelector('span').textContent = 'Approve ' + cs.length + ' TRF' + (cs.length === 1 ? '' : 's') + ' (' + cs.join(', ') + '), ' + n + ' item' + (n === 1 ? '' : 's') + '?'; ask.hidden = false; return; }
        if (d.trfyes !== undefined) { root.querySelector('[data-ask="trf"]').hidden = true; const cs = [...root.querySelectorAll('.ibd-trpick:checked')].map((c) => c.dataset.c);
            let n = 0; for (const c of cs) { n += await trfApprove(trfItems(c)); trfMark(c); } toast(n + ' transfer item' + (n === 1 ? '' : 's') + ' approved. Stock moves as usual (deducted at the source now).'); return; }
        if (d.trfitems) { const c = d.trfitems; const pick = new Set([...root.querySelectorAll('.ibd-tri[data-c="' + CSS.escape(c) + '"]:checked')].map((x) => Number(x.dataset.j)));
            const items = trfItems(c).filter((j) => pick.has(j.i)); if (!items.length) return; b.disabled = true; const n = await trfApprove(items); trfMark(c); b.disabled = false; toast(n + ' item' + (n === 1 ? '' : 's') + ' of ' + esc(c) + ' approved. Unticked items stay waiting.'); return; }
        if (d.trej !== undefined) { const j = Object.assign({ i: Number(d.trej) }, S.jobs[Number(d.trej)]); const row = b.closest('.ibd-it');
            askReject(row, async (note) => { try { await trfDo(j, 'Rejected', null, note); S.done[j.key] = 1; markDone(row, '✗ Rejected'); trfMark(String(j.control || j.key)); } catch (er) { cardNote(row, esc(er.message || String(er)), 'error'); } }); return; }
        if (d.trejall) { const c = d.trejall, box = b.closest('.ibd-trf');
            askReject(box, async (note) => { let n = 0; for (const j of trfItems(c)) { if (S.done[j.key]) continue; try { await trfDo(j, 'Rejected', null, note); S.done[j.key] = 1; n++; } catch (_) {} }
                try { if (typeof populateActiveTasks === 'function') populateActiveTasks(); } catch (_) {} markDone(box, '✗ ' + n + ' item' + (n === 1 ? '' : 's') + ' rejected'); }); return; }
    }
    function onChange(e) {
        const c = e.target;
        if (c.classList.contains('ibd-apv')) return recount(c.dataset.g);
        if (c.classList.contains('ibd-trpick')) { const n = root.querySelectorAll('.ibd-trpick:checked').length; const b = root.querySelector('[data-trfall]'); if (b) { b.textContent = 'Approve ticked TRFs (' + n + ')'; b.disabled = !n; } return; }
        if (c.classList.contains('ibd-tri')) { const cc = c.dataset.c; const n = root.querySelectorAll('.ibd-tri[data-c="' + CSS.escape(cc) + '"]:checked').length; const b = root.querySelector('[data-trfitems="' + CSS.escape(cc) + '"]'); if (b) { b.textContent = 'Approve ticked items (' + n + ')'; b.disabled = !n; } }
    }

    // IRIS sits on top of the office / desk only while it is open (the round IRIS button is hidden there)
    function openIris() {
        const fab = document.getElementById('iba-ai-fab'); if (!fab) { toast('IRIS is not loaded on this page.'); return; }
        document.body.classList.add('iba-ai-front');
        fab.click();
        clearInterval(openIris.t);
        openIris.t = setInterval(() => { const p = document.getElementById('iba-ai-panel'); if (!p || p.hidden) { document.body.classList.remove('iba-ai-front'); clearInterval(openIris.t); } }, 700);
    }
    window.ibaOpenIrisFront = openIris;

    function open(opts) {
        opts = opts || {};
        build();
        S.inOffice = !!opts.inOffice;
        root.classList.toggle('is-phone', isPhone());
        root.classList.toggle('in-office', S.inOffice);
        root.querySelector('.ibd-invoice-monitor').hidden = !S.inOffice || !window.ibaOfficeOpenInvoiceMonitor;
        root.querySelector('.ibd-office').hidden = S.inOffice || (isPhone() && !isSuper()); // the guest office is PC only (p172)
        root.hidden = false; document.body.classList.add('iba-desk-on');
        if (S.at) paint();
        load(false).then(() => { if (opts.srvPo && root.querySelector('.ibd-srvpo')) { root.querySelector('.ibd-srvpo').value = opts.srvPo; srvFind(opts.srvPo); } });
    }
    function close() { if (!root) return; root.hidden = true; document.body.classList.remove('iba-desk-on'); }
    window.ibaDesk = { open, close, refresh: () => load(true), isOpen: () => !!root && !root.hidden };
})();
