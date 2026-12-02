(function () {
  'use strict';

  const mailbox = 'dc@iba.com.qa';
  const sender = 'accounts@iba.com.qa';
  const graph = 'https://graph.microsoft.com';
  const scopes = ['User.Read', 'Mail.Read'];
  const normalize = value => String(value || '').trim().toLowerCase();
  const isCheque = subject => /\bche(?:que|ck)\s+collection\b/i.test(subject || '');
  let clientPromise;
  const activeReports = new WeakMap();

  function loadClient() {
    if (!clientPromise) clientPromise = (async () => {
      if (!window.msal) await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'js/vendor/msal-browser-2.38.3.min.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Microsoft sign-in could not load.'));
        document.head.append(script);
      });
      return new window.msal.PublicClientApplication({
        auth: {
          clientId: 'fadee007-b958-42e3-94bc-519e0c78faf5',
          authority: 'https://login.microsoftonline.com/af5224e4-d7cd-4f1c-81b9-f5fd3656dd1a',
          redirectUri: 'https://port.iba.com.qa/invoice/msal-redirect.html'
        },
        cache: { cacheLocation: 'sessionStorage' }
      });
    })().catch(error => { clientPromise = null; throw error; });
    return clientPromise;
  }

  async function request(token, url, signal, asBytes = false) {
    const endpoint = new URL(url, graph);
    if (endpoint.origin !== graph || (endpoint.pathname !== '/v1.0/me' && (endpoint.pathname !== '/v1.0/me' && !endpoint.pathname.startsWith('/v1.0/me/')))) {
      throw new Error('Unexpected Outlook response link.');
    }
    const response = await fetch(endpoint, { headers: { Authorization: 'Bearer ' + token }, signal });
    if (!response.ok) throw new Error('Outlook returned HTTP ' + response.status + '.');
    return asBytes ? response.arrayBuffer() : response.json();
  }

  async function* list(token, url, signal) {
    const visited = new Set();
    while (url && !visited.has(url)) {
      visited.add(url);
      const page = await request(token, url, signal);
      yield* page.value || [];
      url = page['@odata.nextLink'];
    }
    if (url) throw new Error('Outlook returned a repeated page link.');
  }

  function unique(values) {
    return [...new Set(values)];
  }

  function fields(subject, sources, filenames) {
    const vendor = subject.replace(/^(?:(?:re|fw|fwd)\s*:\s*)+/i, '')
      .replace(/^che(?:que|ck)\s+(?:collection|payment)(?:\s+(?:for|of))?\s*[-–—:]\s*/i, '');
    const text = sources.join('\n');
    const find = (pattern, map = match => match[1]) => unique([...text.matchAll(pattern)].map(map));
    const po = find(/\b(?:p\.?\s*o\.?|purchase order)\s*(?:no\.?|number|#)?\s*[:#-]?\s*(\d{4,8})\b/gi);
    const invoices = find(/\b(?:invoice|inv\.)\s*(?:no\.?|number|#)\s*[:#-]?\s*([A-Z0-9][A-Z0-9./-]{2,35})\b/gi,
      match => match[1]).filter(value => /\d/.test(value));
    const cheques = find(/\bche(?:que|ck)\s*(?:no\.?|number|#|ref(?:erence)?\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]{3,30})\b/gi)
      .filter(value => /\d/.test(value));
    const amounts = find(/\b(?:che(?:que|ck)\s+amount|amount payable|payment amount)\s*[:\s]*(?:QAR|QR)?\s*([0-9][0-9,]*\.[0-9]{2})\b/gi,
      match => 'QAR ' + match[1]);
    const filenameRefs = unique(filenames.flatMap(name => {
      const match = name.match(/^\d{4,12}-([0-9, ]+)-/);
      return match ? match[1].split(',').map(value => value.trim()).filter(Boolean) : [];
    })).filter(value => !po.includes(value));
    return {
      vendor: vendor === subject ? 'Vendor needs review' : vendor.trim() || 'Vendor needs review',
      po, invoices, cheques, amounts, filenameRefs
    };
  }

  async function pdfText(bytes, signal) {
    if (!window.pdfjsLib) throw new Error('PDF text reader unavailable.');
    const task = window.pdfjsLib.getDocument({ data: bytes, isEvalSupported: false });
    const stop = () => { void task.destroy().catch(() => {}); };
    signal.addEventListener('abort', stop, { once: true });
    try {
      const doc = await task.promise;
      const pages = [];
      for (let n = 1; n <= Math.min(doc.numPages, 20); n++) {
        signal.throwIfAborted();
        const page = await doc.getPage(n);
        const content = await page.getTextContent();
        pages.push(content.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join(''));
        page.cleanup();
      }
      return { text: pages.join('\n'), partial: doc.numPages > pages.length };
    } finally { signal.removeEventListener('abort', stop); await task.destroy().catch(() => {}); }
  }

  async function collect(token, signal, progress) {
    const profile = await request(token, '/v1.0/me?$select=mail,userPrincipalName', signal);
    if (normalize(profile.mail || profile.userPrincipalName) !== mailbox) {
      throw new Error('Sign in to the ' + mailbox + ' mailbox.');
    }
    const query = new URLSearchParams({
      '$filter': "from/emailAddress/address eq '" + sender + "'",
      '$select': 'id,from,subject,receivedDateTime,hasAttachments,webLink',
      '$top': '100'
    });
    const results = [];
    for await (const mail of list(token, '/v1.0/me/mailFolders/inbox/messages?' + query, signal)) {
      if (normalize(mail.from?.emailAddress?.address) !== sender || !isCheque(mail.subject)) continue;
      progress(results.length + 1);
      const id = encodeURIComponent(mail.id);
      const bodyResponse = await request(token, '/v1.0/me/messages/' + id + '?$select=body', signal);
      const body = bodyResponse.body || {};
      const bodyText = body.contentType === 'html'
        ? new DOMParser().parseFromString(body.content || '', 'text/html').body.textContent
        : body.content || '';
      const sources = [bodyText], filenames = [], warnings = [];
      if (mail.hasAttachments) {
        try {
          const url = '/v1.0/me/messages/' + id + '/attachments?$select=id,name,contentType,size,isInline';
          for await (const attachment of list(token, url, signal)) {
            if (attachment.isInline || !/\.pdf$/i.test(attachment.name || '')) continue;
            filenames.push(attachment.name);
            if (attachment.size > 15 * 1024 * 1024) { warnings.push('Large PDF needs review'); continue; }
            try {
              const bytes = await request(token, '/v1.0/me/messages/' + id + '/attachments/' +
                encodeURIComponent(attachment.id) + '/$value', signal, true);
              const pdf = await pdfText(bytes, signal);
              if (pdf.text.trim()) sources.push(pdf.text);
              else warnings.push('Scanned PDF needs review');
              if (pdf.partial) warnings.push('PDF exceeds the 20-page automatic review limit');
            } catch (error) {
              if (signal.aborted) throw error;
              warnings.push('PDF needs review');
            }
          }
        } catch (error) {
          if (signal.aborted) throw error;
          warnings.push('Attachments could not be read');
        }
      }
      const details = fields(mail.subject, sources, filenames);
      if (!details.po.length || !details.invoices.length) warnings.push('Missing PO or invoice details');
      results.push({ ...mail, ...details, warnings: unique(warnings) });
    }
    return results.sort((a, b) => a.vendor.localeCompare(b.vendor) || String(b.receivedDateTime).localeCompare(String(a.receivedDateTime)));
  }

  const labels = ['Vendor', 'PO', 'Invoice', 'Cheque reference', 'Amount', 'Received', 'Status', 'Review', 'Email'];
  const date = value => value ? new Date(value).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' }) : '';
  function values(row) {
    return [row.vendor, [...row.po, ...row.filenameRefs.map(value => value + ' (filename, verify)')].join(', '),
      row.invoices.join(', '), row.cheques.join(', '), row.amounts.join(', '), date(row.receivedDateTime),
      'Ready for collection', row.warnings.join(', '), row.webLink || ''];
  }

  function download(rows) {
    const cell = value => {
      const text = String(value);
      return '"' + (/^\s*[=+\-@]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"';
    };
    const csv = [labels, ...rows.map(values)].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cheque-collection-report.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function text(parent, tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    parent.append(node);
    return node;
  }

  function display(container, rows) {
    container.replaceChildren();
    if (!rows.length) { text(container, 'p', 'No cheque notices found in your Outlook Inbox.'); return; }
    text(container, 'p', rows.length + ' cheque notice(s) · Ready for collection');
    const csv = text(container, 'button', 'Download CSV');
    csv.type = 'button';
    csv.onclick = () => download(rows);
    let grouped, previous;
    for (const row of rows) {
      if (row.vendor !== previous) {
        previous = row.vendor;
        grouped = text(container, 'details', '');
        grouped.open = true;
        text(grouped, 'summary', row.vendor);
      }
      const details = text(grouped, 'dl', '');
      for (const [index, value] of values(row).slice(1, -2).entries()) {
        text(details, 'dt', labels[index + 1]);
        text(details, 'dd', value || '—');
      }
      if (row.warnings.length) text(grouped, 'p', row.warnings.join(' · '));
      try {
        const url = new URL(row.webLink);
        if (url.protocol === 'https:' && ['outlook.office.com', 'outlook.office365.com'].includes(url.hostname)) {
          const link = text(grouped, 'a', 'Open Outlook notice');
          link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
        }
      } catch (_) {}
    }
  }

  window.ibaOfficeCancelChequeReport = container => activeReports.get(container)?.abort();
  window.ibaOfficeChequeReport = function (container) {
    window.ibaOfficeCancelChequeReport(container);
    const controller = new AbortController();
    activeReports.set(container, controller);
    const dialog = container.closest('dialog');
    dialog?.addEventListener('close', () => controller.abort(), { once: true });
    container.replaceChildren();
    text(container, 'h3', 'Outlook cheque collection report');
    text(container, 'p', 'Reads notices from ' + sender + ' delivered to your Inbox.');
    const button = text(container, 'button', 'Connect Outlook and run report');
    button.type = 'button';
    button.disabled = true;
    const status = text(container, 'p', 'Loading Microsoft sign-in…');
    status.setAttribute('role', 'status');
    const report = text(container, 'div', '');
    loadClient().then(client => {
      if (controller.signal.aborted) return;
      status.textContent = '';
      button.disabled = false;
      button.onclick = async () => {
        button.disabled = true;
        report.replaceChildren();
        status.textContent = 'Connecting to Outlook…';
        try {
          const account = client.getAllAccounts().find(item => normalize(item.username) === mailbox);
          let response = account && await client.acquireTokenSilent({ scopes, account }).catch(() => null);
          if (!response) response = await client.acquireTokenPopup({ scopes, loginHint: mailbox });
          if (normalize(response.account?.username) !== mailbox) throw new Error('Choose the ' + mailbox + ' work account.');
          const rows = await collect(response.accessToken, controller.signal,
            count => { status.textContent = 'Reviewing cheque notice ' + count + '…'; });
          status.textContent = '';
          display(report, rows);
        } catch (error) {
          if (!controller.signal.aborted) status.textContent =
            error.errorCode === 'consent_required' || /admin approval/i.test(error.message || '')
              ? 'Microsoft requires consent. Ask IBA IT to check the delegated Mail.Read permission.'
              : error.message || 'Outlook could not be connected.';
        } finally { button.disabled = false; }
      };
    }).catch(error => { status.textContent = error.message; });
  };
})();
