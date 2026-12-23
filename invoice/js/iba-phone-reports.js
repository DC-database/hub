/* ==========================================================================
   js/iba-phone-reports.js - 18.0.0 patch 701 (martin, sample approved 23-Dec-2026)
   Phone app (IBA Information, js/iba-phone-next.js): a 5th bottom tab "Reports".
   - Who: Super Admin, or Page access > Mobile sections > "Reports tab (phone)" ticked (person or position);
     inside, only the reports ticked in Page access > Reports bot (PO status / Committed cost /
     Committed POs by activity / Vehicle costs). No tick = no tab.
   - The tab opens on big report buttons. The search box shows only after a report is picked.
   - Data: the small "phone pack" (reports/pack/ in the hub repo, made by tools/phone-pack.js after each CSV
     upload) read from raw.githubusercontent.com: one site or one list at a time, kept until the next upload.
     Committed cost / by activity / Vehicle costs run the SAME report code as the PC Reports bot
     (../reports/report-*.js) on that site's rows, so the numbers match the PC.
   - PO status (new): by site / vendor / PO. Delivered and balance from Epicor; "in process" = invoices on the
     PO that are not Paid, read from invoice_entries/<PO> (one PO at a time, open POs only).
   window.ibaPhoneReports = { allowed, view, click, submit, input }
   ========================================================================== */
(function () {
'use strict';
if (window.ibaPhoneReports) return;
const VERSION = '18.0.0-p731';
const RAW = 'https://raw.githubusercontent.com/DC-database/hub/main/reports/pack/';
const REP = '../reports/';
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const low = (s) => String(s == null ? '' : s).trim().toLowerCase();
function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; }
function money(v) { let n = Math.round(num(v) * 100) / 100; if (n === 0) n = 0; return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
const whole = (v) => Math.round(num(v)).toLocaleString('en-US');
function short(v) { const n = num(v), a = Math.abs(n); if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M'; if (a >= 1e4) return Math.round(n / 1e3) + 'K'; return whole(n); }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function niceDate(v) {
  const s = String(v || '').trim(); let m;
  if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) return +m[1] + ' ' + m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() + ' ' + (m[3].length === 2 ? '20' + m[3] : m[3]);
  if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/))) return +m[2] + ' ' + MON[+m[1] - 1] + ' ' + (m[3].length === 2 ? '20' + m[3] : m[3]);
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return +m[3] + ' ' + MON[+m[2] - 1] + ' ' + m[1];
  return s;
}
function stamp(iso) { const d = new Date(iso); if (isNaN(d)) return ''; return String(d.getDate()).padStart(2, '0') + '-' + MON[d.getMonth()] + ', ' + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? ' AM' : ' PM'); }

/* ---------- CSV (same as reports/reports.js) ---------- */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function makeTable(rows) {
  const head = (rows[0] || []).map((h) => String(h).trim());
  const idx = {};
  head.forEach((h, i) => { const k = norm(h); if (k && !(k in idx)) idx[k] = i; });
  const data = rows.slice(1).filter((r) => r.some((v) => String(v).trim() !== ''));
  const t = {
    head, rows: data,
    has(...names) { return names.some((n) => norm(n) in idx); },
    get(r, ...names) { for (const n of names) { const i = idx[norm(n)]; if (i != null) return String(r[i] == null ? '' : r[i]).trim(); } return ''; },
    getLike(r, re) { const i = head.findIndex((h) => re.test(h)); return i < 0 ? '' : String(r[i] || '').trim(); },
    where(name, value) { const i = idx[norm(name)]; const v = String(value).trim(); return i == null ? [] : data.filter((r) => String(r[i]).trim() === v); },
    find(name, value) { return t.where(name, value)[0] || null; },
  };
  return t;
}

/* ---------- access ---------- */
function isSuper() { try { return typeof imIsCurrentUserSuperAdmin === 'function' && !!imIsCurrentUserSuperAdmin(); } catch (_) { return false; } }
const PA = () => window.ibaPageAccess;
const REPS = [
  { id: 'status', need: 'reports-status', name: 'PO status', sub: 'By site, vendor or PO: delivered, balance, in process', ic: 'ps', bg: '#DDF2F5', fg: '#1A8FA0' },
  { id: 'committed', need: 'reports-committed', name: 'Committed cost', sub: 'One site: PO total, delivered, committed', ic: 'cc', bg: '#FCEBD2', fg: '#C26F00' },
  { id: 'balance', need: 'reports-balance', name: 'Committed POs by activity', sub: 'One site and activity: the POs behind it', ic: 'ba', bg: '#E6E3FA', fg: '#5B4BC4' },
  { id: 'vehicle', need: 'reports-vehicle', name: 'Vehicle costs', sub: 'One vehicle: cost per year, recent POs', ic: 'vc', bg: '#DFF1E6', fg: '#24804A' }
];
function usable(r) { if (isSuper()) return true; try { return PA() && PA().can(r.need) === true; } catch (_) { return false; } }
function tabOn() { if (isSuper()) return true; try { return !!PA() && PA().mobile('phone-reports') === true; } catch (_) { return false; } }
function allowed() { return tabOn() && REPS.some(usable); }

/* ---------- state + paint ---------- */
const S = { page: 'list', rep: null, mode: 'site', q: '', args: {}, step: 0, out: null, err: '', busy: '', back: [], sp: null, flt: null, more: false, ionly: false };
let repaint = () => {};
function paint() { try { repaint(); } catch (e) { console.warn('[phone reports] paint', e); } syncPop(); }

