(function () {
  'use strict';
  const WAITING = 'For Accounts';
  const ACCOUNTS = 'With Accounts';
  const CEO = 'CEO Approval';
  const clean = (value) => String(value ?? '').trim();
  const norm = (value) => clean(value).toLowerCase();
  const address = (value) => clean(value).replace(/[.#$[\]\/\\]/g, '_').replace(/\s+/g, '_');
  const user = () => typeof currentApprover === 'undefined' ? null : currentApprover;
  const allowed = () => !!user()?.key && !window.ibaTestAs && typeof imIsCurrentUserSuperAdmin === 'function' && imIsCurrentUserSuperAdmin();
  const primary = () => allowed() && window.ibaSessionLock?.isPrimary();
  const mine = (record) => window.ibaApprovals?.namedForMe ? window.ibaApprovals.namedForMe(record.attention) : norm(record.attention) === norm(user()?.Name);
  const closed = /\b(?:cancelled|canceled|closed|voided|archived)\b|^(?:with accounts|paid|complete paid|fully paid|partially paid|completed|done|original po|epicore? close)\b/;
  const canSend = (status) => !!norm(status) && !closed.test(norm(status).replace(/[_-]+/g, ' '));
  const canRelease = (record) => allowed() && canSend(record?.status);
  const fileName = (name) => clean(name).replace(/\.pdf$/i, '') + '.pdf';
  const exactMatch = (expected, found) => !!found && norm(fileName(expected)) === norm(found);
  function changed(record, message) {
    const error = new Error(message);
    error.accountsRecordChanged = true;
    error.accountsRecord = record || null;
    return error;
  }

  function qatarDate(at) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
    return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  }

  function makeSrv(po, current) {
    // p409 (martin): always a fresh SRV name. An invoice sent to Accounts before and pulled back kept its old name and
    // the old PDF moved it straight to With Accounts.
    const poData = typeof allPOData === 'undefined' ? {} : allPOData?.[po] || {};
    if (clean(window.ibaSumNoteOf?.(current))) {
      const vendor = current.vendor || current.vendor_name || current.vendorName || poData['Supplier Name'] || poData['Supplier Name:'] || poData.Supplier;
      return normalizeScanPdfName(window.ibaNotesToAcc?.srvFor(vendor));
    }
    const site = poData['Project ID'] || current.site || current.site_name;
    if (!site || !current.invEntryID) return '';
    const { year, month, day } = qatarDate(Date.now());
    const vendor = truncateNameText(poData['Supplier Name'] || current.vendorName || current.vendor_name || '', 21) || 'Vendor';
    return normalizeScanPdfName(`${year}${month}${day}-${po}-${normalizeNameText(current.invEntryID)}-${normalizeNameText(site)}-${vendor}`);
  }

  function refresh() {
    try { window.ibaApprovals?.refreshAfterDecision?.(); } catch (error) { console.warn('[Accounts] refresh', error); }
  }

  const pendingKey = () => `iba-accounts-index-pending:${user().key}`;
  function pending() {
    try { return JSON.parse(localStorage.getItem(pendingKey()) || '{}') || {}; } catch (_) { return {}; }
  }
  async function syncLookup(job, record) {
    const id = JSON.stringify([job.po, job.key]);
    await updateInvoiceTaskLookup(job.po, job.key, record, job.previousAttention);
    const jobs = pending();
    if (jobs[id]?.at === job.at) { delete jobs[id]; localStorage.setItem(pendingKey(), JSON.stringify(jobs)); }
  }

  async function apply(po, key, target, options = {}) {
    if (!allowed() || (options.scan && !primary())) throw new Error('This action requires the Super Admin office session.');
    if (!po || !key || /[.#$[\]\/\\]/.test(po) || /[.#$[\]\/\\]/.test(key)) throw new Error('Invoice record could not be identified.');
    const ref = invoiceDb.ref(`invoice_entries/${po}/${key}`);
    const old = (await ref.once('value')).val();
    const oldStatus = norm(old?.status);
    if (!old) throw changed(null, 'This invoice could not be found.');
    if (target === CEO ? oldStatus !== 'in process' : !canSend(oldStatus)) throw changed(old, `This invoice already moved to ${old.status || 'another status'}.`);
    if (target === CEO || options.scan ? !mine(old) : !canRelease(old)) throw changed(old, `This invoice is ${old.status || 'unassigned'}${old.attention ? ' with ' + old.attention : ' and has no assignee'}. SRV Releases was not changed.`);
    if (options.scan && (oldStatus !== norm(WAITING) || old.srvName !== options.scan)) return false;
    const assignee = target === CEO ? ((typeof imBatchFixedAttentionForStatus === 'function' && imBatchFixedAttentionForStatus(CEO)) || findPersonByKeyword('hamad', false)) : target === WAITING ? user().Name : '';
    if (target === CEO && !assignee) throw new Error('The CEO Approval assignee could not be found.');
    let srv = options.nil ? 'NIL' : target === WAITING ? makeSrv(po, old) : clean(old.srvName);
    if (target === WAITING && srv && oldStatus !== norm(WAITING) && window.ibaFreeSrvName) srv = await window.ibaFreeSrvName(srv); // p409: not an existing PDF / waiting name
    if (target === WAITING && !srv) throw new Error('The generated SRV name is missing a site, invoice ID, or Summary Note vendor.');
    if (target === WAITING && oldStatus === norm(WAITING)) return old;
    const at = Date.now(), date = qatarDate(at), by = user().Name;
    const historyKey = ref.child('history').push().key;
    const updates = { status: target, remarks: target, attention: assignee, approvalReturnOpen: false,
      releaseDate: `${date.year}-${date.month}-${date.day}`, statusChangedAt: at, statusQueueAt: at, updatedAt: at, lastUpdated: at, updatedBy: by };
    if (target !== CEO) updates.srvName = srv;
    const from = `From ${old.status}${old.attention ? ' · assigned to ' + old.attention : ''}`;
    const note = options.md ? `MD approved in the app (ESN ${clean(old.esn)}), page 1 printed. ${from}` : options.scan ? `Matching SRV found: ${fileName(srv)}` : options.nil ? `No scan required (NIL). ${from}` : target === WAITING ? `Waiting for ${fileName(srv)}. ${from}` : 'Sent to CEO Approval from My Invoice Tasks';
    const result = await ref.transaction((current) => {
      if (!current) return current;
      if (norm(current.status) !== oldStatus || current.attention !== old.attention || clean(current.srvName) !== clean(old.srvName)) return;
      return { ...current, ...updates, history: { ...current.history, [historyKey]: { status: target, updatedBy: by, timestamp: at, note } } };
    }, undefined, false);
    const saved = result.snapshot.val();
    if (!result.committed || !saved) throw new Error('The invoice changed before saving. Refresh your tasks.');
    const job = { po, key, at, previousAttention: old.attention || '' };
    try {
      const jobs = pending();
      jobs[JSON.stringify([po, key])] = job;
      localStorage.setItem(pendingKey(), JSON.stringify(jobs));
    } catch (_) {}
    try { updateLocalInvoiceCache(po, key, updates); } catch (error) { console.warn('[Accounts] saved copy', error); }
    try { await syncLookup(job, saved); } catch (error) { console.warn('[Accounts] saved; task index will retry', error); }
    return saved;
  }

  let scanning = false;
  async function scan() {
    if (!primary() || scanning || !window.ibaOfficePrint?.findSrvPdf) return;
    scanning = true;
    let moved = false;
    try {
      for (const job of Object.values(pending())) {
        try {
          const record = (await invoiceDb.ref(`invoice_entries/${job.po}/${job.key}`).once('value')).val();
          if (record) { await syncLookup(job, record); moved = true; }
        } catch (error) { console.warn('[Accounts] task index retry', error); }
      }
      const taskRows = (await invoiceDb.ref(`invoice_tasks_by_user/${address(user().Name)}`).once('value')).val() || {};
      const checks = new Map();
      for (const [key, task] of Object.entries(taskRows)) {
        if (!primary()) break;
        if (norm(task?.status) !== norm(WAITING) || !task.po || !clean(task.srvName) || norm(task.srvName) === 'nil') continue;
        const expected = clean(task.srvName);
        if (!checks.has(norm(expected))) checks.set(norm(expected), await window.ibaOfficePrint.findSrvPdf(expected));
        if (!exactMatch(expected, checks.get(norm(expected)))) continue;
        try { if (await apply(task.po, key, ACCOUNTS, { scan: expected })) moved = true; }
        catch (error) { console.warn('[Accounts] handoff', task.po, error); }
      }
    } catch (error) { console.warn('[Accounts] SRV check', error); }
    finally { scanning = false; if (moved) refresh(); }
  }
  setTimeout(scan, 20000);
  setInterval(scan, 180000);

  async function action(task, mode) {
    const po = clean(task.originalPO || task.po);
    const key = clean(task.originalKey || task.invoiceKey || task.key);
    const target = mode === 'ceo' ? CEO : (mode === 'nil' || mode === 'md') ? ACCOUNTS : WAITING;
    const saved = await apply(po, key, target, { nil: mode === 'nil', md: mode === 'md' });
    refresh();
    return saved;
  }
  window.ibaAccountsFlow = { action, canSend, canRelease };
})();
