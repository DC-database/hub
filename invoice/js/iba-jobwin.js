/* ==========================================================================
   js/iba-jobwin.js - 18.0.0 patch 573 (martin, 16-Dec-2026)
   Add New Job / New Invoice / New Requisition (#standard-job-modal) opens like
   the Direct window: centred on the whole screen, over everything, page dimmed,
   and it can be moved by its title bar. Each new opening starts centred again.
   Not in the AI Office (it has its own lift / + window docking).
   ========================================================================== */
(function () {
    'use strict';
    const S = 'html body.iba-shell-on.iba-add-job-page:not(.iba-off-jobup):not(.iba-aw-dock):not(#iba-no1):not(#iba-no2):not(#iba-no3) #standard-job-modal#standard-job-modal:not(.hidden)';
    const css = document.createElement('style'); css.id = 'iba-jobwin-css';
    css.textContent = '@layer iba-ui{' +
        S + '{position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;width:auto!important;height:auto!important;z-index:2147481400!important;background:rgba(4,10,16,.45)!important;padding:20px!important;display:flex!important;align-items:center!important;justify-content:center!important;margin:0!important}' +
        S + '>.modal-container{margin:0!important;position:relative!important;left:auto!important;top:auto!important;transform:translate(var(--jm-x,0px),var(--jm-y,0px))!important;max-height:calc(100vh - 40px)!important}' +
        S + '>.modal-container>.modal-header{cursor:move!important;user-select:none}' +
        'html body #standard-job-modal#standard-job-modal.iba-ni-add #job-group-container#job-group-container{display:none!important}' + // p573: type asked in a pop-up
        '}';
    document.head.appendChild(css);
    const m = () => document.getElementById('standard-job-modal');
    let wasOpen = false;
    setInterval(() => { const el = m(); const open = !!(el && !el.classList.contains('hidden')); if (open && !wasOpen && el) { el.style.removeProperty('--jm-x'); el.style.removeProperty('--jm-y'); } wasOpen = open; }, 300);
    let drag = null;
    document.addEventListener('mousedown', (e) => {
        const el = m(); if (!el || el.classList.contains('hidden') || e.button !== 0) return;
        const h = e.target.closest && e.target.closest('#standard-job-modal > .modal-container > .modal-header');
        if (!h || e.target.closest('button, input, select, a')) return;
        if (document.body.classList.contains('iba-off-jobup') || document.body.classList.contains('iba-aw-dock')) return;
        const x = parseFloat(el.style.getPropertyValue('--jm-x')) || 0, y = parseFloat(el.style.getPropertyValue('--jm-y')) || 0;
        drag = { el, sx: e.clientX, sy: e.clientY, x, y };
        e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
        if (!drag) return;
        const box = drag.el.querySelector('.modal-container'), r = box ? box.getBoundingClientRect() : null;
        let x = drag.x + e.clientX - drag.sx, y = drag.y + e.clientY - drag.sy;
        if (r) { // keep the title bar on screen
            const bx = r.left - (parseFloat(drag.el.style.getPropertyValue('--jm-x')) || 0), by = r.top - (parseFloat(drag.el.style.getPropertyValue('--jm-y')) || 0);
            x = Math.min(Math.max(x, 80 - bx - r.width), innerWidth - 80 - bx);
            y = Math.min(Math.max(y, -by), innerHeight - 50 - by);
        }
        drag.el.style.setProperty('--jm-x', x + 'px'); drag.el.style.setProperty('--jm-y', y + 'px');
    });
    document.addEventListener('mouseup', () => { drag = null; });
    // 18.0.0 patch 584 (martin): Esc closes Add New Job / New Invoice / New Requisition, like the Direct window.
    // An open list inside it (vendor suggestions, a dropdown) or a pop-up on top closes first; the next Esc closes the form.
    let listOpen = false;
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        listOpen = !!document.querySelector('.vendor-suggest-portal:not(.hidden), #standard-job-modal .choices.is-open, #iba-ni-type');
    }, true);
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented || listOpen) return;
        const el = m(); if (!el || el.classList.contains('hidden')) return;
        const t = e.target;
        if (t && t !== document.body && t !== document.documentElement && !el.contains(t)) return; // a pop-up of its own had the key
        if (document.querySelector('#history-modal:not(.hidden), #iba-dir-dim:not([hidden]), #iba-hr-dim:not([hidden])')) return;
        e.preventDefault();
        if (typeof window.closeStandardJobModal === 'function') window.closeStandardJobModal(); else el.classList.add('hidden');
    });
})();
