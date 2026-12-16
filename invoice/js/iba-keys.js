/* ==========================================================================
   js/iba-keys.js - 18.0.0 patch 573 (martin, 16-Dec-2026)
   Number-key shortcuts for the Super Admin:
     main system: 1 Invoice Entry, 2 Batch Entry, 3 Summary Note, 4 Invoice Records
     AI Office:   5 the green + window (1-4 do nothing there)
   Top-row numbers and the numpad (Num Lock on) both work. Never while typing in a
   box, never while a pop-up / window is open (Reception's type pop-up keeps 1-4).
   ========================================================================== */
(function () {
    'use strict';
    const PAGES = { 1: 'im-invoice-entry', 2: 'im-batch-entry', 3: 'im-summary-note', 4: 'im-reporting' };
    function isSuper() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
    function typing(t) { return !!(t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName || ''))); }
    function shown(el) { return !!(el && !el.hidden && !el.classList.contains('hidden') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'); }
    function popupOpen() {
        if (document.getElementById('iba-ni-type')) return true;
        const list = document.querySelectorAll('.modal-overlay, [role="dialog"], [aria-modal="true"], #iba-addwin, .iba-hr-dim, .iba-hr-win');
        for (const el of list) if (shown(el) && !(el.closest && el.closest('#iba-office') && el.id === 'iba-office')) return true;
        return false;
    }
    document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
        const n = ['1', '2', '3', '4', '5'].indexOf(e.key) + 1;
        if (!n || typing(e.target) || typing(document.activeElement) || !isSuper() || popupOpen()) return;
        const office = document.body.classList.contains('iba-office-on');
        if (office) {
            if (n !== 5 || !window.ibaOfficeHud || typeof window.ibaOfficeHud.addWin !== 'function') return;
            e.preventDefault(); window.ibaOfficeHud.addWin(); return;
        }
        const id = PAGES[n]; if (!id) return;
        e.preventDefault();
        if (typeof window.ibaOpenShellPage === 'function') { try { window.ibaOpenShellPage(id); return; } catch (_) {} }
        const b = document.querySelector('[data-iba-nav="' + id + '"]'); if (b) b.click();
    });
})();
