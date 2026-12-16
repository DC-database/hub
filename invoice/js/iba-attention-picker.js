/* ==========================================================================
   js/iba-attention-picker.js  —  14.0.0 patch 8
   Invoice Entry > Attention: type to find a name, and the name you pick is
   the name that is saved.

   Why: the 14.0.0 Attention box (js/app-invoice-entry-search.js) is a plain
   button with a scroll list. When Invoice Management is opened from the side
   menu, the real Attention field behind it has no names in it, so the name
   picked in the box never reached the field:
     - a new invoice asked "Please select an 'Attention' person" again;
     - an edited invoice was saved with an EMPTY Attention, so it left the
       person's Active Task (this is why "For Approval" to yourself did not
       show up), and simply editing a note could wipe the Attention.
   Also, when an invoice was opened for editing, the box could show a
   suggested name instead of the invoice's own Attention.

   What this file does (no change to the save routine, statuses or rules):
     - the box always shows what will really be saved;
     - picking a name writes it into the real field (adding it if missing);
     - an invoice opened for editing keeps its own Attention until you change
       its status; the automatic suggestions (None, COO, CEO, Accounts, SRV
       person) still apply when the status changes, exactly as before;
     - the list has a search line: type part of a name, position or site;
       arrow keys + Enter pick, Esc closes. Typing on the closed box opens it.
   15.0.0 patch 1: manual override. The list used to hold only the people
   suggested for the status (For SRV: that site's SRV people; For IPC / IPC
   Application: QS; In Process: COO; CEO Approval: CEO; Report: Accounts), so
   anybody else could not be found ("No name matches"). The suggested people
   stay on top; everyone else follows under "Everyone else", so any person
   can be picked by hand, as in Batch Entry. The five statuses that save with
   no person (Under Review, For Summary, With Accounts, Pending, Report
   Approved) still offer only None.
   ========================================================================== */
