/* 18.0.0 patch 697 (martin): PO details read the OneDrive CSV folder first.
   Order for POVALUE2.csv, ECommit.csv and ECommit2.csv:
     1. the CSV folder on this PC (OneDrive - IBA > DC Files > CSV), the same folder the Reports bot uses
        (IndexedDB "iba-reports" / kv "dir", so a folder picked there works here too);
     2. the GitHub copy (as before) when the folder is not set / not allowed / has no such file,
        or when the GitHub upload is newer than the OneDrive file and differs from it;
     3. progress-po for one PO (unchanged, js/iba-1705-addpo.js).
   Only the Super Admin on a desktop PC, and only where the folder is set (martin's PC for now). Everyone else: GitHub as before.
   A small chip at the bottom centre (a dot after 6 s, patch 735) shows the source + file date; click it for details / Allow folder / Reload.
   Hooks: app-data-cache.js fetchCsvTextWithFallback() asks ibaLocalCsv.text() first and calls ibaLocalCsv.note() after a GitHub read;
   imRefreshPOVALUE2CsvNowInternal() reloads when ibaLocalCsv.newer() says the OneDrive file changed;
   app-invoice-entry-search.js asks ibaLocalCsv.githubPO() when a PO is not in the OneDrive file. */
(function () {
    'use strict';
    if (window.ibaLocalCsv) return;

    const CANON = { 'povalue2.csv': 'POVALUE2.csv', 'ecommit.csv': 'ECommit.csv', 'ecommit2.csv': 'ECommit2.csv' };
    const LABEL = { 'povalue2.csv': 'PO list (POVALUE2)', 'ecommit.csv': 'ECommit', 'ecommit2.csv': 'Packing slips (ECommit2)' };
    /* 18.0.0 patch 734: ECommit / ECommit2 load only when a screen needs them; say which one. */
    const WHEN = { 'ecommit.csv': 'loads when you search a PO in Invoice Records, or open Batch Entry', 'ecommit2.csv': 'loads when you press "Find packing slip" (Invoice Entry, New Invoice, Batch Entry)' };
    const RAW = 'https://raw.githubusercontent.com/DC-database/hub/main/';
    const API = 'https://api.github.com/repos/DC-database/hub/commits?per_page=1&path=';
    const TEN_MIN = 10 * 60 * 1000;

    const isSuper = () => !!(document.body && document.body.classList.contains('iba-is-super-admin'));
    const isPhone = () => { try { return window.matchMedia('(max-width: 760px)').matches; } catch (_) { return false; } };
    const keyOf = (name) => String(name || '').toLowerCase().split('/').pop().split('?')[0].trim();
    const on = () => !!window.showDirectoryPicker && isSuper() && !isPhone();

    const src = {};      // key -> { from: 'OneDrive' | 'GitHub', date, why }
    const ghDates = {};  // key -> { t, at }
    let dir = null, dirRead = false, perm = '';

    /* ---------- folder handle (shared with the Reports bot) ---------- */
    function idb() {
        return new Promise((res, rej) => {
            const r = indexedDB.open('iba-reports', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
        });
    }
    async function kv(key, val) {
        const db = await idb();
        return new Promise((res) => {
            const tx = db.transaction('kv', val === undefined ? 'readonly' : 'readwrite');
            const st = tx.objectStore('kv');
            const r = val === undefined ? st.get(key) : st.put(val, key);
            r.onsuccess = () => res(r.result); r.onerror = () => res(null);
        });
    }
    async function handle() {
        if (dir || dirRead) return dir;
        dirRead = true;
        try { dir = (await kv('dir')) || null; } catch (_) { dir = null; }
        return dir;
    }
    async function access(ask) {
        const h = await handle();
        if (!h) { perm = 'none'; return false; }
        let p = 'prompt';
        try { p = await h.queryPermission({ mode: 'read' }); } catch (_) {}
        if (p !== 'granted' && ask) { try { p = await h.requestPermission({ mode: 'read' }); } catch (_) {} }
        if (p !== perm) { perm = p; paint(); }
        return p === 'granted';
    }
    async function fileOf(key) {
        const want = key.toLowerCase();
        for await (const [n, h] of dir.entries()) {
            if (h.kind === 'file' && n.toLowerCase() === want) return h.getFile();
        }
        return null;
    }

    /* ---------- GitHub upload date (one small call per file, kept 10 min) ---------- */
    async function ghDate(key) {
        const c = ghDates[key];
        if (c && Date.now() - c.at < TEN_MIN) return c.t;
        let t = null;
        try {
            const r = await fetch(API + encodeURIComponent(CANON[key]), { cache: 'no-store' });
            if (r.ok) {
                const j = await r.json();
                const d = j && j[0] && j[0].commit && (j[0].commit.committer || j[0].commit.author);
                t = d && d.date ? Date.parse(d.date) : null;
            }
        } catch (_) {}
        ghDates[key] = { t, at: Date.now() };
        return t;
    }
    /* Same file as on GitHub? Compares the last 4 KB (a plain byte range, no preflight).
       { same: true } | { same: false } | { full: text } when GitHub sent the whole file anyway. */
    async function sameAsGitHub(key, f) {
        const start = Math.max(0, f.size - 4096);
        try {
            const r = await fetch(RAW + CANON[key] + '?v=' + Date.now(), { cache: 'no-store', headers: { Range: 'bytes=' + start + '-' } });
            if (r.status === 416) return { same: false };
            if (r.status === 200) return { full: await r.text() };
            if (r.status !== 206) return null;
            const a = new Uint8Array(await r.arrayBuffer());
            const b = new Uint8Array(await f.slice(start).arrayBuffer());
            if (a.length !== b.length) return { same: false };
            for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return { same: false };
            return { same: true };
        } catch (_) { return null; }
    }

    /* ---------- 1st source: the OneDrive folder ---------- */
    async function text(name) {
        const key = keyOf(name);
        if (!CANON[key] || !on() || window.__ibaLocalCsvSkip) return null;
        if (!(await access(false))) {
            if (dir) src[key] = { from: 'GitHub', why: 'CSV folder not allowed yet on this visit' };
            return null;
        }
        let f = null;
        try { f = await fileOf(key); } catch (_) { f = null; }
        if (!f) { src[key] = { from: 'GitHub', why: 'not found in the CSV folder' }; paint(); return null; }
        const gt = await ghDate(key);
        if (gt && gt > f.lastModified + 60 * 1000) {
            const s = await sameAsGitHub(key, f);
            if (s && s.full) { src[key] = { from: 'GitHub', date: gt, why: 'GitHub upload is newer than the OneDrive file' }; paint(); return s.full; }
            if (s && s.same === false) { src[key] = { from: 'GitHub', date: gt, why: 'GitHub upload is newer than the OneDrive file' }; paint(); return null; }
        }
        const t = await f.text();
        src[key] = { from: 'OneDrive', date: f.lastModified, why: '' };
        console.log('[local CSV] ' + CANON[key] + ' read from the OneDrive CSV folder (' + fmt(f.lastModified) + ').');
        paint();
        return t;
    }
    /* called after a GitHub read */
    function note(name) {
        const key = keyOf(name);
        if (!CANON[key] || !isSuper() || window.__ibaLocalCsvSkip) return;
        const prev = src[key];
        const why = prev && prev.from === 'GitHub' ? prev.why : (dir ? '' : 'no CSV folder set on this PC');
        src[key] = { from: 'GitHub', date: prev && prev.from === 'GitHub' ? prev.date : null, why };
        paint();
        if (!src[key].date) ghDate(key).then((t) => { if (src[key] && src[key].from === 'GitHub' && !src[key].date) { src[key].date = t; paint(); } });
    }
    /* true when the OneDrive file changed after the copy in memory was loaded (cheap: folder listing only) */
    async function newer(name, loadedAt) {
        const key = keyOf(name);
        if (!CANON[key] || !on()) return false;
        if (!(await access(false))) return false;
        let f = null;
        try { f = await fileOf(key); } catch (_) { return false; }
        if (!f) return false;
        const s = src[key];
        const base = s && s.from === 'OneDrive' ? s.date : Number(loadedAt || 0);
        return f.lastModified > base;
    }
    /* 2nd source for one PO when the OneDrive file was used and the PO is not in it */
    let gh = null;
    async function githubPO(po) {
        const s = src['povalue2.csv'];
        if (!s || s.from !== 'OneDrive' || typeof fetchAndParseCSV !== 'function' || typeof getFirebaseCSVUrl !== 'function') return null;
        if (!gh || Date.now() - gh.at > TEN_MIN) {
            window.__ibaLocalCsvSkip = true;
            try { gh = { at: Date.now(), d: await fetchAndParseCSV(await getFirebaseCSVUrl('POVALUE2.csv')) }; }
            finally { window.__ibaLocalCsvSkip = false; }
        }
        const row = gh.d && gh.d.poDataByPO ? gh.d.poDataByPO[String(po || '').trim().toUpperCase()] : null;
        if (row) console.log('[local CSV] PO ' + po + ' not in the OneDrive POVALUE2.csv, found in the GitHub copy.');
        return row || null;
    }

    async function pick() {
        if (!window.showDirectoryPicker) return false;
        try {
            const h = await window.showDirectoryPicker({ id: 'iba-csv', mode: 'read' });
            await kv('dir', h);
            dir = h; dirRead = true; perm = 'granted';
            await reload();
            return true;
        } catch (_) { return false; }
    }
    async function reload() {
        window.__imLastPOVALUE2RefreshAt = 0;
        try { if (typeof cacheTimestamps !== 'undefined' && cacheTimestamps) cacheTimestamps.poData = 0; } catch (_) {}
        try { if (window.forceRefreshPOVALUE2CsvNow) await window.forceRefreshPOVALUE2CsvNow('onedrive-manual'); } catch (e) { console.warn('[local CSV] reload failed', e); }
        paint();
    }

    /* ---------- chip: source + date ---------- */
    function fmt(t) {
        if (!t) return '';
        const d = new Date(t);
        const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
        return d.getDate() + '-' + m + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function css() {
        if (document.getElementById('iba-lcsv-css')) return;
        const s = document.createElement('style');
        s.id = 'iba-lcsv-css';
        s.textContent =
            '#iba-lcsv{position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:2147480500;font:600 11px/1 system-ui,Segoe UI,sans-serif;color:#cfe3f3;background:rgba(13,17,23,.8);border:1px solid rgba(159,179,194,.35);border-radius:999px;padding:5px 10px;cursor:pointer;white-space:nowrap;transition:opacity .25s,padding .25s}' +
            '#iba-lcsv.mini{width:10px;height:10px;padding:0;font-size:0;opacity:.55;overflow:hidden}#iba-lcsv.mini:hover{width:auto;height:auto;padding:5px 10px;font-size:11px;opacity:1}' +
            '#iba-lcsv.mini{background:#2f9e5b;border-color:#2f9e5b}#iba-lcsv.mini.gh{background:#3b6fb6;border-color:#3b6fb6}#iba-lcsv.mini:hover{background:rgba(13,17,23,.8);border-color:rgba(159,179,194,.35)}' +
            '#iba-lcsv.ask{color:#1b1300;background:#f2c14e;border-color:#f2c14e;opacity:1}' +
            '#iba-lcsv b{color:#7ee0a1;font-weight:700}#iba-lcsv.gh b{color:#9fc4ff}' +
'#iba-lcsv-box{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);z-index:2147480501;width:330px;font:13px/1.4 system-ui,Segoe UI,sans-serif;color:#e6edf3;background:rgba(13,17,23,.94);border:1px solid rgba(159,179,194,.4);border-radius:12px;padding:12px 14px;box-shadow:0 10px 30px rgba(0,0,0,.45)}' +
            '#iba-lcsv-box h4{margin:0 0 8px;font-size:13px;color:#f2c14e}#iba-lcsv-box .r{padding:6px 0;border-top:1px solid rgba(255,255,255,.08)}' +
            '#iba-lcsv-box .r small{display:block;color:#9fb3c2}#iba-lcsv-box .b{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}' +
            '#iba-lcsv-box button{font:600 12px system-ui,Segoe UI,sans-serif;border-radius:8px;border:1px solid rgba(159,179,194,.45);background:#1f2a36;color:#e6edf3;padding:5px 10px;cursor:pointer}' +
            '#iba-lcsv-box button.y{background:#f2c14e;color:#1b1300;border-color:#f2c14e}';
        document.head.appendChild(s);
    }
    function chipText() {
        if (perm === 'prompt' || perm === 'denied') return { cls: 'ask', html: 'CSV folder: Allow' };
        const s = src['povalue2.csv'];
        if (!s) return { cls: '', html: 'PO list: <b>…</b>' };
        return { cls: s.from === 'GitHub' ? 'gh' : '', html: 'PO list: <b>' + s.from + '</b>' + (s.date ? ' ' + fmt(s.date) : '') };
    }
    let paintT = 0, miniT = 0;
    function paint() { clearTimeout(paintT); paintT = setTimeout(paintNow, 60); }
    function paintNow() {
        let chip = document.getElementById('iba-lcsv');
        if (!on() || !dir) { if (chip) chip.remove(); closeBox(); return; }
        css();
        if (!chip) {
            chip = document.createElement('div');
            chip.id = 'iba-lcsv';
            chip.title = 'Where the PO details come from (Super Admin, this PC)';
            chip.addEventListener('click', toggleBox);
            document.body.appendChild(chip);
        }
        const c = chipText();
        // 18.0.0 patch 735 (martin): bottom centre, shrinks to a small dot after a few seconds (hover = label, click = panel).
        if (chip.dataset.t !== c.html) {
            chip.dataset.t = c.html;
            chip.dataset.mini = '0';
            clearTimeout(miniT);
            if (c.cls !== 'ask') miniT = setTimeout(() => { const x = document.getElementById('iba-lcsv'); if (x && !x.classList.contains('ask')) { x.classList.add('mini'); x.dataset.mini = '1'; } }, 6000);
        }
        chip.className = c.cls + (chip.dataset.mini === '1' && c.cls !== 'ask' ? ' mini' : '');
        chip.innerHTML = c.html;
        if (document.getElementById('iba-lcsv-box')) fillBox();
    }
    function closeBox() { const b = document.getElementById('iba-lcsv-box'); if (b) b.remove(); }
    function toggleBox() {
        if (document.getElementById('iba-lcsv-box')) { closeBox(); return; }
        if (perm === 'prompt' || perm === 'denied') { access(true).then((ok) => { if (ok) reload(); }); return; }
        const b = document.createElement('div');
        b.id = 'iba-lcsv-box';
        document.body.appendChild(b);
        fillBox();
    }
    function fillBox() {
        const b = document.getElementById('iba-lcsv-box');
        if (!b) return;
        let h = '<h4>PO details source</h4><div style="color:#9fb3c2;font-size:12px;margin-bottom:6px">1. CSV folder "' + esc(dir ? dir.name : '-') + '" on this PC · 2. GitHub · 3. progress-po (one PO)</div>';
        Object.keys(CANON).forEach((k) => {
            const s = src[k];
            h += '<div class="r"><b>' + esc(LABEL[k]) + '</b>: ' + (s ? esc(s.from) + (s.date ? ' · ' + esc(fmt(s.date)) : '') : 'not loaded yet' + (WHEN[k] ? '<small>' + esc(WHEN[k]) + '</small>' : '')) +
                (s && s.why ? '<small>' + esc(s.why) + '</small>' : '') + '</div>';
        });
        h += '<div class="b">' + (perm !== 'granted' ? '<button class="y" data-a="allow">Allow folder</button>' : '') +
            '<button data-a="reload">Reload PO list</button><button data-a="pick">Change folder</button><button data-a="close">Close</button></div>';
        b.innerHTML = h;
        b.querySelectorAll('button').forEach((x) => x.addEventListener('click', async () => {
            const a = x.getAttribute('data-a');
            if (a === 'close') return closeBox();
            if (a === 'pick') return pick();
            if (a === 'allow') { if (await access(true)) await reload(); return; }
            if (a === 'reload') { x.textContent = 'Reloading…'; await access(true); await reload(); }
        }));
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBox(); });

    window.ibaLocalCsv = { text, note, newer, githubPO, pick, reload, source: () => JSON.parse(JSON.stringify(src)) };

    // show the chip once the user is known (Super Admin class lands after sign-in)
    (function wait(n) {
        if (isSuper()) { handle().then(() => access(false)).then(paint); return; }
        if (n < 600) setTimeout(() => wait(n + 1), 1000);
    })(0);
})();
