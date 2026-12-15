/* ==========================================================================
   js/iba-1800-pdfpanel.js — 18.0.0 patch 163 (martin)
   One PDF preview panel on the right side of the screen, with Print, used by the
   info robot search window (IBA Office) and by the INV / SRV buttons in Invoice Records.
   - On a PC with the Ready to Print helper (Irwin's PC: localhost:47123, the helper key
     in localStorage iba-print-helper-token-v1), the PDF is read through the helper and drawn
     here page by page (pdf.js, already on the page): INV from DC Files\INVOICE, SRV from
     DC Files\SRV, LPO (by PO number) from Proc - LPO (helper 18.0.0-p163 or newer).
     Print = the browser's own print window for that PDF (any printer, all pages).
   - Everyone else: the PDF opens in the docked PDF window on the right half of the screen
     (js/iba-1705-pdfwin.js), exactly like before. SharePoint does not allow its files inside our page.
   No Firebase reads.
   18.0.0 patch 172 (martin): every PC user can see INV / SRV in this side panel WITHOUT the helper.
     Everyone has the shared DC Files folder synced on their own PC (OneDrive). The first time, the panel asks
     "Pick your DC Files folder" (browser folder picker, Chrome/Edge); the choice is kept in this browser
     (IndexedDB iba-pdfp / h / dc). INV is read from <DC Files>\INVOICE, SRV from <DC Files>\SRV (sub-folders too).
     Irwin's PC keeps the helper (it also prints automatically); if the helper is off there, the folder is used.
     Nothing is uploaded and nothing is read from Firebase.
   ========================================================================== */
(function () {
'use strict';
if (window.ibaPdfPanel) return;
const HELPER = 'http://localhost:47123', TOKEN_KEY = 'iba-print-helper-token-v1', MAX_PAGES = 8;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `
#iba-pdfp{position:fixed;top:0;right:0;bottom:0;width:min(46vw,760px);z-index:2147480060;display:flex;flex-direction:column;background:rgba(18,23,36,.97);color:#EEF2FA;border-left:1px solid rgba(255,255,255,.14);box-shadow:-18px 0 50px rgba(0,0,0,.45);font:14px/1.45 Inter,"Segoe UI",Arial,sans-serif;animation:pdfpIn .2s ease-out both}
#iba-pdfp.is-embedded{position:relative;inset:auto;width:100%;height:min(62vh,680px);z-index:auto;border:0;box-shadow:none;animation:none}
#iba-pdfp.is-embedded[data-kind="LPO"]{z-index:auto}
#iba-pdfp[hidden]{display:none}
#iba-pdfp[data-kind="LPO"]{z-index:2147482700}
@keyframes pdfpIn{from{transform:translateX(30px);opacity:0}to{transform:none;opacity:1}}
#iba-pdfp .h{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.12)}
#iba-pdfp .h{flex-wrap:wrap;row-gap:6px;padding:6px 10px}
#iba-pdfp .h>b:not(.x){flex:none;max-width:40%}
#iba-pdfp.is-embedded .h{gap:6px}
#iba-pdfp.is-embedded .h>button:not(.x){padding:5px 9px}
#iba-pdfp.is-embedded .h>.x{width:28px;padding:5px 0}
#iba-pdfp .h .iba-iris-pagebar{flex-wrap:wrap}
#iba-pdfp .h .iba-iris-pagebar{flex:1 1 auto;padding:0!important;background:transparent!important;justify-content:center}
#iba-pdfp .h .pdf-zoom{padding:0;border:0}
#iba-pdfp .h .iba-iris-pagebar button,#iba-pdfp .h .pdf-zoom button{padding:4px 9px}
#iba-pdfp .h b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:700 14px "Space Grotesk",Inter,sans-serif}
#iba-pdfp .h button{border:0;border-radius:9px;padding:7px 12px;font:800 12px Inter,sans-serif;cursor:pointer;background:rgba(255,255,255,.1);color:#EEF2FA}
#iba-pdfp .h button.pr{background:#3FB8C8;color:#05201C}
#iba-pdfp .h button.wa{background:#25D366;color:#05201C}
#iba-pdfp .h button:disabled{opacity:.4;cursor:default}
#iba-pdfp .h .x{width:32px;padding:7px 0}
#iba-pdfp .b{flex:1;min-height:0;overflow:auto;padding:14px;display:flex;flex-direction:column;align-items:center;gap:12px;background:#2A3040}
#iba-pdfp .pdf-zoom{display:flex;align-items:center;justify-content:center;gap:6px;padding:4px 10px;border-bottom:1px solid #ffffff20}
#iba-pdfp .pdf-zoom[hidden]{display:none}
#iba-pdfp .pdf-zoom button{border:1px solid #4b6784;border-radius:6px;padding:2px 9px;background:#1c2d40;color:#eef6ff;cursor:pointer}
#iba-pdfp .b{touch-action:pan-x pan-y}
#iba-pdfp .b .pdf-canvas-stack{display:grid;justify-items:center;gap:12px;width:100%}
#iba-pdfp .b[data-zoomed="true"]{align-items:flex-start}
#iba-pdfp .b .pdf-canvas-stack canvas{zoom:var(--pdf-preview-zoom,1)}
#iba-pdfp .b canvas{max-width:100%;height:auto;background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.45);border-radius:3px}
#iba-pdfp .m{margin:auto;max-width:44ch;text-align:center;color:#C7CFDD;font-size:13px}
#iba-pdfp .m.bad{color:#FFB3B5}
#iba-pdfp .m button{border:0;border-radius:10px;padding:9px 16px;margin:4px;font:800 13px Inter,sans-serif;cursor:pointer;background:rgba(255,255,255,.12);color:#EEF2FA}
#iba-pdfp .m button.pk{background:#3FB8C8;color:#05201C;padding:11px 20px}
#iba-pdfp .f{padding:6px 12px;color:#9DA8BD;font-size:11.5px;border-top:1px solid rgba(255,255,255,.1)}
body.iba-pdfp-on #iba-oinfo{padding-right:calc(min(46vw,760px) + 14px)}
body.iba-pdfp-on #iba-office .iba-off-pop{padding-right:calc(min(46vw,760px) + 14px)}
#iba-office .iba-off-acts{white-space:nowrap}
#iba-office .iba-off-pdf{padding:4px 8px;margin-right:4px;border-radius:7px;font:800 11px Inter,sans-serif;border:1px solid rgba(63,184,200,.6);background:rgba(63,184,200,.1);color:#9FE8F0;cursor:pointer}
#iba-office .iba-off-pdf:disabled{opacity:.35;cursor:default}
@media (max-width:900px){#iba-pdfp{width:100vw}}
`;
let el = null, cur = null, blobUrl = '';
function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; } }
function base(name) { const f = window.getSharePointPdfBaseName; if (typeof f === 'function') return f(name); return String(name || '').replace(/\s*\.pdf\s*$/i, '').replace(/\s+/g, ' ').trim(); }
function spUrl(kind, name) {
  const b = base(name); if (!b || /^nil$/i.test(b)) return '';
  let root = ''; try { root = kind === 'SRV' ? SRV_BASE_PATH : kind === 'RPT' ? REPORT_BASE_PATH : kind === 'LPO' ? LPO_BASE : PDF_BASE_PATH; } catch (_) { return ''; }
  try { if (typeof buildSharePointPdfUrl === 'function') return buildSharePointPdfUrl(root, b) || ''; } catch (_) {}
  return root + encodeURIComponent(b) + '.pdf';
}
const LPO_BASE = 'https://ibaqatar-my.sharepoint.com/personal/dc_iba_com_qa/Documents/Proc%20-%20LPO/';
const KINDS = { INV: { k: 'inv', dir: 'DC Files\\INVOICE' }, SRV: { k: 'srv', dir: 'DC Files\\SRV' }, LPO: { k: 'lpo', dir: 'Proc - LPO' } };
function isPc() { try { return !(document.body && document.body.classList.contains('iba-mobile-ui')) && window.matchMedia('(pointer: fine)').matches; } catch (_) { return false; } }
// p172: the panel works with the helper (Irwin) OR with the user's own DC Files folder (everyone on a PC with Chrome/Edge)
function folderOk() { return typeof window.showDirectoryPicker === 'function'; }
function canPanel(kind) { return kind !== 'LPO' && !!KINDS[kind] && (!!token() || folderOk() || !!window.ibaM365) && isPc() && !!window.pdfjsLib; }
// Invoice Records keeps its old behaviour until this PC has the helper or a picked folder (no new step for anyone)
function readyPanel(kind) { return canPanel(kind) && (!!token() || !!dcHandles[kind] || !!window.ibaM365); } // p272: with Microsoft 365 every PC previews in the pane (it asks to sign in once)

