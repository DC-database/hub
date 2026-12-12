/* ==========================================================================
   Explicit corrections to Invoice Status History. Routine status writes keep
   their history entries, even when several workflow steps happen together.
   A Super Admin can remove a mistaken line from the history after confirming.
   ========================================================================== */
(function () {
    'use strict';

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (s) => String(s || '').trim().toLowerCase();
    function idb() { try { return (typeof invoiceDb !== 'undefined' && invoiceDb && invoiceDb.ref) ? invoiceDb : null; } catch (_) { return null; } }
    function isSuper() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
    function toast(msg, tone) { try { if (typeof window.ibaToast === 'function') return window.ibaToast(msg, tone || 'success'); } catch (_) {} }

    // ---- pop-up (same glass box as the other IBA pop-ups) -----------------
    function ask(o) {
        return new Promise((done) => {
            const old = document.getElementById('iba-hf-pop');
            if (old) old.remove();
            const w = document.createElement('div');
            w.id = 'iba-hf-pop';
            w.className = 'iba-pb-layer';
            w.innerHTML = '<div class="iba-pb-box" role="alertdialog" aria-modal="true" aria-labelledby="iba-hf-t" style="width:min(520px,100%)">' +
                '<div class="iba-pb-head"><b id="iba-hf-t"><i class="fa-solid ' + (o.icon || 'fa-clock-rotate-left') + '"></i> ' + esc(o.title) + '</b></div>' +
                '<div class="iba-pb-sub">' + o.html + '</div>' +
                '<div class="iba-pb-foot"><span></span><button type="button" data-no>' + esc(o.no) + '</button>' +
                '<button type="button" data-yes class="is-main"' + (o.danger ? ' style="background:rgba(220,53,69,.6) !important;border-color:rgba(255,107,107,.85) !important;color:#fff !important"' : '') + '>' + esc(o.yes) + '</button></div></div>';
            document.body.appendChild(w);
            const end = (v) => { w.remove(); done(v); };
            w.addEventListener('click', (e) => {
                if (e.target === w) return end(false);
                const b = e.target.closest('button');
                if (b) end(b.hasAttribute('data-yes'));
            });
            w.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } });
            setTimeout(() => { const n = w.querySelector('[data-no]'); if (n) n.focus(); }, 0); // Enter never confirms by mistake
        });
    }

    // ---- Remove a line from Invoice Status History -----------------------
    let shown = null; // { po, key }
    function fmt(ts) { try { if (typeof ibaHistoryFormatTime === 'function') return ibaHistoryFormatTime(ts); } catch (_) {} return ''; }
    async function addTrash(po, key) {
        if (!isSuper()) return;
        const d = idb();
        const tbody = document.getElementById('history-table-body');
        if (!d || !tbody) return;
        let snap;
        try { snap = await d.ref('invoice_entries/' + po + '/' + key + '/history').once('value'); } catch (_) { return; }
        const lines = [];
        snap.forEach((c) => { const v = c.val() || {}; lines.push({ k: c.key, label: norm(v.action || v.status || 'Status Updated'), time: fmt(v.timestamp), used: false }); });
        tbody.querySelectorAll('tr.history-row').forEach((tr) => {
            if (tr.querySelector('[data-hf-del]')) return;
            const pill = tr.querySelector('.history-status-pill');
            const date = tr.querySelector('.history-date-chip');
            if (!pill || !date) return;
            const label = norm(pill.textContent), time = String(date.textContent || '').trim();
            const hit = lines.find((l) => !l.used && l.label === label && l.time === time);
            if (!hit) return; // e.g. the "current status" line that is not saved in the history
            hit.used = true;
            const cell = tr.querySelector('.history-status-cell') || tr.cells[0];
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'iba-hf-del';
            b.setAttribute('data-hf-del', hit.k);
            b.title = 'Remove this line (wrong status)';
            b.innerHTML = '<i class="fa-solid fa-trash-can"></i>';
            if (pill.parentNode === cell) pill.insertAdjacentElement('afterend', b); else cell.appendChild(b);
        });
    }
    document.addEventListener('click', async (e) => {
        const b = e.target.closest && e.target.closest('[data-hf-del]');
        if (!b || !shown || !isSuper()) return;
        e.preventDefault();
        e.stopPropagation();
        const { po, key } = shown;
        const historyKey = b.getAttribute('data-hf-del');
        const tr = b.closest('tr');
        const st = tr && tr.querySelector('.history-status-pill') ? tr.querySelector('.history-status-pill').textContent.trim() : 'this line';
        const tm = tr && tr.querySelector('.history-date-chip') ? tr.querySelector('.history-date-chip').textContent.trim() : '';
        const yes = await ask({
            title: 'Remove this history line?', icon: 'fa-trash-can', danger: true,
            html: '<p>Remove <b>' + esc(st) + '</b>' + (tm ? ' (' + esc(tm) + ')' : '') + ' from the history of PO ' + esc(po) + '?</p><p>Only the history line is removed. The invoice status itself does not change.</p>',
            yes: 'Remove', no: 'Cancel'
        });
        if (!yes || !isSuper()) return;
        const d = idb();
        if (!d) return;
        try {
            await d.ref('invoice_entries/' + po + '/' + key + '/history/' + historyKey).remove();
            toast('History line removed.');
            if (shown?.po === po && shown?.key === key && typeof window.showInvoiceHistory === 'function') window.showInvoiceHistory(po, key);
        } catch (err) { toast('Could not remove: ' + ((err && err.message) || err), 'error'); }
    }, true);

    function wrapShow() {
        const orig = window.showInvoiceHistory;
        if (typeof orig !== 'function' || orig.__ibaHistFix) return !!(orig && orig.__ibaHistFix);
        const w = async function (po, key) {
            shown = { po: po, key: key };
            const r = await orig.apply(this, arguments);
            try { await addTrash(po, key); } catch (_) {}
            return r;
        };
        w.__ibaHistFix = true;
        window.showInvoiceHistory = w;
        return true;
    }
    if (!wrapShow()) document.addEventListener('DOMContentLoaded', wrapShow);
})();
