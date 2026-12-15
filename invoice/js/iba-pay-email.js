/* 18.0.0 patch 374 (martin): Payments from saved Accounts emails.
   Folder: C:\Users\Irwin\OneDrive - IBA\DC Files\Email (Outlook .msg: "Bank Transfer - <Vendor>", "Cheque Collection - <Vendor>",
   payment follow-ups). The print helper on Irwin's PC lists the folder (/email-list) and hands over each file (/pdf?kind=email).
   The page reads each .msg once (cfb.js), takes the PDF attachments and reads them (pdf.js):
     - cheque PDF name  "<cheque no>-<PO>-<Vendor>.pdf"         (951833-56533-Sama Steel.pdf)
     - bank PDF name    "BTRF-<PO>-<Vendor> dd-mm-yy.pdf"        (BTRF-49844-Dot Design 28-10-26.pdf)
     - amount           "#22,316.04#" on the cheque / "Amount QAR 210,000.00" on the bank receipt
     - released         the email date (cheque date / transfer date when it can be read)
   Then it matches each payment to our invoices on that PO: invoice numbers printed in the PDF first, else invoices whose
   values add up to the paid amount (one cheque often pays several invoices). Report only: it never marks anything Paid
   (Accounts' job). Index kept in this browser (localStorage iba-pay-email-v1), re-read only for new or changed files. */
