/* 18.0.0 patch 842 (martin, 2-Jan-2027): the PIT STOP before CEO Approval.
   With the "CEO Approval (phone)" switch On, a COO approved invoice no longer goes straight to the MD. Rafi / Ana still put the
   COO ESN into the invoice PDF, then the invoice waits here: status CEO Approval, attention = the Super Admin, ceoHold = {at, by, esn}.
   The MD does not see it (iba-approvals canDecide skips ceoHold).
   Here martin sorts them: vendors with 2+ invoices = one vendor summary note, the rest = single, grouped by site.
   He can move an invoice to another note or to Single, open it in Invoice Entry to fix it, untick what is not ready,
   then Send ticked to CEO Approval: note names saved, ceoHold cleared, attention = the MD (or the Super Admin in Test mode).
   Switch Off (paper) = no pit stop, same as before.
   Doors: COO Approved Print window tab "Pit stop", office command "pit stop". */
(function () {
  'use strict';
  const VERSION = '18.0.0-p842';
  const G = (n) => { try { return eval('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (v) => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
  const invDb = () => G('invoiceDb') || window.invoiceDb || null;
  const me = () => { const u = G('currentApprover') || window.currentApprover || {}; return String(u.Name || 'Irwin').trim(); };
  const isSuper = () => { try { const f = G('imIsCurrentUserSuperAdmin'); return !window.ibaTestAs && typeof f === 'function' && !!f(); } catch (_) { return false; } };
  const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
  const money = (v) => num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amt = (r) => (r.amountPaid != null && String(r.amountPaid).trim() !== '' ? r.amountPaid : r.invValue);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const stamp = () => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + '-' + d.getFullYear(); };
  const SINGLE = '__single__';

  function poInfo(r) {
    let p = null; try { const all = G('allPOData'); p = (all && all[r.po]) || null; } catch (_) {}
    const ok = (v) => { const s = String(v == null ? '' : v).trim(); return s && !/^(undefined|null|nan)$/i.test(s) ? s : ''; };
    return { vendor: ok(p && (p['Supplier Name'] || p['Supplier'])) || ok(r.vendorName || r.vendor_name || r.vendor) || 'Vendor not found',
             site: ok(p && p['Project ID']) || ok(r.site || r.site_name || r.siteName) };
  }
  const held = (r) => !!r && norm(r.status) === 'ceo approval' && !!r.ceoHold;
  const noteOf = (r) => { try { return String((window.ibaSumNoteOf ? window.ibaSumNoteOf(r) : r.summaryNote) || '').trim(); } catch (_) { return String(r.summaryNote || '').trim(); } };
  const kid = (r) => r.po + '/' + r.key;

  function flatten(data) { const out = []; Object.keys(data || {}).forEach((po) => { const g = data[po]; if (g && typeof g === 'object') Object.keys(g).forEach((key) => { const v = g[key]; if (v && typeof v === 'object') out.push(Object.assign({}, v, { po, key })); }); }); return out; }
  async function loadRows(fresh) {
    if (!fresh) { try { const o = window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows(); if (o && o.length) return o; } catch (_) {} }
    if (typeof window.ibaInvoiceEntriesLoad !== 'function') throw new Error('The invoice list is not available on this page.');
    const r = await window.ibaInvoiceEntriesLoad(); return flatten(r && r.data);
  }
  function count(rows) { try { return (rows || (window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows()) || []).filter(held).length; } catch (_) { return 0; } }

  // ---- the plan: pick[kid] = note name or SINGLE (martin can change it); tick[kid] = send or not
  let rowsNow = [], pick = {}, tick = {}, busy = '', msg = '', host = null;
  function propose() {
    const byV = new Map();
    rowsNow.forEach((r) => { const v = poInfo(r).vendor, k = norm(v); if (!byV.has(k)) byV.set(k, { vendor: v, rows: [] }); byV.get(k).rows.push(r); });
    const names = new Set();
    byV.forEach((g) => {
      const olds = [...new Set(g.rows.map(noteOf).filter(Boolean))];
      let name = '';
      if (g.rows.length > 1) {
        name = olds.find((n) => g.rows.filter((r) => norm(noteOf(r)) === norm(n)).length > 1) || '';
        if (!name) { const pre = g.vendor.replace(/\s+/g, ' ').slice(0, 16).trimEnd(); name = pre + ' ' + stamp(); let i = 2; while (names.has(norm(name))) name = pre + ' ' + i++ + ' ' + stamp(); }
        names.add(norm(name));
      }
      g.rows.forEach((r) => { if (pick[kid(r)] == null) pick[kid(r)] = name || SINGLE; if (tick[kid(r)] == null) tick[kid(r)] = true; });
    });
  }
  function groups() {
    const notes = new Map(), singles = new Map();
    rowsNow.forEach((r) => {
      const p = pick[kid(r)] || SINGLE;
      if (p !== SINGLE) { if (!notes.has(p)) notes.set(p, { note: p, vendor: poInfo(r).vendor, rows: [] }); notes.get(p).rows.push(r); }
      else { const s = poInfo(r).site || 'No site'; if (!singles.has(s)) singles.set(s, { site: s, rows: [] }); singles.get(s).rows.push(r); }
    });
    const bySite = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true });
    return { notes: [...notes.values()].sort((a, b) => a.vendor.localeCompare(b.vendor)), singles: [...singles.values()].sort((a, b) => bySite(a.site, b.site)) };
  }
  function noteOptions(r) { // notes of the same vendor + a new note for that vendor + Single
    const v = norm(poInfo(r).vendor), mine = pick[kid(r)];
    const same = [...new Set(rowsNow.filter((x) => norm(poInfo(x).vendor) === v).map((x) => pick[kid(x)]).filter((n) => n && n !== SINGLE))];
    const fresh = poInfo(r).vendor.replace(/\s+/g, ' ').slice(0, 16).trimEnd() + ' ' + stamp();
    if (!same.includes(fresh)) same.push(fresh);
    if (mine && mine !== SINGLE && !same.includes(mine)) same.unshift(mine);
    return `<select data-ps-note aria-label="Summary note for PO ${esc(r.po)}">${same.map((n) => `<option value="${esc(n)}"${n === mine ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="${SINGLE}"${mine === SINGLE ? ' selected' : ''}>Single (no note)</option></select>`;
  }
  function rowHtml(r, showVendor) {
    const i = poInfo(r), on = tick[kid(r)] !== false;
    return `<tr data-k="${esc(kid(r))}" class="${on ? '' : 'off'}"><td><input type="checkbox" data-ps-tick ${on ? 'checked' : ''} ${busy ? 'disabled' : ''} aria-label="Send PO ${esc(r.po)}"></td><td><b>${esc(r.po)}</b></td><td>${esc(r.invNumber || '')}</td>${showVendor ? `<td>${esc(i.vendor)}</td>` : ''}<td>${esc(i.site)}</td><td class="n">${esc(money(amt(r)))}</td><td>${noteOptions(r)}</td><td><button type="button" data-ps-edit ${busy ? 'disabled' : ''}>Edit</button></td></tr>`;
  }
  function paint() {
    if (!host) return;
    const g = groups(), n = rowsNow.filter((r) => tick[kid(r)] !== false).length, tot = rowsNow.filter((r) => tick[kid(r)] !== false).reduce((a, r) => a + num(amt(r)), 0);
    host.querySelector('.bar').innerHTML = `<span>${rowsNow.length} waiting · ${g.notes.length} vendor note${g.notes.length === 1 ? '' : 's'} · ${g.singles.reduce((a, s) => a + s.rows.length, 0)} single</span><span class="sp"></span>`
      + `<button type="button" data-ps="reload" ${busy ? 'disabled' : ''}>Refresh</button>${rowsNow.length ? `<button type="button" data-ps="tickall" ${busy ? 'disabled' : ''}>${n === rowsNow.length ? 'Untick all' : 'Tick all'}</button>` : ''}`
      + `<button type="button" class="go" data-ps="send" ${busy || !n ? 'disabled' : ''}>${busy ? esc(busy) : `Send to CEO Approval (${n} · QAR ${esc(money(tot))})`}</button>`;
    const m = host.querySelector('.msg'); m.innerHTML = msg; m.hidden = !msg; m.className = 'msg' + (/not |could not|problem/i.test(msg) ? ' bad' : '');
    const th = (v) => `<thead><tr><th></th><th>PO</th><th>Invoice</th>${v ? '<th>Vendor</th>' : ''}<th>Site</th><th class="n">Amount</th><th>Summary note</th><th></th></tr></thead>`;
    const sum = (rs) => money(rs.reduce((a, r) => a + num(amt(r)), 0));
    host.querySelector('.tb').innerHTML = !rowsNow.length ? '<div class="empty">Nothing in the pit stop. COO approved invoices wait here (CEO Approval on phone switch On) until you send them to CEO Approval.</div>'
      : (g.notes.length ? '<h4>Vendor summary notes</h4>' + g.notes.map((x) => `<section><div class="gh"><b>${esc(x.vendor)}</b> · ${esc(x.note)} · ${x.rows.length} invoice${x.rows.length === 1 ? '' : 's'} · QAR ${esc(sum(x.rows))}${x.rows.length < 2 ? ' <span class="warn">only 1 invoice: pick Single or add another</span>' : ''}</div><table>${th(false)}<tbody>${x.rows.map((r) => rowHtml(r, false)).join('')}</tbody></table></section>`).join('') : '')
      + (g.singles.length ? '<h4>Single invoices · by site</h4>' + g.singles.map((x) => `<section><div class="gh"><b>Site ${esc(x.site)}</b> · ${x.rows.length} invoice${x.rows.length === 1 ? '' : 's'} · QAR ${esc(sum(x.rows))}</div><table>${th(true)}<tbody>${x.rows.map((r) => rowHtml(r, true)).join('')}</tbody></table></section>`).join('') : '');
  }
  async function reload(fresh) {
    busy = 'Reading…'; paint();
    try { rowsNow = (await loadRows(fresh)).filter(held).sort((a, b) => poInfo(a).vendor.localeCompare(poInfo(b).vendor) || String(a.po).localeCompare(String(b.po), 'en', { numeric: true })); const live = new Set(rowsNow.map(kid)); Object.keys(pick).forEach((k) => { if (!live.has(k)) { delete pick[k]; delete tick[k]; } }); propose(); msg = ''; }
    catch (e) { msg = 'The list could not be read: ' + esc(e.message || e); }
    busy = ''; paint();
  }
  async function sendOne(r, note, ceo) {
    const d = invDb(); if (!d) throw new Error('no connection to the invoice database');
    const ref = d.ref(`invoice_entries/${r.po}/${r.key}`), at = Date.now(), hk = ref.child('history').push().key;
    let prevAtt = '';
    const res = await ref.transaction((cur) => {
      if (!cur) return cur;
      if (!held(cur)) return; // moved on meanwhile: leave it
      prevAtt = cur.attention || '';
      const out = Object.assign({}, cur, { ceoHold: null, attention: ceo || cur.attention || '', statusChangedAt: at, statusQueueAt: at, approvalRequestedAt: at, updatedAt: at, lastUpdated: at, updatedBy: me() });
      if (note) out.summaryNote = note; else if (pick[kid(r)] === SINGLE && noteOf(cur)) out.summaryNote = null;
      out.history = Object.assign({}, cur.history, { [hk]: { action: 'CEO Approval', by: me(), timestamp: at, note: `Sent from the pit stop to CEO Approval${ceo ? ' (' + ceo + ')' : ''}${note ? ' in summary note ' + note : ' as single'}.` } });
      return out;
    }, undefined, false);
    if (!res.committed || !res.snapshot.exists()) throw new Error('no longer in the pit stop');
    const inv = res.snapshot.val();
    if (held(inv)) throw new Error('no longer in the pit stop');
    if (note) { try { await window.saveInvoiceNoteToIndex?.(note, { po: r.po, invoiceKey: r.key, vendor: poInfo(r).vendor, status: 'CEO Approval', invValue: inv.invValue, source: 'pit-stop' }); } catch (_) {} }
    try { await G('updateInvoiceTaskLookup')?.(r.po, r.key, inv, prevAtt); } catch (e) { console.warn('[pit stop] task lookup', r.po, e); }
    try { G('updateLocalInvoiceCache')?.(r.po, r.key, inv); } catch (_) {}
    try { const o = window.ibaOffice && window.ibaOffice.dna && window.ibaOffice.dna.rows(); const x = o && o.find((y) => String(y.po) === String(r.po) && String(y.key) === String(r.key)); if (x) Object.assign(x, inv, { po: x.po, key: x.key }); } catch (_) {}
  }
  async function sendTicked() {
    const L = rowsNow.filter((r) => tick[kid(r)] !== false); if (!L.length || busy) return;
    const lone = groups().notes.filter((g) => g.rows.filter((r) => tick[kid(r)] !== false).length === 1);
    const fixedAtt = G('imBatchFixedAttentionForStatus'); const ceo = String((typeof fixedAtt === 'function' && fixedAtt('CEO Approval')) || '').trim();
    if (!confirm(`Send ${L.length} invoice${L.length === 1 ? '' : 's'} to CEO Approval${ceo ? ' (' + ceo + ')' : ''}?${lone.length ? `\n\n${lone.length} note${lone.length === 1 ? ' has' : 's have'} only 1 ticked invoice: ${lone.map((g) => g.note).join(', ')}.` : ''}\n\nUnticked invoices stay in the pit stop.`)) return;
    let ok = 0; const bad = [];
    for (const [i, r] of L.entries()) {
      busy = `Sending ${i + 1} of ${L.length}…`; paint();
      const p = pick[kid(r)]; try { await sendOne(r, p && p !== SINGLE ? p : '', ceo); ok++; } catch (e) { bad.push('PO ' + r.po + ' ' + (r.invNumber || '') + ': ' + (e.message || e)); }
    }
    window.__imInvoiceReportingDirty = true;
    try { window.ibaOffice?.dna?.log?.(`<b>Pit stop</b>: ${ok} invoice${ok === 1 ? '' : 's'} sent to CEO Approval${ceo ? ' (' + esc(ceo) + ')' : ''}.`); } catch (_) {}
    busy = ''; await reload(true);
    msg = `Sent ${ok} of ${L.length} to CEO Approval.` + (bad.length ? ' Problem: ' + esc(bad.join(' · ')) : ''); paint();
  }
  async function edit(r) {
    close();
    try {
      if (typeof window.ibaOpenShellPage === 'function') await window.ibaOpenShellPage('im-invoice-entry');
      if (typeof handlePOSearch === 'function') await handlePOSearch(r.po);
      setTimeout(() => { try { if (typeof populateInvoiceFormForEditing === 'function') populateInvoiceFormForEditing(r.key); } catch (e) { console.warn('[pit stop] open invoice', e); } }, 600);
    } catch (e) { alert('Could not open PO ' + r.po + ': ' + ((e && e.message) || e)); }
  }

  const CSS = `.iba-ps{position:fixed;inset:0;z-index:2147482600;background:rgba(6,12,20,.55);display:flex;align-items:center;justify-content:center;font:14px/1.4 system-ui,Segoe UI,Arial,sans-serif;color:#E8EEF5}
  .iba-ps .w{width:min(1180px,96vw);max-height:92vh;display:flex;flex-direction:column;background:#141C27;border:1px solid #2A3A4E;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
  .iba-ps header{display:flex;gap:12px;align-items:flex-start;padding:14px 18px;border-bottom:1px solid #2A3A4E}.iba-ps header>div{flex:1}.iba-ps header small{color:#9FB0C3}
  .iba-ps .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 18px;border-bottom:1px solid #2A3A4E}.iba-ps .bar .sp{flex:1}
  .iba-ps button,.iba-ps select{font:inherit;border:1px solid #3A4C63;background:#1E2A3A;color:#E8EEF5;border-radius:9px;padding:5px 10px;cursor:pointer}
  .iba-ps button:hover:not(:disabled){border-color:#3FD1C1}.iba-ps button:disabled{opacity:.5;cursor:default}
  .iba-ps button.go{background:#168C7E;border-color:#1FB3A2;color:#fff;font-weight:700}
  .iba-ps .msg{padding:8px 18px;color:#BFF5EE}.iba-ps .msg.bad{color:#FFB4A8}
  .iba-ps .tb{overflow:auto;padding:4px 18px 16px}.iba-ps h4{margin:14px 0 6px;color:#3FD1C1;font-size:13px;text-transform:uppercase;letter-spacing:.04em}
  .iba-ps section{margin:0 0 12px;border:1px solid #2A3A4E;border-radius:12px;overflow:hidden}.iba-ps .gh{padding:8px 10px;background:#1A2533}.iba-ps .warn{color:#FFC58A;font-size:12px}
  .iba-ps table{width:100%;border-collapse:collapse;color:inherit;font:inherit}.iba-ps th{text-align:left;font-weight:600;color:#9FB0C3;padding:6px;border-bottom:1px solid #33445A;font-size:12.5px}
  .iba-ps td{padding:6px;border-bottom:1px solid #243244;vertical-align:middle}.iba-ps .n{text-align:right}.iba-ps tr.off td{opacity:.45}
  .iba-ps .empty{padding:28px;text-align:center;color:#9FB0C3}.iba-ps input[type=checkbox]{width:17px;height:17px;accent-color:#3FD1C1}`;
  function close() { if (host) { host.remove(); host = null; } document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape' && host && !busy) { e.stopPropagation(); close(); } }
  async function open() {
    if (!isSuper()) { alert('The pit stop is for the Super Admin.'); return; }
    if (!document.getElementById('iba-ps-css')) { const s = document.createElement('style'); s.id = 'iba-ps-css'; s.textContent = CSS; document.head.appendChild(s); }
    close(); msg = '';
    host = document.createElement('div'); host.className = 'iba-ps'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-label', 'Pit stop before CEO Approval');
    host.innerHTML = '<div class="w"><header><div><b>Pit stop · before CEO Approval</b><br><small>COO approved invoices (ESN already in the PDF) wait here. Check the notes, move an invoice to another note or to Single, Edit to fix it, untick what is not ready, then Send to CEO Approval.</small></div><button type="button" data-ps="close" aria-label="Close">✕</button></header><div class="bar"></div><div class="msg" hidden></div><div class="tb"></div></div>';
    document.body.appendChild(host); document.addEventListener('keydown', onKey, true);
    host.addEventListener('click', (e) => {
      if (e.target === host && !busy) return close();
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const tr = b.closest('tr'), r = tr && rowsNow.find((x) => kid(x) === tr.dataset.k);
      if (b.hasAttribute('data-ps-edit') && r) return edit(r);
      const a = b.dataset.ps;
      if (a === 'close') { if (!busy) close(); return; }
      if (a === 'reload') return reload(true);
      if (a === 'tickall') { const all = rowsNow.every((x) => tick[kid(x)] !== false); rowsNow.forEach((x) => { tick[kid(x)] = !all; }); return paint(); }
      if (a === 'send') return sendTicked();
    });
    host.addEventListener('change', (e) => {
      const tr = e.target.closest('tr'); if (!tr) return;
      if (e.target.matches('[data-ps-tick]')) { tick[tr.dataset.k] = e.target.checked; return paint(); }
      if (e.target.matches('[data-ps-note]')) { pick[tr.dataset.k] = e.target.value; return paint(); }
    });
    paint(); await reload(false);
  }
  window.ibaPitStop = { VERSION, open, count, held, _test: { groups, pick: () => pick, tick: () => tick, rows: () => rowsNow } };
})();
