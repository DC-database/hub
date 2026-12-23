// js/app-batch-entry-ui.js
// Version 11.4.9 — Latest-used Summary Note suggestions and existing Batch Entry behavior.
// Cleanup only: public function names preserved; save/write logic remains in app.js.

function updateBatchRowAttentionButton(row) {
    if (!row) return;
    const btn = row.querySelector('.batch-attention-btn');
    if (!btn) return;

    let val = '';
    try {
        if (row.choicesInstance && typeof row.choicesInstance.getValue === 'function') {
            val = row.choicesInstance.getValue(true) || '';
        } else {
            const sel = row.querySelector('select[name="attention"]');
            val = sel ? (sel.value || '') : '';
        }
    } catch (e) {
        val = '';
    }

    const label = (!val ? 'Select Attention' : (val === 'None' ? 'None (Clear)' : val));
    btn.textContent = label;
    btn.title = (!val ? 'Select Attention' : val);
}


function setBatchRowAttentionValue(row, value, label = null) {
    if (!row) return;
    const val = (value || '').trim();
    const displayLabel = label || val;

    if (row.choicesInstance) {
        try {
            if (typeof row.choicesInstance.removeActiveItems === 'function') row.choicesInstance.removeActiveItems();
            if (!val) {
                if (typeof row.choicesInstance.setValue === 'function') row.choicesInstance.setValue([]);
            } else {
                if (typeof row.choicesInstance.setChoices === 'function') {
                    row.choicesInstance.setChoices([{ value: val, label: displayLabel }], 'value', 'label', false);
                }
                if (typeof row.choicesInstance.setValue === 'function') {
                    row.choicesInstance.setValue([val]);
                } else if (typeof row.choicesInstance.setChoiceByValue === 'function') {
                    row.choicesInstance.setChoiceByValue(val);
                }
            }
        } catch (e) {
            console.warn('Failed to set row attention via Choices, falling back to select.', e);
            const sel = row.querySelector('select[name="attention"]');
            if (sel) sel.value = val;
        }
    } else {
        const sel = row.querySelector('select[name="attention"]');
        if (sel) sel.value = val;
    }
    updateBatchRowAttentionButton(row);
}