/* ---------- phone pack (small files, kept per upload) ---------- */
let metaP = null, metaAt = 0;
const mem = {};
function idb() {
  return new Promise((res, rej) => { const r = indexedDB.open('iba-phone-pack', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function kv(key, val) {
  try {
    const db = await idb();
    return await new Promise((res) => { const tx = db.transaction('kv', val === undefined ? 'readonly' : 'readwrite'); const s = tx.objectStore('kv'); const r = val === undefined ? s.get(key) : s.put(val, key); r.onsuccess = () => res(r.result); r.onerror = () => res(null); });
  } catch (_) { return null; }
}
async function meta(force) {
  if (!force && metaP && Date.now() - metaAt < 10 * 60000) return metaP;
  metaAt = Date.now();
  metaP = (async () => {
    try {
      const r = await fetch(RAW + 'meta.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const m = await r.json(); kv('meta', m); return m;
    } catch (e) {
      const m = await kv('meta'); if (m) return m; // offline: the last copy
      metaP = null; throw new Error('The report data could not be loaded (' + (e.message || e) + ').');
    }
  })();
  return metaP;
}
async function packFile(name) {
  const m = await meta();
  const key = m.built + '|' + name;
  if (mem[key]) return mem[key];
  const saved = await kv('f:' + name);
  if (saved && saved.built === m.built) return (mem[key] = saved.data);
  const r = await fetch(RAW + name + '?b=' + encodeURIComponent(m.built), { cache: 'no-store' });
  if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  const data = await r.json();
  kv('f:' + name, { built: m.built, data });
  return (mem[key] = data);
}

/* ---------- the PC report code (../reports/report-*.js) ---------- */
let repP = null;
const RDEF = {};
function loadReports() {
  if (repP) return repP;
  const keep = window.IbaReports;
  window.IbaReports = { add: (r) => { RDEF[r.id] = r; } };
  const one = (f) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = REP + f + '?v=' + VERSION; s.onload = res; s.onerror = () => rej(new Error(f + ' did not load')); document.head.appendChild(s); });
  repP = one('report-committed.js').then(() => Promise.all([one('report-balance.js'), one('report-vehicle.js')]))
    .finally(() => { if (keep) window.IbaReports = keep; })
    .catch((e) => { repP = null; throw e; });
  return repP;
}
/* one site's Ecost / POVALUE2 rows; "skip" and "extra" are turned back into rows of site "~" (see tools/phone-pack.js) */
async function siteTables(code) {
  const m = await meta();
  const s = (m.sites || []).find((x) => x.code === String(code).toUpperCase());
  if (!s) return null;
  const j = await packFile(s.file);
  const ec = parseCsv(j.ec), head = ec[0], ix = (c) => head.indexOf(c);
  (j.skip || []).forEach((po) => { const r = head.map(() => ''); r[ix('Project #')] = '~'; r[ix('PO #')] = po; ec.push(r); });
  (j.extra || []).forEach(([sid, a, c, n]) => { for (let i = 0; i < n; i++) { const r = head.map(() => ''); r[ix('Project #')] = '~'; r[ix('Supplier ID')] = sid; r[ix('Activity Name')] = a; r[ix('Class Description')] = c; ec.push(r); } });
  const t = makeTable(ec); t.modified = new Date(m.csv && m.csv.Ecost || m.built);
  return { Ecost: t, POVALUE2: makeTable(parseCsv(j.pv)), Site: m.site ? makeTable(parseCsv(m.site)) : null };
}
async function vehicleTables() {
  const m = await meta(), j = await packFile('vehicle.json');
  const t = makeTable(parseCsv(j.ec)); t.modified = new Date(m.csv && m.csv.Ecost || m.built);
  const fl = j.fleet ? makeTable(parseCsv(j.fleet)) : null;
  return { Ecost: t, POVALUE2: makeTable(parseCsv(j.pv)), Vehicle: j.fleetName === 'Vehicle' ? fl : null, Fleet: j.fleetName === 'Fleet' ? fl : null };
}
function ctx(tabs) { return { load: async (n) => tabs[n] || null, photos: async () => [], esc, money, num, niceDate, host: null, download: () => {} }; }
async function runPc(id, args) {
  await loadReports();
  const def = RDEF[id]; if (!def) throw new Error('This report is not available.');
  const tabs = id === 'vehicle' ? await vehicleTables() : await siteTables(args.site);
  if (!tabs) return { error: 'Site ' + args.site + ' is not in the Epicor data.' };
  return def.build(ctx(tabs), args);
}

/* ---------- PO status ---------- */
let SP = null; // { rows, bySite, byVendor, byPo, vendors }
async function statusData() {
  const m = await meta();
  if (SP && SP.built === m.built) return SP;
  const j = await packFile('status.json');
  const bySite = {}, byVendor = {}, byPo = {}, vend = {};
  j.rows.forEach((r) => {
    const o = { po: r[0], site: r[1], sid: r[2], vendor: r[3], date: r[4], open: r[5], value: r[9] ? r[7] : r[6], del: r[8] };
    byPo[o.po] = o; (bySite[o.site] = bySite[o.site] || []).push(o); (byVendor[o.sid] = byVendor[o.sid] || []).push(o);
    if (o.sid && !vend[o.sid]) vend[o.sid] = o.vendor;
  });
  SP = { built: m.built, bySite, byVendor, byPo, vendors: Object.keys(vend).map((k) => ({ sid: k, name: vend[k], k: norm(vend[k]) })) };
  return SP;
}
/* invoices of one PO (invoice_entries/<PO>), kept for this visit */
const INV = {};
function invDb() { try { return typeof invoiceDb !== 'undefined' && invoiceDb && invoiceDb.ref ? invoiceDb : null; } catch (_) { return null; } }
/* p711 (martin, Firebase 10 GB): a PO's invoices are read once a day per phone (Qatar day), kept in IndexedDB */
const qDay = () => new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10);
function poInvoices(po, fresh) {
  if (INV[po] && !fresh) return INV[po];
  const d = invDb();
  INV[po] = (async () => {
    if (!fresh) { const c = await kv('inv:' + po); if (c && c.day === qDay() && Array.isArray(c.list)) return c.list; }
    if (!d) return null;
    const snap = await d.ref('invoice_entries/' + po).once('value');
    const v = (snap && snap.val()) || {};
    const list = Object.keys(v).map((k) => Object.assign({ key: k }, v[k] || {}));
    kv('inv:' + po, { day: qDay(), list });
    return list;
  })().catch(() => { delete INV[po]; return null; });
  return INV[po];
}
function startInv(out) {
  if (!out || out.inv || out.loading) return;
  out.loading = true; out.done = 0;
  manyInvoices(out.list.map((x) => x.po), () => { out.done++; if (out.done % 8 === 0 && S.out === out) paint(); }).then((m) => { out.inv = m; out.loading = false; if (S.out === out) paint(); });
  paint();
}
async function manyInvoices(pos, onStep) {
  const out = {}; let i = 0;
  const worker = async () => { while (i < pos.length) { const po = pos[i++]; out[po] = await poInvoices(po); if (onStep) onStep(); } };
  await Promise.all(Array.from({ length: Math.min(8, pos.length) }, worker));
  return out;
}
/* where an invoice is waiting: srv (site / SRV), appr (approvals), acc (Accounts); null = paid or not counted */
function stage(status) {
  const s = low(status);
  if (!s || s === 'paid' || /cancel|reject|void|deleted|closed/.test(s)) return null;
  if (/account|payment|cheque|bank/.test(s)) return 'acc';
  if (/approv|ceo|coo|\bmd\b|process|report|sign/.test(s)) return 'appr';
  return 'srv';
}
const invVal = (i) => num(i.invValue || i.invoiceValue || i.amount);
function sumInvoices(list) {
  const o = { n: 0, amt: 0, srv: [0, 0], appr: [0, 0], acc: [0, 0], paid: 0 };
  (list || []).forEach((i) => { const g = stage(i.status), v = invVal(i); if (low(i.status) === 'paid') o.paid += v; if (!g) return; o.n++; o.amt += v; o[g][0]++; o[g][1] += v; });
  return o;
}
async function statusRun(mode, key) {
  const D = await statusData();
  if (mode === 'po') {
    const o = D.byPo[key];
    const invs = await poInvoices(key);
    if (!o && !(invs && invs.length)) return { error: 'PO ' + key + ' is not in the Epicor data or the invoice records.' };
    return { mode, po: o || { po: key, site: '', vendor: (invs[0] && invs[0].vendorName) || '', value: 0, del: 0, open: -1 }, invs: invs || [], noInv: invs === null };
  }
  const all = mode === 'site' ? (D.bySite[key] || []) : (D.byVendor[key] || []);
  if (!all.length) return { error: mode === 'site' ? 'Site ' + key + ' has no POs in the Epicor data.' : 'No POs for this vendor.' };
  const list = all.filter((o) => o.open === 1);
  return { mode, key, title: mode === 'site' ? key : (all[0].vendor || key), list, total: all.length, inv: null };
}

/* ---------- views ---------- */
const IC = {
  ps: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cc: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  ba: '<path d="M3 6h18M3 12h12M3 18h7"/><circle cx="18" cy="16" r="3"/>',
  vc: '<path d="M3 16V9l2-4h10l3 4h3v7"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>'
};
const svg = (k, s) => '<svg width="' + (s || 26) + '" height="' + (s || 26) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[k] + '</svg>';
const backBtn = (label) => '<button type="button" class="rp-back" data-rp-back>‹ ' + esc(label || 'Reports') + '</button>';
const busy = (t) => '<div class="rp-busy"><span class="rp-spin"></span>' + esc(t || 'Loading…') + '</div>';
let metaNow = null;

function vList() {
  const L = REPS.filter(usable);
  const when = metaNow && metaNow.csv ? 'Epicor upload: Ecost ' + stamp(metaNow.csv.Ecost) + ' · POVALUE2 ' + stamp(metaNow.csv.POVALUE2) : 'Epicor data';
  if (!metaNow) meta().then((m) => { metaNow = m; if (S.page === 'list') paint(); }).catch(() => {});
  return '<div class="rp"><div class="rp-h"><h2>Reports</h2><small>Pick a report · ' + esc(when) + '</small></div><div class="rp-list">' +
    L.map((r) => '<button type="button" class="rp-big' + (r.id === 'status' ? ' new' : '') + '" data-rp-open="' + r.id + '"><span class="ic" style="background:' + r.bg + ';color:' + r.fg + '">' + svg(r.ic) + '</span><span class="t"><b>' + esc(r.name) + '</b><small>' + esc(r.sub) + '</small></span><span class="go" aria-hidden="true">›</span></button>').join('') +
    '</div><small class="rp-foot">Only the reports ticked for you show here</small></div>';
}
function head(r, ask) { return '<div class="rp-t"><span class="ic" style="background:' + r.bg + ';color:' + r.fg + '">' + svg(r.ic, 22) + '</span><div><h2>' + esc(r.name) + '</h2><small>' + esc(ask) + '</small></div></div>'; }
function box(ph, mode, val) {
  return '<form class="rp-box" data-rp-form><label><span class="sr">' + esc(ph) + '</span><input name="q" data-rp-q type="text" inputmode="' + mode + '" autocomplete="off" placeholder="' + esc(ph) + '" value="' + esc(val || '') + '"></label><button type="submit">Open</button></form>';
}
function siteBtns(filter) {
  const m = metaNow; if (!m) return busy();
  const f = String(filter || '').trim().toUpperCase();
  let L = (m.sites || []).filter((s) => s.code !== '~' && (!f || s.code.indexOf(f) === 0 || low(s.name).indexOf(low(f)) >= 0));
  if (!f) L = L.slice().sort((a, b) => b.pos - a.pos).slice(0, 8);
  return '<div class="rp-sites">' + L.slice(0, 12).map((s) => '<button type="button" data-rp-site="' + esc(s.code) + '"><b>' + esc(s.code) + '</b><small>' + esc(s.name || '') + (s.name ? ' · ' : '') + s.pos + ' POs</small></button>').join('') + '</div>';
}
function vPick() {
  const r = REPS.find((x) => x.id === S.rep);
  if (!metaNow) meta().then((m) => { metaNow = m; paint(); }).catch((e) => { S.err = e.message; paint(); });
  let h = backBtn() + head(r, '');
  if (S.err) h += '<div class="rp-err">' + esc(S.err) + '</div>';
  if (r.id === 'status') {
    const seg = [['site', 'By site'], ['vendor', 'By vendor'], ['po', 'By PO']];
    h = backBtn() + head(r, 'Look by site, by vendor or by one PO') + (S.err ? '<div class="rp-err">' + esc(S.err) + '</div>' : '') +
      '<div class="rp-seg">' + seg.map(([k, l]) => '<button type="button" data-rp-mode="' + k + '" aria-pressed="' + (S.mode === k) + '">' + l + '</button>').join('') + '</div>';
    if (S.mode === 'site') h += box('Site number, e.g. 176', 'text', S.q) + '<div class="rp-lbl">Or tap a site</div>' + siteBtns(S.q);
    if (S.mode === 'po') h += box('PO number, e.g. 67867', 'numeric', S.q) + recentPos();
    if (S.mode === 'vendor') h += box('Vendor name', 'text', S.q) + vendorHits();
    return '<div class="rp">' + h + '</div>';
  }
  if (r.id === 'vehicle') {
    h = backBtn() + head(r, 'Which vehicle? Type a plate or fleet no.') + (S.err ? '<div class="rp-err">' + esc(S.err) + '</div>' : '') + box('Plate or fleet no., e.g. 51234', 'text', S.q) + vehHits();
    return '<div class="rp">' + h + '</div>';
  }
  // committed / balance: site, then (balance) activity, then which POs
  const CC = window.IbaCC;
  if (!S.args.site) return '<div class="rp">' + backBtn() + head(r, 'Which site?') + (S.err ? '<div class="rp-err">' + esc(S.err) + '</div>' : '') + box('Site number, e.g. 176', 'text', S.q) + '<div class="rp-lbl">Or tap a site</div>' + siteBtns(S.q) + '</div>';
  if (!CC) { loadReports().then(paint).catch((e) => { S.err = e.message; paint(); }); return '<div class="rp">' + backBtn() + busy() + '</div>'; }
  const chips = (key, list) => '<div class="rp-chips">' + list.map((c) => '<button type="button" data-rp-arg="' + key + '" data-rp-val="' + esc(c.value) + '">' + esc(c.label) + '</button>').join('') + '</div>';
  const top = backBtn() + head(r, 'Site ' + S.args.site);
  if (r.id === 'balance' && !S.args.act) return '<div class="rp">' + top + '<div class="rp-lbl">Which activity?</div>' + chips('act', CC.ACTS.map((a) => ({ label: a, value: a })).concat([{ label: 'All activities', value: 'all' }])) + '</div>';
  return '<div class="rp">' + top + '<div class="rp-lbl">Which POs?</div>' + chips('scope', CC.SCOPE_CHOICES) + '</div>';
}
function recentPos() {
  let L = []; try { L = JSON.parse(localStorage.getItem('iba-phone-rp-po') || '[]'); } catch (_) {}
  if (!L.length) return '';
  return '<div class="rp-lbl">Recent</div><div class="rp-card">' + L.slice(0, 5).map((p) => '<button type="button" class="rp-row" data-rp-po="' + esc(p.po) + '"><span><b>PO ' + esc(p.po) + '</b><small>' + esc(p.v || '') + (p.s ? ' · Site ' + esc(p.s) : '') + '</small></span><span class="go">›</span></button>').join('') + '</div>';
}
function rememberPo(o) {
  try { let L = JSON.parse(localStorage.getItem('iba-phone-rp-po') || '[]'); L = [{ po: o.po, v: o.vendor, s: o.site }].concat(L.filter((x) => x.po !== o.po)).slice(0, 6); localStorage.setItem('iba-phone-rp-po', JSON.stringify(L)); } catch (_) {}
}
function vendorHits() {
  const q = String(S.q || '').trim(); if (q.length < 2) return '<div class="rp-lbl">Type at least 2 letters of the vendor name</div>';
  if (!SP) { statusData().then(paint).catch((e) => { S.err = e.message; paint(); }); return busy('Loading vendors…'); }
  const k = norm(q), words = low(q).split(/\s+/).filter(Boolean);
  const hits = SP.vendors.filter((v) => v.k.indexOf(k) >= 0 || words.every((w) => low(v.name).indexOf(w) >= 0))
    .map((v) => Object.assign({ n: (SP.byVendor[v.sid] || []).filter((o) => o.open === 1).length, all: (SP.byVendor[v.sid] || []).length }, v))
    .sort((a, b) => b.n - a.n || b.all - a.all).slice(0, 12);
  if (!hits.length) return '<div class="rp-lbl">No vendor matches "' + esc(q) + '"</div>';
  return '<div class="rp-card">' + hits.map((v) => '<button type="button" class="rp-row" data-rp-vendor="' + esc(v.sid) + '"><span><b>' + esc(v.name) + '</b><small>' + v.n + ' open PO' + (v.n === 1 ? '' : 's') + ' · ' + v.all + ' in all</small></span><span class="go">›</span></button>').join('') + '</div>';
}
let VEH = null;
function vehHits() {
  if (!VEH) {
    const v = VEH = (async () => { await loadReports(); const t = await vehicleTables(); return RDEF.vehicle.inputs[0].search(ctx(t)); })();
    v.then((l) => { v.list = l || []; v.done = true; paint(); }).catch((e) => { VEH = null; S.err = (e && e.message) || String(e); paint(); });
  }
  if (!VEH.done) return busy('Loading vehicles…');
  const L = VEH.list || [];
  if (!L.length) return '<div class="rp-err">The vehicle list (Vehicle.csv with a Fleet column) is not on GitHub yet, so Vehicle costs cannot run on the phone.</div>';
  const q = low(S.q);
  const hits = (q ? L.filter((v) => low(v.label + ' ' + v.sub).indexOf(q) >= 0) : L).slice(0, 30);
  return '<div class="rp-card">' + hits.map((v) => '<button type="button" class="rp-row" data-rp-veh="' + esc(v.value) + '"><span><b>' + esc(v.label) + '</b><small>' + esc(v.sub || '') + '</small></span><span class="go">›</span></button>').join('') + '</div>';
}

/* p702 (martin): the tiles are buttons. Tap one to filter / sort the list below; tap it again (or Show all) to undo. */
const FLT = {
  value: { t: 'PO value', how: 'Biggest PO value first' },
  del: { t: 'Delivered · SRV done', how: 'Most delivered first' },
  bal: { t: 'Balance to deliver', how: 'Only POs with a balance, biggest first' },
  ip: { t: 'In process · not paid', how: 'Only POs with unpaid invoices' },
  srv: { t: 'For SRV / site', how: 'Only POs with invoices waiting for SRV / site' },
  appr: { t: 'Approvals', how: 'Only POs with invoices waiting for approval' },
  acc: { t: 'Accounts', how: 'Only POs with invoices at Accounts' }
};
function tiles(value, del, bal, inp, on) {
  const t = (k, v, c) => on
    ? '<button type="button" class="rp-tile tb' + (S.flt === k ? ' on' : '') + '" data-rp-flt="' + k + '" aria-pressed="' + (S.flt === k) + '"><small>' + FLT[k].t + '</small><b class="' + c + '">' + v + '</b></button>'
    : '<div class="rp-tile"><small>' + FLT[k].t + '</small><b class="' + c + '">' + v + '</b></div>';
  return '<div class="rp-tiles">' + t('value', short(value), '') + t('del', short(del), 'c-del') + t('bal', short(bal), '') + t('ip', inp == null ? 'Tap' : short(inp), 'c-ip') + '</div>';
}
function bar(value, del, inp) {
  const p = (v) => (value > 0 ? Math.max(0, Math.min(100, v / value * 100)) : 0);
  const d = p(del), i = Math.min(d, p(inp || 0));
  return '<div class="rp-bar"><i style="width:' + (d - i).toFixed(1) + '%;background:#1FA3B5"></i><i style="width:' + i.toFixed(1) + '%;background:#F29A1F"></i></div>';
}
const legend = '<div class="rp-leg"><span><i style="background:#1FA3B5"></i>Delivered</span><span><i style="background:#F29A1F"></i>Of that, in process</span><span><i style="background:#D5DFE6"></i>Balance</span></div>';
const PO_IC = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h8M9 17h6"/></svg>';
function poFilter(L, per) {
  const f = S.flt, bal = (x) => x.value - x.del, ipOf = (x) => (per[x.po] ? per[x.po].amt : 0);
  let out = L.slice();
  if (f === 'bal') out = out.filter((x) => bal(x) > 0.5);
  if (f === 'ip') out = out.filter((x) => per[x.po] && per[x.po].n > 0);
  if (f === 'srv' || f === 'appr' || f === 'acc') out = out.filter((x) => per[x.po] && per[x.po][f][0] > 0);
  const key = f === 'value' ? (x) => x.value : f === 'del' ? (x) => x.del : f === 'ip' ? ipOf : (f === 'srv' || f === 'appr' || f === 'acc') ? (x) => per[x.po][f][1] : bal;
  return out.sort((a, b) => key(b) - key(a));
}
function fltBar(n, all) {
  if (!S.flt) return '';
  return '<div class="rp-fl"><span><b>' + esc(FLT[S.flt].t) + '</b> · ' + esc(FLT[S.flt].how) + ' · ' + n + ' of ' + all + '</span><button type="button" data-rp-flt="' + S.flt + '">Show all</button></div>';
}
function vStatus() {
  const o = S.out;
  if (o.mode === 'po') return vStatusPo(o);
  const L = o.list, inv = o.inv;
  const T = { v: 0, d: 0 }; L.forEach((x) => { T.v += x.value; T.d += x.del; });
  let ip = null; const G = { srv: [0, 0], appr: [0, 0], acc: [0, 0] }; const per = {};
  if (inv) { ip = 0; L.forEach((x) => { const s = sumInvoices(inv[x.po]); per[x.po] = s; ip += s.amt; ['srv', 'appr', 'acc'].forEach((g) => { G[g][0] += s[g][0]; G[g][1] += s[g][1]; }); }); }
  const m = metaNow && (metaNow.sites || []).find((s) => s.code === o.key);
  let h = backBtn('PO status') + '<div class="rp-h"><h2>' + (o.mode === 'site' ? 'Site ' + esc(o.key) + ' · PO status' : esc(o.title)) + '</h2><small>' +
    (o.mode === 'site' ? esc(m && m.name ? m.name + ' · ' : '') : 'By vendor · ') + L.length + ' open PO' + (L.length === 1 ? '' : 's') + (o.total > L.length ? ' (of ' + o.total + ')' : '') + '</small></div>';
  if (!L.length) return '<div class="rp">' + h + '<div class="rp-lbl">No open POs (Open = TRUE in POVALUE2).</div></div>';
  h += tiles(T.v, T.d, T.v - T.d, ip, true) + bar(T.v, T.d, ip) + legend;
  if (!inv && o.loading) h += busy('Reading invoices ' + (o.done || 0) + ' of ' + L.length + '…');
  else if (!inv) h += '<button type="button" class="rp-load" data-rp-loadinv><b>Show what is in process</b><small>Reads the invoices of these ' + L.length + ' open PO' + (L.length === 1 ? '' : 's') + ' (kept on this phone for today)</small></button>';
  else h += '<div class="rp-lbl">In process · where it is waiting · tap to filter</div><div class="rp-3">' +
    [['srv', 'For SRV / site'], ['appr', 'Approvals'], ['acc', 'Accounts']].map(([g, l]) => '<button type="button" class="rp-tile tb' + (S.flt === g ? ' on' : '') + '" data-rp-flt="' + g + '" aria-pressed="' + (S.flt === g) + '"><small>' + l + '</small><b>' + G[g][0] + ' · ' + short(G[g][1]) + '</b></button>').join('') + '</div>';
  const needInv = ['ip', 'srv', 'appr', 'acc'].includes(S.flt);
  if (needInv && !inv) return '<div class="rp">' + h + '</div>';
  const rows = poFilter(L, per);
  h += fltBar(rows.length, L.length);
  if (o.mode === 'site') {
    const show = rows.slice(0, S.more ? 400 : 30);
    h += '<div class="rp-lbl">' + (S.flt ? '' : 'Biggest balances first · ') + 'Tap a PO to see its invoices</div><div class="rp-pos">' + (show.map((x) => poRow(x, per[x.po])).join('') || '<div class="rp-lbl pad">Nothing here.</div>') + '</div>' +
      (rows.length > show.length ? '<button type="button" class="rp-more" data-rp-more>Show all ' + rows.length + ' POs</button>' : '');
  } else {
    const S2 = {}; rows.forEach((x) => { const s = S2[x.site] = S2[x.site] || { v: 0, d: 0, ip: 0, n: 0, pos: [] }; s.v += x.value; s.d += x.del; s.n++; s.pos.push(x); if (per[x.po]) s.ip += per[x.po].amt; });
    h += '<div class="rp-lbl">By site · tap a site for its POs</div><div class="rp-pos">' + Object.keys(S2).sort((a, b) => (S2[b].v - S2[b].d) - (S2[a].v - S2[a].d)).map((k) => {
      const s = S2[k], open = S.sp === k;
      return '<button type="button" class="rp-site' + (open ? ' open' : '') + '" data-rp-sp="' + esc(k) + '"><span class="l"><b>Site ' + esc(k) + '</b><small>' + s.n + ' PO' + (s.n === 1 ? '' : 's') + (inv ? ' · in process ' + whole(s.ip) : '') + '</small></span><span class="amt"><b>' + whole(s.v - s.d) + '</b><small>balance</small></span><span class="chev" aria-hidden="true">' + (open ? '▾' : '▸') + '</span></button>' +
        (open ? '<div class="rp-sub">' + s.pos.map((x) => poRow(x, per[x.po])).join('') + '</div>' : '');
    }).join('') + '</div>';
  }
  return '<div class="rp">' + h + '</div>';
}
/* one PO in a list: teal PO badge + vendor, balance on the right (or the filtered amount) */
function poRow(x, s) {
  const bal = x.value - x.del, f = S.flt;
  let big = whole(bal), lab = 'balance';
  if (f === 'value') { big = whole(x.value); lab = 'PO value'; }
  else if (f === 'del') { big = whole(x.del); lab = 'delivered'; }
  else if (f === 'ip' && s) { big = whole(s.amt); lab = 'in process'; }
  else if ((f === 'srv' || f === 'appr' || f === 'acc') && s) { big = whole(s[f][1]); lab = f === 'srv' ? 'for SRV' : f === 'appr' ? 'at approvals' : 'at Accounts'; }
  const info = s ? (s.n ? s.n + ' invoice' + (s.n === 1 ? '' : 's') + ' in process' : 'nothing in process') : 'tap for its invoices';
  return '<button type="button" class="rp-po" data-rp-po="' + esc(x.po) + '"><span class="pi">' + PO_IC + '<small>PO</small></span><span class="m"><b>' + esc(x.po) + '</b><small class="v">' + esc(x.vendor || '') + '</small>' + bar(x.value, x.del, s ? s.amt : 0) +
    '<small>' + (x.site && S.out && S.out.mode !== 'site' ? 'Site ' + esc(x.site) + ' · ' : '') + esc(info) + '</small></span><span class="amt"><b class="' + (lab === 'balance' ? 'c-bal' : lab === 'delivered' ? 'c-del' : lab === 'PO value' ? '' : 'c-ip') + '">' + big + '</b><small>' + lab + '</small></span></button>';
}
function vStatusPo(o) {
  const x = o.po, invs = o.invs.slice();
  const s = sumInvoices(invs);
  invs.sort((a, b) => String(a.invEntryID || '').localeCompare(String(b.invEntryID || ''), undefined, { numeric: true }) || num(a.timestamp || a.dateAdded) - num(b.timestamp || b.dateAdded));
  invs.forEach((i, n) => { i._seq = n + 1; });
  let newest = invs.slice().reverse();
  const openTxt = x.open === 1 ? 'Open' : x.open === 0 ? 'Closed' : '';
  let h = backBtn('PO status') + '<div class="rp-pohead"><span class="pi big">' + PO_IC + '<small>PO</small></span><div><h2>PO ' + esc(x.po) + '</h2><small>' + esc(x.vendor || '') + '</small><small>' + [x.site ? 'Site ' + esc(x.site) : '', esc(niceDate(x.date)), openTxt].filter(Boolean).join(' · ') + '</small></div></div>';
  h += tiles(x.value, x.del, x.value - x.del, s.amt, false) + bar(x.value, x.del, s.amt) + legend;
  if (o.noInv) return '<div class="rp">' + h + '<div class="rp-lbl">Invoice records could not be read on this phone.</div></div>';
  if (!invs.length) return '<div class="rp">' + h + '<div class="rp-lbl">No invoices on this PO yet.</div></div>';
  const unpaid = newest.filter((i) => stage(i.status)).length;
  h += '<div class="rp-invh"><b>Invoices on this PO</b><small>' + invs.length + ' in all · ' + unpaid + ' not paid · newest on top</small></div>' +
    '<div class="rp-seg two"><button type="button" data-rp-ionly="0" aria-pressed="' + !S.ionly + '">All ' + invs.length + '</button><button type="button" data-rp-ionly="1" aria-pressed="' + !!S.ionly + '">Not paid ' + unpaid + '</button></div>';
  if (S.ionly) newest = newest.filter((i) => stage(i.status));
  const cur = newest.find((i) => stage(i.status));
  h += '<div class="rp-tl">' + (newest.map((i) => {
    const st = i.status || '—', g = stage(st), paid = low(st) === 'paid', col = paid ? 'paid' : g ? 'ip' : 'other';
    const now = cur && i === cur;
    const steps = g && i.attention ? '<div class="who">With ' + esc(i.attention) + '</div>' : ''; // p703 (martin): no step dots, the status tag says it
    const pick = S.pick === i.key, both = /^paid$|with accounts/i.test(String(st).trim());
    const docs = pick && !S.pop && S.pickMsg ? '<div class="docs"><small>' + esc(S.pickMsg) + '</small></div>' : '';
    const last = S.last != null && String(S.last) === String(i.key);
    return '<div class="rp-inv ' + col + (now ? ' now' : '') + (last ? ' last' : '') + '"><span class="dot" aria-hidden="true"></span><div class="c"><button type="button" class="top" data-rp-inv="' + esc(i.key) + '" aria-label="Open the PDF of ' + esc(i.invNumber || i.invEntryID || 'this invoice') + '"><span class="seq">#' + i._seq + '</span><span class="m"><b>' + esc(i.invNumber || i.invEntryID || '—') + '</b><small>' + [i.invEntryID && i.invNumber ? esc(i.invEntryID) : '', i.invoiceDate ? esc(niceDate(i.invoiceDate)) : ''].filter(Boolean).join(' · ') + '</small></span><span class="tag ' + col + '">' + esc(st) + '</span></button><div class="val">QAR ' + money(invVal(i)) + '</div>' + steps + docs + (last ? '<div class="last-tx">You opened this last</div>' : '') + '</div></div>';
  }).join('') || '<div class="rp-lbl">All invoices on this PO are paid.</div>') + '</div>';
  /* p707 (martin): Paid / With Accounts -> pop-up: Invoice PDF or SRV PDF */
  const pi = S.pop ? invs.find((i) => String(i.key) === String(S.pick)) : null;
  if (pi) S.popHtml = '<div class="rp-pop"><div class="rp-psheet" role="dialog" aria-label="Open which PDF?"><b>#' + pi._seq + ' · ' + esc(pi.invNumber || pi.invEntryID || '') + '</b><small>' + esc(pi.status || '') + ' · QAR ' + money(invVal(pi)) + '</small>' +
    (S.pickMsg ? '<p class="msg">' + esc(S.pickMsg) + '</p>' : '') +
    '<button type="button" class="b1" data-rp-doc="INV" data-rp-ik="' + esc(pi.key) + '">Invoice PDF</button><button type="button" class="b2" data-rp-doc="SRV" data-rp-ik="' + esc(pi.key) + '">SRV PDF</button><button type="button" class="b3" data-rp-pclose>Close</button></div></div>';
  return '<div class="rp">' + h + '</div>';
}
/* p706 (martin): tap an invoice = its PDF; Paid / With Accounts asks Invoice PDF or SRV PDF. Same SharePoint links as Folders. */
function pdfUrl(kind, inv) {
  const name = String((kind === 'SRV' ? inv.srvName : inv.invName) || '').trim();
  if (!name || /^nil$/i.test(name)) return '';
  try { if (typeof buildSharePointPdfUrl === 'function') { const base = kind === 'SRV' ? (typeof SRV_BASE_PATH !== 'undefined' ? SRV_BASE_PATH : '') : (typeof PDF_BASE_PATH !== 'undefined' ? PDF_BASE_PATH : ''); if (base) { const u = buildSharePointPdfUrl(base, name); if (u) return u; } } } catch (_) {}
  try { return (window.ibaPdfPanel && window.ibaPdfPanel.url && window.ibaPdfPanel.url(kind, name)) || ''; } catch (_) { return ''; }
}
function openPdf(kind, inv) {
  const u = pdfUrl(kind, inv);
  if (!u) { S.pick = inv.key; S.pickMsg = 'No ' + (kind === 'SRV' ? 'SRV' : 'invoice') + ' PDF for this invoice yet.'; paint(); return; }
  markLast(inv.key);
  try { window.open(u, '_blank', 'noopener'); } catch (_) { location.href = u; }
}
/* p723 (martin): the invoice whose PDF you opened last stays marked (teal box + "You opened this last") so you find your place after closing the PDF */
function markLast(key) {
  S.last = key;
  document.querySelectorAll('#iba-phx .rp-inv').forEach((el) => {
    const on = !!el.querySelector('[data-rp-inv="' + String(key).replace(/"/g, '') + '"]');
    el.classList.toggle('last', on);
    const t = el.querySelector('.last-tx');
    if (on && !t) el.querySelector('.c').insertAdjacentHTML('beforeend', '<div class="last-tx">You opened this last</div>');
    if (!on && t) t.remove();
  });
}
function invByKey(k) { return S.out && S.out.invs ? S.out.invs.find((x) => String(x.key) === String(k)) : null; }
/* p702: Committed cost / Committed POs on the phone = own cards (the PC tables read badly on a phone) */
function phoneCC(html) {
  const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
  const box = doc.body.firstChild, out = [];
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').replace('›', '').trim() : '');
  const first = box.querySelector('.cc-head');
  if (first) out.push('<div class="rq-head"><h2>' + esc(txt(first.querySelector('h2'))) + '</h2><small>' + esc(txt(first.querySelector('.cc-sub'))) + '</small></div>');
  let sec = 0;
  const walk = (node) => {
    Array.from(node.children).forEach((el) => {
      if (el.classList.contains('cc-head') || el.tagName === 'IMG') return;
      if (el.classList.contains('cc-page') || el.tagName === 'SECTION') { walk(el); return; }
      if (el.classList.contains('cb-part')) { out.push('<h3 class="rq-part">' + esc(txt(el)) + '</h3>'); return; }
      if (el.classList.contains('cb-h')) {
        const name = txt(el.querySelector('b')), meta = txt(el.querySelector('.cb-meta')), hc = el.querySelector('.cb-hc');
        const amtRaw = hc && hc.querySelector('b') ? txt(hc.querySelector('b')) : '', amt = amtRaw ? whole(amtRaw) : '', lab = hc ? txt(hc).replace(amtRaw, '').trim() : '';
        const nextTable = el.nextElementSibling && el.nextElementSibling.tagName === 'TABLE';
        const fold = el.parentNode.tagName === 'SECTION' && !el.classList.contains('cb-h2') && nextTable;
        sec++;
        out.push(fold ? '<details class="rq-fold"><summary><span class="l"><b>' + esc(name) + '</b><small>' + esc(meta) + '</small></span><span class="amt"><b class="c-bal">' + esc(amt) + '</b><small>' + esc(lab.toLowerCase()) + '</small></span></summary>'
          : '<div class="rq-grp"><span class="l"><b>' + esc(name) + '</b><small>' + esc([meta, el.classList.contains('cb-h2') ? txt(hc) : ''].filter(Boolean).join(' · ')) + '</small></span>' + (amt ? '<span class="amt"><b class="c-bal">' + esc(amt) + '</b><small>' + esc(lab.toLowerCase()) + '</small></span>' : '') + '</div>');
        if (fold) { out.push(tableCards(el.nextElementSibling) + '</details>'); el.nextElementSibling.setAttribute('data-done', '1'); }
        return;
      }
      if (el.tagName === 'TABLE') { if (!el.hasAttribute('data-done')) out.push(tableCards(el)); return; }
      if (el.classList.contains('cc-note')) { out.push('<p class="rq-note">' + esc(txt(el)) + '</p>'); return; }
      if (el.children.length) walk(el); else if (txt(el)) out.push('<p class="rq-note">' + esc(txt(el)) + '</p>');
    });
  };
  walk(box);
  return '<div class="rq">' + out.join('') + '</div>';
}
/* p710 (martin): Vehicle costs on the phone = own layout (the PC page read badly on a phone) */
function phoneVeh(html) {
  const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
  const B = doc.body.firstChild, q = (sel, el) => (el || B).querySelector(sel), qa = (sel, el) => Array.from((el || B).querySelectorAll(sel));
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const sub = txt(q('.cc-head .cc-sub'));
  const plate = q('.vh-plate b'), name = txt(q('.vh-name'));
  const facts = qa('.vh-fact').map((f) => [txt(q('.vh-lab', f)), txt(q('.vh-val', f))]);
  const drv = txt(q('.vh-drv b'));
  const pic = q('.vh-hero svg:not(.vh-drv svg)') || q('.vh-hero img');
  if (pic && pic.tagName.toLowerCase() === 'svg') { pic.removeAttribute('width'); pic.removeAttribute('height'); }
  const kp = qa('.vh-kpi').map((k) => [txt(q('span', k)), txt(q('b', k))]);
  let h = '<div class="vq">';
  h += '<div class="vq-hero"><div class="vq-top">' + (plate ? '<span class="vq-plate"><i>QATAR</i><b>' + esc(txt(plate)) + '</b></span>' : '') + (drv ? '<span class="vq-drv"><small>Driver</small>' + esc(drv) + '</span>' : '') + '</div>' +
    '<div class="vq-pic">' + (pic ? pic.outerHTML : '') + '</div><b class="vq-name">' + esc(name) + '</b>' +
    '<div class="vq-facts">' + facts.map(([l, v]) => '<span><small>' + esc(l) + '</small>' + esc(v) + '</span>').join('') + '</div></div>';
  if (kp.length) {
    const [tot, ...rest] = kp;
    h += '<div class="vq-total"><small>' + esc(tot[0]) + ' · QAR</small><b>' + esc(tot[1]) + '</b></div><div class="vq-kpis">' + rest.map(([l, v]) => '<div><small>' + esc(l) + '</small><b>' + esc(v) + '</b></div>').join('') + '</div>';
  }
  // cost per year
  const yt = q('table.vh-yt');
  if (yt) {
    const rows = qa('tbody tr', yt).filter((r) => !r.classList.contains('vh-tot'));
    const max = Math.max(1, ...rows.map((r) => num(txt(r.cells[r.cells.length - 1]))));
    h += '<h3 class="vq-h">Cost per year</h3><div class="vq-card">' + rows.map((r) => {
      const c = r.cells, v = num(txt(c[c.length - 1])), cur = r.classList.contains('vh-cur');
      return '<div class="vq-yr' + (cur ? ' cur' : '') + '"><span class="y">' + esc(txt(q('b', c[0])) || txt(c[0])) + (cur ? '<em>now</em>' : '') + '</span><span class="br"><i style="width:' + Math.round(v / max * 100) + '%"></i></span><span class="v"><b>' + whole(v) + '</b><small>' + esc(txt(c[1])) + ' PO' + (txt(c[1]) === '1' ? '' : 's') + '</small></span></div>';
    }).join('') + '</div>';
  }
  // cost by activity (tap for sites)
  const at = q('table.vh-at');
  if (at) {
    const heads = qa('thead th', at).map(txt);
    h += '<h3 class="vq-h">Cost by activity <small>tap for sites</small></h3><div class="vq-list">' + qa('tbody.vh-ag', at).map((g) => {
      const hr = q('tr.vh-ah', g), c = hr.cells, nm = txt(q('b', c[0])), sc = txt(q('.vh-sc', c[0]));
      const sites = qa('tr.vh-as, tr.vh-ap', g).map((r) => r.classList.contains('vh-ap')
        ? '<div class="vq-apo"><span><b>PO ' + esc(txt(q('b', r.cells[0]))) + '</b><small>' + esc(txt(q('.vh-sc', r.cells[0]))) + '</small></span><span class="v">' + whole(txt(r.cells[r.cells.length - 1])) + '</span></div>'
        : '<div class="vq-site"><span>' + esc(txt(r.cells[0])) + '</span><span class="v"><b>' + whole(txt(r.cells[r.cells.length - 1])) + '</b><small>' + esc(heads[2] || '') + ' ' + whole(txt(r.cells[2])) + '</small></span></div>').join('');
      return '<details class="vq-fold"><summary><span class="l"><b>' + esc(nm) + '</b><small>' + esc(sc) + ' · ' + esc(heads[2] || '') + ' ' + whole(txt(c[2])) + ' · ' + esc(heads[1] || '') + ' ' + whole(txt(c[1])) + '</small></span><span class="v"><b>' + whole(txt(c[c.length - 1])) + '</b><small>all years</small></span></summary>' + sites + '</details>';
    }).join('') + '</div>';
  }
  // cost history by PO
  const hist = q('.vh-hist');
  if (hist) {
    const title = txt(q('h3', hist)).replace(/Expand all.*$/, '').replace(/Show older.*$/, '').trim();
    const card = (tb) => {
      const r = q('tr.vh-por', tb), c = r.cells;
      const lines = qa('tr.vh-ln', tb).map((l) => '<div class="vq-ln"><span>' + esc(txt(l.cells[1])) + ' · ' + esc(txt(l.cells[2])) + '</span><b>' + esc(txt(l.cells[l.cells.length - 1])) + '</b></div>').join('');
      return '<details class="vq-po"><summary><span class="pi sm">' + PO_IC + '</span><span class="l"><b>PO ' + esc(txt(c[2])) + '</b><small>' + esc(txt(c[1])) + ' · ' + esc(txt(c[3])) + ' · Site ' + esc(txt(c[4])) + ' · ' + esc(txt(c[5])) + ' line' + (txt(c[5]) === '1' ? '' : 's') + '</small></span><span class="v"><b>' + esc(txt(c[6])) + '</b></span></summary>' + lines + '</details>';
    };
    const all = qa('tbody.vh-po', hist), now = all.filter((t) => !t.classList.contains('vh-old')), old = all.filter((t) => t.classList.contains('vh-old'));
    h += '<h3 class="vq-h">' + esc(title) + ' <small>tap a PO for its lines</small></h3><div class="vq-list">' + (now.map(card).join('') || '<div class="rp-lbl">No POs in these months.</div>') +
      (old.length ? '<details class="vq-older"><summary>Show older POs (' + old.length + ')</summary><div class="vq-list">' + old.map(card).join('') + '</div></details>' : '') + '</div>';
  }
  const note = q('.cc-note') || qa('p', B).pop();
  h += (sub ? '<p class="rq-note">' + esc(sub) + '</p>' : '') + (note ? '<p class="rq-note">' + esc(txt(note)) + '</p>' : '') + '</div>';
  return h;
}
function tableCards(t) {
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').replace('›', '').trim() : '');
  const H = Array.from(t.querySelectorAll('thead th')).map((th) => txt(th).toLowerCase());
  const col = (re) => H.findIndex((h) => re.test(h));
  const cAmt = col(/^po amount|^amount/), cDel = col(/^delivered/), cBal = col(/balance|committed/), cPct = col(/%/), cPo = H.indexOf('po'), cSup = col(/supplier/), cDate = col(/date/), cEp = col(/epicor/), cNote = col(/note/);
  return '<div class="rq-list">' + Array.from(t.querySelectorAll('tbody tr')).map((tr) => {
    const td = Array.from(tr.cells);
    if (td.length === 1 || (td[0] && td[0].colSpan > 2)) return '<div class="rq-sec">' + esc(txt(td[0])) + '</div>';
    const v = (i) => (i >= 0 && td[i] ? txt(td[i]) : '');
    const amt = num(v(cAmt)), del = num(v(cDel));
    const pct = amt > 0 ? Math.max(0, Math.min(100, Math.round(del / amt * 100))) : 0;
    const tot = /grand|tot|sub/.test(tr.className);
    const run = tr.getAttribute('data-run');
    let title, sub = '';
    if (cPo >= 0) { title = '<span class="pi sm">' + PO_IC + '</span>PO ' + esc(v(cPo)); sub = [v(cSup), niceDate(v(cDate)), v(cEp), v(cNote)].filter(Boolean).map(esc).join(' · '); }
    else title = esc(v(0));
    const tag = run ? 'button type="button" data-run="' + esc(run) + '"' : 'div';
    return '<' + tag + ' class="rq-card' + (tot ? ' tot' : '') + (run ? ' go' : '') + (cPo >= 0 ? ' po' : '') + '"><span class="l"><b>' + title + (run ? ' <span class="go">›</span>' : '') + '</b>' + (sub ? '<small>' + sub + '</small>' : '') +
      '<span class="rq-bar"><i style="width:' + pct + '%"></i></span><small>PO ' + esc(short(amt)) + ' · delivered ' + esc(short(del)) + ' · ' + pct + '%</small></span><span class="amt"><b class="c-bal">' + esc(whole(v(cBal))) + '</b><small>' + (cPo >= 0 ? 'balance' : 'committed') + '</small></span></' + (run ? 'button' : 'div') + '>';
  }).join('') + '</div>';
}
function vOut() {
  const o = S.out, r = REPS.find((x) => x.id === S.rep);
  let h = backBtn(S.back.length ? 'Back' : r.name);
  if (o.error) return '<div class="rp">' + h + '<div class="rp-err">' + esc(o.error) + '</div></div>';
  if (S.rep === 'vehicle' && o.html && o.html.indexOf('vh-hero') >= 0) { if (o.phone === undefined) { try { o.phone = phoneVeh(o.html); } catch (e) { console.warn(e); o.phone = null; } } if (o.phone) return '<div class="rp">' + h + o.phone + '</div>'; }
  if (S.rep === 'committed' || S.rep === 'balance') { if (!o.phone) { try { o.phone = phoneCC(o.html); } catch (e) { o.phone = null; } } if (o.phone) return '<div class="rp">' + h + o.phone + '</div>'; }
  return '<div class="rp">' + h + '<div class="rp-out">' + o.html + '</div></div>';
}
function view() {
  S.popHtml = '';
  if (S.busy) return '<div class="rp">' + backBtn() + busy(S.busy) + '</div>';
  if (S.page === 'pick') return vPick();
  if (S.page === 'out') return S.rep === 'status' ? vStatus() : vOut();
  return vList();
}

/* ---------- actions ---------- */
/* p731 (martin): the small header IRIS thinks 4, 6 or 8 seconds before the report shows (like the search); red 3-5 s more on an error; success / error sound */
let goSeq = 0;
async function go(fn, label) {
  const N = window.ibaPhoneNext || {}, id = ++goSeq, t0 = Date.now(), ms = N.thinkMs ? N.thinkMs() : 0, mood = (m) => { try { N.irisMood && N.irisMood(m); } catch (_) {} };
  const hold = (x) => new Promise((ok) => setTimeout(ok, Math.max(0, x)));
  S.busy = label || 'Making the report…'; S.err = ''; mood('think'); paint();
  let out = null, err = '';
  try { out = await fn(); } catch (e) { err = (e && e.message) || String(e); }
  await hold(ms - (Date.now() - t0)); if (id !== goSeq) return;
  const bad = !!err || !!(out && out.error && S.page === 'pick');
  if (bad) { mood('miss'); S.busy = 'Still looking…'; paint(); await hold((3 + Math.floor(Math.random() * 3)) * 1000); if (id !== goSeq) return; }
  mood('idle'); try { N.irisSound && N.irisSound(!bad); } catch (_) {}
  S.busy = '';
  if (err) { S.err = err; S.page = 'pick'; }
  else if (out && out.error && S.page === 'pick') { S.err = out.error; paint(); return; }
  else { S.out = out; S.page = 'out'; }
  paint(); scrollTop();
}
function scrollTop() { const b = document.querySelector('#iba-phx [data-body]'); if (b) b.scrollTop = 0; }
function openStatus(mode, key) {
  if (mode === 'po') { S.ionly = false; S.last = null; S.pick = null; S.pop = false; S.pickMsg = ''; } else { S.flt = null; S.more = false; S.sp = null; }
  return go(async () => {
    const out = await statusRun(mode, key);
    if (out.error) return out;
    if (mode === 'po') { rememberPo(out.po); return out; }
    out.done = 0; // p711: invoices load only when asked (In process / For SRV / Approvals / Accounts tile or the button)
    return out;
  }, 'Loading PO status…');
}
function runReport(id, args, push) {
  if (push && S.out) S.back.push({ rep: S.rep, out: S.out, args: S.args });
  S.rep = id; S.args = args;
  return go(() => runPc(id, args));
}
function click(b) {
  const d = b.dataset;
  if (d.rpOpen) { S.rep = d.rpOpen; S.page = 'pick'; S.q = ''; S.args = {}; S.err = ''; S.out = null; S.back = []; S.sp = null; paint(); scrollTop(); return true; }
  if (d.rpBack !== undefined) {
    if (S.busy) return true;
    if (S.page === 'out' && S.back.length) { const p = S.back.pop(); S.rep = p.rep; S.out = p.out; S.args = p.args; paint(); return true; }
    if (S.page === 'out') { S.page = 'pick'; S.out = null; if (S.rep !== 'status') { S.args = {}; } paint(); return true; }
    if (S.page === 'pick' && S.args.site && S.rep !== 'status') { S.args = {}; paint(); return true; }
    S.page = 'list'; S.rep = null; S.err = ''; paint(); return true;
  }
  if (d.rpMode) { S.mode = d.rpMode; S.q = ''; S.err = ''; paint(); return true; }
  if (d.rpSite) { if (S.rep === 'status') { openStatus('site', d.rpSite); } else { S.args = { site: d.rpSite }; S.q = ''; S.err = ''; paint(); } return true; }
  if (d.rpVendor) { openStatus('vendor', d.rpVendor); return true; }
  if (d.rpPo) { if (S.out && S.out.mode !== 'po') S.back.push({ rep: 'status', out: S.out, args: {} }); openStatus('po', d.rpPo); return true; }
  if (d.rpSp) { S.sp = S.sp === d.rpSp ? null : d.rpSp; paint(); return true; }
  if (d.rpFlt) { S.flt = S.flt === d.rpFlt ? null : d.rpFlt; S.more = false; if (['ip', 'srv', 'appr', 'acc'].includes(S.flt) && S.out && S.out.list && !S.out.inv) startInv(S.out); paint(); return true; }
  if (d.rpLoadinv !== undefined) { startInv(S.out); return true; }
  if (d.rpMore !== undefined) { S.more = true; paint(); return true; }
  if (d.rpInv) {
    const inv = invByKey(d.rpInv); if (!inv) return true;
    if (/^paid$|with accounts/i.test(String(inv.status || '').trim())) {
      const hi = !!pdfUrl('INV', inv), hs = !!pdfUrl('SRV', inv); // p708 (martin): only one PDF = open it straight away
      if (hi && hs) { S.pickMsg = ''; S.pick = inv.key; S.pop = true; paint(); return true; }
      S.pick = null; S.pop = false; S.pickMsg = ''; openPdf(hs ? 'SRV' : 'INV', inv); return true;
    }
    S.pick = null; S.pop = false; S.pickMsg = ''; openPdf('INV', inv); return true;
  }
  if (d.rpDoc) { const inv = invByKey(d.rpIk); if (inv) { S.pickMsg = ''; if (pdfUrl(d.rpDoc, inv)) { S.pop = false; S.pick = null; paint(); } openPdf(d.rpDoc, inv); } return true; }
  if (d.rpPclose !== undefined) { S.pop = false; S.pick = null; S.pickMsg = ''; paint(); return true; }
  if (d.rpIonly) { S.ionly = d.rpIonly === '1'; paint(); return true; }
  if (d.rpVeh) { runReport('vehicle', { veh: d.rpVeh }); return true; }
  if (d.rpArg) {
    S.args = Object.assign({}, S.args, { [d.rpArg]: d.rpVal });
    if (S.rep === 'balance' && !S.args.act) { paint(); return true; }
    if (S.args.scope) runReport(S.rep, Object.assign({}, S.args));
    else paint();
    return true;
  }
  return false;
}
/* a click inside a PC report (data-run, e.g. Committed cost activity row -> its POs) */
function clickOut(e) {
  const t = e.target.closest && e.target.closest('#iba-phx .rp [data-run]'); if (!t) return false;
  try { const r = JSON.parse(t.getAttribute('data-run')); if (r && r.id && RDEF[r.id]) { const rr = REPS.find((x) => x.id === r.id); if (rr && !usable(rr)) return true; runReport(r.id, r.args || {}, true); } } catch (_) {}
  return true;
}
function submit(form) {
  if (!form.matches('[data-rp-form]')) return false;
  const q = String((form.querySelector('[data-rp-q]') || {}).value || '').trim(); S.q = q; S.err = '';
  if (!q) { paint(); return true; }
  if (S.rep === 'status') {
    if (S.mode === 'site') openStatus('site', q.toUpperCase().replace(/^SITE\s*/i, ''));
    else if (S.mode === 'po') openStatus('po', q.toUpperCase().replace(/^PO[\s#:-]*/i, ''));
    else paint();
    return true;
  }
  if (S.rep === 'vehicle') { paint(); return true; }
  S.args = { site: q.toUpperCase().replace(/^SITE\s*/i, '') }; S.q = ''; paint();
  return true;
}
let typing = 0;
function input(el) {
  if (!el.matches('[data-rp-q]')) return false;
  S.q = el.value;
  clearTimeout(typing);
  typing = setTimeout(() => {
    const pos = el.selectionStart; paint();
    const n = document.querySelector('#iba-phx [data-rp-q]'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} }
  }, 250);
  return true;
}
document.addEventListener('click', (e) => { if (S.popHtml && e.target.closest && e.target.closest('#iba-phx [data-v]')) { S.pop = false; S.pick = null; S.popHtml = ''; syncPop(); } }, true);
/* the pop-up sits on #iba-phx itself (not inside the animated page), so it always covers the screen */
function syncPop() {
  const r = document.getElementById('iba-phx'); if (!r) return;
  let host = r.querySelector(':scope > .rp-pophost');
  if (!S.popHtml) { if (host) host.innerHTML = ''; return; }
  if (!host) { host = document.createElement('div'); host.className = 'rp-pophost'; r.appendChild(host); }
  host.innerHTML = S.popHtml;
}
document.addEventListener('click', (e) => { if (e.target && e.target.classList && e.target.classList.contains('rp-pop')) { e.preventDefault(); e.stopPropagation(); S.pop = false; S.pick = null; S.pickMsg = ''; paint(); } }, true);
document.addEventListener('click', (e) => { if (clickOut(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

/* ---------- look ---------- */
const CSS = `
#iba-phx .rp{display:flex;flex-direction:column;gap:12px;padding-bottom:10px}
#iba-phx .rp,#iba-phx .rp *,#iba-phx .rp *::before,#iba-phx .rp *::after{box-sizing:border-box}
#iba-phx .rp-h h2,#iba-phx .rp-t h2{font:700 24px/1.2 "Space Grotesk",Inter,sans-serif}
#iba-phx .rp-h small,#iba-phx .rp-t small{display:block;font-size:13px;opacity:.75}
#iba-phx .rp-list{display:flex;flex-direction:column;gap:10px}
#iba-phx .rp-big{display:flex!important;align-items:center;gap:14px;min-height:84px;padding:14px 16px;border-radius:18px;background:#33536A;border:1px solid rgba(255,255,255,.14)}
#iba-phx .rp-big.new{border:2px solid #5CD3E3}
#iba-phx .rp-big .ic,#iba-phx .rp-t .ic{width:52px;height:52px;border-radius:14px;display:grid;place-items:center;flex:none}
#iba-phx .rp-t .ic{width:44px;height:44px;border-radius:12px}
#iba-phx .rp-big .t{flex:1}#iba-phx .rp-big b{display:block;font-size:17px;line-height:1.25}#iba-phx .rp-big small{display:block;font-size:13px;opacity:.75;line-height:1.35}
#iba-phx .rp-big .go,#iba-phx .rp-row .go{color:#5CD3E3;font-size:22px;font-weight:700}
#iba-phx .rp-foot{text-align:center;font-size:12.5px;opacity:.7;margin-top:6px}
#iba-phx .rp-back{color:#5CD3E3;font-weight:600;font-size:14px;min-height:36px;display:inline-flex!important;align-items:center;align-self:flex-start}
#iba-phx .rp-t{display:flex;align-items:center;gap:12px}
#iba-phx .rp-seg{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));background:#22394A;border-radius:12px;padding:3px}
#iba-phx .rp-seg button{text-align:center;min-height:40px;border-radius:9px;font-weight:600;font-size:14px;opacity:.8}
#iba-phx .rp-seg button[aria-pressed=true]{background:#FFFFFF;color:#0F2230;opacity:1;font-weight:700}
#iba-phx .rp-box{display:flex;align-items:center;gap:8px;background:#33536A;border:2px solid #1FA3B5;border-radius:16px;padding:6px 6px 6px 16px;margin:0}
#iba-phx .rp-box label{flex:1;min-width:0}#iba-phx .rp-box .sr{position:absolute;left:-9999px}
#iba-phx .rp-box input{width:100%;border:0;outline:none;background:none;font:600 19px Inter,sans-serif;padding:10px 0}
#iba-phx .rp-box button{min-width:76px;height:48px;border-radius:12px;background:#1FA3B5;color:#FFFFFF;font-weight:700;font-size:15px;text-align:center}
#iba-phx .rp-lbl{font-size:12.5px;opacity:.75}
#iba-phx .rp-sites{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#iba-phx .rp-sites button,#iba-phx .rp-tile,#iba-phx .rp-card{background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:16px}
#iba-phx .rp-sites button{padding:10px 12px;min-height:64px;display:flex!important;flex-direction:column;gap:2px}
#iba-phx .rp-sites b{font-size:17px}#iba-phx .rp-sites small{font-size:12px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#iba-phx .rp-chips{display:flex;flex-wrap:wrap;gap:8px}
#iba-phx .rp-chips button{border:1px solid rgba(255,255,255,.2);background:#33536A;border-radius:999px;padding:0 16px;min-height:44px;display:inline-flex!important;align-items:center;font-weight:600;font-size:14px}
#iba-phx .rp-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#iba-phx .rp-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#iba-phx .rp-tile{padding:9px 11px}#iba-phx .rp-tile small{display:block;font-size:11.5px;opacity:.75}#iba-phx .rp-tile b{font-size:17px}
#iba-phx .rp-3 .rp-tile b{font-size:14px}
#iba-phx .rp-bar{flex:none;display:flex;height:10px;border-radius:5px;overflow:hidden;background:#D5DFE6}#iba-phx .rp-bar i{display:block;height:10px}
#iba-phx .rp-leg{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;opacity:.8}#iba-phx .rp-leg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px}
#iba-phx .rp-card{padding:0 14px}#iba-phx .rp-card.pad{padding:12px 14px;display:flex;flex-direction:column;gap:8px}
#iba-phx .rp-row{display:flex!important;align-items:center;justify-content:space-between;gap:10px;width:100%;padding:11px 0;border-top:1px solid rgba(255,255,255,.1);min-height:44px;font-size:14px}
#iba-phx .rp-card>.rp-row:first-child{border-top:0}
#iba-phx .rp-row small{display:block;font-size:12px;opacity:.75}
#iba-phx .rp-row.col{flex-direction:column;align-items:stretch;gap:5px}
#iba-phx .rp-row.col .l{display:flex;justify-content:space-between;gap:8px}#iba-phx .rp-row .o{color:#F5A524;white-space:nowrap}
#iba-phx .rp-row.sub{padding-left:12px}
#iba-phx .rp-row .seq{width:34px;height:34px;border-radius:10px;background:rgba(255,255,255,.1);display:grid;place-items:center;font-weight:800;font-size:13px;flex:none}
#iba-phx .rp-row .m{flex:1;min-width:0}
#iba-phx .rp-row .tag{font-size:12px;font-weight:700;border:1px solid;border-radius:999px;padding:2px 10px;white-space:nowrap}
#iba-phx .rp-row .tag.paid{color:#6EE7A0}#iba-phx .rp-row .tag.ip{color:#F5A524}#iba-phx .rp-row .tag.other{color:#B7C6D1}
#iba-phx .c-del{color:#5CD3E3}#iba-phx .c-ip{color:#F5A524}
#iba-phx.light .rp-row .tag.paid{color:#1F7A44}#iba-phx.light .rp-row .tag.ip{color:#A65E00}#iba-phx.light .rp-row .tag.other{color:#56697A}
#iba-phx.light .c-del{color:#13788A}#iba-phx.light .c-ip{color:#A65E00}
#iba-phx .rp-step{display:grid;grid-template-columns:22px minmax(0,1fr);gap:10px}#iba-phx .rp-step i{width:18px;height:18px;border-radius:50%;margin-top:2px;border:2px solid #9FB3C2}
#iba-phx .rp-step.d i{background:#1FA3B5;border-color:#1FA3B5}#iba-phx .rp-step.n i{background:#F29A1F;border-color:#F29A1F}#iba-phx .rp-step small{display:block;font-size:12px;opacity:.75}
#iba-phx .rp-busy{display:flex;align-items:center;gap:10px;font-size:14px;opacity:.85;padding:10px 0}
#iba-phx .rp-spin{width:18px;height:18px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:rpSpin .8s linear infinite}
@keyframes rpSpin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){#iba-phx .rp-spin{animation:none}}
#iba-phx .rp-err{background:rgba(201,71,60,.14);border:1px solid rgba(201,71,60,.5);border-radius:12px;padding:10px 12px;font-size:14px}
/* p702: tiles as filter buttons, PO rows vs invoice timeline, phone Committed cost cards */
#iba-phx .rp-tile.tb{display:block!important;width:100%;text-align:left;cursor:pointer;position:relative}
#iba-phx .rp-tile.tb::after{content:'⌄';position:absolute;right:9px;top:6px;font-size:12px;opacity:.45}
#iba-phx .rp-tile.tb.on{border:2px solid #5CD3E3;background:#22394A}
#iba-phx .rp-tile.tb.on::after{content:'✓';opacity:1;color:#5CD3E3}
#iba-phx .rp-load{display:flex!important;flex-direction:column;gap:2px;width:100%!important;text-align:left;padding:12px 14px!important;border-radius:14px;border:2px dashed rgba(245,165,36,.6)!important;background:rgba(245,165,36,.08)!important}
#iba-phx .rp-load b{font-size:15px;color:#F5C46B}#iba-phx .rp-load small{font-size:12px;opacity:.75}

#iba-phx .rp-fl{display:flex;align-items:center;gap:10px;justify-content:space-between;background:rgba(92,211,227,.12);border:1px solid rgba(92,211,227,.45);border-radius:12px;padding:8px 10px;font-size:12.5px}
#iba-phx .rp-fl button{flex:none;font-weight:700;color:#5CD3E3;min-height:36px;padding:0 6px!important}
#iba-phx .rp-pos{display:flex;flex-direction:column;gap:8px}
#iba-phx .rp-po,#iba-phx .rp-site{display:flex!important;align-items:center;gap:12px;width:100%!important;padding:12px!important;background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:14px;text-align:left}
#iba-phx .rp-site.open{border-color:#5CD3E3}
#iba-phx .rp-sub{display:flex;flex-direction:column;gap:6px;padding-left:12px}
#iba-phx .rp-po .m,#iba-phx .rp-site .l{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
#iba-phx .rp-po .m b{font-size:16px}#iba-phx .rp-po small,#iba-phx .rp-site small{font-size:12px;opacity:.75}
#iba-phx .rp-po .v{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.9!important}
#iba-phx .rp-po .amt,#iba-phx .rp-site .amt,#iba-phx .rq .amt{flex:none;text-align:right;display:flex;flex-direction:column}
#iba-phx .rp-po .amt b,#iba-phx .rp-site .amt b,#iba-phx .rq .amt b{font-size:15px}
#iba-phx .rp-po .amt small,#iba-phx .rp-site .amt small,#iba-phx .rq .amt small{font-size:11px;opacity:.7}
#iba-phx .c-bal{color:#F5C46B}
#iba-phx .pi{flex:none;width:40px;height:44px;border-radius:10px;background:rgba(31,163,181,.18);color:#5CD3E3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px}
#iba-phx .pi small{font-size:9.5px!important;font-weight:800;opacity:1!important;letter-spacing:.5px}
#iba-phx .pi.big{width:52px;height:58px;border-radius:14px}
#iba-phx .pi.sm{display:inline-flex;width:22px;height:22px;border-radius:6px;vertical-align:-5px;margin-right:6px}#iba-phx .pi.sm svg{width:14px;height:14px}
#iba-phx .rp-site .chev{opacity:.7;font-size:14px}
#iba-phx .rp-more{align-self:center;min-height:44px;padding:0 18px!important;border-radius:999px;border:1px solid rgba(255,255,255,.25)!important;font-weight:600}
#iba-phx .rp-pohead{display:flex;gap:12px;align-items:center;padding:12px;border-radius:16px;background:#22394A;border:1px solid rgba(92,211,227,.35)}
#iba-phx .rp-pohead h2{font:700 22px/1.2 "Space Grotesk",Inter,sans-serif}#iba-phx .rp-pohead small{display:block;font-size:13px;opacity:.8}
#iba-phx .rp-invh{display:flex;flex-direction:column;margin-top:6px;padding-top:12px;border-top:2px dashed rgba(255,255,255,.18)}
#iba-phx .rp-invh b{font-size:17px}#iba-phx .rp-invh small{font-size:12.5px;opacity:.75}
#iba-phx .rp-seg.two{grid-template-columns:repeat(2,minmax(0,1fr))}
#iba-phx .rp-tl{position:relative;display:flex;flex-direction:column;gap:10px;padding-left:22px}
#iba-phx .rp-tl::before{content:'';position:absolute;left:7px;top:8px;bottom:8px;width:2px;background:rgba(255,255,255,.18)}
#iba-phx .rp-inv{position:relative}
#iba-phx .rp-inv .dot{position:absolute;left:-21px;top:14px;width:14px;height:14px;border-radius:50%;background:#1B2E3C;border:3px solid #8FA6B7}
#iba-phx .rp-inv.paid .dot{border-color:#6EE7A0;background:#6EE7A0}#iba-phx .rp-inv.ip .dot{border-color:#F5A524}
#iba-phx .rp-inv .c{background:#2A4456;border:1px dashed rgba(255,255,255,.2);border-radius:12px;padding:10px 12px}
#iba-phx .rp-inv.now .c{border:2px solid #F5A524;border-style:solid}
#iba-phx .rp-inv .top{display:flex!important;align-items:center;gap:10px;width:100%!important;text-align:left;cursor:pointer;min-height:44px}
#iba-phx .rp-inv .docs{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0 46px;align-items:center}
#iba-phx .rp-inv .docs button{min-height:40px;padding:0 14px!important;border-radius:10px;background:#1FA3B5;color:#FFFFFF;font-weight:700;font-size:14px}
#iba-phx .rp-inv .docs button+button{background:#5B4BC4}
#iba-phx .rp-inv .docs small{flex-basis:100%;font-size:12.5px;color:#F5C46B}
#iba-phx .rp-pop,#iba-phx .rp-pop *{box-sizing:border-box}
#iba-phx .rp-pop{position:fixed;inset:0;z-index:3000;background:rgba(5,12,18,.6);display:flex;align-items:flex-end;justify-content:center}
#iba-phx .rp-psheet{width:100%;max-width:520px;background:#33546B;border-top:1px solid rgba(63,184,200,.45);border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));display:flex;flex-direction:column;gap:10px;animation:rpUp .2s ease-out}
@keyframes rpUp{from{transform:translateY(30px);opacity:0}to{transform:none;opacity:1}}
#iba-phx .rp-psheet b{font-size:17px}#iba-phx .rp-psheet small{font-size:13px;opacity:.75;margin-top:-6px}
#iba-phx .rp-psheet .msg{font-size:13px;color:#F5C46B;margin:0}
#iba-phx .rp-psheet button{min-height:50px;border-radius:14px;text-align:center!important;font-weight:700;font-size:16px;width:100%!important}
#iba-phx .rp-psheet .b1{background:#1FA3B5;color:#FFFFFF}#iba-phx .rp-psheet .b2{background:#5B4BC4;color:#FFFFFF}#iba-phx .rp-psheet .b3{border:1px solid rgba(255,255,255,.25)!important}
#iba-phx.light .rp-psheet{background:#FFFFFF;color:#0F2230}#iba-phx.light .rp-psheet .b3{border-color:rgba(15,34,48,.2)!important}#iba-phx.light .rp-psheet .msg{color:#A65E00}
#iba-phx .rp-inv .seq{flex:none;min-width:36px;height:30px;padding:0 6px;border-radius:8px;background:#F5A524;color:#1e1405;display:grid;place-items:center;font-weight:800;font-size:13px}
#iba-phx .rp-inv.paid .seq{background:rgba(110,231,160,.2);color:#6EE7A0}
#iba-phx .rp-inv .m{flex:1;min-width:0}#iba-phx .rp-inv .tag{flex:none}#iba-phx .rp-inv .m b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#iba-phx .rp-inv .m b{display:block;font-size:15px}#iba-phx .rp-inv .m small{display:block;font-size:12px;opacity:.75}
#iba-phx .rp-inv .tag{font-size:11.5px;font-weight:700;border:1px solid;border-radius:999px;padding:2px 9px;white-space:nowrap}
#iba-phx .rp-inv .tag.paid{color:#6EE7A0}#iba-phx .rp-inv .tag.ip{color:#F5A524}#iba-phx .rp-inv .tag.other{color:#B7C6D1}
#iba-phx .rp-inv .val{font-weight:700;font-size:15px;margin:6px 0 0 46px}
#iba-phx .rp-inv .who{margin:4px 0 0 46px;font-size:12.5px;color:#F5C46B}#iba-phx.light .rp-inv .who{color:#A65E00}
#iba-phx .rq{display:flex;flex-direction:column;gap:8px}
#iba-phx .rq-head h2{font:700 21px/1.2 "Space Grotesk",Inter,sans-serif}#iba-phx .rq-head small{display:block;font-size:12px;opacity:.7;margin-top:3px}
#iba-phx .rq-part{font-size:15px;margin:12px 0 0}
#iba-phx .rq-grp,#iba-phx .rq-fold summary{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-top:6px}
#iba-phx .rq-grp .l b,#iba-phx .rq-fold summary b{font-size:15px}#iba-phx .rq-grp small,#iba-phx .rq-fold summary small{display:block;font-size:12px;opacity:.72}
#iba-phx .rq-fold{background:#2A4456;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:0 12px}
#iba-phx .rq-fold summary{list-style:none;cursor:pointer;min-height:56px;margin:0}
#iba-phx .rq-fold summary::-webkit-details-marker{display:none}
#iba-phx .rq-fold summary .l::before{content:'▸ ';color:#5CD3E3}#iba-phx .rq-fold[open] summary .l::before{content:'▾ '}
#iba-phx .rq-fold .rq-list{padding-bottom:12px}
#iba-phx .rq-list{display:flex;flex-direction:column;gap:6px}
#iba-phx .rq-sec{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.4px;opacity:.75;margin-top:6px}
#iba-phx .rq-card{display:flex!important;gap:12px;align-items:center;width:100%!important;padding:12px!important;background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:14px;text-align:left}
#iba-phx .rq-card .l{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
#iba-phx .rq-card .l b{font-size:15px}#iba-phx .rq-card .l small{font-size:12px;opacity:.75}
#iba-phx .rq-card .go{color:#5CD3E3}
#iba-phx .rq-card.tot{background:#22394A;border:2px solid #5CD3E3}
#iba-phx .rq-bar{display:block;height:6px;border-radius:3px;background:#D5DFE6;overflow:hidden}#iba-phx .rq-bar i{display:block;height:6px;background:#1FA3B5}
#iba-phx .rq-note{font-size:11.5px;opacity:.6;line-height:1.4}
#iba-phx.light .rp-po,#iba-phx.light .rp-site,#iba-phx.light .rq-card,#iba-phx.light .rp-inv .c{background:#FFFFFF;border-color:rgba(15,34,48,.12);box-shadow:0 2px 10px rgba(15,34,48,.06)}
#iba-phx.light .rp-tile.tb.on,#iba-phx.light .rq-card.tot,#iba-phx.light .rp-pohead{background:#E6F5F7;border-color:#1FA3B5}
#iba-phx.light .rq-fold{background:#EEF3F6;border-color:rgba(15,34,48,.1)}
#iba-phx.light .c-bal{color:#A65E00}#iba-phx.light .pi{color:#13788A}#iba-phx.light .rp-fl button{color:#13788A}
#iba-phx.light .rp-inv .dot{background:#F4F8FA}#iba-phx.light .rp-tl::before{background:rgba(15,34,48,.18)}#iba-phx.light .rp-load b{color:#A65E00}
#iba-phx .rp-inv.last .c{background:#1E4A57!important;border:2px solid #1FA3B5!important}#iba-phx .rp-inv .last-tx{margin:6px 0 0 46px;font-size:12.5px;font-weight:700;color:#8FE3EE}
#iba-phx.light .rp-inv.last .c{background:#E3F4F7!important}#iba-phx.light .rp-inv .last-tx{color:#13788A}
#iba-phx.light .rp-inv .tag.paid{color:#1F7A44}#iba-phx.light .rp-inv .tag.ip{color:#A65E00}#iba-phx.light .rp-inv.paid .seq{color:#1F7A44}
/* p710: Vehicle costs on the phone */
#iba-phx .vq{display:flex;flex-direction:column;gap:10px}
#iba-phx .vq-hero{background:linear-gradient(160deg,#22394A,#2E4B5E);border:1px solid rgba(92,211,227,.3);border-radius:20px;padding:14px;display:flex;flex-direction:column;gap:8px}
#iba-phx .vq-top{display:flex;justify-content:space-between;align-items:center;gap:10px}
#iba-phx .vq-plate{display:inline-flex;align-items:stretch;border-radius:8px;overflow:hidden;border:2px solid #0F2230;background:#FFFFFF;color:#0F2230;box-shadow:0 2px 6px rgba(0,0,0,.3)}
#iba-phx .vq-plate i{font-style:normal;background:#8A1538;color:#FFFFFF;font-size:10px;font-weight:800;letter-spacing:.5px;padding:0 6px;display:flex;align-items:center;writing-mode:vertical-rl;transform:rotate(180deg)}
#iba-phx .vq-plate b{font:800 22px/1 "Space Grotesk",Inter,sans-serif;padding:6px 12px;letter-spacing:1px}
#iba-phx .vq-drv{text-align:right;font-weight:700;font-size:14px;line-height:1.2}#iba-phx .vq-drv small{display:block;font-weight:400;font-size:11px;opacity:.7}
#iba-phx .vq-pic{display:flex;justify-content:center}#iba-phx .vq-pic svg,#iba-phx .vq-pic img{width:78%;max-width:300px;height:auto}
#iba-phx .vq-name{font-size:16px;text-align:center}
#iba-phx .vq-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#iba-phx .vq-facts span{background:rgba(255,255,255,.07);border-radius:10px;padding:6px 10px;font-size:13.5px;font-weight:600}#iba-phx .vq-facts small{display:block;font-size:11px;font-weight:400;opacity:.7}
#iba-phx .vq-total{background:#1FA3B5;color:#FFFFFF;border-radius:16px;padding:12px 14px;display:flex;justify-content:space-between;align-items:center}
#iba-phx .vq-total small{font-size:13px;opacity:.9}#iba-phx .vq-total b{font:800 26px/1 "Space Grotesk",Inter,sans-serif}
#iba-phx .vq-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#iba-phx .vq-kpis div{background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:8px 10px}#iba-phx .vq-kpis small{display:block;font-size:11px;opacity:.75}#iba-phx .vq-kpis b{font-size:15px}
#iba-phx .vq-h{font-size:16px;margin:8px 0 0}#iba-phx .vq-h small{font-size:12px;font-weight:400;opacity:.65;margin-left:6px}
#iba-phx .vq-card{background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px 12px}
#iba-phx .vq-yr{display:grid;grid-template-columns:70px minmax(0,1fr) auto;gap:10px;align-items:center;padding:9px 0;border-top:1px solid rgba(255,255,255,.08)}#iba-phx .vq-yr:first-child{border-top:0}
#iba-phx .vq-yr .y{font-weight:700;font-size:15px}#iba-phx .vq-yr em{display:block;font-style:normal;font-size:10.5px;color:#5CD3E3;font-weight:700;text-transform:uppercase}
#iba-phx .vq-yr .br{height:10px;border-radius:5px;background:rgba(255,255,255,.1);overflow:hidden}#iba-phx .vq-yr .br i{display:block;height:10px;background:#8FA6B7;border-radius:5px}#iba-phx .vq-yr.cur .br i{background:#1FA3B5}
#iba-phx .vq-yr .v,#iba-phx .vq .v{text-align:right;display:flex;flex-direction:column}#iba-phx .vq .v b{font-size:15px}#iba-phx .vq .v small{font-size:11px;opacity:.7}
#iba-phx .vq-list{display:flex;flex-direction:column;gap:6px}
#iba-phx .vq-fold,#iba-phx .vq-po{background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:0 12px}
#iba-phx .vq-fold summary,#iba-phx .vq-po summary{list-style:none;display:flex;align-items:center;gap:10px;min-height:58px;cursor:pointer}
#iba-phx .vq summary::-webkit-details-marker{display:none}
#iba-phx .vq summary .l{flex:1;min-width:0;display:flex;flex-direction:column}#iba-phx .vq summary .l b{font-size:15px}#iba-phx .vq summary .l small{font-size:12px;opacity:.72}
#iba-phx .vq-fold summary .l b::before{content:'▸ ';color:#5CD3E3}#iba-phx .vq-fold[open] summary .l b::before{content:'▾ '}
#iba-phx .vq-po[open]{border-color:#5CD3E3}
#iba-phx .vq-site,#iba-phx .vq-ln{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0 8px 14px;border-top:1px solid rgba(255,255,255,.08);font-size:14px}
#iba-phx .vq-apo{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 0 6px 28px;font-size:13px;opacity:.9}#iba-phx .vq-apo>span:first-child{display:flex;flex-direction:column;min-width:0}#iba-phx .vq-apo small{font-size:11.5px;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#iba-phx .vq-apo .v{font-variant-numeric:tabular-nums;white-space:nowrap}#iba-phx .vq-ln{font-size:13px}#iba-phx .vq-ln:last-child,#iba-phx .vq-site:last-child{margin-bottom:6px}
#iba-phx .vq-older>summary{list-style:none;text-align:center;min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.25);border-radius:999px;font-weight:600;cursor:pointer;margin:4px 0}
#iba-phx .vq-older[open]>summary{margin-bottom:8px}
#iba-phx.light .vq-hero{background:linear-gradient(160deg,#E6F5F7,#FFFFFF);border-color:rgba(31,163,181,.35)}
#iba-phx.light .vq-facts span{background:#EEF3F6}
#iba-phx.light .vq-kpis div,#iba-phx.light .vq-card,#iba-phx.light .vq-fold,#iba-phx.light .vq-po{background:#FFFFFF;border-color:rgba(15,34,48,.1);box-shadow:0 2px 10px rgba(15,34,48,.06)}
#iba-phx.light .vq-yr .br{background:#E2EAF0}#iba-phx.light .vq-yr em{color:#13788A}
#iba-phx.light .vq-yr,#iba-phx.light .vq-site,#iba-phx.light .vq-ln{border-top-color:rgba(15,34,48,.08)}#iba-phx.light .vq-older>summary{border-color:rgba(15,34,48,.2)}
/* the PC report inside the phone: tables become cards */
#iba-phx .rp-out{font-size:14px}
#iba-phx .rp-out .cc-head img{display:none}#iba-phx .rp-out h2{font:700 20px/1.2 "Space Grotesk",Inter,sans-serif;margin:0 0 4px}
#iba-phx .rp-out .cc-sub,#iba-phx .rp-out .cc-note{font-size:12px;opacity:.75;margin:4px 0 10px}
#iba-phx .rp-out h3{font-size:15px;margin:14px 0 6px}
#iba-phx .rp-out .cb-h{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:baseline;margin:10px 0 6px;font-size:14px}
#iba-phx .rp-out .cb-n{display:none}#iba-phx .rp-out .cc-hint2{font-size:12px;opacity:.7}
#iba-phx .rp-out table{width:100%;border-collapse:collapse}#iba-phx .rp-out thead{display:none}
#iba-phx .rp-out tr{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;padding:10px 12px;margin-bottom:6px;background:#33536A;border:1px solid rgba(255,255,255,.12);border-radius:12px}
#iba-phx .rp-out td{display:block;padding:0;border:0;text-align:left!important}
#iba-phx .rp-out td:first-child{grid-column:1/-1;font-weight:700}
#iba-phx .rp-out td[data-l]::before{content:attr(data-l);display:block;font-size:11px;opacity:.7;font-weight:400}#iba-phx .rp-out td:empty{display:none}
#iba-phx .rp-out tr.cb-grand,#iba-phx .rp-out tr.cc-grand,#iba-phx .rp-out tr.cb-sub,#iba-phx .rp-out tr.cc-tot{background:#22394A;border-color:#5CD3E3}
#iba-phx .rp-out tr.cc-site td{font-size:15px}
#iba-phx .rp-out tr[data-run]{cursor:pointer}
#iba-phx .rp-out .cb-bar{display:inline-block;width:70px;height:8px;border-radius:4px;background:#D5DFE6;overflow:hidden;vertical-align:middle;margin-right:6px}
#iba-phx .rp-out .cb-bar i{display:block;height:8px;background:#1FA3B5}
#iba-phx .rp-out .vh-pic{max-width:100%;height:auto}
#iba-phx .rp-out img{max-width:100%}
#iba-phx.light .rp-big,#iba-phx.light .rp-sites button,#iba-phx.light .rp-tile,#iba-phx.light .rp-card,#iba-phx.light .rp-chips button,#iba-phx.light .rp-out tr{background:#FFFFFF;border-color:rgba(15,34,48,.09);box-shadow:0 2px 10px rgba(15,34,48,.07)}
#iba-phx.light .rp-big.new{border-color:#1FA3B5}
#iba-phx.light .rp-box{background:#FFFFFF;box-shadow:0 4px 14px rgba(31,163,181,.18)}
#iba-phx.light .rp-seg{background:#DCE7ED}#iba-phx.light .rp-seg button[aria-pressed=true]{box-shadow:0 1px 3px rgba(15,34,48,.12)}
#iba-phx.light .rp-back,#iba-phx.light .rp-big .go,#iba-phx.light .rp-row .go{color:#1A8FA0}
#iba-phx.light .rp-row{border-top-color:rgba(15,34,48,.08)}#iba-phx.light .rp-row .o{color:#C26F00}
#iba-phx.light .rp-row .seq{background:#EEF3F6;color:#3C5162}
#iba-phx.light .rp-out tr.cb-grand,#iba-phx.light .rp-out tr.cc-grand,#iba-phx.light .rp-out tr.cb-sub,#iba-phx.light .rp-out tr.cc-tot{background:#EEF3F6;border-color:#1FA3B5}
`;
function css() { if (document.getElementById('iba-phx-rp-css')) return; const s = document.createElement('style'); s.id = 'iba-phx-rp-css'; s.textContent = CSS; document.head.appendChild(s); }
/* label each cell of the PC report with its column name (the tables become cards) */
function labelCells() {
  document.querySelectorAll('#iba-phx .rp-out table').forEach((t) => {
    const hd = t.querySelector('thead tr'); if (!hd) return;
    const names = Array.from(hd.cells).map((c) => c.textContent.trim());
    t.querySelectorAll('tbody tr').forEach((tr) => { let i = 0; Array.from(tr.cells).forEach((c) => { if (i > 0 && !c.hasAttribute('data-l') && names[i]) c.setAttribute('data-l', names[i]); i += c.colSpan || 1; }); });
  });
}
new MutationObserver(() => { if (document.querySelector('#iba-phx .rp-out td:not([data-l])')) labelCells(); }).observe(document.documentElement, { childList: true, subtree: true });

window.ibaPhoneReports = {
  VERSION, allowed, click, submit, input,
  view() { css(); const h = view(); setTimeout(syncPop, 0); return h; },
  setPaint(fn) { repaint = fn; },
  reset() { goSeq++; try { window.ibaPhoneNext && window.ibaPhoneNext.irisMood && window.ibaPhoneNext.irisMood('idle'); } catch (_) {} S.page = 'list'; S.rep = null; S.out = null; S.err = ''; S.busy = ''; S.back = []; },
  _S: S
};
})();
