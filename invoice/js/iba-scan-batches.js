(function () {
  'use strict';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const notices = new Map(), polling = new Set(), progress = new Map();
  const starting = new Set();
  const key = (kind) => `iba-scan-batch:${window.ibaSessionLock.id()}:${kind}`;
  function get(kind) { try { return JSON.parse(localStorage.getItem(key(kind)) || 'null'); } catch (_) { return null; } }
  function save(kind, state) { if (state) localStorage.setItem(key(kind), JSON.stringify(state)); else localStorage.removeItem(key(kind)); }
  const primary = () => !!window.ibaSessionLock?.isPrimary();
  const request = (kind, action, fields = {}) => window.ibaOfficePrint.scanBatch({ kind, action, ...fields });
  let current = null;
  function publishStatus(kind, state) {
    if (JSON.stringify(progress.get(kind)) === JSON.stringify(state)) return;
    if (state) progress.set(kind, state); else progress.delete(kind);
    window.dispatchEvent(new CustomEvent('iba:scan-batch-status', { detail: { kind } }));
  }
  function scanName(kind, value) {
    const name = kind === 'inv' ? normalizeScanPdfName(value) : String(value || '').trim();
    return name.replace(/\.pdf$/i, '') + '.pdf';
  }
  function collect(kind, workflow) {
    const rows = workflow.collect().map((row) => ({ ...row, name: scanName(kind, row.name) }));
    if (!rows.length || rows.some((row) => row.name === '.pdf')) throw new Error('The list has no usable PDF names.');
    if (new Set(rows.map((row) => row.name.toLowerCase())).size !== rows.length) throw new Error('The list has duplicate PDF names. Review it before scanning.');
    return rows;
  }
  // p449 SRV OCR match details (any order) unless the batch is set to list order (p450)
  function validateNames(rows) {
    const issues = [];
    rows.forEach(({ name }, index) => {
      let reason;
      if (/[<>:"/\\|?*\x00-\x1f]/.test(name)) reason = 'contains a character Windows does not allow';
      else if (/^\s|[. ]\.pdf$/i.test(name)) reason = 'has a leading space or ends with a space or dot before .pdf';
      else if (/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])\./i.test(name)) reason = 'starts with a reserved Windows name';
      else if (name.length > 180) reason = 'exceeds the print helper’s 180-character limit';
      if (reason) issues.push(`Row ${index + 1} “${name}” ${reason}.`);
    });
    if (issues.length) throw new Error(issues.join(' '));
  }
  function arm(kind, state) {
    validateNames(state.rows);
    const match = state.mode !== 'order' && state.rows.every((row) => row.match) ? state.rows.map((row) => row.match) : undefined;
    // p481 (martin): which names are combined SRVs, so Multi_N.pdf scans pair with them (List order and OCR)
    const types = state.rows.map((row) => String(row.match?.type || ''));
    return request(kind, 'start', { names: state.rows.map((row) => row.name), match, types });
  }
  async function start(kind, workflow) {
    if (!primary()) throw new Error('Start scan batches on the primary office PC.');
    if (starting.has(kind)) throw new Error('This scan batch is already starting.');
    const state = get(kind);
    if (!state || state.id) throw new Error(state?.id ? 'A scan batch is already running.' : 'Review and save the scan list first.');
    const savedRows = state.rows.map((row) => ({ ...row, name: scanName(kind, row.name) }));
    const rows = collect(kind, workflow);
    if (JSON.stringify(rows) !== JSON.stringify(savedRows)) throw new Error('The queue changed. Discard the saved list and review it again.');
    starting.add(kind);
    try {
      // p449: SRV OCR naming (any order); p450 (martin): unless this batch is set to name by list order
      let reply;
      try { reply = await arm(kind, { ...state, rows }); }
      catch (error) { // p607: the SRV folder is checked here (Confirm and start), not when each invoice is sent
        if (kind === 'srv' && String(error.message).includes('destination file already exists')) throw new Error('This SRV name is already a PDF in DC Files\\SRV: ' + error.message.split(': ').pop() + '. Nothing was started. Check that PDF, then rename or remove it before you start again.');
        throw error;
      }
      state.rows = rows;
      state.id = reply.id; save(kind, state);
      if (workflow.started) {
        try { await workflow.started(); }
        catch (error) { await request(kind, 'cancel', { id: state.id }); delete state.id; save(kind, state); throw error; }
      }
      publishStatus(kind, { state: 'waiting', count: 0, expected: state.rows.length });
      return state;
    } finally { starting.delete(kind); }
  }

  function notify(kind, message) {
    const id = `iba-scan-alert-${kind}`;
    document.getElementById(id)?.remove();
    if (!message) { notices.delete(kind); return; }
    const alert = document.createElement('div');
    alert.id = id;
    alert.setAttribute('role', 'alert');
    alert.style.cssText = `position:fixed;inset:${kind === 'inv' ? 24 : 130}px 20px auto auto;margin:0;border:0;z-index:2147483000;max-width:min(460px,90vw);padding:16px;border-radius:10px;background:#feefc3;color:#24201a;box-shadow:0 4px 24px #0005`;
    alert.innerHTML = `<strong>${kind.toUpperCase()} scanner needs your attention</strong><p>${esc(message)}</p><button type="button">Dismiss</button>`;
    alert.querySelector('button').onclick = () => alert.remove();
    document.body.appendChild(alert);
    if (typeof alert.showPopover === 'function') { alert.setAttribute('popover', 'manual'); alert.showPopover(); }
    notices.set(kind, message);
  }

  async function poll(kind) {
    const state = get(kind);
    if (!state?.id || polling.has(kind) || !primary()) return;
    polling.add(kind);
    try {
      const result = await request(kind, 'status', { id: state.id });
      if (get(kind)?.id !== state.id) return;
      publishStatus(kind, result);
      if (result.error && notices.get(kind) !== result.error) notify(kind, result.error);
      if (!result.error && notices.has(kind)) notify(kind, '');
      if (result.state === 'complete') {
        save(kind, null);
        window.ibaToast?.(`Moved ${result.count} ${kind.toUpperCase()} PDFs to OneDrive.`);
        // p483 (martin): OCR never guesses; what it could not match stays in the scan folder for you to rename
        if (result.left?.length) notify(kind, `OCR renamed ${result.count} of ${result.expected}. Left in the scan folder for you to rename: ${result.left.join(', ')}. Names still to give: ${(result.leftNames || []).join(', ')}.`);
      } else if (result.state === 'blocked') {
        save(kind, null);
      }
      if (current?.kind === kind) current.status.textContent = result.error || (result.state === 'complete' ? `${result.count} of ${result.expected} PDFs moved to OneDrive.` : `${result.count} of ${result.expected} PDFs detected.`);
      if (current?.kind === kind && result.state !== 'waiting') current.actions.replaceChildren();
    } catch (err) {
      let error = err;
      // p476 (martin): the helper forgot the batch (helper restarted, or 8 h passed): start it again once with the
      // same list. Scans already in the scan folder count (helper p476). Already moved = 'destination exists' = stop.
      if (error.message.includes('no longer active') && !state.rearmed && get(kind)?.id === state.id) {
        try {
          const reply = await arm(kind, state);
          state.id = reply.id; state.rearmed = true; save(kind, state);
          if (current?.kind === kind) current.status.textContent = 'The print helper had lost this batch, so it was started again with the same list.';
          return;
        } catch (again) {
          error = again;
          if (error.message.includes('destination file already exists')) error = new Error('The print helper restarted, but these scans were already renamed and moved to OneDrive (' + error.message.split(': ').pop() + ' is there). Nothing else to do.');
        }
      }
      if (error.message.includes('no longer active') || error.message.includes('already renamed and moved')) {
        save(kind, null);
        publishStatus(kind, null);
        if (current?.kind === kind) current.actions.replaceChildren();
        if (notices.get(kind) !== error.message) notify(kind, error.message);
      }
    } finally { polling.delete(kind); }
  }

  function open(kind, workflow) {
    if (!primary()) return;
    if (current) { current.dialog.close(); current.dialog.remove(); }
    const dialog = document.createElement('dialog');
    dialog.className = 'iba-off-box iba-scan-review';
    dialog.setAttribute('aria-labelledby', 'iba-scan-review-title');
    dialog.innerHTML = `<header><h3 id="iba-scan-review-title">${kind === 'srv' ? 'Sami · SRV Releases' : 'Rina · Invoice scans'}</h3><button type="button" data-close>Close</button></header>
      <p>${kind === 'srv' ? 'Confirm this list, then press Start on Sami’s task card. Choose how the scans get their names below.' : 'Check the order and the count. Press Confirm and start, then scan or paste the invoices into 12 - Tempory scan\\03 - INV in this order. When the folder holds exactly this many new scans, Rina renames them and moves them to DC Files\\INVOICE.'}</p>
      <div class="iba-scan-table"><table><thead><tr><th scope="col">Order</th><th scope="col">PO</th><th scope="col">Invoice</th><th scope="col">PDF filename</th></tr></thead><tbody></tbody></table></div>
      ${kind === 'srv' || kind === 'inv' ? `<fieldset class="iba-scan-mode" style="border:1px solid rgba(120,202,207,.35);border-radius:10px;padding:8px 12px;margin:8px 0"><legend style="padding:0 6px;font-weight:700">Name the scans by</legend>
        <label style="display:block;margin:4px 0"><input type="radio" name="iba-scan-mode" value="ocr"> <b>OCR, any order</b>: ${kind === 'srv' ? 'the print helper reads page 1 (P.O. Number, or the vendor and POs of a combined summary).' : 'the print helper reads page 1 (printed PO, amount, vendor, invoice no.).'} Only sure matches are renamed; anything not matched stays in the scan folder and is listed for you to rename (e.g. 7 of 10 renamed).</label>
        <label style="display:block;margin:4px 0"><input type="radio" name="iba-scan-mode" value="order"> <b>List order</b> (backup, as before): scan exactly in the order of this list.${kind === 'srv' ? ' Combined SRVs may be scanned as <b>Multi_N.pdf</b> (second scanner profile): Scan_ files take the single names and Multi_ files the combined names, each in list order.' : ''}</label></fieldset>` : ''}
      <p role="status" class="iba-scan-status"></p><div class="iba-off-actions iba-scan-actions"></div>`;
    (document.getElementById('iba-office') || document.body).appendChild(dialog);
    const ui = { kind, dialog, status: dialog.querySelector('[role="status"]'), actions: dialog.querySelector('.iba-scan-actions') };
    current = ui;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => { if (current === ui) current = null; dialog.remove(); });
    let state = get(kind), plan = [];
    // p450 (martin): OCR or list order, chosen per batch (the last choice is remembered on this PC)
    const MODE_KEY = 'iba-scan-name-mode-' + kind;
    // p477: INV starts on List order until martin picks OCR once (then remembered); SRV starts on OCR
    const pickMode = () => { try { const m = localStorage.getItem(MODE_KEY); return m === 'order' || m === 'ocr' ? m : (kind === 'inv' ? 'order' : 'ocr'); } catch (_) { return kind === 'inv' ? 'order' : 'ocr'; } };
    const modeBox = dialog.querySelector('.iba-scan-mode');
    function paintMode() {
      if (!modeBox) return;
      const m = state?.mode || pickMode();
      modeBox.querySelectorAll('input').forEach((i) => { i.checked = i.value === m; i.disabled = !!state?.id; });
    }
    modeBox?.addEventListener('change', (e) => {
      const m = e.target.value === 'order' ? 'order' : 'ocr';
      try { localStorage.setItem(MODE_KEY, m); } catch (_) {}
      if (state && !state.id) { state.mode = m; save(kind, state); }
    });
    function action(label, callback) {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = label;
      button.onclick = async () => {
        button.disabled = true;
        try { await callback(); } catch (error) { ui.status.textContent = error.message; }
        finally { button.disabled = false; }
      };
      ui.actions.append(button, ' ');
    }
    function render() {
      const list = state?.rows || plan;
      paintMode();
      dialog.querySelector('tbody').innerHTML = list.map((row, index) => `<tr><td>${index + 1}</td><td><b>${esc(row.po)}</b></td><td>${esc(row.ref)}</td><td>${esc(row.name)}</td></tr>`).join('');
      ui.actions.replaceChildren();
      if (state?.id) {
        action('Cancel batch', async () => { await request(kind, 'cancel', { id: state.id }); save(kind, null); publishStatus(kind, null); notify(kind, ''); dialog.close(); });
      } else if (state) {
        if (kind === 'inv') action('Start', async () => {
          state = await start(kind, workflow);
          render(); ui.status.textContent = kind === 'srv' ? `Ready to scan ${state.rows.length} SRVs (any order).` : `Ready to scan ${state.rows.length} PDFs ${state.mode === 'ocr' ? '(any order, OCR)' : 'in order'}.`;
        });
        action('Discard list', () => { save(kind, null); publishStatus(kind, null); state = null; plan = []; render(); plan = collect(kind, workflow); render(); });
      } else if (plan.length && kind === 'inv') {
        // patch 372 (martin): the Rina set was already reviewed, so one press saves the order and starts the batch
        action(`Confirm and start (${plan.length})`, async () => {
          const saved = { rows: plan, mode: pickMode() };
          save(kind, saved); state = saved;
          try { state = await start(kind, workflow); }
          catch (error) { if (!get(kind)?.id) { save(kind, null); state = null; } throw error; }
          render();
          ui.status.textContent = `Waiting for ${state.rows.length} scans in 03 - INV. ${state.mode === 'ocr' ? 'Any order (OCR).' : 'Scan or paste them in this order.'} Scans already there count too.`;
          void poll(kind);
        });
        ui.actions.lastElementChild.classList.add('iba-off-save');
      } else if (plan.length) {
        action('Confirm and save list', () => {
          const saved = { rows: plan, mode: kind === 'srv' ? pickMode() : undefined };
          save(kind, saved); state = saved;
          publishStatus(kind, { state: 'saved', expected: plan.length });
          if (kind === 'srv') { dialog.close(); workflow.saved?.(); return; }
          render(); ui.status.textContent = `${plan.length} PDFs expected. Press Start. Scans already in the folder count too.`;
        });
        ui.actions.lastElementChild.classList.add('iba-off-save');
      }
    }
    try { if (!state) plan = collect(kind, workflow); render(); } catch (error) { ui.status.textContent = error.message; }
    dialog.showModal();
    if (state?.id) void poll(kind);
  }
  setInterval(() => { if (primary()) { void poll('inv'); void poll('srv'); } }, 5000);
  window.ibaScanBatches = { open, start, status(kind) {
    const saved = get(kind);
    return progress.get(kind) || (saved ? { state: saved.id ? 'waiting' : 'saved', count: 0, expected: saved.rows.length } : null);
  } };
})();