// 15.0.0 patch 9: the row's Attention opens the same type-to-search list as
// Invoice Entry, right under the button: the people suggested for the row's
// status and site first, then everyone else (manual choice). Before, the
// popup's search box stayed closed, so typing showed nothing.
async function imBatchSuggestedAttention(status, site, group) {
    const got = [];
    const rec = {
        setChoices(list) { (list || []).forEach(c => got.push(c)); },
        clearStore() { got.length = 0; }, clearChoices() { got.length = 0; },
        removeActiveItems() {}, setChoiceByValue() {}, setValue() {}, getValue() { return ''; }
    };
    try {
        if (typeof populateBatchAttentionDropdownForRow === 'function') await populateBatchAttentionDropdownForRow(rec, status, site, group, false);
        else if (typeof populateAttentionDropdown === 'function') await populateAttentionDropdown(rec, status, site, false);
    } catch (e) { console.warn('Batch Attention suggestions failed', e); }
    const seen = new Set();
    return got.filter(c => c && c.value && c.value !== 'None' && !c.disabled && !/^manual:/i.test(String(c.label || '')))
        .filter(c => { const k = String(c.value).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
        .map(c => ({ value: String(c.value), label: String(c.label || c.value) }));
}

async function openBatchAttentionPicker(row) {
    const picker = window.ibaAttentionPicker;
    const anchor = row ? row.querySelector('.batch-attention-btn') : null;
    if (picker && typeof picker.openFor === 'function' && anchor) {
        // the button has two click handlers (its own and the batch list's):
        // one click must open the list once, a later click closes it
        if (row.__attnBusy) return;
        if (picker.isOpenFor && picker.isOpenFor(anchor)) {
            if (Date.now() - (row.__attnOpenedAt || 0) > 400) picker.closeMenu(true);
            return;
        }
        row.__attnBusy = true;
        setTimeout(() => { row.__attnBusy = false; }, 400);
        const statusEl = row.querySelector('select[name="status"]');
        const globalStatus = (typeof imBatchGlobalStatus !== 'undefined' && imBatchGlobalStatus) ? String(imBatchGlobalStatus.value || '').trim() : '';
        const status = (statusEl ? statusEl.value : '') || globalStatus;
        const site = row.dataset.site || null;
        const group = (row.dataset && (row.dataset.group || row.dataset.invoiceGroup)) || 'Normal';
        const noneOnly = (typeof imBatchShouldForceAttentionNoneForStatus === 'function')
            ? imBatchShouldForceAttentionNoneForStatus(status)
            : (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(status));
        if (noneOnly) { setBatchRowAttentionValue(row, 'None', 'None (Clear Selection)'); return; }
        let current = '';
        try { current = row.choicesInstance ? (row.choicesInstance.getValue(true) || '') : ''; } catch (_) {}
        const suggested = await imBatchSuggestedAttention(status, site, group);
        row.__attnOpenedAt = Date.now();
        picker.openFor(anchor, {
            suggested, current, status,
            onPick(value, label) {
                setBatchRowAttentionValue(row, value, value);
                try { row.classList.remove('im-invalid'); } catch (_) {}
            }
        });
        return;
    }
    if (!imAttentionPickerModal || !imAttentionPickerSelect) return;
    imAttentionPickerActiveRow = row;

    if (!imAttentionPickerChoices) {
        imAttentionPickerChoices = new Choices(imAttentionPickerSelect, {
            searchEnabled: true, shouldSort: false, itemSelectText: '', removeItemButton: true
        });
    }

    try {
        if (typeof imAttentionPickerChoices.removeActiveItems === 'function') imAttentionPickerChoices.removeActiveItems();
        if (typeof imAttentionPickerChoices.setValue === 'function') imAttentionPickerChoices.setValue([]);
    } catch (e) {}

    const statusEl = row ? row.querySelector('select[name="status"]') : null;
    const status = statusEl ? statusEl.value : null;
    const site = row ? (row.dataset.site || null) : null;
    const group = row && row.dataset ? (row.dataset.group || row.dataset.invoiceGroup || 'Normal') : 'Normal';
    const batchNoAttention = (typeof imBatchShouldForceAttentionNoneForStatus === 'function')
        ? imBatchShouldForceAttentionNoneForStatus(status)
        : (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(status));
    if (batchNoAttention) {
        if (typeof setBatchRowAttentionValue === 'function') setBatchRowAttentionValue(row, 'None', 'None (Clear Selection)');
        return;
    }
    if (typeof populateBatchAttentionDropdownForRow === 'function') {
        await populateBatchAttentionDropdownForRow(imAttentionPickerChoices, status, site, group, true);
    } else {
        await populateAttentionDropdown(imAttentionPickerChoices, status, site, true);
    }

    let currentVal = '';
    try {
        if (row && row.choicesInstance && typeof row.choicesInstance.getValue === 'function') {
            currentVal = row.choicesInstance.getValue(true) || '';
        } else {
            const sel = row ? row.querySelector('select[name="attention"]') : null;
            currentVal = sel ? (sel.value || '') : '';
        }
    } catch (e) {}

    if (currentVal) {
        try { if (typeof imAttentionPickerChoices.setValue === 'function') imAttentionPickerChoices.setValue([currentVal]); } catch (e) {}
    }

    imAttentionPickerModal.classList.remove('hidden');
    setTimeout(() => {
        const input = imAttentionPickerModal.querySelector('.choices__input--cloned');
        if (input) input.focus();
    }, 50);
}


function closeBatchAttentionPicker() {
    if (!imAttentionPickerModal) return;
    imAttentionPickerModal.classList.add('hidden');
    imAttentionPickerActiveRow = null;
}


function updateBatchCount() {
    if (batchCountDisplay) {
        // UPDATED: Now targets the new Card Divs instead of table rows
        const cards = document.getElementById('im-batch-table-body').querySelectorAll('.batch-invoice-card');
        batchCountDisplay.textContent = `Total in Batch: ${cards.length}`;
    }
}


// --------------------------------------------------------------------------
// SECTION B: ROW / CARD GENERATION LOGIC
// --------------------------------------------------------------------------

// Generates a NEW Invoice Card

async function handleAddPOToBatch() {
    const batchPOInput = document.getElementById('im-batch-po-input');
    const poNumber = batchPOInput.value.trim().toUpperCase();
    if (!poNumber) {
        alert("Please enter a PO Number.");
        return;
    }

    sessionStorage.setItem('imBatchSearch', poNumber);
    sessionStorage.removeItem('imBatchNoteSearch');

    const batchTableBody = document.getElementById('im-batch-table-body');
    const existingRows = batchTableBody.querySelectorAll(`.batch-invoice-card[data-po="${poNumber}"]`);
    // 18.0.0 patch 25 (martin): one PO can get 2, 3 ... new invoices in the same batch.
    // Each new card takes the next number (INV-03, INV-04 ...); Save still checks Firebase and renumbers if needed.
    let newCardsOnPO = 0;
    existingRows.forEach(row => { if (!row.dataset.key) newCardsOnPO += 1; });
    if (newCardsOnPO && !confirm(`PO ${poNumber} already has ${newCardsOnPO} new invoice${newCardsOnPO > 1 ? 's' : ''} in this batch.\n\nAre you adding another new invoice on this PO?\n\nOK = add another new invoice\nCancel = no, it is the same one`)) return;

    try {
        // 10.4.2: Batch Entry uses lightweight CSV/GitHub PO data first,
        // then reads only invoice_entries/{PO} instead of the full invoice database.
        if (typeof ensureInvoicePOBaseDataFetched === 'function') {
            await ensureInvoicePOBaseDataFetched(false);
        } else if (!allPOData && typeof ensureInvoiceDataFetched === 'function') {
            await ensureInvoiceDataFetched(false);
        }
        if (typeof loadInvoiceFeatureFlags === 'function') {
            await loadInvoiceFeatureFlags(false);
        }

        let poData = (allPOData && allPOData[poNumber]) ? allPOData[poNumber] : null;

        if (!poData || Object.keys(poData).length === 0) {
            const canUseFirebasePO = (typeof isInvoiceFirebasePOFallbackEnabled === 'function')
                ? isInvoiceFirebasePOFallbackEnabled()
                : false;
            if (canUseFirebasePO) {
                const poSnap = await invoiceDb.ref(`purchase_orders/${poNumber}`).once('value');
                if (poSnap.exists()) {
                    poData = poSnap.val() || {};
                    if (!allPOData) allPOData = {};
                    allPOData[poNumber] = poData;
                }
            }
        }

        if (!poData || Object.keys(poData).length === 0) {
            // 10.7.4: Before showing not found, force one latest POVALUE2.csv refresh.
            try {
                if (typeof refreshPOVALUE2CsvNow === 'function') {
                    await refreshPOVALUE2CsvNow('batch-entry-not-found-retry');
                    poData = (allPOData && allPOData[poNumber]) ? allPOData[poNumber] : null;
                }
            } catch (refreshError) {
                console.warn('Latest POVALUE2.csv retry failed before Batch Entry not-found alert:', refreshError);
            }
        }

        // 17.0.5 p49: not in POVALUE2 -> PO file (progress-po) for this one PO;
        // Super Admin can add it there and carry on.
        if ((!poData || Object.keys(poData).length === 0) && window.ibaAddPo) {
            try { poData = await window.ibaAddPo.resolve(poNumber); } catch (addPoErr) { console.warn('PO file lookup failed:', addPoErr); }
        }

        if (!poData || Object.keys(poData).length === 0) {
            alert(`PO ${poNumber} was not found in the latest POVALUE2.csv${(typeof isInvoiceFirebasePOFallbackEnabled === 'function' && isInvoiceFirebasePOFallbackEnabled()) ? ' or Firebase manual POs' : ''}. Please check that the GitHub CSV upload is committed to main.`);
            return;
        }
        
        if (!allInvoiceData) allInvoiceData = {};
        if (!allInvoiceData[poNumber]) {
            const invSnap = await invoiceDb.ref(`invoice_entries/${poNumber}`).once('value');
            allInvoiceData[poNumber] = invSnap.val() || {};
            if (window.__invoiceEntriesFullLoaded !== true) window.__invoiceEntriesFullLoaded = false;
        }
        const invoiceData = allInvoiceData[poNumber];
        let maxInvIdNum = 0;
        if (invoiceData) {
            Object.values(invoiceData).forEach(inv => {
                if (inv.invEntryID) {
                    const idNum = parseInt(inv.invEntryID.replace('INV-', ''));
                    if (!isNaN(idNum) && idNum > maxInvIdNum) maxInvIdNum = idNum;
                }
            });
        }
        const nextInvId = `INV-${String(maxInvIdNum + 1 + newCardsOnPO).padStart(2, '0')}`;

        const site = normalizeNameText(poData['Project ID'] || poData['Project ID:'] || 'N/A');
        const vendor = normalizeNameText(poData['Supplier Name'] || poData['Supplier Name:'] || poData['Supplier'] || poData['Supplier:'] || 'N/A');
        const batchGroup = normalizeNameText(poData.Group || poData.group || poData.Category || poData.category || 'Normal') || 'Normal';
        
        const row = document.createElement('div');
        row.className = 'batch-invoice-card';
        row.setAttribute('data-po', poNumber);
        row.setAttribute('data-site', site);
        row.setAttribute('data-vendor', vendor);
        row.setAttribute('data-group', batchGroup);
        row.setAttribute('data-invoice-group', batchGroup);
        row.setAttribute('data-next-invid', nextInvId);

        row.innerHTML = `
            <div class="batch-card-header" style="background: linear-gradient(135deg, #14293f 0%, #16495a 52%, #0d7e85 100%) !important; border-bottom: 4px solid #feb088 !important; padding: 12px 15px !important; display: flex !important; flex-wrap: nowrap !important; gap: 15px !important; align-items: flex-end !important; overflow-x: auto !important; overflow-y: hidden !important;">
                
                <div title="PO Number" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; margin-bottom: 6px !important; flex: 0 0 auto !important;">
                    ${(typeof window.poCloseoutReadyDotHTML === 'function' && window.poCloseoutReadyDotHTML(poNumber)) ? `<div style="margin-bottom:4px;line-height:0;">${window.poCloseoutReadyDotHTML(poNumber)}</div>` : ''}
                    <div><i class="fa-solid fa-hashtag"></i> ${poNumber} <span style="color: #ffd5bf !important; font-size: 0.75rem !important;">(New · ${nextInvId})</span></div>
                </div>

                <div title="Site" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; margin-bottom: 6px !important; flex: 0 0 auto !important;">
                    <i class="fa-solid fa-location-dot"></i> ${site}
                </div>

                <div title="Vendor" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; flex: 0 1 180px !important; max-width: 250px !important; margin-bottom: 6px !important;">
                    <i class="fa-solid fa-building"></i> ${vendor}
                </div>

                <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                    <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; display: flex !important; justify-content: space-between !important; align-items: center !important; margin: 0 !important; white-space: nowrap !important; min-height: 22px !important;">
                        <span>Inv No.</span>
                        <span style="display: inline-flex !important; gap: 4px !important; align-items: center !important; flex: 0 0 auto !important;">
                            <button type="button" class="btn-quick-ipc" data-po="${poNumber}" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #0d7e85 !important; color: white !important; border: 1px solid rgba(255,255,255,.35) !important; border-radius: 4px !important; cursor: pointer !important;">IPC</button>
                            <button type="button" class="btn-quick-f" data-po="${poNumber}" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #ffffff !important; color: #0d7e85 !important; border: 1px solid #0d7e85 !important; border-radius: 4px !important; cursor: pointer !important;">F</button>
                            <button type="button" class="btn-quick-five" data-po="${poNumber}" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #feb088 !important; color: #14293f !important; border: 1px solid rgba(20,41,63,.2) !important; border-radius: 4px !important; cursor: pointer !important;">FIVE</button>
                        </span>
                    </label>
                    <input type="text" name="invNumber" class="batch-input" style="padding: 0 8px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; box-sizing: border-box !important; margin: 0 !important; height: 32px !important;">
                </div>

                <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important; position: relative !important;">
                    <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; margin: 0 !important; white-space: nowrap !important;">Attention</label>
                    <div style="position: absolute !important; width: 0 !important; height: 0 !important; overflow: hidden !important; visibility: hidden !important;">
                        <select name="attention" class="batch-input batch-attention-select"></select>
                    </div>
                    <button type="button" class="secondary-btn batch-attention-btn" title="Select Attention" style="width: 100% !important; height: 32px !important; padding: 0 8px !important; margin: 0 !important; color: #14293f !important; background: white !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; text-align: left !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; cursor: pointer !important; display: block !important;">Select Attention</button>
                </div>

                <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                    <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; margin: 0 !important; white-space: nowrap !important; min-height: 22px !important;">
                        <span>Status</span>
                        <span style="display: inline-flex !important; gap: 4px !important; align-items: center !important; flex: 0 0 auto !important;">
                            <button type="button" class="btn-quick-status-report" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #ffffff !important; color: #0d7e85 !important; border: 1px solid #ffffff !important; border-radius: 4px !important; cursor: pointer !important;">REPORT</button>
                            <button type="button" class="btn-quick-status-srv" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #feb088 !important; color: #14293f !important; border: 1px solid #feb088 !important; border-radius: 4px !important; cursor: pointer !important;">FOR SRV</button>
                            <button type="button" class="btn-quick-status-app" title="For Approval">APP</button>
                            <button type="button" class="btn-quick-status-sum" title="For Summary + note: vendor (16 letters) and today's date" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #6B4F9A !important; color: #ffffff !important; border: 1px solid #6B4F9A !important; border-radius: 4px !important; cursor: pointer !important;">SUM</button>
                        </span>
                    </label>
                    <select name="status" class="batch-input" style="padding: 0 6px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; margin: 0 !important; height: 32px !important; font-size: 0.85rem !important; cursor: pointer !important;">
                        <option value="For SRV">For SRV</option><option value="SRV Done">SRV Done</option>
                        <option value="No Need SRV">No Need SRV</option>
                        <option value="Pending">Pending</option>
                        <option value="For IPC">For IPC</option>
                        <option value="IPC Application">IPC Application</option>
                        <option value="Under Review">Under Review</option>
                        <option value="In Process">In Process</option>
                        <option value="For Summary">For Summary</option>
                <option value="Retention">Retention</option>
                        <option value="COO Approval">COO Approval</option>
                        <option value="CEO Approval">CEO Approval</option>
                        <option value="Report">Report</option>
                        <option value="Report Approval">Report Approval</option>
                        <option value="Report Approved">Report Approved</option>
                        <option value="With Accounts">With Accounts</option>
                    </select>
                </div>

                <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                    <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; margin: 0 !important; white-space: nowrap !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important;"><span>Summary note</span><button type="button" class="iba-bt-rmk" title="Remark for this invoice (Note)" aria-label="Remark"><i class="fa-regular fa-comment-dots"></i></button></label>
                    <input type="text" name="note" class="batch-input" placeholder="Summary note" style="padding: 0 8px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; box-sizing: border-box !important; margin: 0 !important; height: 32px !important;">
                    <input type="text" name="remark" class="batch-input iba-bt-rmk-in" placeholder="Remark (Note)" hidden>
                </div>

                <div style="display: flex !important; align-items: flex-end !important; flex: 0 0 auto !important;">
                    <button type="button" class="delete-btn batch-remove-btn" title="Remove from Batch" style="background-color: #dc3545 !important; color: white !important; border: none !important; padding: 0 12px !important; border-radius: 4px !important; height: 32px !important; display: flex !important; align-items: center !important; justify-content: center !important; cursor: pointer !important;"><i class="fa-solid fa-trash"></i></button>
                </div>

            </div>

 <div class="batch-card-body" style="padding: 12px 15px !important;">
            <div class="batch-input-grid" style="display: flex !important; flex-wrap: nowrap !important; gap: 8px !important; overflow-x: auto !important; align-items: flex-start !important;">
                
                <div style="flex: 0 0 18%; min-width: 130px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; margin-bottom: 4px !important; min-height: 20px !important;"><span>Invoice Name</span><button type="button" class="iba-bt-nil" data-f="invName" title="No invoice PDF: Invoice name = Nil">NIL</button></label><input type="text" name="invName" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;"></div>
                
                <div style="flex: 0 0 18%; min-width: 130px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">SRV Name</label><input type="text" name="srvName" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;"></div>
                
                <div style="flex: 0 0 12%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Description</label><input type="text" name="details" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;"></div>
                
                <div style="flex: 0 0 11%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Invoice Date</label><input type="date" name="invoiceDate" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 4px !important;" value="${typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0]}"></div>
                
                <div style="flex: 0 0 11%; min-width: 80px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Invoice Value</label><input type="text" name="invValue" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;"></div>
                
                <div style="flex: 0 0 11%; min-width: 80px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Amount Paid</label><input type="text" name="amountPaid" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="0.00"></div>
                
                <div style="flex: 0 0 11%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Release Date</label><input type="date" name="releaseDate" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 4px !important;" value="${typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0]}"></div>
            
            </div>
        </div>
        `;
        
        batchTableBody.appendChild(row);
        window.ibaPackingSlip?.mount({
            input: row.querySelector('[name="invNumber"]'),
            amount: row.querySelector('[name="invValue"]'),
            getPO: () => poNumber,
            anchor: row.querySelector('.batch-card-body')
        });

        const attnBtn = row.querySelector('.batch-attention-btn');
        if (attnBtn) {
            attnBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (typeof openBatchAttentionPicker === 'function') openBatchAttentionPicker(row);
            });
        }

        const attentionSelect = row.querySelector('select[name="attention"]');
        const statusSelect = row.querySelector('select[name="status"]');
        const noteInput = row.querySelector('input[name="note"]');

        await populateApproverSelect(attentionSelect);

        const choices = new Choices(attentionSelect, {
            searchEnabled: true, shouldSort: false, itemSelectText: '', removeItemButton: true
        });
        row.choicesInstance = choices;
        if (typeof populateBatchAttentionDropdownForRow === 'function') {
            await populateBatchAttentionDropdownForRow(choices, statusSelect.value, site, batchGroup, true);
        } else {
            await populateAttentionDropdown(choices, statusSelect.value, site, true);
        }

        const globalAttnValue = imBatchGlobalAttentionChoices ? imBatchGlobalAttentionChoices.getValue(true) : null;
        if (globalAttnValue) choices.setValue([globalAttnValue]);

        if (imBatchGlobalStatus.value && statusSelect.value !== imBatchGlobalStatus.value) {
            statusSelect.value = imBatchGlobalStatus.value;
            // 15.0.0: rebuild the person list for the new status (the chosen person stays)
            if (typeof window.imBatchApplyAutoAttentionForRow === 'function') { try { await window.imBatchApplyAutoAttentionForRow(row, statusSelect.value, { allowPicker: false }); } catch (_) {} }
        }
        if (imBatchGlobalNote.value) noteInput.value = imBatchGlobalNote.value;

        if (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(statusSelect.value)) {
            setBatchRowAttentionValue(row, 'None', 'None (Clear Selection)');
        }

        updateBatchRowAttentionButton(row);
        updateBatchCount();

        batchPOInput.value = '';
        batchPOInput.focus();
    } catch (error) {
        console.error("Error adding PO to batch:", error);
        alert('An error occurred while adding the PO.');
    }
}

