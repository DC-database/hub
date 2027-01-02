/* ==========================================================================
   js/iba-approvals.js — 14.0.0 patch 5
   One approval routine for the desktop and the phone.

   Rules (agreed with Irwin):
   - Anyone named in the Attention of a "For Approval" invoice can approve or
     reject it, whatever their position. Several names in Attention: each one
     can act. A vacation stand-in can act for the person they cover.
   - "CEO Approval" invoices: the CEO named in Attention approves them.
   - Approve: the invoice gets its own ESN, registered in Firebase
     (manager_approved/esn_registry + manager_approved/{PO}_{key}).
   - Reject: needs a note; no ESN.
   - After either decision the invoice goes back to the sender (Irwin, or his
     active vacation replacement) and waits in his Active Task under
     "Approved" or "Rejected" until he moves it to the next step.
   - At most 3 approvals per invoice (slots 1-3). The CEO has his own slot.
     A 4th approval is refused instead of overwriting slot 3.
   - The daily approval code (approval_sequences) is no longer used.
   ========================================================================== */
(function () {
    'use strict';

    const VERSION = '15.0.0-p9';
    const MAX_APPROVALS = 3;
    const SLOTS = [1, 2, 3];

    // ------------------------------------------------------------------
    // Small helpers
    // ------------------------------------------------------------------
    function esc(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }
    function norm(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/[_]+/g, ' ').replace(/\s+/g, ' '); }
    function statusNorm(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' '); }
    function ts() { return firebase.database.ServerValue.TIMESTAMP; }
    function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
    function myName() { const u = user(); return String((u && u.Name) || '').trim(); }
    function firstName(name) { return (String(name || '').trim().split(/\s+/)[0] || 'USER').toUpperCase(); }
    function ymd(d) { d = d || new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; }
    function dateGB(d) { return (d || new Date()).toLocaleDateString('en-GB'); }
    function invDb() { try { return (typeof invoiceDb !== 'undefined') ? invoiceDb : window.invoiceDb; } catch (_) { return window.invoiceDb; } }
    function mainDb() { try { return (typeof db !== 'undefined') ? db : window.db; } catch (_) { return window.db; } }
    function safeKey(v) { return String(v || '').trim().replace(/[.#$\[\]\/\\]/g, '_').replace(/\s+/g, '_'); }
    function money(v) {
        const n = parseFloat(String(v == null ? '' : v).replace(/,/g, ''));
        if (!Number.isFinite(n)) return String(v || '');
        return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    // p810 (martin): the MD approves CEO Approval himself (PC + phone). "Managing Director" counts as the CEO
    // (same person; documents say Managing Director). Test switch "CEO approver: Me (test)" makes the
    // Super Admin the CEO approver so martin can try it first (system_settings/ceo_approver_v1 = 'test').
    function isCEOUser(u) {
        u = u || user();
        const pos = String((u && u.Position) || '').trim().toLowerCase();
        const tokens = pos.split(/[^a-z0-9]+/).filter(Boolean);
        if (tokens.includes('ceo') || /chief executive|managing director/.test(pos)) return true;
        return ceoTest.on() && norm(u && u.Name) === norm(superAdminName());
    }
    const CEO_TEST_PATH = 'system_settings/ceo_approver_v1', CEO_TEST_LS = 'iba-ceo-approver-v1';
    const ceoTest = {
        v: (() => { try { return localStorage.getItem(CEO_TEST_LS) === 'test'; } catch (_) { return false; } })(),
        on() { return this.v === true; },
        async load() {
            try { const d = mainDb(); if (!d) return this.v; const x = (await d.ref(CEO_TEST_PATH).once('value')).val(); this.v = x === 'test'; localStorage.setItem(CEO_TEST_LS, this.v ? 'test' : ''); } catch (_) {}
            return this.v;
        },
        async set(on) {
            await mainDb().ref(CEO_TEST_PATH).set(on ? 'test' : null);
            this.v = !!on; try { localStorage.setItem(CEO_TEST_LS, on ? 'test' : ''); } catch (_) {}
            try { window.dispatchEvent(new CustomEvent('iba:ceo-approver', { detail: { test: this.v } })); } catch (_) {}
            return this.v;
        }
    };
    window.ibaCeoTest = ceoTest;
    // p822: listen (one tiny value) so a switch on the phone or another PC applies here at once, not only after a reload
    setTimeout(() => { try { const d = mainDb(); if (!d) return ceoTest.load(); d.ref(CEO_TEST_PATH).on('value', (x) => { const v = x.val() === 'test'; if (v === ceoTest.v) return; ceoTest.v = v; try { localStorage.setItem(CEO_TEST_LS, v ? 'test' : ''); window.dispatchEvent(new CustomEvent('iba:ceo-approver', { detail: { test: v } })); } catch (_) {} }); } catch (_) { ceoTest.load(); } }, 4000);

    function superAdminName() {
        try { return (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) ? SUPER_ADMIN_NAME : 'Irwin'; } catch (_) { return 'Irwin'; }
    }

    // The sender is Irwin, or his active vacation replacement.
    function senderName() {
        const base = superAdminName();
        try { if (typeof resolveVacationAssignee === 'function') return resolveVacationAssignee(base) || base; } catch (_) {}
        return base;
    }

    // Me + everyone I currently stand in for (vacation replacement).
    function myNames() {
        const me = myName();
        let delegators = [];
        try { if (typeof getDelegatorsForReplacement === 'function') delegators = getDelegatorsForReplacement(me) || []; } catch (_) {}
        return Array.from(new Set([me].concat(delegators).map(n => String(n || '').trim()).filter(Boolean)));
    }

    // Split an Attention value such as "Ahmad, Maria / Khalid" into names.
    function attentionParts(att) {
        return String(att || '')
            .split(/\s*(?:,|;|\/|\||&|\+|->|➔|\band\b|\bor\b)\s*/i)
            .map(norm).filter(Boolean);
    }

    // Is this person named in Attention? Exact name, or every word of a
    // multi-word name inside one Attention part ("Ahmad" alone never matches
    // "Ahmad Engr" the other way round).
    function attentionNames(att, name) {
        const n = norm(name);
        if (!n) return false;
        const whole = norm(att);
        if (!whole) return false;
        if (['all', 'site', 'accounting', 'accounts', 'finance', 'none'].includes(whole)) return false;
        if (whole === n) return true;
        const parts = attentionParts(att);
        if (parts.includes(n)) return true;
        const words = n.split(' ').filter(Boolean);
        if (words.length >= 2) return parts.some(p => words.every(w => p.split(' ').includes(w)));
        return false;
    }

    function namedForMe(att) { return myNames().some(n => attentionNames(att, n)); }

    // What kind of decision is waiting on this invoice (or task row)?
    //   'approval' = For Approval, 'ceo' = CEO Approval, '' = none
    function waitingKind(rec) {
        const st = statusNorm(rec && (rec.status || rec.remarks));
        if (st === 'for approval') return 'approval';
        if (st === 'coo approval') return 'coo';
        if (st === 'ceo approval') return 'ceo';
        return '';
    }

    function canDecide(rec) {
        if (!rec) return false;
        const kind = waitingKind(rec);
        if (!kind) return false;
        const att = rec.attention || rec.Attention || rec.assignedTo || '';
        if (kind === 'ceo') return !rec.ceoHold && isCEOUser() && namedForMe(att); // p842: still in the pit stop = not for the MD yet
        return namedForMe(att);
    }

    function isOpenReturn(rec) {
        if (!rec || rec.approvalReturnOpen !== true) return false;
        const st = statusNorm(rec.status || rec.remarks);
        return st === 'approved' || st === 'rejected';
    }

    function taskIds(task) {
        const po = String((task && (task.originalPO || task.po)) || '').trim();
        let key = String((task && (task.originalKey || task.invoiceKey)) || '').trim();
        if (!key && task && task.key) {
            const k = String(task.key);
            key = (po && k.indexOf(po + '_') === 0) ? k.slice(po.length + 1) : k;
        }
        return { po, key };
    }

    function recordKey(po, key) {
        const safePO = String(po || 'NO_PO').replace(/[.#$[\]]/g, '_');
        return `${safePO}_${key || 'NO_KEY'}`;
    }

    function pdfUrl(rec) {
        const name = rec && (rec.invName || rec.invoiceName);
        if (!name || String(name).trim().toLowerCase() === 'nil') return '';
        try {
            if (typeof buildSharePointPdfUrl === 'function' && typeof PDF_BASE_PATH !== 'undefined') return buildSharePointPdfUrl(PDF_BASE_PATH, name) || '';
        } catch (_) {}
        return '';
    }

    // ------------------------------------------------------------------
    // Approval record (manager_approved/{PO}_{key})
    // ------------------------------------------------------------------
    // 15.0.0 patch 9: an approval is Urgent when its Note says "urgent"
    // (any capitals; "urgently" counts too). Everything else is Normal.
    // 17.0.5 patch 150: urgent is also a flag (⚡ Urgent tick), only while For Approval
    function isUrgent(t) {
        if (typeof window.ibaIsUrgent === 'function') return window.ibaIsUrgent(t);
        return /\burgent/i.test(String((t && (t.note || t.invoiceNote)) || ''));
    }
    function isApprovalStatus(s) { const n = statusNorm(s); return n === 'for approval' || n === 'coo approval' || n === 'ceo approval'; }

    // 15.0.0 patch 9: background writes that a refresh must wait for.
    const backgroundWrites = new Set();
    function track(p) {
        backgroundWrites.add(p);
        p.finally(() => backgroundWrites.delete(p));
        return p;
    }
    function settle() { return Promise.allSettled(Array.from(backgroundWrites)); }
    // Refresh Active Task after decisions without re-downloading job records:
    // the row is removed at once, the list is re-read quietly afterwards.
    let refreshTimer = null;
    function refreshAfterDecision() {
        try { if (typeof handleActiveTaskSearch === 'function') { const i = document.getElementById('active-task-search'); handleActiveTaskSearch(i ? i.value : ''); } } catch (_) {}
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
            settle().then(() => { try { if (typeof populateActiveTasks === 'function') populateActiveTasks(false); } catch (_) {} });
        }, 600);
    }

    async function readRecord(po, key) {
        const d = mainDb();
        if (!d || !po || !key) return {};
        const snap = await d.ref(`manager_approved/${recordKey(po, key)}`).once('value');
        return snap.val() || {};
    }

    function countIn(rec) { return SLOTS.filter(n => rec && rec['esn_' + n]).length; }

    async function countApprovals(po, key) {
        if (!po || !key) return 0;
        try { return countIn(await readRecord(po, key)); }
        catch (e) { console.warn('[approvals] count failed', e); return 0; }
    }

    function approvalsList(rec) {
        const out = [];
        SLOTS.forEach(n => {
            if (rec && rec['esn_' + n]) out.push({ slot: n, esn: rec['esn_' + n], name: rec['approver_' + n] || '', date: rec['date_' + n] || '' });
        });
        if (rec && rec.esn_ceo) out.push({ slot: 'ceo', esn: rec.esn_ceo, name: rec.approver_ceo || '', date: rec.date_ceo || '' });
        return out;
    }

    // Claim the next free slot (or the CEO slot) in one transaction, so two
    // approvers acting at the same moment can never share or overwrite a slot.
    async function claimSlot(po, key, inv, esn, approver, ceo) {
        const d = mainDb();
        let outcome = { ok: false, message: 'Could not save the approval. Please try again.' };
        const res = await d.ref(`manager_approved/${recordKey(po, key)}`).transaction(cur => {
            const rec = (cur && typeof cur === 'object') ? cur : {};
            let slot;
            if (ceo) {
                if (rec.esn_ceo) {
                    outcome = { ok: false, message: `This invoice already has the CEO approval (${rec.esn_ceo}).` };
                    return;
                }
                slot = 'ceo';
            } else {
                slot = SLOTS.find(n => !rec['esn_' + n]);
                if (!slot) {
                    outcome = { ok: false, message: `This invoice already has ${MAX_APPROVALS} approvals.` };
                    return;
                }
            }
            const next = Object.assign({}, rec, {
                po: rec.po || po,
                inv_no: rec.inv_no || (inv && (inv.invNumber || inv.ref)) || '',
                ['esn_' + slot]: esn,
                ['approver_' + slot]: approver,
                ['date_' + slot]: dateGB(new Date())
            });
            outcome = { ok: true, slot, count: countIn(next) };
            return next;
        });
        if (!res || !res.committed) return outcome.ok ? { ok: false, message: 'Could not save the approval. Please try again.' } : outcome;
        return outcome;
    }

    async function newEsn(ceo) {
        const base = ceo
            ? ((typeof getNextSeriesNumber === 'function') ? await getNextSeriesNumber() : null)
            : ((typeof getManagerSeriesNumber === 'function') ? await getManagerSeriesNumber() : null);
        if (!base) throw new Error('The ESN generator is not available. Please refresh the page.');
        return base;
    }

    // ------------------------------------------------------------------
    // The decision (one invoice)
    // ------------------------------------------------------------------
    async function decide(task, action, opts) {
        opts = opts || {};
        if (action !== 'Approved' && action !== 'Rejected') throw new Error('Unknown action.');
        const note = String(opts.note || '').trim();
        if (action === 'Rejected' && !note) throw new Error('Please write a note for the sender before rejecting.');

        const ids = taskIds(task);
        const po = ids.po, key = ids.key;
        const idb = invDb();
        if (!po || !key || !idb) throw new Error('Invoice identifiers are missing. Please refresh.');

        const ref = idb.ref(`invoice_entries/${po}/${key}`);
        // 15.0.0 patch 9: read the invoice and its approval record together.
        const beforePromise = (action === 'Approved') ? readRecord(po, key).catch(() => ({})) : Promise.resolve({});
        const snap = await ref.once('value');
        const inv = snap.val();
        if (!inv) throw new Error('This invoice was not found. It may have been deleted.');
        if (!waitingKind(inv)) {
            const who = inv.last_approver ? ` Last action by ${inv.last_approver}.` : '';
            throw new Error(`This invoice is no longer waiting for approval (status: ${inv.status || 'none'}).${who}`);
        }
        if (!canDecide(inv)) throw new Error('Your name is not in the Attention of this invoice.');

        const approver = myName() || 'User';
        const short = firstName(approver);
        const now = new Date();
        const ceo = isCEOUser();
        let esn = '', slot = '', count = null, esnBase = '';
        let registryWrite = Promise.resolve();

        if (action === 'Approved') {
            // Quick check first, so a full invoice does not burn an ESN.
            const before = await beforePromise;
            if (ceo && before.esn_ceo) throw new Error(`This invoice already has the CEO approval (${before.esn_ceo}).`);
            if (!ceo && countIn(before) >= MAX_APPROVALS) throw new Error(`This invoice already has ${MAX_APPROVALS} approvals.`);

            esnBase = await newEsn(ceo);
            esn = `${esnBase}/${short}`;
            if (window.ibaEsnWithPlaceAsync) esn = await window.ibaEsnWithPlaceAsync(esn); // 17.0.5 p17/p19: + country / Qatar district
            const claim = await claimSlot(po, key, inv, esn, approver, ceo);
            const registry = mainDb().ref(`manager_approved/esn_registry/${esnBase}`);
            if (!claim.ok) {
                try { await registry.update({ voided: true, voidedReason: claim.message }); } catch (_) {}
                throw new Error(claim.message);
            }
            slot = claim.slot;
            count = claim.count;
            registryWrite = registry.update({
                esn, po, invoiceKey: key,
                inv_no: inv.invNumber || '',
                approver, slot: String(slot),
                usedAt: ts()
            });
        }

        const decision = {
            status: action,
            action: action === 'Approved' ? 'APPROVED' : 'REJECTED',
            name: approver,
            nameShort: short,
            identity: `${action === 'Approved' ? 'APPROVED' : 'REJECTED'}/${short}`,
            date: ymd(now),
            remarks: note,
            timestamp: ts(),
            kind: waitingKind(inv) // p626: 'approval' / 'coo' / 'ceo' - DNA stamps the COO's ESN in the COO place
        };
        if (esn) { decision.esn = esn; decision.code = esn; decision.slot = String(slot); }

        // 17.0.2 patch 14: a site approval goes back to the site sender when
        // they may print ESN (rejections always); otherwise to Irwin as before.
        let back = null;
        if (inv.approvalFlow === 'site' && window.ibaEsnFlow) {
            try { back = await window.ibaEsnFlow.returnTo(inv, action); } catch (e) { console.warn('[approvals] site return', e); }
        }
        const sender = back ? back.name : senderName();
        const updates = {
            status: action,
            remarks: action,
            attention: sender,
            last_approver: approver,
            dateResponded: (typeof formatDate === 'function') ? formatDate(now) : dateGB(now),
            releaseDate: (typeof getTodayDateString === 'function') ? getTodayDateString() : now.toISOString().slice(0, 10),
            statusChangedAt: ts(),
            statusQueueAt: ts(),
            updatedAt: ts(),
            updatedBy: approver,
            approvalDecision: decision,
            approvalNote: note,
            approvalReturnOpen: true
        };
        if (esn) {
            updates.esn = esn;
            updates.approvalCount = count;
        }
        // p678 (Irwin): the reject reason also stays in the invoice Note box,
        // so everyone sees why (not only in the history). Old note is kept.
        if (action === 'Rejected' && note) {
            const oldNote = String(inv.note || '').trim();
            const add = 'Rejected: ' + note;
            if (!oldNote.endsWith(add)) updates.note = oldNote ? oldNote + ' · ' + add : add;
        }
        if (inv.approvalFlow === 'site') {
            updates.esnState = (back && action === 'Approved') ? 'approved' : null;
            updates.esnPrintedAt = null;
            updates.esnPrintedBy = null;
        }

        const hist = { action, by: approver, timestamp: ts(), note: note || (action === 'Approved' ? 'Approved' : 'Rejected') };
        if (esn) { hist.esn = esn; hist.slot = String(slot); }
        // 15.0.0 patch 9: the invoice, its history and the ESN register are
        // written together; the task lists are updated right after in the
        // background (settle() waits for them before any refresh).
        await Promise.all([ref.update(updates), ref.child('history').push(hist), registryWrite]);

        const merged = Object.assign({}, inv, updates);
        if (typeof updateInvoiceTaskLookup === 'function') {
            track(Promise.resolve().then(() => updateInvoiceTaskLookup(po, key, merged, inv.attention || ''))
                .catch((e) => console.warn('[approvals] task lookup update failed', e)));
        }
        try { if (typeof updateLocalInvoiceCache === 'function') updateLocalInvoiceCache(po, key, updates); } catch (_) {}

        // Drop it from the in-memory Active Task list straight away.
        try {
            if (typeof userActiveTasks !== 'undefined' && Array.isArray(userActiveTasks)) {
                const i = userActiveTasks.findIndex(t => t && (t.key === task.key || (taskIds(t).po === po && taskIds(t).key === key)));
                if (i > -1) userActiveTasks.splice(i, 1);
            }
        } catch (_) {}

        const result = {
            action, esn, slot, count, po, key, sender,
            invNumber: inv.invNumber || '',
            vendorName: inv.vendorName || inv.vendor_name || task.vendorName || '',
            site: inv.site || inv.site_name || task.site || '',
            amount: inv.amountPaid || inv.invValue || task.amountPaid || task.amount || ''
        };
        try { window.dispatchEvent(new CustomEvent('iba:approval-decision-saved', { detail: result })); } catch (_) {}
        return result;
    }

    // ------------------------------------------------------------------
    // Status saves elsewhere (invoice form, batch, summary note, Process)
    // ------------------------------------------------------------------
    async function prepareStatusSave(po, key, original, updates, newStatus) {
        original = original || {};
        updates = updates || {};
        const ns = statusNorm(newStatus);
        const os = statusNorm(original.status || original.remarks);
        if (ns === 'for approval' || ns === 'coo approval') {
            if (key) {
                const used = await countApprovals(po, key);
                if (used >= MAX_APPROVALS) {
                    return { ok: false, message: `This invoice already has ${MAX_APPROVALS} approvals. It cannot be sent for another approval.` };
                }
            }
            if (os !== ns) {
                updates.approvalRequestedBy = myName() || 'System';
                updates.approvalRequestedAt = ts();
            }
        }
        // Moving a returned decision to its next step takes it off the
        // sender's Approved / Rejected tab.
        if (ns && ns !== os && (original.approvalReturnOpen === true || original.approvalDecision || original.esn)) {
            updates.approvalReturnOpen = false;
        }
        return { ok: true };
    }

    // ------------------------------------------------------------------
    // Load the invoices waiting for my decision (phone + checks)
    // Reads only the small task index (mine + delegated + the shared All
    // index, as the desktop Active Task already does) and then each listed
    // invoice once.
    // ------------------------------------------------------------------
    async function loadMyInvoiceApprovals() {
        const idb = invDb();
        if (!idb) return [];
        const names = myNames();
        const buckets = await Promise.all(names.concat(['All']).map(async n => {
            try {
                // 15.0.0 patch 43: from the shared list only the approval rows (same rows used below)
                if (n === 'All' && typeof window.wdReadApprovalRowsFromAll === 'function') return await window.wdReadApprovalRowsFromAll();
                const s = await idb.ref(`invoice_tasks_by_user/${safeKey(n)}`).once('value'); return s.val() || {};
            }
            catch (_) { return {}; }
        }));
        const seen = new Set();
        const candidates = [];
        buckets.forEach(bucket => {
            Object.keys(bucket || {}).forEach(k => {
                const row = bucket[k];
                if (!row || typeof row !== 'object') return;
                if (!waitingKind(row)) return;
                if (!canDecide(row)) return;
                const po = String(row.po || row.originalPO || '').trim();
                const key = String(row.originalKey || row.invoiceKey || k).trim();
                if (!po || !key) return;
                const id = po + '_' + key;
                if (seen.has(id)) return;
                seen.add(id);
                candidates.push({ po, key, row });
            });
        });

        const out = [];
        await Promise.all(candidates.map(async c => {
            try {
                const s = await idb.ref(`invoice_entries/${c.po}/${c.key}`).once('value');
                const inv = s.val();
                if (!inv || !canDecide(inv)) return;
                out.push({
                    key: c.po + '_' + c.key,
                    originalPO: c.po,
                    originalKey: c.key,
                    po: c.po,
                    source: 'invoice',
                    for: 'Invoice',
                    status: inv.status,
                    remarks: inv.status,
                    kind: waitingKind(inv),
                    attention: inv.attention || '',
                    ref: inv.invNumber || c.row.ref || '',
                    invNumber: inv.invNumber || c.row.ref || '',
                    vendorName: inv.vendorName || inv.vendor_name || c.row.vendorName || '',
                    site: inv.site || inv.site_name || c.row.site || '',
                    amount: inv.invValue || c.row.amount || '',
                    amountPaid: inv.amountPaid || inv.invValue || c.row.amountPaid || '',
                    invName: inv.invName || c.row.invName || '',
                    summaryNote: (() => { try { return String((window.ibaSumNoteOf ? window.ibaSumNoteOf(inv) : inv.summaryNote) || '').trim(); } catch (_) { return ''; } })(), // p829: the MD's phone groups by the real summary note
                    note: inv.note || '',
                    // 18.0.0 patch 98: carry the ⚡ Urgent tick (phone Urgent | Normal tabs)
                    urgent: inv.urgent === true ? true : null,
                    dna: !!(inv.dna && typeof inv.dna === 'object'), // p626: DNA tag on the approval card
                    urgentBy: inv.urgentBy || '',
                    urgentAt: inv.urgentAt || 0,
                    invoiceDate: inv.invoiceDate || c.row.date || '',
                    enteredBy: inv.enteredBy || '',
                    approvalCount: Number(inv.approvalCount || 0),
                    requestedAt: Number(inv.approvalRequestedAt || inv.statusChangedAt || 0) || 0
                });
            } catch (e) { console.warn('[approvals] could not read invoice', c, e); }
        }));
        out.sort((a, b) => (a.kind === b.kind ? 0 : (a.kind === 'ceo' ? -1 : 1)) || (b.requestedAt - a.requestedAt) || String(a.po).localeCompare(String(b.po)));
        return out;
    }

    // ------------------------------------------------------------------
    // Print (ESN stamp for the Site Approval area of the SRV)
    // ------------------------------------------------------------------
    let printRoot = null;
    // 15.0.0 patch 9: Print uses the original Invoice Records sticker routine
    // (the QR icon): it asks where to place the stamp (left / middle / right /
    // auto) and prints the original design - APPROVED/PO(INV no.), ESN/NAME,
    // a dashed line and the date. The older own print below is only a fallback.
    async function printStamp(po, key, inv) {
        if (typeof window.handlePrintSticker === 'function' && po && key) {
            return window.handlePrintSticker(key, 'Invoice', po);
        }
        return printStampOwn(po, key, inv);
    }
    async function printStampOwn(po, key, inv) {
        if (!inv) {
            try { const s = await invDb().ref(`invoice_entries/${po}/${key}`).once('value'); inv = s.val() || {}; } catch (_) { inv = {}; }
        }
        let rec = {};
        try { rec = await readRecord(po, key); } catch (_) {}
        let stamps = approvalsList(rec).map(a => ({ status: 'Approved', identity: `APPROVED/${firstName(a.name)}`, code: a.esn, date: a.date }));
        const dec = inv && inv.approvalDecision;
        if (!stamps.length && dec) {
            // older records: the decision itself (daily code before patch 5)
            stamps = [{ status: inv.status || dec.status, identity: dec.identity || `${(dec.action || 'APPROVED')}/${firstName(dec.name)}`, code: dec.esn || dec.code || '', date: dec.date ? `${dec.date.slice(6, 8)}/${dec.date.slice(4, 6)}/${dec.date.slice(0, 4)}` : '' }];
        }
        if (!stamps.length) { alert('This invoice has no approval to print yet.'); return; }

        if (!printRoot) {
            printRoot = document.getElementById('iba-approval-print-root');
            if (!printRoot) {
                printRoot = document.createElement('div');
                printRoot.id = 'iba-approval-print-root';
                document.body.appendChild(printRoot);
            }
        }
        const title = `PO ${po}${inv && inv.invNumber ? ' · INV ' + inv.invNumber : ''}`;
        printRoot.innerHTML = `
          <div class="iba-approval-print-toolbar">
            <strong>${esc(title)} — ${stamps.length} approval${stamps.length === 1 ? '' : 's'}</strong>
            <span>
              <button type="button" class="print-now">Print A4</button>
              <button type="button" class="close-print">Close</button>
            </span>
          </div>
          <div class="iba-approval-print-page">
            <div class="iba-approval-stamp-stack">
              ${stamps.map(s => `
              <div class="iba-approval-stamp ${String(s.status).toLowerCase() === 'rejected' ? 'rejected' : 'approved'}">
                <div class="iba-approval-main">${esc(s.identity)}</div>
                <div class="iba-approval-code">${esc(s.code)}</div>
                <div class="iba-approval-date">${esc(s.date || dateGB(new Date()))}</div>
              </div>`).join('')}
            </div>
          </div>`;
        printRoot.classList.add('is-open');
        printRoot.querySelector('.print-now').onclick = () => {
            const page = printRoot.querySelector('.iba-approval-print-page');
            printInFrame(page ? page.outerHTML : '');
        };
        printRoot.querySelector('.close-print').onclick = () => printRoot.classList.remove('is-open');
    }

    // The stamps print from their own small page, so the other print rules
    // of the system (Summary Note, app frame) cannot interfere.
    const STAMP_PRINT_CSS = `
      @page { margin: 0; }
      html, body { margin: 0; padding: 0; background: #fff; }
      .iba-approval-print-page { position: relative; width: 210mm; height: 297mm; margin: 0; overflow: hidden; background: #fff; }
      .iba-approval-stamp-stack { position: absolute; left: 50%; bottom: 28mm; transform: translateX(-50%); width: 196mm;
        display: flex; flex-wrap: wrap; justify-content: center; align-items: flex-end; gap: 4mm 5mm; }
      .iba-approval-stamp { width: 58mm; text-align: center; color: #198754; font-family: Arial, Helvetica, sans-serif; line-height: 1.12; }
      .iba-approval-stamp.rejected { color: #c62828; }
      .iba-approval-main { margin: 0; font-size: 10pt; font-weight: 900; letter-spacing: .15px; white-space: nowrap; }
      .iba-approval-code { margin: 2.2mm 0 1.4mm; font-size: 8.5pt; font-weight: 800; white-space: nowrap; }
      .iba-approval-date { font-size: 8pt; font-weight: 700; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`;

    function printInFrame(pageHtml) {
        const old = document.getElementById('iba-apv-print-frame');
        if (old) old.remove();
        const frame = document.createElement('iframe');
        frame.id = 'iba-apv-print-frame';
        frame.setAttribute('aria-hidden', 'true');
        frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;';
        document.body.appendChild(frame);
        const doc = frame.contentDocument || frame.contentWindow.document;
        doc.open();
        doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Approval</title><style>${STAMP_PRINT_CSS}</style></head><body>${pageHtml}</body></html>`);
        doc.close();
        setTimeout(() => {
            try { frame.contentWindow.focus(); frame.contentWindow.print(); }
            catch (e) { console.warn('[approvals] print failed', e); window.print(); }
        }, 250);
    }

    // ------------------------------------------------------------------
    // WhatsApp (optional second proof)
    // ------------------------------------------------------------------
    function whatsAppText(results) {
        const lines = ['APPROVAL', '', 'Approved Invoice(s):'];
        results.filter(r => r && r.action === 'Approved').forEach(r => {
            lines.push('');
            lines.push(`ESN: ${r.esn || ''}`);
            lines.push(`PO: ${r.po || 'N/A'}`);
            lines.push(`INV: ${r.invNumber || r.key || 'N/A'}`);
            lines.push(`Vendor: ${r.vendorName || 'N/A'}`);
            lines.push(`Site: ${r.site || 'N/A'}`);
            lines.push(`Invoice Amount: QAR ${money(r.amount || 0)}`);
        });
        return lines.join('\n');
    }
    function sendWhatsApp(results) {
        const approved = (results || []).filter(r => r && r.action === 'Approved');
        if (!approved.length) return;
        const url = 'https://wa.me/?text=' + encodeURIComponent(whatsAppText(approved));
        const w = window.open(url, '_blank');
        if (!w) window.location.href = url;
    }

    // ------------------------------------------------------------------
    // Toast
    // ------------------------------------------------------------------
    function toast(html, opts) {
        opts = opts || {};
        let host = document.getElementById('iba-apv-toast');
        if (!host) {
            host = document.createElement('div');
            host.id = 'iba-apv-toast';
            document.body.appendChild(host);
        }
        host.innerHTML = `<div class="iba-apv-toast-body ${opts.tone || ''}">${html}<button type="button" class="iba-apv-toast-x" aria-label="Close">&times;</button></div>`;
        host.classList.add('is-open');
        host.querySelector('.iba-apv-toast-x').onclick = () => host.classList.remove('is-open');
        if (typeof opts.bind === 'function') opts.bind(host);
        clearTimeout(host.__t);
        host.__t = setTimeout(() => host.classList.remove('is-open'), opts.ms || 9000);
    }

    function decisionToast(results) {
        const ok = (results || []).filter(Boolean);
        if (!ok.length) return;
        const approved = ok.filter(r => r.action === 'Approved');
        const rejected = ok.filter(r => r.action === 'Rejected');
        let html = '';
        if (approved.length === 1) html += `<strong>Approved</strong> · ESN <code>${esc(approved[0].esn)}</code>`;
        else if (approved.length > 1) html += `<strong>${approved.length} approved</strong>`;
        if (rejected.length) html += `${html ? ' · ' : ''}<strong>${rejected.length} rejected</strong>`;
        html += `<span class="iba-apv-toast-sub">Sent back to ${esc(ok[0].sender || senderName())}.</span>`;
        if (approved.length) html += `<button type="button" class="iba-apv-wa"><i class="fa-brands fa-whatsapp"></i> Send to WhatsApp (optional)</button>`;
        toast(html, {
            tone: approved.length ? 'ok' : 'warn',
            ms: 12000,
            bind: host => {
                const wa = host.querySelector('.iba-apv-wa');
                if (wa) wa.onclick = () => sendWhatsApp(approved);
            }
        });
    }

    // ------------------------------------------------------------------
    // Desktop dialog
    // ------------------------------------------------------------------
    let dialog = null;
    let dialogTask = null;

    function ensureDialog() {
        if (dialog) return dialog;
        dialog = document.createElement('div');
        dialog.id = 'iba-apd';
        dialog.className = 'iba-apd hidden';
        dialog.innerHTML = `
          <div class="iba-apd-box" role="dialog" aria-modal="true" aria-labelledby="iba-apd-title">
            <div class="iba-apd-head">
              <div>
                <span class="iba-apd-kicker" id="iba-apd-kicker">For Approval</span>
                <h3 id="iba-apd-title">Invoice</h3>
              </div>
              <button type="button" class="iba-apd-x" data-apd="cancel" aria-label="Close">&times;</button>
            </div>
            <div class="iba-apd-body">
              <div class="iba-apd-grid" id="iba-apd-grid"></div>
              <div class="iba-apd-slots" id="iba-apd-slots"></div>
              <label for="iba-apd-note">Note <span id="iba-apd-note-hint">(optional when approving, required when rejecting)</span></label>
              <textarea id="iba-apd-note" rows="3" placeholder="Write a note for the sender..."></textarea>
              <div class="iba-apd-error" id="iba-apd-error" role="alert"></div>
            </div>
            <div class="iba-apd-foot">
              <a class="iba-apd-pdf" id="iba-apd-pdf" href="#" target="_blank" rel="noopener"><i class="fa-regular fa-file-pdf"></i> View PDF</a>
              <span class="iba-apd-spacer"></span>
              <button type="button" class="iba-apd-btn is-reject" data-apd="Rejected"><i class="fa-solid fa-xmark"></i> Reject</button>
              <button type="button" class="iba-apd-btn is-approve" data-apd="Approved"><i class="fa-solid fa-check"></i> Approve</button>
            </div>
          </div>`;
        document.body.appendChild(dialog);
        dialog.addEventListener('click', async e => {
            const b = e.target.closest('[data-apd]');
            if (!b) { if (e.target === dialog) closeDialog(); return; }
            const a = b.getAttribute('data-apd');
            if (a === 'cancel') { closeDialog(); return; }
            await runDialogDecision(a, b);
        });
        dialog.addEventListener('keydown', e => { if (e.key === 'Escape') closeDialog(); });
        return dialog;
    }

    function closeDialog() {
        if (dialog) dialog.classList.add('hidden');
        dialogTask = null;
    }

    async function openDialog(task) {
        if (!task) return;
        const d = ensureDialog();
        dialogTask = task;
        const kind = waitingKind(task);
        d.querySelector('#iba-apd-kicker').textContent = kind === 'ceo' ? 'CEO Approval' : kind === 'coo' ? 'COO Approval' : 'For Approval';
        d.querySelector('#iba-apd-title').textContent = task.vendorName || 'Invoice';
        const ids = taskIds(task);
        const amount = task.amountPaid || task.amount || '';
        d.querySelector('#iba-apd-grid').innerHTML = [
            ['PO', ids.po],
            ['Invoice', task.ref || task.invNumber || ''],
            ['Site', task.site || ''],
            ['Amount', amount !== '' ? 'QAR ' + money(amount) : ''],
            ['Attention', task.attention || ''],
            ['Sent by', (task.approvalFlow === 'site' && task.approvalRequestedBy) ? task.approvalRequestedBy : senderName()]
        ].map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v || '—')}</strong></div>`).join('');
        const note = d.querySelector('#iba-apd-note');
        note.value = '';
        d.querySelector('#iba-apd-error').textContent = '';
        const pdf = pdfUrl(task);
        const pdfA = d.querySelector('#iba-apd-pdf');
        if (pdf) { pdfA.href = pdf; pdfA.classList.remove('hidden'); } else { pdfA.removeAttribute('href'); pdfA.classList.add('hidden'); }
        d.querySelectorAll('.iba-apd-btn').forEach(b => { b.disabled = false; });
        const slots = d.querySelector('#iba-apd-slots');
        slots.innerHTML = '<span class="iba-apd-slot-load">Checking approvals…</span>';
        d.classList.remove('hidden');
        setTimeout(() => note.focus(), 60);
        try {
            const rec = await readRecord(ids.po, ids.key);
            if (dialogTask !== task) return;
            const list = approvalsList(rec);
            const used = countIn(rec);
            const chips = SLOTS.map(n => {
                const a = list.find(x => x.slot === n);
                return a ? `<span class="iba-apd-slot is-used" title="${esc(a.esn)}"><i class="fa-solid fa-check"></i> ${esc(a.name || 'Approved')}</span>`
                         : `<span class="iba-apd-slot">Free</span>`;
            }).join('');
            const ceo = list.find(x => x.slot === 'ceo');
            slots.innerHTML = `<small>Approvals ${used} of ${MAX_APPROVALS}</small>${chips}${ceo ? `<span class="iba-apd-slot is-ceo"><i class="fa-solid fa-crown"></i> CEO ${esc(ceo.name)}</span>` : ''}`;
            if (!isCEOUser() && used >= MAX_APPROVALS) {
                d.querySelector('#iba-apd-error').textContent = `This invoice already has ${MAX_APPROVALS} approvals. You can still reject it with a note.`;
                d.querySelector('.iba-apd-btn.is-approve').disabled = true;
            }
        } catch (_) {
            slots.innerHTML = '';
        }
    }

    async function runDialogDecision(action, btn) {
        const task = dialogTask;
        if (!task) return;
        const d = ensureDialog();
        const noteEl = d.querySelector('#iba-apd-note');
        const errEl = d.querySelector('#iba-apd-error');
        const note = String(noteEl.value || '').trim();
        errEl.textContent = '';
        if (action === 'Rejected' && !note) {
            errEl.textContent = 'Please write a note for the sender before rejecting.';
            noteEl.focus();
            return;
        }
        const buttons = Array.from(d.querySelectorAll('.iba-apd-btn'));
        buttons.forEach(b => { b.disabled = true; });
        const label = btn.innerHTML;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving…';
        try {
            const result = await decide(task, action, { note });
            closeDialog();
            try {
                const row = document.querySelector(`#wd-activetask tr[data-key="${CSS.escape(String(task.key))}"]`);
                if (row) row.remove();
            } catch (_) {}
            decisionToast([result]);
            refreshAfterDecision();
        } catch (e) {
            errEl.textContent = (e && e.message) ? e.message : String(e);
            buttons.forEach(b => { b.disabled = false; });
        } finally {
            btn.innerHTML = label;
        }
    }

    // ------------------------------------------------------------------
    // Desktop Active Task: route approval clicks to the dialog, print and
    // process returned decisions.
    // ------------------------------------------------------------------
    function findTask(key) {
        try {
            if (typeof userActiveTasks !== 'undefined' && Array.isArray(userActiveTasks)) {
                return userActiveTasks.find(t => String((t && t.key) || '') === String(key || '')) || null;
            }
        } catch (_) {}
        return null;
    }

    function installInterceptor() {
        document.addEventListener('click', function (event) {
            const t = event.target;
            if (!t || !t.closest) return;
            const printBtn = t.closest('.iba-apv-print-btn');
            if (printBtn) {
                event.preventDefault();
                event.stopImmediatePropagation();
                const po = printBtn.getAttribute('data-po');
                const key = printBtn.getAttribute('data-invkey');
                printStamp(po, key);
                return;
            }
            const processBtn = t.closest('.iba-apv-process-btn');
            if (processBtn) {
                event.preventDefault();
                event.stopImmediatePropagation();
                processReturned(findTask(processBtn.getAttribute('data-key')));
                return;
            }
            const btn = t.closest('.modify-btn, .wd-action-approve, .wd-action-reject, .ceo-approve-btn');
            if (!btn) return;
            if (!btn.closest('#wd-activetask, #active-task-mobile-view')) return;
            const row = btn.closest('tr');
            const key = btn.getAttribute('data-key') || (row && row.getAttribute('data-key'));
            const task = findTask(key);
            if (!task || task.source !== 'invoice') return;
            if (!canDecide(task)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            openDialog(task);
            if (btn.classList.contains('wd-action-reject')) {
                setTimeout(() => { const n = document.getElementById('iba-apd-note'); if (n) n.focus(); }, 90);
            }
        }, true);
    }

    // "Process" on a returned decision: open the invoice in Invoice Entry
    // (where its status and Attention are changed). Saving it with a new
    // status takes it off the Approved / Rejected tab.
    async function processReturned(task) {
        if (!task) { alert('Task not found. Please refresh.'); return; }
        const ids = taskIds(task);
        let canEdit = true;
        try { if (typeof canCurrentUserEditInvoiceEntry === 'function') canEdit = !!canCurrentUserEditInvoiceEntry(); } catch (_) {}
        const canOpen = canEdit && typeof handlePOSearch === 'function' && typeof populateInvoiceFormForEditing === 'function';
        if (!canOpen) {
            if (typeof openModifyTaskModal === 'function') openModifyTaskModal(task);
            return;
        }
        try {
            if (typeof window.ibaOpenShellPage === 'function') await window.ibaOpenShellPage('im-invoice-entry');
            await handlePOSearch(ids.po);
            setTimeout(() => {
                try { populateInvoiceFormForEditing(ids.key); } catch (e) { console.warn('[approvals] open invoice', e); }
                // The status list has no Approved / Rejected entry; show the
                // current status so an Update without a new status keeps it.
                try {
                    const sel = document.getElementById('im-status');
                    const cur = String(task.status || task.remarks || '').trim();
                    if (sel && cur && !sel.value) {
                        let opt = sel.querySelector('option[data-iba-current]');
                        if (!opt) {
                            opt = document.createElement('option');
                            opt.setAttribute('data-iba-current', '1');
                            sel.insertBefore(opt, sel.firstChild);
                        }
                        opt.value = cur;
                        opt.textContent = cur + ' (current)';
                        sel.value = cur;
                        sel.addEventListener('change', function drop() {
                            if (sel.value !== opt.value) { opt.remove(); sel.removeEventListener('change', drop); }
                        });
                    }
                } catch (_) {}
                try { if (typeof imBackToActiveTaskButton !== 'undefined' && imBackToActiveTaskButton) imBackToActiveTaskButton.classList.remove('hidden'); } catch (_) {}
            }, 200);
        } catch (e) {
            console.warn('[approvals] process', e);
            alert('Could not open this invoice. Please search the PO in Invoice Entry.');
        }
    }

    // ------------------------------------------------------------------
    // 15.0.0 patch 9: WhatsApp to a person in the system (their saved mobile)
    // ------------------------------------------------------------------
    function approverRecord(name) {
        const n = norm(name);
        if (!n) return null;
        try {
            const src = (typeof allApproverData !== 'undefined' && allApproverData) ? allApproverData : null;
            const list = src ? (Array.isArray(src) ? src : Object.values(src)) : [];
            return list.find((a) => a && norm(a.Name || a.name) === n) || null;
        } catch (_) { return null; }
    }
    function phoneOf(name) {
        const a = approverRecord(name);
        let d = String((a && (a.Mobile || a.mobile || a.Phone || a.phone)) || '').replace(/\D+/g, '');
        if (d.startsWith('00')) d = d.slice(2);
        if (d.length === 8) d = '974' + d; // a Qatar number saved without the country code
        return d.length >= 8 ? d : '';
    }
    async function ensureApprovers() {
        try {
            if (typeof allApproverData !== 'undefined' && allApproverData) return;
            const snap = await mainDb().ref('approvers').once('value');
            allApproverData = snap.val() || {};
        } catch (_) {}
    }
    async function whatsAppTo(name, text) {
        await ensureApprovers();
        let phone = phoneOf(name);
        if (!phone) {
            const typed = prompt(`No mobile number is saved for ${name || 'this person'}.\nWhatsApp number (with country code):`, '974');
            if (!typed) return false;
            phone = String(typed).replace(/\D+/g, '');
            if (!phone) return false;
        }
        window.open('https://wa.me/' + phone + '?text=' + encodeURIComponent(text), '_blank');
        return true;
    }
    function waitingDays(inv) {
        const t = Number(inv && (inv.approvalRequestedAt || inv.statusQueueAt || inv.statusChangedAt || inv.lastUpdated)) || 0;
        return t ? Math.max(0, Math.floor((Date.now() - t) / 86400000)) : null;
    }
    // Invoice Records: the green WhatsApp icon on a "For Approval" invoice.
    // It was left from the old system with nothing behind it; now it opens
    // WhatsApp with a ready reminder for the person in Attention.
    // 18.0.0 patch 97 (martin): new wording, the mobile approval link, and the same message from IRIS
    // ("Approval reminder (WhatsApp)" skill and "send 12345" in the chat).
    const MOBILE_APPROVAL_URL = 'https://port.iba.com.qa/invoice/?go=approve'; // 18.0.0 patch 99: opens the Approval tab
    function firstAttention(inv) {
        return String((inv && inv.attention) || '').split(/\s*(?:,|;|\/|\||&|\+|->|➔|\band\b|\bor\b)\s*/i).map((x) => x.trim()).filter(Boolean)[0] || '';
    }
    function approvalMessage(who, items) {
        const one = items.length === 1;
        const lines = [`Hello ${who},`, '',
            one ? 'Automated message from IBA: An invoice is pending your approval.'
                : `Automated message from IBA: ${items.length} invoices are pending your approval.`];
        items.forEach((it, i) => {
            const inv = it.inv || {};
            const vendor = inv.vendorName || inv.vendor_name || '';
            lines.push('');
            lines.push(`${one ? '' : (i + 1) + '. '}PO ${it.po} · ${inv.invNumber || inv.invEntryID || ''}${vendor ? ' · ' + vendor : ''}`);
            lines.push(`Amount: QAR ${money(inv.amountPaid || inv.invValue || 0)}`);
            if (inv.note) lines.push(`Note: ${inv.note}`);
            // 18.0.0 patch 102 (martin): no waiting days and no PDF link; the approval page has the PDF
        });
        lines.push('', `Please click here to approve: ${MOBILE_APPROVAL_URL}`, '', 'Thank you,', myName() || 'IBA'); // p97: the link opens the approval (martin)
        return lines.join('\n');
    }
    function isCeoName(name) {
        const a = approverRecord(name);
        return !!a && isCEOUser(a);
    }
    async function shareForApproval(po, key) {
        let inv = null;
        try { inv = (typeof allInvoiceData !== 'undefined' && allInvoiceData && allInvoiceData[po]) ? allInvoiceData[po][key] : null; } catch (_) {}
        if (!inv) {
            try { const s = await invDb().ref(`invoice_entries/${po}/${key}`).once('value'); inv = s.val(); } catch (_) {}
        }
        if (!inv) { alert('This invoice was not found.'); return; }
        const who = firstAttention(inv);
        if (!who) { alert('Nobody is in Attention for this invoice.'); return; }
        await ensureApprovers();
        if (isCeoName(who) || /\bceo approval\b/i.test(String(inv.status || ''))) { alert('No reminders to the CEO.'); return; }
        await whatsAppTo(who, approvalMessage(who, [{ po, inv }]));
    }
    // IRIS: every "For Approval" invoice of one PO (one read of that PO only), grouped by the person in
    // Attention (or sent to `to`). Returns { po, none, other, groups:[{ who, phone, text, count, blocked }] }.
    async function approvalReminder(po, to) {
        po = String(po || '').trim().toUpperCase();
        if (!po) throw new Error('Type a PO number.');
        await ensureApprovers();
        const snap = await invDb().ref('invoice_entries/' + po).once('value');
        const all = snap.val() || {};
        const keys = Object.keys(all).filter((k) => all[k] && typeof all[k] === 'object');
        if (!keys.length) return { po, missing: true, groups: [] };
        const fa = keys.filter((k) => ['for approval', 'coo approval'].includes(statusNorm(all[k].status)));
        const other = keys.filter((k) => fa.indexOf(k) < 0).map((k) => `${all[k].invEntryID || all[k].invNumber || k} is ${all[k].status || 'without a status'}`);
        if (!fa.length) return { po, none: true, other, groups: [] };
        let toName = String(to || '').trim();
        if (toName) { const a = approverRecord(toName); if (a) toName = String(a.Name || a.name || toName); }
        const by = {};
        fa.forEach((k) => {
            const who = toName || firstAttention(all[k]) || '';
            (by[who] = by[who] || []).push({ po, key: k, inv: all[k] });
        });
        const groups = Object.keys(by).map((who) => {
            const items = by[who];
            if (!who) return { who: '', count: items.length, blocked: 'Nobody is in Attention for ' + items.map((x) => x.inv.invEntryID || x.key).join(', ') + '.' };
            if (isCeoName(who)) return { who, count: items.length, blocked: 'No reminders to the CEO.' };
            return { who, phone: phoneOf(who), count: items.length, entries: items.map((x) => x.inv.invEntryID || x.inv.invNumber || x.key), text: approvalMessage(who, items) };
        });
        return { po, groups, other };
    }
    window.imShareInvoiceForApprovalWhatsApp = shareForApproval;

    // Row decoration for the Active Task table (called by app-active-tasks.js)
    function rowActionsHtml(task) {
        if (!task || !isOpenReturn(task)) return '';
        // p626: an approved DNA invoice is handled by Ana in the AI Office (ESN stamped on the DN page, then COO / CEO Approval)
        if (task.dna && statusNorm(task.status || task.remarks) === 'approved') return '<span class="wd-dna-note">DNA · Ana stamps the ESN on the DN page</span>';
        const ids = taskIds(task);
        const approved = statusNorm(task.status || task.remarks) === 'approved';
        let html = '';
        if (approved) {
            html += `<button type="button" class="iba-apv-print-btn wd-row-action wd-action-gold" data-po="${esc(ids.po)}" data-invkey="${esc(ids.key)}" title="Print the approval with its ESN"><i class="fa-solid fa-print"></i> Print</button>`;
        }
        html += `<button type="button" class="iba-apv-process-btn wd-row-action wd-action-process" data-key="${esc(task.key)}" title="Open the invoice to move it to its next step">Process</button>`;
        return html;
    }

    function returnNoteText(task) {
        if (!task || !isOpenReturn(task)) return '';
        const d = task.approvalDecision || {};
        const who = d.name || task.last_approver || task.lastApprover || '';
        const what = statusNorm(task.status || task.remarks) === 'approved' ? 'Approved' : 'Rejected';
        const esn = d.esn ? ` · ESN ${d.esn}` : '';
        const note = task.approvalNote || d.remarks || '';
        return `${what}${who ? ' by ' + who : ''}${esn}${note ? ' — ' + note : ''}`;
    }

    function boot() {
        installInterceptor();
        console.info(`%cIBA approvals ${VERSION} loaded`, 'color:#138A97;font-weight:700');
    }

    function groupInvoiceApprovals(rows) {
        const vendors = new Map();
        const compare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
        for (const row of rows) {
            const label = String(row.vendorName || '').trim().replace(/\s+/g, ' ') || 'Unknown vendor';
            const key = label.toLowerCase();
            if (!vendors.has(key)) vendors.set(key, { label, rows: [] });
            vendors.get(key).rows.push(row);
        }
        const groups = [], singles = [];
        for (const vendor of [...vendors.values()].sort((a, b) => compare(a.label, b.label))) {
            if (vendor.rows.length === 1 || vendor.label === 'Unknown vendor') { singles.push(...vendor.rows); continue; }
            const sites = new Map();
            for (const row of vendor.rows) {
                const site = String(row.site || '').trim() || 'Site not recorded';
                if (!sites.has(site)) sites.set(site, []);
                sites.get(site).push(row);
            }
            groups.push({ ...vendor, sites: [...sites].sort(([a], [b]) => compare(a, b)) });
        }
        if (singles.length) groups.push({ label: 'Single-invoice vendors', rows: singles, sites: [['', singles]] });
        return groups;
    }
    window.ibaApprovals = {
        VERSION, MAX_APPROVALS,
        statusNorm, attentionNames, namedForMe, myNames, senderName, isCEOUser,
        waitingKind, canDecide, isOpenReturn, taskIds, pdfUrl, money, esc,
        readRecord, countApprovals, approvalsList,
        decide, prepareStatusSave, loadMyInvoiceApprovals,
        openDialog, closeDialog, printStamp, sendWhatsApp, decisionToast, toast, processReturned,
        rowActionsHtml, returnNoteText,
        settle, refreshAfterDecision, isUrgent, isApprovalStatus,
        whatsAppTo, phoneOf, shareForApproval, approvalReminder, approvalMessage, groupInvoiceApprovals
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
})();
