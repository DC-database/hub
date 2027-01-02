/* 18.0.0 patch 796 (martin, 2027-01-02): ADVANCE PAYMENT skill.
   All skills > "Advance payment" opens a window with a drop box. Drop a PO Excel file named like
   67905-25%.xlsx (PO - percent %). Everything runs in this browser (ExcelJS, loaded on first use);
   nothing is uploaded or saved in Firebase. martin's rule (same as the PC helper in
   D:\IBA OFFICE\Advance Payment tool, 2026-12-28):
     - total = sum of "Document Extended Cost" of the PO lines (row 2 down to the last filled Line);
       rounded to a whole number unless it ends in exactly .50 (p806/807: 175,000.01 -> 175,000)
     - original lines: Unit Price = 0
     - 4 new lines under the last one, copied from it (Part Num, Description, Open, format):
         Advance Payment N%   Unit Price = total  Our Quantity = N/100          Qty Option Supplier
         Outstanding Payment  Unit Price = 1      Our Quantity = total-advance  Qty Option Supplier
         the same two again with Qty Option Our
       UOM = SUM, Line = next numbers, Document Extended Cost = Unit Price x Our Quantity
   Result: "<name> - payment.xlsx" downloaded. Super Admin only (skill advance_pay).
   window.ibaAdvance.open() / .build(arrayBuffer, fileName, pct) */