// Generates an EXISTING Invoice Card

async function addInvoiceToBatchTable(invData) {
    const batchTableBody = document.getElementById('im-batch-table-body');
    if (batchTableBody.querySelector(`.batch-invoice-card[data-key="${invData.key}"]`)) return;

    let resolvedSite = normalizeNameText(invData.site || invData.site_name || invData.siteName || '');
    let resolvedVendor = normalizeNameText(invData.vendor || invData.vendor_name || invData.vendorName || '');
    
    const isNA = (v) => {
        const s = String(v || '').trim().toLowerCase();
        return (!s || s === 'n/a' || s === 'na' || s === 'null' || s === 'undefined');
    };

    // 17.0.5 patch 123: getInvoicePurchaseOrderDetails no longer exists, so a PO
    // added with "Add PO" (PO file, not yet in POVALUE2.csv) showed vendor N/A.
    // Now: POVALUE2 list in memory, else ONE indexed read of that PO in the PO file.
    if (isNA(resolvedSite) || isNA(resolvedVendor)) {
        try {
            const poKey = String(invData.po || '').trim().toUpperCase();
            let poDetails = (typeof allPOData !== 'undefined' && allPOData && allPOData[poKey]) || null;
            if (!poDetails && typeof getInvoicePurchaseOrderDetails === 'function') poDetails = await getInvoicePurchaseOrderDetails(poKey);
            if (!poDetails && window.ibaAddPo && typeof window.ibaAddPo.fill === 'function') poDetails = await window.ibaAddPo.fill(poKey);
            poDetails = poDetails || {};
            if (isNA(resolvedSite)) resolvedSite = normalizeNameText(poDetails['Project ID'] || poDetails['Project ID:'] || resolvedSite || 'N/A');
            if (isNA(resolvedVendor)) resolvedVendor = normalizeNameText(poDetails['Supplier Name'] || poDetails['Supplier Name:'] || poDetails['Supplier'] || resolvedVendor || 'N/A');
        } catch (_) {}
    }

    if (isNA(resolvedSite)) resolvedSite = 'N/A';
    if (isNA(resolvedVendor)) resolvedVendor = 'N/A';
    const resolvedGroup = normalizeNameText(invData.group || invData.invoiceGroup || invData.jobType || invData.category || 'Normal') || 'Normal';

    const row = document.createElement('div');
    row.className = 'batch-invoice-card';
    row.setAttribute('data-po', invData.po);
    row.setAttribute('data-key', invData.key);
    row.setAttribute('data-site', resolvedSite);
    row.setAttribute('data-vendor', resolvedVendor);
    row.setAttribute('data-group', resolvedGroup);
    row.setAttribute('data-invoice-group', resolvedGroup);

    row.innerHTML = `
        <div class="batch-card-header" style="background: linear-gradient(135deg, #14293f 0%, #16495a 52%, #0d7e85 100%) !important; border-bottom: 4px solid #feb088 !important; padding: 12px 15px !important; display: flex !important; flex-wrap: nowrap !important; gap: 15px !important; align-items: flex-end !important; overflow-x: auto !important; overflow-y: hidden !important;">
            
            <div title="PO Number" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; margin-bottom: 6px !important; flex: 0 0 auto !important;">
                ${(typeof window.poCloseoutReadyDotHTML === 'function' && window.poCloseoutReadyDotHTML(invData)) ? `<div style="margin-bottom:4px;line-height:0;">${window.poCloseoutReadyDotHTML(invData)}</div>` : ''}
                <div><i class="fa-solid fa-hashtag"></i> ${invData.po} <span class="existing-indicator" style="color: #ffd5bf !important; font-size: 0.75rem !important;">(Existing: ${invData.invEntryID})</span></div>
            </div>

            <div title="Site" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; margin-bottom: 6px !important; flex: 0 0 auto !important;">
                <i class="fa-solid fa-location-dot"></i> ${resolvedSite}
            </div>

            <div title="Vendor" style="color: #ffffff !important; font-weight: 800 !important; font-size: 1.05rem !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; flex: 0 1 180px !important; max-width: 250px !important; margin-bottom: 6px !important;">
                <i class="fa-solid fa-building"></i> ${resolvedVendor}
            </div>
            
            <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; display: flex !important; justify-content: space-between !important; align-items: center !important; margin: 0 !important; white-space: nowrap !important; min-height: 22px !important; line-height: 20px !important;">
                    <span>Inv No.</span>
                    <span style="display: inline-flex !important; gap: 4px !important; align-items: center !important; flex: 0 0 auto !important;">
                        <button type="button" class="btn-quick-ipc" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #0d7e85 !important; color: white !important; border: 1px solid rgba(255,255,255,.35) !important; border-radius: 4px !important; cursor: pointer !important; margin: 0 !important; box-sizing: border-box !important;">IPC</button>
                        <button type="button" class="btn-quick-f" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #ffffff !important; color: #0d7e85 !important; border: 1px solid #0d7e85 !important; border-radius: 4px !important; cursor: pointer !important; margin: 0 !important; box-sizing: border-box !important;">F</button>
                        <button type="button" class="btn-quick-five" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 9px !important; font-weight: 800 !important; background: #feb088 !important; color: #14293f !important; border: 1px solid rgba(20,41,63,.2) !important; border-radius: 4px !important; cursor: pointer !important; margin: 0 !important; box-sizing: border-box !important;">FIVE</button>
                    </span>
                </label>
                <input type="text" name="invNumber" class="batch-input" value="${invData.invNumber || ''}" style="padding: 0 8px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; box-sizing: border-box !important; margin: 0 !important; height: 32px !important;">
            </div>

            <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important; position: relative !important;">
                <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; margin: 0 !important; white-space: nowrap !important;">Attention</label>
                <div style="position: absolute !important; width: 0 !important; height: 0 !important; overflow: hidden !important; visibility: hidden !important;">
                    <select name="attention" class="batch-input batch-attention-select"></select>
                </div>
                <button type="button" class="secondary-btn batch-attention-btn" title="Select Attention" style="width: 100% !important; height: 32px !important; padding: 0 8px !important; margin: 0 !important; color: #14293f !important; background: white !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; text-align: left !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; cursor: pointer !important; display: block !important;">Select Attention</button>
            </div>

            <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; margin: 0 !important; white-space: nowrap !important; min-height: 22px !important;">
                    <span>Status</span>
                    <span style="display: inline-flex !important; gap: 4px !important; align-items: center !important; flex: 0 0 auto !important;">
                        <button type="button" class="btn-quick-status-report" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #ffffff !important; color: #0d7e85 !important; border: 1px solid #ffffff !important; border-radius: 4px !important; cursor: pointer !important;">REPORT</button>
                        <button type="button" class="btn-quick-status-srv" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #feb088 !important; color: #14293f !important; border: 1px solid #feb088 !important; border-radius: 4px !important; cursor: pointer !important;">FOR SRV</button>
                        <button type="button" class="btn-quick-status-app" title="For Approval">APP</button>
                        <button type="button" class="btn-quick-status-sum" title="For Summary + note: vendor (16 letters) and today's date" style="height: 20px !important; line-height: 20px !important; padding: 0 7px !important; font-size: 8px !important; font-weight: 800 !important; background: #6B4F9A !important; color: #ffffff !important; border: 1px solid #6B4F9A !important; border-radius: 4px !important; cursor: pointer !important;">SUM</button>
                    </span>
                </label>
                <select name="status" class="batch-input" style="padding: 0 6px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; margin: 0 !important; height: 32px !important; font-size: 0.85rem !important; cursor: pointer !important;">
                    <option value="For SRV">For SRV</option><option value="SRV Done">SRV Done</option>
                    <option value="No Need SRV">No Need SRV</option>
                    <option value="Pending">Pending</option>
                    <option value="For IPC">For IPC</option>
                    <option value="IPC Application">IPC Application</option>
                    <option value="Under Review">Under Review</option>
                    <option value="For Approval">For Approval</option>
                    <option value="Unresolved">Unresolved</option>
                    <option value="On Hold">On Hold</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="Cancelled">Cancelled</option>
                    <option value="Original PO">Original PO</option>
                    <option value="In Process">In Process</option>
                    <option value="For Summary">For Summary</option>
                <option value="Retention">Retention</option>
                    <option value="COO Approval">COO Approval</option>
                    <option value="CEO Approval">CEO Approval</option>
                    <option value="Report">Report</option>
                    <option value="Report Approval">Report Approval</option>
                    <option value="Report Approved">Report Approved</option>
                    <option value="With Accounts">With Accounts</option>
                </select>
            </div>

            <div style="display: flex !important; flex-direction: column !important; gap: 4px !important; flex: 1 1 195px !important; min-width: 130px !important;">
                <label style="color: white !important; font-weight: 600 !important; font-size: 0.75rem !important; margin: 0 !important; white-space: nowrap !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important;"><span>Summary note</span><button type="button" class="iba-bt-rmk${String(invData.note || '').trim() ? ' is-on' : ''}" title="Remark for this invoice (Note)" aria-label="Remark"><i class="fa-regular fa-comment-dots"></i></button></label>
                <input type="text" name="note" class="batch-input" placeholder="Summary note" value="${String(ibaSumNoteOf(invData) || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="padding: 0 8px !important; border: none !important; border-radius: 4px !important; font-weight: bold !important; color: #14293f !important; width: 100% !important; box-sizing: border-box !important; margin: 0 !important; height: 32px !important;">
                <input type="text" name="remark" class="batch-input iba-bt-rmk-in" placeholder="Remark (Note)" value="${String(invData.note || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"${String(invData.note || '').trim() ? '' : ' hidden'}>
            </div>

            <div style="display: flex !important; align-items: flex-end !important; flex: 0 0 auto !important;">
                <button type="button" class="delete-btn batch-remove-btn" title="Remove from Batch" style="background-color: #dc3545 !important; color: white !important; border: none !important; padding: 0 12px !important; border-radius: 4px !important; height: 32px !important; display: flex !important; align-items: center !important; justify-content: center !important; cursor: pointer !important;"><i class="fa-solid fa-trash"></i></button>
            </div>

        </div>

<div class="batch-card-body" style="padding: 12px 15px !important;">
            <div class="batch-input-grid" style="display: flex !important; flex-wrap: nowrap !important; gap: 8px !important; overflow-x: auto !important; align-items: flex-start !important;">
                
                <div style="flex: 0 0 18%; min-width: 130px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: flex !important; align-items: center !important; justify-content: space-between !important; gap: 6px !important; margin-bottom: 4px !important; min-height: 20px !important;"><span>Invoice Name</span><button type="button" class="iba-bt-nil${/^nil$/i.test(String(invData.invName || '').trim()) ? ' is-on' : ''}" data-f="invName" title="No invoice PDF: Invoice name = Nil">NIL</button></label><input type="text" name="invName" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="${invData.invName || ''}"></div>
                
                <div style="flex: 0 0 18%; min-width: 130px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">SRV Name</label><input type="text" name="srvName" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="${invData.srvName || ''}"></div>
                
                <div style="flex: 0 0 12%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Description</label><input type="text" name="details" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="${invData.details || ''}"></div>
                
                <div style="flex: 0 0 11%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Invoice Date</label><input type="date" name="invoiceDate" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 4px !important;" value="${(typeof normalizeDateForInput === 'function' ? normalizeDateForInput(invData.invoiceDate) : invData.invoiceDate) || ''}"></div>
                
                <div style="flex: 0 0 11%; min-width: 80px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Invoice Value</label><input type="text" name="invValue" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="${invData.invValue ? parseFloat(String(invData.invValue).replace(/,/g, '')).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : ''}"></div>
                
                <div style="flex: 0 0 11%; min-width: 80px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Amount Paid</label><input type="text" name="amountPaid" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 8px !important;" value="${invData.amountPaid ? parseFloat(String(invData.amountPaid).replace(/,/g, '')).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '0.00'}"></div>
                
                <div style="flex: 0 0 11%; min-width: 90px;"><label style="color: #0f172a !important; -webkit-text-fill-color: #0f172a !important; font-size: 0.75rem !important; white-space: nowrap !important; display: block !important; margin-bottom: 4px !important;">Release Date</label><input type="date" name="releaseDate" class="batch-input" style="width: 100% !important; height: 40px !important; box-sizing: border-box !important; padding: 0 4px !important;" value="${invData.releaseDate || (typeof getTodayDateString === 'function' ? getTodayDateString() : new Date().toISOString().split('T')[0])}"></div>
            
            </div>
        </div>
    `;

    batchTableBody.prepend(row);

    const attnBtn = row.querySelector('.batch-attention-btn');
    if (attnBtn) {
        attnBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (typeof openBatchAttentionPicker === 'function') openBatchAttentionPicker(row);
        });
    }

    const attentionSelect = row.querySelector('select[name="attention"]');
    const statusSelect = row.querySelector('select[name="status"]');
    const noteInput = row.querySelector('input[name="note"]');

    statusSelect.value = invData.status || 'For SRV';
    await populateApproverSelect(attentionSelect);

    const choices = new Choices(attentionSelect, {
        searchEnabled: true, shouldSort: false, itemSelectText: '', removeItemButton: true
    });
    row.choicesInstance = choices;
    if (typeof populateBatchAttentionDropdownForRow === 'function') {
        await populateBatchAttentionDropdownForRow(choices, statusSelect.value, resolvedSite, resolvedGroup, true);
    } else {
        await populateAttentionDropdown(choices, statusSelect.value, resolvedSite, true);
    }

    const globalAttentionVal = imBatchGlobalAttentionChoices ? imBatchGlobalAttentionChoices.getValue(true) : null;
    if (globalAttentionVal) {
        choices.setValue([globalAttentionVal]);
    } else if (invData.attention) {
        choices.setChoiceByValue(invData.attention);
    }

    if (imBatchGlobalStatus.value && statusSelect.value !== imBatchGlobalStatus.value) {
        statusSelect.value = imBatchGlobalStatus.value;
        // 15.0.0: rebuild the person list for the new status (the chosen person stays)
        if (typeof window.imBatchApplyAutoAttentionForRow === 'function') { try { await window.imBatchApplyAutoAttentionForRow(row, statusSelect.value, { allowPicker: false }); } catch (_) {} }
    }
    if (imBatchGlobalNote.value) noteInput.value = imBatchGlobalNote.value;

    if (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(statusSelect.value)) {
        setBatchRowAttentionValue(row, 'None', 'None (Clear Selection)');
    }

    updateBatchRowAttentionButton(row);
    updateBatchCount();
}


