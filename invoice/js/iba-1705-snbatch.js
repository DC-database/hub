/* ==========================================================================
   js/iba-1705-snbatch.js — 17.0.5 patch 130
   Print summary notes (Super Admin, PC): every summary note dated TODAY in
   one print job, each with its own previous note.
   - Today's notes = note names with today's date in them, from the small
     note-name list the Summary Note already keeps (no invoice download).
   - Previous note = same vendor name (the note name without its date) with
     the latest earlier date, picked from the same list; changeable per row.
   - Print all: for each note the normal Summary Note is generated (same
     screen code, same small note index reads), its design C print page is
     taken, and all pages go to ONE print, each note from a new A4 page with
     its own "Previous note · Current note" line at the page bottom.
   window.ibaSummaryBatch.open()
   ========================================================================== */
(function () {
    'use strict';
    if (window.ibaSummaryBatch) return;
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = (id) => document.getElementById(id);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const MON = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*';

    function isSuper() {
        try { if (typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin()) return true; } catch (_) {}
        return !!(document.body && document.body.classList.contains('iba-is-super-admin'));
    }
    function say(msg) { try { if (typeof window.ibaToast === 'function') return window.ibaToast(msg); } catch (_) {} try { console.info('[IBA summary print] ' + msg); } catch (_) {} }

    // ---- note names ------------------------------------------------------------
    // 17.0.5 patch 131: a name with day + month but no year counts as this year
    const MI = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
    function dateOf(t) {
        const s = String(t || '').toLowerCase();
        if (/(?:^|[^0-9])(19|20)\d{2}(?![0-9])/.test(s)) { try { return (typeof imNoteTextDate === 'function') ? (imNoteTextDate(t) || 0) : 0; } catch (_) { return 0; } }
        const y = new Date().getFullYear();
        let m = /(?:^|[^0-9])(\d{1,2})(?:st|nd|rd|th)?[\s\/.,-]*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)/.exec(s);
        if (m) return Date.UTC(y, MI[m[2]], Number(m[1]));
        m = /(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\s\/.,-]*(\d{1,2})(?![0-9])/.exec(s);
        if (m) return Date.UTC(y, MI[m[1]], Number(m[2]));
        m = /(?:^|[^0-9])(\d{1,2})[\/.-](\d{1,2})(?![0-9\/.-])/.exec(s);
        if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return Date.UTC(y, Number(m[2]) - 1, Number(m[1]));
        return 0;
    }
    function usedAt(t) {
        try { const u = __imInvoiceNoteUsageMeta.get(imInvoiceNoteUsageKey(t)); return (u && Number(u.lastUsedAt)) || 0; } catch (_) { return 0; }
    }
    function vendorKey(t) {
        let s = ' ' + String(t || '').toLowerCase() + ' ';
        s = s.replace(new RegExp('\\b\\d{1,2}(st|nd|rd|th)?[\\s\\/.,-]*' + MON + '[\\s\\/.,-]*(19|20)\\d{2}\\b', 'g'), ' ')
            .replace(new RegExp('\\b' + MON + '[\\s\\/.,-]*\\d{1,2}(st|nd|rd|th)?[\\s\\/.,-]*(19|20)\\d{2}\\b', 'g'), ' ')
            .replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-](19|20)\d{2}\b/g, ' ')
            .replace(new RegExp('\\b' + MON + '[\\s\\/.,-]*(19|20)\\d{2}\\b', 'g'), ' ')
            .replace(new RegExp('\\b\\d{1,2}(st|nd|rd|th)?[\\s\\/.,-]*' + MON + '\\b', 'g'), ' ')
            .replace(new RegExp('\\b' + MON + '[\\s\\/.,-]*\\d{1,2}(st|nd|rd|th)?\\b', 'g'), ' ')
            .replace(/\b\d{1,2}[\/.-]\d{1,2}\b/g, ' ')
            .replace(/\b(19|20)\d{2}\b/g, ' ')
            .replace(/[^a-z0-9&]+/g, ' ').trim();
        return s;
    }
    function todayUTC() { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }
    async function names(fresh) {
        try { if (typeof loadInvoiceNoteIndex === 'function') await loadInvoiceNoteIndex(false); } catch (_) {}
        // 17.0.5 patch 133: only the notes used since the last check (fresh = the whole list once more)
        try { if (typeof window.ibaNotesFresh === 'function') await window.ibaNotesFresh(); } catch (_) {}
        if (fresh) { try { if (typeof loadInvoiceNoteIndex === 'function') await loadInvoiceNoteIndex(true); } catch (_) {} }
        try { if ((typeof allPOData === 'undefined' || !allPOData || !Object.keys(allPOData).length) && typeof ensureInvoicePOBaseDataFetched === 'function') await ensureInvoicePOBaseDataFetched(false); } catch (_) {}
        let set = null;
        try { set = (typeof allUniqueNotes !== 'undefined' && allUniqueNotes) ? allUniqueNotes : null; } catch (_) {}
        const meta = noteMeta();
        const out = [];
        (set ? Array.from(set) : []).forEach((t) => { const s = String(t || '').trim(); if (s && (typeof window.ibaNoteIsDated !== 'function' || window.ibaNoteIsDated(s))) { /* p105: summary names have a date */ const m = meta[s.toLowerCase()] || {}; out.push({ text: s, date: dateOf(s), vk: vendorKey(s), used: usedAt(s), vid: m.vid || '', vname: m.vname || '', done: !!m.done }); } });
        return includeSavedNoteNames(out, meta);
    }
    function isToday(n, today) {
        if (n.date) return n.date === today;
        const d = n.used ? new Date(n.used) : null;     // no date in the name: used today
        return !!d && Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) === today;
    }
    // 17.0.5 patch 132: same vendor even when the name grew or shrank
    // ("SunTech" = "SunTech Trading" = "Suntech Trading W.L.L.")
    const FILL = new Set(['trading', 'trade', 'traders', 'co', 'company', 'est', 'establishment', 'wll', 'w', 'l', 'llc', 'ltd', 'limited', 'qatar', 'doha', 'for', 'and', '&', 'the', 'group', 'contracting', 'contractors', 'services', 'service', 'general', 'gen', 'cont', 'intl', 'international', 'new', 'summary', 'note', 'payment']);
    function core(vk) { return String(vk || '').split(' ').filter((w) => w && !FILL.has(w)); }
    function sameVendor(a, b) {
        if (a.vid && b.vid && a.vid === b.vid) return 3;          // same vendor ID
        if (a.vname && b.vname && a.vname === b.vname) return 3;  // same vendor on the invoices
        if (!a.vk || !b.vk) return 0;
        if (a.vk === b.vk) return 2;
        const x = core(a.vk), y = core(b.vk);
        if (!x.length || !y.length) return 0;
        const short = x.length <= y.length ? x : y, long = short === x ? y : x;
        if (short.join(' ').length < 4) return 0;
        // every main word of the shorter name is in the longer one, first word the same
        // 17.0.5 patch 136: a cut-short word counts too ("Fittin" = "Fittings", "Pipe" = "Pipeline")
        const same = (w, v) => w === v || (Math.min(w.length, v.length) >= 4 && (w.indexOf(v) === 0 || v.indexOf(w) === 0));
        return same(short[0], long[0]) && short.every((w) => long.some((v) => same(w, v))) ? 1 : 0;
    }
    // 18.0.0 patch 160 (martin): Previous note = the same vendor's newest earlier note that is
    // already With Accounts / Paid (a finished summary). Notes still in For Summary / CEO Approval /
    // In Process, or with no invoice, are never filled in as Previous (still listed lower down).
    const DONE_RE = /^(with accounts|paid)$/i;
    function earlierOf(list, n) {
        return list.filter((x) => x !== n && x.date && n.date && x.date < n.date && sameVendor(x, n)).sort((a, b) => b.date - a.date);
    }
    // finished = not active now (For Summary / CEO Approval / In Process) when that list is read,
    // otherwise the note's saved status says With Accounts / Paid
    function finished(x) { const act = activeKeys(); return !!x.done && !act?.has(x.text.toLowerCase()); }
    function finishedFirst(list) { return list.filter(finished).concat(list.filter((x) => !finished(x))); }
    function prevPick(earlier, skip) {
        const d = earlier.find((x) => finished(x) && !(skip && skip(x)));
        return d ? d.text : '';
    }
    // 17.0.5 patch 132: each note's vendor ID from the saved note list (its last PO -> POVALUE2 Supplier ID)
    function noteMeta() {
        const out = {};
        let data = null;
        try { const c = (typeof getCache === 'function') ? getCache(typeof IM_NOTE_INDEX_CACHE_KEY !== 'undefined' ? IM_NOTE_INDEX_CACHE_KEY : 'cached_INVOICE_NOTE_INDEX') : null; data = c && c.data; } catch (_) {}
        const list = Array.isArray(data) ? data : Object.values(data || {});
        let pos = null;
        try { pos = (typeof allPOData !== 'undefined' && allPOData) ? allPOData : null; } catch (_) {}
        list.forEach((it) => {
            if (!it || typeof it !== 'object') return;
            const t = String(it.text || it.note || '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (!t) return;
            let po = String(it.lastPO || '').trim().toUpperCase();
            if (!po && it.refs && typeof it.refs === 'object') { const r = Object.values(it.refs)[0]; po = String((r && r.po) || '').trim().toUpperCase(); }
            const row = po && pos ? (pos[po] || null) : null;
            const vid = row ? String(row['Supplier ID'] || row['Supplier ID:'] || row['Vendor ID'] || '').trim() : '';
            // 18.0.0 patch 160: a note whose invoices went With Accounts / Paid = a finished summary
            const sts = [String(it.lastStatus || '')];
            try { Object.values(it.refs || {}).forEach((r) => sts.push(String((r && r.status) || ''))); } catch (_) {}
            const done = sts.some((x) => DONE_RE.test(x.trim()));
            out[t] = { vid: vid, vname: String(it.lastVendor || (row && row['Supplier Name']) || '').trim().toLowerCase(), done: done };
        });
        return out;
    }
    function plan(list) {
        const today = todayUTC();
        return list.filter((n) => isToday(n, today)).sort((a, b) => a.text.localeCompare(b.text)).map((n) => {
            const earlier = earlierOf(list, n);
            const others = list.filter((x) => x !== n && earlier.indexOf(x) === -1 && x.date && x.date < n.date).sort((a, b) => a.text.localeCompare(b.text)).map((x) => x.text);
            return { cur: n.text, prev: prevPick(earlier), options: earlier.map((x) => x.text), others: others };
        });
    }

    // 18.0.0 patch 104 (martin): only the summary notes whose invoices are in CEO Approval now.
    // Read only the CEO Approval rows of invoice_tasks_by_user/All (indexed on status), never invoice_entries.
    async function ceoNotes() {
        const out = {};
        let rows = {};
        try {
            const r = invoiceDb.ref('invoice_tasks_by_user/All');
            const ok = (typeof wdAllStatusIndexed === 'function') ? await wdAllStatusIndexed() : true;
            if (ok) rows = (await r.orderByChild('status').equalTo('CEO Approval').once('value')).val() || {};
            else if (typeof window.wdReadApprovalRowsFromAll === 'function') rows = await window.wdReadApprovalRowsFromAll();
        } catch (e) { console.warn('[IBA summary print] CEO Approval rows not read', e); return null; }
        Object.keys(rows || {}).forEach((k) => {
            const x = rows[k] || {};
            if (String(x.status || '').trim().toLowerCase() !== 'ceo approval') return;
            const t = (typeof window.ibaSumNoteOf === 'function') ? window.ibaSumNoteOf(x) : String(x.note || '').replace(/\s+/g, ' ').trim(); // p105: the Summary note
            if (!t) return;
            const key = t.toLowerCase();
            if (!out[key]) out[key] = { text: t, n: 0, items: [] };
            out[key].n++;
            // 18.0.0 patch 107: which invoices, for "Add to Batch Entry"
            const po = String(x.po || x.originalPO || '').trim(), ik = String(x.invoiceKey || x.key || k || '').trim();
            if (po && ik) out[key].items.push({ po: po, key: ik });
        });
        return out;
    }

    // 18.0.0 patch 105: shared with the Summary Note page suggestions (js/iba-1800-sumnote.js)
    function recentFrom() { const q = new Date(Date.now() + 3 * 3600e3); return Date.UTC(q.getUTCFullYear(), q.getUTCMonth() - 1, 1); } // 1st of last month, Qatar
    function noteObj(t, meta) { const m = (meta || {})[String(t).toLowerCase()] || {}; return { text: t, date: dateOf(t), vk: vendorKey(t), used: 0, vid: m.vid || '', vname: m.vname || '', done: !!m.done }; }
    function includeSavedNoteNames(list, meta = noteMeta()) {
        const known = new Set(list.map(n => n.text.toLowerCase()));
        const notes = list.slice();
        const include = row => {
            const text = String(window.ibaSumNoteOf?.(row) || '').replace(/\s+/g, ' ').trim();
            const key = text.toLowerCase();
            if (!text || known.has(key) || !dateOf(text)) return;
            known.add(key);
            notes.push(noteObj(text, meta));
        };
        const officeRows = window.ibaOfficeData?.rows?.() || [];
        officeRows.forEach(include);
        if (typeof allInvoiceData !== 'undefined' && allInvoiceData) {
            for (const invoices of Object.values(allInvoiceData)) {
                if (invoices && typeof invoices === 'object') Object.values(invoices).forEach(include);
            }
        }
        return notes;
    }
    function knownNames() {
        let set = null;
        try { set = (typeof allUniqueNotes !== 'undefined' && allUniqueNotes) ? allUniqueNotes : null; } catch (_) {}
        return (set ? Array.from(set) : []).map((t) => String(t || '').replace(/\s+/g, ' ').trim()).filter((t) => t && (typeof window.ibaNoteIsDated !== 'function' || window.ibaNoteIsDated(t)));
    }
    // 18.0.0 patch 160 (martin): Current note = the notes whose invoices are active now:
    // For Summary, CEO Approval or In Process. Read only those rows of invoice_tasks_by_user/All
    // (indexed on status, small), kept 2 minutes. Until read (or if it fails): the old dated list.
    const ACTIVE_ST = ['For Summary', 'CEO Approval', 'In Process'];
    let active = null, activeAt = 0, activeRun = null;
    async function refreshActive(force) {
        if (!force && active && Date.now() - activeAt < 120000) return active;
        if (activeRun) return activeRun;
        activeRun = (async () => {
            try {
                if (window.ibaShouldPauseFirebase && window.ibaShouldPauseFirebase('summary-active-notes', true)) return active;
                const r = invoiceDb.ref('invoice_tasks_by_user/All');
                const ok = (typeof wdAllStatusIndexed === 'function') ? await wdAllStatusIndexed() : true;
                if (!ok) return active;
                const snaps = await Promise.all(ACTIVE_ST.map((st) => r.orderByChild('status').equalTo(st).once('value')));
                const map = new Map();
                snaps.forEach((sn) => {
                    const rows = (sn && sn.val()) || {};
                    Object.keys(rows).forEach((k) => {
                        const x = rows[k] || {};
                        const t = String((typeof window.ibaSumNoteOf === 'function') ? window.ibaSumNoteOf(x) : (x.summaryNote || '')).replace(/\s+/g, ' ').trim();
                        if (t && !map.has(t.toLowerCase())) map.set(t.toLowerCase(), t);
                    });
                });
                active = Array.from(map.values());
                activeAt = Date.now();
            } catch (e) { console.warn('[IBA summary] active notes not read', e); }
            return active;
        })();
        try { return await activeRun; } finally { activeRun = null; }
    }
    function activeKeys() { return active ? new Set(active.map((t) => t.toLowerCase())) : null; }
    // current note suggestions
    // 18.0.0 patch 398 (martin): ONE suggestion per vendor = that vendor's most recent note.
    // 18.0.0 patch 439 (martin, 12-Dec): typing still showed nothing when the vendor's note was
    // not in the active list (For Summary / CEO Approval / In Process) and older than 24 h.
    // Now: the latest notes made (note list, last 21 days) that are NOT With Accounts / Paid,
    // plus the active notes; newest made first, one per vendor. No extra download.
    let lastCur = { active: 0, known: 0, out: 0 };
    // martin (12-Dec): only ONE suggestion = the latest note made that is not With Accounts (limit 1)
    function currentOptions(limit, query = '') {
        const meta = noteMeta();
        const seen = new Set(), pool = [];
        const act = activeKeys();
        const search = String(query).trim().toLowerCase().replace(/\s+/g, ' ');
        const add = (t, isActive) => {
            const s = String(t || '').replace(/\s+/g, ' ').trim(), k = s.toLowerCase();
            if (!s || seen.has(k)) return;
            seen.add(k);
            const o = noteObj(s, meta); o.used = usedAt(s); o.when = Math.max(o.used, o.date); o.act = !!isActive;
            pool.push(o);
        };
        (active || []).forEach((t) => add(t, true));
        const since = Date.now() - 21 * 864e5;
        const known = knownNames();
        known.forEach((t) => {
            const m = meta[t.toLowerCase()] || {};
            if (m.done && !(act && act.has(t.toLowerCase()))) return; // already With Accounts / Paid
            if (Math.max(usedAt(t), dateOf(t)) >= since) add(t, false);
        });
        const matches = search ? pool.filter(note =>
            [note.text, note.vname].some(value => String(value || '').toLowerCase().replace(/\s+/g, ' ').includes(search))
        ) : pool;
        matches.sort((a, b) => (search ? b.act - a.act : 0) || (b.when - a.when) || (b.act - a.act) || a.text.localeCompare(b.text));
        const out = [];
        matches.forEach((n) => { if (!out.some((x) => sameVendor(x, n))) out.push(n); });
        lastCur = { active: active ? active.length : -1, known: known.length, out: out.length };
        return out.slice(0, limit > 0 ? limit : out.length).map((x) => x.text);
    }
    // previous note suggestions: same vendor, before the current note, the newest `limit`
    function previousOptions(cur, limit) {
        const c = String(cur || '').replace(/\s+/g, ' ').trim();
        if (!c) return [];
        const meta = noteMeta();
        const list = knownNames().map((t) => noteObj(t, meta));
        const me = list.find((x) => x.text.toLowerCase() === c.toLowerCase()) || noteObj(c, meta);
        return finishedFirst(earlierOf(list, me)).filter((x, i, a) => a.findIndex((y) => y.text.toLowerCase() === x.text.toLowerCase()) === i).slice(0, limit || 3).map((x) => x.text);
    }
    // p160: the note to fill in as Previous (finished = With Accounts / Paid), '' when none
    function previousPick(cur) {
        const c = String(cur || '').replace(/\s+/g, ' ').trim();
        if (!c) return '';
        const meta = noteMeta();
        const list = knownNames().map((t) => noteObj(t, meta));
        const me = list.find((x) => x.text.toLowerCase() === c.toLowerCase()) || noteObj(c, meta);
        return prevPick(earlierOf(list, me));
    }

    async function verifiedPrevious(cur, limit = 3, checked = new Map(), list = null, signal) {
        const text = String(cur || '').replace(/\s+/g, ' ').trim();
        if (!text || typeof loadSummaryNoteInvoicesFromIndex !== 'function') return [];
        const meta = noteMeta();
        list ||= includeSavedNoteNames(knownNames().map(t => noteObj(t, meta)), meta);
        const current = list.find(n => n.text.toLowerCase() === text.toLowerCase()) || noteObj(text, meta);
        const verified = [];
        for (const note of earlierOf(list, current)) {
            if (signal?.aborted) throw signal.reason;
            const key = note.text.toLowerCase();
            if (!checked.has(key)) checked.set(key, (async () => {
                const result = await loadSummaryNoteInvoicesFromIndex('', note.text, {
                    exactNoteOnly: true, noteOnly: true, disableVendorBackfill: true,
                    allowBroadNoteIndex: false, strictFresh: true, trustMemory: false
                });
                const rows = result.current || [];
                return rows.length > 0 && rows.every(row => DONE_RE.test(String(row.status || '').trim()));
            })());
            if (await checked.get(key)) verified.push(note.text);
            if (verified.length >= limit) break;
        }
        return verified;
    }

    // ---- the window ---------------------------------------------------------------
    let win = null;
    let rafiSaved = [], rafiStarting = false;
    const summaryIds = rows => rows.map(r => JSON.stringify([String(r.po), String(r.key || r.invoiceKey)])).sort().join('|');
    async function startRafi(beforePrint) {
        if (!isSuper() || rafiStarting || !rafiSaved.length) return false;
        const reviewed = rafiSaved;
        rafiStarting = true;
        try {
            for (const item of reviewed) {
                const result = await loadSummaryNoteInvoicesFromIndex(item.prev, item.cur, {
                    exactNoteOnly: true, noteOnly: true, disableVendorBackfill: true,
                    allowBroadNoteIndex: false, strictFresh: true, trustMemory: false
                });
                const rows = result.current || [], prev = result.previous || [];
                if (summaryIds(rows) !== item.ids || !rows.every(row => /^(for summary|ceo approval)$/i.test(String(row.status || '').trim())) ||
                    (item.prev && (!prev.length || !prev.every(row => DONE_RE.test(String(row.status || '').trim()))))) {
                    if (rafiSaved === reviewed) rafiSaved = [];
                    throw new Error('The saved summary changed. Review the set and Save again.');
                }
            }
            if (rafiSaved !== reviewed || !isSuper()) return false;
            beforePrint?.();
            if (!await printAll(reviewed, true)) return false;
            rafiSaved = [];
            return true;
        } finally { rafiStarting = false; }
    }
    function close() { if (win) { win.remove(); win = null; } }
    async function savedPrintGroups(all, todayOnly, activeNotes, progress, signal) {
        const qatar = new Date(Date.now() + 3 * 3600e3);
        const today = Date.UTC(qatar.getUTCFullYear(), qatar.getUTCMonth(), qatar.getUTCDate());
        const groups = Object.create(null);
        const active = new Set((activeNotes || []).map(note => note.toLowerCase()));
        const candidates = all.filter(n => todayOnly ? n.date === today : active.has(n.text.toLowerCase()));
        let completed = 0;
        progress(`Checking saved groups (0 of ${candidates.length})…`);
        for (let i = 0; i < candidates.length; i += 4) {
            if (signal.aborted) throw signal.reason;
            await Promise.all(candidates.slice(i, i + 4).map(async note => {
            const result = await loadSummaryNoteInvoicesFromIndex('', note.text, {
                exactNoteOnly: true, noteOnly: true, disableVendorBackfill: true,
                allowBroadNoteIndex: false, strictFresh: true, trustMemory: false
            });
            const items = result.current || [];
            if (items.length && items.every(r => /^(for summary|ceo approval)$/i.test(String(r.status || '').trim()))) {
                groups[note.text.toLowerCase()] = { text: note.text, n: items.length, items };
            }
                progress(`Checking saved groups (${++completed} of ${candidates.length})…`);
            }));
        }
        return groups;
    }
    async function open({ todayOnly = false, activeOnly = false, saveForRafi = false, onSave } = {}) {
        const reviewSaved = todayOnly || activeOnly;
        if (!isSuper()) { say('Print summary notes is for the Super Admin only.'); return; }
        close();
        win = document.createElement('div');
        win.id = 'iba-esn';
        win.__onRafiSave = saveForRafi ? onSave : null;
        win.__saveForRafi = saveForRafi;
        win.className = 'iba-esn-ov iba-snb';
        win.innerHTML = '<div class="iba-esn-box is-wide" role="dialog" aria-modal="true" aria-label="Print summary notes">' +
            '<div class="iba-esn-head"><b><i class="fa-solid fa-print"></i> Print summary notes · ' + (todayOnly ? 'Today (Qatar)' : activeOnly ? 'Rafi · Ready for review' : 'CEO Approval') + '</b>' +
            '<button type="button" class="iba-esn-x" data-snb-x aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>' +
            '<div class="iba-esn-body"><p class="iba-esn-sub">Loading saved summary notes…</p></div>' +
            '<div class="iba-esn-foot"><span class="iba-esn-sub" data-snb-msg></span><span class="iba-esn-sp"></span>' +
            '<button type="button" class="iba-esn-btn" data-snb-x>Cancel</button>' +
            (!reviewSaved && typeof window.ibaAddToBatch === 'function' ? '<button type="button" class="iba-esn-btn" data-snb-batch disabled title="Put the CEO Approval invoices of the ticked notes in Batch Entry"><i class="fa-solid fa-table-list"></i> Add to Batch Entry</button>' : '') +
            '<button type="button" class="iba-esn-btn is-go" data-snb-go disabled><i class="fa-solid fa-print"></i> ' + (saveForRafi ? 'Save' : activeOnly ? 'Start printing' : 'Print all') + '</button></div></div>';
        document.body.appendChild(win);
        win.addEventListener('click', onClick);
        win.addEventListener('change', count);
        // 18.0.0 patch 104: the notes in CEO Approval (not "dated today" any more)
        const dialog = win;
        const body = dialog.querySelector('.iba-esn-body');
        const controller = new AbortController();
        const signal = controller.signal;
        const progress = message => { if (win === dialog && !signal.aborted) body.textContent = message; };
        const check = async work => {
            let timer;
            try {
                return await Promise.race([work, new Promise((_, reject) => {
                    timer = setTimeout(() => {
                        const error = new Error('The summary list took too long to load.');
                        controller.abort(error);
                        reject(error);
                    }, 30000);
                })]);
            } finally { clearTimeout(timer); }
        };
        let all, ceo;
        try {
            const [known, approvals, activeNotes] = await check(Promise.all([names(false), reviewSaved ? null : ceoNotes(), refreshActive(activeOnly).catch(() => null)]));
            all = known;
            const officeRows = window.ibaOfficeData?.rows?.() || [];
            if (activeOnly && !activeNotes && !officeRows.length) throw new Error('Could not load active summary notes.');
            const candidates = new Map();
            if (reviewSaved) {
                for (const note of activeNotes || []) candidates.set(note.toLowerCase(), note);
                for (const row of officeRows) {
                    if (!/^(for summary|ceo approval)$/i.test(String(row.status || '').trim())) continue;
                    const note = String(window.ibaSumNoteOf?.(row) || '').trim();
                    if (note) candidates.set(note.toLowerCase(), note);
                }
                const knownKeys = new Set(all.map(n => n.text.toLowerCase()));
                const meta = noteMeta();
                all = all.concat([...candidates].filter(([key]) => !knownKeys.has(key)).map(([, text]) => noteObj(text, meta)));
            }
            ceo = reviewSaved ? await check(savedPrintGroups(all, todayOnly, [...candidates.values()], progress, signal)) : approvals;
        } catch (error) {
            console.warn('[IBA summary] list unavailable', error);
            if (win === dialog) body.textContent = signal.aborted ? 'Loading timed out. Close this window and reopen Rafi’s Summary notes to retry.' : 'Could not read the summary notes. Try again.';
            return;
        }
        if (win !== dialog) return;
        if (ceo === null) { body.innerHTML = '<p class="iba-esn-sub">Could not read the CEO Approval list. Check the connection and try again.</p>'; return; }
        const ceoKeys = Object.keys(ceo);
        if (!ceoKeys.length) { body.textContent = todayOnly ? 'No notes dated today were found with all invoices in For Summary or CEO Approval.' : activeOnly ? 'No saved groups were found in For Summary or CEO Approval.' : 'No summary note is in CEO Approval right now.'; return; }
        ceoKeys.forEach((k) => { if (!all.some((n) => n.text.toLowerCase() === k)) all.push({ text: ceo[k].text, date: dateOf(ceo[k].text), vk: vendorKey(ceo[k].text), used: 0, vid: '', vname: '' }); });
        const checked = new Map();
        let rows;
        try {
            let verified = 0;
            progress(`Checking Previous notes (0 of ${ceoKeys.length})…`);
            rows = await check(Promise.all(all.filter(n => ceo[n.text.toLowerCase()])
                .sort((a, b) => (b.date - a.date) || a.text.localeCompare(b.text)).map(async n => {
                    const options = await verifiedPrevious(n.text, 3, checked, all, signal);
                    progress(`Checking Previous notes (${++verified} of ${ceoKeys.length})…`);
                    const group = ceo[n.text.toLowerCase()];
                    return { cur: n.text, prev: options[0] || '', options, count: group.n, items: group.items };
                })));
        } catch (error) {
            console.warn('[IBA summary] previous notes could not be verified', error);
            if (win === dialog) body.textContent = 'Could not verify Previous notes. Try again before printing.';
            return;
        }
        if (win !== dialog) return;
        const off = rows.some((r) => r.off);
        body.innerHTML = (off ? '<p class="iba-esn-sub"><b>No note with today\'s date found.</b> Here are your newest notes: tick the ones to print.</p>' : '') + '<p class="iba-esn-sub">Each note prints on its own A4 page with its previous note. The previous note is the same vendor\'s latest earlier note; change it if needed.</p>' +
            '<table class="iba-snb-t"><thead><tr><th><input type="checkbox" data-snb-all' + (off || activeOnly ? '' : ' checked') + ' aria-label="All"></th><th>' + (reviewSaved || off ? 'Summary note' : 'Summary note (CEO Approval)') + '</th><th>Previous note</th></tr></thead><tbody>' +
            rows.map((r, i) => '<tr><td><input type="checkbox" data-snb-on="' + i + '"' + (r.off || activeOnly ? '' : ' checked') + '></td><td><b>' + esc(r.cur) + '</b>' + (r.count ? ' <span class="iba-esn-sub">· ' + r.count + ' invoice' + (r.count === 1 ? '' : 's') + '</span>' : '') + '</td><td><select class="iba-esn-place iba-snb-prev" data-snb-prev="' + i + '">' +
                '<option value="">none</option>' + (r.options.length ? '<optgroup label="Same vendor">' + r.options.map((o) => '<option' + (o === r.prev ? ' selected' : '') + '>' + esc(o) + '</option>').join('') + '</optgroup>' : '') +
                ((r.others || []).length ? '<optgroup label="Other notes">' + r.others.map((o) => '<option>' + esc(o) + '</option>').join('') + '</optgroup>' : '') + '</select></td></tr>').join('') +
            '</tbody></table>';
        if (saveForRafi) rows.forEach((row, i) => {
            const saved = rafiSaved.find(item => item.cur === row.cur);
            if (!saved) return;
            win.querySelector('[data-snb-on="' + i + '"]').checked = true;
            if (!saved.prev || row.options.includes(saved.prev)) win.querySelector('[data-snb-prev="' + i + '"]').value = saved.prev;
        });
        win.__rows = rows;
        count();
    }
    function picked() {
        if (!win || !win.__rows) return [];
        return win.__rows.map((r, i) => {
            const on = win.querySelector('[data-snb-on="' + i + '"]');
            const pv = win.querySelector('[data-snb-prev="' + i + '"]');
            return on && on.checked ? { cur: r.cur, prev: pv ? pv.value : '', items: r.items || [] } : null;
        }).filter(Boolean);
    }
    function count(e) {
        if (!win) return;
        if (e && e.target && e.target.hasAttribute && e.target.hasAttribute('data-snb-all')) win.querySelectorAll('[data-snb-on]').forEach((c) => { c.checked = e.target.checked; });
        const n = picked().length;
        const go = win.querySelector('[data-snb-go]');
        if (go) { go.disabled = !n; go.textContent = (win.__saveForRafi ? 'Save' : 'Print all') + ' (' + n + ')'; }
        const bt = win.querySelector('[data-snb-batch]');
        if (bt) { const k = picked().reduce((a, r) => a + r.items.length, 0); bt.disabled = !k; bt.innerHTML = '<i class="fa-solid fa-table-list"></i> Add to Batch Entry' + (k ? ' (' + k + ')' : ''); }
    }
    function onClick(e) {
        if (e.target.closest('[data-snb-x]') || e.target === win) { close(); return; }
        const go = e.target.closest('[data-snb-go]');
        if (go && !go.disabled) {
            const list = picked();
            if (win.__saveForRafi && isSuper()) {
                rafiSaved = list.map(item => ({ ...item, ids: summaryIds(item.items) }));
                const done = win.__onRafiSave;
                close();
                done?.();
            } else if (!win.__saveForRafi) printAll(list);
        }
        const bt = e.target.closest('[data-snb-batch]');
        if (bt && !bt.disabled) toBatch(picked(), bt);
    }
    function msg(t) { const m = win && win.querySelector('[data-snb-msg]'); if (m) m.textContent = t; }

    // 18.0.0 patch 107 (martin): the ticked notes' invoices go to Batch Entry with their summary note.
    // Only invoices still in CEO Approval go (each one's status is read on its own, never the whole list).
    async function toBatch(list, btn) {
        const seen = {}, items = [];
        list.forEach((r) => (r.items || []).forEach((it) => { const id = it.po + '/' + it.key; if (!seen[id]) { seen[id] = 1; items.push(it); } }));
        if (!items.length) { msg('No invoice to add.'); return; }
        btn.disabled = true;
        msg('Checking ' + items.length + ' invoice' + (items.length === 1 ? '' : 's') + '…');
        const ok = [];
        let moved = 0;
        for (const it of items) {
            let st = '';
            try { st = String((await invoiceDb.ref('invoice_entries/' + it.po + '/' + it.key + '/status').once('value')).val() || ''); } catch (_) {}
            if (st.trim().toLowerCase() === 'ceo approval') ok.push(it); else moved++;
        }
        if (!ok.length) { msg('None of these invoices is in CEO Approval any more.'); btn.disabled = false; return; }
        msg('Adding ' + ok.length + ' to Batch Entry…');
        try {
            const r = await window.ibaAddToBatch(ok);
            if (r && r.error) throw new Error(r.error);
            const added = (r.added || []).length, had = (r.already_in_batch || []).length, miss = (r.not_added || []).length;
            say(added + ' added to Batch Entry' + (had ? ', ' + had + ' already there' : '') + (moved ? ', ' + moved + ' skipped (no longer CEO Approval)' : '') + (miss ? ', ' + miss + ' not found' : '') + '.');
            close();
        } catch (err) {
            btn.disabled = false;
            msg('Could not add them: ' + ((err && err.message) || err));
        }
    }

    // ---- build every page, then one print -------------------------------------------
    async function openSummaryScreen() {
        const area = $('summary-note-printable-area');
        const sec = $('im-summary-note');
        if (sec && !sec.classList.contains('hidden') && sec.getClientRects().length) return;
        const nav = document.querySelector('[data-iba-nav="im-summary-note"]') || $('summary-note-nav-link');
        if (nav) nav.click();
        for (let i = 0; i < 30; i++) { await wait(200); if (sec && sec.getClientRects().length) break; }
        void area;
    }
    let reviewedPrinting = false;
    async function printReviewed(items, beforePrint) {
        if (!isSuper() || reviewedPrinting) throw new Error('Summary printing is already running or unavailable.');
        if (!items.length || typeof loadSummaryNoteInvoicesFromIndex !== 'function') throw new Error('Summary lookup is unavailable.');
        reviewedPrinting = true;
        try {
            const keyOf = r => JSON.stringify([String(r.po), String(r.key)]);
            const normalize = text => String(text || '').trim().replace(/\s+/g, ' ').toLowerCase();
            const selected = new Map();
            const groups = new Map();
            for (const item of items) {
                const snapshot = await invoiceDb.ref('invoice_entries/' + item.po + '/' + item.key).once('value');
                const invoice = snapshot.val();
                const note = invoice && ibaSumNoteOf(invoice);
                if (!note || normalize(invoice.status) !== 'for summary') {
                    throw new Error('Save every selected invoice as For Summary with a SUM note before printing.');
                }
                selected.set(keyOf(item), note);
                const label = normalize(note);
                if (!groups.has(label)) groups.set(label, { note, keys: new Set() });
                groups.get(label).keys.add(keyOf(item));
            }
            await Promise.all([names(false), refreshActive().catch(() => null)]);
            const plan = [];
            const checked = new Map();
            for (const { note, keys } of groups.values()) {
                const exact = await loadSummaryNoteInvoicesFromIndex('', note, {
                    exactNoteOnly: true, noteOnly: true, disableVendorBackfill: true,
                    allowBroadNoteIndex: false, strictFresh: true, trustMemory: false
                });
                const current = exact.current || [];
                if (current.length !== keys.size || current.some(row => !keys.has(keyOf(row)) || normalize(row.status) !== 'for summary')) {
                    throw new Error('The saved rows for "' + note + '" differ from the selected list. Review the full group before printing.');
                }
                const [prev = ''] = await verifiedPrevious(note, 1, checked);
                plan.push({ cur: note, prev });
            }
            if (typeof beforePrint === 'function') beforePrint();
            return await printAll(plan, true) ? selected : null;
        } finally { reviewedPrinting = false; }
    }
    async function printLockedGroup(group, beforePrint) {
        if (!isSuper() || reviewedPrinting) throw new Error('Summary printing is already running or unavailable.');
        reviewedPrinting = true;
        try {
            const current = [];
            for (const item of group.items) {
                const invoice = (await invoiceDb.ref('invoice_entries/' + item.po + '/' + item.key).once('value')).val();
                if (String(invoice?.status || '').trim().toLowerCase() !== 'ceo approval') {
                    throw new Error('PO ' + item.po + ' is no longer in CEO Approval. Printing held.');
                }
                current.push({ ...invoice, po: String(item.po), key: String(item.key) });
            }
            const [prev = ''] = await verifiedPrevious(group.note, 1);
            if (typeof beforePrint === 'function') beforePrint();
            return await printAll([{ cur: group.note, prev, lockedRows: current }], true);
        } finally { reviewedPrinting = false; }
    }
    async function printAll(list, requireAll = false) {
        if (!list.length || typeof handleGenerateSummary !== 'function' || typeof window.ibaSummaryPrintBuild !== 'function') { say('The Summary Note is not ready on this page.'); return; }
        const go = win && win.querySelector('[data-snb-go]');
        if (go) go.disabled = true;
        await openSummaryScreen();
        const prevIn = $('summary-note-previous-input'), curIn = $('summary-note-current-input'), noteIn = $('summary-note-custom-notes-input');
        const keep = { prev: prevIn ? prevIn.value : '', cur: curIn ? curIn.value : '', note: noteIn ? noteIn.value : '' };
        const oldAlert = window.alert;
        const skipped = [];
        let lastAlert = '';
        window.alert = (m) => { lastAlert = String(m || ''); };
        const pages = [];
        let style = '';
        try {
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                msg('Preparing ' + (i + 1) + ' of ' + list.length + ': ' + it.cur);
                if (prevIn) prevIn.value = it.prev;
                if (curIn) curIn.value = it.cur;
                if (noteIn) noteIn.value = '';
                lastAlert = '';
                await handleGenerateSummary(it.lockedRows ? { lockedRows: it.lockedRows } : undefined);
                await wait(150);
                const area = $('summary-note-printable-area');
                const rows = document.querySelectorAll('#sn-table-body tr').length;
                if (!area || area.classList.contains('hidden') || !rows) { skipped.push(it.cur + (lastAlert ? ' (' + lastAlert + ')' : '')); continue; }
                window.__ibaSnBatch = false;
                const perPoHtml = await window.ibaSnPo?.preparePrint?.(it.lockedRows ? { progressOnly: true } : undefined);
                window.ibaSummaryPrintBuild({ perPoHtml });
                const host = $('sn-c');
                const root = host && host.shadowRoot;
                if (!root) { skipped.push(it.cur); continue; }
                const st = root.querySelector('style');
                if (st && !style) style = st.textContent;
                const page = root.querySelector('.p');
                if (page) pages.push({ html: page.outerHTML, foot: [it.prev ? 'Previous note: ' + it.prev : '', 'Current note: ' + it.cur].filter(Boolean).join('   ·   ') });
            }
        } catch (e) {
            console.warn('[IBA summary print]', e);
        } finally {
            window.alert = oldAlert;
        }
        if (requireAll && (skipped.length || pages.length !== list.length)) {
            if (go) go.disabled = false;
            throw new Error('A summary page could not be prepared. Review the saved notes and try again.');
        }
        if (!pages.length) { msg(''); if (go) go.disabled = false; say('Nothing to print: ' + (skipped.join('; ') || 'no invoices found')); return; }
        // one shadow page with every summary; each has its own named @page (own bottom line)
        const host = $('sn-c');
        const root = host.shadowRoot || host.attachShadow({ mode: 'open' });
        root.innerHTML = '<style>' + style + '\n.snb + .snb{break-before:page}</style>' +
            pages.map((p, i) => '<div class="snb" style="page:snb' + i + '">' + p.html + '</div>').join('');
        let css = '@media print { @page sn-c { margin-bottom: 18mm; }';
        pages.forEach((p, i) => {
            const t = p.foot.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ');
            css += ' @page snb' + i + ' { size: A4 portrait; margin: 6mm 7mm 18mm 7mm; @bottom-left { content: "' + t + '"; font-family: "Segoe UI", Inter, Arial, sans-serif; font-size: 7.5pt; font-style: italic; color: #8a97a3; vertical-align: top; } }';
        });
        css += ' }';
        let ps = $('sn-c-page');
        if (!ps) { ps = document.createElement('style'); ps.id = 'sn-c-page'; document.head.appendChild(ps); }
        ps.textContent = css;
        document.body.classList.add('iba-sn-print-c');
        window.__ibaSnBatch = true;
        close();
        const done = () => {
            window.removeEventListener('afterprint', done);
            window.__ibaSnBatch = false;
            if (prevIn) prevIn.value = keep.prev;
            if (curIn) curIn.value = keep.cur;
            if (noteIn) noteIn.value = keep.note;
            document.body.classList.remove('iba-sn-print-c');
        };
        window.addEventListener('afterprint', done);
        if (skipped.length) say('Not printed (no invoices): ' + skipped.join('; '));
        await wait(60);
        window.print();
        return true;
    }

    window.ibaSummaryBatch = { startRafi, printLockedGroup, rafiSavedCount: () => rafiSaved.length, printReviewed, verifiedPrevious, currentOptions, previousOptions, previousPick, refreshActive, currentDebug: () => Object.assign({}, lastCur), // p105, p160, p439
        open: open, _plan: plan, _vendorKey: vendorKey, _names: names, _print: printAll };
})();