(function () {
    'use strict';

    const VERSION = '18.0.0-p572';
    const $ = (id) => document.getElementById(id);
    // Status the loaded invoice was saved with; while the form still shows that
    // status, its own Attention is kept (no automatic suggestion over it).
    let holdStatus = null;

    function norm(s) { return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' '); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function choicesInst() {
        try { if (typeof imAttentionSelectChoices !== 'undefined' && imAttentionSelectChoices) return imAttentionSelectChoices; } catch (_) {}
        return window.imAttentionSelectChoices || null;
    }

    // Exactly what Add / Update will read (same order as app.js).
    function formValue() {
        let v = '';
        const c = choicesInst();
        try { if (c && typeof c.getValue === 'function') v = c.getValue(true) || ''; } catch (_) { v = ''; }
        if (Array.isArray(v)) v = v[0] || '';
        if (!v) {
            const s = $('im-attention');
            v = s ? s.value : '';
        }
        return String(v || '');
    }

    function ensureOption(select, value) {
        let opt = Array.prototype.find.call(select.options, (o) => o.value === value);
        if (!opt) {
            opt = document.createElement('option');
            opt.value = value;
            opt.textContent = value;
            select.appendChild(opt);
        }
        return opt;
    }

    // Put a name into the real Attention field (and its dropdown, when the
    // dropdown has been built).
    function writeAttention(value) {
        value = String(value || '').trim();
        const s = $('im-attention');
        if (!s) return;
        const c = choicesInst();
        if (!value) {
            if (c) { try { c.removeActiveItems(); } catch (_) {} }
            s.selectedIndex = -1;
            return;
        }
        if (c) {
            if (value === 'None' && typeof imClearAttentionToNone === 'function') {
                try { imClearAttentionToNone(c); } catch (_) {}
            } else {
                try { c.setChoiceByValue(value); } catch (_) {}
            }
            let got = '';
            try { got = c.getValue(true) || ''; } catch (_) {}
            if (got !== value) {
                try { c.setChoices([{ value: value, label: value === 'None' ? 'None (Clear Selection)' : value, selected: true }], 'value', 'label', false); } catch (_) {}
                try { c.setChoiceByValue(value); } catch (_) {}
            }
        }
        if (s.value !== value) {
            ensureOption(s, value);
            s.value = value;
        }
    }

    function namesState() {
        const st = window.ibaAttentionState;
        return (st && typeof st === 'object') ? st : { key: '', names: [], auto: '' };
    }

    function labelFor(value, names) {
        if (!value) return '';
        if (value === 'None') return 'None';
        const hit = (names || []).find((n) => n && n.value === value);
        return hit ? hit.label : value;
    }

    function currentStatus() {
        try { if (typeof ibaAttentionStatus === 'function') return ibaAttentionStatus(); } catch (_) {}
        const el = $('im-status');
        return el ? String(el.value || '').trim() : '';
    }

    function isNoneStatus(status) {
        try { if (typeof ibaNoneStatus === 'function') return ibaNoneStatus(status); } catch (_) {}
        return ['under review', 'for summary', 'with accounts', 'pending', 'report approved'].indexOf(norm(status)) !== -1;
    }

    function ensureBox() {
        const group = $('im-attention-group');
        if (!group) return null;
        const wrap = group.querySelector('.choices');
        if (wrap) wrap.style.setProperty('display', 'none', 'important');
        let box = $('iba-attention-visible');
        if (box && (box.tagName !== 'BUTTON' || !box.classList.contains('iba-attn-box'))) { box.remove(); box = null; }
        if (!box) {
            box = document.createElement('button');
            box.type = 'button';
            box.id = 'iba-attention-visible';
            box.className = 'iba-attn-box';
            box.setAttribute('aria-haspopup', 'listbox');
            box.innerHTML = '<span class="iba-attn-text"></span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
            group.appendChild(box);
        }
        // 18.0.0 patch 572: the box must hold exactly [name text][arrow]. If
        // anything wrote over it (old painter, other scripts) or added extra
        // pieces, the name had nowhere to go and the box showed only the arrow.
        const kids = box.children;
        if (kids.length !== 2 || !kids[0].classList.contains('iba-attn-text') || kids[1].tagName !== 'I') {
            box.innerHTML = '<span class="iba-attn-text"></span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';
        }
        if (box.getAttribute('style')) box.removeAttribute('style'); // the old painter's inline look beats the CSS
        return box;
    }

    // Replaces ibaPaintAttentionBox (called by the 14.0.0 timer every 0.4 s
    // while Invoice Entry is open).
    function paintBox() {
        const source = $('im-attention');
        const box = ensureBox();
        if (!source || !box) return;
        const state = namesState();
        if (state.key && box.getAttribute('data-applied') !== state.key) {
            const keyStatus = norm(String(state.key).split('|')[0]);
            const domStatus = norm(currentStatus());
            if (keyStatus !== domStatus) {
                // the names were worked out for an older status: wait for the next tick
            } else {
                box.setAttribute('data-applied', state.key);
                if (holdStatus !== null && keyStatus === holdStatus) {
                    holdStatus = null; // keep the invoice's own Attention
                } else {
                    holdStatus = null;
                    let next = '';
                    if (isNoneStatus(currentStatus())) next = 'None';
                    else if (state.auto) next = state.auto;
                    else {
                        const saved = formValue();
                        if (saved && saved !== 'None' && saved !== 'Select attention') next = saved;
                    }
                    if (next !== formValue()) writeAttention(next);
                }
            }
        }
        const value = formValue();
        // 18.0.0 patch 572 (martin): the box shows only the person's name; the
        // long "name - position - site" label stays in the list and the tooltip.
        const full = value ? (String(labelFor(value, state.names) || '').trim() || value) : '';
        const text = value ? value : 'Select attention';
        const span = box.querySelector('.iba-attn-text');
        if (span && span.textContent !== text) span.textContent = text;
        box.classList.toggle('is-empty', !value);
        box.setAttribute('data-value', value);
        box.title = value ? full : 'Choose who this invoice goes to';
        const menu = $('iba-attention-menu');
        box.setAttribute('aria-expanded', menu ? 'true' : 'false');
    }

    // ------------------------------------------------------------------
    // The list with a search line
    // ------------------------------------------------------------------
    // 15.0.0 patch 9: the same list can serve another field (Batch Entry rows).
    // ctx is null for the Invoice Entry box.
    let ctx = null;
    function anchorBox() { return ctx ? ctx.anchor : $('iba-attention-visible'); }
    function currentValue() { return ctx ? String(ctx.current || '') : formValue(); }

    let menuNames = [];
    let menuGroups = { suggested: 0, others: 0, status: "" };
    let activeIndex = -1;

    function closeMenu(focusBox) {
        const menu = $('iba-attention-menu');
        if (menu) menu.remove();
        window.removeEventListener('scroll', placeMenu, true);
        window.removeEventListener('resize', placeMenu);
        const box = anchorBox();
        if (box) box.setAttribute('aria-expanded', 'false');
        if (focusBox && box) { try { box.focus({ preventScroll: true }); } catch (_) { box.focus(); } }
        ctx = null;
    }

    function placeMenu(e) {
        const menu = $('iba-attention-menu');
        const box = anchorBox();
        if (!menu || !box) return;
        if (e && e.type === 'scroll' && e.target && menu.contains(e.target)) return;
        const r = box.getBoundingClientRect();
        if (!r.width) { closeMenu(false); return; }
        const width = Math.max(280, Math.round(r.width));
        const left = Math.min(Math.max(8, Math.round(r.left)), Math.max(8, window.innerWidth - width - 8));
        menu.style.width = width + 'px';
        menu.style.left = left + 'px';
        const spaceBelow = window.innerHeight - r.bottom - 12;
        const spaceAbove = r.top - 12;
        const wanted = Math.min(menu.scrollHeight || 360, 360);
        if (spaceBelow < Math.min(wanted, 240) && spaceAbove > spaceBelow) {
            menu.style.top = 'auto';
            menu.style.bottom = Math.round(window.innerHeight - r.top + 6) + 'px';
            menu.style.maxHeight = Math.max(160, Math.min(360, spaceAbove)) + 'px';
        } else {
            menu.style.bottom = 'auto';
            menu.style.top = Math.round(r.bottom + 6) + 'px';
            menu.style.maxHeight = Math.max(160, Math.min(360, spaceBelow)) + 'px';
        }
    }

    function splitLabel(item) {
        const value = String(item.value || '');
        let meta = String(item.label || '');
        if (meta.indexOf(value) === 0) meta = meta.slice(value.length);
        meta = meta.replace(/^\s*-\s*/, '').replace(/\s+-\s+/g, ' · ').trim();
        return { name: value === 'None' ? 'None' : value, meta: meta };
    }

    function highlight(text, words) {
        let html = esc(text);
        words.forEach((w) => {
            if (!w) return;
            const re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
            html = html.replace(re, '<mark>$1</mark>');
        });
        return html;
    }

    // 17.0.0 patch 14: every name shows its position and site (from the
    // approver list), and a name used by more than one user says so.
    function peopleIndex() {
        const idx = {};
        let map = {};
        try { if (typeof ibaApproverMap === 'function') map = ibaApproverMap() || {}; } catch (_) { map = {}; }
        Object.keys(map).forEach((k) => {
            const a = map[k];
            if (!a) return;
            const name = String(a.Name || a.Username || a.FullName || '').trim();
            if (!name) return;
            (idx[norm(name)] = idx[norm(name)] || []).push({ position: String(a.Position || '').trim(), site: String(a.Site || '').trim() });
        });
        return idx;
    }
    function uniq(list) { return list.filter((v, i) => v && list.indexOf(v) === i); }
    function enrich(list) {
        const idx = peopleIndex();
        const away = awayMap();
        return list.map((item) => {
            if (!item || item.value === 'None') return item;
            if (away[norm(item.value)]) item = Object.assign({}, item, { away: away[norm(item.value)].target });
            const info = idx[norm(item.value)] || [];
            if (!info.length) return item;
            const pos = uniq(info.map((x) => x.position)).join(' / ');
            const site = uniq(info.map((x) => x.site)).join(' / ');
            const fallback = /\(Fallback\)/.test(item.label || '') ? ' (Fallback)' : '';
            return Object.assign({}, item, {
                position: pos, site: site, dup: info.length,
                label: item.value + (pos ? ' - ' + pos : '') + (site ? ' - Site ' + site : '') + fallback
            });
        });
    }
    function siteNumbers(v) { return String(v || '').match(/\d+/g) || []; }
    // "173" or "site 173": the site number typed in the search line
    function siteQuery(q) {
        const m = String(q || '').trim().match(/^(?:site\s*)?(\d{2,5})$/i);
        return m ? m[1] : '';
    }
    function renderList(query) {
        const menu = $('iba-attention-menu');
        if (!menu) return;
        const list = menu.querySelector('.iba-attn-list');
        const empty = menu.querySelector('.iba-attn-empty');
        const words = norm(query).split(' ').filter(Boolean);
        const current = currentValue();
        const siteQ = siteQuery(query);
        let rows = siteQ
            ? menuNames.filter((item) => item.value !== 'None' && siteNumbers(item.site).indexOf(siteQ) !== -1)
                .sort((a, b) => String(a.position || '').localeCompare(String(b.position || '')) || String(a.value).localeCompare(String(b.value)))
            : menuNames.filter((item) => {
                const hay = norm(item.label + ' ' + item.value);
                return words.every((w) => hay.indexOf(w) !== -1);
            });
        if (words.length && !siteQ) {
            const first = words[0];
            rows = rows.slice().sort((a, b) => {
                const ag = a.other ? 1 : 0, bg = b.other ? 1 : 0;
                if (ag !== bg) return ag - bg;
                const as = norm(a.value).indexOf(first) === 0 ? 0 : 1;
                const bs = norm(b.value).indexOf(first) === 0 ? 0 : 1;
                return as - bs;
            });
        }
        // 17.0.0 patch 1: "None" is always on offer, and a name that is not
        // in the list can be typed and used as it is.
        const typed = String(query || '').replace(/\s+/g, ' ').trim();
        const extras = [];
        if (!menuNames.some((n) => n.value === 'None') && (!words.length || 'none'.indexOf(norm(typed)) === 0)) {
            extras.push({ value: 'None', label: 'None', extra: 'none' });
        }
        if (typed && !siteQ && norm(typed) !== 'none' && !rows.some((r) => norm(r.value) === norm(typed))) {
            extras.push({ value: typed, label: typed, extra: 'typed' });
        }
        rows = rows.concat(extras);
        const grouped = !siteQ && menuGroups.suggested > 0 && menuGroups.others > 0;
        list.innerHTML = rows.map((item, i) => {
            if (item.extra) {
                const sel = item.value === current;
                const head = (i === 0 || !rows[i - 1].extra) ? '<div class="iba-attn-group" role="presentation">Or</div>' : '';
                const name = item.extra === 'none' ? 'None' : 'Use \u201c' + esc(item.value) + '\u201d';
                const meta = item.extra === 'none' ? 'nobody handles it' : 'typed by hand';
                return head + '<button type="button" class="iba-attn-opt iba-attn-extra' + (sel ? ' is-selected' : '') + '" role="option" data-index="' + i + '" data-value="' + esc(item.value) + '" aria-selected="' + (sel ? 'true' : 'false') + '">' +
                    '<span class="iba-attn-name">' + name + '</span><span class="iba-attn-meta">' + meta + '</span>' +
                    (sel ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' : '') + '</button>';
            }
            const parts = splitLabel(item);
            const sel = item.value === current;
            let head = '';
            if (siteQ && i === 0) head = '<div class="iba-attn-group" role="presentation">Everyone at site ' + esc(siteQ) + ' (' + rows.filter((r) => !r.extra).length + ')</div>';
            if (grouped && i === 0 && !item.other) head = '<div class="iba-attn-group" role="presentation">Suggested' + (menuGroups.status ? ' for ' + esc(menuGroups.status) : '') + '</div>';
            if (grouped && item.other && (i === 0 || !rows[i - 1].other)) head = '<div class="iba-attn-group" role="presentation">Everyone else (manual choice)</div>';
            return head + '<button type="button" class="iba-attn-opt' + (sel ? ' is-selected' : '') + '" role="option" data-index="' + i + '" data-value="' + esc(item.value) + '" aria-selected="' + (sel ? 'true' : 'false') + '">' +
                '<span class="iba-attn-name">' + highlight(parts.name, words) + '</span>' +
                (parts.meta ? '<span class="iba-attn-meta">' + highlight(parts.meta, words) + '</span>' : '') +
                (item.away ? '<span class="iba-attn-dup is-away" title="On vacation: tasks should go to ' + esc(item.away) + '"><i class="fa-solid fa-umbrella-beach"></i> on vacation → ' + esc(item.away) + '</span>' : '') +
                (item.dup > 1 ? '<span class="iba-attn-dup" title="Tasks are sent by name, so all users with this name get them. Give each user a different name in the user list to tell them apart."><i class="fa-solid fa-triangle-exclamation"></i> ' + item.dup + ' users have this name</span>' : '') +
                (sel ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' : '') +
                '</button>';
        }).join('');
        list._rows = rows;
        if (empty) {
            empty.hidden = rows.length > 0;
            empty.textContent = siteQ ? ('Nobody is listed at site ' + siteQ) : menuNames.length ? ('No name matches "' + String(query || '').trim() + '"') : 'No names for this status';
        }
        const selIdx = rows.findIndex((r) => r.value === current);
        setActive(words.length ? 0 : (selIdx >= 0 ? selIdx : 0), true);
    }

    function setActive(i, scroll) {
        const menu = $('iba-attention-menu');
        if (!menu) return;
        const opts = menu.querySelectorAll('.iba-attn-opt');
        if (!opts.length) { activeIndex = -1; return; }
        activeIndex = Math.max(0, Math.min(i, opts.length - 1));
        opts.forEach((o, k) => o.classList.toggle('is-active', k === activeIndex));
        const input = menu.querySelector('input');
        if (input) input.setAttribute('aria-activedescendant', 'iba-attn-opt-' + activeIndex);
        opts.forEach((o, k) => { o.id = 'iba-attn-opt-' + k; });
        if (scroll) opts[activeIndex].scrollIntoView({ block: 'nearest' });
    }

    // 17.0.0 patch 1: remember a None picked on purpose, for the save check.
    function noteNone(value) {
        const none = value === 'None';
        if (ctx) {
            const card = ctx.anchor && ctx.anchor.closest ? ctx.anchor.closest('.batch-invoice-card') : null;
            if (!card) return;
            const st = card.querySelector('select[name="status"]');
            if (none) card.dataset.ibaNone = st ? st.value : '';
            else delete card.dataset.ibaNone;
            return;
        }
        window.ibaAttnExplicitNone = none ? { status: currentStatus() } : null;
    }

    // 17.0.0 patch 15: people on vacation (same rule as the automatic
    // hand-over, js/iba-vacation-handover.js). Picking one is stopped: the
    // replacement is offered instead, so a new task never goes to someone away.
    function awayMap() {
        const m = {};
        try {
            const h = window.ibaVacationHandover;
            const list = (h && typeof h.away === 'function') ? (h.away() || []) : [];
            list.forEach((x) => { if (x && x.name) m[norm(x.name)] = x; });
        } catch (_) {}
        return m;
    }
    function returnDate(name) {
        let map = {};
        try { if (typeof ibaApproverMap === 'function') map = ibaApproverMap() || {}; } catch (_) {}
        const a = Object.values(map).find((x) => x && norm(x.Name) === norm(name) && String(x.DateReturn || '').trim());
        return a ? String(a.DateReturn).trim() : '';
    }
    function vacationStop(value, onUse) {
        const away = awayMap()[norm(value)];
        if (!away) return false;
        const old = document.getElementById('iba-attn-away');
        if (old) old.remove();
        const back = returnDate(away.name);
        const same = (peopleIndex()[norm(away.name)] || []).length;
        const w = document.createElement('div');
        w.id = 'iba-attn-away';
        w.className = 'iba-pb-layer';
        w.innerHTML = '<div class="iba-pb-box" role="alertdialog" aria-modal="true" style="width:min(460px,100%)">' +
            '<div class="iba-pb-head"><b><i class="fa-solid fa-umbrella-beach"></i> ' + esc(away.name) + ' is on vacation</b><span>' + (back ? 'Back on ' + esc(back) : 'No return date set') + '</span></div>' +
            '<p class="iba-pb-sub">' + (away.noReplacement
                ? 'No replacement is set in ' + esc(away.name) + '\'s profile, so tasks for ' + esc(away.name) + ' go to <b>' + esc(away.target) + '</b>.'
                : 'Please give this task to the replacement, <b>' + esc(away.target) + '</b>.') + '</p>' +
            (same > 1 ? '<p class="iba-pb-sub" style="color:#FCD34D">' + same + ' users are named "' + esc(away.name) + '". Tasks are sent by name, so the system cannot tell them apart. Give one of them a different name in the user list (e.g. "' + esc(away.name) + ' K"), then pick the right one.</p>' : '') +
            '<div class="iba-pb-foot"><span></span><button type="button" data-x>Cancel</button><button type="button" data-use class="is-main">Use ' + esc(away.target) + '</button></div></div>';
        document.body.appendChild(w);
        const close = () => w.remove();
        w.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (e.target === w) return close();
            if (!b) return;
            close();
            if (b.hasAttribute('data-use')) onUse(away.target);
        });
        w.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
        const use = w.querySelector('[data-use]');
        if (use) setTimeout(() => use.focus(), 0);
        return true;
    }
    function pick(value) {
        if (value && value !== 'None') {
            const keep = ctx;
            if (vacationStop(value, (to) => { if (keep) ctx = keep; pick(to); })) { closeMenu(false); return; }
        }
        noteNone(value);
        if (ctx) {
            const c = ctx;
            closeMenu(true);
            try { c.onPick(value, (menuNames.find((n) => n.value === value) || {}).label || value); } catch (e) { console.warn('[attention] pick failed', e); }
            return;
        }
        writeAttention(value);
        holdStatus = null;
        const box = $('iba-attention-visible');
        if (box) box.setAttribute('data-applied', namesState().key || box.getAttribute('data-applied') || '');
        closeMenu(true);
        paintBox();
        try {
            const group = $('im-attention-group');
            if (group) group.classList.remove('im-invalid');
        } catch (_) {}
    }

    // 15.0.0 patch 9: open the list for another field.
    // opts: { suggested: [{value,label}], current, status, onPick(value,label) }
    function openFor(anchor, opts) {
        opts = opts || {};
        closeMenu(false);
        ctx = { anchor: anchor, current: opts.current || '', onPick: opts.onPick || function () {} };
        buildMenu(opts.suggested || [], opts.status || '', opts.initialQuery || '', anchor);
        // close on a click outside the list and its field
        const outside = (e) => {
            const menu = $('iba-attention-menu');
            if (!ctx || !menu) { document.removeEventListener('mousedown', outside, true); return; }
            if (menu.contains(e.target) || (anchor && anchor.contains(e.target))) return;
            document.removeEventListener('mousedown', outside, true);
            closeMenu(false);
        };
        setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
    }
    function isOpenFor(anchor) { return !!(ctx && ctx.anchor === anchor && $('iba-attention-menu')); }

    async function openMenu(initialQuery) {
        const box = ensureBox();
        if (!box) return;
        closeMenu(false);
        let state = namesState();
        try { if (typeof ibaPrepareAttention === 'function') state = await ibaPrepareAttention(); } catch (_) {}
        return buildMenu((state && state.names) || [], currentStatus(), initialQuery, box);
    }

    function buildMenu(suggestedList, status, initialQuery, box) {
        const suggested = (suggestedList || []).filter((n) => n && n.value).map((n) => Object.assign({}, n, { other: false }));
        let others = [];
        if (!isNoneStatus(status) && typeof ibaAllAttentionNames === 'function') {
            const have = {};
            suggested.forEach((n) => { have[norm(n.value)] = true; });
            try {
                others = (ibaAllAttentionNames() || []).filter((n) => n && n.value && !have[norm(n.value)])
                    .map((n) => Object.assign({}, n, { other: true }));
            } catch (_) { others = []; }
        }
        menuNames = enrich(suggested.concat(others));
        menuGroups = { suggested: suggested.length, others: others.length, status: status };
        const menu = document.createElement('div');
        menu.id = 'iba-attention-menu';
        menu.className = 'iba-attn-menu';
        menu.setAttribute('role', 'dialog');
        menu.setAttribute('aria-label', 'Choose attention');
        menu.innerHTML =
            '<div class="iba-attn-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>' +
            '<input type="text" autocomplete="off" spellcheck="false" placeholder="Type a name, position, or a site number (e.g. 173)" aria-label="Search names" role="combobox" aria-expanded="true" aria-controls="iba-attn-list"></div>' +
            '<div class="iba-attn-list" id="iba-attn-list" role="listbox"></div>' +
            '<div class="iba-attn-empty" hidden></div>';
        document.body.appendChild(menu);
        const input = menu.querySelector('input');
        input.value = initialQuery || '';
        renderList(input.value);
        placeMenu();
        window.addEventListener('scroll', placeMenu, true);
        window.addEventListener('resize', placeMenu);
        box.setAttribute('aria-expanded', 'true');

        input.addEventListener('input', () => { renderList(input.value); placeMenu(); });
        input.addEventListener('keydown', (e) => {
            const list = menu.querySelector('.iba-attn-list');
            const rows = (list && list._rows) || [];
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive(activeIndex + 1, true); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(activeIndex - 1, true); }
            else if (e.key === 'PageDown') { e.preventDefault(); setActive(activeIndex + 6, true); }
            else if (e.key === 'PageUp') { e.preventDefault(); setActive(activeIndex - 6, true); }
            else if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                const row = rows[activeIndex >= 0 ? activeIndex : 0];
                if (row) pick(row.value);
            } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
            else if (e.key === 'Tab') { closeMenu(false); }
        });
        menu.addEventListener('mousedown', (e) => {
            // keep the search line focused while clicking a name
            if (!e.target.closest('input')) e.preventDefault();
        });
        menu.addEventListener('click', (e) => {
            const opt = e.target.closest('.iba-attn-opt');
            if (!opt) return;
            e.preventDefault();
            e.stopPropagation();
            const list = menu.querySelector('.iba-attn-list');
            const rows = (list && list._rows) || [];
            const row = rows[Number(opt.getAttribute('data-index'))];
            pick(row ? row.value : opt.getAttribute('data-value'));
        });
        menu.addEventListener('mousemove', (e) => {
            const opt = e.target.closest('.iba-attn-opt');
            if (opt) { const i = Number(opt.getAttribute('data-index')); if (i !== activeIndex) setActive(i, false); }
        });
        setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); } const n = input.value.length; try { input.setSelectionRange(n, n); } catch (_) {} }, 0);
    }

    // Typing on the closed box opens the list with that letter.
    document.addEventListener('keydown', (e) => {
        const box = e.target && e.target.id === 'iba-attention-visible' ? e.target : null;
        if (!box) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openMenu(''); return; }
        if (e.key && e.key.length === 1 && e.key !== ' ') { e.preventDefault(); openMenu(e.key); }
    }, true);

    // ------------------------------------------------------------------
    // Keep the loaded invoice's Attention; start a new invoice clean
    // ------------------------------------------------------------------
    function wrapFormFunctions() {
        const origPopulate = window.populateInvoiceFormForEditing;
        if (typeof origPopulate === 'function' && !origPopulate.__ibaAttn) {
            const wrapped = function (invoiceKey) {
                const result = origPopulate.apply(this, arguments);
                try {
                    const editing = (typeof currentlyEditingInvoiceKey !== 'undefined') ? currentlyEditingInvoiceKey : null;
                    const inv = (typeof currentPOInvoices !== 'undefined' && currentPOInvoices) ? currentPOInvoices[invoiceKey] : null;
                    if (inv && editing === invoiceKey) {
                        const att = String(inv.attention || '').trim();
                        holdStatus = norm(inv.status || 'Under Review');
                        writeAttention(att || (isNoneStatus(inv.status) ? 'None' : ''));
                        const box = $('iba-attention-visible');
                        if (box) box.setAttribute('data-applied', '');
                        // the older routine fills the list a moment later; keep the
                        // invoice's own name once it is done
                        [250, 900].forEach((ms) => setTimeout(() => {
                            if (currentlyEditingInvoiceKey !== invoiceKey) return;
                            if (norm(currentStatus()) !== norm(inv.status || 'Under Review')) return;
                            if (att && formValue() !== att) writeAttention(att);
                        }, ms));
                        paintBox();
                    }
                } catch (err) { console.warn('[IBA attention] could not keep the invoice attention', err); }
                return result;
            };
            wrapped.__ibaAttn = true;
            window.populateInvoiceFormForEditing = wrapped;
        }
        const origReset = window.resetInvoiceForm;
        if (typeof origReset === 'function' && !origReset.__ibaAttn) {
            const wrappedReset = function () {
                const result = origReset.apply(this, arguments);
                try {
                    holdStatus = null;
                    if (!choicesInst()) writeAttention('');
                    const box = $('iba-attention-visible');
                    if (box) box.setAttribute('data-applied', '');
                    closeMenu(false);
                } catch (_) {}
                return result;
            };
            wrappedReset.__ibaAttn = true;
            window.resetInvoiceForm = wrappedReset;
        }
    }

    function install() {
        window.ibaWriteAttention = writeAttention;
        window.ibaPaintAttentionBox = paintBox;
        window.ibaOpenAttentionMenu = function () { return openMenu(''); };
        // the Invoice Entry timer and click handler close only their own list
        window.ibaCloseAttentionMenu = function () { if (ctx) return; closeMenu(false); };
        wrapFormFunctions();
        window.ibaAttentionPicker = { VERSION, formValue, writeAttention, paintBox, openMenu, closeMenu, openFor, isOpenFor };
        // 18.0.0 patch 572: own check, in case an older painter took over the
        // shared 0.4 s timer and left the box with only its arrow.
        if (!window.__ibaAttnGuard) {
            window.__ibaAttnGuard = setInterval(function () {
                const m = $('im-invoice-entry-modal');
                const box = $('iba-attention-visible');
                if (!m || m.classList.contains('hidden') || !box) return;
                if (window.ibaPaintAttentionBox !== paintBox) window.ibaPaintAttentionBox = paintBox;
                const span = box.querySelector('.iba-attn-text');
                if (!span || !span.textContent.trim() || box.getAttribute('style')) { try { paintBox(); } catch (_) {} }
            }, 700);
        }
    }

    install();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wrapFormFunctions, { once: true });
})();
