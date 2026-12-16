/* ==========================================================================
   js/iba-1702-opo.js — 17.0.2 patch 12
   Original PO (paper PO out for revision) and the PO archive.
   1) PO file check (Invoice Entry "PO Record"): when the PO is not in the
      archive, the open "Original PO" job records are checked too. If the
      PO is there, it shows "Under revision · <attention>" instead of
      "No PO file found".
   2) WorkDesk Job Records > Original PO tab: a PO that is back in the
      archive gets a green "Back in file" mark, so it can be removed.
   3) Job Records (Super Admin): a tick box on every row and a bar with
      "Select back in file" (Original PO tab), "Select all" and
      "Delete selected". Same delete steps as the row trash button
      (js/iba-17-p13.js): record removed, "deleted" change marker written,
      local copies cleaned.
   Reads only: the archive by PO (indexed, one PO at a time) and the
   Original PO job records (saved Job Records copy, else one indexed read).
   4) 17.0.5 patch 115: Original PO rows not in the file get "Put back in
      file" (Super Admin): record -> Active + DateFiled today, job deleted.
   5) 18.0.0 patch 575: open Original PO jobs whose PO is Active again in
      the PO file are set to Completed automatically (leave Active Task).
   ========================================================================== */
(function () {
    'use strict';
    const OPO = 'Original PO';
    // 18.0.0 patch 579: jobs typed as Other "PO Revision" count as Original PO jobs too
    const isOpoFor = (v) => /^\s*(original po|po revision)\s*$/i.test(String(v == null ? '' : v));
    const ARCHIVE_TTL = 10 * 60 * 1000;
    const JOBS_TTL = 5 * 60 * 1000;
    const archive = new Map();       // po -> { found, at, p }
    let opoJobs = null, opoJobsAt = 0, opoJobsP = null;

    const normPO = (v) => String(v == null ? '' : v).replace(/[^0-9]/g, '');
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function isSuper() {
        try { if (typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin()) return true; } catch (_) {}
        return !!(document.body && document.body.classList.contains('iba-is-super-admin'));
    }
    function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : null; } catch (_) { return null; } }
    function progDb() { try { return (typeof progressDb !== 'undefined' && progressDb && progressDb.ref) ? progressDb : null; } catch (_) { return null; } }
    function isClosed(e) { return /completed|closed|cancelled|canceled|done|resolved|returned/i.test(String((e && (e.remarks || e.status)) || '')); }

    // ---- archive: is the original PO in the file? -------------------------
    function inArchive(po) {
        const p = normPO(po);
        if (!p) return Promise.resolve(false);
        const c = archive.get(p);
        if (c && (c.p || Date.now() - c.at < ARCHIVE_TTL)) return c.p || Promise.resolve(c.found);
        const d = progDb();
        if (!d) return Promise.resolve(false);
        const ref = d.ref('records');
        const run = (async () => {
            let s = await ref.orderByChild('PO').equalTo(p).once('value');
            if (!s.exists()) s = await ref.orderByChild('PO').equalTo(parseInt(p, 10)).once('value');
            // 17.0.5 patch 38: only Status "Active" = the original is in the file
            return s.exists() && (window.ibaPoFile ? !!window.ibaPoFile.activeOf(s.val()) : true);
        })().then((found) => { archive.set(p, { found: found, at: Date.now() }); return found; },
            () => { archive.delete(p); return false; });
        archive.set(p, { found: false, at: 0, p: run });
        return run;
    }

    // ---- open Original PO job records -------------------------------------
    function loadOpoJobs(force) {
        if (!force && opoJobs && Date.now() - opoJobsAt < JOBS_TTL) return Promise.resolve(opoJobs);
        if (opoJobsP) return opoJobsP;
        opoJobsP = (async () => {
            let raw = null;
            try { if (typeof window.ibaJobsFromPocketWhere === 'function') raw = await window.ibaJobsFromPocketWhere((v) => !!v && isOpoFor(v.for)); } catch (_) { raw = null; }
            if (!raw) {
                const d = mainDb();
                if (!d) return [];
                const s = await d.ref('job_entries').orderByChild('for').equalTo(OPO).once('value');
                const s2 = await d.ref('job_entries').orderByChild('for').equalTo('PO Revision').once('value');
                raw = Object.assign({}, (s && s.val()) || {}, (s2 && s2.val()) || {});
            }
            opoJobs = Object.keys(raw).map((k) => Object.assign({}, raw[k], { key: k }));
            opoJobsAt = Date.now();
            return opoJobs;
        })().catch(() => opoJobs || []).finally(() => { opoJobsP = null; });
        return opoJobsP;
    }
    async function openRevision(po) {
        const p = normPO(po);
        if (!p) return null;
        const list = await loadOpoJobs(false);
        return list.find((e) => normPO(e.po) === p && !isClosed(e)) || null;
    }

    // ---- 1) PO file check: "Under revision" --------------------------------
    function wrapFileCheck() {
        const orig = window.imRunPOFileCheckInBackground;
        if (typeof orig !== 'function' || orig.__ibaOpo) return typeof orig === 'function';
        const wrapped = function (poNumber) {
            const out = orig.apply(this, arguments);
            afterFileCheck(normPO(poNumber));
            return out;
        };
        wrapped.__ibaOpo = true;
        window.imRunPOFileCheckInBackground = wrapped;
        return true;
    }
    function afterFileCheck(p) {
        if (!p) return;
        const started = Date.now();
        const tick = () => {
            const el = document.querySelector('#im-modal-po-details .im-po-record, .im-po-record');
            if (!el || normPO(el.dataset.poCheckFor) !== p) return;
            const state = el.dataset.poFileState;
            if (state === 'checking') { if (Date.now() - started < 30000) setTimeout(tick, 400); return; }
            if (state !== 'none') return;
            const runId = el.dataset.poCheckRunId;
            openRevision(p).then((job) => {
                if (!job || normPO(el.dataset.poCheckFor) !== p || el.dataset.poCheckRunId !== runId || el.dataset.poFileState !== 'none') return;
                el.className = 'im-po-record im-po-record-status im-po-record-status-revision';
                el.innerHTML = '<i class="fa-solid fa-pen-ruler"></i> <span>Under revision' + (job.attention ? ' · ' + esc(job.attention) : '') + '</span>';
                el.title = 'Original PO is out for revision (Job Records > Original PO' + (job.date ? ', since ' + job.date : '') + ')';
                el.dataset.poFileState = 'revision';
            });
        };
        setTimeout(tick, 300);
    }

    // ---- 2) + 3) Job Records ----------------------------------------------
    function recordsTable() {
        const body = document.getElementById('reporting-table-body');
        const table = document.getElementById('job-records-table');
        if (!body || !table || !table.contains(body)) return null;
        if (document.body.classList.contains('inventory-mode')) return null;
        return { body: body, table: table };
    }
    function currentTab() { try { return String((typeof currentReportFilter !== 'undefined' && currentReportFilter) || ''); } catch (_) { return ''; } }
    function rows(body) { return Array.from(body.querySelectorAll('tr[data-key]')); }

    function markReturned(body) {
        rows(body).forEach((tr) => {
            if (tr.dataset.ibaOpo) return;
            const kick = tr.querySelector('.wd-table-kicker');
            const isOpo = isOpoFor(currentTab()) || (kick && /original po|po revision/i.test(kick.textContent || ''));
            if (!isOpo) return;
            const cell = tr.querySelector('.wd-po-code');
            const p = normPO(cell && cell.textContent);
            if (!p) return;
            tr.dataset.ibaOpo = 'checking';
            inArchive(p).then((found) => {
                if (!tr.isConnected) return;
                tr.dataset.ibaOpo = found ? 'back' : 'out';
                if (!found) { addFileBtn(tr, cell); return; }
                if (tr.querySelector('.iba-opo-back')) return;
                tr.classList.add('iba-opo-row-back');
                const b = document.createElement('span');
                b.className = 'iba-opo-back';
                b.title = 'This original PO is back in your PO archive: it can be removed from here';
                b.innerHTML = '<i class="fa-solid fa-circle-check"></i> Back in file';
                cell.insertAdjacentElement('afterend', b);
                updateBar();
            });
        });
    }

    // ---- 17.0.5 patch 115: "Put back in file" (Super Admin) ------------------
    // The person returned the original paper PO: one click sets the PO file
    // record back to Active (DateFiled today) and deletes this Original PO job,
    // so it also leaves that person's Active Task.
    function addFileBtn(tr, cell) {
        if (!isSuper() || tr.querySelector('.iba-opo-file')) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'iba-opo-file';
        b.title = 'The original PO came back: put it back in your file (Active) and delete this job';
        b.innerHTML = '<i class="fa-solid fa-box-archive"></i> Put back in file';
        cell.insertAdjacentElement('afterend', b);
    }
    async function removeJob(key, e) {
        const d = mainDb();
        await d.ref('job_entries/' + key).remove();
        try { if (typeof wdWriteWorkdeskJobRecentMarker === 'function') await wdWriteWorkdeskJobRecentMarker(key, e || {}, 'deleted'); } catch (_) {}
        try { if (typeof wdRemoveLocalWorkdeskJobEntryCache === 'function') wdRemoveLocalWorkdeskJobEntryCache(key); } catch (_) {}
    }
    function poAmount(p) {
        try { const r = (typeof allPOData !== 'undefined' && allPOData) ? allPOData[p] : null; const a = r && (r.Amount != null ? r.Amount : r.amount); const n = parseFloat(String(a == null ? '' : a).replace(/,/g, '')); return isFinite(n) ? n : ''; } catch (_) { return ''; }
    }
    function poField(p, n) { try { const r = (typeof allPOData !== 'undefined' && allPOData) ? allPOData[p] : null; return (r && r[n] != null) ? r[n] : ''; } catch (_) { return ''; } }
    async function backInFile(btn) {
        const tr = btn.closest('tr[data-key]');
        if (!tr || !isSuper()) return;
        const key = tr.getAttribute('data-key');
        const cell = tr.querySelector('.wd-po-code');
        const p = normPO(cell && cell.textContent);
        const pd = progDb(), md = mainDb(), pf = window.ibaPoFile;
        if (!key || !p || !pd || !md || !pf) { alert('Cannot do this right now (PO file not reachable).'); return; }
        const e = findEntry(key) || {};
        btn.disabled = true;
        try {
            const val = await pf.lookup(p);
            const keys = val ? Object.keys(val) : [];
            const day = pf.today();
            let msg;
            if (pf.activeOf(val)) {
                if (!confirm('PO ' + p + ' is already Active in your file.\n\nDelete this Original PO job' + (e.attention ? ' (with ' + e.attention + ')' : '') + '?')) { btn.disabled = false; return; }
                msg = 'PO ' + p + ' was already in your file. Job deleted.';
            } else if (keys.length) {
                if (!confirm('Put PO ' + p + ' back in your file?\n\n• PO file: Status Active, DateFiled ' + day + '\n• This Original PO job' + (e.attention ? ' (with ' + e.attention + ')' : '') + ' is deleted')) { btn.disabled = false; return; }
                // the record with the newest release (the one that went out), else the first
                const k = keys.slice().sort((a, b) => String(val[b].DateReleased || '').localeCompare(String(val[a].DateReleased || '')))[0];
                const rec = val[k] || {};
                const kOf = (n) => Object.keys(rec).find((x) => x.toLowerCase() === n.toLowerCase()) || n;
                const upd = {};
                upd[kOf('Status')] = 'Active';
                upd[kOf('DateFiled')] = day;
                await pd.ref('records/' + k).update(upd);
                msg = 'PO ' + p + ' is back in your file (Active). Job deleted.';
            } else {
                if (!confirm('PO ' + p + ' is not in your PO file yet.\n\nAdd it as Active (filed ' + day + ') and delete this Original PO job?')) { btn.disabled = false; return; }
                await pd.ref('records').push({
                    ReqNum: '', PO: p, SupplierID: String(poField(p, 'Supplier ID') || ''), SupplierName: String(e.vendorName || poField(p, 'Supplier Name') || ''),
                    ProjectID: String(e.site || poField(p, 'Project ID') || ''), Amount: poAmount(p), Status: 'Active', DateFiled: day
                });
                msg = 'PO ' + p + ' added to your file (Active). Job deleted.';
            }
            await removeJob(key, e);
            archive.set(p, { found: true, at: Date.now() });
            opoJobs = null;
            tr.remove();
            try { if (typeof wdClearWorkdeskDashboardCache === 'function') wdClearWorkdeskDashboardCache(); } catch (_) {}
            const c = document.getElementById('job-records-count-display');
            if (c) { const m = c.textContent.match(/(\d+)/); if (m) c.textContent = '(Total Records: ' + Math.max(0, Number(m[1]) - 1) + ')'; }
            try { if (typeof populateActiveTasks === 'function') populateActiveTasks(); } catch (_) {}
            updateBar();
            if (typeof showToast === 'function') { try { showToast(msg, 'success'); } catch (_) {} }
            else if (typeof window.ibaToast === 'function') window.ibaToast(msg);
        } catch (err) {
            btn.disabled = false;
            alert('Could not put PO ' + p + ' back in file: ' + ((err && err.message) || err));
        }
    }

    function addTicks(body) {
        rows(body).forEach((tr) => {
            if (tr.querySelector('.iba-jr-tick')) return;
            // in the PO cell: the Job column is hidden when the side panel is pinned
            const po = tr.querySelector('.wd-po-code');
            const first = (po && po.closest('td')) || tr.querySelector('td');
            if (!first) return;
            const c = document.createElement('input');
            c.type = 'checkbox';
            c.className = 'iba-jr-tick';
            c.title = 'Select for delete';
            c.setAttribute('aria-label', 'Select this job record');
            first.insertBefore(c, first.firstChild);
        });
    }

    function ensureBar(table) {
        let bar = document.getElementById('iba-jr-bulk');
        const wrap = table.closest('.table-wrapper') || table;
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'iba-jr-bulk';
            bar.className = 'iba-jr-bulk';
            bar.innerHTML =
                '<span class="iba-jr-bulk-n" data-n>0 selected</span>' +
                '<button type="button" data-sel="back"><i class="fa-solid fa-circle-check"></i> Select back in file</button>' +
                '<button type="button" data-sel="all"><i class="fa-solid fa-check-double"></i> Select all</button>' +
                '<button type="button" data-sel="none" title="Clear the ticks"><i class="fa-solid fa-xmark"></i> Clear</button>' +
                '<button type="button" class="is-danger" data-bulk-del disabled><i class="fa-solid fa-trash-can"></i> Delete selected</button>';
        }
        // on the tab line, right side (same grid cell as the folder tabs)
        const folder = document.getElementById('wd-jr-folder');
        if (folder && folder.parentNode && !folder.classList.contains('hidden')) {
            if (folder.nextElementSibling !== bar) folder.insertAdjacentElement('afterend', bar);
            bar.classList.add('is-on-tabs');
        } else {
            if (bar.nextElementSibling !== wrap) wrap.parentNode.insertBefore(bar, wrap);
            bar.classList.remove('is-on-tabs');
        }
        return bar;
    }
    function selected() {
        const t = recordsTable();
        return t ? rows(t.body).filter((tr) => { const c = tr.querySelector('.iba-jr-tick'); return c && c.checked; }) : [];
    }
    function updateBar() {
        const bar = document.getElementById('iba-jr-bulk');
        if (!bar) return;
        const n = selected().length;
        bar.querySelector('[data-n]').textContent = n + ' selected';
        const del = bar.querySelector('[data-bulk-del]');
        del.disabled = !n;
        del.innerHTML = '<i class="fa-solid fa-trash-can"></i> Delete selected' + (n ? ' (' + n + ')' : '');
        const t = recordsTable();
        const back = t ? rows(t.body).filter((tr) => tr.dataset.ibaOpo === 'back').length : 0;
        const sb = bar.querySelector('[data-sel="back"]');
        sb.hidden = !isOpoFor(currentTab());
        sb.innerHTML = '<i class="fa-solid fa-circle-check"></i> Select back in file (' + back + ')';
        sb.disabled = !back;
        rows(t ? t.body : document.createElement('tbody')).forEach((tr) => {
            const c = tr.querySelector('.iba-jr-tick');
            tr.classList.toggle('iba-jr-picked', !!(c && c.checked));
        });
    }

    function findEntry(key) {
        const lists = [];
        try { if (Array.isArray(allSystemEntries)) lists.push(allSystemEntries); } catch (_) {}
        try { if (Array.isArray(workdeskSystemEntries)) lists.push(workdeskSystemEntries); } catch (_) {}
        for (const l of lists) { const e = l.find((x) => x && String(x.key || '') === String(key)); if (e) return e; }
        return null;
    }
    async function bulkDelete(btn) {
        if (!isSuper()) { alert('Only the Super Admin can delete job records.'); return; }
        const d = mainDb();
        const picked = selected();
        if (!d || !picked.length) return;
        const lines = picked.slice(0, 12).map((tr) => {
            const e = findEntry(tr.getAttribute('data-key')) || {};
            return '• ' + [e.for || 'Job', e.po ? 'PO ' + e.po : '', e.vendorName, e.attention ? 'with ' + e.attention : ''].filter(Boolean).join(' · ');
        });
        if (picked.length > 12) lines.push('… and ' + (picked.length - 12) + ' more');
        if (!confirm('Delete ' + picked.length + ' job record' + (picked.length === 1 ? '' : 's') + ' permanently?\n\n' + lines.join('\n') + '\n\nThis cannot be undone.')) return;
        btn.disabled = true;
        let ok = 0;
        const failed = [];
        for (const tr of picked) {
            const key = tr.getAttribute('data-key');
            if (!key) continue;
            const e = findEntry(key) || {};
            try {
                await d.ref('job_entries/' + key).remove();
                try { if (typeof wdWriteWorkdeskJobRecentMarker === 'function') await wdWriteWorkdeskJobRecentMarker(key, e, 'deleted'); } catch (_) {}
                try { if (typeof wdRemoveLocalWorkdeskJobEntryCache === 'function') wdRemoveLocalWorkdeskJobEntryCache(key); } catch (_) {}
                tr.remove();
                ok++;
            } catch (err) {
                failed.push((e.po ? 'PO ' + e.po : key) + ': ' + ((err && err.message) || err));
            }
        }
        try { if (typeof wdClearWorkdeskDashboardCache === 'function') wdClearWorkdeskDashboardCache(); } catch (_) {}
        opoJobs = null;
        const c = document.getElementById('job-records-count-display');
        if (c) { const m = c.textContent.match(/(\d+)/); if (m) c.textContent = '(Total Records: ' + Math.max(0, Number(m[1]) - ok) + ')'; }
        try { if (typeof populateActiveTasks === 'function') populateActiveTasks(); } catch (_) {}
        updateBar();
        if (failed.length) alert(ok + ' deleted. These could not be deleted:\n\n' + failed.join('\n'));
        else if (typeof showToast === 'function') { try { showToast(ok + ' job record' + (ok === 1 ? '' : 's') + ' deleted', 'success'); } catch (_) {} }
    }

    document.addEventListener('change', (e) => {
        if (e.target && e.target.classList && e.target.classList.contains('iba-jr-tick')) updateBar();
    }, true);
    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        if (t.classList && t.classList.contains('iba-jr-tick')) { e.stopPropagation(); return; } // the row click opens the job
        const fb = t.closest('#job-records-table .iba-opo-file');
        if (fb) { e.preventDefault(); e.stopPropagation(); backInFile(fb); return; }
        const sel = t.closest('#iba-jr-bulk [data-sel]');
        const del = t.closest('#iba-jr-bulk [data-bulk-del]');
        if (!sel && !del) return;
        e.preventDefault();
        e.stopPropagation();
        if (del) { bulkDelete(del); return; }
        const tb = recordsTable();
        if (!tb) return;
        const mode = sel.getAttribute('data-sel');
        rows(tb.body).forEach((tr) => {
            const c = tr.querySelector('.iba-jr-tick');
            if (!c) return;
            c.checked = mode === 'all' ? true : mode === 'none' ? false : (tr.dataset.ibaOpo === 'back' || c.checked);
        });
        updateBar();
    }, true);

    function paint() {
        wrapFileCheck();
        const t = recordsTable();
        const bar = document.getElementById('iba-jr-bulk');
        if (!t) { if (bar) bar.hidden = true; return; }
        markReturned(t.body);
        if (isSuper() && rows(t.body).length) {
            addTicks(t.body);
            ensureBar(t.table).hidden = false;
            updateBar();
        } else if (bar) bar.hidden = true;
    }
    let queued = false;
    function queue() { if (queued) return; queued = true; setTimeout(() => { queued = false; paint(); }, 200); }
    function start() {
        paint();
        try { new MutationObserver(queue).observe(document.body, { childList: true, subtree: true }); } catch (_) {}
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    // ---- 18.0.0 patch 575: auto close when the PO is back in the file -------
    // An open Original PO job (PO Revision) whose PO is Active again in the PO
    // file (progress-po) is set to Completed, so it leaves everyone's Active
    // Task. Safe guard: only when the job saw the PO out of the file
    // (opoSeenOut) or the PO was filed on/after the job's day. p579: runs
    // only on the Super Admin office PC (ibaOfficeAutomationAllowed: Primary
    // PC, office hours, download guard) every 15 min; jobs from the saved
    // Job Records copy; one indexed progress-po read per open job.
    const AUTO_EVERY = 15 * 60 * 1000;
    const AUTO_KEY = 'iba-opo-auto-v1';
    const MONS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    function dayNum(v) {
        if (v == null || v === '') return 0;
        if (typeof v === 'number' && v > 1e11) { const d = new Date(v); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
        const t = String(v).trim();
        let m = /^(\d{1,2})[-\/ ]([A-Za-z]{3})[A-Za-z]*[-\/ ](\d{4})/.exec(t);
        if (m && MONS[m[2].toLowerCase()] != null) return +m[3] * 10000 + (MONS[m[2].toLowerCase()] + 1) * 100 + +m[1];
        m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
        if (m) return +m[1] * 10000 + +m[2] * 100 + +m[3];
        m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
        if (m) return +m[3] * 10000 + +m[2] * 100 + +m[1];
        return 0;
    }
    function jobDay(e) {
        const ts = Number(e.createdAt || e.timestamp || 0);
        return ts > 1e11 ? dayNum(ts) : dayNum(e.date);
    }
    function signedIn() { try { return !!(typeof currentApprover !== 'undefined' && currentApprover && currentApprover.Name); } catch (_) { return false; } }
    let autoBusy = false;
    async function autoClose(force) {
        if (autoBusy || !signedIn()) return 0;
        // p579: Firebase reads - only the Super Admin office PC (Primary) in office hours, download guard ok
        if (typeof window.ibaOfficeAutomationAllowed === 'function') { if (!window.ibaOfficeAutomationAllowed()) return 0; }
        else if (!isSuper() || (window.ibaDlMeter && !window.ibaDlMeter.backgroundOk())) return 0;
        if (typeof window.ibaJobsFromPocketWhere !== 'function') return 0; // jobs only from the saved Job Records copy, never a big query
        const pf = window.ibaPoFile, md = mainDb();
        if (!pf || !md || !progDb()) return 0;
        let last = 0;
        try { last = Number(localStorage.getItem(AUTO_KEY) || 0); } catch (_) {}
        if (!force && Date.now() - last < AUTO_EVERY) return 0;
        autoBusy = true;
        try { localStorage.setItem(AUTO_KEY, String(Date.now())); } catch (_) {}
        let closed = 0;
        try {
            const raw = (await window.ibaJobsFromPocketWhere((v) => !!v && isOpoFor(v.for) && !isClosed(v))) || {};
            const list = Object.keys(raw).map((k) => Object.assign({}, raw[k], { key: k })).filter((e) => normPO(e.po));
            for (const e0 of list) {
                const p = normPO(e0.po);
                let val = null;
                try { val = await pf.lookup(p); } catch (_) { continue; }
                const act = pf.activeOf(val);
                if (!act) {
                    archive.set(p, { found: false, at: Date.now() });
                    if (!e0.opoSeenOut) { try { await md.ref('job_entries/' + e0.key + '/opoSeenOut').set(true); e0.opoSeenOut = true; } catch (_) {} }
                    continue;
                }
                archive.set(p, { found: true, at: Date.now() });
                const filed = String((act[1] && (act[1].DateFiled || act[1].dateFiled)) || '').trim();
                const fd = dayNum(filed), jd = jobDay(e0);
                if (!e0.opoSeenOut && !(fd && jd && fd >= jd)) continue; // PO never left the file after this job
                // fresh copy of the job: still open?
                let e = null;
                try { const s = await md.ref('job_entries/' + e0.key).once('value'); e = s.val(); } catch (_) { e = null; }
                if (!e || !isOpoFor(e.for) || isClosed(e)) continue;
                const now = firebase.database.ServerValue.TIMESTAMP;
                const upd = { remarks: 'Completed', updatedAt: now, updatedBy: 'PO file (auto)', completedBy: 'PO file (auto)', completedAt: now };
                if (!String(e.details || '').trim()) upd.details = 'Original PO back in file (Active' + (filed ? ', filed ' + filed : '') + '). Closed automatically.';
                try { await md.ref('job_entries/' + e0.key).update(upd); } catch (_) { continue; }
                const local = Object.assign({}, e, upd, { key: e0.key, source: 'job_entry', updatedAt: Date.now(), completedAt: Date.now() });
                try { if (typeof wdWriteWorkdeskJobRecentMarker === 'function') await wdWriteWorkdeskJobRecentMarker(e0.key, local, 'updated'); } catch (_) {}
                try { if (typeof wdUpsertLocalWorkdeskJobEntryCache === 'function') wdUpsertLocalWorkdeskJobEntryCache(e0.key, local); } catch (_) {}
                closed++;
            }
        } catch (_) {
        } finally { autoBusy = false; }
        if (closed) {
            opoJobs = null;
            try { if (typeof wdClearWorkdeskDashboardCache === 'function') wdClearWorkdeskDashboardCache(); } catch (_) {}
            try { if (typeof populateActiveTasks === 'function') populateActiveTasks(); } catch (_) {}
            try { if (isSuper() && typeof window.ibaToast === 'function') window.ibaToast(closed + ' Original PO job' + (closed === 1 ? '' : 's') + ' completed: PO back in file'); } catch (_) {}
        }
        return closed;
    }
    setTimeout(function kick() { autoClose(false); setTimeout(kick, 60 * 1000); }, 20 * 1000);

    window.ibaOriginalPO = { inArchive: inArchive, openRevision: openRevision, autoClose: autoClose, dayNum: dayNum, refresh: () => { archive.clear(); opoJobs = null; paint(); } };
})();
