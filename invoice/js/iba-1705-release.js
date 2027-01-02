/* ==========================================================================
   js/iba-1705-release.js — 17.0.5 patch 38 (reworked in patch 39)
   Original PO file (progress-po database, records/<key>):
     PO, Status, DateFiled, DateReleased, SupplierName, ProjectID, Amount ...
   Status "Active" = the original paper PO is in martin's file.
   Inactive or blank = it is not.
   - window.ibaPoFile.activeOf(val): the Active record of a PO lookup
     (Invoice Entry badge, Batch +Del, Original PO "Back in file" use it).
   - +Del / folder button (Super Admin only) puts an Active PO on the
     Pull-out list (main db iba_assistant/po_pullout/<record key>).
     The PO stays Active.
   - Pull-out list (assistant skill "PO pull-out list"): tick Pulled while
     taking the papers out, then Proceed: ticked POs get Status "Inactive" +
     DateReleased today ("31-OCT-2026", same look as DateFiled); the list is
     emptied (unticked POs just leave the list and stay Active).
   - 17.0.5 patch 116: optional "Given to" name per row: Proceed also makes an
     Original PO job (status PO Revision, attention = that name) for it.
   ========================================================================== */
(function () {
    'use strict';
    const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const LIST = 'iba_assistant/po_pullout';
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const normPO = (v) => String(v == null ? '' : v).replace(/[^0-9]/g, '');

    function progDb() { try { return (typeof progressDb !== 'undefined' && progressDb && progressDb.ref) ? progressDb : null; } catch (_) { return null; } }
    function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : null; } catch (_) { return null; } }
    function isSuper() {
        try { if (typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin()) return true; } catch (_) {}
        return !!(document.body && document.body.classList.contains('iba-is-super-admin'));
    }
    function me() { try { return String((typeof currentApprover !== 'undefined' && currentApprover && currentApprover.Name) || '').trim(); } catch (_) { return ''; } }
    function say(msg) { try { if (typeof window.ibaToast === 'function') return window.ibaToast(msg); } catch (_) {} alert(msg); }
    function today() { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + '-' + d.getFullYear(); }

    // field names as Firebase spells them (PO / po, Status / status ...)
    function field(rec, name) {
        if (!rec) return '';
        if (rec[name] != null) return rec[name];
        const k = Object.keys(rec).find((x) => x.toLowerCase() === name.toLowerCase());
        return k ? rec[k] : '';
    }
    function keyOf(rec, name) { return Object.keys(rec || {}).find((x) => x.toLowerCase() === name.toLowerCase()) || name; }
    function isActive(rec) { return String(field(rec, 'Status') || '').trim().toLowerCase() === 'active'; }
    // val = snapshot.val() of a PO lookup -> [key, record] of the Active one, or null
    function activeOf(val) {
        if (!val || typeof val !== 'object') return null;
        const k = Object.keys(val).find((x) => isActive(val[x]));
        return k ? [k, val[k]] : null;
    }
    async function lookup(po) {
        const d = progDb();
        const p = normPO(po);
        if (!d || !p) return null;
        const ref = d.ref('records');
        let s = await ref.orderByChild('PO').equalTo(p).once('value');
        if (!s.exists()) s = await ref.orderByChild('PO').equalTo(parseInt(p, 10)).once('value');
        return s.exists() ? s.val() : null;
    }

    // ---- the list (small: emptied on every Proceed) ----------------------
    let list = {};
    let listOn = false, listReady = false;
    function watchList() {
        if (listOn || !isSuper()) return;
        const d = mainDb();
        if (!d) return;
        listOn = true;
        d.ref(LIST).on('value', (s) => {
            list = s.val() || {};
            listReady = true;
            markButtons();
            if (win && win.isConnected) draw(win);
        }, () => { listOn = false; });
    }
    const onList = (p) => Object.keys(list).some((k) => normPO(list[k] && list[k].po) === normPO(p));

    function markButton(b) {
        const p = normPO(b.dataset.poFilePo);
        if (!p || !onList(p)) return;
        if (b.id === 'im-modal-deletion-list-btn') { b.innerHTML = '<i class="fa-solid fa-check"></i>'; }
        else b.innerHTML = '<i class="fa-solid fa-check"></i> On pull-out list';
        b.title = 'On the PO pull-out list';
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
        b.classList.add('is-added');
    }
    function markButtons() { document.querySelectorAll('#im-po-collect-btn, .im-po-collect-btn, #im-modal-deletion-list-btn').forEach(markButton); }
    // buttons drawn later (new search, Batch card) pick up "On pull-out list" too
    if (typeof window.imResetPOFileActionButton === 'function') {
        const reset = window.imResetPOFileActionButton;
        window.imResetPOFileActionButton = function (button) {
            const r = reset.apply(this, arguments);
            watchList();
            if (button) markButton(button);
            return r;
        };
    }

    // ---- +Del / folder: put it on the list ---------------------------------
    const busy = new Set();
    // 17.0.5 patch 68: one PO -> { po, ok, why } (used by +Del and by the box in the list window)
    async function addOne(poNumber) {
        const p = normPO(poNumber);
        if (!p) return { po: String(poNumber || ''), ok: false, why: 'not a PO number' };
        if (busy.has(p)) return { po: p, ok: false, why: 'busy' };
        busy.add(p);
        try {
            watchList();
            if (onList(p)) return { po: p, ok: false, why: 'already on the list' };
            const val = await lookup(p);
            const hit = activeOf(val);
            if (!hit) { const c = await classify(p, val); return Object.assign({ po: p, ok: false }, c); }
            if (list[hit[0]]) return { po: p, ok: false, why: 'already on the list' };
            const rec = hit[1];
            const row = {
                po: String(field(rec, 'PO') || p), supplier: String(field(rec, 'SupplierName') || ''), project: String(field(rec, 'ProjectID') || ''),
                amount: field(rec, 'Amount') === '' ? '' : field(rec, 'Amount'), dateFiled: String(field(rec, 'DateFiled') || ''),
                addedBy: me(), addedAt: Date.now(), pulled: false
            };
            await mainDb().ref(LIST + '/' + hit[0]).set(row);
            list[hit[0]] = row;
            markButtons();
            return { po: p, ok: true, why: 'added' };
        } catch (err) {
            console.error('PO pull-out list:', err);
            return { po: p, ok: false, why: 'could not add: ' + ((err && err.message) || err) };
        } finally { busy.delete(p); }
    }
    // 17.0.5 patch 69: why is a PO not Active? (one small read of that PO's invoices, never the whole list)
    function invDb() { try { return (typeof invoiceDb !== 'undefined' && invoiceDb && invoiceDb.ref) ? invoiceDb : null; } catch (_) { return null; } }
    async function classify(p, val) {
        if (!val || typeof val !== 'object' || !Object.keys(val).length) return { kind: 'none', why: 'not in the PO file' };
        const recs = Object.keys(val).map((k) => val[k] || {});
        const rec = recs.find((r) => String(field(r, 'DateReleased') || '').trim()) || recs[0];
        const vendor = String(field(rec, 'SupplierName') || ''), site = String(field(rec, 'ProjectID') || '');
        const rel = String(field(rec, 'DateReleased') || '').trim();
        if (rel) return { kind: 'released', why: 'Inactive · released ' + rel + ' (returned to Accounts)', vendor, site };
        // 17.0.5 patch 70: the DATE FILED decides (an invoice can arrive before the paper PO)
        const filed = String(field(rec, 'DateFiled') || '').trim();
        if (filed) return { kind: 'inactive', why: 'Inactive · was in your file (filed ' + filed + ', no release date)', vendor, site };
        let hasInv = false;
        try { const d = invDb(); if (d) { const s = await d.ref('invoice_entries/' + p).limitToFirst(1).once('value'); hasInv = !!(s && s.exists && s.exists()); } } catch (_) {}
        return { kind: 'proc', why: 'Still with Procurement (never filed' + (hasInv ? ', invoice already entered' : '') + ')', vendor, site };
    }
    // WhatsApp to Reception (Hafiz) asking for the original PO papers: the message is only prepared, you press Send
    function receptionNumber() {
        let all = {};
        try { all = (typeof window.getApproversDataSafe === 'function' && window.getApproversDataSafe()) || {}; } catch (_) {}
        if (!all || !Object.keys(all).length) { try { all = (typeof allApproverData !== 'undefined' && allApproverData) || {}; } catch (_) {} }
        const hit = Object.keys(all).map((k) => all[k] || {}).find((a) => /^hafiz\b/i.test(String(a.Name || '').trim()));
        let m = hit ? String(hit.Mobile || hit.mobile || '').replace(/\D/g, '') : '';
        if (m.length === 8) m = '974' + m;
        return m;
    }
    function requestOriginal(items) {
        const n = receptionNumber();
        if (!n) { say("Hafiz's mobile is not in the user list."); return; }
        const lines = items.map((x) => '• PO ' + x.po + (x.vendor ? ' · ' + x.vendor : '') + (x.site ? ' · Site ' + x.site : '')).join('\n');
        const text = 'Hi Hafiz, please send me the original PO' + (items.length > 1 ? 's' : '') + ':\n' + lines + '\n\nThank you,\n' + (me() || '');
        window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }
    async function addToList(poNumber) {
        if (!isSuper()) { say('Only the Super Admin can use the PO pull-out list.'); return; }
        const r = await addOne(poNumber);
        if (r.why === 'busy') return;
        say(r.ok ? 'PO ' + r.po + ' added to the pull-out list.' : 'PO ' + r.po + ': ' + r.why + '.');
    }
    window.imAddToDeletionCollection = addToList;

    const DAILY_PULL = 'iba_assistant/po_pullout_daily';
    let dailyBusy = false;
    async function collectDailyPullOut(day, collected) {
        if (!isSuper() || !collected.length) return 0;
        const byPO = new Map();
        for (const item of collected) {
            const po = normPO(item.po);
            if (!po) continue;
            if (!byPO.has(po)) byPO.set(po, new Set());
            if (item.inv?.invNumber) byPO.get(po).add(String(item.inv.invNumber));
        }
        const eligible = {};
        for (const [po, refs] of byPO) {
            const active = activeOf(await lookup(po));
            if (!active) continue;
            const [key, rec] = active;
            eligible[po] = { key, po, supplier: String(field(rec, 'SupplierName') || ''),
                project: String(field(rec, 'ProjectID') || ''), refs: [...refs] };
        }
        if (!Object.keys(eligible).length) return 0;
        const added = Object.keys(eligible).length;
        const batches = mainDb().ref(DAILY_PULL);
        const merge = (batch, items) => {
            const result = batch || { pending: true };
            result.items ||= {};
            for (const [po, item] of Object.entries(items)) {
                const refs = [...new Set([...(result.items[po]?.refs || []), ...item.refs])];
                result.items[po] = { ...item, refs };
            }
            return result;
        };
        const saved = await batches.child(day).transaction(batch =>
            batch?.state ? undefined : merge(batch, eligible));
        if (!saved.committed) {
            // p372: today's list was already printed -> a new list for today (2026-12-08-2, -3 ...), printed right away
            for (let i = 2; i < 60; i++) {
                if ((await batches.child(day + '-' + i).transaction(batch => batch?.state ? undefined : merge(batch, eligible))).committed) return added;
            }
            throw new Error('Could not find an open daily pull-out list.');
        }
        return added;
    }

    async function closeDailyPullOut(upTo, opt) {
        opt = opt || {};
        // p389: returns what happened, so Sami can say it (was silent)
        const out = { printed: [], empty: 0, errors: [], waiting: 0, busy: false };
        if (!isSuper() || !window.ibaOfficePrint?.printDailyPullOut) { out.errors.push('the print part of the office is not loaded'); return out; }
        if (dailyBusy) { out.busy = true; return out; }
        dailyBusy = true;
        try {
            const batches = mainDb().ref(DAILY_PULL);
            // Completed batches are kept for the dated history. Query only pending days.
            const pending = (await batches.orderByChild('pending').equalTo(true).once('value')).val() || {};
            for (const day of Object.keys(pending).filter(day => day.slice(0, 10) <= upTo).sort((a, b) => a.slice(0, 10).localeCompare(b.slice(0, 10)) || (Number(a.slice(11)) || 1) - (Number(b.slice(11)) || 1))) {
                const ref = batches.child(day);
                // p390: Firebase may call a transaction first with null (no local copy). Returning undefined
                // there cancels it without asking the server (same bug as p156), so the list was never claimed.
                const claim = await ref.transaction(batch => {
                    if (batch === null) return null;
                    if (!batch?.pending || !batch.items || (!opt.force && Number(batch.claimUntil || 0) > Date.now())) return;
                    return { ...batch, state: batch.state || 'closing', claimUntil: Date.now() + 240000 };
                });
                if (!claim.committed) { out.waiting++; continue; }
                let batch = claim.snapshot.val();
                if (!batch || !batch.items || !batch.claimUntil) continue;
                try {
                    if (batch.state === 'closing') {
                        const items = {};
                        for (const [po, item] of Object.entries(batch.items)) {
                            const rec = (await progDb().ref('records/' + item.key).once('value')).val();
                            const manual = (await mainDb().ref(LIST + '/' + item.key).once('value')).val();
                            if (isActive(rec) && normPO(field(rec, 'PO')) === po && !manual?.givenTo && !manual?.pulled) items[po] = item;
                        }
                        if (!Object.keys(items).length) {
                            await ref.update({ pending: false, state: 'empty', claimUntil: null });
                            out.empty++;
                            continue;
                        }
                        await ref.update({ items, state: 'queued' });
                        batch = { ...batch, items, state: 'queued' };
                    }
                    if (batch.state === 'queued') {
                        const ordered = Object.values(batch.items).sort((a,b) => Number(a.po) - Number(b.po));
                        await window.ibaOfficePrint.printDailyPullOut(day, ordered, opt);
                        await ref.update({ state: 'accepted', acceptedAt: Date.now() });
                    }
                    const [yyyy, mm, dd] = day.split('-');
                    const legacy = dd + '-' + MON[Number(mm) - 1] + '-' + yyyy;
                    const count = Object.keys(batch.items).length;
                    // p391: same write as the manual pull-out list (read, then update), checked after.
                    const marked = [], notMarked = [];
                    for (const item of Object.values(batch.items)) {
                        try {
                            const recRef = progDb().ref('records/' + item.key);
                            const cur = (await recRef.once('value')).val();
                            if (!cur) throw new Error('not in Progress-PO');
                            if (normPO(field(cur, 'PO')) !== item.po) throw new Error('record is now another PO');
                            if (isActive(cur)) {
                                // p446: only Status + DateReleased, like the manual list. Progress-PO rules refuse any other field
                                // (DailyPullOutBatch made every daily write PERMISSION_DENIED); the day is kept in po_pullout_daily.
                                await recRef.update({ [keyOf(cur, 'Status')]: 'Inactive', [keyOf(cur, 'DateReleased')]: legacy });
                                const after = (await recRef.once('value')).val();
                                if (isActive(after)) throw new Error('still Active after saving');
                            }
                            marked.push(item.po);
                            await mainDb().ref(LIST + '/' + item.key).transaction(row =>
                                row === null ? null : (row && !row.givenTo && !row.pulled ? null : undefined));
                        } catch (e) { notMarked.push(item.po + ' (' + ((e && e.message) || e) + ')'); }
                    }
                    if (notMarked.length) {
                        await ref.update({ claimUntil: null, error: 'Printed, but not marked Inactive: ' + notMarked.join(', ') });
                        out.errors.push('printed, but not marked Inactive: ' + notMarked.join(', '));
                        window.ibaOfficeLog?.('Sami: printed, but these POs are still Active: ' + notMarked.join(', '));
                        continue;
                    }
                    await ref.update({ pending: false, state: 'pulled', pulledAt: Date.now(), claimUntil: null, error: null });
                    window.ibaOfficeLog?.('Sami: ' + count + ' POs on the ' + day + ' pull-out list accepted by ' + (opt.printer || window.ibaOfficePrint.pullPrinter?.() || 'THE NEW BLACK') + '.');
                    out.printed.push({ day, count, pos: marked });
                } catch (error) {
                    await ref.update({ claimUntil: Date.now() + 120000, error: String(error.message || error).slice(0, 250) });
                    window.ibaOfficeLog?.('Sami: ' + day + ' pull-out list remains pending. ' + (error?.message || 'Check the print helper.'));
                    out.errors.push(day + ': ' + (error?.message || error));
                }
            }
        } finally { dailyBusy = false; }
        return out;
    }

    // p389: print today's newest list again (POs already Inactive; nothing is changed)
    async function reprintDailyPullOut(day, opt) {
        if (!isSuper()) throw new Error('Only the Super Admin can print the pull-out list.');
        const all = (await mainDb().ref(DAILY_PULL).orderByKey().startAt(day).endAt(day + '-~').once('value')).val() || {};
        const keys = Object.keys(all).filter((k) => all[k]?.items && /^(pulled|accepted|queued)$/.test(all[k].state || ''))
            .sort((a, b) => (Number(a.slice(11)) || 1) - (Number(b.slice(11)) || 1));
        if (!keys.length) return null;
        const k = keys[keys.length - 1];
        const ordered = Object.values(all[k].items).sort((a, b) => Number(a.po) - Number(b.po));
        await window.ibaOfficePrint.printDailyPullOut(k, ordered, Object.assign({}, opt, { force: true }));
        return { day: k, count: ordered.length };
    }

    // ---- the Pull-out list window -----------------------------------------
    function money(v) { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && String(v).trim() !== '' ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : esc(v); }
    const rows = () => Object.keys(list).map((k) => Object.assign({ key: k }, list[k])).sort((a, b) => Number(normPO(a.po)) - Number(normPO(b.po)));

    let win = null;
    function close() { if (win && win.isConnected) win.remove(); win = null; }
    let savedPull = [], startingPull = false;
    function pullRows(w) {
        return Array.isArray(w.__reviewPOs) && w.__reviewPOs.length
            ? rows().filter(row => w.__reviewPOs.includes(String(row.po))) : rows();
    }
    function savePullReview(w) {
        if (!isSuper() || w.querySelector('.iba-pull-to.is-bad')) return;
        savedPull = pullRows(w).filter(row => row.pulled).map(row => ({ ...row }));
        const saved = w.__onReviewSaved;
        close();
        saved?.();
    }
    async function startPullReview() {
        if (!isSuper() || startingPull || !savedPull.length) return false;
        startingPull = true;
        try {
            const fresh = (await mainDb().ref(LIST).once('value')).val() || {};
            for (const row of savedPull) {
                const current = fresh[row.key];
                if (!current?.pulled || (current.givenTo || '') !== (row.givenTo || '') || String(current.po) !== String(row.po)) {
                    savedPull = [];
                    throw new Error('The Pull Out list changed. Review and Save again.');
                }
                const record = (await progDb().ref('records/' + row.key).once('value')).val();
                if (!isActive(record) || normPO(field(record, 'PO')) !== normPO(row.po)) {
                    savedPull = [];
                    throw new Error('A reviewed PO is no longer Active. Review the set again.');
                }
            }
            const picked = savedPull;
            const w = document.createElement('div');
            const error = document.createElement('p');
            error.className = 'iba-esn-err';
            w.append(error);
            const button = document.createElement('button');
            await proceed(w, button, picked);
            if (error.textContent) { savedPull = []; throw new Error(error.textContent); }
            savedPull = [];
            return true;
        } finally { startingPull = false; }
    }
    async function openList(opts) {
        if (!isSuper()) { say('The PO pull-out list is for the Super Admin only.'); return; }
        close();
        win = document.createElement('div');
        win.id = 'iba-esn';
        win.className = 'iba-esn-ov iba-pull';
        win.tabIndex = -1;
        win.__reviewOnly = !!opts?.review;
        win.__reviewPOs = opts?.reviewPOs;
        win.__onReviewSaved = opts?.onReviewSaved;
        win.innerHTML = '<div class="iba-esn-box is-wide" role="dialog" aria-modal="true" aria-label="PO pull-out list">' +
            '<div class="iba-esn-head"><b><i class="fa-solid fa-folder-minus"></i> PO pull-out list</b>' +
            '<button type="button" class="iba-esn-x" data-pull-x aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>' +
            '<div class="iba-esn-body"><p class="iba-esn-sub">Take these original POs out of your file and tick <b>Pulled</b>. Then press <b>' + (opts?.review ? 'Save</b>, then Start on Sami’s card to mark the reviewed POs Inactive.' : 'Proceed</b>: ticked POs become Inactive and the list is cleared.') + ' Someone taking the PO? Put the name in <b>Given to</b>: an Original PO job (PO Revision) is made for them.</p>' +
            '<form class="iba-pull-add" data-pull-add autocomplete="off"><input type="text" inputmode="numeric" data-pull-q placeholder="Forgot +Del? Type PO numbers, e.g. 57376, 54719" aria-label="PO numbers to add">' +
            '<button type="submit" class="iba-esn-btn is-go"><i class="fa-solid fa-cart-plus"></i> Add</button></form><div class="iba-pull-res" data-pull-res></div>' +
            '<div class="iba-pull-out"><p class="iba-esn-sub"><i class="fa-solid fa-circle-notch fa-spin"></i> Loading…</p></div><div class="iba-esn-err"></div></div>' +
            '<div class="iba-esn-foot"><span class="iba-esn-picked" data-pull-count></span><span class="iba-esn-sp"></span>' +
            '<button type="button" class="iba-esn-btn" data-pull-x>Close</button>' +
            '<button type="button" class="iba-esn-btn is-go" data-pull-go disabled><i class="fa-solid fa-check-double"></i> ' + (opts?.review ? 'Save' : 'Proceed') + '</button></div></div>';
        const host = (opts && opts.host) || document.body;
        host.appendChild(win);
        if (host !== document.body) win.style.zIndex = '50';
        const w = win;
        w.addEventListener('click', (e) => {
            if (e.target === w || e.target.closest('[data-pull-x]')) return close();
            const b = e.target.closest('button');
            if (!b) return;
            if (b.hasAttribute('data-pull-go') && !b.disabled) return w.__reviewOnly ? savePullReview(w) : proceed(w, b);
            if (b.dataset.pullTick) return tick(w, b.dataset.pullTick);
            if (b.dataset.pullDrop) return drop(w, b.dataset.pullDrop);
            if (b.dataset.pullReq) { const x = (w.__proc || []).find((r) => r.po === b.dataset.pullReq); return requestOriginal([x || { po: b.dataset.pullReq }]); }
            if (b.hasAttribute('data-pull-reqall')) return requestOriginal(w.__proc || []);
        });
        w.addEventListener('change', (e) => { const i = e.target.closest && e.target.closest('[data-pull-to]'); if (i) setGiven(w, i); });
        w.addEventListener('submit', (e) => { if (e.target.closest('[data-pull-add]')) { e.preventDefault(); addTyped(w); } });
        w.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); close(); }
            else if (e.key === 'Enter' && e.target.closest('[data-pull-to]')) { e.preventDefault(); e.target.blur(); }
            else if (e.key === 'Enter' && !e.target.closest('button') && !e.target.closest('[data-pull-add]')) { e.preventDefault(); const go = w.querySelector('[data-pull-go]'); if (!go.disabled) go.click(); }
        });
        w.focus();
        if (opts && opts.add) { const q = w.querySelector('[data-pull-q]'); if (q) q.focus(); }
        try { const s = await mainDb().ref(LIST).once('value'); list = s.val() || {}; listReady = true; }
        catch (e) { w.querySelector('.iba-esn-err').textContent = 'Could not load the list: ' + ((e && e.message) || e); }
        watchList();
        draw(w);
    }
    // 17.0.5 patch 68: the box in the window adds POs like a cart (only Active POs, never twice)
    async function addTyped(w) {
        const q = w.querySelector('[data-pull-q]'), res = w.querySelector('[data-pull-res]');
        const pos = Array.from(new Set(String((q && q.value) || '').split(/[\s,;]+/).map(normPO).filter(Boolean)));
        if (!pos.length) { if (q) q.focus(); return; }
        const btn = w.querySelector('[data-pull-add] button');
        if (btn) btn.disabled = true;
        res.innerHTML = '<span class="iba-pull-chip"><i class="fa-solid fa-circle-notch fa-spin"></i> Checking ' + pos.length + ' PO' + (pos.length === 1 ? '' : 's') + '…</span>';
        const out = [];
        for (const p of pos) out.push(await addOne(p));
        if (btn) btn.disabled = false;
        unsure(w);
        draw(w);
        const proc = out.filter((r) => (r.kind === 'proc' || r.kind === 'none'));
        w.__proc = proc;
        res.innerHTML = out.map((r) => '<span class="iba-pull-chip ' + (r.ok ? 'is-ok' : (r.why === 'already on the list' ? 'is-same' : ((r.kind === 'proc' || r.kind === 'none') ? 'is-proc' : 'is-bad'))) + '"><b>' + esc(r.po) + '</b> ' +
            esc(r.ok ? 'added' : r.why) + ((r.kind === 'proc' || r.kind === 'none') ? ' <button type="button" class="iba-pull-req" data-pull-req="' + esc(r.po) + '" title="WhatsApp to Reception asking for the original PO"><i class="fa-brands fa-whatsapp"></i> Request original PO</button>' : '') + '</span>').join('') +
            (proc.length > 1 ? '<button type="button" class="iba-pull-req is-all" data-pull-reqall><i class="fa-brands fa-whatsapp"></i> Request all (' + proc.length + ')</button>' : '');
        if (q) { q.value = ''; q.focus(); }
    }
    function draw(w) {
        const all = pullRows(w);
        const out = w.querySelector('.iba-pull-out');
        const done = all.filter((x) => x.pulled).length;
        const go = w.querySelector('[data-pull-go]');
        w.querySelector('[data-pull-count]').innerHTML = all.length ? '<b>' + done + '</b> of ' + all.length + ' pulled' : '';
        if (go && !go.dataset.sure) go.disabled = w.__reviewOnly ? !done : !all.length;
        if (!all.length) { out.innerHTML = '<p class="iba-esn-sub">The list is empty. Type PO numbers above, or use +Del or the folder button on an Active PO.</p>'; return; }
        out.innerHTML = '<div class="iba-esn-scroll"><table class="iba-esn-table"><thead><tr><th>#</th><th>PO</th><th>Supplier</th><th>Project</th><th style="text-align:right">Amount</th><th>Date filed</th><th title="Optional: who takes the original PO. Proceed makes an Original PO job (PO Revision) for that person">Given to</th><th></th></tr></thead><tbody>' +
            all.map((x, i) => '<tr class="' + (x.pulled ? 'is-pulled' : '') + '"><td>' + (i + 1) + '</td><td><b>' + esc(x.po) + '</b></td><td>' + esc(x.supplier) +
                '</td><td>' + esc(x.project) + '</td><td style="text-align:right">' + money(x.amount) + '</td><td>' + esc(x.dateFiled) + '</td>' +
                '<td><input type="text" class="iba-pull-to" list="iba-pull-users" data-pull-to="' + esc(x.key) + '" value="' + esc(x.givenTo || '') + '" placeholder="optional" aria-label="Given to (optional)" autocomplete="off"></td>' +
                '<td class="iba-pull-acts"><button type="button" class="iba-esn-btn is-small' + (x.pulled ? ' is-go' : '') + '" data-pull-tick="' + esc(x.key) + '">' +
                (x.pulled ? '<i class="fa-solid fa-check"></i> Pulled' : '<i class="fa-regular fa-square"></i> Pulled') + '</button>' +
                '<button type="button" class="iba-esn-btn is-small" data-pull-drop="' + esc(x.key) + '" title="Take it off the list (it stays Active)" aria-label="Remove from list"><i class="fa-solid fa-xmark"></i></button></td></tr>').join('') +
            '</tbody></table></div>' + usersList();
    }
    // ---- 17.0.5 patch 116: "Given to" -> Original PO job (PO Revision) ----
    function users() {
        try {
            const a = (typeof allUsersData !== 'undefined' && Array.isArray(allUsersData)) ? allUsersData : [];
            return a.filter((u) => u && u.Name && String(u.Status || '').trim().toLowerCase() !== 'disabled').map((u) => String(u.Name).trim());
        } catch (_) { return []; }
    }
    function usersList() { return '<datalist id="iba-pull-users">' + Array.from(new Set(users())).sort().map((n) => '<option value="' + esc(n) + '"></option>').join('') + '</datalist>'; }
    function realName(v) {
        const t = String(v || '').trim().toLowerCase();
        if (!t) return '';
        return users().find((n) => n.toLowerCase() === t) || null;
    }
    async function setGiven(w, inp) {
        const key = inp.dataset.pullTo;
        if (!list[key]) return;
        const err = w.querySelector('.iba-esn-err');
        const v = String(inp.value || '').trim();
        const name = realName(v);
        if (v && !name) { inp.classList.add('is-bad'); err.textContent = '"' + v + '" is not in the user list. Pick a name from the list.'; return; }
        inp.classList.remove('is-bad');
        err.textContent = '';
        unsure(w);
        list[key].givenTo = name || '';
        if (name && inp.value !== name) inp.value = name;
        try { await mainDb().ref(LIST + '/' + key + '/givenTo').set(name || null); }
        catch (e) { err.textContent = 'Could not save the name: ' + ((e && e.message) || e); }
    }
    async function giveJob(x) {
        const d = mainDb();
        let who = x.givenTo;
        try { if (typeof resolveVacationAssignee === 'function') who = resolveVacationAssignee(who) || who; } catch (_) {}
        let day = '';
        try { day = (typeof formatDate === 'function') ? formatDate(new Date()) : ''; } catch (_) {}
        const now = firebase.database.ServerValue.TIMESTAMP;
        const job = {
            for: 'Original PO', ref: '', amount: x.amount === '' || x.amount == null ? '' : String(x.amount), po: String(x.po || ''),
            site: String(x.project || ''), group: '', attention: who, date: day || today(), remarks: 'PO Revision',
            details: '', note: '', vendorName: String(x.supplier || ''),
            timestamp: now, createdAt: now, updatedAt: now, createdBy: me(), updatedBy: me(), enteredBy: me()
        };
        const ref = d.ref('job_entries').push();
        await ref.set(job);
        const local = Object.assign({}, job, { key: ref.key, source: 'job_entry', updatedAt: Date.now(), timestamp: Date.now(), createdAt: Date.now() });
        try { if (typeof wdWriteWorkdeskJobRecentMarker === 'function') await wdWriteWorkdeskJobRecentMarker(ref.key, local, 'created'); } catch (_) {}
        try { if (typeof wdUpsertLocalWorkdeskJobEntryCache === 'function') wdUpsertLocalWorkdeskJobEntryCache(ref.key, local); } catch (_) {}
        return who;
    }
    function unsure(w) { const go = w.querySelector('[data-pull-go]'); if (go && go.dataset.sure) { delete go.dataset.sure; go.innerHTML = '<i class="fa-solid fa-check-double"></i> Proceed'; } }
    async function tick(w, key) {
        if (!list[key]) return;
        unsure(w);
        const v = !list[key].pulled;
        list[key].pulled = v;
        draw(w);
        try { await mainDb().ref(LIST + '/' + key + '/pulled').set(v); }
        catch (e) { w.querySelector('.iba-esn-err').textContent = 'Could not save the tick: ' + ((e && e.message) || e); }
    }
    async function drop(w, key) {
        if (!list[key]) return;
        unsure(w);
        const p = list[key].po;
        delete list[key];
        draw(w);
        try { await mainDb().ref(LIST + '/' + key).remove(); say('PO ' + p + ' taken off the list (still Active).'); }
        catch (e) { w.querySelector('.iba-esn-err').textContent = 'Could not remove it: ' + ((e && e.message) || e); }
    }
    async function proceed(w, b, selected = null) {
        const all = selected || rows();
        if (!b || !all.length || b.disabled) return;
        const done = all.filter((x) => x.pulled), left = all.length - done.length;
        const err = w.querySelector('.iba-esn-err');
        err.textContent = '';
        // one more press to be sure (Enter or click)
        if (!selected && !b.dataset.sure) {
            b.dataset.sure = '1';
            const nGive = done.filter((x) => x.givenTo).length;
            b.innerHTML = '<i class="fa-solid fa-check-double"></i> Yes: ' + done.length + ' Inactive' + (nGive ? ' + ' + nGive + ' job' + (nGive === 1 ? '' : 's') : '') + (left ? ', ' + left + ' stay Active' : '');
            return;
        }
        b.disabled = true;
        const fails = [], gave = [], jobFails = [];
        const day = today();
        for (const x of done) {
            try {
                const snap = await progDb().ref('records/' + x.key).once('value');
                const rec = snap.val();
                if (!rec) throw new Error('not found in the PO file');
                if (selected && (!isActive(rec) || normPO(field(rec, 'PO')) !== normPO(x.po))) throw new Error('PO changed since review');
                const upd = {};
                upd[keyOf(rec, 'Status')] = 'Inactive';
                upd[keyOf(rec, 'DateReleased')] = day;
                await progDb().ref('records/' + x.key).update(upd);
            } catch (e) { fails.push(x.po + ' (' + ((e && e.message) || e) + ')'); continue; }
            if (x.givenTo) {
                try { gave.push(x.po + ' to ' + (await giveJob(x))); }
                catch (e) { jobFails.push(x.po + ' (job not made: ' + ((e && e.message) || e) + ')'); }
            }
        }
        // the list is always emptied, except POs that could not be written
        const keep = new Set(done.filter((x) => fails.some((f) => f.indexOf(x.po + ' (') === 0)).map((x) => x.key));
        const rm = {};
        all.forEach((x) => { if (!keep.has(x.key)) rm[x.key] = null; });
        try { await mainDb().ref(LIST).update(rm); } catch (e) { fails.push('list (' + ((e && e.message) || e) + ')'); }
        Object.keys(rm).forEach((k) => { delete list[k]; });
        delete b.dataset.sure;
        b.innerHTML = '<i class="fa-solid fa-check-double"></i> Proceed';
        b.disabled = false;
        if (!selected) draw(w);
        markButtons();
        if (gave.length) {
            try { if (window.ibaOriginalPO) window.ibaOriginalPO.refresh(); } catch (_) {}
            try { if (typeof wdClearWorkdeskDashboardCache === 'function') wdClearWorkdeskDashboardCache(); } catch (_) {}
            try { if (typeof wdRebuildAllSystemEntriesFromFamilyCaches === 'function') wdRebuildAllSystemEntriesFromFamilyCaches(); } catch (_) {}
        }
        const allFails = fails.concat(jobFails);
        if (allFails.length) err.textContent = 'Not saved: ' + allFails.join(', ');
        else say(done.length + ' PO' + (done.length === 1 ? '' : 's') + ' marked Inactive' + (gave.length ? '; Original PO job: ' + gave.join(', ') : '') + (selected ? '.' : '. The list is cleared.'));
    }

    // ---- 17.0.5 patch 71: first invoice on a PO still with Procurement -> offer the request at once ----
    // Watches only NEW invoices (push on invoice_entries/<PO>), reads that one PO in the PO file,
    // and if it was never filed (no DateFiled, not Active) shows "Request original PO" right away.
    // Super Admin only, once per PO per day.
    const SEEN_KEY = 'iba-procreq-v1';
    function seenGet() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (_) { return {}; } }
    function seenSet(po) {
        try {
            const m = seenGet(), now = Date.now();
            Object.keys(m).forEach((k) => { if (now - m[k] > 86400000) delete m[k]; });
            m[po] = now;
            localStorage.setItem(SEEN_KEY, JSON.stringify(m));
        } catch (_) {}
    }
    let reqQueue = new Set();
    let reqTimer = 0;
    function queueReq(po) {
        const p = normPO(po);
        if (!p || !isSuper()) return;
        const m = seenGet();
        if (m[p] && Date.now() - m[p] < 86400000) return;
        reqQueue.add(p);
        clearTimeout(reqTimer);
        reqTimer = setTimeout(checkReq, 1500); // a Batch save adds many: one pop-up for all
    }
    async function checkReq() {
        const pos = Array.from(reqQueue);
        reqQueue = new Set();
        const proc = [];
        for (const p of pos) {
            try {
                const val = await lookup(p);
                if (activeOf(val)) continue;
                const c = await classify(p, val);
                // 17.0.5 patch 215: a PO that is not in the PO file at all (never filed) is asked for too
                if (c.kind === 'proc' || c.kind === 'none') {
                    let pd = {}; try { pd = (typeof allPOData !== 'undefined' && allPOData && allPOData[p]) || {}; } catch (_) {}
                    proc.push({ po: p, vendor: c.vendor || pd['Supplier Name'] || pd.Supplier || '', site: c.site || pd['Project ID'] || '' });
                }
            } catch (_) {}
        }
        if (proc.length) offerReq(proc);
    }
    function offerReq(items) {
        items.forEach((x) => seenSet(x.po));
        const old = document.getElementById('iba-procreq');
        if (old) old.remove();
        const w = document.createElement('div');
        w.id = 'iba-procreq';
        w.className = 'iba-pb-layer';
        const one = items.length === 1;
        w.innerHTML = '<div class="iba-pb-box" role="alertdialog" aria-modal="true" aria-labelledby="iba-procreq-t" style="width:min(540px,100%)">' +
            '<div class="iba-pb-head"><b id="iba-procreq-t"><i class="fa-solid fa-folder-open"></i> Original PO not in your file yet</b></div>' +
            '<div class="iba-pb-sub"><p>' + (one ? 'This PO is' : 'These POs are') + ' not in your PO file yet (never filed):</p><ul class="iba-hf-list">' +
            items.map((x) => '<li><b>PO ' + esc(x.po) + '</b>' + (x.vendor ? ' · ' + esc(x.vendor) : '') + (x.site ? ' · Site ' + esc(x.site) : '') + '</li>').join('') +
            '</ul><p>Ask Hafiz (Reception) to send the original' + (one ? '' : 's') + '? WhatsApp opens with the message ready, you press Send.</p></div>' +
            '<div class="iba-pb-foot"><span></span><button type="button" data-no>Later</button>' +
            '<button type="button" data-yes class="is-main"><i class="fa-brands fa-whatsapp"></i> ' + (one ? 'Request original PO' : 'Request all (' + items.length + ')') + '</button></div></div>';
        document.body.appendChild(w);
        const end = () => w.remove();
        w.addEventListener('click', (e) => {
            if (e.target === w) return end();
            const b = e.target.closest('button');
            if (!b) return;
            if (b.hasAttribute('data-yes')) requestOriginal(items);
            end();
        });
        w.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); } });
        setTimeout(() => { const n = w.querySelector('[data-no]'); if (n) n.focus(); }, 0);
    }
    function hookNewInvoice() {
        try {
            const R = window.firebase && firebase.database && firebase.database.Reference;
            if (!R || !R.prototype || R.prototype.__ibaProcReq) return;
            const proto = R.prototype;
            const orig = proto.push;
            let rootUrl = '';
            proto.push = function () {
                const res = orig.apply(this, arguments);
                try {
                    const d = invDb();
                    if (d) {
                        if (!rootUrl) rootUrl = d.ref().toString().replace(/\/$/, '');
                        const s = this.toString();
                        if (s.indexOf(rootUrl + '/invoice_entries/') === 0) {
                            const parts = s.slice(rootUrl.length + 1).split('/');
                            if (parts.length === 2 && parts[1]) {
                                const po = decodeURIComponent(parts[1]);
                                Promise.resolve(res).then(() => queueReq(po)).catch(() => {});
                            }
                        }
                    }
                } catch (_) {}
                return res;
            };
            proto.__ibaProcReq = true;
        } catch (e) { console.warn('[IBA PO file] new-invoice hook not set:', e); }
    }
    hookNewInvoice();

    // ---- 18.0.0 patch 798 (martin): the collected PO Pull Out list -------------------------------------------
    // No automatic printing any more. Every PO Sami collects (Rina collection, confirmed receipt, daily check)
    // whose original is Active in Progress-PO is marked Inactive AT ONCE and goes on this list (Pulled), with the
    // time it was collected. A PO whose original is not Active (still with martin for approval, or approved and not
    // put back in Progress-PO) goes under "Not found" with its PREVIOUS invoice (no., amount, status, date); nothing
    // is changed for it. martin reviews it in the Pipeline and clears it himself; "Print list and clear" prints it
    // and then empties the Pulled part. Not found rows stay until their original is Active again (then Sami marks it
    // Inactive and moves it to Pulled) or martin removes them.
    const LIVE = 'iba_assistant/po_pullout_live';
    const LIVE_LAST = 'iba_assistant/po_pullout_live_printed';
    let live = {}, liveOn = false, liveReady = false, liveBusy = false;
    const liveSubs = new Set();
    function watchLive() {
        if (liveOn || !isSuper() || !mainDb()) return;
        liveOn = true;
        mainDb().ref(LIVE).on('value', (s) => {
            live = s.val() || {}; liveReady = true;
            liveSubs.forEach((fn) => { try { fn(); } catch (_) {} });
        }, () => { liveOn = false; });
    }
    const liveRows = () => Object.keys(live).map((k) => Object.assign({ po: k }, live[k] || {})).sort((a, b) => (a.at || 0) - (b.at || 0) || Number(a.po) - Number(b.po));
    function liveCounts() { const r = liveRows(); return { ready: liveReady, pulled: r.filter((x) => x.state === 'pulled').length, notFound: r.filter((x) => x.state !== 'pulled').length, total: r.length }; }
    // same write as the manual list and the old daily list (p446: only Status + DateReleased), checked after
    async function markInactive(key, po) {
        const recRef = progDb().ref('records/' + key);
        const cur = (await recRef.once('value')).val();
        if (!cur) throw new Error('not in Progress-PO');
        if (normPO(field(cur, 'PO')) !== po) throw new Error('record is now another PO');
        if (!isActive(cur)) return;
        await recRef.update({ [keyOf(cur, 'Status')]: 'Inactive', [keyOf(cur, 'DateReleased')]: today() });
        const after = (await recRef.once('value')).val();
        if (isActive(after)) throw new Error('still Active after saving');
        // it was also on the manual +Del list and not ticked: it is pulled now
        try { await mainDb().ref(LIST + '/' + key).transaction((row) => row === null ? null : (row && !row.givenTo && !row.pulled ? null : undefined)); } catch (_) {}
    }
    // the PO's newest invoice that is NOT one of the invoices just collected (one small read of that PO only)
    async function previousInvoice(po, skip) {
        const d = invDb();
        if (!d) return null;
        const all = (await d.ref('invoice_entries/' + po).once('value')).val() || {};
        const skipKeys = new Set(skip.keys || []), skipNos = new Set((skip.invs || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean));
        const num = (v) => Number(String(v || '').replace(/\D/g, '')) || 0;
        const pick = Object.keys(all).map((k) => Object.assign({ key: k }, all[k] || {}))
            .filter((x) => !skipKeys.has(x.key) && !skipNos.has(String(x.invNumber || '').trim().toLowerCase()))
            .sort((a, b) => num(b.invEntryID) - num(a.invEntryID))[0];
        if (!pick) return null;
        return { inv: String(pick.invNumber || ''), amount: pick.invValue == null ? '' : pick.invValue, status: String(pick.status || ''),
            date: String(pick.releaseDate || pick.invoiceDate || '') };
    }
    // collected = [{ po, inv: { invNumber }, key }]; src = 'rina' | 'receipt' | 'sweep'
    // The daily check (sweep) only adds POs still Active: every In Process / CEO Approval PO is normally with martin.
    async function liveAdd(collected, src) {
        const out = { pulled: [], notFound: [], errors: [] };
        if (!isSuper() || !mainDb() || !progDb() || !collected || !collected.length) return out;
        watchLive();
        const byPO = new Map();
        for (const item of collected) {
            const po = normPO(item && item.po);
            if (!po) continue;
            if (!byPO.has(po)) byPO.set(po, { invs: new Set(), keys: new Set() });
            if (item.inv && item.inv.invNumber) byPO.get(po).invs.add(String(item.inv.invNumber));
            if (item.key) byPO.get(po).keys.add(String(item.key));
        }
        const cur = liveReady ? live : ((await mainDb().ref(LIVE).once('value')).val() || {});
        for (const [po, refs] of byPO) {
            const have = cur[po];
            if (have && have.state === 'pulled') { // already pulled today: only remember the extra invoice no.
                const invs = [...new Set([...(have.invs || []), ...refs.invs])];
                if (invs.length !== (have.invs || []).length) await mainDb().ref(LIVE + '/' + po + '/invs').set(invs);
                continue;
            }
            try {
                const val = await lookup(po);
                const hit = activeOf(val);
                if (hit) {
                    const [key, rec] = hit;
                    await markInactive(key, po);
                    const row = { state: 'pulled', key, supplier: String(field(rec, 'SupplierName') || ''), project: String(field(rec, 'ProjectID') || ''),
                        invs: [...new Set([...((have && have.invs) || []), ...refs.invs])], src: have ? have.src : src, at: have ? have.at : Date.now(), pulledAt: Date.now(), by: me() };
                    if (have) row.foundLater = true;
                    await mainDb().ref(LIVE + '/' + po).set(row);
                    out.pulled.push(po);
                } else if (src !== 'sweep' && !have) {
                    const c = await classify(po, val);
                    let prev = null;
                    try { prev = await previousInvoice(po, { invs: [...refs.invs], keys: [...refs.keys] }); } catch (_) {}
                    await mainDb().ref(LIVE + '/' + po).set({ state: 'notfound', why: c.why || '', supplier: c.vendor || '', project: c.site || '',
                        invs: [...refs.invs], prev, src, at: Date.now(), by: me() });
                    out.notFound.push(po);
                }
            } catch (e) {
                out.errors.push(po + ' (' + ((e && e.message) || e) + ')');
                if (!have && src !== 'sweep') { try { await mainDb().ref(LIVE + '/' + po).set({ state: 'retry', why: 'Still Active: ' + ((e && e.message) || e), invs: [...refs.invs], src, at: Date.now(), by: me() }); } catch (_) {} }
            }
        }
        return out;
    }
    // Not found / retry rows: is the original Active now? Then mark it Inactive and move it to Pulled.
    async function liveRecheck() {
        if (liveBusy || !isSuper()) return { pulled: [] };
        liveBusy = true;
        try {
            const cur = liveReady ? live : ((await mainDb().ref(LIVE).once('value')).val() || {});
            const rows = Object.keys(cur).filter((po) => cur[po] && cur[po].state !== 'pulled').map((po) => ({ po, inv: { invNumber: '' } }));
            return rows.length ? await liveAdd(rows, 'recheck') : { pulled: [] };
        } finally { liveBusy = false; }
    }
    async function liveClear(what) {
        const cur = (await mainDb().ref(LIVE).once('value')).val() || {};
        const upd = {};
        Object.keys(cur).forEach((po) => { if (what === 'all' || (cur[po] && cur[po].state === 'pulled')) upd[po] = null; });
        if (Object.keys(upd).length) await mainDb().ref(LIVE).update(upd);
        return Object.keys(upd).length;
    }
    const liveSrc = (r) => r.foundLater ? 'Found later' : ({ rina: 'Rina collection', receipt: 'Receipt confirmed', sweep: 'Daily check', recheck: 'Found later' }[r.src] || '—');
    function when(ms) {
        if (!ms) return '—';
        const d = new Date(ms);
        const t = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
        return t.replace(',', '').replace(/\s(am|pm)$/i, (m) => m.toUpperCase());
    }
    const moneyTxt = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) && String(v).trim() !== '' ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v || '—'); };
    function livePrintSections() {
        const r = liveRows();
        return {
            pulled: r.filter((x) => x.state === 'pulled').map((x) => ({ collected: when(x.at), po: x.po, vendor: x.supplier || '', site: x.project || '', inv: (x.invs || []).join(', '), src: liveSrc(x) })),
            notFound: r.filter((x) => x.state !== 'pulled').map((x) => ({ collected: when(x.at), po: x.po, vendor: x.supplier || '', site: x.project || '',
                prevInv: (x.prev && x.prev.inv) || '—', prevAmount: x.prev ? moneyTxt(x.prev.amount) : '—', prevStatus: (x.prev && x.prev.status) || '—', prevDate: (x.prev && x.prev.date) || '—' }))
        };
    }
    // Print list and clear: prints both tables, then empties Pulled (Not found stays). A snapshot is kept for "Print again".
    async function livePrint(opt) {
        opt = opt || {};
        if (!isSuper()) throw new Error('Only the Super Admin can print the pull-out list.');
        if (!window.ibaOfficePrint || !window.ibaOfficePrint.printPullList) throw new Error('Open the AI Office on the office PC (print helper) to print.');
        const s = livePrintSections();
        if (!s.pulled.length && !s.notFound.length) throw new Error('The list is empty.');
        const stamp = Date.now();
        // the print helper only takes job ids "daily-pullout-YYYY-MM-DD(-N)" and skips an id it printed before:
        // the old automatic lists used -2 ... -59, so these take -60 ... -99 (40 prints a day)
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(stamp));
        const seq = await mainDb().ref(LIVE_LAST + '_seq/' + day).transaction((n) => (Number(n) || 59) + 1);
        const n = Number(seq.snapshot.val()) || 60;
        if (n > 99) throw new Error('Too many pull-out prints today (40). Print again tomorrow.');
        const job = 'daily-pullout-' + day + '-' + n;
        await window.ibaOfficePrint.printPullList(job, s, opt);
        try { await mainDb().ref(LIVE_LAST).set(Object.assign({ at: stamp, job, by: me() }, s)); } catch (_) {}
        const cleared = await liveClear('pulled');
        return { pulled: s.pulled.length, notFound: s.notFound.length, cleared };
    }
    async function livePrintAgain(opt) {
        const last = (await mainDb().ref(LIVE_LAST).once('value')).val();
        if (!last) return null;
        await window.ibaOfficePrint.printPullList(last.job || ('daily-pullout-' + new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(last.at)) + '-99'), { pulled: last.pulled || [], notFound: last.notFound || [] }, Object.assign({}, opt, { force: true }));
        return { at: last.at, count: (last.pulled || []).length + (last.notFound || []).length };
    }

    // ---- the collected list window (Pipeline stage 7 "PO Pull Out", Sami's card, command "po pull") ----------
    let lw = null;
    function liveClose() { if (lw) { liveSubs.delete(lw.__draw); if (lw.isConnected) lw.remove(); } lw = null; }
    function liveDraw(w) {
        const r = liveRows(), pulled = r.filter((x) => x.state === 'pulled'), nf = r.filter((x) => x.state !== 'pulled');
        const first = r.length ? Math.min(...r.map((x) => x.at || Date.now())) : 0;
        w.querySelector('[data-live-stats]').innerHTML =
            '<div class="iba-live-stat"><span>Collected</span><b>' + r.length + '</b></div>' +
            '<div class="iba-live-stat is-ok"><span>Marked Inactive</span><b>' + pulled.length + '</b></div>' +
            '<div class="iba-live-stat is-warn"><span>Not found in Progress-PO</span><b>' + nf.length + '</b></div>' +
            '<div class="iba-live-stat"><span>List started</span><b class="is-sm">' + (first ? esc(when(first)) : '—') + '</b></div>';
        const chip = (cls, t) => '<span class="iba-live-chip ' + cls + '">' + esc(t) + '</span>';
        const stCls = (s) => /ceo|coo|approval|in process/i.test(s) ? 'is-warn' : /accounts|paid/i.test(s) ? 'is-ok' : 'is-info';
        w.querySelector('[data-live-pulled]').innerHTML = pulled.length
            ? '<table class="iba-live-t"><thead><tr><th scope="col">#</th><th scope="col">Collected</th><th scope="col">PO</th><th scope="col">Vendor</th><th scope="col">Site</th><th scope="col">Invoice no.</th><th scope="col">Found by</th><th scope="col">Progress-PO</th></tr></thead><tbody>' +
              pulled.map((x, i) => '<tr><td class="is-dim">' + (i + 1) + '</td><td>' + esc(when(x.at)) + '</td><th scope="row">' + esc(x.po) + '</th><td>' + esc(x.supplier || '—') + '</td><td>' + esc(x.project ? 'Site ' + x.project : '—') + '</td><td>' + esc((x.invs || []).join(', ') || '—') + '</td><td>' + esc(liveSrc(x)) + '</td><td>' + chip('is-ok', 'Inactive ✓') + '</td></tr>').join('') + '</tbody></table>'
            : '<p class="iba-esn-sub">Nothing pulled yet. Sami adds POs here when Rina collects, when you confirm a receipt, and in the daily check.</p>';
        w.querySelector('[data-live-nf]').innerHTML = nf.length
            ? '<table class="iba-live-t is-nf"><thead><tr><th scope="col">#</th><th scope="col">Collected</th><th scope="col">PO</th><th scope="col">Vendor</th><th scope="col">Site</th><th scope="col">Previous invoice no.</th><th scope="col">Prev. amount</th><th scope="col">Prev. status</th><th scope="col">Prev. date</th><th scope="col"><span class="iba-sr">Remove</span></th></tr></thead><tbody>' +
              nf.map((x, i) => '<tr><td class="is-dim">' + (i + 1) + '</td><td>' + esc(when(x.at)) + '</td><th scope="row" title="' + esc(x.why || '') + '">' + esc(x.po) + (x.state === 'retry' ? '<small class="is-warn">' + esc(x.why || 'Still Active') + '</small>' : (x.why ? '<small>' + esc(x.why) + '</small>' : '')) + '</th><td>' + esc(x.supplier || '—') + '</td><td>' + esc(x.project ? 'Site ' + x.project : '—') + '</td>' +
                (x.prev ? '<td>' + esc(x.prev.inv || '—') + '</td><td class="is-num">' + esc(moneyTxt(x.prev.amount)) + '</td><td>' + (x.prev.status ? chip(stCls(x.prev.status), x.prev.status) : '—') + '</td><td>' + esc(x.prev.date || '—') + '</td>'
                        : '<td colspan="4" class="is-dim">No earlier invoice on this PO</td>') +
                '<td><button type="button" class="iba-live-x" data-live-drop="' + esc(x.po) + '" aria-label="Remove PO ' + esc(x.po) + ' from the list" title="Remove from the list"><i class="fa-solid fa-xmark"></i></button></td></tr>').join('') + '</tbody></table>'
            : '<p class="iba-esn-sub">None. Every collected PO was found Active and pulled.</p>';
        w.querySelector('[data-live-nfn]').textContent = nf.length ? nf.length + ' PO' + (nf.length === 1 ? '' : 's') + ' · the original is not Active, so it is probably still with you' : '';
        w.querySelector('[data-live-pn]').textContent = pulled.length + ' PO' + (pulled.length === 1 ? '' : 's') + ' · newest at the bottom';
        w.querySelector('[data-live-print]').disabled = !r.length;
        w.querySelector('[data-live-clear]').disabled = !pulled.length;
        const m = Object.keys(list).length;
        const man = w.querySelector('[data-live-manual]');
        man.hidden = false; man.textContent = m ? 'Manual +Del list (' + m + ')' : 'Add PO by hand';
    }
    async function openLive(opts) {
        if (!isSuper()) { say('The PO pull-out list is for the Super Admin only.'); return; }
        liveClose(); close();
        watchLive(); watchList();
        const w = lw = document.createElement('div');
        w.id = 'iba-esn';
        w.className = 'iba-esn-ov iba-pull iba-live';
        w.tabIndex = -1;
        w.innerHTML = '<div class="iba-esn-box is-wide" role="dialog" aria-modal="true" aria-label="PO Pull Out list">' +
            '<div class="iba-esn-head"><b><i class="fa-solid fa-folder-minus"></i> PO Pull Out list</b>' +
            '<button type="button" class="iba-esn-x" data-live-x aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>' +
            '<div class="iba-esn-body"><p class="iba-esn-sub">Sami keeps collecting here all day. Nothing prints by itself. Each PO is marked Inactive the moment it is collected. Print when you want, or clear the list when you are done.</p>' +
            '<div class="iba-live-stats" data-live-stats></div>' +
            '<h3 class="iba-live-h">Pulled · marked Inactive <small data-live-pn></small></h3><div class="iba-live-wrap" data-live-pulled></div>' +
            '<h3 class="iba-live-h is-warn">Not found in Progress-PO <small data-live-nfn></small></h3>' +
            '<p class="iba-esn-sub">A new invoice was collected, but the original is not back in Progress-PO yet (still in approval, or approved and not put back). Nothing was changed. The columns show the PO\'s previous invoice. When the original is Active again, Sami pulls it and moves it up.</p>' +
            '<div class="iba-live-wrap is-nf" data-live-nf></div><div class="iba-esn-err" data-live-err></div></div>' +
            '<div class="iba-esn-foot"><button type="button" class="iba-esn-btn" data-live-manual hidden></button>' +
            '<label class="iba-live-prn">Printer <select data-live-printer><option>' + esc((window.ibaOfficePrint && window.ibaOfficePrint.pullPrinter && window.ibaOfficePrint.pullPrinter()) || 'THE NEW BLACK') + '</option></select></label>' +
            '<button type="button" class="iba-esn-btn" data-live-again title="Print the last printed list again. Nothing changes.">Print last again</button><span class="iba-esn-sp"></span>' +
            '<button type="button" class="iba-esn-btn" data-live-clear>Clear list</button>' +
            '<button type="button" class="iba-esn-btn is-go" data-live-print><i class="fa-solid fa-print"></i> Print list and clear</button></div></div>';
        const host = (opts && opts.host) || document.body;
        host.appendChild(w);
        if (host !== document.body) w.style.zIndex = '50';
        const err = w.querySelector('[data-live-err]'), sel = w.querySelector('[data-live-printer]');
        const note = (t) => { err.textContent = t || ''; };
        w.__draw = () => { if (w.isConnected) liveDraw(w); };
        liveSubs.add(w.__draw);
        const P = window.ibaOfficePrint;
        if (P && P.checkHelper) P.checkHelper().then((h) => {
            if (!h || !h.ok || !Array.isArray(h.printers) || !h.printers.length) return;
            const cur = sel.value, names = h.printers.includes(cur) ? h.printers : [cur].concat(h.printers);
            sel.innerHTML = names.map((n) => '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
        }).catch(() => {});
        w.addEventListener('click', async (e) => {
            if (e.target === w || e.target.closest('[data-live-x]')) return liveClose();
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.hasAttribute('data-live-manual')) { liveClose(); return openList({ host, add: true }); }
            if (b.dataset.liveDrop) { await mainDb().ref(LIVE + '/' + b.dataset.liveDrop).remove(); return; }
            if (b.hasAttribute('data-live-clear')) {
                if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Sure? Clear pulled POs'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Clear list'; } }, 4000); return; }
                b.disabled = true; const n = await liveClear('pulled'); note(n + ' pulled PO(s) cleared. Not found POs stay.'); b.dataset.sure = ''; b.textContent = 'Clear list'; return;
            }
            if (b.hasAttribute('data-live-print') || b.hasAttribute('data-live-again')) {
                const again = b.hasAttribute('data-live-again');
                if (P && P.setPullPrinter) P.setPullPrinter(sel.value);
                b.disabled = true; note((again ? 'Printing the last list again on ' : 'Printing on ') + sel.value + '…');
                try {
                    if (again) { const r = await livePrintAgain({ printer: sel.value }); note(r ? 'Printed again: ' + r.count + ' row(s).' : 'Nothing was printed yet.'); }
                    else { const r = await livePrint({ printer: sel.value }); note('Printed ' + r.pulled + ' pulled + ' + r.notFound + ' not found on ' + sel.value + '. Pulled list cleared.'); }
                } catch (x) { note('Not printed: ' + ((x && x.message) || x) + '. The list was not cleared.'); }
                finally { b.disabled = false; liveDraw(w); }
            }
        });
        w.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); liveClose(); } });
        w.focus();
        try { if (!liveReady) { live = (await mainDb().ref(LIVE).once('value')).val() || {}; liveReady = true; } } catch (e) { note('Could not load the list: ' + ((e && e.message) || e)); }
        liveDraw(w);
        liveRecheck().then((r) => { if (r && r.pulled && r.pulled.length) note('Found Active again and pulled: PO ' + r.pulled.join(', ') + '.'); }).catch(() => {});
    }

    window.ibaPoFile = { collectDailyPullOut, closeDailyPullOut, reprintDailyPullOut, watchList, pendingPullPOs: () => listReady ? [...new Set(rows().map(row => String(row.po)))] : null, startPullReview, savedPullCount: () => savedPull.length, savedPullPOs: () => savedPull.map(row => String(row.po)), clearPullReview: () => { if (!startingPull) savedPull = []; }, activeOf, isActive, lookup, addToList, addOne, openList, markButton, today, classify, requestOriginal, offerReq, queueReq,
        liveAdd, liveRecheck, liveClear, livePrint, livePrintAgain, openLive, watchLive, liveCounts, onLive: (fn) => { liveSubs.add(fn); return () => liveSubs.delete(fn); } };
})();