(function () {
  'use strict';
  const HELPER = 'http://localhost:47123', TOKEN_KEY = 'iba-print-helper-token-v1', STORE = 'iba-pay-email-v1';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const money = (v) => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const day = (t) => t ? new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Qatar' }).replace(/ /g, '-') : '';
  const token = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } };

  let index = load(), building = null, cfbP = null;
  function load() { try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); return v && v.files ? v : { files: {}, at: 0 }; } catch (_) { return { files: {}, at: 0 }; } }
  function save() { // p376: 246+ emails can be big for the browser's storage: if full, keep shorter word lists and try again
    try { localStorage.setItem(STORE, JSON.stringify(index)); return; } catch (_) {}
    try {
      const slim = { at: index.at, files: {} };
      for (const [k, f] of Object.entries(index.files)) slim.files[k] = Object.assign({}, f, { pays: (f.pays || []).map((p) => Object.assign({}, p, { toks: String(p.toks || '').slice(0, 800) })) });
      localStorage.setItem(STORE, JSON.stringify(slim));
    } catch (e) { console.warn('Payments: index not saved', e); }
  }

  async function helper(path, binary) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), binary ? 60000 : 15000);
    try {
      const res = await fetch(HELPER + path, { signal: ctl.signal, headers: { 'X-IBA-Token': token() } });
      if (binary) { if (!res.ok) throw new Error((await res.text()) || 'helper error ' + res.status); return new Uint8Array(await res.arrayBuffer()); }
      const j = await res.json(); if (!res.ok || j.ok === false) throw new Error(j.error || 'helper error ' + res.status); return j;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('The print helper did not answer in time.');
      if (e instanceof TypeError) throw new Error('The print helper is not running on this PC.');
      throw e;
    } finally { clearTimeout(t); }
  }
  function loadCfb() {
    if (window.CFB) return Promise.resolve(window.CFB);
    return cfbP || (cfbP = new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'js/vendor/cfb.min.js?v=1.2.2'; s.onload = () => ok(window.CFB); s.onerror = () => { cfbP = null; bad(new Error('The email reader did not load.')); }; document.head.append(s); }));
  }

  // ---- .msg reading (Outlook compound file) ----
  function readMsg(CFB, bytes) {
    const cfb = CFB.read(bytes, { type: 'array' });
    const files = new Map();
    cfb.FullPaths.forEach((p, i) => { const f = cfb.FileIndex[i]; if (f && f.type === 2) files.set(p.replace(/^[^/]*\//, ''), f.content); });
    const str = (prefix, id) => {
      const u = files.get(prefix + '__substg1.0_' + id + '001F'); if (u) return new TextDecoder('utf-16le').decode(Uint8Array.from(u)).replace(/\0+$/, '');
      const a = files.get(prefix + '__substg1.0_' + id + '001E'); if (a) return new TextDecoder('windows-1252').decode(Uint8Array.from(a)).replace(/\0+$/, '');
      return '';
    };
    let sent = 0;
    const props = files.get('__properties_version1.0');
    if (props) {
      const b = Uint8Array.from(props), dv = new DataView(b.buffer);
      for (let o = 32; o + 16 <= b.length; o += 16) {
        const tag = dv.getUint32(o, true), id = tag >>> 16, type = tag & 0xffff;
        if (type === 0x0040 && (id === 0x0039 || id === 0x0E06)) {
          const ms = (dv.getUint32(o + 12, true) * 4294967296 + dv.getUint32(o + 8, true)) / 10000 - 11644473600000;
          if (ms > 0 && (id === 0x0039 || !sent)) sent = ms;
        }
      }
    }
    const att = [];
    const dirs = new Set([...files.keys()].map((k) => (k.match(/^(__attach_version1\.0_#[0-9A-F]{8})\//i) || [])[1]).filter(Boolean));
    for (const d of dirs) {
      const name = str(d + '/', '3707') || str(d + '/', '3704');
      const data = files.get(d + '/__substg1.0_37010102');
      if (name && data) att.push({ name, bytes: Uint8Array.from(data) });
    }
    return { subject: str('', '0037'), from: str('', '0C1A'), sent, att };
  }
  async function pdfText(bytes) {
    if (!window.pdfjsLib) return '';
    try {
      const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false }).promise;
      let out = '';
      for (let i = 1; i <= Math.min(doc.numPages, 12); i++) { const c = await (await doc.getPage(i)).getTextContent(); out += c.items.map((x) => x.str).join(' ') + '\n'; }
      try { doc.destroy(); } catch (_) {}
      return out;
    } catch (_) { return ''; }
  }
  function kindOf(subject) {
    if (/bank\s*transfer/i.test(subject)) return 'Bank transfer';
    if (/che(?:que|ck)\s*co+llection/i.test(subject)) return 'Cheque';
    return 'Follow-up';
  }
  function fromName(n) {
    let m = n.match(/^BTRF[-\s]*(\d{4,6})[-\s]+(.+?)(?:\s+(\d{1,2}-\d{1,2}-\d{2,4}))?\.pdf$/i);
    if (m) return { ref: 'BTRF', po: m[1], vendor: m[2].trim(), dt: m[3] || '' };
    m = n.match(/^(\d{5,9})[-\s]+(\d{4,6})[-\s]+(.+?)\.pdf$/i);
    if (m) return { ref: m[1], po: m[2], vendor: m[3].trim(), dt: '' };
    return null;
  }
  function amountOf(text, kind) {
    let m = text.match(/#\s*([\d,]+\.\d{2})\s*#/);
    if (m) return num(m[1]);
    m = text.match(/Amount\s*(?:QAR|QR)?\s*([\d,]{3,}\.\d{2})/i);
    if (m) return num(m[1]);
    m = kind !== 'Follow-up' && text.match(/(?:QAR|QR)\s*([\d,]{3,}\.\d{2})/);
    return m ? num(m[1]) : 0;
  }
  function payDate(text, kind, dt) {
    const pick = (d, mo, y) => { y = +y < 100 ? 2000 + +y : +y; const t = Date.UTC(y, +mo - 1, +d, 9); return y > 2015 && +mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? t : 0; };
    let m = kind === 'Bank transfer' && text.match(/(?:Transfer|Application|Value)\s*Da\S*[\s\S]{0,90}?(\d{1,2})\/(\d{1,2})\/(\d{4})/i); // p377: the two-column receipt puts other labels between
    if (m) return pick(m[1], m[2], m[3]);
    m = kind === 'Cheque' && text.match(/(\d{2})\s*-\s*(\d{2})\s*-\s*(20\d{2})/);
    if (m) return pick(m[1], m[2], m[3]);
    m = dt && dt.match(/(\d{1,2})-(\d{1,2})-(\d{2,4})/);
    return m ? pick(m[1], m[2], m[3]) : 0;
  }
  function tokens(text) { // compact: words with a digit (invoice / PO / cheque numbers) for matching later
    const set = new Set(); (String(text).match(/[A-Za-z0-9][A-Za-z0-9\-\/]{2,24}/g) || []).forEach((w) => { if (/\d/.test(w)) set.add(norm(w)); });
    return [...set].join(' ').slice(0, 6000);
  }
  async function readFile(file) {
    const CFB = await loadCfb();
    const msg = readMsg(CFB, await helper('/pdf?kind=email&file=' + encodeURIComponent(file), true));
    const kind = kindOf(msg.subject || file);
    const pays = [];
    for (const a of msg.att.filter((x) => /\.pdf$/i.test(x.name))) {
      const n = fromName(a.name), text = await pdfText(a.bytes);
      let po = n?.po || '';
      if (!po) { const m = (a.name + ' ' + msg.subject).match(/(?:LPO|PO)\s*#?\s*(\d{4,6})/i) || text.match(/\bPO\s*[:#]?\s*(\d{5})\b/); po = m ? m[1] : ''; }
      pays.push({ pdf: a.name, po, vendor: n?.vendor || '', ref: n?.ref === 'BTRF' ? '' : (n?.ref || ''), amount: amountOf(text, kind), paid: payDate(text, kind, n?.dt), toks: tokens(text + ' ' + a.name) });
    }
    const vendor = (msg.subject.match(/-\s*(.+)$/) || [])[1] || '';
    if (!pays.length) { const m = (msg.subject + ' ' + file).match(/(?:LPO|PO)\s*#?\s*(\d{4,6})/i); pays.push({ pdf: '', po: m ? m[1] : '', vendor: vendor.trim(), ref: '', amount: 0, paid: 0, toks: '' }); }
    return { subject: msg.subject || file.replace(/\.msg$/i, ''), from: msg.from, sent: msg.sent, kind, pays };
  }
  async function build(progress) {
    if (building) return building;
    building = (async () => {
      const list = await helper('/email-list');
      const seen = new Set(); let n = 0, bad = 0;
      const todo = (list.files || []).filter((f) => { seen.add(f.file); const c = index.files[f.file]; return !c || c.mtime !== f.mtime || (c.pv !== 2 && (c.pays || []).some((p) => /^BTRF/i.test(p.pdf || '') && !p.paid)); }); // p377: bank receipts read again once for the transfer date
      for (const f of todo) {
        progress?.(`Reading ${++n} of ${todo.length}: ${f.file}`);
        try { index.files[f.file] = Object.assign({ mtime: f.mtime, pv: 2 }, await readFile(f.file)); }
        catch (e) { bad++; console.warn('Payments: could not read', f.file, e); }
        if (n % 10 === 0) save();
      }
      Object.keys(index.files).forEach((k) => { if (!seen.has(k)) delete index.files[k]; });
      index.at = Date.now(); save();
      return { total: seen.size, read: todo.length - bad, bad };
    })().finally(() => { building = null; });
    return building;
  }

  // ---- matching to our invoices ----
  function invoices() { try { return (window.ibaOfficeData?.rows?.() || []); } catch (_) { return []; } }
  function poInfo(po) { try { const p = (0, eval)('typeof allPOData !== "undefined" && allPOData ? allPOData : null')?.[po]; return { vendor: p?.['Supplier Name'] || '', site: p?.['Project ID'] || '' }; } catch (_) { return { vendor: '', site: '' }; } }
  function subsetSum(list, target) { // one cheque = several invoices: find invoices whose values add up to it
    const items = list.slice(0, 14); let best = null;
    for (let mask = 1; mask < (1 << items.length); mask++) {
      let s = 0; for (let i = 0; i < items.length; i++) if (mask & (1 << i)) s += num(items[i].invValue);
      if (Math.abs(s - target) <= 1) { const pick = items.filter((_, i) => mask & (1 << i)); if (!best || pick.length < best.length) best = pick; }
    }
    return best;
  }
  function match(p) {
    if (!p.po) return { state: 'No PO', inv: [] };
    const all = invoices().filter((r) => String(r.po) === String(p.po) && !/^(cancelled|closed)$/i.test(String(r.status || '').trim()));
    if (!all.length) return { state: 'PO not in invoices', inv: [] };
    const toks = ' ' + (p.toks || '') + ' ';
    const inText = all.filter((r) => { const k = norm(r.invNumber); return k.length >= 3 && toks.includes(' ' + k + ' '); });
    if (inText.length) {
      const sum = inText.reduce((s, r) => s + num(r.invValue), 0);
      return { state: !p.amount ? 'Check amount' : Math.abs(sum - p.amount) <= 1 ? 'Matched' : 'Check amount', inv: inText, sum, how: 'invoice no. in the PDF' };
    }
    if (p.amount) {
      const pool = all.filter((r) => /with accounts|paid|epicore|for accounts/i.test(String(r.status || '')));
      const hit = subsetSum(pool.length ? pool : all, p.amount);
      if (hit) return { state: 'Matched', inv: hit, sum: p.amount, how: 'invoice values add up to the payment' };
    }
    return { state: 'Not matched', inv: [], how: '' };
  }
  let memo = null;
  // p377 (martin): CEO / COO / anyone picked in Skill access see the same payments. Irwin's PC (the only one that reads the
  // emails) shares a small list in system_settings/pay_email_v1; everyone else reads that list.
  const SHARED_PATH = 'system_settings/pay_email_v1', SHARED_CACHE = 'iba-pay-email-shared-v1';
  const EMAIL_PDF = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/DC%20Files/Email%20PDF/';
  let shared = null, sharedLive = false;
  try { shared = JSON.parse(localStorage.getItem(SHARED_CACHE) || 'null'); } catch (_) {}
  function mainDb() { try { return (typeof db !== 'undefined' && db && db.ref) ? db : (window.db || null); } catch (_) { return window.db || null; } }
  function user() { try { return (typeof currentApprover !== 'undefined' && currentApprover) ? currentApprover : (window.currentApprover || null); } catch (_) { return window.currentApprover || null; } }
  function isSuper() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
  function local() { return !!Object.keys(index.files).length; }
  function canSee() {
    if (isSuper()) { if (!local() && !token()) listenShared(); return true; } // p558: Super Admin on the phone / another PC sees the shared list
    let d = null; try { d = window.ibaSkillAccess ? window.ibaSkillAccess.decide('pay_email') : null; } catch (_) {}
    if (d === true) { listenShared(); return true; }
    return false;
  }
  function listenShared() {
    if (sharedLive) return; const d = mainDb(); if (!d || !user()) return;
    sharedLive = true;
    try {
      d.ref(SHARED_PATH).on('value', (snap) => {
        const v = snap.val(); if (!v || !Array.isArray(v.list)) return;
        shared = v; memo = null; try { localStorage.setItem(SHARED_CACHE, JSON.stringify(v)); } catch (_) {}
        window.dispatchEvent(new CustomEvent('iba-pay-email'));
      }, () => { sharedLive = false; });
    } catch (_) { sharedLive = false; }
  }
  let lastShared = '', pubT = 0;
  function publish() { // Irwin's PC only: the matched payments, no email text
    if (!isSuper() || !local() || !invoices().length) return;
    const list = payments().filter((p) => p.po).map((p) => ({ po: p.po, vendor: p.vendor || '', site: p.site || '', kind: p.kind || '', ref: p.ref || '', amount: p.amount || 0,
      released: p.released || 0, pdf: p.pdf || '', msg: p.file || '', state: p.m.state, inv: p.m.inv.map((r) => ({ key: String(r.key || ''), po: String(r.po || ''), no: String(r.invNumber || '') })) }));
    const sig = JSON.stringify(list); if (sig === lastShared) return; lastShared = sig;
    const d = mainDb(); if (!d) return;
    try { d.ref(SHARED_PATH).set({ at: Date.now(), list }).catch((e) => console.warn('Payments: list not shared', e)); } catch (e) { console.warn('Payments: list not shared', e); }
  }
  function sharedPayments() {
    if (!shared || !Array.isArray(shared.list)) return [];
    const seen = new Set();
    return shared.list.filter((x) => { const k = [x.po, Math.round((x.amount || 0) * 100), x.ref || '', norm(x.pdf)].join('|'); if (seen.has(k)) return false; seen.add(k); return true; }).map((x) => ({ file: '', msg: x.msg || '', subject: '', kind: x.kind, released: x.released, pdf: x.pdf, po: x.po, vendor: x.vendor, site: x.site, ref: x.ref, amount: x.amount, shared: true,
      m: { state: x.state, inv: (x.inv || []).map((r) => ({ key: r.key, po: r.po, invNumber: r.no })) } }));
  }
  function payments() {
    if (!local()) { if (memo && memo.shared === shared) return memo.out; const out = sharedPayments(); memo = { shared, out }; return out; }
    const rows = invoices();
    if (memo && memo.at === index.at && memo.rows === rows && memo.n === rows.length) return memo.out;
    const out = [];
    const seen = new Map(); // p377 (martin): the same receipt saved in several emails (Outlook rules, replies) = ONE payment
    for (const [file, e] of Object.entries(index.files)) for (const p of e.pays || []) {
      const kind = /^BTRF/i.test(p.pdf || '') ? 'Bank transfer' : /^\d{5,9}[-\s]+\d{4,6}[-\s]/.test(p.pdf || '') ? 'Cheque' : e.kind; // the PDF name says what it is
      const k = [p.po, Math.round((p.amount || 0) * 100), p.ref || '', norm(String(p.pdf || '').replace(/\s*\(\d+\)(?=\.pdf$)/i, ''))].join('|');
      const old = seen.get(k);
      if (old) { if (p.paid && (!old.paid || p.paid < old.released)) old.released = p.paid; if ((e.sent || 0) < (old.sent || Infinity)) { old.file = file; old.subject = e.subject; old.sent = e.sent; } continue; }
      const pi = poInfo(p.po), m = match(p);
      const row = { file, subject: e.subject, kind, sent: e.sent, paid: p.paid || 0, released: p.paid || e.sent, pdf: p.pdf, po: p.po, vendor: pi.vendor || p.vendor || (e.subject.match(/-\s*(.+)$/) || [])[1] || '', site: pi.site, ref: p.ref, amount: p.amount, m };
      seen.set(k, row); out.push(row);
    }
    out.sort((a, b) => (b.released || 0) - (a.released || 0));
    memo = { at: index.at, rows, n: rows.length, out };
    if (rows.length && isSuper()) { clearTimeout(pubT); pubT = setTimeout(publish, 3000); } // p377: share with CEO / COO once our invoices are loaded
    return out;
  }
  // p375: payments of one invoice (matched by PO + key); PO-level ones when nothing on that PO is matched yet
  function forInvoice(row) {
    if (!row || !row.po) return [];
    const mine = payments().filter((p) => p.m.inv.some((r) => String(r.po) === String(row.po) && String(r.key) === String(row.key)));
    return mine;
  }
  function label(p) { return `${p.kind === 'Cheque' ? 'Cheque' + (p.ref ? ' ' + p.ref : '') : p.kind === 'Bank transfer' ? 'Bank transfer' : 'Payment email'} · ${day(p.released)}${p.amount ? ' · QAR ' + money(p.amount) : ''}`; }
  // p558 (martin): the Microsoft 365 app sign-in ("IBAchat") needs admin approval and fails, so PAY opens like INV / SRV:
  // by the receipt's normal SharePoint link (DC Files\Email PDF), in a new tab, with the person's own IBA sign-in.
  // Irwin's PC (helper key) takes each receipt out of its email and has the helper save it in DC Files\Email PDF
  // (OneDrive puts it in SharePoint); there it still shows in the preview pane, read through the helper.
  function payFile(p) { return String(p.pdf || '').replace(/[\\/:*?"<>|]+/g, ' ').trim(); }
  function payUrl(p) { const f = payFile(p); return f ? EMAIL_PDF + encodeURIComponent(f) : ''; }
  function preview(p, host, title) {
    if (!p || !p.pdf) return false;
    const url = payUrl(p), t = title || ('PAY · PO ' + p.po + (p.ref ? ' · ' + p.ref : ''));
    if (p.file && token() && window.ibaPdfPanel?.previewLocal) {
      window.ibaPdfPanel.previewLocal({ host, title: t, url, where: 'DC Files\\Email · ' + p.file }, () => payPdf(p));
      return true;
    }
    openPayLink(p, host);
    return true;
  }
  function openPayLink(p, host) {
    const url = payUrl(p); if (!url) return false;
    try { window.open(url, '_blank', 'noopener'); } catch (_) {}
    if (host) {
      host.innerHTML = `<div style="margin:auto;padding:24px;max-width:46ch;text-align:center;color:#C7CFDD;font-size:13px"><p>The receipt opens in SharePoint in a new tab (your normal IBA sign-in). No tab? Click:</p><p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" style="color:#9FE8F0;font-weight:700">${esc(payFile(p))}</a></p><p style="color:#9DA8BD">From DC Files › Email PDF. If SharePoint says you have no access, ask the Document Controller to share that folder with you (View only).</p></div>`;
    }
    return true;
  }
  // Irwin's PC reads the receipt through the helper (kept in memory so opening one again is instant)
  const PDFS = new Map();
  function payPdf(p) {
    const k = [p.po, p.ref, p.pdf, p.file || p.msg].join('|');
    if (PDFS.has(k)) return Promise.resolve(PDFS.get(k));
    if (!(p.file && token())) return Promise.reject(new Error('This receipt opens in SharePoint. Choose Full size.'));
    return pdfBytes(p).then((b) => { PDFS.set(k, b); if (PDFS.size > 12) PDFS.delete(PDFS.keys().next().value); return b; });
  }
  // p558: Irwin's PC saves every receipt in DC Files\Email PDF through the helper (once per name), quietly, one at a time
  const SAVED_KEY = 'iba-pay-pdf-saved-v1'; let saving = false;
  async function savePdfs() {
    if (saving || !token() || !local()) return; saving = true;
    try {
      const h = await helper('/health').catch(() => null); if (!h || !h.payPdfSave) return; // helper older than p558
      let done = {}; try { done = JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') || {}; } catch (_) {}
      const todo = []; const seen = new Set();
      for (const p of payments()) { const f = payFile(p); if (!f || !p.file || done[f] || seen.has(f)) continue; seen.add(f); todo.push(p); }
      for (const p of todo) {
        try {
          const bytes = await pdfBytes(p); const f = payFile(p);
          const res = await fetch(HELPER + '/save-pay?name=' + encodeURIComponent(f), { method: 'POST', headers: { 'X-IBA-Token': token(), 'Content-Type': 'application/pdf' }, body: bytes });
          const j = await res.json().catch(() => ({})); if (!res.ok || !j.ok) { console.warn('Payments: PDF not saved', f, j.error || res.status); continue; }
          done[f] = 1; try { localStorage.setItem(SAVED_KEY, JSON.stringify(done)); } catch (_) {}
        } catch (e) { console.warn('Payments: PDF not saved', p.pdf, e && e.message); }
      }
    } finally { saving = false; }
  }
  // p375: read new emails by itself on Irwin's PC (helper key present): shortly after the page opens, then every 30 min
  async function auto() {
    if (!token() || building) { if (!token()) canSee(); return; }
    try { const before = index.at; await build(); if (index.at !== before) window.dispatchEvent(new CustomEvent('iba-pay-email')); publish(); setTimeout(savePdfs, 5000); } catch (_) {}
  }
  setTimeout(auto, 20000); setInterval(auto, 30 * 60000);
  function forPo(po) { po = String(po || ''); return payments().filter((p) => p.po === po); }

  // ---- the window ----
  let dlg = null;
  function waText(p) {
    const inv = p.m.inv.map((r) => r.invNumber).filter(Boolean);
    return [`Payment ${p.kind === 'Cheque' ? 'cheque' : p.kind === 'Bank transfer' ? 'bank transfer' : 'email'}${p.ref ? ' no. ' + p.ref : ''}`,
      `PO ${p.po}${p.vendor ? ' · ' + p.vendor : ''}${p.site ? ' · Site ' + p.site : ''}`,
      p.amount ? `Amount: QAR ${money(p.amount)}` : '', `Released: ${day(p.released)}`, inv.length ? `Invoices: ${inv.join(', ')}` : ''].filter(Boolean).join('\n');
  }
  async function pdfBytes(p) {
    const CFB = await loadCfb();
    const msg = readMsg(CFB, await helper('/pdf?kind=email&file=' + encodeURIComponent(p.file), true));
    const a = msg.att.find((x) => x.name === p.pdf); if (!a) throw new Error('The PDF is no longer in this email.');
    return a.bytes;
  }
  function saveName(p) { return `PAY-${p.po || 'NoPO'}-${String(p.vendor || 'Vendor').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 30).trim()}${p.ref ? '-CHQ' + p.ref : p.kind === 'Bank transfer' ? '-BANK' : ''}-${day(p.released).replace(/-/g, '')}.pdf`; }
  function open(q) {
    if (dlg) { dlg.close(); }
    const host = document.getElementById('iba-office') || document.body;
    dlg = document.createElement('dialog');
    dlg.className = 'iba-off-box iba-scan-review iba-pay';
    dlg.setAttribute('aria-labelledby', 'iba-pay-h');
    dlg.innerHTML = `<header><h3 id="iba-pay-h">Payments · Accounts emails</h3><button type="button" data-x>Close</button></header>
      <p>From DC Files\\Email. Matched = the paid invoices were found on that PO. Report only: Accounts marks invoices Paid.</p>
      <div class="iba-pay-bar"><input type="search" placeholder="Vendor, PO, cheque no. or invoice no." aria-label="Filter payments" value="${esc(q || '')}"><select aria-label="Show"><option value="">All</option><option>Matched</option><option>Check amount</option><option>Not matched</option></select><button type="button" data-refresh>Read new emails</button><button type="button" data-copy>Copy report for Excel</button></div>
      <p role="status" class="iba-scan-status"></p>
      <div class="iba-pay-main"><div class="iba-scan-table iba-pay-list"></div><section class="iba-pay-pv" hidden></section></div>`;
    host.appendChild(dlg);
    const st = dlg.querySelector('[role="status"]'), input = dlg.querySelector('input'), sel = dlg.querySelector('select'), listBox = dlg.querySelector('.iba-pay-list'), pv = dlg.querySelector('.iba-pay-pv');
    let shown = [];
    const paint = () => {
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      shown = payments().filter((p) => (!sel.value || p.m.state === sel.value) && words.every((w) => [p.po, p.vendor, p.ref, p.subject, p.site, ...p.m.inv.map((r) => r.invNumber)].join(' ').toLowerCase().includes(w)));
      const c = (s) => shown.filter((p) => p.m.state === s).length;
      st.textContent = payments().length ? `${shown.length} payment${shown.length === 1 ? '' : 's'} · ${c('Matched')} matched · ${c('Check amount')} check amount · ${shown.length - c('Matched') - c('Check amount')} not matched${index.at ? ' · read ' + day(index.at) : ''}` : 'No emails read yet. Press Read new emails.';
      listBox.innerHTML = `<table><thead><tr><th>Released</th><th>Type</th><th>PO</th><th>Vendor</th><th class="n">Amount</th><th>Invoices</th><th>Result</th><th></th></tr></thead><tbody>${shown.map((p, i) => `<tr data-i="${i}">
        <td>${esc(day(p.released))}</td><td>${esc(p.kind)}${p.ref ? `<br><small>${esc(p.ref)}</small>` : ''}</td><td><b>${esc(p.po || '—')}</b>${p.site ? `<br><small>Site ${esc(p.site)}</small>` : ''}</td><td>${esc(p.vendor)}</td>
        <td class="n">${p.amount ? esc(money(p.amount)) : '—'}</td><td>${esc(p.m.inv.map((r) => r.invNumber).join(', '))}${p.m.how ? `<br><small>${esc(p.m.how)}</small>` : ''}</td>
        <td><span class="iba-pay-st" data-st="${esc(p.m.state)}">${esc(p.m.state)}</span>${p.m.state === 'Check amount' && p.m.sum ? `<br><small>invoices ${esc(money(p.m.sum))}</small>` : ''}</td>
        <td class="iba-pay-act">${p.pdf ? '<button type="button" data-pv>PDF</button>' : ''}<button type="button" data-wa>WhatsApp</button>${p.pdf ? '<button type="button" data-save>Save</button>' : ''}</td></tr>`).join('')}</tbody></table>`;
    };
    input.addEventListener('input', paint); sel.addEventListener('change', paint);
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
    dlg.addEventListener('close', () => { window.ibaPdfPanel?.close(); dlg.remove(); dlg = null; });
    const refresh = async () => {
      const b = dlg.querySelector('[data-refresh]'); b.disabled = true;
      try { const r = await build((t) => { st.textContent = t; }); paint(); if (r.bad) st.textContent += ` · ${r.bad} email${r.bad === 1 ? '' : 's'} could not be read`; }
      catch (e) { st.textContent = e.message || 'Could not read the Email folder.'; }
      finally { b.disabled = false; }
    };
    dlg.querySelector('[data-refresh]').onclick = refresh;
    dlg.querySelector('[data-copy]').onclick = async () => {
      const rows = shown.map((p) => [day(p.released), p.kind, p.ref, p.po, p.site, p.vendor, p.amount ? p.amount.toFixed(2) : '', p.m.inv.map((r) => r.invNumber).join(', '), p.m.state, p.subject]);
      const tsv = [['Released', 'Type', 'Cheque no.', 'PO', 'Site', 'Vendor', 'Amount', 'Invoices', 'Result', 'Email'], ...rows].map((r) => r.map((x) => String(x ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');
      try { await navigator.clipboard.writeText(tsv); st.textContent = `Copied ${rows.length} rows for Excel.`; } catch (_) { st.textContent = 'Clipboard was blocked.'; }
    };
    listBox.addEventListener('click', async (e) => {
      const b = e.target.closest('button'), tr = e.target.closest('tr[data-i]'); if (!b || !tr) return;
      const p = shown[+tr.dataset.i]; if (!p) return;
      if (b.hasAttribute('data-wa')) { window.open('https://wa.me/?text=' + encodeURIComponent(waText(p)), '_blank', 'noopener'); return; }
      if (b.hasAttribute('data-pv')) {
        pv.hidden = false; dlg.classList.add('has-pv');
        preview(p, pv, p.pdf); // p558: other PCs -> normal SharePoint link of DC Files\Email PDF
        return;
      }
      if (b.hasAttribute('data-save')) {
        if (!(p.file && token())) { openPayLink(p); return; } // p558: other PCs: SharePoint link
        b.disabled = true;
        try { const bytes = await payPdf(p); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = saveName(p); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
        catch (err) { st.textContent = err.message; } finally { b.disabled = false; }
      }
    });
    paint();
    dlg.showModal();
    if (!local() && !token()) { const r = dlg.querySelector('[data-refresh]'); if (r) r.hidden = true; } // p377: CEO / COO: the list shared from Irwin's PC
    else if (!Object.keys(index.files).length || Date.now() - index.at > 30 * 60000) refresh();
  }
  const CSS = `dialog.iba-pay{width:min(1400px,calc(100% - 24px));max-height:92dvh}
  .iba-pay .iba-pay-bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}
  .iba-pay .iba-pay-bar input{flex:1 1 260px;padding:7px 10px;border-radius:8px;border:1px solid #2A3646;background:#0F141C;color:#EEF2F7}
  .iba-pay .iba-pay-bar select{padding:7px;border-radius:8px;border:1px solid #2A3646;background:#0F141C;color:#EEF2F7}
  .iba-pay .iba-pay-main{display:grid;grid-template-columns:1fr;gap:10px;min-height:0}
  .iba-pay.has-pv .iba-pay-main{grid-template-columns:minmax(0,1.25fr) minmax(320px,1fr)}
  .iba-pay .iba-pay-list{max-height:68dvh}
  .iba-pay .iba-pay-pv{min-height:60dvh;position:relative;border:1px solid #2a3646;border-radius:9px;overflow:hidden}
  .iba-pay td{color:#EEF2F7}.iba-pay td small{color:#9FB0C2}
  .iba-pay .iba-pay-act{white-space:nowrap}.iba-pay .iba-pay-act button{margin:1px}
  .iba-pay-st{display:inline-block;padding:2px 8px;border-radius:99px;font-weight:700;font-size:11.5px;background:#3a2f12;color:#ffd77a}
  .iba-pay-st[data-st="Matched"]{background:#0f3a26;color:#6ff0b0}
  .iba-pay-st[data-st="Not matched"],.iba-pay-st[data-st="No PO"],.iba-pay-st[data-st="PO not in invoices"]{background:#3a1616;color:#ff9b9b}`;
  const style = document.createElement('style'); style.id = 'iba-pay-css'; style.textContent = CSS; document.head.appendChild(style);
  window.ibaPayEmail = { open, build, url: payUrl, savePdfs, forPo, forInvoice, label, preview, waText, count: (po) => forPo(po).length, payments, canSee, publish, local, ready: () => local() || !!(shared && shared.list) };
  try { window.ibaSkillAccessExtra = (window.ibaSkillAccessExtra || []).concat([{ id: 'pay_email', name: 'Payments (cheque / bank proof)', group: 'IBA Information', desc: 'Who sees the green Paid line (cheque / bank transfer, date, amount) on invoices in IBA Information and IRIS, and the PAY PDF button (opens the receipt by its normal SharePoint link in DC Files\\Email PDF, new tab, their own IBA sign-in; share that folder with them, View only). The list comes from the payment emails read on Irwin\'s PC.', built: 'Super Admin only' }]); } catch (_) {}
})();