// ---- p172: the user's own DC Files folder (File System Access API) ----
const SUB = { INV: 'INVOICE', SRV: 'SRV' };
// p379 (martin): on other PCs the shared folder is a OneDrive shortcut named "IBA Document Controller's files - INVOICE": accept any name ending in INVOICE / SRV
const isSub = (name, kind) => new RegExp('(^|[\\s\\-_])' + SUB[kind] + '$', 'i').test(String(name || '').trim());
const dcHandles = {}, dcList = {};
function idb(mode, fn) {
  return new Promise((res) => {
    let rq; try { rq = indexedDB.open('iba-pdfp', 1); } catch (_) { res(null); return; }
    rq.onupgradeneeded = () => { try { rq.result.createObjectStore('h'); } catch (_) {} };
    rq.onerror = () => res(null);
    rq.onsuccess = () => { try { const tx = rq.result.transaction('h', mode); const r = fn(tx.objectStore('h')); tx.oncomplete = () => res(r && 'result' in r ? r.result : null); tx.onerror = () => res(null); } catch (_) { res(null); } };
  });
}
async function dcLoad(kind) {
  if (!SUB[kind]) return null;
  if (dcHandles[kind]) return dcHandles[kind];
  const saved = await idb('readonly', (st) => st.get('dc-' + kind));
  if (saved) return (dcHandles[kind] ||= saved);
  const legacy = await idb('readonly', (st) => st.get('dc'));
  if (!legacy) return null;
  if (isSub(legacy.name, kind)) return (dcHandles[kind] ||= legacy);
  try {
    const child = await legacy.getDirectoryHandle(SUB[kind]);
    return (dcHandles[kind] ||= child);
  } catch (_) { return null; }
}
Object.keys(SUB).forEach((kind) => dcLoad(kind).catch(() => {}));
async function dcPerm(kind, ask) {
  const h = await dcLoad(kind); if (!h) return 'none';
  try { let p = await h.queryPermission({ mode: 'read' }); if (p !== 'granted' && ask) p = await h.requestPermission({ mode: 'read' }); return p; } catch (_) { return 'prompt'; }
}
async function dcPick(kind = 'INV') {
  const folder = SUB[kind];
  if (!folder) throw new Error('Unknown PDF folder.');
  const picked = await window.showDirectoryPicker({ id: 'iba-dc-' + kind.toLowerCase(), mode: 'read' });
  let handle = picked;
  if (!isSub(picked.name, kind)) {
    try { handle = await picked.getDirectoryHandle(folder); }
    catch (_) {
      let hit = null; try { for await (const [n, h] of picked.entries()) if (h.kind === 'directory' && isSub(n, kind)) { hit = h; break; } } catch (_) {}
      if (!hit) throw new Error('Choose the ' + folder + ' folder (in OneDrive - IBA > DC Files, or the shared shortcut "... files - ' + folder + '").');
      handle = hit;
    }
  }
  dcHandles[kind] = handle; delete dcList[kind];
  await idb('readwrite', (st) => st.put(handle, 'dc-' + kind));
  return handle;
}
async function dcForget() {
  Object.keys(SUB).forEach((kind) => { delete dcHandles[kind]; delete dcList[kind]; });
  await idb('readwrite', (st) => { st.delete('dc-INV'); st.delete('dc-SRV'); st.delete('dc'); });
}
const norm = (x) => String(x || '').replace(/\s*\.pdf\s*$/i, '').replace(/\s+/g, ' ').trim().toLowerCase();
const loose = (x) => norm(x).replace(/[^a-z0-9]/g, '');
async function dcFiles(kind) {
  const c = dcList[kind]; if (c && Date.now() - c.at < 600000) return c.files; // p257: 10 min (was 1 min: the whole folder was walked again)
  const root = dcHandles[kind]; const files = [];
  async function walk(dir, path, depth) {
    for await (const [n, h] of dir.entries()) {
      if (h.kind === 'file') { if (/\.pdf$/i.test(n)) files.push({ rel: path + n, h }); }
      else if (depth < 3) await walk(h, path + n + '\\', depth + 1);
      if (files.length > 60000) return;
    }
  }
  await walk(root, '', 0); dcList[kind] = { at: Date.now(), files }; return files;
}
// same rules as the helper: exact, then other spaces/capitals; never guess (similar names are only listed)
async function dcFind(kind, name, prefix) {
  const file = name + '.pdf';
  try { const h = await dcHandles[kind].getFileHandle(file); return { found: file, h, candidates: [] }; } catch (e) { if (e && e.name === 'NotAllowedError') throw e; }
  const all = await dcFiles(kind); const leaf = (f) => f.rel.split('\\').pop();
  let hit = all.filter((f) => leaf(f) === file); if (hit.length === 1) return { found: hit[0].rel, h: hit[0].h, candidates: [] };
  const n = norm(name); hit = all.filter((f) => norm(leaf(f)) === n); if (hit.length === 1) return { found: hit[0].rel, h: hit[0].h, candidates: [] };
  const l = loose(name); let near = all.filter((f) => loose(leaf(f)) === l);
  if (prefix) { const p = loose(prefix); if (p.length >= 6) near = near.concat(all.filter((f) => loose(leaf(f)).startsWith(p))); }
  return { found: null, candidates: [...new Set(near.map((f) => f.rel))].slice(0, 10) };
}
async function dcBytes(h) { const f = await h.getFile(); return new Uint8Array(await f.arrayBuffer()); }
function outside(url) {
  if (!url) return false;
  if (window.ibaPdfWin && window.ibaPdfWin.show(url)) return true;
  try { window.open(url, '_blank', 'noopener'); return true; } catch (_) { return false; }
}
async function helper(path, bytes) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), bytes ? 45000 : 12000);
  try {
    const res = await fetch(HELPER + path, { signal: ctl.signal, headers: { 'X-IBA-Token': token() } });
    if (bytes) { if (!res.ok) throw new Error((await res.text()) || 'helper error ' + res.status); return new Uint8Array(await res.arrayBuffer()); }
    const j = await res.json(); if (!res.ok || j.ok === false) throw new Error(j.error || 'helper error ' + res.status); return j;
  } catch (e) { if (e.name === 'AbortError') throw new Error('The print helper did not answer in time.'); if (e instanceof TypeError) throw new Error('The print helper is not running on this PC.'); throw e; }
  finally { clearTimeout(t); }
}
function build() {
  if (el && el.isConnected) return el;
  if (!document.getElementById('iba-pdfp-css')) { const s = document.createElement('style'); s.id = 'iba-pdfp-css'; s.textContent = CSS; document.head.appendChild(s); }
  el = document.createElement('aside'); el.id = 'iba-pdfp'; el.hidden = true; el.setAttribute('aria-label', 'PDF preview');
  el.innerHTML = '<div class="h"><b></b><button type="button" class="pr" disabled>Print</button><button type="button" class="wa" disabled title="Send this PDF on WhatsApp">WhatsApp</button><button type="button" class="full" title="Open full size">Full size</button><button type="button" class="x" aria-label="Close preview">✕</button></div><div class="pdf-zoom" hidden aria-label="PDF zoom"><button type="button" data-zoom-step="-1" aria-label="Zoom out">−</button><button type="button" data-zoom-step="0" aria-label="Reset PDF zoom">100%</button><button type="button" data-zoom-step="1" aria-label="Zoom in">+</button></div><div class="b" tabindex="0" aria-label="PDF pages"></div><div class="f"></div>';
  document.body.appendChild(el);
  el.querySelector('.h .pr').before(el.querySelector('.pdf-zoom')); // p316: zoom on the title line too
  el.querySelector('.x').addEventListener('click', close);
  el.querySelector('.full').addEventListener('click', () => {
    if (!cur) return;
    if (cur.bytes) {
      const url = URL.createObjectURL(new Blob([cur.bytes], { type: 'application/pdf' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } else if (cur.url) outside(cur.url);
  });
  el.querySelector('.pr').addEventListener('click', print);
  el.querySelector('.wa').addEventListener('click', sharePdf); // p447
  const viewport = el.querySelector('.b');
  const zoomBar = el.querySelector('.pdf-zoom');
  zoomBar.addEventListener('click', event => {
    const button = event.target.closest('[data-zoom-step]');
    if (button) setPreviewZoom(Number(button.dataset.zoomStep));
  });
  viewport.addEventListener('wheel', event => {
    if (!(event.ctrlKey || event.metaKey) || el.hidden || !event.deltaY) return;
    event.preventDefault();
    if (zoomBar.hidden || performance.now() - (cur.zoomWheelAt || 0) < 55) return;
    cur.zoomWheelAt = performance.now();
    setPreviewZoom(event.deltaY < 0 ? 1 : -1);
  }, { passive: false });
  document.addEventListener('keydown', event => {
    if (zoomBar.hidden || el.hidden || !(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (!viewport.contains(event.target) && !viewport.matches(':hover')) return;
    const step = ({ '+': 1, '=': 1, '-': -1, '0': 0 })[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setPreviewZoom(step);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el && !el.hidden && !document.getElementById('iba-oinfo')) close(); });
  return el;
}
function setPreviewZoom(step) {
  if (!cur) return;
  const viewport = el.querySelector('.b');
  const previous = cur.zoom || 1;
  const next = step ? Math.max(.5, Math.min(3, Math.round((previous + step * .125) * 1000) / 1000)) : 1;
  const ratio = next / previous;
  const centerY = viewport.scrollTop + viewport.clientHeight / 2;
  const centerX = viewport.scrollLeft + viewport.clientWidth / 2;
  cur.zoom = next;
  viewport.style.setProperty('--pdf-preview-zoom', next);
  viewport.dataset.zoomed = String(next > 1);
  el.querySelector('[data-zoom-step="0"]').textContent = Math.round(next * 100) + '%';
  viewport.scrollLeft = centerX * ratio - viewport.clientWidth / 2;
  viewport.scrollTop = centerY * ratio - viewport.clientHeight / 2;
  cur.onZoom?.(); // p363: task panes redraw their pages at the new size
}
function msg(html, bad) { el.querySelector('.b').innerHTML = `<p class="m${bad ? ' bad' : ''}">${html}</p>`; }
function startPreview(me, where) {
  cur?.disposePages?.();
  build(); cur = me; el.dataset.kind = me.kind; el.hidden = false;
  const host = me.host?.isConnected ? me.host : document.body;
  if (el.parentElement !== host) host.appendChild(el);
  el.classList.toggle('is-embedded', host !== document.body);
  document.body.classList.toggle('iba-pdfp-on', host === document.body);
  el.querySelector('.h b').textContent = host !== document.body ? String(me.title || '').replace(/^(?:INV|SRV|LPO)\s*·\s*/i, '') : me.title; // p316: the INV/SRV tab above already says which
  el.querySelector('.pr').disabled = true;
  el.querySelector('.wa').disabled = true;
  el.querySelector('.pdf-zoom').hidden = true;
  setPreviewZoom(0);
  el.querySelector('.full').disabled = !me.url;
  el.querySelector('.f').textContent = where;
  msg('Opening the PDF…');
}
// p257: one PDF worker kept for all previews (pdf.js 2.x started a new worker, and parsed its 1 MB script, for every PDF)
let sharedWorker = null;
function pdfWorker() { try { if (!sharedWorker || sharedWorker.destroyed) sharedWorker = window.pdfjsLib && window.pdfjsLib.PDFWorker ? new window.pdfjsLib.PDFWorker({ name: 'iba-pdfp' }) : null; } catch (_) { sharedWorker = null; } return sharedWorker || undefined; }
const TASK_PDF_PANES = '#iba-office-invoice-tasks, #iba-oinfo .oi-preview';
async function drawPdf(me, bytes, where) {
  if (cur !== me) return;
  if (!window.pdfjsLib) throw new Error('PDF preview could not load. Reload the page and try again.');
  if (me.host?.closest('#iba-office-iris-workspace, ' + TASK_PDF_PANES)) return drawIrisPages(me, bytes, where);
  const task = window.pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false, worker: pdfWorker() });
  try {
    const doc = await task.promise;
    if (cur !== me) return;
    const box = el.querySelector('.b'); box.innerHTML = '';
    const stack = document.createElement('div');
    stack.className = 'pdf-canvas-stack';
    box.append(stack);
    const n = Math.min(doc.numPages, MAX_PAGES), width = Math.max(320, box.clientWidth - 28);
    for (let p = 1; p <= n; p++) {
      const pg = await doc.getPage(p);
      if (cur !== me) return;
      const ratio = window.devicePixelRatio || 1;
      const view = pg.getViewport({ scale: Math.min(2.2, width * ratio / pg.getViewport({ scale: 1 }).width) });
      const c = document.createElement('canvas');
      c.width = Math.round(view.width); c.height = Math.round(view.height);
      c.style.width = Math.round(view.width / ratio) + 'px'; stack.appendChild(c);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: view }).promise;
    }
    if (cur !== me) return;
    if (doc.numPages > n) box.insertAdjacentHTML('beforeend', `<p class="m">${doc.numPages - n} more page(s). Print or Full size for all pages.</p>`);
    me.bytes = bytes;
    el.querySelector('.pdf-zoom').hidden = false;
    el.querySelector('.f').textContent = where;
    el.querySelector('.pr').disabled = false;
    el.querySelector('.wa').disabled = false;
    el.querySelector('.full').disabled = false;
  } finally { await task.destroy().catch(() => {}); }
}
async function drawIrisPages(me, bytes, where) {
  const task = window.pdfjsLib.getDocument({ data: bytes.slice(0), isEvalSupported: false, worker: pdfWorker() });
  let observer, resizeObserver, generation = 0, page = 1, live = true;
  let mode = 'book', touchStart, fit = 'page';
  const taskPane = !!me.host?.closest(TASK_PDF_PANES);
  const renders = new Set();
  try { if (localStorage.getItem('iba-iris-pdf-mode') === 'scroll') mode = 'scroll'; } catch (_) {}
  const stop = () => {
    generation++;
    observer?.disconnect();
    renders.forEach(render => render.cancel());
    renders.clear();
  };
  me.disposePages = () => { live = false; stop(); resizeObserver?.disconnect(); void task.destroy().catch(() => {}); };
  try {
    const doc = await task.promise;
    const first = await doc.getPage(1);
    if (!live || cur !== me) return;
    const dimensions = first.getViewport({ scale: 1 });
    const box = el.querySelector('.b');
    const toolbar = document.createElement('div');
    toolbar.className = 'iba-iris-pagebar';
    const button = (label, action) => {
      const control = document.createElement('button');
      control.type = 'button';
      control.textContent = label;
      control.addEventListener('click', action);
      toolbar.append(control);
      return control;
    };
    const book = button('Book', () => changeMode('book'));
    const scroll = button('Scroll', () => changeMode('scroll'));
    const previous = button('‹', () => turn(-1));
    previous.setAttribute('aria-label', 'Previous page');
    const count = document.createElement('output');
    toolbar.append(count);
    const next = button('›', () => turn(1));
    next.setAttribute('aria-label', 'Next page');
    const fitPage = taskPane ? button('Fit page', () => changeFit('page')) : null;
    const fitWidth = taskPane ? button('Fit width', () => changeFit('width')) : null;
    el.querySelector('.h b').after(toolbar); // p316 (martin): page buttons on the title line, more room for the PDF
    const paper = document.createElement('div');
    paper.className = 'iba-iris-pdf-pages';
    paper.tabIndex = 0;
    paper.setAttribute('aria-label', 'PDF pages');
    box.replaceChildren(paper);
    me.bytes = bytes;
    el.querySelector('.pdf-zoom').hidden = false;
    el.querySelector('.f').textContent = where;
    el.querySelector('.pr').disabled = false;
    el.querySelector('.wa').disabled = false;
    el.querySelector('.full').disabled = false;
    function update() {
      book.setAttribute('aria-pressed', String(mode === 'book'));
      scroll.setAttribute('aria-pressed', String(mode === 'scroll'));
      previous.hidden = next.hidden = mode !== 'book';
      previous.disabled = page <= 1;
      next.disabled = page >= doc.numPages;
      count.value = page + ' / ' + doc.numPages;
      fitPage?.setAttribute('aria-pressed', String(fit === 'page'));
      fitWidth?.setAttribute('aria-pressed', String(fit === 'width'));
    }
    async function render(slot, number, version) {
      try {
        const pdfPage = number === 1 ? first : await doc.getPage(number);
        if (!live || version !== generation) return;
        const normal = pdfPage.getViewport({ scale: 1 });
        slot.style.aspectRatio = normal.width + ' / ' + normal.height;
        slot.style.setProperty('--iris-page-ratio', normal.width / normal.height);
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const viewport = pdfPage.getViewport({ scale: Math.min(2.5, slot.clientWidth * ratio / normal.width) });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.setAttribute('aria-label', 'Page ' + number);
        const job = pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport });
        renders.add(job);
        try { await job.promise; } finally { renders.delete(job); }
        if (live && version === generation && slot.isConnected) slot.replaceChildren(canvas);
      } catch (error) {
        if (live && version === generation) slot.textContent = 'Page ' + number + ' could not be displayed.';
      }
    }
    function visiblePage() {
      const top = box.getBoundingClientRect().top;
      const slots = paper.children;
      let start = 0, end = slots.length - 1;
      while (start < end) {
        const middle = (start + end) >>> 1;
        if (slots[middle].getBoundingClientRect().bottom <= top + 2) start = middle + 1;
        else end = middle;
      }
      return start + 1;
    }
    if (taskPane) {
      let redraw = 0;
      me.onZoom = () => { clearTimeout(redraw); redraw = setTimeout(() => { if (!live || cur !== me) return; for (const slot of paper.children) if (slot.querySelector('canvas')) void render(slot, Number(slot.dataset.page), generation); }, 180); };
    }
    const syncPage = () => { if (mode === 'scroll' && live) { page = visiblePage(); update(); } };
    box.addEventListener('scroll', syncPage, { passive: true });
    me.disposePages = () => {
      live = false; stop(); resizeObserver?.disconnect(); toolbar.remove(); box.removeEventListener('scroll', syncPage);
      void task.destroy().catch(() => {});
    };
    function show() {
      stop();
      const version = generation;
      paper.dataset.mode = mode;
      if (taskPane) {
        paper.dataset.fit = fit;
        const style = getComputedStyle(box);
        const height = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        paper.style.setProperty('--iba-task-fit-height', Math.max(80,height - 14) + 'px');
      }
      paper.replaceChildren();
      const desiredPage = page;
      const fragment = document.createDocumentFragment();
      for (let number = mode === 'book' ? page : 1; number <= (mode === 'book' ? page : doc.numPages); number++) {
        const slot = document.createElement('div');
        slot.dataset.page = number;
        slot.style.aspectRatio = dimensions.width + ' / ' + dimensions.height;
        slot.style.setProperty('--iris-page-ratio', dimensions.width / dimensions.height);
        fragment.append(slot);
      }
      paper.append(fragment);
      box.scrollTop = mode === 'book' ? 0 : paper.children[desiredPage - 1].offsetTop - paper.offsetTop;
      if (mode === 'book') void render(paper.firstElementChild, page, version);
      else {
        observer = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            observer.unobserve(entry.target);
            void render(entry.target, Number(entry.target.dataset.page), version);
          }
        }, { root: box, rootMargin: '200px 0px' });
        for (const slot of paper.children) observer.observe(slot);
      }
      update();
    }
    function changeFit(value) {
      if (fit === value) return;
      if (mode === 'scroll') page = visiblePage();
      fit = value;
      setPreviewZoom(0);
      show();
    }
    if (taskPane && typeof ResizeObserver === 'function') {
      let lastSize = box.clientWidth + ':' + box.clientHeight;
      resizeObserver = new ResizeObserver(() => {
        const size = box.clientWidth + ':' + box.clientHeight;
        if (!live || cur !== me || size === lastSize) return;
        lastSize = size;
        if (mode === 'scroll') page = visiblePage();
        show();
      });
      resizeObserver.observe(box);
    }
    function changeMode(value) {
      if (mode === value) return;
      if (mode === 'scroll') page = visiblePage();
      mode = value;
      try { localStorage.setItem('iba-iris-pdf-mode', mode); } catch (_) {}
      show();
    }
    function turn(delta) {
      if (mode !== 'book' || page + delta < 1 || page + delta > doc.numPages) return;
      page += delta;
      show();
    }
    paper.addEventListener('keydown', event => {
      if (mode !== 'book' || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      turn(event.key === 'ArrowLeft' ? -1 : 1);
    });
    paper.addEventListener('touchstart', event => {
      touchStart = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    paper.addEventListener('touchend', event => {
      const point = event.changedTouches[0];
      if (!touchStart || !point || event.touches.length) return;
      const dx = point.clientX - touchStart.clientX, dy = point.clientY - touchStart.clientY;
      touchStart = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
    }, { passive: true });
    show();
  } catch (error) {
    if (live && cur === me) { me.disposePages(); throw error; }
  }
}
async function previewLocal(o, read) {
  const me = { kind: 'LPO', host: o.host, url: o.url, title: o.title || 'LPO' };
  startPreview(me, o.where);
  try { await drawPdf(me, await read(), o.where); }
  catch (error) { if (cur === me) msg(esc(error.message || error) + (me.url ? ' Choose <b>Full size</b> to open the file link.' : ''), true); }
}
async function supportsLegacySrv() {
  const health = await helper('/health');
  const match = String(health.version || '').match(/-p(\d+)/i);
  return !!match && Number(match[1]) >= 163;
}
function ibaDdMmmYy(t) { const d = new Date(t); if (isNaN(d)) return ''; return String(d.getDate()).padStart(2, '0') + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + '-' + String(d.getFullYear()).slice(-2); }
window.ibaDdMmmYy = window.ibaDdMmmYy || ibaDdMmmYy;
async function lpoFrom365(po) {
  const M = window.ibaM365; const all = await M.searchIn(LPO_BASE, po);
  return all.filter((x) => /\.pdf$/i.test(x.name) && (String(x.name).match(/(\d{5,6})\s*-/) || [])[1] === po)
    .map((x) => ({ label: x.name, url: x.webUrl || '', read: () => M.download(x), when: async () => Date.parse(x.lastModifiedDateTime || '') || 0 }));
}
async function openLpoTab(po) {
  const tab = window.open('about:blank', '_blank');
  if (!tab) throw new Error('Allow pop-ups for IBA to open the LPO PDF.');
  tab.opener = null;
  try {
    tab.document.title = 'LPO · PO ' + po;
    tab.document.body.textContent = 'Opening LPO PDF…';
    let matches = await window.ibaFindLpo?.officeMatches(po, false);
    if (!matches?.length && window.ibaM365?.has()) matches = await lpoFrom365(po);
    if (matches == null) throw new Error('IBA has no authorized LPO file lookup in this browser.');
    if (matches.length > 1) throw new Error('Several LPO PDFs match PO ' + po + '. Use Find LPO on desktop to select the correct file.');
    if (!matches.length) throw new Error('No LPO PDF found for PO ' + po + '.');
    if (tab.closed) return;
    const bytes = await matches[0].read();
    if (tab.closed) return;
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    tab.location.replace(url);
  } catch (error) {
    tab.close();
    throw error;
  }
}

async function openOfficeLpo(o) {
  const po = String(o.po || '').trim();
  const me = { kind: 'LPO', host: o.host, title: 'LPO · PO ' + po, o };
  startPreview(me, 'Proc - LPO');
  const box = el.querySelector('.b');
  const addButton = (label, action) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', action);
    box.appendChild(button);
  };
  const addSharedFolderLink = () => {
    const line = document.createElement('p');
    line.className = 'm';
    const link = document.createElement('a');
    link.href = LPO_BASE;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open Proc - LPO in SharePoint';
    line.append(link, document.createTextNode(' · Search the folder for PO ' + po + '.'));
    box.appendChild(line);
  };
  async function find(pick) {
    if (!pick) msg('Looking for the LPO…');
    try {
      let matches = await window.ibaFindLpo.officeMatches(po, pick);
      if (cur !== me) return;
      if (!matches && !pick) { // p527 (martin): no Proc - LPO folder on this PC: open the file's normal SharePoint link
        // in a new tab (the person's own SharePoint sign-in; the Microsoft 365 app sign-in needs admin approval)
        let links = null; try { links = window.ibaFindLpo.phoneLinks ? await window.ibaFindLpo.phoneLinks(po) : null; } catch (_) {}
        if (cur !== me) return;
        if (links && links.length) {
          msg('This PC has no Proc - LPO folder. Open the LPO in SharePoint (new tab, your normal IBA sign-in):');
          links.forEach((x) => { const line = document.createElement('p'); line.className = 'm'; const a = document.createElement('a'); a.href = x.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = x.label; a.style.fontWeight = '700'; line.appendChild(a); box.appendChild(line); });
          addButton('Pick Proc - LPO folder', () => find(true)); return;
        }
      }
      if (!matches && !pick && window.ibaM365) { // p268: no Proc - LPO folder on this PC: look in SharePoint
        if (!window.ibaM365.has()) { msg('No LPO file name for PO ' + esc(po) + ' yet (the list comes from the office PC).'); addSharedFolderLink(); addButton('Pick Proc - LPO folder', () => find(true)); return; }
        msg('Looking for the LPO in Microsoft 365…');
        try { matches = await lpoFrom365(po); }
        catch (e) { if (cur !== me) return; if (e.code === 'signin') { askM365(me, e.message); return; } throw e; }
        if (cur !== me) return;
      }
      if (matches && matches.length === 1) return show(matches[0]);
      msg(!matches ? 'Allow the Proc - LPO folder to view this purchase order.' :
        matches.length ? 'Choose the LPO to preview.' : 'No LPO found for PO ' + esc(po) + '.');
      if (matches) matches.forEach(file => addButton(file.label, () => show(file)));
    } catch (error) {
      if (cur !== me) return;
      msg(esc(error.name === 'AbortError' ? 'No folder was picked.' : error.message), true);
    }
    addSharedFolderLink();
    addButton('Pick Proc - LPO folder', () => find(true));
  }
  me.addSharedFolderLink = addSharedFolderLink;
  async function show(file) {
    let title = me.title; // p467 (martin): LPO date = the scan's saved date in the folder, DD-MMM-YY
    try { const t = file.when ? await file.when() : 0; if (t) title += ' · LPO date ' + ibaDdMmmYy(t); } catch (_) {}
    return previewLocal({ host: me.host, title, url: file.url, where: 'Proc - LPO · ' + file.label }, file.read);
  }
  if (!window.pdfjsLib || !window.ibaFindLpo?.officeMatches) msg('PDF preview could not load. Reload the page and try again.', true);
  else await find(false);
  return true;
}
// 18.0.0 patch 257 (martin: "the PDF view in IRIS / IBA Information takes time to load"): every open used to look the
// file up again (helper /find or a folder walk) and read it again. Now:
// - the last PDFs read are kept in memory (max 16 files / 80 MB), so opening one again is instant;
// - hovering a row / INV / SRV button (or selecting an invoice in IRIS) starts reading it quietly in the background,
//   so by the time it is clicked the bytes are usually there. Only local reads (helper / own DC Files folder):
//   no Firebase, no SharePoint. Anything unusual (no folder, not allowed, not found) still goes the normal way.
const BYTES = new Map(), LOADING = new Map(); let bytesSize = 0;
function prefixFor(o, kind) { const inIris = o.host?.closest?.('#iba-office-iris-workspace'); return kind === 'INV' && !inIris ? [o.site, o.po, o.invEntryID].filter(Boolean).join('-') : ''; }
function keyFor(kind, name, prefix) { return kind + '|' + norm(name) + '|' + loose(prefix); }
function remember(key, hit) {
  if (BYTES.has(key)) { bytesSize -= BYTES.get(key).bytes.length; BYTES.delete(key); }
  BYTES.set(key, hit); bytesSize += hit.bytes.length;
  for (const [k, v] of BYTES) { if (BYTES.size <= 16 && bytesSize <= 80e6) break; BYTES.delete(k); bytesSize -= v.bytes.length; }
}
async function quietRead(kind, name, prefix) { // the happy path of open(), without any screen text; null = let open() handle it
  const K = KINDS[kind];
  if (token()) {
    try {
      const f = await helper('/find?kind=' + K.k + '&name=' + encodeURIComponent(name + '.pdf') + '&prefix=' + encodeURIComponent(prefix));
      if (kind === 'SRV' && f.kind !== 'srv') return null;
      if (f.found) return { bytes: await helper('/pdf?kind=' + K.k + '&file=' + encodeURIComponent(f.found), true), where: K.dir + '\\' + f.found };
    } catch (_) { /* helper off: try the folder */ }
  }
  if (!folderOk() || !(await dcLoad(kind)) || (await dcPerm(kind, false)) !== 'granted') {
    if (!window.ibaM365?.has()) return null;
    const r = await m365Find(kind, name, prefix); return r && r.item ? { bytes: await window.ibaM365.download(r.item), where: r.where } : null;
  }
  const f = await dcFind(kind, name, prefix); if (!f.found) return null;
  return { bytes: await dcBytes(f.h), where: 'DC Files\\' + (dcHandles[kind].name || SUB[kind]) + '\\' + f.found };
}
function cachedRead(kind, name, prefix) {
  const key = keyFor(kind, name, prefix);
  if (BYTES.has(key)) { const hit = BYTES.get(key); BYTES.delete(key); BYTES.set(key, hit); return Promise.resolve(hit); }
  if (LOADING.has(key)) return LOADING.get(key);
  const job = quietRead(kind, name, prefix).then((hit) => { if (hit && hit.bytes && hit.bytes.length) remember(key, hit); return hit; })
    .catch(() => null).finally(() => LOADING.delete(key));
  LOADING.set(key, job); return job;
}
function prefetch(o) {
  try {
    if (window.pdfjsLib) pdfWorker(); // warm the worker too
    o = o || {}; const kind = String(o.kind || 'INV').toUpperCase(); const name = base(o.name);
    if ((kind !== 'INV' && kind !== 'SRV') || !name || /^nil$/i.test(name) || !isPc() || LOADING.size >= 3) return;
    void cachedRead(kind, name, prefixFor(o, kind));
  } catch (_) {}
}
async function open(o) {
  o = o || {}; const kind = String(o.kind || 'INV').toUpperCase();
  const url = o.url || (kind === 'LPO' ? '' : spUrl(kind, o.name));
  if (!url && !o.name && !o.po) return false;
  if (kind === 'LPO') return openOfficeLpo(o);
  if (kind !== 'INV' && kind !== 'SRV') return outside(url);
  const K = KINDS[kind]; const me = { kind, host: o.host, url, name: base(o.name), title: o.title || kind, o };
  startPreview(me, K.dir + ' · ' + me.name + '.pdf');
  if (!window.pdfjsLib) { msg('PDF preview could not load. Reload the page or choose <b>Full size</b>.', true); return true; }
  if (!me.name || /^nil$/i.test(me.name)) { msg(kind === 'SRV' ? 'This invoice has no SRV file name yet.' : 'This invoice has no PDF name yet.', true); return true; }
  try {
    // p170 (martin): INVOICE and SRV are named differently in the invoice system, never mix them:
    //   INV = Site-PO-INVID-Vendor(21)            (DC Files\INVOICE)
    //   SRV = YYYYMMDD-PO-INVID-Site-Vendor(21)   (DC Files\SRV, getSrvName in app.js)
    // The SRV file is looked up ONLY by the invoice's own SRV name (srvName); the invoice-style "Site-PO-INVID" guess
    // is used for INV only (an SRV starts with a date, so that guess listed wrong files).
    const inIris = o.host?.closest('#iba-office-iris-workspace');
    const prefix = kind === 'INV' && !inIris ? [o.site, o.po, o.invEntryID].filter(Boolean).join('-') : '';
    let bytes = null, where = '';
    const cacheKey = keyFor(kind, me.name, prefix); { const hit = BYTES.get(cacheKey) || (LOADING.has(cacheKey) ? await LOADING.get(cacheKey) : null); if (cur !== me) return true; if (hit) { bytes = hit.bytes; where = hit.where; } } // p257: kept in memory / already being read in the background
    // 1) the helper (Irwin's PC). If it is off and this PC also has a picked folder, the folder is used.
    if (!bytes && token()) {
      try {
        const f = await helper('/find?kind=' + K.k + '&name=' + encodeURIComponent(me.name + '.pdf') + '&prefix=' + encodeURIComponent(prefix));
        if (cur !== me) return true;
        if (kind === 'SRV' && f.kind !== 'srv' && !(f.kind == null && await supportsLegacySrv())) throw new Error('This helper does not support SRV preview. Pick your DC Files folder or update the helper.');
        if (cur !== me) return true;
        if (f.found) { bytes = await helper('/pdf?kind=' + K.k + '&file=' + encodeURIComponent(f.found), true); where = K.dir + '\\' + f.found; }
        else if (!folderOk() || !(await dcLoad(kind))) { if (cur === me) notFound(me, K, f.candidates); return true; }
      } catch (e) {
        if (cur !== me) return true;
        if (!folderOk() && !window.ibaM365) throw e;
        if (!window.ibaM365 && !(await dcLoad(kind))) { if (cur === me) askFolder(me, 'pick', e.message); return true; } // p272: helper off (e.g. at home) -> Microsoft 365 below, not a folder pick
      }
    }
    // 2) p268: Microsoft 365 (SharePoint / OneDrive) when this PC has no allowed DC Files folder: no sync, no folder pick
    if (!bytes && window.ibaM365) {
      const folderReady = folderOk() && !!(await dcLoad(kind)) && (await dcPerm(kind, false)) === 'granted';
      if (cur !== me) return true;
      if (!folderReady) {
        if (!window.ibaM365.has()) { askM365(me); return true; }
        try {
          const r = await m365Find(kind, me.name, prefix, me.url);
          if (cur !== me) return true;
          if (!r.item) { notFound(me, { dir: 'Microsoft 365 · ' + K.dir }, r.candidates); return true; }
          msg('Reading the PDF from Microsoft 365…');
          bytes = await window.ibaM365.download(r.item); where = r.where;
        } catch (e) {
          if (cur !== me) return true;
          if (e.code === 'signin') { askM365(me, e.message); return true; }
          throw e;
        }
      }
    }
    // 3) p172: the user's own DC Files folder
    if (!bytes) {
      if (!folderOk()) throw new Error('This browser cannot open your folder. Use Chrome or Edge.');
      if (!(await dcLoad(kind))) { if (cur === me) askFolder(me, 'pick'); return true; }
      const perm = await dcPerm(kind, false);
      if (cur !== me) return true;
      if (perm !== 'granted') { askFolder(me, 'allow'); return true; }
      let f = await dcFind(kind, me.name, prefix);
      if (cur !== me) return true;
      if (!f.found) { notFound(me, K, f.candidates); return true; }
      try { bytes = await dcBytes(f.h); }
      catch (error) {
        if (error.name !== 'NotFoundError') throw error;
        delete dcList[kind];
        f = await dcFind(kind, me.name, prefix);
        if (cur !== me) return true;
        if (!f.found) { notFound(me, K, f.candidates); return true; }
        bytes = await dcBytes(f.h);
      }
      where = 'DC Files\\' + (dcHandles[kind].name || SUB[kind]) + '\\' + f.found;
    }
    if (bytes && bytes.length) remember(cacheKey, { bytes, where }); // p257: instant next time
    if (cur !== me) return true;
    await drawPdf(me, bytes, where);
  } catch (e) {
    if (cur !== me) return true;
    if (e.name === 'NotFoundError' && folderOk()) { askFolder(me, 'pick', 'The saved folder or file has moved. Select your current ' + SUB[kind] + ' folder.'); return true; }
    msg(esc((e && e.message) || e) + (me.url ? '<br><br>Choose <b>Full size</b> to use the file link.' : ''), true);
  }
  return true;
}
// p268: find the INV / SRV in SharePoint: the exact link first, then the same name rules as the folder (never a guess)
async function m365Find(kind, name, prefix, link) {
  const M = window.ibaM365; const url = (link && /sharepoint\.com\//i.test(link)) ? link : spUrl(kind, name); const dir = KINDS[kind].dir;
  if (url) { const it = await M.itemByUrl(url); if (it && it.file) return { item: it, where: 'Microsoft 365 · ' + dir + '\\' + it.name }; }
  let folder = ''; try { folder = kind === 'SRV' ? SRV_BASE_PATH : PDF_BASE_PATH; } catch (_) { return { item: null, candidates: [] }; }
  const all = await M.searchIn(folder, name); const leaf = (x) => x.name;
  let hit = all.filter((x) => norm(leaf(x)) === norm(name)); if (hit.length === 1) return { item: hit[0], where: 'Microsoft 365 · ' + dir + '\\' + hit[0].name };
  const l = loose(name); let near = all.filter((x) => loose(leaf(x)) === l);
  if (near.length === 1) return { item: near[0], where: 'Microsoft 365 · ' + dir + '\\' + near[0].name };
  if (prefix && loose(prefix).length >= 6) { const p = loose(prefix); near = near.concat((await M.searchIn(folder, prefix)).filter((x) => loose(leaf(x)).startsWith(p))); }
  return { item: null, candidates: [...new Set(near.map(leaf))].slice(0, 10) };
}
function askM365(me, why) {
  const box = el.querySelector('.b'); const sub = SUB[me.kind];
  box.innerHTML = `<div class="m">${why ? '<p class="m bad">' + esc(why) + '</p>' : ''}<p>View the PDF straight from <b>SharePoint</b>: sign in once with your IBA Microsoft account. Nothing needs to be saved or synced on this PC.</p><p><button type="button" class="pk">Sign in with Microsoft 365</button></p><p>${sub && folderOk() ? '<button type="button" class="pf">Use my ' + sub + ' folder instead</button> ' : ''}${me.url ? '<button type="button" class="ow">Open in the PDF window</button>' : ''}</p></div>`;
  box.querySelector('.pk').onclick = async () => {
    try { await window.ibaM365.signIn(); if (cur === me) (me.kind === 'LPO' ? openOfficeLpo(me.o) : open(me.o)); }
    catch (e) { if (cur === me) askM365(me, window.ibaM365.signInError(e)); }
  };
  if (me.addSharedFolderLink) me.addSharedFolderLink();
  const pf = box.querySelector('.pf'); if (pf) pf.onclick = async () => { try { await dcPick(me.kind); if (cur === me) open(me.o); } catch (e) { if (cur === me && e?.name !== 'AbortError') askM365(me, e.message || e); } };
  const ow = box.querySelector('.ow'); if (ow) ow.onclick = () => { if (me.url) outside(me.url); close(); };
}
function notFound(me, K, cand) {
  msg(`No PDF called <b>${esc(me.name)}.pdf</b> in ${esc(K.dir)}${(cand || []).length ? ' (similar: ' + esc(cand.slice(0, 3).join(', ')) + ')' : ''}.` + (me.url ? ' Try <b>Full size</b>.' : ''), true);
}
// p172: first time on this PC (pick) or a new browser session (allow): one click, then the PDF opens
function askFolder(me, why, helperError) {
  const box = el.querySelector('.b');
  const folder = SUB[me.kind];
  const prompt = why === 'pick' ? 'Choose your <b>' + folder + '</b> folder under OneDrive - IBA → DC Files.'
    : 'Allow access to your <b>' + folder + '</b> folder.';
  const label = why === 'pick' ? 'Pick ' + folder + ' folder' : 'Allow ' + folder + ' folder';
  box.innerHTML = `<div class="m"><p>${prompt}</p><p><button type="button" class="pk">${label}</button></p><p><button type="button" class="ow">Open in the PDF window instead</button>${why === 'pick' ? '' : ' <button type="button" class="ch">Pick another folder</button>'}</p></div>`;
  if (helperError) box.insertAdjacentHTML('afterbegin', '<p class="m bad">' + esc(helperError) + '</p>');
  const go = async (pick) => {
    try {
      if (pick) await dcPick(me.kind); else if ((await dcPerm(me.kind, true)) !== 'granted') throw new Error('The ' + folder + ' folder was not allowed.');
      if (cur === me) open(me.o);
    } catch (e) { if (cur === me && e?.name !== 'AbortError') askFolder(me, pick ? 'pick' : 'allow', e.message || e); }
  };
  box.querySelector('.pk').onclick = () => go(why === 'pick');
  box.querySelector('.ow').onclick = () => { if (me.url) outside(me.url); close(); };
  const ch = box.querySelector('.ch'); if (ch) ch.onclick = () => go(true);
}
function print() {
  if (!cur || !cur.bytes) return;
  try { if (blobUrl) URL.revokeObjectURL(blobUrl); } catch (_) {}
  blobUrl = URL.createObjectURL(new Blob([cur.bytes], { type: 'application/pdf' }));
  let f = document.getElementById('iba-pdfp-print');
  if (f) f.remove();
  f = document.createElement('iframe'); f.id = 'iba-pdfp-print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  f.onload = () => { setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.warn('[pdf panel] print', e); window.open(blobUrl, '_blank'); } }, 250); };
  f.src = blobUrl; document.body.appendChild(f);
}
// 18.0.0 patch 447 (martin): WhatsApp button = send the PDF itself (IBA information + IRIS + Invoice Records use this panel).
// PC Chrome/Edge and phones: the system Share window opens with the PDF attached; pick WhatsApp, then the person.
// Where the browser cannot share files: the PDF is saved to Downloads and WhatsApp opens; attach it there (drag it in).
function pdfFileName() {
  const t = String((cur && (cur.title || cur.o?.title)) || 'Invoice').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s*·\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  return (t || 'Invoice').slice(0, 120) + '.pdf';
}
async function sharePdf() {
  if (!cur || !cur.bytes) return;
  const name = pdfFileName(), text = name.replace(/\.pdf$/, '');
  let file = null;
  try { file = new File([cur.bytes], name, { type: 'application/pdf' }); } catch (_) {}
  if (file && navigator.canShare && navigator.share) {
    try { if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: text, text }); return; } }
    catch (e) { if (e && e.name === 'AbortError') return; console.warn('[pdf panel] share', e); }
  }
  const url = URL.createObjectURL(new Blob([cur.bytes], { type: 'application/pdf' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  try { window.ibaToast?.(name + ' saved to Downloads. In WhatsApp pick the person, then attach it (drag it in).'); } catch (_) {}
}
function close() {
  cur?.disposePages?.();
  cur = null;
  if (el) {
    el.hidden = true;
    if (el.classList.contains('is-embedded')) { document.body.appendChild(el); el.classList.remove('is-embedded'); }
  }
  document.body.classList.remove('iba-pdfp-on');
}

// Invoice Records: INV / SRV buttons open in this panel on a PC with the helper (Irwin) or with a picked DC Files folder (p172).
// Others: unchanged (docked window).
window.addEventListener('click', (e) => {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  // p272 (martin: "still opening a new tab"): every INV / SRV link in the app (Invoice Records, Invoice Entry, ...), not only Records
  const a = e.target.closest && e.target.closest('a.invoice-pdf-btn[href], a.srv-pdf-btn[href]');
  if (a && !/sharepoint\.com\/.+\/(INVOICE|SRV)\/[^/]+\.pdf/i.test(a.href)) return;
  const kind = a && (a.classList.contains('srv-pdf-btn') || /\/SRV\//i.test(a.href)) ? 'SRV' : 'INV';
  if (!a || !readyPanel(kind)) return;
  let name = ''; try { name = decodeURIComponent(a.href.split('?')[0].split('/').pop()).replace(/\.pdf$/i, ''); } catch (_) { return; }
  if (!name) return;
  e.preventDefault(); e.stopPropagation();
  const row = a.closest('tr'); const no = row && row.children[1] ? row.children[1].textContent.trim() : '';
  open({ kind, name, url: a.href, title: kind + (no ? ' · ' + no : '') });
}, true);

window.ibaPdfPanel = { open, openLpoTab, prefetch, previewLocal, close, print, printableTitle: () => cur?.bytes && el && !el.hidden ? cur.title : '', url: spUrl, inPanel: canPanel, pickFolder: dcPick, forgetFolder: dcForget, folderName: (kind = 'INV') => dcHandles[kind]?.name || '' };
})();