// --------------------------------------------------------------------------
// SECTION C: BATCH SEARCH & SAVE LOGIC
// --------------------------------------------------------------------------


async function handleBatchGlobalSearch(searchType) {
    const batchPOInput = document.getElementById('im-batch-po-input');
    const searchTerm = batchPOInput.value.trim();
    if (searchType === 'status' && !searchTerm) {
        alert(`Please enter a ${searchType} to search for.`);
        return;
    }

    let noteSearchTerm = '';
    if (searchType === 'note') {
        if (!imBatchNoteSearchChoices) { alert("Note search is not ready."); return; }
        noteSearchTerm = imBatchNoteSearchChoices.getValue(true);
        if (!noteSearchTerm) { alert("Please select a note from the dropdown to search."); return; }
    }

    const finalSearchTerm = (searchType === 'note') ? noteSearchTerm : searchTerm;

    if (searchType === 'status') {
        sessionStorage.setItem('imBatchSearch', searchTerm);
        sessionStorage.removeItem('imBatchNoteSearch');
    } else if (searchType === 'note') {
        sessionStorage.setItem('imBatchNoteSearch', noteSearchTerm);
        sessionStorage.removeItem('imBatchSearch');
    }

    const searchMessage = (searchType === 'status')
        ? `This will search the lightweight active-task index and exact-read only matching invoices.\n\nContinue searching for status "${finalSearchTerm}"?`
        : `This note search may need the full invoice cache if the note index has no matching invoice references yet.\n\nContinue searching for note "${finalSearchTerm}"?`;
    if (!confirm(searchMessage)) return;

    batchPOInput.disabled = true;
    const originalPlaceholder = batchPOInput.placeholder;
    batchPOInput.placeholder = (searchType === 'status') ? 'Searching active index...' : 'Searching local cache...';
    if (imBatchNoteSearchChoices) imBatchNoteSearchChoices.disable();

    try {
        // 11.1.4: Daily Batch status searches should not download full invoice_entries.
        // Use the lightweight active index, then exact-read only matched invoice records.
        if (searchType === 'status') {
            if (typeof ensureInvoicePOBaseDataFetched === 'function') {
                await ensureInvoicePOBaseDataFetched(false);
            }
            const statusNeedle = String(finalSearchTerm || '').trim().toLowerCase();
            const indexSnap = await invoiceDb.ref('invoice_tasks_by_user/All').once('value');
            const taskIndex = indexSnap.val() || {};
            const matchedTasks = Object.entries(taskIndex).filter(([key, task]) => {
                const st = String((task && (task.status || task.remarks)) || '').trim().toLowerCase();
                return st === statusNeedle;
            });

            let invoicesFound = 0;
            const promises = matchedTasks.map(async ([indexKey, task]) => {
                const poNumber = String(task.originalPO || task.po || task.po_number || '').trim().toUpperCase();
                const key = String(task.invoiceKey || task.originalKey || task.key || indexKey || '').trim();
                if (!poNumber || !key) return;

                let inv = null;
                try {
                    const exactSnap = await invoiceDb.ref(`invoice_entries/${poNumber}/${key}`).once('value');
                    inv = exactSnap.val() || null;
                    if (inv) {
                        if (!allInvoiceData) allInvoiceData = {};
                        if (!allInvoiceData[poNumber]) allInvoiceData[poNumber] = {};
                        allInvoiceData[poNumber][key] = { ...inv, key };
                        if (window.__invoiceEntriesFullLoaded !== true) window.__invoiceEntriesFullLoaded = false;
                    }
                } catch (exactErr) {
                    console.warn('Batch status search exact invoice read failed for', poNumber, key, exactErr);
                }
                if (!inv) inv = task || {};

                const poData = (allPOData && allPOData[poNumber]) ? allPOData[poNumber] : {};
                const site = normalizeNameText(inv.site || inv.site_name || inv.siteName || task.site || poData['Project ID'] || poData['Project ID:'] || 'N/A');
                const vendor = normalizeNameText(inv.vendor || inv.vendor_name || inv.vendorName || task.vendorName || poData['Supplier Name'] || poData['Supplier Name:'] || poData['Supplier'] || poData['Supplier:'] || 'N/A');
                invoicesFound++;
                return addInvoiceToBatchTable({ key, po: poNumber, site, vendor, ...inv });
            });

            await Promise.all(promises);
            if (invoicesFound === 0) alert(`No active invoices found with status "${finalSearchTerm}".`);
            else alert(`Added ${invoicesFound} invoice(s) to the batch list.`);
            return;
        }

        // Note search keeps legacy full-cache behavior only when user intentionally clicks Search by Note.
        // Opening Batch Entry / Summary Note no longer reaches this path.
        await ensureInvoiceDataFetched();
        const allPOs = allPOData, allInvoicesByPO = allInvoiceData;
        let invoicesFound = 0;
        const promises = [];
        for (const poNumber in allInvoicesByPO) {
            const invoices = allInvoicesByPO[poNumber], poData = allPOs[poNumber] || {};
            for (const key in invoices) {
                const inv = invoices[key];
                const site = normalizeNameText(inv.site || inv.site_name || inv.siteName || poData['Project ID'] || poData['Project ID:'] || 'N/A');
                const vendor = normalizeNameText(inv.vendor || inv.vendor_name || inv.vendorName || poData['Supplier Name'] || poData['Supplier Name:'] || poData['Supplier'] || poData['Supplier:'] || 'N/A');
                let isMatch = false;
                if (searchType === 'note' && inv.note && inv.note === finalSearchTerm) isMatch = true;
                if (isMatch) {
                    invoicesFound++;
                    promises.push(addInvoiceToBatchTable({ key, po: poNumber, site, vendor, ...inv }));
                }
            }
        }
        await Promise.all(promises);
        if (invoicesFound === 0) alert(`No invoices found with the ${searchType} "${finalSearchTerm}".`);
        else alert(`Added ${invoicesFound} invoice(s) to the batch list.`);
    } catch (error) {
        console.error("Error during global batch search:", error);
        alert(`An error occurred: ${error.message}`);
    } finally {
        batchPOInput.disabled = false;
        batchPOInput.placeholder = originalPlaceholder;
        if (imBatchNoteSearchChoices) imBatchNoteSearchChoices.enable();
    }

}



