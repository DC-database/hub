#!/usr/bin/env node
/* tools/phone-pack.js - 18.0.0 patch 701 (martin, phone Reports tab)
 * Cuts the big Epicor CSVs in the hub root into small files for the phone (reports/pack/):
 *   meta.json            built time, CSV dates, site list, Site.csv text
 *   site-<CODE>.json     one site: { ec: Ecost rows (CSV text), pv: POVALUE2 rows (CSV text), skip, extra }
 *                        exact for the Committed cost / Committed POs by activity reports (see below)
 *   status.json          one row per PO for PO status (site, vendor, value, delivered, open)
 *   vehicle.json         Ecost lines of POs with a 203xx line + their PO dates + the fleet list (Vehicle costs)
 * The phone reads one file at a time (tens of KB) instead of 20-30 MB CSVs.
 * Run: node tools/phone-pack.js   (the GitHub job .github/workflows/phone-pack.yml runs it after each CSV upload)
 */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'reports', 'pack');

function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}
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
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
function read(name) {
  const p = path.join(ROOT, name + '.csv');
  if (!fs.existsSync(p)) return null;
  const rows = parseCsv(decode(fs.readFileSync(p)));
  const head = (rows[0] || []).map((h) => String(h).trim());
  const idx = {}; head.forEach((h, i) => { const k = norm(h); if (k && !(k in idx)) idx[k] = i; });
  const data = rows.slice(1).filter((r) => r.some((v) => String(v).trim() !== ''));
  return { head, rows: data, has: (n) => norm(n) in idx, col: (n) => idx[norm(n)], get: (r, n) => { const i = idx[norm(n)]; return i == null ? '' : String(r[i] == null ? '' : r[i]).trim(); } };
}
const q = (v) => { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const toCsv = (head, rows) => [head].concat(rows).map((r) => r.map(q).join(',')).join('\n');
const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const isTrue = (v) => /^(true|yes|1)$/i.test(String(v).trim());
const fileOf = (code) => 'site-' + code.replace(/[^A-Z0-9_-]/g, '_') + '.json';

const ec = read('Ecost'), pv = read('POVALUE2'), siteT = read('Site');
if (!ec || !pv) { console.error('Ecost.csv and POVALUE2.csv are needed in the hub root.'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (/^site-.*\.json$/.test(f)) fs.unlinkSync(path.join(OUT, f));

const EC_COLS = ['Project #', 'PO #', 'Order Date', 'Outstanding', 'Line Amount', 'Delivered Amount', 'Name', 'Activity Name', 'Class Description', 'Supplier ID'];
const PV_COLS = ['PO', 'Supplier ID', 'Supplier Name', 'Project ID', 'Amount', 'Order Date', 'Open'];
const ecRow = (r) => EC_COLS.map((c) => ec.get(r, c));
const pvRow = (r) => PV_COLS.map((c) => pv.get(r, c));
const site = (r) => ec.get(r, 'Project #').toUpperCase();

// Ecost by site, POs per site, POs in Ecost anywhere, supplier activity/class counts per site
const EC = {}, ECPO = {}, inEc = new Set(), CNT = {}; // CNT[sid][site]["act\u0001cls"] = n
ec.rows.forEach((r) => {
  const s = site(r), po = ec.get(r, 'PO #');
  (EC[s] = EC[s] || []).push(r); inEc.add(po); (ECPO[s] = ECPO[s] || new Set()).add(po);
  const a = ec.get(r, 'Activity Name'); if (!a) return;
  const sid = ec.get(r, 'Supplier ID'), k = a + '\u0001' + ec.get(r, 'Class Description');
  const o = ((CNT[sid] = CNT[sid] || {})[s] = CNT[sid][s] || {}); o[k] = (o[k] || 0) + 1;
});
const PVBY = {}, PVSITE = {};
pv.rows.forEach((r) => { const po = pv.get(r, 'PO'); PVBY[po] = r; const s = pv.get(r, 'Project ID').toUpperCase(); (PVSITE[s] = PVSITE[s] || []).push(r); });

const sites = new Set(Object.keys(EC).concat(Object.keys(PVSITE)).filter(Boolean));
const list = [];
sites.forEach((s) => {
  const ecRows = (EC[s] || []).map(ecRow), pvRows = [], pvSeen = new Set();
  (PVSITE[s] || []).forEach((r) => { pvRows.push(pvRow(r)); pvSeen.add(pv.get(r, 'PO')); });
  (ECPO[s] || new Set()).forEach((po) => { if (!pvSeen.has(po) && PVBY[po]) { pvRows.push(pvRow(PVBY[po])); pvSeen.add(po); } });
  // The reports look at all of Ecost in two places. These keep the answers exact for this site (the phone turns them back
  // into Ecost rows of site "~" before running the report):
  //  skip:  POVALUE2 POs of this site that have Ecost lines on another site (p643: never added again from POVALUE2)
  //  extra: [supplier id, activity, class, count] = the supplier's lines on other sites, for a POVALUE2-only open PO
  //         (p642: it goes under the supplier's usual activity / class anywhere)
  const skip = [], extra = [], sids = new Set();
  (PVSITE[s] || []).forEach((r) => {
    const po = pv.get(r, 'PO');
    if (inEc.has(po)) { if (!ECPO[s] || !ECPO[s].has(po)) skip.push(po); }
    else if (isTrue(pv.get(r, 'Open'))) sids.add(pv.get(r, 'Supplier ID'));
  });
  sids.forEach((sid) => {
    const by = CNT[sid] || {}, sum = {};
    Object.keys(by).forEach((other) => { if (other !== s) Object.keys(by[other]).forEach((k) => { sum[k] = (sum[k] || 0) + by[other][k]; }); });
    Object.keys(sum).forEach((k) => { const [a, c] = k.split('\u0001'); extra.push([sid, a, c, sum[k]]); });
  });
  const name = siteT ? (siteT.rows.find((r) => siteT.get(r, 'Warehouse').toUpperCase() === s) || null) : null;
  list.push({ code: s, name: name ? siteT.get(name, 'Description') : '', pos: pvSeen.size, file: fileOf(s) });
  fs.writeFileSync(path.join(OUT, fileOf(s)), JSON.stringify({ site: s, ec: toCsv(EC_COLS, ecRows), pv: toCsv(PV_COLS, pvRows), skip, extra }));
});

// PO status: one row per PO = [po, site, supplier id, supplier, order date, open, POVALUE2 amount, Ecost PO amount, delivered, has Ecost lines]
const SUM = {};
ec.rows.forEach((r) => { const po = ec.get(r, 'PO #'); const o = SUM[po] = SUM[po] || { amt: 0, del: 0, site: site(r), sid: ec.get(r, 'Supplier ID'), sup: ec.get(r, 'Name'), date: ec.get(r, 'Order Date') }; o.amt += num(ec.get(r, 'Line Amount')); o.del += num(ec.get(r, 'Delivered Amount')); });
const status = [];
new Set(Object.keys(PVBY).concat(Object.keys(SUM))).forEach((po) => {
  if (!po) return;
  const p = PVBY[po], e = SUM[po];
  status.push([po, p ? pv.get(p, 'Project ID').toUpperCase() : e.site, p ? pv.get(p, 'Supplier ID') : e.sid, p ? pv.get(p, 'Supplier Name') : e.sup,
    p ? pv.get(p, 'Order Date') : e.date, p ? (isTrue(pv.get(p, 'Open')) ? 1 : 0) : -1, p ? Math.round(num(pv.get(p, 'Amount')) * 100) / 100 : 0,
    e ? Math.round(e.amt * 100) / 100 : 0, e ? Math.round(e.del * 100) / 100 : 0, e ? 1 : 0]);
});
fs.writeFileSync(path.join(OUT, 'status.json'), JSON.stringify({ cols: ['po', 'site', 'sid', 'vendor', 'date', 'open', 'pvAmt', 'ecAmt', 'del', 'inEc'], rows: status }));

// Vehicle costs: every Ecost line of a PO that has at least one Part # 203xx line (only those can count, p689/p692)
const V_COLS = ['PO #', 'Part #', 'Comment Text', 'Line Amount', 'Order Date', 'Line #', 'Project #', 'Name', 'Description', 'Class Description', 'Activity Name'];
const vpo = new Set(); ec.rows.forEach((r) => { if (/^203/.test(ec.get(r, 'Part #'))) vpo.add(ec.get(r, 'PO #')); });
const vRows = ec.rows.filter((r) => vpo.has(ec.get(r, 'PO #'))).map((r) => V_COLS.map((c) => ec.get(r, c)));
const vPv = [...vpo].filter((po) => PVBY[po]).map((po) => [po, pv.get(PVBY[po], 'Order Date')]);
// fleet list: Fleet.csv, or a vehicle list with a Fleet column (Vehicle-list.csv, else Vehicle.csv when it has one)
let fleet = '', fleetName = '';
for (const n of ['Vehicle-list', 'Vehicle', 'Fleet']) {
  const t = read(n); if (!t) continue;
  if (n === 'Fleet' || t.has('Fleet')) { fleet = toCsv(t.head, t.rows); fleetName = n === 'Fleet' ? 'Fleet' : 'Vehicle'; break; }
}
fs.writeFileSync(path.join(OUT, 'vehicle.json'), JSON.stringify({ ec: toCsv(V_COLS, vRows), pv: toCsv(['PO', 'Order Date'], vPv), fleet, fleetName }));

const mtime = (n) => { try { return fs.statSync(path.join(ROOT, n + '.csv')).mtime.toISOString(); } catch (e) { return ''; } };
list.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ built: new Date().toISOString(), csv: { Ecost: process.env.ECOST_DATE || mtime('Ecost'), POVALUE2: process.env.POVALUE2_DATE || mtime('POVALUE2') },
  sites: list, site: siteT ? toCsv(siteT.head, siteT.rows) : '' }));
console.log('phone pack:', list.length, 'sites,', status.length, 'POs,', vRows.length, 'vehicle lines' + (fleet ? '' : ' (no fleet list found)'));
