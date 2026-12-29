/* 18.0.0 patch 769 (martin): MD Approval, the pick list in Rafi's CEO list (tab "For MD · PDF").
   martin ticks the CEO Approval invoices that may proceed; unticked ones stay in the list. Proceed makes the PDFs:
     - vendor with 2+ ticked invoices             = one summary page for the vendor
     - the other ticked ones, 2+ at the same site = one summary page for the site
     - only one left at a site                    = the invoice PDF itself (a copy) with the Not OK + sign box on page 1
   and saves them in SharePoint IBA Projects > Documents > MD Approval (the folder is picked once in this browser), then opens an email with the links.
   Send to: Me (test) = marked TEST, email to the person who presses it. MD (p781) = no TEST marks, he types the MD's address.
   Either way no invoice, status, note or history is changed, and the PDFs in DC Files\INVOICE are only read: the signed PDF
   is not read back yet, so after the MD signs the status is changed by hand. */
(function () {
'use strict';
if (window.ibaMdApproval) return;
const VERSION = 'p785', ROOT = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/DC%20Files/', FOLDER = 'MD Approval';
const MM = 72 / 25.4, MAX_LINES = 20;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const cents = (v) => Math.round((parseFloat(String(v ?? '').replace(/,/g, '')) || 0) * 100);
const money = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// p772 (martin): always the amount to pay, the same fields as the Summary Note, never the invoice value. None typed = cannot be ticked
const toPay = (r) => { for (const k of ['amountPaid', 'amtPaid', 'paidAmount', 'amount_paid', 'paymentAmount', 'actualPaid']) { const c = cents(r?.[k]); if (c > 0) return c; } return 0; };
const pay = (x) => toPay(x.r);
const P = () => window.ibaOfficePrint;
const G = (n) => { try { return (0, eval)('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
const isSuper = () => { try { const f = G('imIsCurrentUserSuperAdmin'); return typeof f === 'function' && !!f(); } catch (_) { return false; } };
const me = () => G('currentApprover') || window.currentApprover || {};
const plain = (s) => String(s ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[^\x20-\x7E\u00A1-\u00FF]/g, ' ').replace(/\s+/g, ' ').trim(); // the PDF fonts know Latin letters only
const fileText = (s) => plain(s).replace(/·/g, '-').replace(/[\\/:*?"<>|#%~&{}]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/[. ]+$/, '');
const invUrl = (file) => ROOT + 'INVOICE/' + encodeURIComponent(file);
// p777 (martin): the PDFs are in the SharePoint site IBA Projects > Documents > MD Approval. The link is the library page with the file in id=, what
// SharePoint itself uses when a PDF is clicked = its PDF viewer. (Plain link = browser's own PDF page, ?web=1 = Word.)
const LIB = '/sites/IBAProjects/Shared Documents', VIEW = 'https://ibaqatar.sharepoint.com' + encodeURI(LIB) + '/Forms/AllItems.aspx?id=';
const mdUrl = (file) => { const e = (s) => encodeURIComponent(s).replace(/%2F/g, '/'), d = LIB + '/' + FOLDER; return VIEW + (file ? e(d + '/' + file) + '&parent=' : '') + e(d); };

// ---------------------------------------------------------------- what is ticked, and what it becomes
const ticked = new Set(), made = new Set(); let busy = false, last = null, pane = 'vendor', toMd = false; /* p781: always starts on Me */ // made = a PDF was made since this page was opened
const idOf = (x) => x.r.po + '/' + x.r.key;
const noVendor = (v) => !v || norm(v) === 'vendor not found';
function siteName(code) {
  const list = G('allSitesCSVData'); if (!Array.isArray(list)) return '';
  const hit = list.find((s) => String(s.site ?? s.Warehouse ?? '').trim() === String(code).trim());
  return hit ? plain(hit.description ?? hit.Description) : '';
}
const siteLabel = (code) => { const n = siteName(code); return code ? code + (n ? ' · ' + n : '') : 'No site'; };
function plan(items) { // items: { vendor, site, r }
  const by = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  const out = [], rest = [];
  const cut = (kind, name, list) => { // one page each: a longer list becomes page sets of its own
    const n = Math.ceil(list.length / MAX_LINES), size = Math.ceil(list.length / n);
    for (let i = 0; i < n; i++) out.push({ kind, name, part: n > 1 ? `${i + 1} of ${n}` : '', items: list.slice(i * size, (i + 1) * size) });
  };
  for (const [, list] of by(items, (x) => noVendor(x.vendor) ? '?' + idOf(x) : norm(x.vendor))) list.length > 1 ? cut('vendor', list[0].vendor, list) : rest.push(list[0]);
  for (const [, list] of by(rest, (x) => norm(x.site) || '?' + idOf(x))) list.length > 1 ? cut('site', siteLabel(list[0].site), list) : out.push({ kind: 'single', name: list[0].vendor, part: '', items: list });
  return out;
}

// p771 (martin): Previous + This + Total per PO, the same rule as the Summary Note "Per PO" box (iba-1800-snpo.js): Previous = amount
// to pay of the PO's other invoices already With Accounts or Paid. Read fresh, only invoice_entries/<PO> of the ticked POs.
async function addHistory(list) {
  const db = G('invoiceDb') || window.invoiceDb; if (!db) throw new Error('The invoice records are not connected. Refresh the page.');
  const by = new Map(); for (const x of list) { const po = String(x.r.po); if (!by.has(po)) by.set(po, []); by.get(po).push(x); }
  const bad = [];
  await Promise.all([...by].map(async ([po, xs]) => {
    try {
      const all = (await db.ref('invoice_entries/' + po).once('value')).val() || {}, mine = new Set(xs.map((x) => String(x.r.key))); let prev = 0, n = 0;
      for (const [k, v] of Object.entries(all)) { const st = norm(v?.status); if (mine.has(k) || !(/with accounts/.test(st) || (/\bpaid\b/.test(st) && !/unpaid/.test(st)))) continue; prev += toPay(v); n++; }
      const d = (G('allPOData') || {})[po], now = xs.reduce((s, x) => s + pay(x), 0), h = { po, prev, n, now, k: xs.length, total: prev + now, value: cents(d?.Amount) };
      h.final = h.value > 0 && prev > 0 && h.total >= h.value - 1; xs.forEach((x) => { x.h = h; });
    } catch (_) { xs.forEach((x) => bad.push(x)); }
  }));
  return bad;
}

// ---------------------------------------------------------------- PDF pieces
let L = null;
function qrPng(text) {
  if (typeof QRCode !== 'function') return null;
  const d = document.createElement('div'); new QRCode(d, { text, width: 240, height: 240, correctLevel: QRCode.CorrectLevel?.M ?? 0 });
  const c = d.querySelector('canvas'); return c ? c.toDataURL('image/png') : null;
}
function redX(pdf, box, size) { // ticked = red X (martin: X means rejected), not a tick
  const w = box.acroField.getWidgets()[0], on = box.acroField.getOnValue(), z = size, m = z * .22;
  const ap = pdf.context.register(pdf.context.stream(`q 1 1 1 rg 0 0 ${z} ${z} re f .7 .1 .1 RG 1.2 w .6 .6 ${z - 1.2} ${z - 1.2} re S 2.2 w 1 J ${m} ${m} m ${z - m} ${z - m} l S ${m} ${z - m} m ${z - m} ${m} l S Q`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, z, z] }));
  w.dict.lookup(L.PDFName.of('AP')).lookup(L.PDFName.of('N')).set(on, ap);
}
const COL = () => ({ blue: L.rgb(.055, .3, .48), red: L.rgb(.7, .1, .1), grey: L.rgb(.38, .44, .5), ink: L.rgb(.08, .13, .18), line: L.rgb(.62, .7, .76), pale: L.rgb(.914, .949, .973), white: L.rgb(1, 1, 1), cbg: L.rgb(.93, .945, .957), cbd: L.rgb(.7, .74, .77) });
function clip(font, text, size, max) { let t = plain(text); if (font.widthOfTextAtSize(t, size) <= max) return t; while (t && font.widthOfTextAtSize(t + '...', size) > max) t = t.slice(0, -1); return t.trim() + '...'; }
const js = (pdf, code) => pdf.context.obj({ Type: 'Action', S: 'JavaScript', JS: L.PDFHexString.fromText(code) });

async function logoOf(pdf) { // the same logo as the Summary Note print; without it the page says IBA in letters
  try {
    const src = document.querySelector('.sn-print-company img')?.getAttribute('src'); if (!src) return null;
    const b = new Uint8Array(await (await fetch(src)).arrayBuffer());
    return b[0] === 0x89 ? await pdf.embedPng(b) : b[0] === 0xFF ? await pdf.embedJpg(b) : null;
  } catch (_) { return null; }
}
async function summaryPdf(g, ref, date, test) {
  const pdf = await L.PDFDocument.create(), page = pdf.addPage([595.28, 841.89]), C = COL();
  const reg = await pdf.embedFont(L.StandardFonts.Helvetica), bold = await pdf.embedFont(L.StandardFonts.HelveticaBold), form = pdf.getForm();
  const LX = 34, RX = 561, H = 841.89, total = g.items.reduce((s, x) => s + pay(x), 0), n = g.items.length;
  const t = (s, x, y, size, font, color, right) => { const v = plain(s); page.drawText(v, { x: right ? x - font.widthOfTextAtSize(v, size) : x, y, size, font, color: color || C.ink }); };
  const logo = await logoOf(pdf); if (logo) { const s = Math.min(200 / logo.width, 46 / logo.height); page.drawImage(logo, { x: LX, y: H - 78 + (46 - logo.height * s) / 2, width: logo.width * s, height: logo.height * s }); } else t('IBA', LX, H - 64, 28, bold, C.blue);
  const png = qrPng(ref); if (png) page.drawImage(await pdf.embedPng(png), { x: RX - 46, y: H - 78, width: 46, height: 46 });
  t(ref, RX - 54, H - 46, 9, bold, C.ink, true); t(`Sent ${date}${g.part ? ' - part ' + g.part : ''}`, RX - 54, H - 59, 9, reg, C.grey, true);
  if (test) t('TEST - no invoice changes', RX - 54, H - 73, 9.5, bold, C.red, true);
  // p770 (martin: best layout): made to be read on an iPhone, where the page is shown at about 2/3 size. Name and total first, big rows, big boxes.
  page.drawLine({ start: { x: LX, y: H - 92 }, end: { x: RX, y: H - 92 }, thickness: 1.2, color: C.blue });
  let ns = 22; while (ns > 15 && bold.widthOfTextAtSize(plain(g.name), ns) > 320) ns -= 1;
  t(clip(bold, g.name, ns, 320), LX, H - 122, ns, bold); t(`${g.kind === 'vendor' ? 'Vendor summary' : 'Site summary'} - ${n} invoice${n === 1 ? '' : 's'} for your approval`, LX, H - 141, 12, reg, C.grey);
  t('Total QAR', RX, H - 108, 11, reg, C.grey, true);
  const sy = H - 146, top = H - 158, big = n <= 5, floor = 200, gap = big ? 8 : 0, headH = big ? 0 : 20, room = top - headH - floor - 6, rowH = Math.min(big ? 94 : 42, room / n), box = big ? 32 : Math.min(24, rowH - 4);
  if (!big) {
    page.drawRectangle({ x: LX, y: top - 20, width: RX - LX, height: 20, color: C.blue });
    t('Vendor / invoice', LX + 26, top - 14, 9, bold, C.white); t('Previous', 294, top - 14, 9, bold, C.white, true); t('This', 362, top - 14, 9, bold, C.white, true); t('PO total', 430, top - 14, 9, bold, C.white, true); t('Comment', 438, top - 14, 9, bold, C.white); t('Not OK', RX - 4, top - 14, 9, bold, C.white, true);
  }
  const amts = [], annots = [];
  g.items.forEach((x, i) => {
    const y1 = top - headH - rowH * i, y0 = y1 - rowH + gap, amt = pay(x), inv = 'Inv ' + (x.r.invNumber || x.r.invEntryID || '-'); amts.push(amt);
    const f1 = big ? 15 : Math.min(10, rowH * .4), f2 = big ? 11 : Math.min(9, rowH * .34), nx = LX + (big ? 34 : 26), nw = big ? 272 : 172, base = big ? y1 - 21 : y0 + rowH / 2 + 1.5, sub = big ? base - 15 : base - f2 - 1.5, ax = big ? 488 : 362, lastOfPo = !g.items.slice(i + 1).some((o) => o.r.po === x.r.po), lineOf = 1 + g.items.map((o) => o.r.po).lastIndexOf(x.r.po);
    if (big) page.drawRectangle({ x: LX, y: y0, width: RX - LX, height: rowH - gap, borderColor: C.line, borderWidth: 1 }); else page.drawLine({ start: { x: LX, y: y0 }, end: { x: RX, y: y0 }, thickness: .6, color: C.line });
    t(String(i + 1), LX + (big ? 12 : 6), base, f1, big ? bold : reg, C.grey);
    const name = clip(bold, x.vendor, f1, nw), w = bold.widthOfTextAtSize(name, f1); // vendor name = link to the invoice PDF
    t(name, nx, base, f1, bold, C.blue); page.drawLine({ start: { x: nx, y: base - 2 }, end: { x: nx + w, y: base - 2 }, thickness: .8, color: C.blue });
    annots.push(pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [nx - 4, sub - 2, nx + Math.max(w, 120) + 4, base + f1 + 2], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: L.PDFString.of(invUrl(x.file)) } })));
    t(clip(reg, `PO ${x.r.po} - ${inv}${g.kind === 'vendor' && x.site ? ' - site ' + (big ? siteLabel(x.site) : x.site) : ''}`, f2, big ? 290 : nw), nx, sub, f2, reg, C.grey);
    t(money(amt), ax, base, big ? 15 : f1, bold, C.ink, true);
    const h = x.h; // previous payments on this PO: once per PO, on its last line
    if (big) {
      const y = sub - 18, txt = !h ? '' : !lastOfPo ? `PO ${h.po}: previous and total are on line ${lineOf}` : `Previous ${money(h.prev)} (${h.n} inv)  +  This ${money(h.now)}${h.k > 1 ? ` (${h.k} inv)` : ''}  =  `;
      page.drawRectangle({ x: nx - 6, y: y - 5, width: ax - nx + 6, height: 17, color: C.pale }); t(txt, nx, y, 10.5, reg);
      if (h && lastOfPo) { const w1 = reg.widthOfTextAtSize(txt, 10.5), tot = `Total ${money(h.total)}`; t(tot, nx + w1, y, 10.5, bold); if (h.final) t('PO complete', ax - 5, sub, 10, bold, L.rgb(.06, .42, .23), true); else if (h.value) t(`PO value ${money(h.value)}`, ax, sub, 9.5, reg, C.grey, true); }
    } else if (h) {
      const y = base; if (lastOfPo) { t(h.prev ? money(h.prev) : '-', 294, y, f1 * .92, reg, C.ink, true); t(money(h.total), 430, y, f1 * .92, bold, C.ink, true); t(h.n ? `${h.n} inv` : '', 294, sub, f2, reg, C.grey, true); t(h.final ? 'PO complete' : h.k > 1 ? `${h.k} inv + previous` : '', 430, sub, f2, reg, C.grey, true); } else t(`see line ${lineOf}`, 430, y, f2, reg, C.grey, true);
    }
    const cm = form.createTextField('comment' + i); if (!big && rowH > 26) cm.enableMultiline();
    cm.addToPage(page, { x: big ? nx + 58 : 438, y: big ? y0 + 5 : y0 + 3, width: big ? ax - nx - 58 : 88, height: big ? 19 : rowH - 6, borderWidth: .8, borderColor: C.cbd, backgroundColor: C.cbg, font: reg }); cm.setFontSize(big ? 11 : 8);
    if (big) t('Comment', nx, y0 + 11, 10, reg, C.grey);
    const bx = RX - box - (big ? 14 : 8), by = big ? y0 + (rowH - gap - box) / 2 - 7 : y0 + (rowH - box) / 2, nok = form.createCheckBox('nok' + i); if (big) t('Not OK', bx + box / 2 + bold.widthOfTextAtSize('Not OK', 10) / 2, by + box + 5, 10, bold, C.red, true);
    nok.addToPage(page, { x: bx, y: by, width: box, height: box, borderColor: C.red, borderWidth: 1.2, backgroundColor: C.white }); redX(pdf, nok, box);
    // red line through the row (hidden until X), shown by viewers that run the PDF's own script (Adobe)
    const st = form.createTextField('strike' + i); st.addToPage(page, { x: LX + 6, y: base + f1 * .3, width: ax - LX - 6, height: 1.8, borderWidth: 0, backgroundColor: C.red, font: reg }); st.enableReadOnly();
    st.acroField.getWidgets()[0].dict.set(L.PDFName.of('F'), L.PDFNumber.of(2));
    nok.acroField.getWidgets()[0].dict.set(L.PDFName.of('A'), js(pdf, `var s=this.getField('strike${i}');s.display=event.target.value!='Off'?display.visible:display.hidden;this.calculateNow();`));
  });
  const list = page.node.lookupMaybe(L.PDFName.of('Annots'), L.PDFArray); annots.forEach((a) => list.push(a));
  const co = [];
  [[RX - 180, sy + 2, 180, 30, 24, C.ink, C.white]].forEach(([x, y, w, h, size, color, bg], n) => {
    const f = form.createTextField('total' + n); f.setText(money(total)); f.setAlignment(L.TextAlignment.Right);
    f.addToPage(page, { x, y, width: w, height: h, borderWidth: 0, backgroundColor: bg, textColor: color, font: bold }); f.setFontSize(size); f.updateAppearances(bold); f.enableReadOnly();
    f.acroField.dict.set(L.PDFName.of('AA'), pdf.context.obj({ C: js(pdf, `var a=[${amts.join(',')}],t=0;for(var i=0;i<a.length;i++)if(this.getField('nok'+i).value=='Off')t+=a[i];event.value=util.printf('%,0.2f',t/100);`) })); co.push(f.ref);
  });
  form.acroForm.dict.set(L.PDFName.of('CO'), pdf.context.obj(co));
  page.drawRectangle({ x: LX, y: 40, width: RX - LX, height: 146, borderColor: C.blue, borderWidth: 1.6, borderDashArray: [6, 4] });
  t('Managing Director - sign here to approve', LX + 12, 167, 12, bold, C.blue);
  t(ref, RX, 24, 8, reg, C.grey, true);
  pdf.setTitle(ref); pdf.setSubject('IBA MD Approval'); pdf.setKeywords(['IBA-MDA:' + ref, ...(test ? ['IBA-MDA-TEST'] : [])]);
  return pdf.save({ updateFieldAppearances: false });
}

// One invoice: a copy of its own PDF. The boxes go where page 1 is empty (bottom right first); on a full page the page is made
// smaller and the boxes go under it, so nothing is covered.
async function singlePdf(bytes, ref, test, h) {
  const BW = 88, BH = h ? 70 : 60, GAP = 2, src = await L.PDFDocument.load(bytes, { ignoreEncryption: true }); let page = src.getPage(0);
  if (src.isEncrypted) throw new Error('this PDF is locked, it cannot be stamped');
  if (['nok0', 'comment0'].some((n) => src.getForm().getFieldMaybe(n))) throw new Error('this PDF already has an MD Approval box');
  const rebuild = async (k, up) => {
    const box = page.getCropBox(), rot = ((page.getRotation().angle % 360) + 360) % 360, side = rot === 90 || rot === 270;
    const W = side ? box.height : box.width, H = side ? box.width : box.height, w = box.width * k, h = box.height * k;
    const emb = await src.embedPage(page, { left: box.x, bottom: box.y, right: box.x + box.width, top: box.y + box.height });
    const n = src.insertPage(0, [W, H]), dx = (W - W * k) / 2, dy = up * MM;
    const at = { 0: [dx, dy, 0], 90: [dx, dy + w, -90], 180: [dx + w, dy + h, 180], 270: [dx + h, dy, 90] }[rot];
    n.drawPage(emb, { x: at[0], y: at[1], xScale: k, yScale: k, rotate: L.degrees(at[2]) }); src.removePage(1); page = n;
  };
  const b0 = page.getCropBox(); if (page.getRotation().angle % 360 || b0.x || b0.y) await rebuild(1, 0);
  const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise, pg = await doc.getPage(1), v = pg.getViewport({ scale: 2 / MM }); // 2 px per mm
  const c = document.createElement('canvas'); c.width = Math.ceil(v.width); c.height = Math.ceil(v.height);
  const ctx = c.getContext('2d', { willReadFrequently: true }); await pg.render({ canvasContext: ctx, viewport: v }).promise;
  const W = c.width, H = c.height, d = ctx.getImageData(0, 0, W, H).data, S = new Uint32Array((W + 1) * (H + 1)); try { doc.destroy(); } catch (_) {}
  for (let y = 0; y < H; y++) for (let x = 0, r = 0; x < W; x++) { const i = (y * W + x) * 4; if (Math.min(d[i], d[i + 1], d[i + 2]) < 205) r++; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + r; }
  const ink = (x, y, w, h) => S[(y + h) * (W + 1) + x + w] - S[y * (W + 1) + x + w] - S[(y + h) * (W + 1) + x] + S[y * (W + 1) + x];
  let hit = null;
  for (const k of [1, .85, .7]) {
    const w = Math.ceil((BW * k + 2 * GAP) * 2), h = Math.ceil((BH * k + 2 * GAP) * 2), edge = 12;
    for (let y = H - h - edge; y >= edge && !hit; y -= 4) for (let x = W - w - edge; x >= edge; x -= 4) if (ink(x, y, w, h) <= w * h * .0004) { hit = { k, x: x / 2 + GAP, bottom: (H - y - h) / 2 + GAP }; break; }
    if (hit) break;
  }
  if (!hit) { const Hmm = page.getHeight() / MM, Wmm = page.getWidth() / MM, z = Math.min(1, (Wmm - 12) / BW), k = (Hmm - BH * z - 12) / Hmm; if (k < .3) throw new Error('page 1 is too small for the sign box'); await rebuild(k, BH * z + 10); hit = { k: z, x: Wmm - BW * z - 6, bottom: 6 }; }
  const X = (mm) => (hit.x + mm * hit.k) * MM, Y = (mm) => (hit.bottom + mm * hit.k) * MM, Z = (mm) => mm * hit.k * MM, C = COL();
  const bold = await src.embedFont(L.StandardFonts.HelveticaBold), reg = await src.embedFont(L.StandardFonts.Helvetica);
  page.drawRectangle({ x: X(0), y: Y(0), width: Z(88), height: Z(42), borderColor: C.blue, borderWidth: 1.2, borderDashArray: [4, 3] });
  page.drawText('MANAGING DIRECTOR - SIGN HERE TO APPROVE', { x: X(3), y: Y(37.5), size: 7.5 * hit.k, font: bold, color: C.blue });
  if (test) page.drawText('TEST - no invoice changes', { x: X(3), y: Y(43.2), size: 6 * hit.k, font: bold, color: C.red });
  page.drawText('NOT OK', { x: X(0), y: Y(55.5), size: 6.5 * hit.k, font: bold, color: C.red });
  page.drawText('COMMENT (IF NOT OK)', { x: X(12), y: Y(55.5), size: 6.5 * hit.k, font: bold, color: C.grey });
  page.drawText(ref, { x: X(88) - reg.widthOfTextAtSize(ref, 6 * hit.k), y: Y(43.2), size: 6 * hit.k, font: reg });
  if (h) { // p771: the PO's previous payments above the boxes
    page.drawRectangle({ x: X(0), y: Y(60.5), width: Z(88), height: Z(9.5), color: C.pale, borderColor: C.line, borderWidth: .6 });
    const cell = (label, v, x, f, z) => { page.drawText(label, { x: X(x), y: Y(66.6), size: 6 * hit.k, font: bold, color: C.grey }); page.drawText(v, { x: X(x), y: Y(62.3), size: z * hit.k, font: f, color: C.ink }); };
    cell(`PREVIOUS${h.n ? ` (${h.n} INV)` : ''}`, money(h.prev), 2, reg, 9); cell('THIS INVOICE', money(h.now), 31, reg, 9); cell(h.final ? 'TOTAL - PO COMPLETE' : 'TOTAL ON PO ' + plain(h.po), money(h.total), 58, bold, 9);
  }
  const png = qrPng(ref); if (png) page.drawImage(await src.embedPng(png), { x: X(74), y: Y(46), width: Z(14), height: Z(14) });
  const form = src.getForm(), nok = form.createCheckBox('nok0'), cm = form.createTextField('comment0');
  nok.addToPage(page, { x: X(0), y: Y(46), width: Z(9), height: Z(9), borderColor: C.red, borderWidth: 1.2, backgroundColor: C.white }); redX(src, nok, Z(9));
  cm.enableMultiline(); cm.addToPage(page, { x: X(12), y: Y(46), width: Z(60), height: Z(9), borderWidth: .8, borderColor: C.cbd, backgroundColor: C.cbg, font: reg }); cm.setFontSize(8);
  src.setKeywords(['IBA-MDA:' + ref, ...(test ? ['IBA-MDA-TEST'] : [])]);
  return src.save({ updateFieldAppearances: false });
}

// ---------------------------------------------------------------- the SharePoint MD Approval folder, synced on this PC (picked once, Chrome / Edge)
function idb(mode, fn) {
  return new Promise((res) => {
    let rq; try { rq = indexedDB.open('iba-md-approval', 1); } catch (_) { res(null); return; }
    rq.onupgradeneeded = () => rq.result.createObjectStore('h'); rq.onerror = () => res(null);
    rq.onsuccess = () => { try { const tx = rq.result.transaction('h', mode), r = fn(tx.objectStore('h')); tx.oncomplete = () => res(r?.result ?? null); tx.onerror = tx.onabort = () => res(null); } catch (_) { res(null); } };
  });
}
let dir = null; idb('readonly', (s) => s.get('sp-approval')).then((h) => { dir = dir || h; });
async function folder() { // must run from the click: the browser may ask
  if (!window.showDirectoryPicker) throw new Error('Use Chrome or Edge on the office PC: this browser cannot save into the MD Approval folder.');
  if (dir) { let p = await dir.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await dir.requestPermission({ mode: 'readwrite' }); if (p !== 'granted') throw new Error('The browser was not allowed to save in the MD Approval folder.'); try { for await (const _ of dir.keys()) break; return dir; } catch (_) { dir = null; throw new Error('The MD Approval folder was moved or renamed. Press Proceed again and choose it.'); } }
  let h = await window.showDirectoryPicker({ id: 'iba-sp-approval', mode: 'readwrite' });
  if (norm(h.name) !== norm(FOLDER)) { try { h = await h.getDirectoryHandle(FOLDER); } catch (_) { throw new Error('Choose the folder "MD Approval" (OneDrive - IBA > IBA Projects - Documents > MD Approval).'); } }
  const old = await idb('readonly', (s) => s.get('dir')); // p778: the first tests used DC Files\MD Approval, same name: refuse that one
  if (old && await h.isSameEntry(old)) throw new Error('This is the old folder in DC Files. Press Proceed again and choose IBA Projects - Documents > MD Approval (SharePoint).');
  dir = h; await idb('readwrite', (s) => s.put(h, 'sp-approval')); return h;
}
async function saveFile(h, name, bytes) {
  let there = true; try { await h.getFileHandle(name); } catch (e) { if (e.name !== 'NotFoundError') throw e; there = false; }
  if (there) throw new Error('a file with this name is already in MD Approval');
  const f = await h.getFileHandle(name, { create: true }), w = await f.createWritable();
  try { await w.write(bytes); await w.close(); } catch (e) { try { await w.abort(); } catch (_) {} try { await h.removeEntry(name); } catch (_) {} throw e; }
}

// ---------------------------------------------------------------- Proceed
async function findInv(x) {
  const f = G('getSharePointPdfBaseName'), base = typeof f === 'function' ? f(x.r.invName) : String(x.r.invName || '').replace(/\s*\.pdf\s*$/i, '').trim();
  if (!base || norm(base) === 'nil') throw new Error('no invoice PDF name');
  const j = await P().helper('/find?kind=inv&name=' + encodeURIComponent(base + '.pdf') + '&prefix=' + encodeURIComponent([x.site, x.r.po, x.r.invEntryID].filter(Boolean).join('-')));
  if (j.found && j.how === 'exact') return j.found;
  throw new Error(j.found ? 'only a similar PDF name found' : 'PDF not found in DC Files\\INVOICE');
}
async function proceed(picked, say, md) {
  const out = { files: [], problems: [], md }, what = (x) => `PO ${x.r.po} · ${x.r.invNumber || x.r.invEntryID || ''}`;
  const h = await folder();
  // p784: a busy helper answers late (it does one job at a time), so ask again before giving up, and say the real reason
  let ok = null; for (let i = 0; i < 4 && !ok?.ok; i++) { if (i) { say(`Waiting for the print helper · try ${i + 1} of 4`); await new Promise((r) => setTimeout(r, 2500)); } ok = await P().checkHelper(); if (/token|key/i.test(ok?.error || '')) break; }
  if (!ok?.ok) throw new Error(`${String(ok?.error || 'The print helper did not answer').replace(/\.\s*$/, '')}. ${/token|key/i.test(ok?.error || '') ? 'Paste its key in Ready to Print.' : 'Double-click "Install print helper.bat" in D:\\IBA OFFICE\\print-helper, wait 10 seconds, then press Proceed again.'}`);
  L = await P().pdfLib();
  const good = [];
  for (const x of picked) { say(`Looking for the invoice PDFs · ${good.length + out.problems.length + 1} of ${picked.length}`); try { x.file = await findInv(x); good.push(x); } catch (e) { out.problems.push(what(x) + ': ' + (e.message || e)); } }
  say('Reading the previous payments');
  const lost = new Set(await addHistory(good)); lost.forEach((x) => out.problems.push(what(x) + ': the previous payments could not be read, try again'));
  const groups = plan(good.filter((x) => !lost.has(x))), now = new Date(), q = new Date(now.getTime() + 3 * 3600e3).toISOString(), stamp = q.slice(0, 10).replace(/-/g, '') + '-' + q.slice(11, 19).replace(/:/g, '');
  const date = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Qatar' });
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i], ref = `MDA-${stamp}-${i + 1}`; say(`Making PDF ${i + 1} of ${groups.length}`);
    const one = g.items[0], label = g.kind === 'single' ? `PO ${one.r.po} ${fileText(noVendor(one.vendor) ? '' : one.vendor)}` : `${g.kind === 'vendor' ? 'Vendor' : 'Site'} ${fileText(g.name)}`;
    const name = `${md ? '' : 'TEST '}${label.trim()} ${ref}.pdf`;
    try {
      const bytes = g.kind === 'single' ? await singlePdf(await P().helper('/pdf?kind=inv&file=' + encodeURIComponent(one.file), { bytes: true, timeout: 60000 }), ref, !md, one.h) : await summaryPdf(g, ref, date, !md);
      await saveFile(h, name, bytes);
      g.items.forEach((x) => { ticked.delete(idOf(x)); made.add(idOf(x)); }); // p776: done = unticked, so Proceed cannot make it twice by mistake
      out.files.push({ name, kind: g.kind, title: `${label.trim()}${g.part ? ' (part ' + g.part + ')' : ''}`, n: g.items.length, total: g.items.reduce((s, x) => s + pay(x), 0) });
    } catch (e) { out.problems.push(`${label}: ${e.message || e}`); }
  }
  return out;
}
// p783 (martin): the email is already filled, the invoice name = the link. The ready email file (.eml, X-Unsent) is the way without the helper.
const mailHtml = (files) => `<html><head><meta charset="utf-8"></head><body style="font-family:Calibri,Arial,sans-serif;font-size:11pt"><p>For your approval:</p>${files.map((f) => `<p><a href="${esc(mdUrl(f.name))}">${esc(f.title)}</a> - QAR ${money(f.total)}</p>`).join('')}</body></html>`;
// p785 (martin): the Send to switch decides who gets it. The MD = the one user whose Position is Managing Director / CEO in the user list.
function mdEmail() {
  const all = Object.values(G('allApproverData') || G('allApproverDataCache') || {}).filter((u) => u && /managing director|\bceo\b|chief executive/i.test(String(u.Position || '')) && /^\S+@\S+\.\S+$/.test(String(u.Email || '').trim()));
  const list = [...new Set(all.map((u) => String(u.Email).trim().toLowerCase()))]; return list.length === 1 ? list[0] : '';
}
const mailTo = (md) => md ? mdEmail() : String(me().Email || '').trim();
const mailSubject = (files, md) => `${md ? '' : 'TEST - '}MD Approval - ${files.length} PDF${files.length === 1 ? '' : 's'} to sign`;
// The print helper gives it to Outlook on this PC: Me (test) = sent at once, MD = opened filled, he presses Send himself.
// A helper without this job (or not running) = nothing was sent, so the ready email file is downloaded instead.
async function email(files, md) {
  const to = mailTo(md);
  try {
    const a = await P().helper('/dna-mail', { method: 'POST', timeout: 45000, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, subject: mailSubject(files, md), html: mailHtml(files), send: !md && !!to }) });
    if (a.sent) return `<b>Sent to you (${esc(to)}).</b>${a.outlookOpen ? '' : ' Outlook was closed: open it so the email leaves the Outbox.'}`;
    return `<b>Outlook opened the email.</b> ${to ? `It is addressed to ${esc(to)}. ` : 'Type the address, '}${to ? 'Check it, then press Send.' : 'then press Send.'}`;
  } catch (e) {
    const m = String(e.message || e); if (!/Unknown request|not running|^Outlook: /i.test(m)) return `<b>The email was not confirmed:</b> ${esc(m)}`;
    saveDraft(files, md); if (/^Outlook: /.test(m)) return `<b>Outlook could not be used from the app.</b> Double-click the downloaded file "MD Approval email" (Ctrl+J) instead. <small>${esc(m)}</small>`;
    return '<b>Double-click the downloaded file "MD Approval email" (Ctrl+J).</b> Outlook opens it filled, then press Send. To skip this file next time, run "Install print helper.bat" once.';
  }
}
function draft(files, md) {
  const to = mailTo(md), subject = mailSubject(files, md), html = mailHtml(files);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(html))).replace(/.{76}/g, '$&\r\n');
  return [...(to ? ['To: ' + to] : []), 'Subject: ' + subject, 'X-Unsent: 1', 'MIME-Version: 1.0', 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64, ''].join('\r\n');
}
function saveDraft(files, md) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([draft(files, md)], { type: 'message/rfc822' }));
  a.href = u; a.download = 'MD Approval email.eml'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
