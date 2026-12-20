/* ==========================================================================
   js/iba-1705-ver.js — 17.0.5 patch 27
   Settings shows which version and patch this page is running
   (window.IBA_PATCH in index.html), and "Check now" reads index.html on
   the server (no Firebase) to say if a newer patch has been uploaded.
   Every upload: bump window.IBA_PATCH / IBA_PATCH_DATE in index.html.
   ========================================================================== */
(function () {
    'use strict';
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mine = () => ({ ver: String(window.IBA_SYSTEM_VERSION || ''), patch: String(window.IBA_PATCH || ''), date: String(window.IBA_PATCH_DATE || '') });
    const label = (v) => (v.patch ? 'Version ' + v.ver + ' · patch ' + v.patch : 'Version ' + v.ver);

    function card() {
        const v = mine();
        return '<div class="settings-card-header compact">' +
            '<div class="settings-card-icon"><i class="fa-solid fa-code-branch"></i></div>' +
            '<div><h2>System Version</h2><p>The version and patch this page is running.</p></div></div>' +
            '<div class="iba-ver-body"><b class="iba-ver-now">' + esc(label(v)) + '</b>' +
            (v.date ? '<small>Updated ' + esc(v.date) + '</small>' : '') +
            '<p class="iba-ver-msg" data-ver-msg></p>' +
            '<button type="button" class="secondary-btn settings-audio-btn" data-ver-check><i class="fa-solid fa-rotate"></i> Check now</button> <a href="PATCH.txt" target="_blank" rel="noopener" data-ver-notes>Patch notes</a></div>';
    }
    function paint() {
        const sec = document.getElementById('wd-settings');
        const grid = sec && sec.querySelector('.settings-grid');
        if (!grid || document.getElementById('iba-ver-card')) return;
        const el = document.createElement('div');
        el.id = 'iba-ver-card';
        el.className = 'settings-card settings-audio-card iba-ver-card';
        el.innerHTML = card();
        const audio = grid.querySelector('.settings-audio-card');
        if (audio && audio.nextSibling) grid.insertBefore(el, audio.nextSibling); else grid.appendChild(el);
    }
    async function check(btn) {
        const box = document.getElementById('iba-ver-card');
        const msg = box && box.querySelector('[data-ver-msg]');
        if (!msg) return;
        btn.disabled = true;
        msg.className = 'iba-ver-msg';
        msg.textContent = 'Checking…';
        try {
            const r = await fetch('index.html?ibaVer=' + Date.now(), { cache: 'no-store' });
            const t = await r.text();
            const m = t.match(/IBA_PATCH\s*=\s*['"]([^'"]*)['"]/);
            const sv = t.match(/IBA_SYSTEM_VERSION\s*=\s*['"]([^'"]*)['"]/);
            const srv = { ver: sv ? sv[1] : '', patch: m ? m[1] : '' };
            const v = mine();
            if (srv.ver === v.ver && srv.patch === v.patch) {
                msg.classList.add('is-ok');
                msg.textContent = 'You are on the latest upload.';
            } else {
                msg.classList.add('is-new');
                msg.innerHTML = 'A newer upload is on the server: <b>' + esc(label(srv)) + '</b>. <button type="button" data-ver-reload>Reload now</button>';
            }
        } catch (err) {
            msg.textContent = 'Could not check now (no connection?).';
        }
        btn.disabled = false;
    }
    // p285 (martin): "Patch notes" shows only what changed in THIS patch, not the whole history (full file one click away)
    async function notes() {
        const v = mine(); let text = '';
        if (location.protocol !== 'file:') {
            try {
                const response = await fetch('PATCH.txt?ibaVer=' + Date.now(), { cache: 'no-store' });
                if (response.ok) text = await response.text();
            } catch (_) {}
        }
        const parts = text.split(/\r?\n(?=\d+\.\d+\.\d+ patch )/);
        const head = (b) => (b.match(/^\d+\.\d+\.\d+ patch (\S+)/) || [])[1];
        const inline = window.IBA_CURRENT_PATCH_NOTES;
        const block = parts.find((b) => head(b.trim()) === v.patch) ||
            (inline?.patch === v.patch ? inline.text : '') || 'No patch notes found.';
        document.getElementById('iba-ver-notes')?.remove();
        const d = document.createElement('div'); d.id = 'iba-ver-notes';
        d.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(5,10,18,.6);display:grid;place-items:center;padding:16px';
        d.innerHTML = '<div style="background:#101826;color:#EEF2F7;border:1px solid #2a3a52;border-radius:14px;max-width:760px;width:100%;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,.5)">' +
            '<div style="display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid #2a3a52"><b style="flex:1;color:#E3C98A">What changed in patch ' + esc(head(block.trim()) || v.patch) + '</b>' +
            '<a href="PATCH.txt" target="_blank" rel="noopener" style="color:#8fc7ff;font-size:13px">All patches</a><button type="button" data-ver-close style="background:none;border:0;color:#EEF2F7;font-size:20px;cursor:pointer">&times;</button></div>' +
            '<pre style="margin:0;padding:14px 16px;overflow:auto;white-space:pre-wrap;font:13px/1.5 Consolas,monospace">' + esc(block.trim()) + '</pre></div>';
        d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-ver-close]')) d.remove(); });
        document.body.appendChild(d);
    }
    document.addEventListener('click', (e) => {
        const n = e.target && e.target.closest ? e.target.closest('a[data-ver-notes]') : null;
        if (n && !e.ctrlKey && !e.metaKey) { e.preventDefault(); notes(); return; }
        const t = e.target && e.target.closest ? e.target.closest('[data-ver-check], [data-ver-reload]') : null;
        if (!t) return;
        e.preventDefault();
        if (t.hasAttribute('data-ver-reload')) { location.reload(); return; }
        check(t);
    });
    function start() {
        paint();
        // Settings may be drawn again: put the card back when needed
        try { new MutationObserver(() => { if (!document.getElementById('iba-ver-card')) paint(); }).observe(document.body, { childList: true, subtree: true }); } catch (_) {}
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.ibaVersion = { mine, notes, check: () => { const b = document.querySelector('[data-ver-check]'); if (b) check(b); } };
})();