async function handleBatchModalPOSearch() {
    const modalPOSearchInput = document.getElementById('im-batch-modal-po-input');
    const modalResultsContainer = document.getElementById('im-batch-modal-results');
    const poNumber = String(modalPOSearchInput?.value || '').trim().toUpperCase();
    
    if (!poNumber) return;
    modalResultsContainer.innerHTML = '<p class="batch-modal-standby">Searching this PO only...</p>';
    
    try {
        // 10.5.3: Batch Search PO should be fast and reliable again.
        // Do not call ensureInvoiceDataFetched() here because that can download the full invoice_entries tree.
        // This modal only needs existing invoices for the exact PO typed by the user.
        if (typeof ensureInvoicePOBaseDataFetched === 'function') {
            await ensureInvoicePOBaseDataFetched(false);
        } else if (!allPOData && typeof ensureInvoiceDataFetched === 'function') {
            // Legacy fallback only. Normally not used after 10.4.x.
            await ensureInvoiceDataFetched(false);
        }

        let invoicesData = null;
        try {
            if (typeof invoiceDb !== 'undefined' && invoiceDb && invoiceDb.ref) {
                const snap = await invoiceDb.ref(`invoice_entries/${poNumber}`).once('value');
                invoicesData = snap.val() || null;
                if (invoicesData) {
                    if (!allInvoiceData) allInvoiceData = {};
                    allInvoiceData[poNumber] = invoicesData;
                    if (window.__invoiceEntriesFullLoaded !== true) window.__invoiceEntriesFullLoaded = false;
                }
            }
        } catch (directErr) {
            console.warn('Batch PO modal direct search failed. Trying existing cache only.', directErr);
        }

        if (!invoicesData && allInvoiceData && allInvoiceData[poNumber]) {
            invoicesData = allInvoiceData[poNumber];
        }
        
        if (!invoicesData || !Object.keys(invoicesData).length) {
            modalResultsContainer.innerHTML = `<p class="batch-modal-empty">No existing invoices found for PO <strong>${escapeHtml(poNumber)}</strong>.</p>`;
            return;
        }
        
        const poData = (allPOData && allPOData[poNumber]) ? allPOData[poNumber] : null;
        let site = poData ? (poData['Project ID'] || poData['Site'] || 'N/A') : 'N/A';
        let vendor = poData ? (poData['Supplier Name'] || poData['Vendor'] || poData['Supplier'] || 'N/A') : 'N/A';

        // If CSV data is not available for this PO, recover site/vendor from invoice rows when possible.
        // 17.0.5 patch 123: PO added with "Add PO" lives in the PO file only
        if ((site === 'N/A' || vendor === 'N/A') && window.ibaAddPo && typeof window.ibaAddPo.fill === 'function') {
            try {
                const pf = await window.ibaAddPo.fill(poNumber);
                if (pf) {
                    if (site === 'N/A') site = pf['Project ID'] || 'N/A';
                    if (vendor === 'N/A') vendor = pf['Supplier Name'] || 'N/A';
                }
            } catch (_) {}
        }
        if (site === 'N/A' || vendor === 'N/A') {
            const firstInvoice = Object.values(invoicesData || {})[0] || {};
            if (site === 'N/A') site = firstInvoice.site || firstInvoice.Site || firstInvoice.projectID || firstInvoice.projectId || 'N/A';
            if (vendor === 'N/A') vendor = firstInvoice.vendor || firstInvoice.Vendor || firstInvoice.supplierName || firstInvoice.supplier || 'N/A';
        }
        
        modalResultsContainer.innerHTML = ''; 

        const summary = document.createElement('div');
        summary.className = 'batch-modal-result-summary';
        summary.innerHTML = `
            <span><strong>PO:</strong> ${escapeHtml(poNumber)}</span>
            <span><strong>Site:</strong> ${escapeHtml(site)}</span>
            <span><strong>Vendor:</strong> ${escapeHtml(vendor)}</span>
            <small>Click a row to highlight/select it, then press Add Selected to Batch.</small>
        `;
        modalResultsContainer.appendChild(summary);

        const table = document.createElement('table');
        table.className = 'batch-existing-invoices-table';
        table.innerHTML = `
            <thead class="batch-existing-invoices-thead">
                <tr>
                    <th style="width: 34px;"><input type="checkbox" id="modal-select-all" title="Select all"></th>
                    <th>Inv. Entry ID</th>
                    <th>Inv. No.</th>
                    <th>Inv. Value</th>
                    <th>Amt. Paid</th>
                    <th>Status</th>
                </tr>
            </thead>
            <tbody id="batch-modal-tbody"></tbody>
        `;

        // 11.8.7: This modal has multiple global/modal table styles competing in CSS.
        // Apply the Invoice palette directly so the header stays readable even
        // when cached CSS or later stylesheets try to turn the header light/white.
        table.querySelectorAll('thead, thead tr, thead th').forEach((el) => {
            el.style.setProperty('background', '#14293f', 'important');
            el.style.setProperty('background-color', '#14293f', 'important');
            el.style.setProperty('background-image', 'none', 'important');
            el.style.setProperty('color', '#ffffff', 'important');
            el.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
            el.style.setProperty('font-weight', '900', 'important');
            el.style.setProperty('text-shadow', 'none', 'important');
            el.style.setProperty('border-color', 'rgba(255,255,255,.20)', 'important');
        });

        modalResultsContainer.appendChild(table);
        
        const tbody = table.querySelector('tbody');
        const sortedInvoices = Object.entries(invoicesData).sort(([, a], [, b]) => {
            const aId = String((a && a.invEntryID) || '');
            const bId = String((b && b.invEntryID) || '');
            return aId.localeCompare(bId, undefined, { numeric: true, sensitivity: 'base' });
        });
        
        const toggleRowSelected = (tr, checked) => {
            const checkbox = tr.querySelector('.modal-inv-checkbox');
            if (checkbox) checkbox.checked = !!checked;
            tr.classList.toggle('is-selected', !!checked);
        };

        for (const [key, inv] of sortedInvoices) {
            const invData = { key, po: poNumber, site, vendor, ...inv };
            const tr = document.createElement('tr');
            tr.className = 'batch-modal-result-row';
            tr.setAttribute('tabindex', '0');
            tr.setAttribute('title', 'Click to select this invoice');
            
            const invDataString = encodeURIComponent(JSON.stringify(invData));
            const shortNote = String(inv.note || inv.currentNote || '').trim();
            const invDateText = (typeof formatToDDMMMYY === 'function') ? formatToDDMMMYY(inv.invDate || inv.invoiceDate || '') : (inv.invDate || inv.invoiceDate || '');
            const rowTitle = [
                invDateText ? `Invoice Date: ${invDateText}` : '',
                shortNote ? `Note: ${shortNote}` : ''
            ].filter(Boolean).join(' | ') || 'Click to select this invoice';
            tr.setAttribute('title', rowTitle);
            
            tr.innerHTML = `
                <td style="text-align:center;">
                    <input type="checkbox" class="modal-inv-checkbox" data-invoice='${invDataString}' tabindex="-1">
                </td>
                <td>${escapeHtml(inv.invEntryID || '')}</td>
                <td>${escapeHtml(inv.invNumber || '')}</td>
                <td>${formatCurrency(inv.invValue)}</td>
                <td>${formatCurrency(inv.amountPaid || 0)}</td>
                <td><span class="batch-modal-status-chip">${escapeHtml(inv.status || '')}</span></td>
            `;
            
            tr.addEventListener('click', (e) => {
                const checkbox = tr.querySelector('.modal-inv-checkbox');
                if (!checkbox) return;
                if (e.target && e.target.type === 'checkbox') {
                    toggleRowSelected(tr, checkbox.checked);
                    return;
                }
                toggleRowSelected(tr, !checkbox.checked);
            });

            tr.addEventListener('keydown', (e) => {
                if (e.key === ' ' || e.key === 'Spacebar') {
                    e.preventDefault();
                    const checkbox = tr.querySelector('.modal-inv-checkbox');
                    if (checkbox) toggleRowSelected(tr, !checkbox.checked);
                }
                if (e.key === 'ArrowDown') { e.preventDefault(); if (tr.nextElementSibling) tr.nextElementSibling.focus(); }
                if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (tr.previousElementSibling) tr.previousElementSibling.focus();
                    else if (modalPOSearchInput) modalPOSearchInput.focus();
                }
                if (e.key === 'Enter') { e.preventDefault(); document.getElementById('im-batch-modal-add-selected-btn')?.click(); }
            });
            
            tbody.appendChild(tr);
        }
        
        const selectAll = document.getElementById('modal-select-all');
        if (selectAll) {
            selectAll.addEventListener('change', (e) => {
                modalResultsContainer.querySelectorAll('.batch-modal-result-row').forEach((tr) => toggleRowSelected(tr, e.target.checked));
            });
        }

        setTimeout(() => { const firstRow = tbody.querySelector('tr'); if (firstRow) firstRow.focus(); }, 100);
        
    } catch (error) {
        console.error("Error searching in batch modal:", error);
        modalResultsContainer.innerHTML = '<p class="batch-modal-empty">An error occurred while searching this PO.</p>';
    }
}


