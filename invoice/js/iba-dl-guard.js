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
    function openWin() {
        var d = mainDb(); if (!d) return;
        report();
        var host = document.getElementById('iba-dl-win'); if (host) host.remove();
        host = document.createElement('div'); host.id = 'iba-dl-win';
        host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center';
        var box = document.createElement('div');
        box.style.cssText = 'width:min(820px,94vw);max-height:86vh;overflow:auto;background:rgba(11,19,29,.96);color:#e9eef3;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:20px 22px;font:14px/1.45 system-ui,sans-serif';
        host.appendChild(box); document.body.appendChild(host);
        host.addEventListener('click', function (e) { if (e.target === host || (e.target.closest && e.target.closest('[data-dl-x]'))) host.remove(); });
        box.innerHTML = '<div style="color:#9fb0bf">Reading today\'s report…</div>';
        var day = qatarDay();
        Promise.all([oOnce.call(d.ref('system_settings/dl_meter/' + day), 'value'), oOnce.call(d.ref('system_settings/dl_guard/' + day), 'value')]).then(function (r) {
            var v = r[0].val() || {}, g = r[1].val() || {};
            var rows = Object.keys(v).map(function (k) { return v[k]; }).filter(Boolean).sort(function (a, b) { return (b.total || 0) - (a.total || 0); });
            var sum = rows.reduce(function (n, x) { return n + (Number(x.total) || 0); }, 0);
            var paths = {}; rows.forEach(function (x) { Object.keys(x.top || {}).forEach(function (p) { paths[p] = (paths[p] || 0) + (Number(x.top[p].b) || 0); }); });
            var pl = Object.keys(paths).sort(function (a, b) { return paths[b] - paths[a]; }).slice(0, 12);
            var paused = !!g.paused && !g.resumed;
            var th = 'style="text-align:left;padding:6px 8px;color:#E3C98A;font-weight:600;border-bottom:1px solid rgba(255,255,255,.12)"', td = 'style="padding:6px 8px;border-bottom:1px solid rgba(255,255,255,.06)"';
            box.innerHTML = '<div style="display:flex;align-items:center;gap:12px"><b style="font-size:18px">Main database downloads today (' + esc(day) + ')</b><button data-dl-x style="margin-left:auto;all:unset;cursor:pointer;padding:4px 10px;border-radius:8px;background:rgba(255,255,255,.08)">Close</button></div>' +
                '<p style="margin:8px 0 4px">All PCs together: <b>' + fmt(sum) + '</b> of the ' + fmt(GLOBAL_CAP) + ' daily fail-safe. This PC: <b>' + fmt(M.total) + '</b>.</p>' +
                '<p style="margin:0 0 12px;color:' + (paused ? '#ff9a9d' : '#8fe0b0') + '">' + (paused ? 'Fail-safe ON: background reads are paused on every PC until tomorrow. <button data-dl-resume style="all:unset;cursor:pointer;margin-left:8px;padding:3px 10px;border-radius:8px;background:rgba(235,216,168,.2);color:#EBD8A8">Resume for today</button>' : 'Fail-safe off: background reads run normally.') + '</p>' +
                '<p style="margin:0 0 12px;color:#9fb0bf;font-size:12.5px">Measured in each browser (size of the data read) and reported every 10 minutes, so it is close to, not exactly, the Firebase console figure. Browsers still on an older page are not counted.</p>' +
                '<table style="width:100%;border-collapse:collapse;margin-bottom:16px"><tr><th ' + th + '>Person</th><th ' + th + '>PC</th><th ' + th + '>Today</th><th ' + th + '>Biggest path</th></tr>' +
                rows.map(function (x) { var t = Object.keys(x.top || {}).sort(function (a, b) { return x.top[b].b - x.top[a].b; })[0]; return '<tr><td ' + td + '>' + esc(x.name) + (x.paused ? ' <span style="color:#ff9a9d">(paused)</span>' : '') + '</td><td ' + td + '>' + esc(x.pc) + '</td><td ' + td + '>' + fmt(x.total) + '</td><td ' + td + '>' + (t ? esc(t) + ' · ' + fmt(x.top[t].b) + ' (' + x.top[t].n + 'x)' : '') + '</td></tr>'; }).join('') +
                (rows.length ? '' : '<tr><td ' + td + ' colspan="4">No reports yet today.</td></tr>') + '</table>' +
                '<b>By path (all PCs)</b><table style="width:100%;border-collapse:collapse;margin-top:6px">' + pl.map(function (p) { return '<tr><td ' + td + '>' + esc(p) + '</td><td ' + td + '>' + fmt(paths[p]) + '</td></tr>'; }).join('') + '</table>';
            var rb = box.querySelector('[data-dl-resume]');
            if (rb) rb.addEventListener('click', function () { d.ref('system_settings/dl_guard/' + day).update({ resumed: true, resumedAt: firebase.database.ServerValue.TIMESTAMP }).then(openWin).catch(function () {}); });
        }).catch(function (e) { box.innerHTML = 'Could not read the report: ' + esc(e && e.message); });
    }

    window.ibaDlMeter = {
        today: function () { return { day: M.day, total: M.total, paths: Object.assign({}, M.paths), n: Object.assign({}, M.n), paused: M.paused, globalPaused: globalPaused }; },
        fmt: fmt,
        open: openWin,
        // background (timed / automatic) reads ask this first; what a person clicks never does
        backgroundOk: function () { if (M.day !== qatarDay()) M = load(); return !M.paused && !globalPaused; }
    };
})();
