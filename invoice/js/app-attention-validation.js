// js/app-attention-validation.js
// Version 11.7.5 — Adds Invoice/Batch IPC Application attention routing while preserving existing behavior.
// Moved from app.js in v8.2.3 (cleanup only).
// Public function names preserved for existing app.js listeners and inline handlers.


// ------------------------------------------------------------
// refreshNotePickers
// ------------------------------------------------------------
function refreshNotePickers(latestNote) {
    try {
        const note = (latestNote == null) ? '' : String(latestNote);
        const trimmed = note.replace(/\u00A0/g, ' ').trim(); // normalize NBSP
        if (trimmed) {
            if (typeof allUniqueNotes === 'undefined' || !allUniqueNotes) allUniqueNotes = new Set();
            allUniqueNotes.add(trimmed);
        }
    } catch (e) {
        // ignore
    }

    // 1) Summary Note datalist suggestions
    try {
        if (typeof noteSuggestionsDatalist !== 'undefined' && noteSuggestionsDatalist) {
            noteSuggestionsDatalist.innerHTML = '';
            // 15.0.0 patch 44: newest first, the same order the page opened with.
            // Before, every save re-sorted the list A-Z here.
            try {
                const saved = (latestNote == null) ? '' : String(latestNote).replace(/\u00A0/g, ' ').trim();
                // 17.0.5 patch 16: only a NEW note goes to the top; saving an old note again keeps its place
                if (saved && typeof imRememberInvoiceNoteUsage === 'function' && !(typeof imNoteKnown === 'function' && imNoteKnown(saved))) imRememberInvoiceNoteUsage(saved, Date.now());
            } catch (_) { /* ignore */ }
            const sorted = (typeof imGetLatestFirstNoteSuggestions === 'function')
                ? imGetLatestFirstNoteSuggestions(allUniqueNotes || new Set())
                : Array.from(allUniqueNotes || []).sort((a, b) => String(a).localeCompare(String(b)));
            for (const n of sorted) {
                const opt = document.createElement('option');
                opt.value = n;
                noteSuggestionsDatalist.appendChild(opt);
            }
        }
    } catch (e) {
        // ignore
    }

    // 2) Batch Entry "Search by Note" dropdown (Choices)
    try {
        if (typeof imBatchNoteSearchChoices !== 'undefined' && imBatchNoteSearchChoices) {
            let current = '';
            try {
                current = imBatchNoteSearchChoices.getValue(true);
            } catch (_) { /* ignore */ }

            Promise.resolve(populateNoteDropdown(imBatchNoteSearchChoices)).then(() => {
                try {
                    if (Array.isArray(current)) {
                        current.forEach(v => imBatchNoteSearchChoices.setChoiceByValue(v));
                    } else if (current) {
                        imBatchNoteSearchChoices.setChoiceByValue(current);
                    }
                } catch (_) { /* ignore */ }
            });
        }
    } catch (e) {
        // ignore
    }
}

