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
const VERSION = '18.0.0-p701';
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
const S = { page: 'list', rep: null, mode: 'site', q: '', args: {}, step: 0, out: null, err: '', busy: '', back: [], sp: null };
let repaint = () => {};
function paint() { try { repaint(); } catch (e) { console.warn('[phone reports] paint', e); } }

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
function poInvoices(po) {
  if (INV[po]) return INV[po];
  const d = invDb();
  INV[po] = !d ? Promise.resolve(null) : d.ref('invoice_entries/' + po).once('value').then((s) => {
    const v = (s && s.val()) || {};
    return Object.keys(v).map((k) => Object.assign({ key: k }, v[k] || {}));
  }).catch(() => { delete INV[po]; return null; });
  return INV[po];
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

function tiles(value, del, bal, inp) {
  const t = (l, v, c) => '<div class="rp-tile"><small>' + l + '</small><b class="' + c + '">' + v + '</b></div>';
  return '<div class="rp-tiles">' + t('PO value', short(value), '') + t('Delivered · SRV done', short(del), 'c-del') + t('Balance to deliver', short(bal), '') + t('In process · not paid', inp == null ? '…' : short(inp), 'c-ip') + '</div>';
}
function bar(value, del, inp) {
  const p = (v) => (value > 0 ? Math.max(0, Math.min(100, v / value * 100)) : 0);
  const d = p(del), i = Math.min(d, p(inp || 0));
  return '<div class="rp-bar"><i style="width:' + (d - i).toFixed(1) + '%;background:#1FA3B5"></i><i style="width:' + i.toFixed(1) + '%;background:#F29A1F"></i></div>';
}
const legend = '<div class="rp-leg"><span><i style="background:#1FA3B5"></i>Delivered</span><span><i style="background:#F29A1F"></i>Of that, in process</span><span><i style="background:#D5DFE6"></i>Balance</span></div>';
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
  h += tiles(T.v, T.d, T.v - T.d, ip) + bar(T.v, T.d, ip) + legend;
  if (!inv) h += busy('Reading invoices ' + (o.done || 0) + ' of ' + L.length + '…');
  else h += '<div class="rp-lbl">In process · where it is waiting</div><div class="rp-3">' +
    [['srv', 'For SRV / site'], ['appr', 'Approvals'], ['acc', 'Accounts']].map(([g, l]) => '<div class="rp-tile"><small>' + l + '</small><b>' + G[g][0] + ' · ' + short(G[g][1]) + '</b></div>').join('') + '</div>';
  if (o.mode === 'site') {
    const rows = L.slice().sort((a, b) => (b.value - b.del) - (a.value - a.del)).slice(0, 25);
    h += '<div class="rp-lbl">Biggest balances · tap for the PO</div><div class="rp-card">' + rows.map((x) => poRow(x, per[x.po])).join('') + '</div>';
  } else {
    const S2 = {}; L.forEach((x) => { const s = S2[x.site] = S2[x.site] || { v: 0, d: 0, ip: 0, n: 0, pos: [] }; s.v += x.value; s.d += x.del; s.n++; s.pos.push(x); if (per[x.po]) s.ip += per[x.po].amt; });
    h += '<div class="rp-lbl">By site · tap for its POs</div><div class="rp-card">' + Object.keys(S2).sort((a, b) => (S2[b].v - S2[b].d) - (S2[a].v - S2[a].d)).map((k) => {
      const s = S2[k]; const open = S.sp === k;
      return '<button type="button" class="rp-row col" data-rp-sp="' + esc(k) + '"><span class="l"><b>Site ' + esc(k) + ' · ' + s.n + ' PO' + (s.n === 1 ? '' : 's') + '</b><b class="o">' + whole(s.v - s.d) + '</b></span>' + bar(s.v, s.d, inv ? s.ip : 0) +
        '<small>' + (inv ? 'In process ' + whole(s.ip) + ' · ' : '') + 'balance ' + whole(s.v - s.d) + '</small></button>' + (open ? s.pos.sort((a, b) => (b.value - b.del) - (a.value - a.del)).map((x) => poRow(x, per[x.po], true)).join('') : '');
    }).join('') + '</div>';
  }
  return '<div class="rp">' + h + '</div>';
}
function poRow(x, s, sub) {
  const bal = x.value - x.del;
  return '<button type="button" class="rp-row col' + (sub ? ' sub' : '') + '" data-rp-po="' + esc(x.po) + '"><span class="l"><b>PO ' + esc(x.po) + ' · ' + esc(String(x.vendor || '').slice(0, 26)) + '</b><b class="o">' + whole(bal) + '</b></span>' + bar(x.value, x.del, s ? s.amt : 0) +
    '<small>' + whole(bal) + ' balance · ' + (s ? (s.n ? s.n + ' invoice' + (s.n === 1 ? '' : 's') + ' in process' : 'nothing in process') : '…') + '</small></button>';
}
function vStatusPo(o) {
  const x = o.po, invs = o.invs.slice();
  const s = sumInvoices(invs);
  invs.sort((a, b) => String(a.invEntryID || '').localeCompare(String(b.invEntryID || ''), undefined, { numeric: true }) || num(a.timestamp || a.dateAdded) - num(b.timestamp || b.dateAdded));
  invs.forEach((i, n) => { i._seq = n + 1; });
  const newest = invs.slice().reverse();
  const openTxt = x.open === 1 ? 'Open' : x.open === 0 ? 'Closed' : '';
  let h = backBtn('PO status') + '<div class="rp-h"><h2>PO ' + esc(x.po) + (x.vendor ? ' · ' + esc(String(x.vendor).slice(0, 22)) : '') + '</h2><small>' + [x.site ? 'Site ' + esc(x.site) : '', esc(niceDate(x.date)), openTxt].filter(Boolean).join(' · ') + '</small></div>';
  h += tiles(x.value, x.del, x.value - x.del, s.amt) + bar(x.value, x.del, s.amt);
  if (o.noInv) h += '<div class="rp-lbl">Invoice records could not be read on this phone.</div>';
  else if (!invs.length) h += '<div class="rp-lbl">No invoices on this PO yet.</div>';
  else {
    h += '<div class="rp-lbl">Invoices on this PO · newest on top</div><div class="rp-card">' + newest.map((i) => {
      const st = i.status || '—', g = stage(st), paid = low(st) === 'paid', col = paid ? 'paid' : g ? 'ip' : 'other';
      return '<div class="rp-row"><span class="seq">#' + i._seq + '</span><span class="m"><b>' + esc(i.invNumber || i.invEntryID || '—') + '</b><small>QAR ' + money(invVal(i)) + (i.invEntryID && i.invNumber ? ' · ' + esc(i.invEntryID) : '') + (i.invoiceDate ? ' · ' + esc(niceDate(i.invoiceDate)) : '') + '</small></span><span class="tag ' + col + '">' + esc(st) + '</span></div>';
    }).join('') + '</div>';
    const cur = newest.find((i) => stage(i.status));
    if (cur) {
      const g = stage(cur.status), order = ['srv', 'appr', 'acc'], at = order.indexOf(g);
      const step = (t, sub, state) => '<div class="rp-step ' + state + '"><i></i><div><b>' + t + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div></div>';
      h += '<div class="rp-lbl">#' + cur._seq + ' · ' + esc(cur.invNumber || cur.invEntryID || '') + ' · where it is now</div><div class="rp-card pad">' +
        step('SRV / site', at === 0 ? esc(cur.status) + (cur.attention ? ' · with ' + esc(cur.attention) : '') : '', at > 0 ? 'd' : 'n') +
        step('Approvals', at === 1 ? esc(cur.status) + (cur.attention ? ' · with ' + esc(cur.attention) : '') : '', at > 1 ? 'd' : at === 1 ? 'n' : 'o') +
        step('Accounts, then Paid', at === 2 ? esc(cur.status) : '', at === 2 ? 'n' : 'o') + '</div>';
    }
  }
  return '<div class="rp">' + h + '</div>';
}
function vOut() {
  const o = S.out, r = REPS.find((x) => x.id === S.rep);
  let h = backBtn(S.back.length ? 'Back' : r.name);
  if (o.error) return '<div class="rp">' + h + '<div class="rp-err">' + esc(o.error) + '</div></div>';
  return '<div class="rp">' + h + '<div class="rp-out">' + o.html + '</div></div>';
}
function view() {
  if (S.busy) return '<div class="rp">' + backBtn() + busy(S.busy) + '</div>';
  if (S.page === 'pick') return vPick();
  if (S.page === 'out') return S.rep === 'status' ? vStatus() : vOut();
  return vList();
}