async function handleAddSelectedToBatch() {
    const selectedCheckboxes = document.getElementById('im-batch-modal-results').querySelectorAll('.modal-inv-checkbox:checked');

    if (selectedCheckboxes.length === 0) {
        alert("Please select at least one invoice.");
        return;
    }

    const addBtn = document.getElementById('im-batch-modal-add-selected-btn');
    if (addBtn) addBtn.textContent = "Adding...";

    try {
        const promises = [];
        for (const checkbox of selectedCheckboxes) {
            try {
                const invData = JSON.parse(decodeURIComponent(checkbox.dataset.invoice));
                promises.push(addInvoiceToBatchTable(invData));
            } catch (err) { console.error("Row error:", err); }
        }

        await Promise.all(promises);

        const searchInput = document.getElementById('im-batch-modal-po-input');
        const resultsContainer = document.getElementById('im-batch-modal-results');

        if (searchInput) searchInput.value = '';
        if (resultsContainer) {
            resultsContainer.innerHTML = `
                <div style="padding: 15px; text-align: center; color: #28a745;">
                    <strong><i class="fa-solid fa-check"></i> Added ${selectedCheckboxes.length} invoice(s).</strong>
                    <p style="color: #777; margin-top: 5px; font-size: 0.9rem;">Ready for next PO...</p>
                </div>
            `;
        }

        if (searchInput) setTimeout(() => { searchInput.focus(); }, 50);

    } catch (error) {
        console.error("Batch Error:", error);
        alert("Error adding batch.");
    } finally {
        if (addBtn) addBtn.textContent = "Add Selected to Batch";
    }
}