// ------------------------------------------------------------
// autoSetAttentionForStatus
// ------------------------------------------------------------
async function autoSetAttentionForStatus(status, siteCode, choicesInstance, groupValue = '') {
    if (!choicesInstance) return;
    if (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(status)) {
        imClearAttentionToNone(choicesInstance);
        return;
    }

    if (!allApproverData || Object.keys(allApproverData).length === 0) {
        await ensureApproverDataCached(true);
    }

    let targetName = null;
    let candidates = [];

    const st = (status || '').toLowerCase().trim();

    if (st === 'ceo approval') {
        targetName = findPersonByKeyword(((window.ibaCeoTest && window.ibaCeoTest.on()) ? String((typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) || 'irwin').toLowerCase() : 'hamad'), true); // p827: Test mode = the Super Admin
    } else if (st === 'in process' || st === 'coo approval') { // p698: COO Approval = the COO too
        // 11.2.4: In Process should route to COO (not the old E.Ali fallback).
        targetName = findPersonByKeyword('coo', true);
    } else if (st === 'report') {
        targetName = findPersonByKeyword('gio', true);
    } else if (st === 'for srv') {
        // 12.7.0: Invoice Entry and Batch Entry share ONE SRV routing mechanism.
        // Site is matched first; valid positions are Storekeeper, Site DC, Camp Boss, Logistic.
        // Logistic group prefers a site-matched Logistic person. Normal uses the matching
        // candidates and lets the user choose when more than one exists.
        // Irwin is used only when there are no valid candidates.
        candidates = (typeof imBatchGetAttentionCandidatesForSRV === 'function')
            ? await imBatchGetAttentionCandidatesForSRV(siteCode, groupValue)
            : getSiteMatchedAttentionCandidatesForSRV(siteCode, groupValue);
        candidates = candidates.filter(c => c && c.name && c.name.trim().length > 0);
        if (candidates.length === 1) {
            targetName = candidates[0].name;
        } else if (candidates.length > 1 && imSrvBestCandidate(candidates)) {
            targetName = imSrvBestCandidate(candidates);
        } else if (candidates.length > 1) {
            showCandidatePicker(candidates, 'Select Person for SRV', (selected) => {
                if (selected) {
                    const attentionSelect = document.getElementById('im-attention');
                    if (attentionSelect) {
                        attentionSelect.value = selected;
                        attentionSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    try {
                        choicesInstance.clearChoices();
                        choicesInstance.setChoices([{ value: selected, label: selected }], 'value', 'label', false);
                        choicesInstance.setChoiceByValue(selected);
                    } catch (e) { console.warn(e); }
                }
            });
            return;
        }
    }

    if (targetName) {
        try {
            choicesInstance.setChoiceByValue(targetName);
            const attentionSelect = document.getElementById('im-attention');
            if (attentionSelect) attentionSelect.value = targetName;
        } catch (err) {
            await populateAttentionDropdown(choicesInstance, status, siteCode, true);
            choicesInstance.setChoiceByValue(targetName);
        }
    } else if (st === 'for srv' && candidates.length === 0) {
        const fallback = resolveVacationAssignee('Irwin');
        choicesInstance.setChoiceByValue(fallback);
        const attentionSelect = document.getElementById('im-attention');
        if (attentionSelect) attentionSelect.value = fallback;
    }
}

// ------------------------------------------------------------
// showCandidatePicker
// ------------------------------------------------------------
function showCandidatePicker(candidates, title, callback) {
    if (!candidates || candidates.length === 0) return;

    const existing = document.getElementById('dynamic-candidate-picker');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'dynamic-candidate-picker';
    overlay.style.cssText = 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:10050; display:flex; align-items:center; justify-content:center;';

    const container = document.createElement('div');
    container.style.cssText = 'background:white; border-radius:12px; max-width:400px; width:90%; padding:20px; box-shadow:0 10px 25px rgba(0,0,0,0.2);';

    const header = document.createElement('div');
    header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; border-bottom:1px solid #eee; padding-bottom:10px;';
    header.innerHTML = `<h3 style="margin:0; color:#000;">${title}</h3>
                        <button style="background:transparent; border:none; font-size:24px; cursor:pointer; color:#000;">&times;</button>`;
    container.appendChild(header);

    const content = document.createElement('div');
    content.style.marginBottom = '20px';
    content.innerHTML = '<p style="color:#000;">Multiple persons match the site. Please select one:</p>';
    const listDiv = document.createElement('div');
    listDiv.style.display = 'flex';
    listDiv.style.flexDirection = 'column';
    listDiv.style.gap = '8px';

    candidates.forEach(candidate => {
        // candidate can be string (backward compat) or object { name, position }
        const name = typeof candidate === 'object' ? candidate.name : candidate;
        const position = typeof candidate === 'object' ? candidate.position : '';
        const displayText = position ? `${name} - ${position}` : name;

        const btn = document.createElement('button');
        btn.textContent = displayText;
        btn.style.cssText = 'padding:8px; border:1px solid #ccc; border-radius:8px; background:#f8fafc; cursor:pointer; text-align:left; color:#000000 !important; font-weight:500;';
        btn.addEventListener('click', () => {
            overlay.remove();
            callback(name); // pass only the name (raw)
        });
        listDiv.appendChild(btn);
    });
    content.appendChild(listDiv);
    container.appendChild(content);

    const footer = document.createElement('div');
    footer.style.display = 'flex';
    footer.style.justifyContent = 'flex-end';
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.className = 'secondary-btn';
    cancelBtn.style.cssText = 'padding:8px 16px; color:#000; background:#e2e8f0; border:none; border-radius:6px; cursor:pointer;';
    cancelBtn.addEventListener('click', () => {
        overlay.remove();
        callback(null);
    });
    footer.appendChild(cancelBtn);
    container.appendChild(footer);

    overlay.appendChild(container);
    document.body.appendChild(overlay);

    const closeBtn = header.querySelector('button');
    closeBtn.addEventListener('click', () => {
        overlay.remove();
        callback(null);
    });
}

// ------------------------------------------------------------
// findPersonByKeyword
// ------------------------------------------------------------
function findPersonByKeyword(keyword, fallbackToIrwin = true) {
    if (!allApproverData) return fallbackToIrwin ? 'Irwin' : null;
    const keywordLower = keyword.toLowerCase();
    for (const key in allApproverData) {
        const p = allApproverData[key];
        if (!p || !p.Name) continue;
        const name = p.Name.trim();
        const pos = (p.Position || '').toLowerCase();
        if (name.toLowerCase() === keywordLower || pos.includes(keywordLower)) {
            return resolveVacationAssignee(name);
        }
    }
    return fallbackToIrwin ? resolveVacationAssignee('Irwin') : null;
}

// ------------------------------------------------------------
// getSiteMatchedAttentionCandidatesForSRV
// ------------------------------------------------------------
function getSiteMatchedAttentionCandidatesForSRV(siteCode) {
    if (!allApproverData) {
        console.warn("allApproverData is null or undefined. Call ensureApproverDataCached() first.");
        return [];
    }

    const poSiteId = (siteCode || '').toString().toLowerCase().split(/[\s\-]+/)[0].trim();
    if (!poSiteId) {
        console.warn("No site ID extracted from PO site:", siteCode);
        return [];
    }

    console.log("🔍 Looking for SRV candidates matching site ID:", poSiteId);
    const allowedPositions = ['logistic', 'camp boss', 'site dc', 'storekeeper'];
    const candidates = []; // will store { name, position }

    for (const key in allApproverData) {
        const approver = allApproverData[key];
        if (!approver) continue;

        let name = approver.Name || approver.Username || approver.FullName || '';
        name = name.toString().trim();
        if (!name) continue;

        const position = (approver.Position || '').toString().toLowerCase().trim();
        const userSiteRaw = (approver.Site || '').toString().trim();
        if (!userSiteRaw) continue;

        const userSites = userSiteRaw.split(',').map(s => s.trim()).filter(s => s !== '');
        if (userSites.length === 0) continue;

        const posMatch = allowedPositions.some(allowed => position.includes(allowed));
        if (!posMatch) continue;

        const siteMatch = userSites.includes(poSiteId);
        if (!siteMatch) continue;

        candidates.push({ name, position });
        console.log(`✅ Candidate: ${name} (${position}) - sites: ${userSites}`);
    }

    // Remove duplicates by name (keep first occurrence)
    const unique = [];
    const seen = new Set();
    for (const cand of candidates) {
        if (!seen.has(cand.name)) {
            seen.add(cand.name);
            unique.push(cand);
        }
    }
    console.log("🎯 Final SRV candidates:", unique);
    return unique;
}

// ------------------------------------------------------------
// imIsAttentionRequiredForStatus
// ------------------------------------------------------------
function imNormalizeAttentionStatus(statusValue) {
    return String(statusValue || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

// These final/reference statuses must use Attention=None. On Hold is different:
// 11.7.9 allows an optional manual owner while still allowing an unassigned hold.
function imShouldForceAttentionNoneForStatus(statusValue) {
    const st = imNormalizeAttentionStatus(statusValue);
    return [
        'under review',
        'for summary',
        'with accounts',
        'pending',
        'report approved'
    ].includes(st);
}

function imIsAttentionRequiredForStatus(statusValue) {
    if (imNormalizeAttentionStatus(statusValue) === 'on hold') return false;
    return !imShouldForceAttentionNoneForStatus(statusValue);
}

function imClearAttentionToNone(choicesInstance) {
    if (!choicesInstance) return;
    try {
        if (typeof choicesInstance.removeActiveItems === 'function') choicesInstance.removeActiveItems();
        if (typeof choicesInstance.setChoices === 'function') {
            choicesInstance.setChoices([{ value: 'None', label: 'None (Clear Selection)' }], 'value', 'label', false);
        }
        if (typeof choicesInstance.setChoiceByValue === 'function') choicesInstance.setChoiceByValue('None');
        else if (typeof choicesInstance.setValue === 'function') choicesInstance.setValue(['None']);
    } catch (_) {
        try { if (typeof choicesInstance.removeActiveItems === 'function') choicesInstance.removeActiveItems(); } catch (__) {}
    }
    const attentionSelect = document.getElementById('im-attention');
    if (attentionSelect) attentionSelect.value = 'None';
}

// ------------------------------------------------------------
// imUpdateAttentionRequiredUI
// ------------------------------------------------------------
function imUpdateAttentionRequiredUI(statusValue) {
    if (!imAttentionGroup) return;
    const required = imIsAttentionRequiredForStatus(statusValue || '');
    imAttentionGroup.classList.toggle('is-required', required);

    // If attention isn't required, clear any "invalid" visuals for it
    if (!required) {
        imAttentionGroup.classList.remove('im-invalid');
    }
}

// ------------------------------------------------------------
// imClearInvoiceInvalidUI
// ------------------------------------------------------------
function imClearInvoiceInvalidUI() {
    if (!imNewInvoiceForm) return;

    // Clear invalid on all invoice-entry inputs/selects/textareas
    imNewInvoiceForm.querySelectorAll('.im-invalid').forEach(el => el.classList.remove('im-invalid'));

    // Also clear group-level invalid states
    imNewInvoiceForm.querySelectorAll('.form-group.im-invalid').forEach(el => el.classList.remove('im-invalid'));
    if (imAttentionGroup) imAttentionGroup.classList.remove('im-invalid');
}

// ------------------------------------------------------------
// imMarkInvoiceInvalidUI
// ------------------------------------------------------------
function imMarkInvoiceInvalidUI({ requireAttention = true } = {}) {
    if (!imNewInvoiceForm) return;

    const requiredIds = ['im-inv-no', 'im-inv-value', 'im-invoice-date', 'im-status'];
    requiredIds.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const missing = !String(el.value || '').trim();
        el.classList.toggle('im-invalid', missing);
        const group = el.closest('.form-group');
        if (group) group.classList.toggle('im-invalid', missing);
    });

    if (requireAttention) {
        const raw = imAttentionSelectChoices ? imAttentionSelectChoices.getValue(true) : (imAttentionSelect ? imAttentionSelect.value : '');
        const attentionMissing = !raw || raw === 'None';
        if (imAttentionGroup) imAttentionGroup.classList.toggle('im-invalid', attentionMissing);
    } else {
        if (imAttentionGroup) imAttentionGroup.classList.remove('im-invalid');
    }
}

// ------------------------------------------------------------
// imWireInvoiceValidationUI
// ------------------------------------------------------------
function imWireInvoiceValidationUI() {
    if (!imNewInvoiceForm) return;

    const clearFor = (id, evt = 'input') => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener(evt, () => {
            el.classList.remove('im-invalid');
            const group = el.closest('.form-group');
            if (group) group.classList.remove('im-invalid');
        });
    };

    clearFor('im-inv-no', 'input');
    clearFor('im-inv-value', 'input');
    clearFor('im-invoice-date', 'change');
    clearFor('im-status', 'change');
    clearFor('im-details', 'input');
    clearFor('im-amount-paid', 'input');
    clearFor('im-release-date', 'change');
    clearFor('im-inv-name', 'input');
    clearFor('im-srv-name', 'input');
    clearFor('im-report-name', 'input');
    clearFor('im-note', 'input');

    if (imAttentionSelect) {
        imAttentionSelect.addEventListener('change', () => {
            if (imAttentionGroup) imAttentionGroup.classList.remove('im-invalid');
        });
    }
}


