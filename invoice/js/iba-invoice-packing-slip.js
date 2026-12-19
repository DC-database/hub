(function () {
    'use strict';

    const poKey = value => String(value ?? '').trim().toUpperCase().replace(/^PO[\s#:-]*/i, '');
    let lookupPromise;
    const selections = new WeakMap();
    const controls = new WeakMap();

    function indexCsv(csv) {
        const index = new Map();
        let header, row = [], field = '', quoted = false;
        const required = ['PO', 'Packing Slip', 'Extended Cost', 'Supplier ID', 'Name'];
        function addRow() {
            if (!header) {
                const names = row.map(value => value.replace(/^\uFEFF/, '').trim());
                header = Object.fromEntries(required.map(name => [name, names.indexOf(name)]));
                if (Object.values(header).some(column => column < 0)) throw new Error('The packing-slip CSV is missing required columns.');
                return;
            }
            const po = poKey(row[header.PO]), slip = row[header['Packing Slip']]?.trim();
            if (!po || !slip) return;
            if (!index.has(po)) index.set(po, new Map());
            const slips = index.get(po);
            const entry = slips.get(slip) || { po, slip, amount: 0, supplierId: '', vendorName: '', invalid: false };
            const raw = (row[header['Extended Cost']] || '').replace(/,/g, '').trim();
            const amount = Number(raw);
            if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) || !Number.isFinite(amount)) entry.invalid = true;
            else entry.amount += amount;
            const supplierId = row[header['Supplier ID']]?.trim() || '';
            const vendorName = row[header.Name]?.trim() || '';
            if ((supplierId && entry.supplierId && supplierId !== entry.supplierId) ||
                (!supplierId && !entry.supplierId && vendorName && entry.vendorName && vendorName.toUpperCase() !== entry.vendorName.toUpperCase())) entry.invalid = true;
            entry.supplierId ||= supplierId;
            entry.vendorName ||= vendorName;
            slips.set(slip, entry);
        }
        for (let i = 0; i <= csv.length; i++) {
            const ch = csv[i];
            if (quoted && ch === '"' && csv[i + 1] === '"') { field += '"'; i++; }
            else if (ch === '"') quoted = !quoted;
            else if (quoted && ch !== undefined) field += ch;
            else if (ch === ',') { row.push(field); field = ''; }
            else if (ch === '\r' || ch === '\n' || ch === undefined) {
                if (quoted) throw new Error('The packing-slip CSV contains an unfinished quoted field.');
                if (row.length || field) { row.push(field); addRow(); }
                row = []; field = '';
                if (ch === '\r' && csv[i + 1] === '\n') i++;
            } else field += ch;
        }
        if (!header) throw new Error('The packing-slip CSV is empty.');
        return index;
    }

    function loadIndex() {
        if (!lookupPromise) lookupPromise = (async () => {
            const url = await getFirebaseCSVUrl('ECommit2.csv');
            if (!url) throw new Error('Packing-slip lookup is unavailable in cache-only mode.');
            return indexCsv(await fetchCsvTextWithFallback(url, 'ECommit2.csv'));
        })().catch(error => { lookupPromise = null; throw error; });
        return lookupPromise;
    }

    function selected(input, po) {
        const entry = input && selections.get(input);
        return entry && entry.po === poKey(po) && input.value.trim() === entry.slip ? entry : null;
    }

    function mount({ input, amount, getPO, enabled = () => true, applySupplier, anchor = input?.parentElement, after = false }) {
        if (!input || !amount || !anchor) return;
        if (controls.has(input)) return controls.get(input);
        const box = document.createElement('div');
        box.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'secondary-btn';
        button.textContent = 'Find packing slip';
        const choice = document.createElement('select');
        choice.hidden = true;
        choice.setAttribute('aria-label', 'Packing slip for this PO');
        const status = document.createElement('small');
        status.setAttribute('role', 'status');
        status.style.flexBasis = '100%';
        let choices = new Map(), loadedPO = '';
        box.append(button, choice, status);
        if (after) anchor.after(box);
        else anchor.append(box);
        input.addEventListener('input', () => { if (!selected(input, getPO())) selections.delete(input); });
        button.onclick = async () => {
            const po = poKey(getPO());
            choice.hidden = true;
            if (!enabled() || !po) { status.textContent = 'Choose the purchase order first.'; return; }
            button.disabled = true;
            status.textContent = 'Loading packing slips…';
            try {
                const index = await loadIndex();
                if (!box.isConnected || po !== poKey(getPO()) || !enabled()) { status.textContent = ''; return; }
                choices = index.get(po) || new Map();
                loadedPO = po;
                const entries = [...choices.values()].sort((a,b) => a.slip.localeCompare(b.slip, undefined, { numeric: true }));
                choice.replaceChildren(new Option('Choose a packing slip', ''), ...entries.map(entry => {
                    const option = new Option(entry.slip + (entry.invalid ? ' · check source data' : ' · ' + entry.amount.toFixed(2)), entry.slip);
                    option.disabled = entry.invalid;
                    return option;
                }));
                choice.hidden = !entries.length;
                status.textContent = entries.length ? 'Select the packing slip printed on the invoice.' : 'No packing slips found for this PO. Enter the invoice manually.';
            } catch (error) { status.textContent = error.message || 'Could not load packing slips.'; }
            finally { button.disabled = false; }
        };
        choice.onchange = () => {
            const entry = choices.get(choice.value);
            if (!enabled() || poKey(getPO()) !== loadedPO) {
                choice.hidden = true;
                status.textContent = 'The PO changed. Find its packing slips again.';
                return;
            }
            if (!entry || entry.invalid) return;
            selections.set(input, entry);
            input.value = entry.slip;
            amount.value = entry.amount.toFixed(2);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            amount.dispatchEvent(new Event('input', { bubbles: true }));
            applySupplier?.(entry);
            status.textContent = [entry.vendorName, entry.supplierId].filter(Boolean).join(' · ');
        };
        controls.set(input, box);
        return box;
    }

    window.ibaPackingSlip = {
        mount, selected,
        transfer(input, entry) { if (input) { if (entry) selections.set(input, entry); else selections.delete(input); } }
    };
    function bindInvoiceEntry() {
        const input = document.getElementById('im-inv-no');
        mount({ input, amount: document.getElementById('im-inv-value'), getPO: () => typeof currentPO === 'undefined' ? '' : currentPO,
            enabled: () => typeof currentlyEditingInvoiceKey === 'undefined' || !currentlyEditingInvoiceKey });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindInvoiceEntry, { once: true });
    else bindInvoiceEntry();
})();