/* ---------- actions ---------- */
async function go(fn, label) {
  S.busy = label || 'Making the report…'; S.err = ''; paint();
  try { const out = await fn(); S.busy = ''; if (out && out.error && S.page === 'pick') { S.err = out.error; paint(); return; } S.out = out; S.page = 'out'; }
  catch (e) { S.busy = ''; S.err = (e && e.message) || String(e); S.page = 'pick'; }
  paint(); scrollTop();
}
function scrollTop() { const b = document.querySelector('#iba-phx [data-body]'); if (b) b.scrollTop = 0; }
function openStatus(mode, key) {
  return go(async () => {
    const out = await statusRun(mode, key);
    if (out.error) return out;
    if (mode === 'po') { rememberPo(out.po); return out; }
    const pos = out.list.map((x) => x.po); out.done = 0;
    manyInvoices(pos, () => { out.done++; if (out.done % 8 === 0 && S.out === out) paint(); }).then((m) => { out.inv = m; if (S.out === out) paint(); });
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
  const t = e.target.closest && e.target.closest('#iba-phx .rp-out [data-run]'); if (!t) return false;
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
document.addEventListener('click', (e) => { if (clickOut(e)) { e.preventDefault(); e.stopPropagation(); } }, true);

/* ---------- look ---------- */
const CSS = `
#iba-phx .rp{display:flex;flex-direction:column;gap:12px;padding-bottom:10px}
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
  view() { css(); return view(); },
  setPaint(fn) { repaint = fn; },
  reset() { S.page = 'list'; S.rep = null; S.out = null; S.err = ''; S.busy = ''; S.back = []; },
  _S: S
};
})();
