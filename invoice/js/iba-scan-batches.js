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
  function collect(workflow) {
    const rows = workflow.collect().map((row) => ({ ...row, name: String(row.name || '').trim().replace(/\.pdf$/i, '') + '.pdf' }));
    if (!rows.length || rows.some((row) => row.name === '.pdf')) throw new Error('The list has no usable PDF names.');
    if (new Set(rows.map((row) => row.name.toLowerCase())).size !== rows.length) throw new Error('The list has duplicate PDF names. Review it before scanning.');
    return rows;
  }
  async function start(kind, workflow) {
    if (!primary()) throw new Error('Start scan batches on the primary office PC.');
    if (starting.has(kind)) throw new Error('This scan batch is already starting.');
    const state = get(kind);
    if (!state || state.id) throw new Error(state?.id ? 'A scan batch is already running.' : 'Review and save the scan list first.');
    if (JSON.stringify(collect(workflow)) !== JSON.stringify(state.rows)) throw new Error('The queue changed. Discard the saved list and review it again.');
    starting.add(kind);
    try {
      const reply = await request(kind, 'start', { names: state.rows.map((row) => row.name) });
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
      } else if (result.state === 'blocked') {
        save(kind, null);
      }
      if (current?.kind === kind) current.status.textContent = result.error || (result.state === 'complete' ? `${result.count} PDFs moved to OneDrive.` : `${result.count} of ${result.expected} PDFs detected.`);
      if (current?.kind === kind && result.state !== 'waiting') current.actions.replaceChildren();
    } catch (error) {
      if (current?.kind === kind) current.status.textContent = error.message;
      if (error.message.includes('no longer active')) {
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
    dialog.style.cssText = 'max-width:min(760px,92vw);max-height:80vh;padding:24px;border:0;border-radius:12px';
    dialog.innerHTML = `<h2>${kind === 'srv' ? 'Sami · SRV Releases' : 'INV scan batch'}</h2><p>Confirm the file order, then press Start before scanning. The batch moves automatically when the count is correct and stable.</p><ol></ol><p role="status"></p><div class="iba-scan-actions"></div><button type="button" data-close>Close</button>`;
    document.body.appendChild(dialog);
    const ui = { kind, dialog, status: dialog.querySelector('[role="status"]'), actions: dialog.querySelector('.iba-scan-actions') };
    current = ui;
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => { if (current === ui) current = null; dialog.remove(); });
    let state = get(kind), plan = [];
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
      dialog.querySelector('ol').innerHTML = list.map((row) => `<li>${esc(row.name)} · PO ${esc(row.po)} · ${esc(row.ref)}</li>`).join('');
      ui.actions.replaceChildren();
      if (state?.id) {
        action('Cancel batch', async () => { await request(kind, 'cancel', { id: state.id }); save(kind, null); publishStatus(kind, null); notify(kind, ''); dialog.close(); });
      } else if (state) {
        action('Start', async () => {
          state = await start(kind, workflow);
          render(); ui.status.textContent = `Ready to scan ${state.rows.length} PDFs in order.`;
        });
        action('Discard list', () => { save(kind, null); publishStatus(kind, null); state = null; plan = []; render(); plan = collect(workflow); render(); });
      } else if (plan.length) {
        action('Confirm and save list', () => { state = { rows: plan }; save(kind, state); publishStatus(kind, { state: 'saved', expected: plan.length }); render(); ui.status.textContent = `${plan.length} PDFs expected. Press Start before scanning.`; });
      }
    }
    try { if (!state) plan = collect(workflow); render(); } catch (error) { ui.status.textContent = error.message; }
    dialog.showModal();
    if (state?.id) void poll(kind);
  }
  setInterval(() => { if (primary()) { void poll('inv'); void poll('srv'); } }, 5000);
  window.ibaScanBatches = { open, start, status(kind) {
    const saved = get(kind);
    return progress.get(kind) || (saved ? { state: saved.id ? 'waiting' : 'saved', count: 0, expected: saved.rows.length } : null);
  } };
})();