(function () {
    'use strict';
    if (window.ibaAdvance) return;
    const EXCELJS = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    const NEED = ['Line', 'Our Quantity', 'UOM', 'Unit Price', 'Qty Option', 'Document Extended Cost', 'CommentText'];
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

    let libP = null;
    function lib() {
        if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
        if (libP) return libP;
        libP = new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = EXCELJS; s.async = true;
            s.onload = () => window.ExcelJS ? res(window.ExcelJS) : rej(new Error('Excel reader did not load'));
            s.onerror = () => { libP = null; rej(new Error('Excel reader could not be downloaded (check the internet)')); };
            document.head.appendChild(s);
        });
        return libP;
    }

    function pctFromName(name) {
        const m = /-(\d+(?:\.\d+)?)\s*%/.exec(String(name || ''));
        return m ? Number(m[1]) : null;
    }
    function num(v) {
        if (v == null || v === '') return null;
        if (typeof v === 'number') return v;
        if (typeof v === 'object') {
            if ('result' in v) return num(v.result);
            if (v.richText) return num(v.richText.map((t) => t.text).join(''));
        }
        const n = Number(String(v).replace(/,/g, '').trim());
        return isFinite(n) ? n : null;
    }
    function text(v) {
        if (v == null) return '';
        if (typeof v === 'object') {
            if (v.richText) return v.richText.map((t) => t.text).join('');
            if ('result' in v) return String(v.result == null ? '' : v.result);
            if (v.text) return String(v.text);
        }
        return String(v);
    }

    // Core: returns { buffer, total, advance, remain, pct, lines, outName }. Throws with a plain reason.
    // p807 (martin): .50 stays, anything else goes to the nearest whole number (.01 down, .60 up)
    function snap(n) { const v = r2(n), f = v - Math.floor(v); return Math.abs(f - 0.5) < 1e-9 ? v : Math.round(v); }
    async function build(buf, fileName, pctIn) {
        const pct = pctIn != null && pctIn !== '' ? Number(pctIn) : pctFromName(fileName);
        if (pct == null || !isFinite(pct)) throw new Error('No percentage in the file name (it must look like 67905-25%.xlsx). Type the % below.');
        if (pct <= 0 || pct >= 100) throw new Error('The percentage must be between 0 and 100.');
        const ExcelJS = await lib();
        const wb = new ExcelJS.Workbook();
        try { await wb.xlsx.load(buf); } catch (e) { throw new Error('This is not an .xlsx file Excel can read (save it as .xlsx first).'); }
        const ws = wb.worksheets[0];
        if (!ws) throw new Error('The file has no sheet.');
        const col = {};
        ws.getRow(1).eachCell({ includeEmpty: false }, (c, n) => { const h = text(c.value).trim(); if (h && !col[h]) col[h] = n; });
        const miss = NEED.filter((h) => !col[h]);
        if (miss.length) throw new Error('Column' + (miss.length > 1 ? 's' : '') + ' not found in row 1: ' + miss.join(', '));

        let last = 1;
        for (let r = 2; r <= ws.rowCount; r++) { const v = ws.getRow(r).getCell(col.Line).value; if (v != null && text(v).trim() !== '') last = r; }
        if (last < 2) throw new Error('No PO lines found under the header.');

        let total = 0, maxLine = 0;
        for (let r = 2; r <= last; r++) {
            const row = ws.getRow(r);
            total += num(row.getCell(col['Document Extended Cost']).value) || 0;
            const l = num(row.getCell(col.Line).value);
            if (l != null && l > maxLine) maxLine = l;
        }
        // 18.0.0 patch 806/807 (martin): no leftover decimals. Total and advance go to the nearest whole
        // number (175,000.01 -> 175,000, 1,234.60 -> 1,235); exactly .50 stays (1,234.50).
        const lineTotal = r2(total);
        total = snap(lineTotal);
        if (total <= 0) throw new Error('The Document Extended Cost total is 0.');
        const frac = pct / 100, advance = snap(total * frac), remain = r2(total - advance);

        for (let r = 2; r <= last; r++) ws.getRow(r).getCell(col['Unit Price']).value = 0;

        const src = ws.getRow(last);
        const width = Math.max(ws.columnCount, src.cellCount);
        const add = [
            ['Advance Payment ' + pct + '%', total, frac, 'Supplier', advance],
            ['Outstanding Payment', 1, remain, 'Supplier', remain],
            ['Advance Payment ' + pct + '%', total, frac, 'Our', advance],
            ['Outstanding Payment', 1, remain, 'Our', remain]
        ];
        add.forEach((a, i) => {
            const row = ws.getRow(last + 1 + i);
            for (let c = 1; c <= width; c++) {
                const s = src.getCell(c), d = row.getCell(c);
                d.value = s.value && typeof s.value === 'object' && !(s.value instanceof Date) ? JSON.parse(JSON.stringify(s.value)) : s.value;
                if (s.style) d.style = JSON.parse(JSON.stringify(s.style));
            }
            if (src.height) row.height = src.height;
            row.getCell(col.Line).value = maxLine + 1 + i;
            row.getCell(col.CommentText).value = a[0];
            row.getCell(col['Unit Price']).value = a[1];
            row.getCell(col['Our Quantity']).value = a[2];
            row.getCell(col.UOM).value = 'SUM';
            row.getCell(col['Qty Option']).value = a[3];
            row.getCell(col['Document Extended Cost']).value = a[4];
            row.commit && row.commit();
        });

        const out = await wb.xlsx.writeBuffer();
        const base = String(fileName || 'PO.xlsx').replace(/\.(xlsx|xlsm|xls)$/i, '');
        return { buffer: out, total, lineTotal, advance, remain, pct, lines: last - 1, outName: base + ' - payment.xlsx' };
    }

    function download(buf, name) {
        const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    }

    function css() {
        if (document.getElementById('iba-adv-css')) return;
        const st = document.createElement('style');
        st.id = 'iba-adv-css';
        st.textContent =
            'html body #iba-esn .iba-esn-box.iba-adv-box { width: min(760px, 100%); }' +
            '.iba-adv-drop { border: 2px dashed rgba(201,162,39,.55); border-radius: 14px; padding: 26px 16px; text-align: center; cursor: pointer; color: #e8edf3; transition: background .15s, border-color .15s; }' +
            '.iba-adv-drop i { font-size: 30px; color: #C9A227; display: block; margin-bottom: 8px; }' +
            '.iba-adv-drop small { display: block; opacity: .7; margin-top: 4px; }' +
            '.iba-adv-drop.is-over { background: rgba(201,162,39,.12); border-color: #C9A227; }' +
            '.iba-adv-list { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }' +
            '.iba-adv-item { border: 1px solid rgba(255,255,255,.12); border-radius: 12px; padding: 10px 12px; background: rgba(13,17,23,.45); }' +
            '.iba-adv-item b.n { display: block; margin-bottom: 6px; word-break: break-all; }' +
            '.iba-adv-item.is-bad { border-color: rgba(239,68,68,.6); }' +
            '.iba-adv-item .bad { color: #fca5a5; }' +
            '.iba-adv-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin: 4px 0 8px; }' +
            '.iba-adv-nums div { background: rgba(255,255,255,.05); border-radius: 8px; padding: 6px 8px; }' +
            '.iba-adv-nums small { display: block; opacity: .65; font-size: 11px; }' +
            '.iba-adv-nums strong { font-variant-numeric: tabular-nums; }' +
            '.iba-adv-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }' +
            '.iba-adv-row input { width: 80px; }' +
            '@media (max-width: 560px) { .iba-adv-nums { grid-template-columns: repeat(2, 1fr); } }';
        document.head.appendChild(st);
    }

    function isSuper() {
        try {
            const u = (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : window.currentApprover;
            const sn = (typeof SUPER_ADMIN_NAME !== 'undefined' && SUPER_ADMIN_NAME) ? SUPER_ADMIN_NAME : 'Irwin';
            return !!(u && String(u.Name || '').trim().toLowerCase() === String(sn).trim().toLowerCase());
        } catch (_) { return false; }
    }

    function open() {
        const f = window.ibaEsnFlow;
        if (!f || !f.openWin) { alert('Advance payment could not open (page not ready). Please try again.'); return; }
        css();
        lib().catch(() => {}); // start loading the Excel reader while the window is open
        const W = f.openWin('Advance payment', 'fa-hand-holding-dollar',
            '<label class="iba-adv-drop" data-adv-drop tabindex="0"><i class="fa-solid fa-file-excel"></i>' +
            '<b>Drop the PO Excel file here</b><small>or click to pick it · name like 67905-25%.xlsx · several files at once is fine</small>' +
            '<input type="file" accept=".xlsx,.xlsm" multiple hidden data-adv-file></label>' +
            '<div class="iba-adv-list" data-adv-list></div>',
            '<small style="flex:1;opacity:.7"><i class="fa-solid fa-lock"></i> Runs in this browser only. Your file is not uploaded.</small>' +
            '<button type="button" class="secondary-btn" data-esn-x>Close</button>', false);
        W.w.querySelector('.iba-esn-box').classList.add('iba-adv-box');
        const drop = W.w.querySelector('[data-adv-drop]'), inp = W.w.querySelector('[data-adv-file]'), list = W.w.querySelector('[data-adv-list]');

        function item(file) {
            const el = document.createElement('div');
            el.className = 'iba-adv-item';
            list.prepend(el);
            let buf = null, res = null;
            async function run(pct) {
                el.classList.remove('is-bad');
                el.innerHTML = '<b class="n">' + esc(file.name) + '</b><span><i class="fa-solid fa-spinner fa-spin"></i> Working…</span>';
                try {
                    if (!buf) buf = await file.arrayBuffer();
                    res = await build(buf.slice(0), file.name, pct);
                    el.innerHTML = '<b class="n"><i class="fa-solid fa-circle-check" style="color:#22c55e"></i> ' + esc(file.name) + '</b>' +
                        '<div class="iba-adv-nums">' +
                        '<div><small>PO lines</small><strong>' + res.lines + '</strong></div>' +
                        '<div><small>Total</small><strong>' + money(res.total) + '</strong></div>' +
                        '<div><small>Advance ' + esc(res.pct) + '%</small><strong>' + money(res.advance) + '</strong></div>' +
                        '<div><small>Outstanding</small><strong>' + money(res.remain) + '</strong></div></div>' +
                        (res.lineTotal !== res.total ? '<div class="iba-adv-row" style="margin:-2px 0 8px;opacity:.8"><i class="fa-solid fa-broom"></i> PO lines add up to ' + money(res.lineTotal) + ', rounded to ' + money(res.total) + ' (decimals dropped, .50 kept).</div>' : '') +
                        '<div class="iba-adv-row"><button type="button" class="primary-btn" data-adv-dl><i class="fa-solid fa-download"></i> Download ' + esc(res.outName) + '</button></div>';
                    el.querySelector('[data-adv-dl]').addEventListener('click', () => download(res.buffer, res.outName));
                } catch (e) {
                    el.classList.add('is-bad');
                    el.innerHTML = '<b class="n"><i class="fa-solid fa-triangle-exclamation" style="color:#ef4444"></i> ' + esc(file.name) + '</b>' +
                        '<div class="bad">' + esc(e && e.message || e) + '</div>' +
                        '<div class="iba-adv-row" style="margin-top:6px"><span>Advance %</span><input type="number" min="1" max="99" step="any" data-adv-pct value="' + esc(pct || pctFromName(file.name) || '') + '">' +
                        '<button type="button" class="secondary-btn" data-adv-again><i class="fa-solid fa-rotate-right"></i> Try again</button></div>';
                    el.querySelector('[data-adv-again]').addEventListener('click', () => run(el.querySelector('[data-adv-pct]').value));
                }
            }
            run(null);
        }
        function take(files) { Array.from(files || []).filter((x) => /\.(xlsx|xlsm)$/i.test(x.name)).forEach(item); }
        drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
        drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); take(e.dataTransfer && e.dataTransfer.files); });
        inp.addEventListener('change', () => { take(inp.files); inp.value = ''; });
        return W;
    }

    window.ibaAdvance = { open, build, pctFromName, allowed: isSuper };
})();
