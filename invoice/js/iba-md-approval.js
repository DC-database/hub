/* 18.0.0 patch 769 (martin): MD Approval, the pick list in Rafi's CEO list (tab "For MD · PDF").
   martin ticks the CEO Approval invoices that may proceed; unticked ones stay in the list. Proceed makes the PDFs:
     - vendor with 2+ ticked invoices             = one summary page for the vendor
     - the other ticked ones, 2+ at the same site = one summary page for the site
     - only one left at a site                    = the invoice PDF itself (a copy) with the Not OK + sign box on page 1
   and saves them in DC Files\MD Approval (the folder is picked once in this browser), then opens an email with the links.
   For now it only sends to the person who presses it, as a TEST: no invoice, status, note or history is changed, and the
   PDFs in DC Files\INVOICE are only read. Sending to the MD opens when the signed PDF can be read back. */
(function () {
'use strict';
if (window.ibaMdApproval) return;
const VERSION = 'p769', ROOT = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/DC%20Files/', FOLDER = 'MD Approval';
const MM = 72 / 25.4, MAX_LINES = 20;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const cents = (v) => Math.round((parseFloat(String(v ?? '').replace(/,/g, '')) || 0) * 100);
const money = (c) => (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const P = () => window.ibaOfficePrint;
const G = (n) => { try { return (0, eval)('typeof ' + n + ' !== "undefined" ? ' + n + ' : undefined'); } catch (_) { return undefined; } };
const isSuper = () => { try { const f = G('imIsCurrentUserSuperAdmin'); return typeof f === 'function' && !!f(); } catch (_) { return false; } };
const me = () => G('currentApprover') || window.currentApprover || {};
const plain = (s) => String(s ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[^\x20-\x7E\u00A1-\u00FF]/g, ' ').replace(/\s+/g, ' ').trim(); // the PDF fonts know Latin letters only
const fileText = (s) => plain(s).replace(/·/g, '-').replace(/[\\/:*?"<>|#%~&{}]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).replace(/[. ]+$/, '');
const invUrl = (file) => ROOT + 'INVOICE/' + encodeURIComponent(file);
const mdUrl = (file) => ROOT + encodeURIComponent(FOLDER) + (file ? '/' + encodeURIComponent(file) : '');

// ---------------------------------------------------------------- what is ticked, and what it becomes
const ticked = new Set(); let busy = false, last = null;
const idOf = (x) => x.r.po + '/' + x.r.key;
const noVendor = (v) => !v || norm(v) === 'vendor not found';
function siteName(code) {
  const list = G('allSitesCSVData'); if (!Array.isArray(list)) return '';
  const hit = list.find((s) => String(s.Warehouse ?? '').trim() === String(code).trim());
  return hit ? plain(hit.Description) : '';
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
  const LX = 37, RX = 558, H = 841.89, total = g.items.reduce((s, x) => s + cents(x.r.invValue), 0);
  const t = (s, x, y, size, font, color, right) => { const v = plain(s); page.drawText(v, { x: right ? x - font.widthOfTextAtSize(v, size) : x, y, size, font, color: color || C.ink }); };
  const png = qrPng(ref); if (png) page.drawImage(await pdf.embedPng(png), { x: RX - 50, y: H - 84, width: 50, height: 50 });
  const logo = await logoOf(pdf); if (logo) { const s = Math.min(176 / logo.width, 50 / logo.height); page.drawImage(logo, { x: LX, y: H - 84 + (50 - logo.height * s) / 2, width: logo.width * s, height: logo.height * s }); } else { t('IBA', LX, H - 58, 24, bold, C.blue); t('Invoice approval', LX, H - 73, 9.5, reg, C.grey); }
  t('MD APPROVAL REF', RX - 58, H - 48, 7, bold, C.grey, true); t(ref, RX - 58, H - 61, 10, bold, C.ink, true);
  if (test) t('TEST - no invoice changes', RX - 58, H - 75, 9, bold, C.red, true);
  t('MD Approval', LX, H - 114, 24, bold); t(g.kind === 'vendor' ? 'Vendor summary' : 'Site summary', LX + bold.widthOfTextAtSize('MD Approval ', 24), H - 114, 24, bold, C.blue);
  t(`Sent ${date}${g.part ? ' - part ' + g.part : ''}`, LX, H - 131, 10, reg, C.grey);
  // strip: name, number, total
  const sy = H - 184; page.drawRectangle({ x: LX, y: sy, width: RX - LX, height: 42, borderColor: C.line, borderWidth: 1 });
  page.drawRectangle({ x: 408, y: sy + .5, width: RX - 408.5, height: 41, color: C.pale });
  t(g.kind === 'vendor' ? 'VENDOR' : 'SITE', LX + 10, sy + 28, 7.5, bold, C.grey); t(clip(bold, g.name, 13, 265), LX + 10, sy + 10, 13, bold);
  t('INVOICES', 330, sy + 28, 7.5, bold, C.grey); t(String(g.items.length), 330, sy + 10, 13, bold);
  t('TOTAL - QAR', RX - 10, sy + 28, 7.5, bold, C.grey, true);
  // table: vendor name = link to the invoice PDF; comment under the line, or beside it when the list is long
  const top = sy - 16, long = g.items.length > 8, room = top - 20 - 208, rowH = Math.min(long ? 30 : 48, room / g.items.length), box = Math.min(20, rowH - 4);
  page.drawRectangle({ x: LX, y: top - 18, width: RX - LX, height: 18, color: C.blue });
  const head = (s, x, r) => t(s, x, top - 12, 7.5, bold, C.white, r);
  const cx = long ? { no: 60, amt: 372, cm: 380, cw: 134 } : { no: 60, amt: 500, cm: 128, cw: 372 };
  head('S/N', LX + 4); head('VENDOR / INVOICE', cx.no); if (!long) head('P.O. NO.', 330); head('AMOUNT (QAR)', cx.amt, true); if (long) head('COMMENT', cx.cm); head('NOT OK', RX - 5, true);
  const amts = [], annots = [];
  g.items.forEach((x, i) => {
    const y0 = top - 18 - rowH * (i + 1), base = long ? y0 + rowH / 2 + 1 : y0 + rowH - 14, amt = cents(x.r.invValue); amts.push(amt);
    const f1 = long ? 9 : 10.5, name = clip(bold, x.vendor, f1, long ? 230 : 262), w = bold.widthOfTextAtSize(name, f1);
    t(String(i + 1), LX + 8, base - 3, 9.5, reg);
    t(name, cx.no, base, f1, bold, C.blue); page.drawLine({ start: { x: cx.no, y: base - 1.6 }, end: { x: cx.no + w, y: base - 1.6 }, thickness: .7, color: C.blue });
    annots.push(pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [cx.no - 2, base - 4, cx.no + w + 2, base + f1 + 1], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: L.PDFString.of(invUrl(x.file)) } })));
    const inv = 'Inv ' + (x.r.invNumber || x.r.invEntryID || '-');
    t(clip(reg, long ? `PO ${x.r.po} - ${inv}${g.kind === 'vendor' && x.site ? ' - site ' + x.site : ''}` : inv + (g.kind === 'vendor' && x.site ? ' - site ' + siteLabel(x.site) : ''), 8, long ? 232 : 262), cx.no, base - 11, 8, reg, C.grey);
    if (!long) t(x.r.po, 330, base - 3, 10, reg);
    t(money(amt), cx.amt, base - 3, 10, bold, C.ink, true);
    const cy = long ? y0 + 4 : y0 + 5, ch = long ? rowH - 8 : 15; if (!long) t('COMMENT LINE ' + (i + 1), cx.no, cy + 5, 6.5, bold, C.grey);
    const cm = form.createTextField('comment' + i); cm.addToPage(page, { x: cx.cm, y: cy, width: cx.cw, height: ch, borderWidth: .8, borderColor: C.cbd, backgroundColor: C.cbg, font: reg }); cm.setFontSize(8);
    const bx = RX - box - 8, by = long ? y0 + (rowH - box) / 2 : base - 9, nok = form.createCheckBox('nok' + i);
    nok.addToPage(page, { x: bx, y: by, width: box, height: box, borderColor: C.red, borderWidth: 1.2, backgroundColor: C.white }); redX(pdf, nok, box);
    // red line through the row (hidden until X), shown by viewers that run the PDF's own script (Adobe)
    const st = form.createTextField('strike' + i); st.addToPage(page, { x: LX, y: base - 1, width: (long ? cx.amt : bx - 6) - LX, height: 1.8, borderWidth: 0, backgroundColor: C.red, font: reg }); st.enableReadOnly();
    st.acroField.getWidgets()[0].dict.set(L.PDFName.of('F'), L.PDFNumber.of(2));
    nok.acroField.getWidgets()[0].dict.set(L.PDFName.of('A'), js(pdf, `var s=this.getField('strike${i}');s.display=event.target.value!='Off'?display.visible:display.hidden;this.calculateNow();`));
    page.drawLine({ start: { x: LX, y: y0 }, end: { x: RX, y: y0 }, thickness: .6, color: C.line });
  });
  const list = page.node.lookupMaybe(L.PDFName.of('Annots'), L.PDFArray); annots.forEach((a) => list.push(a));
  const end = top - 18 - rowH * g.items.length; t('Total for approval - QAR', 408, end - 22, 10, reg, C.grey, true);
  const co = [];
  [[430, sy + 5, 118, 19, 14, C.blue, C.pale], [418, end - 29, 140, 21, 15, C.ink, C.white]].forEach(([x, y, w, h, size, color, bg], n) => {
    const f = form.createTextField('total' + n); f.setText(money(total)); f.setAlignment(L.TextAlignment.Right);
    f.addToPage(page, { x, y, width: w, height: h, borderWidth: 0, backgroundColor: bg, textColor: color, font: bold }); f.setFontSize(size); f.updateAppearances(bold); f.enableReadOnly();
    f.acroField.dict.set(L.PDFName.of('AA'), pdf.context.obj({ C: js(pdf, `var a=[${amts.join(',')}],t=0;for(var i=0;i<a.length;i++)if(this.getField('nok'+i).value=='Off')t+=a[i];event.value=util.printf('%,0.2f',t/100);`) })); co.push(f.ref);
  });
  form.acroForm.dict.set(L.PDFName.of('CO'), pdf.context.obj(co));
  page.drawRectangle({ x: LX, y: 46, width: 250, height: 125, borderColor: C.blue, borderWidth: 1.3, borderDashArray: [5, 3] });
  t('MANAGING DIRECTOR - SIGN HERE TO APPROVE', LX + 9, 157, 8, bold, C.blue);
  t(ref, RX, 24, 7, reg, C.grey, true);
  pdf.setTitle(ref); pdf.setSubject('IBA MD Approval'); pdf.setKeywords(['IBA-MDA:' + ref, ...(test ? ['IBA-MDA-TEST'] : [])]);
  return pdf.save({ updateFieldAppearances: false });
}

// One invoice: a copy of its own PDF. The boxes go where page 1 is empty (bottom right first); on a full page the page is made
// smaller and the boxes go under it, so nothing is covered.
async function singlePdf(bytes, ref, test) {
  const BW = 88, BH = 60, GAP = 2, src = await L.PDFDocument.load(bytes, { ignoreEncryption: true }); let page = src.getPage(0);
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
  const png = qrPng(ref); if (png) page.drawImage(await src.embedPng(png), { x: X(74), y: Y(46), width: Z(14), height: Z(14) });
  const form = src.getForm(), nok = form.createCheckBox('nok0'), cm = form.createTextField('comment0');
  nok.addToPage(page, { x: X(0), y: Y(46), width: Z(9), height: Z(9), borderColor: C.red, borderWidth: 1.2, backgroundColor: C.white }); redX(src, nok, Z(9));
  cm.enableMultiline(); cm.addToPage(page, { x: X(12), y: Y(46), width: Z(60), height: Z(9), borderWidth: .8, borderColor: C.cbd, backgroundColor: C.cbg, font: reg }); cm.setFontSize(8);
  src.setKeywords(['IBA-MDA:' + ref, ...(test ? ['IBA-MDA-TEST'] : [])]);
  return src.save({ updateFieldAppearances: false });
}

// ---------------------------------------------------------------- DC Files\MD Approval on this PC (picked once, Chrome / Edge)
function idb(mode, fn) {
  return new Promise((res) => {
    let rq; try { rq = indexedDB.open('iba-md-approval', 1); } catch (_) { res(null); return; }
    rq.onupgradeneeded = () => rq.result.createObjectStore('h'); rq.onerror = () => res(null);
    rq.onsuccess = () => { try { const tx = rq.result.transaction('h', mode), r = fn(tx.objectStore('h')); tx.oncomplete = () => res(r?.result ?? null); tx.onerror = tx.onabort = () => res(null); } catch (_) { res(null); } };
  });
}
let dir = null; idb('readonly', (s) => s.get('dir')).then((h) => { dir = dir || h; });
async function folder() { // must run from the click: the browser may ask
  if (!window.showDirectoryPicker) throw new Error('Use Chrome or Edge on the office PC: this browser cannot save into the MD Approval folder.');
  if (dir) { let p = await dir.queryPermission({ mode: 'readwrite' }); if (p !== 'granted') p = await dir.requestPermission({ mode: 'readwrite' }); if (p !== 'granted') throw new Error('The browser was not allowed to save in the MD Approval folder.'); try { for await (const _ of dir.keys()) break; return dir; } catch (_) { dir = null; throw new Error('The MD Approval folder was moved or renamed. Press Proceed again and choose it.'); } }
  let h = await window.showDirectoryPicker({ id: 'iba-md-approval', mode: 'readwrite' });
  if (norm(h.name) !== norm(FOLDER)) { try { h = await h.getDirectoryHandle(FOLDER); } catch (_) { throw new Error('Choose the folder "MD Approval" (OneDrive - IBA > DC Files > MD Approval).'); } }
  dir = h; await idb('readwrite', (s) => s.put(h, 'dir')); return h;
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
async function proceed(picked, say) {
  const out = { files: [], problems: [] }, what = (x) => `PO ${x.r.po} · ${x.r.invNumber || x.r.invEntryID || ''}`;
  const h = await folder();
  const ok = await P().checkHelper(); if (!ok || !ok.ok) throw new Error('The print helper is not running on this PC. It is needed to read the invoice PDFs.');
  L = await P().pdfLib();
  const good = [];
  for (const x of picked) { say(`Looking for the invoice PDFs · ${good.length + out.problems.length + 1} of ${picked.length}`); try { x.file = await findInv(x); good.push(x); } catch (e) { out.problems.push(what(x) + ': ' + (e.message || e)); } }
  const groups = plan(good), now = new Date(), q = new Date(now.getTime() + 3 * 3600e3).toISOString(), stamp = q.slice(0, 10).replace(/-/g, '') + '-' + q.slice(11, 19).replace(/:/g, '');
  const date = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Qatar' });
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i], ref = `MDA-${stamp}-${i + 1}`; say(`Making PDF ${i + 1} of ${groups.length}`);
    const one = g.items[0], label = g.kind === 'single' ? `PO ${one.r.po} ${fileText(noVendor(one.vendor) ? '' : one.vendor)}` : `${g.kind === 'vendor' ? 'Vendor' : 'Site'} ${fileText(g.name)}`;
    const name = `TEST ${label.trim()} ${ref}.pdf`;
    try {
      const bytes = g.kind === 'single' ? await singlePdf(await P().helper('/pdf?kind=inv&file=' + encodeURIComponent(one.file), { bytes: true, timeout: 60000 }), ref, true) : await summaryPdf(g, ref, date, true);
      await saveFile(h, name, bytes);
      out.files.push({ name, kind: g.kind, title: `${label.trim()}${g.part ? ' (part ' + g.part + ')' : ''}`, n: g.items.length, total: g.items.reduce((s, x) => s + cents(x.r.invValue), 0) });
    } catch (e) { out.problems.push(`${label}: ${e.message || e}`); }
  }
  return out;
}
function mailto(files) { // opens the PC's own mail program; the links go in while the address stays short enough for Windows
  const to = String(me().Email || '').trim(), subject = `TEST - MD Approval - ${files.length} PDF${files.length === 1 ? '' : 's'} to sign`;
  const make = (links) => 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(
    ['For your approval:', '', ...files.flatMap((f) => [`${f.title} - QAR ${money(f.total)}`, ...(links ? [mdUrl(f.name)] : []), '']), 'All files (MD Approval folder):', mdUrl(''), ''].join('\r\n'));
  const full = make(true); if (full.length <= 1900) return full;
  const short = make(false); if (short.length <= 1900) return short;
  return 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent('For your approval:\r\n\r\nMD Approval folder:\r\n' + mdUrl('') + '\r\n');
}