// ---------------------------------------------------------------- the tab in Rafi's CEO list
function render(host, groups) {
  try { window.ibaEnsureApproversFresh?.(); } catch (_) {} // the user list, for the MD's address
  const all = groups.flatMap((g) => g.items.map((x) => ({ vendor: g.vendor, site: String(x.site || ''), r: x.r })));
  const live = new Set(all.map(idOf)); [...ticked].forEach((k) => { if (!live.has(k)) ticked.delete(k); }); all.forEach((x) => { if (!pay(x)) ticked.delete(idOf(x)); });
  const shown = plan(all), sumOf = (l) => l.reduce((n, x) => n + pay(x), 0), many = (n) => `${n} invoice${n === 1 ? '' : 's'}`;
  // p774 (martin): a tab each for vendor summary, site summary (single vendors at one site) and single invoice; one full-width list, one row per invoice.
  // Ticks in all three tabs count together. A group head = one PDF that Proceed would make.
  const TABS = [['vendor', 'Vendor summary', 'Vendors with 2 or more invoices: one page for each vendor.'], ['site', 'Site summary · several vendors', 'Single vendors at the same site: one page for each site.'], ['single', 'Single invoice', 'Only one at the site: the invoice itself, with a sign box.']];
  const of = Object.fromEntries(TABS.map(([k]) => [k, shown.flatMap((g) => g.kind === k ? g.items : [])]));
  if (!of[pane].length) pane = (TABS.find(([k]) => of[k].length) || TABS[0])[0];
  const row = (x, kind) => { const po = 'PO ' + x.r.po, inv = 'Inv ' + (x.r.invNumber || x.r.invEntryID || '-'), c = kind === 'vendor' ? [po, inv, siteLabel(x.site)] : kind === 'site' ? [x.vendor, po, inv] : [x.vendor, po + ' · ' + inv, siteLabel(x.site)];
    return `<label class="ln"><input type="checkbox" data-mda-id="${esc(idOf(x))}" aria-label="PO ${esc(x.r.po)}"${pay(x) ? '' : ' data-none disabled'}>${c.map((v, i) => `<span class="${i ? '' : 'm'}" title="${esc(v)}">${esc(v)}</span>`).join('')}<i${pay(x) ? '' : ' class="none" title="Type the amount to pay on the invoice, then refresh the office"'}>${pay(x) ? money(pay(x)) : 'No amount to pay'}</i></label>`; };
  const paneHtml = (k, note) => { const l = shown.map((g, i) => [g, i]).filter(([g]) => g.kind === k);
    if (!l.length) return '<p>Nothing here now.</p>';
    return `<label class="all"><input type="checkbox" data-mda-all="${k}" aria-label="Tick all in this tab"><span>Tick all ${of[k].length} in this tab</span><em>${note}</em></label>` + (k === 'single' ? `<section class="cd ${k}">${l.map(([g]) => row(g.items[0], k)).join('')}</section>`
      : l.map(([g, i]) => `<section class="cd ${k}"><label class="hd"><input type="checkbox" data-mda-g="${i}" aria-label="Tick all of ${esc(g.name)}"><span><b>${esc(g.name)}</b><small>${many(g.items.length)}${g.part ? ' · part ' + g.part : ''}</small></span><i>${money(sumOf(g.items))}</i></label>${g.items.map((x) => row(x, k)).join('')}</section>`).join('')); };
  try { const bx = host.closest('.iba-off-box'); if (bx) { bx.style.width = 'min(1120px,96vw)'; } } catch (_) {}
  host.innerHTML = `<style>
    .iba-mda{font-size:14px;color:#EAF0F7;min-height:62vh}.iba-mda input[type=checkbox]{width:19px;height:19px;margin:0;flex:none;accent-color:#3FD1C1;cursor:pointer}
    .iba-mda .bar{position:sticky;top:-14px;z-index:2;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;padding:12px 14px;margin:0 0 12px;background:#17202D;border:1px solid #33445A;border-radius:12px}
    .iba-mda .to{display:flex;align-items:center;gap:8px;color:#9FB0C2}.iba-mda .seg{display:flex;border:1px solid #33445A;border-radius:9px;overflow:hidden}#iba-office .iba-mda .seg button,.iba-mda .seg button{padding:7px 12px;color:#EAF0F7;background:none;border:0;border-radius:0;margin:0;font:inherit;cursor:pointer}#iba-office .iba-mda .seg .on,.iba-mda .seg .on{background:#24435A;font-weight:700}#iba-office .iba-mda .seg .on.md,.iba-mda .seg .on.md{background:#E5C985;color:#1A1405}
    .iba-mda .sum{flex:1;min-width:210px}.iba-mda .sum b{display:block;font-size:17px;font-variant-numeric:tabular-nums}.iba-mda .sum small{color:#9FB0C2;font-size:12.5px}
    #iba-office .iba-mda [data-mda-go],#iba-office .iba-mda [data-mda-mail],.iba-mda [data-mda-go],.iba-mda [data-mda-mail]{font-size:15px;font-weight:700;padding:10px 22px;border-radius:10px}
    .iba-mda .tabs{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 10px;border-bottom:1px solid #33445A}
    #iba-office .iba-mda .tabs button,.iba-mda .tabs button{background:none;border:0;border-bottom:3px solid transparent;border-radius:8px 8px 0 0;padding:10px 16px;font-size:14px;font-weight:600;color:#B4C3D2;cursor:pointer}
    #iba-office .iba-mda .tabs button.on,.iba-mda .tabs button.on{color:#FFF;background:#1D2A3B;border-bottom-color:#E3C98A}
    .iba-mda .tabs em{font-style:normal;margin-left:7px;padding:1px 8px;border-radius:99px;background:#2B3A4E;color:#EAF0F7;font-size:12px;font-variant-numeric:tabular-nums}.iba-mda .tabs em.k{background:#3FD1C1;color:#06231F}
    html body .iba-mda.iba-mda label{margin:0!important}.iba-mda [hidden]{display:none!important}
    .iba-mda .all{display:flex;gap:12px;align-items:center;padding:4px 14px 10px;cursor:pointer}.iba-mda .all em{font-style:normal;font-size:12.5px;margin-left:auto}
    .iba-mda .cd{background:#131B27;border:1px solid #2B3A4E;border-radius:12px;overflow:hidden;margin:0 0 12px}
    .iba-mda .hd{display:flex;gap:12px;align-items:center;padding:10px 14px;cursor:pointer;background:#1D2A3B}.iba-mda .hd>span{flex:1;min-width:0}.iba-mda .hd b{font-size:15px}.iba-mda .hd small{margin-left:10px;font-size:12.5px}.iba-mda .hd i{font-weight:700;font-size:15px}
    .iba-mda .ln{display:grid;grid-template-columns:19px minmax(0,1.5fr) minmax(0,1.3fr) minmax(0,1.5fr) 130px;gap:12px;align-items:center;padding:9px 14px;cursor:pointer;border-top:1px solid #223042}.iba-mda .cd.vendor .ln{grid-template-columns:19px 160px minmax(0,1fr) minmax(0,1.5fr) 130px}.iba-mda .single .ln:first-child{border-top:0}
    .iba-mda .ln>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.iba-mda .ln .m{font-weight:600}.iba-mda .cd i{font-style:normal;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .iba-mda .ln:hover{background:#1B2737}.iba-mda .ln.t{background:#16322F}.iba-mda .ln.made .m::after{content:'PDF made';margin-left:8px;padding:1px 7px;border-radius:99px;background:#24435A;font-size:11px;font-weight:600}
    html body .iba-mda.iba-mda.iba-mda .cd :is(label,.m,b,i){color:#EAF0F7!important;-webkit-text-fill-color:currentColor!important;opacity:1!important}html body .iba-mda.iba-mda.iba-mda :is(.ln>span:not(.m),.hd small,.all,.all span,.all em){color:#B4C3D2!important;-webkit-text-fill-color:currentColor!important;opacity:1!important}html body .iba-mda.iba-mda.iba-mda .cd i.none{color:#FF9A8B!important;font-size:12.5px}
    @media(max-width:760px){.iba-mda .ln,.iba-mda .cd.vendor .ln{grid-template-columns:19px minmax(0,1fr) auto}.iba-mda .ln>span:not(.m){grid-column:2}.iba-mda .ln i{grid-column:3;grid-row:1}.iba-mda .all em{display:none}}
    .iba-mda .out:not(:empty){margin:0 0 12px;padding:13px 15px;border:1px solid #2F6B62;border-radius:12px;background:#12241F;line-height:1.55}.iba-mda .out a{color:#E3C98A}.iba-mda .out p{margin:9px 0 0}.iba-mda .out small{color:#9FB0C2}.iba-mda .out button{margin-top:8px}
  </style><div class="iba-mda">
    <div class="bar"><div class="to">Send to <div class="seg"><button type="button" data-mda-to="me">Me (test)</button><button type="button" data-mda-to="md">MD</button></div></div><div class="sum" data-mda-sum></div><button type="button" class="iba-off-sm is-go" data-mda-go></button><button type="button" class="iba-off-sm is-go" data-mda-mail hidden>Email the links to me</button></div>
    <div class="out" data-mda-out></div>${all.length ? `<div class="tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-mda-tab="${k}">${t}<em></em></button>`).join('')}</div>${TABS.map(([k, , note]) => `<div data-mda-pane="${k}" role="tabpanel">${paneHtml(k, note)}</div>`).join('')}` : '<p>No invoice is in CEO Approval.</p>'}</div>`;
  const $ = (s) => host.querySelector(s), go = $('[data-mda-go]'), box = $('[data-mda-out]');
  const pickedNow = () => all.filter((x) => ticked.has(idOf(x)));
  const paint = () => {
    host.querySelectorAll('[data-mda-id]').forEach((c) => { c.checked = ticked.has(c.dataset.mdaId); c.disabled = busy || c.hasAttribute('data-none'); c.parentNode.classList.toggle('t', c.checked); c.parentNode.classList.toggle('made', made.has(c.dataset.mdaId)); });
    const state = (c, list) => { const items = list.filter(pay); const n = items.filter((x) => ticked.has(idOf(x))).length; c.checked = !!n && n === items.length; c.indeterminate = !!n && n < items.length; c.disabled = busy || !items.length; };
    host.querySelectorAll('[data-mda-g]').forEach((c) => state(c, shown[+c.dataset.mdaG].items)); host.querySelectorAll('[data-mda-all]').forEach((c) => state(c, of[c.dataset.mdaAll]));
    host.querySelectorAll('[data-mda-tab]').forEach((b) => { const k = b.dataset.mdaTab, t = of[k].filter((x) => ticked.has(idOf(x))).length, e = b.querySelector('em'); b.classList.toggle('on', k === pane); b.setAttribute('aria-selected', k === pane); e.textContent = t ? `${t} of ${of[k].length}` : of[k].length; e.classList.toggle('k', !!t); });
    host.querySelectorAll('[data-mda-pane]').forEach((d) => { d.hidden = d.dataset.mdaPane !== pane; });
    const p = pickedNow(), g = plan(p), n = (k) => g.filter((x) => x.kind === k).length;
    const sent = !busy && !p.length && !!last?.files.length, mail = $('[data-mda-mail]'); mail.textContent = last?.md ? 'Email the links to the MD' : 'Email the links to me'; host.querySelectorAll('[data-mda-to]').forEach((b) => { const on = (b.dataset.mdaTo === 'md') === toMd; b.className = on ? 'on' + (toMd ? ' md' : '') : ''; b.setAttribute('aria-pressed', on); b.disabled = busy; }); mail.hidden = busy || !last?.files.length; go.hidden = sent; go.disabled = busy || !p.length; go.textContent = busy ? 'Working...' : 'Proceed';
    const parts = [[n('vendor'), 'vendor summary', 'vendor summaries'], [n('site'), 'site summary', 'site summaries'], [n('single'), 'single invoice', 'single invoices']].filter((x) => x[0]).map((x) => x[0] + ' ' + x[x[0] === 1 ? 1 : 2]).join(', ');
    $('[data-mda-sum]').innerHTML = p.length ? `<b>${p.length} ticked · QAR ${money(sumOf(p))}</b><small>Makes ${g.length} PDF${g.length === 1 ? '' : 's'}: ${parts}${toMd ? '. For the MD' + (mdEmail() ? ' (' + esc(mdEmail()) + ')' : '') + ': not marked TEST' : ''}</small>` : sent ? `<b>${last.files.length} PDF${last.files.length === 1 ? '' : 's'} ready</b><small>Email the links, or tick more invoices to make new PDFs.</small>` : '<b>Tick what may proceed</b><small>Ticks in all three tabs go together. Unticked invoices stay in the list.</small>';
  };
  const showOut = () => {
    if (!last) { box.replaceChildren(); return; }
    box.innerHTML = (last.files.length ? `<b>${last.files.length} ${last.md ? '' : 'test '}PDF${last.files.length === 1 ? '' : 's'} saved in SharePoint, IBA Projects &gt; MD Approval.</b> ${last.md ? 'The invoices stay in CEO Approval: after the signature, change the status yourself.' : 'No invoice was changed.'}<br>${last.files.map((f) => `<a href="${esc(mdUrl(f.name))}" target="_blank" rel="noopener">${esc(f.title)}</a> · QAR ${money(f.total)}`).join('<br>')}<br><small data-mda-next>Next: press <b>Email the links to ${last.md ? 'the MD' : 'me'}</b> above. ${last.md ? 'Outlook opens the email ready, you press Send.' : 'It is sent through your Outlook.'} The links work after OneDrive has uploaded the files.</small>` : '') +
      (last.problems.length ? `<p><b>Not made (${last.problems.length}):</b><br>${last.problems.map(esc).join('<br>')}</p>` : '');
  };
  host.addEventListener('change', (e) => {
    const c = e.target, set = (x) => { if (pay(x)) ticked[c.checked ? 'add' : 'delete'](idOf(x)); };
    if (c.dataset.mdaId) ticked[c.checked ? 'add' : 'delete'](c.dataset.mdaId); else if (c.dataset.mdaG) shown[+c.dataset.mdaG].items.forEach(set); else if (c.dataset.mdaAll) of[c.dataset.mdaAll].forEach(set); else return;
    paint();
  });
  host.querySelectorAll('[data-mda-to]').forEach((b) => b.addEventListener('click', () => { if (!busy) { toMd = b.dataset.mdaTo === 'md'; paint(); } }));
  host.querySelectorAll('[data-mda-tab]').forEach((b) => b.addEventListener('click', () => { pane = b.dataset.mdaTab; paint(); }));
  const toTop = () => { try { const bx = host.closest('.iba-off-box'); if (bx) bx.scrollTop = 0; } catch (_) {} };
  $('[data-mda-mail]').addEventListener('click', async () => {
    if (busy || !last?.files.length) return; const l = last, t = $('[data-mda-next]'); busy = true; paint(); t.textContent = l.md ? 'Opening the email in Outlook...' : 'Sending the email to you...';
    try { t.innerHTML = await email(l.files, l.md); } finally { busy = false; paint(); }
  });
  go.addEventListener('click', async () => {
    if (busy || !isSuper()) return; const p = pickedNow(); if (!p.length) return;
    busy = true; last = null; paint(); toTop(); box.textContent = dir ? 'Starting...' : 'Choose the folder IBA Projects - Documents > MD Approval (only the first time).';
    try { last = await proceed(p, (t) => { box.textContent = t; }, toMd); showOut(); }
    catch (e) { box.textContent = e.name === 'AbortError' ? 'No folder was chosen, so nothing was made.' : 'Nothing more was made: ' + (e.message || e); }
    finally { busy = false; paint(); }
  });
  showOut(); paint();
}
window.ibaMdApproval = { VERSION, render, _test: { plan, summaryPdf: async (...a) => { L = await P().pdfLib(); return summaryPdf(...a); }, singlePdf: async (...a) => { L = await P().pdfLib(); return singlePdf(...a); }, email, draft, ticked } };
console.info('%cIBA MD Approval ' + VERSION + ' loaded', 'color:#138A97;font-weight:700');
})();