// ==========================================================================
// 19. INVOICE MANAGEMENT: SUMMARY NOTES
// ==========================================================================

function imGetLatestFirstNoteSuggestions(notes) {
    try {
        if (typeof getInvoiceNotesLatestFirst === 'function') {
            const latestFirst = getInvoiceNotesLatestFirst();
            if (latestFirst.length > 0) return latestFirst;
        }
    } catch (_) {}

    // Compatibility fallback for older/local caches that do not yet have usage metadata.
    return Array.from(notes || [])
        .map(note => String(note || '').replace(/\u00A0/g, ' ').trim())
        .filter(Boolean)
        .filter((value, index, arr) => arr.indexOf(value) === index)
        .sort((a, b) => a.localeCompare(b));
}

async function initializeNoteSuggestions() {
    // 11.1.4: Summary Note datalist must not call ensureInvoiceDataFetched(),
    // because that downloads the full invoice_entries tree just to collect notes.
    // Load the small invoice_note_index + browser note cache instead.
    try {
        if (typeof loadInvoiceNoteIndex === 'function') {
            await loadInvoiceNoteIndex(false);
        }

        noteSuggestionsDatalist.innerHTML = '';
        const sortedNotes = imGetLatestFirstNoteSuggestions(allUniqueNotes || new Set());

        sortedNotes.forEach(note => {
            const option = document.createElement('option');
            option.value = note;
            noteSuggestionsDatalist.appendChild(option);
        });
    } catch (error) {
        console.error("Error initializing note suggestions:", error);
    }
}