// ---------------------------------------------------------------- the tab in Rafi's CEO list
function render(host, groups) {
  const all = groups.flatMap((g) => g.items.map((x) => ({ vendor: g.vendor, site: String(x.site || ''), r: x.r })));
  const live = new Set(all.map(idOf)); [...ticked].forEach((k) => { if (!live.has(k)) ticked.delete(k); });
  const shown = plan(all), kinds = { vendor: 'Vendor summary', site: 'Site summary', single: 'Single invoice' };
  host.innerHTML = `<style>.iba-mda-bar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:0 0 8px}.iba-mda-bar label{white-space:nowrap}.iba-mda-out:not(:empty){margin:0 0 10px;padding:9px 11px;border:1px solid #3A4A5E;border-radius:8px}.iba-mda-out a{color:#E3C98A}.iba-mda-t td:first-child,.iba-mda-t th:first-child{width:26px;text-align:center}.iba-mda-t input{width:17px;height:17px}.iba-mda-t .g td{border-top:1px solid #3A4A5E;font-weight:700}</style>
    <div class="iba-mda-bar"><b>Send to:</b><label><input type="radio" name="iba-mda-to" checked> Me (test)</label><label title="Opens when his signed PDF can be read back"><input type="radio" name="iba-mda-to" disabled> MD (not open yet)</label>
    <button type="button" class="iba-off-sm is-go" data-mda-go></button><span data-mda-sum></span></div><div class="iba-mda-out" data-mda-out></div>
    <div class="iba-off-rows"><table class="iba-ceo-t iba-mda-t"><thead><tr><th><input type="checkbox" data-mda-all aria-label="Tick all"></th><th>Vendor</th><th>PO</th><th>Invoice no.</th><th>Site</th><th class="n">Amount</th></tr></thead><tbody>${shown.map((g, i) => `<tr class="g"><td>${g.items.length > 1 ? `<input type="checkbox" data-mda-g="${i}" aria-label="Tick group">` : ''}</td><td colspan="4">${kinds[g.kind]} · ${esc(g.kind === 'single' ? siteLabel(g.items[0].site) : g.name)}${g.part ? ' · part ' + g.part : ''} · ${g.items.length} invoice${g.items.length === 1 ? '' : 's'}</td><td class="n">${money(g.items.reduce((s, x) => s + cents(x.r.invValue), 0))}</td></tr>` +
      g.items.map((x) => `<tr><td><input type="checkbox" data-mda-id="${esc(idOf(x))}" aria-label="PO ${esc(x.r.po)}"></td><td>${esc(x.vendor)}</td><td>${esc(x.r.po)}</td><td>${esc(x.r.invNumber || x.r.invEntryID || '')}</td><td>${esc(x.site)}</td><td class="n">${money(cents(x.r.invValue))}</td></tr>`).join('')).join('') || '<tr><td colspan="6">No invoice is in CEO Approval.</td></tr>'}</tbody></table></div>`;
  const $ = (s) => host.querySelector(s), go = $('[data-mda-go]'), box = $('[data-mda-out]');
  const pickedNow = () => all.filter((x) => ticked.has(idOf(x)));
  const paint = () => {
    host.querySelectorAll('[data-mda-id]').forEach((c) => { c.checked = ticked.has(c.dataset.mdaId); c.disabled = busy; });
    const state = (c, items) => { const n = items.filter((x) => ticked.has(idOf(x))).length; c.checked = !!n && n === items.length; c.indeterminate = !!n && n < items.length; c.disabled = busy; };
    host.querySelectorAll('[data-mda-g]').forEach((c) => state(c, shown[+c.dataset.mdaG].items)); state($('[data-mda-all]'), all);
    const p = pickedNow(), g = plan(p), n = (k) => g.filter((x) => x.kind === k).length;
    go.disabled = busy || !p.length; go.textContent = busy ? 'Working...' : p.length ? `Proceed with ${p.length}` : 'Proceed';
    $('[data-mda-sum]').textContent = p.length ? `QAR ${money(p.reduce((s, x) => s + cents(x.r.invValue), 0))} · makes ${g.length} PDF${g.length === 1 ? '' : 's'}: ${[[n('vendor'), 'vendor summary'], [n('site'), 'site summary'], [n('single'), 'single invoice']].filter((x) => x[0]).map((x) => x.join(' ')).join(', ')}` : 'Tick what may proceed. Unticked invoices stay in this list.';
  };
  const showOut = () => {
    if (!last) { box.replaceChildren(); return; }
    box.innerHTML = (last.files.length ? `<b>${last.files.length} test PDF${last.files.length === 1 ? '' : 's'} saved in DC Files\\MD Approval.</b> No invoice was changed.<br>${last.files.map((f) => `<a href="${esc(mdUrl(f.name))}" target="_blank" rel="noopener">${esc(f.title)}</a> · QAR ${money(f.total)}`).join('<br>')}<br><button type="button" class="iba-off-sm is-go" data-mda-mail>Email the links to me</button> <small>The links work after OneDrive has uploaded the files. The email opens in your mail program, press Send there.</small>` : '') +
      (last.problems.length ? `<p><b>Not made (${last.problems.length}):</b><br>${last.problems.map(esc).join('<br>')}</p>` : '');
    box.querySelector('[data-mda-mail]')?.addEventListener('click', () => { location.href = mailto(last.files); });
  };
  host.addEventListener('change', (e) => {
    const c = e.target, set = (x) => ticked[c.checked ? 'add' : 'delete'](idOf(x));
    if (c.dataset.mdaId) ticked[c.checked ? 'add' : 'delete'](c.dataset.mdaId); else if (c.dataset.mdaG) shown[+c.dataset.mdaG].items.forEach(set); else if (c.hasAttribute('data-mda-all')) all.forEach(set); else return;
    paint();
  });
  go.addEventListener('click', async () => {
    if (busy || !isSuper()) return; const p = pickedNow(); if (!p.length) return;
    busy = true; last = null; paint(); box.textContent = dir ? 'Starting...' : 'Choose the folder DC Files > MD Approval (only the first time).';
    try { last = await proceed(p, (t) => { box.textContent = t; }); showOut(); }
    catch (e) { box.textContent = e.name === 'AbortError' ? 'No folder was chosen, so nothing was made.' : 'Nothing more was made: ' + (e.message || e); }
    finally { busy = false; paint(); }
  });
  showOut(); paint();
}
window.ibaMdApproval = { VERSION, render, _test: { plan, summaryPdf: async (...a) => { L = await P().pdfLib(); return summaryPdf(...a); }, singlePdf: async (...a) => { L = await P().pdfLib(); return singlePdf(...a); }, mailto, ticked } };
console.info('%cIBA MD Approval ' + VERSION + ' loaded', 'color:#138A97;font-weight:700');
})();
