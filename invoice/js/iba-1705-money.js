/* ==========================================================================
   js/iba-1705-money.js — 17.0.5 patch 67
   Invoice Value / Amount Paid always SHOWN with thousands commas
   (100,000.00) in Invoice Entry and on every Batch Entry card.
   Display only: every save already strips the commas
   (app.js: invoiceData.invValue.replace(/,/g, '') and the Batch save),
   so Firebase keeps exactly what it stored before (100000.00).
   - Values the system puts in (open invoice, new card, "to Paid", retention
     0.00, assistant fill) are shown with commas at once.
   - While typing, commas appear live and the cursor stays in place.
   - p792: a sum (500+200+300, 5000/5, 52,555 x 0.25, 52,555 x 25%) turns
     into its answer on Enter or when leaving the box.
   ========================================================================== */
(function () {
    'use strict';

    const IDS = ['im-inv-value', 'im-amount-paid'];
    const NAMES = ['invValue', 'amountPaid'];
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

    function isMoney(el) {
        if (!el || el.tagName !== 'INPUT') return false;
        if (IDS.indexOf(el.id) !== -1) return true;
        return NAMES.indexOf(el.name) !== -1 && !!el.closest('.batch-invoice-card, #im-batch-table-body');
    }
    const numLike = (raw) => /^-?\d*\.?\d*$/.test(raw) && /\d/.test(raw);

    // while typing: commas in the whole part, decimals left as typed
    function typed(s) {
        const raw = String(s).replace(/,/g, '');
        if (!numLike(raw)) return String(s);
        const neg = raw.charAt(0) === '-';
        const body = neg ? raw.slice(1) : raw;
        const dot = body.indexOf('.');
        const whole = dot === -1 ? body : body.slice(0, dot);
        const dec = dot === -1 ? '' : body.slice(dot);
        const w = whole.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return (neg ? '-' : '') + w + dec;
    }
    // finished value: 100,000.00
    function full(s) {
        const str = String(s == null ? '' : s).trim();
        const raw = str.replace(/,/g, '');
        if (!numLike(raw)) return str;
        const n = parseFloat(raw);
        return isNaN(n) ? str : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    // any value the system sets is shown with commas
    function wrap(el) {
        if (!el || el.__ibaMoney || !desc) return;
        el.__ibaMoney = true;
        Object.defineProperty(el, 'value', {
            configurable: true,
            get() { return desc.get.call(this); },
            set(v) { desc.set.call(this, document.activeElement === this ? typed(v == null ? '' : v) : full(v)); }
        });
        const cur = desc.get.call(el);
        if (cur) desc.set.call(el, document.activeElement === el ? typed(cur) : full(cur));
    }
    function wrapAll(root) {
        IDS.forEach((id) => wrap(document.getElementById(id)));
        (root || document).querySelectorAll('.batch-invoice-card input[name="invValue"], .batch-invoice-card input[name="amountPaid"]').forEach(wrap);
    }

    // typing: live commas, cursor kept after the same digit
    document.addEventListener('input', (e) => {
        const el = e.target;
        if (!e.isTrusted || !isMoney(el)) return;
        wrap(el);
        const old = desc.get.call(el);
        const pos = el.selectionStart == null ? old.length : el.selectionStart;
        const digitsBefore = old.slice(0, pos).replace(/[^\d.-]/g, '').length;
        const now = typed(old);
        if (now === old) return;
        desc.set.call(el, now);
        let i = 0, seen = 0;
        while (i < now.length && seen < digitsBefore) { if (/[\d.-]/.test(now[i])) seen++; i++; }
        try { el.setSelectionRange(i, i); } catch (_) {}
    }, true);

    // p792: a sum typed in the box (500+200+300, 5000/5, 52,555 x 0.25,
    // 52,555 x 25%, 5000+10%) becomes its answer on Enter or when leaving the
    // box. Only the answer is saved. Runs in the capture phase, so before the
    // inline onblur formatCurrencyField (which would keep only the first number).
    const isSum = (s) => { const t = String(s || '').replace(/[,\s]/g, ''); return /\d/.test(t) && /[+*xX\u00d7\/\u00f7%()]|.-/.test(t); };
    function calc(s) {
        const t = String(s || '').replace(/[,\s]/g, '').replace(/[xX\u00d7]/g, '*').replace(/\u00f7/g, '/');
        if (!t || /[^0-9.+\-*\/%()]/.test(t)) return null;
        let i = 0;
        const peek = () => t[i];
        function num() {
            const m = /^\d*\.?\d+|^\d+\.?/.exec(t.slice(i));
            if (!m) throw 0;
            i += m[0].length;
            return parseFloat(m[0]);
        }
        // factor: -x, (expr), number, each may end with % (= of 100)
        function factor() {
            let v, pct = false;
            if (peek() === '-') { i++; const f = factor(); return { v: -f.v, pct: f.pct }; }
            if (peek() === '+') { i++; return factor(); }
            if (peek() === '(') { i++; v = expr(); if (peek() !== ')') throw 0; i++; } else v = num();
            if (peek() === '%') { i++; v = v / 100; pct = true; }
            return { v: v, pct: pct };
        }
        function term() {
            let a = factor();
            while (peek() === '*' || peek() === '/') {
                const op = t[i++], b = factor();
                if (op === '/' && b.v === 0) throw 0;
                a = { v: op === '*' ? a.v * b.v : a.v / b.v, pct: false };
            }
            return a;
        }
        // 5000+10% = 5,500 (calculator style); 5000x10% = 500
        function expr() {
            let a = term().v;
            while (peek() === '+' || peek() === '-') {
                const op = t[i++], b = term();
                const add = b.pct ? a * b.v : b.v;
                a = op === '+' ? a + add : a - add;
            }
            return a;
        }
        try {
            const v = expr();
            if (i !== t.length || !isFinite(v)) return null;
            return Math.round(v * 100) / 100;
        } catch (_) { return null; }
    }
    // true when the box held a sum (worked out or marked wrong)
    function solve(el) {
        const v = desc.get.call(el);
        if (!isSum(v)) { el.classList.remove('iba-money-bad'); return false; }
        const n = calc(v);
        if (n == null) {
            el.classList.add('iba-money-bad');
            el.title = 'This sum cannot be worked out. Use numbers with + - x / and %';
            return true;
        }
        el.classList.remove('iba-money-bad');
        if (el.title && /cannot be worked out/.test(el.title)) el.title = '';
        desc.set.call(el, full(String(n)));
        // same as typing the answer: Invoice Value still copies to Amount Paid
        // (Invoice Entry), Amount Paid never copies back to Invoice Value
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }
    document.addEventListener('keydown', (e) => {
        const el = e.target;
        if (e.key !== 'Enter' || !isMoney(el) || !isSum(desc.get.call(el))) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        solve(el);
        try { el.select(); } catch (_) {}
    }, true);

    // leaving the box: 100,000.00
    document.addEventListener('blur', (e) => {
        const el = e.target;
        if (!isMoney(el)) return;
        if (solve(el)) return;
        const v = desc.get.call(el); if (v) desc.set.call(el, full(v));
    }, true);

    // the old focus helper removed the commas while editing: keep them, just select
    const origClean = window.cleanCurrencyField;
    window.cleanCurrencyField = function (input) {
        if (isMoney(input)) { try { input.select(); } catch (_) {} return; }
        if (typeof origClean === 'function') return origClean.apply(this, arguments);
    };

    // p792: a wrong sum stays as typed (red edge) so the save refuses it,
    // instead of the old formatter keeping only its first number
    const origFormat = window.formatCurrencyField;
    window.formatCurrencyField = function (input) {
        if (isMoney(input) && isSum(desc.get.call(input))) return;
        if (typeof origFormat === 'function') return origFormat.apply(this, arguments);
    };

    function start() {
        wrapAll();
        const body = document.getElementById('im-batch-table-body');
        if (body) new MutationObserver(() => wrapAll(body)).observe(body, { childList: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.ibaMoney = { full: full, typed: typed, calc: calc };

    // wrong sum: red edge until fixed
    const st = document.createElement('style');
    st.textContent = 'input.iba-money-bad{outline:2px solid #ef4444 !important;outline-offset:1px}';
    (document.head || document.documentElement).appendChild(st);
})();
