/* js/iba-dl-guard.js - 18.0.0 patch 395 (martin): download meter + fail-safe for the MAIN database
   (ibainvoice-3ea51: job_entries, approvers, system_settings, iba_assistant ...).

   1. Meter: every read from the main database is measured in this browser (size of the data that came back),
      per path, per Qatar day. Reads that Firebase answers from a live listener's local copy count 0.
   2. Report: every 10 minutes this browser saves its own total + top paths to
      system_settings/dl_meter/{day}/{person~browser} (an upload, it costs no download).
      Settings > Super Admin > "Firebase downloads" shows today's list per person, PC and path.
   3. Fail-safe (only BACKGROUND / timed reads stop, never what a person clicks, so no work is blocked or wrong):
      - this browser over 100 MB today -> its background reads pause until tomorrow;
      - the whole database over 250 MB today (all browsers, checked by the Primary office PC every 15 min)
        -> system_settings/dl_guard/{day} = paused, every browser pauses its background reads until tomorrow.
      Background reads = AI Office bots (Rina, Sami, Rafi), Ready to Print scan, task-count refresh, vacation hand-over.
      The Super Admin can resume from the Firebase downloads window.
   Loaded right after firebase-database.js so every read is seen. */
(function () {
    'use strict';
    if (window.ibaDlMeter || typeof firebase === 'undefined' || !firebase.database || !firebase.database.Query) return;
    var MAIN = 'ibainvoice-3ea51';
    var MB = 1024 * 1024;
    var LOCAL_CAP = 100 * MB, LOCAL_WARN = 50 * MB, GLOBAL_CAP = 250 * MB;
    var STORE = 'iba-dl-meter-v1', BID = 'iba-dl-browser-v1';
    var Q = firebase.database.Query.prototype;

    function qatarDay() {
        try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
        catch (_) { return new Date().toISOString().slice(0, 10); }
    }
    function load() {
        var d = qatarDay(), m = null;
        try { m = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (_) { m = null; }
        if (!m || m.day !== d) m = { day: d, total: 0, paths: {}, n: {}, sentTotal: -1, paused: false, warned: false };
        return m;
    }
    var M = load(), dirty = false;
    function save() { dirty = false; try { localStorage.setItem(STORE, JSON.stringify(M)); } catch (_) {} }
    setInterval(function () { if (dirty) save(); }, 5000);
    window.addEventListener('pagehide', function () { if (dirty) save(); });

    function browserId() {
        var b = ''; try { b = localStorage.getItem(BID) || ''; } catch (_) {}
        if (!b) { b = Math.random().toString(36).slice(2, 8); try { localStorage.setItem(BID, b); } catch (_) {} }
        return b;
    }
    function isMain(q) {
        try { var r = q.ref || q; var u = (r.database && r.database.app && r.database.app.options && r.database.app.options.databaseURL) || ''; return u.indexOf(MAIN) >= 0; } catch (_) { return false; }
    }
    function pathOf(q) {
        try { var r = q.ref || q; var s = decodeURIComponent(String(r.toString()).replace(/^https?:\/\/[^/]+\/?/, '')); return s; } catch (_) { return '?'; }
    }
    var KEEP2 = { system_settings: 1, iba_assistant: 1, manager_approved: 1, information_access_by_person: 0 };
    function bucket(path, isQuery) {
        var seg = String(path || '').split('/').filter(Boolean);
        if (!seg.length) return '(root)';
        var b = seg[0];
        if (seg.length > 1) b += KEEP2[seg[0]] ? '/' + seg[1] + (seg.length > 2 ? '/…' : '') : '/{one}';
        return b + (isQuery ? ' (query)' : '');
    }
    function sizeOf(snap) {
        try { var v = snap && typeof snap.val === 'function' ? snap.val() : null; if (v == null) return 4; return JSON.stringify(v).length; } catch (_) { return 0; }
    }
    function isQueryObj(q) {
        try { var p = q._delegate && q._delegate._queryParams; if (p && typeof p.isDefault === 'function') return !p.isDefault(); } catch (_) {}
        try { return !!(q.queryParams_ && !q.queryParams_.isDefault()); } catch (_) {}
        try { return q.ref && q.ref !== q && String(q.ref.toString()) === String(q.toString()) && !(q instanceof firebase.database.Reference); } catch (_) { return false; }
    }
    // live 'value' listeners on plain paths: a once() under such a path is answered from the local copy (no download)
    var live = {};
    function underLive(path) {
        for (var p in live) { if (live[p] > 0 && (path === p || path.indexOf(p + '/') === 0 || p === '')) return true; }
        return false;
    }
    function count(path, isQuery, bytes) {
        if (!bytes) return;
        if (M.day !== qatarDay()) { M = load(); }
        var b = bucket(path, isQuery);
        M.total += bytes; M.paths[b] = (M.paths[b] || 0) + bytes; M.n[b] = (M.n[b] || 0) + 1; dirty = true;
        if (!M.warned && M.total > LOCAL_WARN) { M.warned = true; warn('This browser has read ' + fmt(M.total) + ' from the main database today.'); }
        if (!M.paused && M.total > LOCAL_CAP) { M.paused = true; save(); warn('Download fail-safe: this browser passed ' + fmt(LOCAL_CAP) + ' today, so its background reads (bots, timed refreshes) are paused until tomorrow. What you click still works.'); }
    }
    function fmt(n) { n = Number(n) || 0; return n >= MB ? (n / MB).toFixed(n >= 100 * MB ? 0 : 1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function isSuper() { try { return document.body.classList.contains('iba-is-super-admin'); } catch (_) { return false; } }
    function warn(t) { console.warn('[IBA downloads] ' + t); if (isSuper()) { try { window.ibaToast ? window.ibaToast(t, 'warning') : null; } catch (_) {} } }

    // ---- wrap once / on / off (Firebase 8) ----
    var oOnce = Q.once, oOn = Q.on, oOff = Q.off;
    Q.once = function (type) {
        var pr = oOnce.apply(this, arguments);
        try {
            if (isMain(this)) {
                var path = pathOf(this), qy = isQueryObj(this);
                var cached = !qy && underLive(path);
                if (pr && typeof pr.then === 'function') pr.then(function (s) { if (!cached) count(path, qy, sizeOf(s)); }, function () {});
            }
        } catch (_) {}
        return pr;
    };
    var wraps = new WeakMap(); // original callback -> { eventType: wrapper } (off() needs the same wrapper back)
    function snapPath(snap, fallback) { try { return snap && snap.ref ? pathOf(snap.ref) : fallback; } catch (_) { return fallback; } }
    Q.on = function (type, cb) {
        try {
            if (typeof cb === 'function' && isMain(this)) {
                var path = pathOf(this), qy = isQueryObj(this);
                var per = wraps.get(cb); if (!per) { per = {}; wraps.set(cb, per); }
                var w = per[type];
                if (!w) {
                    var seen = {};
                    w = per[type] = function (snap) {
                        try {
                            var sp = snapPath(snap, path);
                            if (type === 'value') { if (!seen[sp]) { seen[sp] = 1; count(sp, qy, sizeOf(snap)); } } // later value events = only the change on the wire
                            else count(type === 'child_removed' ? sp : sp, qy, type === 'child_removed' ? 0 : sizeOf(snap));
                        } catch (_) {}
                        return cb.apply(this, arguments);
                    };
                }
                if (type === 'value' && !qy) live[path] = (live[path] || 0) + 1;
                var args = Array.prototype.slice.call(arguments); args[1] = w;
                oOn.apply(this, args);
                return cb;
            }
        } catch (_) {}
        return oOn.apply(this, arguments);
    };
    Q.off = function (type, cb) {
        try {
            if (isMain(this)) {
                var path = pathOf(this);
                if ((!type || type === 'value') && live[path]) live[path] = cb ? Math.max(0, live[path] - 1) : 0;
                var per = cb && wraps.get(cb);
                if (per) {
                    if (type) { if (per[type]) { var a1 = Array.prototype.slice.call(arguments); a1[1] = per[type]; return oOff.apply(this, a1); } }
                    else { var self = this; Object.keys(per).forEach(function (t) { oOff.call(self, t, per[t]); }); return; }
                }
            }
        } catch (_) {}
        return oOff.apply(this, arguments);
    };

    // ---- report + global fail-safe ----
    function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : null; } catch (_) { return null; } }
    function me() { try { var u = (typeof currentApprover !== 'undefined' && currentApprover) || window.currentApprover || {}; return u; } catch (_) { return {}; } }
    function safe(s) { return String(s || '').replace(/[.#$\[\]\/]/g, '_'); }
    function pcKind() {
        try { if (document.body.classList.contains('iba-phone') || document.body.classList.contains('iba-mobile-ui')) return 'Phone'; } catch (_) {}
        try { if (window.ibaSessionLock && window.ibaSessionLock.isPrimary && window.ibaSessionLock.isPrimary()) return 'Primary'; } catch (_) {}
        return 'PC';
    }
    var globalPaused = false, guardDay = '', guardRef = null;
    function watchGuard() {
        var d = mainDb(), day = qatarDay(); if (!d || guardDay === day) return;
        try { if (guardRef) guardRef.off(); } catch (_) {}
        guardDay = day; globalPaused = false;
        guardRef = d.ref('system_settings/dl_guard/' + day);
        guardRef.on('value', function (s) {
            var v = s.val() || {}; var was = globalPaused; globalPaused = !!v.paused && !v.resumed;
            if (globalPaused && !was) warn('Download fail-safe: the main database passed ' + fmt(v.total || GLOBAL_CAP) + ' today. Background reads (bots, timed refreshes) are paused on every PC until tomorrow. What people click still works.');
        }, function () {});
    }
    function report() {
        var d = mainDb(), u = me(); if (!d || !u || !u.Name) return;
        watchGuard();
        if (M.day !== qatarDay()) M = load();
        if (M.total === M.sentTotal) return;
        var top = {}; Object.keys(M.paths).sort(function (a, b) { return M.paths[b] - M.paths[a]; }).slice(0, 8).forEach(function (k) { top[safe(k)] = { b: M.paths[k], n: M.n[k] || 0 }; });
        var key = safe((u.key || localStorage.getItem('approverKey') || u.Name)) + '~' + browserId();
        d.ref('system_settings/dl_meter/' + M.day + '/' + key).set({ name: String(u.Name), pc: pcKind(), total: M.total, top: top, paused: !!M.paused, at: firebase.database.ServerValue.TIMESTAMP })
            .then(function () { M.sentTotal = M.total; save(); }).catch(function () {});
    }
    // The Primary office PC adds up today's reports every 15 min (a small read) and trips the global fail-safe.
    function globalCheck() {
        var d = mainDb(); if (!d || pcKind() !== 'Primary') return;
        var day = qatarDay();
        oOnce.call(d.ref('system_settings/dl_meter/' + day), 'value').then(function (s) {
            var v = s.val() || {}, sum = 0; Object.keys(v).forEach(function (k) { sum += Number(v[k] && v[k].total) || 0; });
            count('system_settings/dl_meter', false, sizeOf(s));
            if (sum > GLOBAL_CAP) {
                oOnce.call(d.ref('system_settings/dl_guard/' + day), 'value').then(function (g) {
                    var gv = g.val() || {}; if (gv.paused || gv.resumed) return;
                    d.ref('system_settings/dl_guard/' + day).set({ paused: true, total: sum, at: firebase.database.ServerValue.TIMESTAMP }).catch(function () {});
                });
            }
        }).catch(function () {});
    }
    setTimeout(report, 60000); setInterval(report, 10 * 60000);
    setTimeout(globalCheck, 5 * 60000); setInterval(globalCheck, 15 * 60000);
    setInterval(watchGuard, 60000);

    // ---- the window (Settings > Super Admin > Firebase downloads) ----
    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function shiftDay(day, n) { var t = Date.parse(day + 'T12:00:00Z'); if (!t) return day; return new Date(t + n * 864e5).toISOString().slice(0, 10); }
    function niceDay(day) { var t = Date.parse(day + 'T12:00:00Z'); if (!t) return day; return new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }); }
    // p397 (martin): pick any day (saved per day) and print it on A4 to compare the days of a week
    function dayData(day) {
        var d = mainDb();
        return Promise.all([oOnce.call(d.ref('system_settings/dl_meter/' + day), 'value'), oOnce.call(d.ref('system_settings/dl_guard/' + day), 'value')]).then(function (r) {
            count('system_settings/dl_meter', false, sizeOf(r[0]));
            var v = r[0].val() || {}, g = r[1].val() || {};
            var rows = Object.keys(v).map(function (k) { return v[k]; }).filter(Boolean).sort(function (a, b) { return (b.total || 0) - (a.total || 0); });
            var sum = rows.reduce(function (n, x) { return n + (Number(x.total) || 0); }, 0);
            var paths = {}, pn = {};
            rows.forEach(function (x) { Object.keys(x.top || {}).forEach(function (p) { paths[p] = (paths[p] || 0) + (Number(x.top[p].b) || 0); pn[p] = (pn[p] || 0) + (Number(x.top[p].n) || 0); }); });
            var pl = Object.keys(paths).sort(function (a, b) { return paths[b] - paths[a]; }).slice(0, 15);
            return { day: day, rows: rows, sum: sum, paths: paths, pn: pn, pl: pl, paused: !!g.paused && !g.resumed, tripped: !!g.paused, guard: g };
        });
    }
    function topOf(x) { var t = Object.keys(x.top || {}).sort(function (a, b) { return x.top[b].b - x.top[a].b; }); return t; }
    function tablesHtml(D, th, td) {
        return '<table style="width:100%;border-collapse:collapse;margin-bottom:16px"><tr><th ' + th + '>Person</th><th ' + th + '>PC</th><th ' + th + '>Downloaded</th><th ' + th + '>Biggest paths</th></tr>' +
            D.rows.map(function (x) { var t = topOf(x).slice(0, 3); return '<tr><td ' + td + '>' + esc(x.name) + (x.paused ? ' (paused)' : '') + '</td><td ' + td + '>' + esc(x.pc) + '</td><td ' + td + '><b>' + fmt(x.total) + '</b></td><td ' + td + '>' + t.map(function (p) { return esc(p) + ' · ' + fmt(x.top[p].b) + ' (' + x.top[p].n + 'x)'; }).join('<br>') + '</td></tr>'; }).join('') +
            (D.rows.length ? '' : '<tr><td ' + td + ' colspan="4">No reports for this day.</td></tr>') + '</table>' +
            '<b>By path (all PCs)</b><table style="width:100%;border-collapse:collapse;margin-top:6px"><tr><th ' + th + '>Path</th><th ' + th + '>Downloaded</th><th ' + th + '>Reads</th></tr>' +
            D.pl.map(function (p) { return '<tr><td ' + td + '>' + esc(p) + '</td><td ' + td + '>' + fmt(D.paths[p]) + '</td><td ' + td + '>' + (D.pn[p] || 0) + '</td></tr>'; }).join('') + '</table>';
    }
    function printDay(D) {
        var th = 'style="text-align:left;padding:5px 7px;border-bottom:1.5px solid #333;font-size:11pt"', td = 'style="padding:5px 7px;border-bottom:1px solid #bbb;font-size:10.5pt;vertical-align:top"';
        var html = '<!doctype html><html><head><meta charset="utf-8"><title>Firebase downloads ' + esc(D.day) + '</title><style>@page{size:A4 portrait;margin:12mm}body{font-family:system-ui,Segoe UI,sans-serif;color:#111}h1{font-size:16pt;margin:0 0 4px}p{margin:2px 0 8px;font-size:10.5pt}</style></head><body>' +
            '<h1>Main database (ibainvoice-3ea51) downloads · ' + esc(niceDay(D.day)) + '</h1>' +
            '<p>All PCs together: <b>' + fmt(D.sum) + '</b> (daily fail-safe ' + fmt(GLOBAL_CAP) + '). Fail-safe: ' + (D.tripped ? 'TRIPPED' + (D.guard.resumed ? ', resumed by Super Admin' : '') : 'not tripped') + '. Printed ' + esc(new Date().toLocaleString('en-GB')) + '.</p>' +
            '<p style="color:#555;font-size:9pt">Measured in each browser and reported every 10 minutes: close to, not exactly, the Firebase console figure.</p>' +
            tablesHtml(D, th, td) + '</body></html>';
        var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
        document.body.appendChild(f);
        var doc = f.contentWindow.document; doc.open(); doc.write(html); doc.close();
        setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) {} setTimeout(function () { f.remove(); }, 60000); }, 300);
    }
    function openWin(day) {
        var d = mainDb(); if (!d) return;
        var today = qatarDay(); day = (typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day)) ? day : today;
        if (day > today) day = today;
        if (day === today) report();
        var host = document.getElementById('iba-dl-win'); if (host) host.remove();
        host = document.createElement('div'); host.id = 'iba-dl-win';
        host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center';
        var box = document.createElement('div');
        box.style.cssText = 'width:min(860px,94vw);max-height:88vh;overflow:auto;background:rgba(11,19,29,.96);color:#e9eef3;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:20px 22px;font:14px/1.45 system-ui,sans-serif';
        host.appendChild(box); document.body.appendChild(host);
        var btn = 'style="all:unset;cursor:pointer;padding:5px 11px;border-radius:8px;background:rgba(255,255,255,.08)"';
        box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:18px;margin-right:auto">Main database downloads</b>' +
            '<button data-dl-prev ' + btn + ' title="Day before">&#9664;</button><input data-dl-day type="date" value="' + esc(day) + '" max="' + esc(today) + '" style="background:#0e1822;color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:8px;padding:4px 8px;color-scheme:dark">' +
            '<button data-dl-next ' + btn + ' title="Next day"' + (day >= today ? ' disabled' : '') + '>&#9654;</button><button data-dl-print ' + btn + '>Print</button><button data-dl-x ' + btn + '>Close</button></div><div data-dl-body style="margin-top:10px;color:#9fb0bf">Reading ' + esc(niceDay(day)) + '…</div>';
        host.addEventListener('click', function (e) { if (e.target === host || (e.target.closest && e.target.closest('[data-dl-x]'))) host.remove(); });
        box.querySelector('[data-dl-prev]').addEventListener('click', function () { openWin(shiftDay(day, -1)); });
        box.querySelector('[data-dl-next]').addEventListener('click', function () { if (day < today) openWin(shiftDay(day, 1)); });
        box.querySelector('[data-dl-day]').addEventListener('change', function (e) { if (e.target.value) openWin(e.target.value); });
        var body = box.querySelector('[data-dl-body]'), data = null;
        box.querySelector('[data-dl-print]').addEventListener('click', function () { if (data) printDay(data); });
        dayData(day).then(function (D) {
            data = D;
            var th = 'style="text-align:left;padding:6px 8px;color:#E3C98A;font-weight:600;border-bottom:1px solid rgba(255,255,255,.12)"', td = 'style="padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:top;color:#e9eef3;background:transparent"';
            var isToday = day === today;
            body.style.color = '#e9eef3';
            body.innerHTML = '<p style="margin:4px 0">' + esc(niceDay(day)) + ' · all PCs together: <b>' + fmt(D.sum) + '</b> of the ' + fmt(GLOBAL_CAP) + ' daily fail-safe' + (isToday ? '. This PC: <b>' + fmt(M.total) + '</b>.' : '.') + '</p>' +
                '<p style="margin:0 0 12px;color:' + (D.paused ? '#ff9a9d' : '#8fe0b0') + '">' + (D.paused ? 'Fail-safe ON: background reads paused on every PC' + (isToday ? ' until tomorrow. <button data-dl-resume style="all:unset;cursor:pointer;margin-left:8px;padding:3px 10px;border-radius:8px;background:rgba(235,216,168,.2);color:#EBD8A8">Resume for today</button>' : '.') : (D.tripped ? 'Fail-safe tripped, then resumed by the Super Admin.' : 'Fail-safe off: background reads ran normally.')) + '</p>' +
                '<p style="margin:0 0 12px;color:#9fb0bf;font-size:12.5px">Measured in each browser (size of the data read) and reported every 10 minutes: close to, not exactly, the Firebase console figure. Browsers still on an older page are not counted.</p>' +
                tablesHtml(D, th, td);
            var rb = body.querySelector('[data-dl-resume]');
            if (rb) rb.addEventListener('click', function () { d.ref('system_settings/dl_guard/' + day).update({ resumed: true, resumedAt: firebase.database.ServerValue.TIMESTAMP }).then(function () { openWin(day); }).catch(function () {}); });
        }).catch(function (e) { body.textContent = 'Could not read the report: ' + ((e && e.message) || e); });
    }

    window.ibaDlMeter = {
        today: function () { return { day: M.day, total: M.total, paths: Object.assign({}, M.paths), n: Object.assign({}, M.n), paused: M.paused, globalPaused: globalPaused }; },
        fmt: fmt,
        open: function (day) { openWin(day); },
        // background (timed / automatic) reads ask this first; what a person clicks never does
        backgroundOk: function () { if (M.day !== qatarDay()) M = load(); return !M.paused && !globalPaused; }
    };
})();