// ------------------------------------------------------------
// Batch Entry status/group-specific Attention routing helpers
// Version 11.4.5
// ------------------------------------------------------------
function imBatchNormalizeText(value) {
    return String(value == null ? '' : value).replace(/\u00A0/g, ' ').trim().replace(/\s+/g, ' ');
}
function imBatchNormalizeKey(value) { return imBatchNormalizeText(value).toLowerCase(); }
// 15.0.0: Batch Entry follows the Invoice Entry rule. Before, Batch Entry kept a
// person only for For SRV, IPC Application, Report, In Process and CEO Approval and
// cleared it for every other status (For Approval, For IPC, For Inquiry, ...), so
// "Set All Attention To" and the row picker did nothing for those statuses.
// Now only the five final/reference statuses clear the person (Under Review,
// For Summary, With Accounts, Pending, Report Approved); On Hold keeps an
// optional person; every other status needs a person, as in Invoice Entry.
function imBatchShouldForceAttentionNoneForStatus(statusValue) {
    if (typeof imShouldForceAttentionNoneForStatus === 'function') return imShouldForceAttentionNoneForStatus(statusValue);
    return ['under review', 'for summary', 'with accounts', 'pending', 'report approved'].includes(imBatchNormalizeKey(statusValue));
}
function imBatchStatusRequiresAttention(statusValue) {
    const st = imBatchNormalizeKey(statusValue);
    if (!st || st === 'on hold') return false;
    return !imBatchShouldForceAttentionNoneForStatus(statusValue);
}
function imBatchNormalizeGroup(value) { return imBatchNormalizeText(value) || 'Normal'; }
function imBatchIsNormalGroup(value) {
    const group = imBatchNormalizeKey(imBatchNormalizeGroup(value));
    return !group || group === 'normal';
}
function imBatchIsLogisticGroup(value) {
    const group = imBatchNormalizeKey(imBatchNormalizeGroup(value));
    return group === 'logistic' || group === 'logistics' || group.includes('logistic');
}
function imBatchFallbackAttentionName() {
    return (typeof resolveVacationAssignee === 'function') ? (resolveVacationAssignee('Irwin') || 'Irwin') : 'Irwin';
}
function imBatchFindLogisticAttentionName() {
    const logisticUser = imBatchApproverUsers().find(user => imBatchPositionMatches(user.position, 'logistic'));
    if (logisticUser && logisticUser.name) {
        return (typeof resolveVacationAssignee === 'function')
            ? resolveVacationAssignee(logisticUser.name)
            : logisticUser.name;
    }
    return imBatchFallbackAttentionName();
}
function imBatchSiteToken(value) {
    const raw = imBatchNormalizeText(value);
    if (!raw) return '';
    const m = raw.match(/\d+/);
    return m ? m[0].toLowerCase() : raw.split(/[\s\-\/]+/)[0].toLowerCase();
}
function imBatchSiteMatches(userSite, targetSite) {
    const targetToken = imBatchSiteToken(targetSite);
    if (!targetToken) return false;
    const parts = String(userSite || '').split(',').map(s => imBatchNormalizeText(s)).filter(Boolean);
    for (const part of parts) {
        const userToken = imBatchSiteToken(part);
        if (userToken && userToken === targetToken) return true;
        const u = part.toLowerCase();
        const t = imBatchNormalizeText(targetSite).toLowerCase();
        if (u && t && (u.includes(t) || t.includes(u))) return true;
    }
    return false;
}
async function imBatchEnsureApproverData() {
    if (!allApproverData || Object.keys(allApproverData || {}).length === 0) {
        try { if (typeof ensureApproverDataCached === 'function') await ensureApproverDataCached(true); } catch (_) {}
    }
    if (!allApproverData || Object.keys(allApproverData || {}).length === 0) {
        try {
            const snap = await db.ref('approvers').once('value');
            allApproverData = snap.val() || allApproverData || {};
        } catch (e) { console.warn('Batch Entry attention routing could not load approvers.', e); }
    }
    return allApproverData || {};
}
function imBatchApproverUsers() {
    return Object.values(allApproverData || {}).map((approver) => {
        const name = imBatchNormalizeText(approver && (approver.Name || approver.Username || approver.FullName));
        if (!name) return null;
        const position = imBatchNormalizeText(approver && approver.Position);
        const site = imBatchNormalizeText(approver && approver.Site);
        return { name, value: name, label: `${name}${position ? ' - ' + position : ''}${site ? ' - ' + site : ''}`, position, site };
    }).filter(Boolean);
}
function imBatchPositionMatches(position, role) {
    const pos = imBatchNormalizeKey(position);
    const compact = pos.replace(/[.\s_\-\/]+/g, '');
    const r = imBatchNormalizeKey(role);
    if (r === 'site dc') return pos.includes('site') && (pos.includes('dc') || compact.includes('sitedc'));
    if (r === 'logistic') return pos.includes('logistic') || pos.includes('logistics');
    if (r === 'accounts' || r === 'account') return pos.includes('account');
    if (r === 'ceo') return pos.includes('ceo') || pos.includes('chief executive');
    if (r === 'coo') return pos.includes('coo') || pos.includes('chief operating');
    if (r === 'qs' || r === 'senior qs') {
        const hasQS = compact === 'qs' || compact.includes('qs') || pos.includes('quantity surveyor') || /(^|[^a-z])q\.?\s*s\.?([^a-z]|$)/i.test(position || '');
        return r === 'senior qs'
            ? hasQS && (pos.includes('senior') || pos.includes('sr'))
            : hasQS;
    }
    return pos.includes(r);
}
function imBatchFindPersonByNameOrPosition(nameNeedle, positionNeedle, fallbackName) {
    const users = imBatchApproverUsers();
    const nameKey = imBatchNormalizeKey(nameNeedle);
    const posKey = imBatchNormalizeKey(positionNeedle);
    if (nameKey) {
        const exact = users.find(u => imBatchNormalizeKey(u.name) === nameKey);
        if (exact) return (typeof resolveVacationAssignee === 'function') ? resolveVacationAssignee(exact.name) : exact.name;
        const contains = users.find(u => imBatchNormalizeKey(u.name).includes(nameKey));
        if (contains) return (typeof resolveVacationAssignee === 'function') ? resolveVacationAssignee(contains.name) : contains.name;
    }
    if (posKey) {
        const byPos = users.find(u => imBatchPositionMatches(u.position, posKey));
        if (byPos) return (typeof resolveVacationAssignee === 'function') ? resolveVacationAssignee(byPos.name) : byPos.name;
    }
    return fallbackName || '';
}
function imBatchFixedAttentionForStatus(statusValue) {
    const st = imBatchNormalizeKey(statusValue);
    const fallback = imBatchFallbackAttentionName();
    if (st === 'report') return imBatchFindPersonByNameOrPosition('gio', '', '') || fallback;
    if (st === 'ceo approval') {
        // p810 (martin): "CEO approver: Me (test)" switch = CEO Approval goes to the Super Admin so he can try the MD's approval first
        if (window.ibaCeoTest && window.ibaCeoTest.on()) return imBatchFindPersonByNameOrPosition((typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) || 'irwin', '', '') || fallback;
        return imBatchFindPersonByNameOrPosition('hamad', '', '') || fallback;
    }
    if (st === 'in process' || st === 'coo approval') return imBatchFindPersonByNameOrPosition('', 'coo', '') || fallback; // p698
    return '';
}
// 15.0.0 patch 29: For SRV with several people at the site -> pick by rank
// Site DC, then Storekeeper, then Camp Boss, then Logistic. Only when two
// people share the top rank (e.g. two Site DCs) the user still chooses.
function imSrvRoleRank(position) {
    if (imBatchPositionMatches(position, 'site dc')) return 0;
    if (imBatchPositionMatches(position, 'storekeeper') || imBatchPositionMatches(position, 'store keeper')) return 1;
    if (imBatchPositionMatches(position, 'camp boss')) return 2;
    if (imBatchPositionMatches(position, 'logistic')) return 3;
    return 4;
}
function imSrvBestCandidate(candidates) {
    const real = (candidates || []).filter((c) => c && c.name && String(c.name).trim() && !c.isFallback);
    if (!real.length) {
        const fb = (candidates || []).filter((c) => c && c.name && c.isFallback);
        return fb.length === 1 ? fb[0].name : '';
    }
    const names = new Set(real.map((c) => imBatchNormalizeKey(c.name)));
    if (names.size === 1) return real[0].name;
    const top = Math.min.apply(null, real.map((c) => imSrvRoleRank(c.position)));
    const best = real.filter((c) => imSrvRoleRank(c.position) === top);
    const bestNames = new Set(best.map((c) => imBatchNormalizeKey(c.name)));
    return bestNames.size === 1 ? best[0].name : '';
}
async function imBatchGetAttentionCandidatesForSRV(siteCode, groupValue) {
    // 15.0.0 patch 19: For SRV routing by invoice group (Invoice Entry and
    // Batch Entry share this):
    //   Logistic group -> the Logistic person at that site; if none there,
    //                     any Logistic person; if none at all, the site's
    //                     Site DC / Storekeeper / Camp Boss.
    //   Normal (any other group) -> the Site DC / Storekeeper / Camp Boss at
    //                     that site; only when the site has none of them, the
    //                     Logistic person attached to that site.
    //   Nobody -> Irwin (fallback), as before.
    await imBatchEnsureApproverData();
    const group = imBatchNormalizeGroup(groupValue);
    const allCandidates = getSiteMatchedAttentionCandidatesForSRV(siteCode, group);
    const isLog = (c) => imBatchPositionMatches(c.position, 'logistic');
    const siteLogistic = allCandidates.filter(isLog);
    const siteTeam = allCandidates.filter((c) => !isLog(c));
    const tag = (list) => list.map((c) => Object.assign({}, c, { group, site: siteCode }))
        .sort((a, b) => imSrvRoleRank(a.position) - imSrvRoleRank(b.position)); // patch 29: Site DC first
    if (imBatchIsLogisticGroup(group)) {
        if (siteLogistic.length) return tag(siteLogistic);
        const anyLogistic = [];
        const seen = new Set();
        imBatchApproverUsers().forEach((u) => {
            if (!u || !u.name || !imBatchPositionMatches(u.position, 'logistic') || seen.has(u.name)) return;
            seen.add(u.name);
            const name = (typeof resolveVacationAssignee === 'function') ? (resolveVacationAssignee(u.name) || u.name) : u.name;
            anyLogistic.push({ name, position: u.position });
        });
        if (anyLogistic.length) return tag(anyLogistic);
        if (siteTeam.length) return tag(siteTeam);
    } else {
        if (siteTeam.length) return tag(siteTeam);
        if (siteLogistic.length) return tag(siteLogistic);
    }
    return [{ name: imBatchFallbackAttentionName(), position: 'Fallback', group, role: 'fallback', site: siteCode, isFallback: true }];
}
async function populateBatchAttentionDropdownForRow(choicesInstance, statusValue, siteCode, groupValue, allowOverrideSearch = true) {
    if (!choicesInstance) return;
    const st = imBatchNormalizeKey(statusValue);
    const baseOptions = [
        { value: '', label: 'Select Attention', disabled: true, selected: true },
        { value: 'None', label: 'None (Clear Selection)' }
    ];
    if (imBatchShouldForceAttentionNoneForStatus(statusValue)) {
        if (typeof imClearAttentionToNone === 'function') imClearAttentionToNone(choicesInstance);
        return;
    }
    await imBatchEnsureApproverData();
    let choices = [];
    if (st === 'for srv') {
        const candidates = await imBatchGetAttentionCandidatesForSRV(siteCode, groupValue);
        choices = candidates.map(c => ({ value: c.name, label: `${c.name}${c.position ? ' - ' + c.position : ''}${c.isFallback ? ' (Fallback)' : ''}` }));
    } else if (st === 'ipc application') {
        // Match WorkDesk IPC Application: show every QS/Senior QS regardless of site.
        const seen = new Set();
        choices = imBatchApproverUsers()
            .filter(user => imBatchPositionMatches(user.position, 'qs'))
            .map(user => {
                const name = (typeof resolveVacationAssignee === 'function')
                    ? (resolveVacationAssignee(user.name) || user.name)
                    : user.name;
                return { name, position: user.position };
            })
            .filter(user => {
                const key = imBatchNormalizeKey(user.name);
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .map(user => ({ value: user.name, label: `${user.name}${user.position ? ' - ' + user.position : ''}` }));
    } else {
        const target = imBatchFixedAttentionForStatus(statusValue);
        if (target) choices = [{ value: target, label: target }];
        else if (typeof populateAttentionDropdown === 'function') {
            // 15.0.0: any other status (For Approval, For IPC, For Inquiry, ...) gets
            // the same people list as Invoice Entry.
            await populateAttentionDropdown(choicesInstance, statusValue, siteCode, allowOverrideSearch);
            return;
        }
    }

    // 11.4.5: keep automatic options, but also allow manual override.
    // This makes the Attention picker usable when the user intentionally assigns
    // a different responsible person before saving.
    if (allowOverrideSearch) {
        const existing = new Set(choices.map(c => imBatchNormalizeKey(c.value)));
        const manualChoices = imBatchApproverUsers()
            .filter(u => u && u.name && !existing.has(imBatchNormalizeKey(u.name)))
            .map(u => ({ value: u.name, label: `Manual: ${u.label}` }));
        choices = [...choices, ...manualChoices];
    }

    try { if (typeof choicesInstance.clearStore === 'function') choicesInstance.clearStore(); else if (typeof choicesInstance.clearChoices === 'function') choicesInstance.clearChoices(); } catch (_) {}
    choicesInstance.setChoices([...baseOptions, ...choices], 'value', 'label', true);
}
async function imBatchResolveAttentionForSave(statusValue, siteCode, groupValue, currentAttention, row) {
    const st = imBatchNormalizeKey(statusValue);
    let attn = imBatchNormalizeText(currentAttention);
    if (attn === 'None') attn = '';
    if (imBatchShouldForceAttentionNoneForStatus(statusValue)) return '';
    await imBatchEnsureApproverData();
    if (st === 'report' || st === 'ceo approval' || st === 'in process' || st === 'coo approval') return attn || imBatchFixedAttentionForStatus(statusValue) || '';
    if (st === 'for srv') {
        if (attn) return attn;
        const candidates = await imBatchGetAttentionCandidatesForSRV(siteCode, groupValue);
        if (candidates.length === 1) return candidates[0].name || '';
        const best = imSrvBestCandidate(candidates);
        if (best) return best;
        const po = row && row.dataset ? (row.dataset.po || '') : '';
        throw new Error(`Please select Attention for PO ${po || ''} / For SRV. Two or more people with the same position are at this site.`);
    }
    if (st === 'ipc application') {
        if (attn) return attn;
        const po = row && row.dataset ? (row.dataset.po || '') : '';
        throw new Error(`Please select a QS/Senior QS Attention for PO ${po || ''} / IPC Application.`);
    }
    if (st === 'on hold') return attn;
    // 15.0.0: every other status keeps the chosen person and needs one (Invoice Entry rule)
    if (attn) return attn;
    const po = row && row.dataset ? (row.dataset.po || '') : '';
    throw new Error(`Please select Attention for PO ${po || ''} / ${imBatchNormalizeText(statusValue)}. Use "Set All Attention To" or the row's Attention button.`);
}

// ------------------------------------------------------------
// populateAttentionDropdown
// ------------------------------------------------------------
async function populateAttentionDropdown(choicesInstance, filterStatus = null, filterSite = null, allowOverrideSearch = false) {
    try {
        if (!choicesInstance) return;

        // 11.1.5: No-attention statuses should not fetch/prepare approver choices.
        if (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(filterStatus)) {
            imClearAttentionToNone(choicesInstance);
            return;
        }

        // 1. Fetch Data (if missing)
        if (!allApproverData) {
            const snapshot = await db.ref('approvers').once('value');
            allApproverData = snapshot.val();
        }
        const approvers = allApproverData;

        if (approvers) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            // --- A. DEFINE RULES ---
            let validPositions = null;
            let checkSite = false;

            if (filterStatus) {
                const statusKey = (filterStatus || '').toString().trim();
                switch (statusKey) {
                    case 'For SRV':
                        // 12.7.0: unified SRV positions; site match is mandatory.
                        validPositions = ['Storekeeper', 'Site DC', 'Camp Boss', 'Logistic'];
                        checkSite = true;
                        break;
                    case 'No Need SRV':
                        validPositions = null;
                        checkSite = false;
                        break;
                        
                    case 'IPC Application':
                        // 10.2.3: WorkDesk IPC Application must show the FULL QS/Senior QS list.
                        // Reception may not know the QS name and should not be limited by selected site.
                        validPositions = ['QS', 'Senior QS'];
                        checkSite = false;
                        break;

                    case 'For IPC':
                        // Invoice Management legacy For IPC routing can remain site-matched.
                        validPositions = ['QS', 'Senior QS'];
                        checkSite = true; // Match User Site with PO Site
                        break;
                    
                    // For Approval and any other status should show ALL (no auto-filter)
                    case 'For Approval':
                        validPositions = null;
                        break;
                        
                    case 'CEO Approval':
                        validPositions = ['CEO'];
                        break;

                    case 'In Process':
                        // 11.2.4: In Process should suggest COO first/only.
                        validPositions = ['COO'];
                        break;
                        
                    case 'Report':
                        // Report should suggest Accounts users (GIO first)
                        validPositions = ['Accounts', 'Account'];
                        break;
                        
                    default:
                        validPositions = null; // Everyone suggested
                        break;
                }
            }

            const isReportStatus = (String(filterStatus || '').trim().toLowerCase() === 'report');

            // --- B. PROCESS ALL USERS (Background Data) ---
            const allProcessedUsers = Object.values(approvers).map(approver => {
                if (!approver.Name) return null;

                const position = (approver.Position || '').trim();
                const userSite = (approver.Site || '').trim();

                // Vacation Logic
                const isOnVacation = approver.Vacation === true || approver.Vacation === "Yes";
                let isVacationActive = false;
                if (isOnVacation) {
                    if (!approver.DateReturn) {
                        isVacationActive = true;
                    } else {
                        try {
                            const returnDate = new Date(approver.DateReturn + 'T00:00:00Z');
                            if (!isNaN(returnDate) && returnDate >= today) isVacationActive = true;
                        } catch (e) {}
                    }
                }

                const name = approver.Name || 'No-Name';
                const siteLabel = approver.Site || 'No-Site';
                const newLabel = `${name} - ${position} - ${siteLabel}`;
                const displayLabel = isVacationActive ? `${newLabel} (On Vacation)` : newLabel;

                return {
                    value: approver.Name,
                    label: displayLabel,
                    position: position,
                    site: userSite,
                    customProperties: {
                        onVacation: isVacationActive,
                        returnDate: (approver.DateReturn ? formatYYYYMMDD(String(approver.DateReturn)).toUpperCase() : 'N/A'),
                        replacement: {
                            name: approver.ReplacementName || 'N/A',
                            contact: approver.ReplacementContact || 'N/A',
                            email: approver.ReplacementEmail || 'N/A'
                        }
                    }
                };
            }).filter(Boolean);

            // --- C. CREATE SUGGESTED LIST (Default View) ---
            const suggestedList = allProcessedUsers.filter(user => {
                const _nameUpper = String(user.value || '').trim().toUpperCase();
                if (isReportStatus && _nameUpper === 'GIO') return true;
                if (!validPositions) return true; 

                // Check Position
                const userPos = (user.position || '').toLowerCase();
                const isPosMatch = validPositions.some(role => {
                    const r = (role || '').toLowerCase();
                    const compactPos = userPos.replace(/[.\s_\-\/]+/g, '');
                    const hasQS = (compactPos === 'qs') || compactPos.includes('qs') || userPos.includes('quantity surveyor') || /(^|[^a-z])q\.?\s*s\.?([^a-z]|$)/i.test(user.position || '');

                    if (r === 'admin') return userPos.includes('admin');
                    if (r === 'accounts' || r === 'account') return userPos.includes('account');
                    if (r === 'coo') return userPos.includes('coo') || userPos.includes('chief operating');
                    if (r === 'camp boss') return userPos.includes('camp') && userPos.includes('boss');
                    if (r === 'site dc') return userPos.includes('site') && userPos.includes('dc');

                    // 10.2.2: IPC Application should show all QS/Senior QS users from approvers.
                    // Firebase Position values are not always exactly "QS" or "Senior QS".
                    // Accept common variants such as "Site QS", "Sr. QS", "Senior Q.S",
                    // "Quantity Surveyor", and "Senior Quantity Surveyor".
                    if (r === 'qs') return hasQS;
                    if (r === 'senior qs') return hasQS && (userPos.includes('senior') || userPos.includes('sr'));

                    return userPos === r;
                });
                if (!isPosMatch) return false;

                // Check Site (For SRV & IPC)
                if (checkSite && filterSite) {
            // Match site by ID token (supports values like "181", "181 - Camp", etc.)
            const _siteId = (s) => String(s || '').trim().split(' ')[0].toLowerCase();
            const _siteMatch = (userSite, targetSite) => {
                const u = String(userSite || '').trim();
                const t = String(targetSite || '').trim();
                if (!u || !t) return false;
                const uId = _siteId(u);
                const tId = _siteId(t);
                if (uId && tId && uId === tId) return true;
                // Fallback: substring match either direction
                return u.toLowerCase().includes(t.toLowerCase()) || t.toLowerCase().includes(u.toLowerCase());
            };
            if (!_siteMatch(user.site, filterSite)) return false;
        }
                return true;
            });

            // Sort lists
            suggestedList.sort((a, b) => {
                const aIsGIO = String(a.value || '').trim().toUpperCase() === 'GIO';
                const bIsGIO = String(b.value || '').trim().toUpperCase() === 'GIO';
                if (isReportStatus) {
                    if (aIsGIO && !bIsGIO) return -1;
                    if (!aIsGIO && bIsGIO) return 1;
                }
                return a.label.localeCompare(b.label);
            });
            allProcessedUsers.sort((a, b) => a.label.localeCompare(b.label));

            // Base Options
            const baseOptions = [
                { value: '', label: 'Select Attention', disabled: true, selected: true },
                { value: 'None', label: 'None (Clear Selection)' },
                { value: 'All', label: 'All (Send to Records)' }
            ];

            // --- D. INITIAL RENDER ---
            // Keep current selection visible even if it is outside the suggested list (override use-case)
            let selectedExtras = [];
            try {
                let selected = (typeof choicesInstance.getValue === 'function') ? choicesInstance.getValue(true) : null;
                if (selected && !Array.isArray(selected)) selected = [selected];
                if (Array.isArray(selected)) {
                    const suggestedValues = new Set(suggestedList.map(u => u.value));
                    const added = new Set();
                    selected.map(v => (v || '').toString().trim()).filter(v => v && v !== 'All' && v !== 'None').forEach(val => {
                        if (suggestedValues.has(val) || added.has(val)) return;
                        const found = allProcessedUsers.find(u => u.value === val);
                        if (found) {
                            selectedExtras.push({ value: found.value, label: found.label });
                        } else {
                            selectedExtras.push({ value: val, label: val });
                        }
                        added.add(val);
                    });
                }
            } catch (e) {}

            const initialChoices = [...baseOptions, ...selectedExtras, ...suggestedList];
            try {
                if (typeof choicesInstance.clearStore === 'function') {
                    choicesInstance.clearStore();
                } else {
                    choicesInstance.clearChoices();
                }
            } catch (_) {
                try { choicesInstance.clearChoices(); } catch (__) {}
            }
            choicesInstance.setChoices(initialChoices, 'value', 'label', true);

            // --- E. OVERRIDE SEARCH (Batch Entry Use-Case) ---
            // By default we keep Choices' own search behavior (search within the current suggested list).
            // When allowOverrideSearch = true, typing will search across ALL approvers (even if they don't match the auto-filter),
            // so you can select a temporary replacement without editing approver-site mappings.
            if (allowOverrideSearch && choicesInstance.passedElement && choicesInstance.passedElement.element) {
                const element = choicesInstance.passedElement.element;
                const outerEl = (choicesInstance.containerOuter && choicesInstance.containerOuter.element) ? choicesInstance.containerOuter.element : null;
                const _safeAddEvt = (t, evt, fn) => { try { if (t && typeof t.addEventListener === 'function') t.addEventListener(evt, fn); } catch (e) {} };
                const _safeRmEvt  = (t, evt, fn) => { try { if (t && typeof t.removeEventListener === 'function' && fn) t.removeEventListener(evt, fn); } catch (e) {} };


                // Helper: apply query safely without spamming re-renders
                const applySmartQuery = (rawQuery) => {
                    const query = (rawQuery || '').toString().toLowerCase().trim();
                    if (query === element._lastSmartQuery) return;
                    element._lastSmartQuery = query;

                    if (query.length > 0) {
                        const matches = allProcessedUsers.filter(u => (u.label || '').toLowerCase().includes(query));
                        // Keep base options + matches (full override search)
                        choicesInstance.setChoices([...baseOptions, ...matches], 'value', 'label', true);
                    } else {
                        // Reset to the default suggested list (plus any selected extras)
                        choicesInstance.setChoices(initialChoices, 'value', 'label', true);
                    }
                };

                // Cleanup any old listeners (avoid duplicates on repeated calls)
                _safeRmEvt(element,  'search',       element._smartSearchHandler);
                _safeRmEvt(outerEl,  'search',       element._smartSearchHandler);
                _safeRmEvt(element,  'hideDropdown', element._smartHideHandler);
                _safeRmEvt(outerEl,  'hideDropdown', element._smartHideHandler);
                _safeRmEvt(element,  'showDropdown', element._smartShowHandler);
                _safeRmEvt(outerEl,  'showDropdown', element._smartShowHandler);
if (element._smartSearchInputEl && element._smartSearchInputHandler) {
                    try { element._smartSearchInputEl.removeEventListener('input', element._smartSearchInputHandler); } catch (e) {}
                }

                // 1) Choices 'search' event (when supported)
                element._smartSearchHandler = function (event) {
                    const q = (event && event.detail && typeof event.detail.value !== 'undefined') ? event.detail.value : '';
                    applySmartQuery(q);
                };
                _safeAddEvt(element, 'search', element._smartSearchHandler);
                _safeAddEvt(outerEl, 'search', element._smartSearchHandler);

                // 2) Direct input listener (more reliable across versions)
                element._smartSearchInputHandler = function (e) {
                    const q = e && e.target ? e.target.value : '';
                    applySmartQuery(q);
                };

                const attachInputListener = () => {
                    try {
                        const outer = choicesInstance.containerOuter && choicesInstance.containerOuter.element;
                        if (!outer) return;
                        const inputEl = outer.querySelector('input.choices__input--cloned, input.choices__input');
                        if (!inputEl) return;
                        if (element._smartSearchInputEl && element._smartSearchInputHandler) {
                            try { element._smartSearchInputEl.removeEventListener('input', element._smartSearchInputHandler); } catch (e) {}
                        }
                        element._smartSearchInputEl = inputEl;
                        inputEl.addEventListener('input', element._smartSearchInputHandler);
                    } catch (e) {}
                };

                // Attach now + whenever dropdown opens
                element._smartShowHandler = function () { attachInputListener(); };
                _safeAddEvt(element, 'showDropdown', element._smartShowHandler);
                _safeAddEvt(outerEl, 'showDropdown', element._smartShowHandler);
                attachInputListener();

                // Reset list when dropdown closes (keeps system "default strict suggestions" next time)
                element._smartHideHandler = function () {
                    // Clear the search box if we can find it
                    try {
                        if (element._smartSearchInputEl) element._smartSearchInputEl.value = '';
                    } catch (e) {}
                    element._lastSmartQuery = '';
                    applySmartQuery('');
                };
                _safeAddEvt(element, 'hideDropdown', element._smartHideHandler);
                _safeAddEvt(outerEl, 'hideDropdown', element._smartHideHandler);
            }

        } else {
            choicesInstance.setChoices([{ value: '', label: 'No approvers found', disabled: true }]);
        }
    } catch (error) {
        console.error("Error populating attention:", error);
    }
}