async function populateNoteDropdown(choicesInstance) {
    if (!choicesInstance) return;

    const applyNoteChoices = (notes) => {
        const sortedNotes = imGetLatestFirstNoteSuggestions(notes);

        const noteOptions = sortedNotes.map(note => ({ value: note, label: note }));

        if (!noteOptions.length) {
            choicesInstance.setChoices(
                [{ value: '', label: 'No saved notes found yet', disabled: true }],
                'value',
                'label',
                true
            );
            return;
        }

        choicesInstance.setChoices(
            [
                { value: '', label: 'Select a note to search...', disabled: true },
                ...noteOptions
            ],
            'value',
            'label',
            true
        );
    };

    if (allUniqueNotes && allUniqueNotes.size > 0) {
        // 11.4.9: A full-invoice fallback can populate the Set without usage
        // metadata, so still load the lightweight note index before ranking it.
        if (typeof loadInvoiceNoteIndex === 'function') {
            await loadInvoiceNoteIndex(false);
        }
        applyNoteChoices(allUniqueNotes);
        return;
    }

    choicesInstance.setChoices([{ value: '', label: 'Loading note suggestions...', disabled: true }], 'value', 'label', true);
    try {
        // 11.1.4: Load only the small invoice_note_index / local note cache.
        // Do not call ensureInvoiceDataFetched() here; that caused full invoice_entries downloads on page open.
        if (typeof loadInvoiceNoteIndex === 'function') {
            await loadInvoiceNoteIndex(false);
        }
        applyNoteChoices(allUniqueNotes || new Set());
    } catch (error) {
        console.error("Error populating note dropdown:", error);
        choicesInstance.setChoices([{
            value: '',
            label: 'Error loading notes. Try again.',
            disabled: true
        }], 'value', 'label', true);
    }
}


// --- SMART SRV AUTO-FILLER ---

function autoFillSummarySrvIfWithAccounts() {
    const statusInput = document.getElementById('summary-note-status-input');
    const srvInput = document.getElementById('summary-note-srv-input');
    const vendorEl = document.getElementById('sn-vendor-name');

    if (statusInput && statusInput.value === 'With Accounts' && srvInput && vendorEl) {
        const vendorName = vendorEl.textContent.trim();
        
        if (vendorName && vendorName !== 'N/A') {
            const d = new Date();
            const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            const dateStr = `${String(d.getDate()).padStart(2, '0')}-${months[d.getMonth()]}-${d.getFullYear()}`;
            
            // 1. Cut the vendor name at 23 characters and clean up the edges
            let shortVendor = vendorName.length > 23 ? vendorName.substring(0, 23).trim() : vendorName;
            
            // 2. Instantly fill the box with the shortened name!
            srvInput.value = `${shortVendor} ${dateStr}`; 
        }
    }
}

// Watch for manual Batch Entry row status changes.
// 11.2.4: this guard only clears Attention for true no-attention statuses.
// Do NOT repopulate normal status attention here, because app-im-event-wiring owns
// the Batch auto-routing rules: For SRV site person, Report=GIO, CEO Approval=Hamad, In Process=COO.
document.addEventListener('change', (e) => {
    const statusEl = e.target && e.target.matches ? (e.target.matches('.batch-invoice-card select[name="status"]') ? e.target : null) : null;
    if (!statusEl) return;
    const row = statusEl.closest('.batch-invoice-card');
    if (!row) return;
    const statusValue = statusEl.value;
    if (typeof imBatchShouldForceAttentionNoneForStatus === 'function' ? imBatchShouldForceAttentionNoneForStatus(statusValue) : (typeof imShouldForceAttentionNoneForStatus === 'function' && imShouldForceAttentionNoneForStatus(statusValue))) {
        if (typeof setBatchRowAttentionValue === 'function') setBatchRowAttentionValue(row, 'None', 'None (Clear Selection)');
        if (typeof updateBatchRowAttentionButton === 'function') updateBatchRowAttentionButton(row);
    }
});

// Watch for manual dropdown changes
document.addEventListener('change', (e) => {
    if (e.target.id === 'summary-note-status-input') {
        autoFillSummarySrvIfWithAccounts();
    }
});
