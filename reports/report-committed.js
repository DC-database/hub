/* Report: Committed cost by site (Irwin, for Finance's monthly report).
 * One site per report (p632). Per Activity Name (Preliminaries, Earthworks, Structure, MEP, Finishing) from Ecost:
 * PO amount = Line Amount, Delivered = Delivered Amount, Committed = PO amount - Delivered (Ecost Outstanding).
 * Ecost line totals match POVALUE2 PO amounts. POs that are in POVALUE2 but have no Ecost lines are shown on
 * their own line (no activity, no delivery figure) and are not added to Committed.
 */
(function () {
  "use strict";
  const ACTS = ["Preliminaries", "Earthworks", "Structure", "MEP", "Finishing"];

  function siteFrom(text) {
    const t = String(text || "");
    let m = t.match(/\bsite\s*(?:no\.?|#)?\s*([A-Za-z0-9]{1,6})\b/i);
    if (m) return m[1].toUpperCase();
    m = t.match(/^\s*([A-Za-z]?\d{1,4}|[A-Za-z]{1,3}\d?)\s*$/); // a bare answer: 177, M1, HO
    if (m) return m[1].toUpperCase();
    m = t.match(/\b(\d{3})\b/);
    return m ? m[1] : "";
  }

  const THIS_YEAR = new Date().getFullYear();
  /* p634 (Irwin): which POs. "y:2026" = POs made in 2026 only; "c:2026" = complete: 2026 POs + older POs still open
     (Outstanding left in Ecost); "all" = every year. */
  function scopeFrom(text) {
    const t = String(text || "");
    if (/\ball years\b|\bevery(?:thing| year)\b|\bfrom the beginning\b/i.test(t)) return "all";
    const rg = t.match(/\b(20\d\d)\s*(?:to|-|until|till|up to|through)\s*(20\d\d)\b/i); // p635: a year range, e.g. 2023 to 2026
    if (rg) { const a = Math.min(+rg[1], +rg[2]), b = Math.max(+rg[1], +rg[2]); return "r:" + a + "-" + b; }
    const ym = t.match(/\b(20\d\d)\b/); const y = ym ? ym[1] : "";
    if (/\b(complete|active|open|older|still|previous)\b/i.test(t)) return "c:" + (y || THIS_YEAR);
    return y ? "y:" + y : "";
  }
  function yearOf(d) {
    const s = String(d || "").trim(); let m;
    if ((m = s.match(/(\d{4})\s*$/))) return +m[1];
    if ((m = s.match(/[-/](\d{2})\s*$/))) return 2000 + +m[1];
    return 0;
  }
  function scopeText(sc) {
    if (sc === "all") return "All POs (all years)";
    const [k, y] = sc.split(":");
    if (k === "r") return "POs made in " + y.replace("-", " to ");
    return k === "c" ? "POs made in " + y + " + older POs still open" : "POs made in " + y + " only";
  }

  const SCOPE_CHOICES = [{ label: "POs made in " + THIS_YEAR, value: "y:" + THIS_YEAR }, { label: THIS_YEAR + " + older POs still open", value: "c:" + THIS_YEAR }, { label: (THIS_YEAR - 3) + " to " + THIS_YEAR, value: "r:" + (THIS_YEAR - 3) + "-" + THIS_YEAR }, { label: "All years", value: "all" }];
  window.IbaCC = { ACTS, siteFrom, scopeFrom, yearOf, scopeText, SCOPE_CHOICES, THIS_YEAR }; // p644: shared with report-balance.js

  IbaReports.add({
    id: "committed",
    need: "reports-committed",
    icon: "CC",
    name: "Committed cost by site",
    desc: "One site: PO total, delivered, committed per activity",
    keywords: ["committed", "commitment", "committed cost", "total committed", "delivered", "po vs delivery", "monthly", "cost report"],
    inputs: [{ key: "site", label: "a site", ask: "Which site? Type the site number, e.g. 177.", hint: "One report is one site. Type e.g. 177.",
      extract: siteFrom },
      { key: "scope", label: "which POs", ask: "Which POs?", hint: "Pick one below, or type e.g. 2026, 2023 to 2026 or complete 2026.", extract: scopeFrom,
        choices: SCOPE_CHOICES }],

    async build(x, args) {
      const [ec, pv, siteT] = await Promise.all(["Ecost", "POVALUE2", "Site"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      const want = String(args.site || "").toUpperCase(); // p632 (Irwin): one report = one site
      if (!want) return { error: "Type a site number, e.g. 177." };
      const S = {}; // site -> { acts: {name: [po, del]}, other: [po, count] }
      const site = (k) => (S[k] = S[k] || { acts: {}, cls: {}, other: [0, 0] });
      // p652 (Irwin): per activity, a breakdown by Class Description (e.g. Consumables) for page 2
      const addCls = (k, a, c, amt, del) => { const C = site(k).cls; C[a] = C[a] || {}; const v = C[a][c] = C[a][c] || [0, 0]; v[0] += amt; v[1] += del; };
      const seen = new Set();
      const sc = String(args.scope || "all"), kind = sc.split(":")[0];
      const yr = String(sc.split(":")[1] || ""), Y = +yr.split("-")[0] || 0, Y2 = +(yr.split("-")[1] || Y);
      const inYears = (y) => y >= Y && y <= Y2; // one year (Y = Y2) or a range (p635)
      // pass 1: each PO of this site -> its year (Order Date) and what is still open (Outstanding)
      // p634 (Irwin): the PO date comes from POVALUE2 (the correct PO date); Ecost's Order Date only when the PO is not there
      const PVY = {}, PVO = {}; if (pv) pv.rows.forEach((r) => { const po = pv.get(r, "PO"), y = yearOf(pv.get(r, "Order Date")); if (y) PVY[po] = y; PVO[po] = /^(true|yes|1)$/i.test(pv.get(r, "Open")); });
      const POY = {}, POO = {};
      ec.rows.forEach((r) => {
        if (ec.get(r, "Project #").toUpperCase() !== want) return;
        const po = ec.get(r, "PO #");
        if (!POY[po]) POY[po] = PVY[po] || yearOf(ec.get(r, "Order Date"));
        POO[po] = (POO[po] || 0) + x.num(ec.get(r, "Outstanding"));
      });
      const older = { n: 0, amt: 0, del: 0 };
      const PER = {}; // p639: counted PO -> [PO amount, delivered, supplier] for the closed-with-balance check list
      // p637 (Irwin): "still open" = POVALUE2 Open TRUE (FALSE = closed); a PO not in POVALUE2 = Outstanding left in Ecost
      const takePo = (po, y, open) => kind === "all" || inYears(y) || (kind === "c" && y && y < Y && (po in PVO ? PVO[po] : open > 0.01));
      const OK = {}; Object.keys(POY).forEach((po) => { OK[po] = takePo(po, POY[po], POO[po]); if (OK[po] && kind === "c" && POY[po] < Y) older.n++; });
      ec.rows.forEach((r) => {
        const s = ec.get(r, "Project #").toUpperCase(), po = ec.get(r, "PO #");
        seen.add(po); // p643: a PO with Ecost lines on ANY site is never added again from POVALUE2 (60401: POVALUE2 176, Ecost 173)
        if (want !== "all" && s !== want) return;
        if (!OK[po]) return;
        const pp = PER[po] = PER[po] || [0, 0, ec.get(r, "Name")];
        pp[0] += x.num(ec.get(r, "Line Amount")); pp[1] += x.num(ec.get(r, "Delivered Amount"));
        if (kind === "c" && POY[po] < Y) { older.amt += x.num(ec.get(r, "Line Amount")); older.del += x.num(ec.get(r, "Delivered Amount")); }
        let a = ec.get(r, "Activity Name") || "No activity";
        const hit = ACTS.find((n) => n.toLowerCase() === a.toLowerCase()); if (hit) a = hit;
        const o = site(s).acts; o[a] = o[a] || [0, 0];
        o[a][0] += x.num(ec.get(r, "Line Amount")); o[a][1] += x.num(ec.get(r, "Delivered Amount"));
        addCls(s, a, ec.get(r, "Class Description") || "No class", x.num(ec.get(r, "Line Amount")), x.num(ec.get(r, "Delivered Amount")));
      });
      /* p642 (Irwin): a PO with no Ecost lines goes under an activity like any other PO (nothing delivered = all still
         committed). Its activity = the supplier's usual activity on this site in Ecost, else anywhere, else "No activity". */
      const SUP = {}, SUPA = {}, SUPC = {};
      ec.rows.forEach((r) => {
        const a = ec.get(r, "Activity Name"); if (!a) return; const sid = ec.get(r, "Supplier ID");
        const cl = ec.get(r, "Class Description"); if (cl) { const kc = sid + "|" + a.toLowerCase(); (SUPC[kc] = SUPC[kc] || {})[cl] = (SUPC[kc][cl] || 0) + 1; }
        const k = ec.get(r, "Project #").toUpperCase() + "|" + sid;
        (SUP[k] = SUP[k] || {})[a] = (SUP[k][a] || 0) + 1; (SUPA[sid] = SUPA[sid] || {})[a] = (SUPA[sid][a] || 0) + 1;
      });
      const top = (o) => { if (!o) return ""; return Object.keys(o).sort((a, b) => o[b] - o[a])[0] || ""; };
      const actOf = (s, sid) => { let a = top(SUP[s + "|" + sid]) || top(SUPA[sid]) || "No activity"; const hit = ACTS.find((n) => n.toLowerCase() === a.toLowerCase()); return hit || a; };
      if (pv) pv.rows.forEach((r) => {
        const po = pv.get(r, "PO"); if (seen.has(po)) return;
        const s = pv.get(r, "Project ID").toUpperCase(); if (want !== "all" && s !== want) return;
        const amt = x.num(pv.get(r, "Amount")); if (!amt) return;
        // p636 (Irwin): a PO with no Ecost lines counts only when POVALUE2 Open is TRUE; FALSE = closed / cancelled, left out
        if (!/^(true|yes|1)$/i.test(pv.get(r, "Open"))) return;
        if (kind !== "all" && !inYears(yearOf(pv.get(r, "Order Date")))) return; // no Ecost lines = no Outstanding: only the year's own POs
        const sid0 = pv.get(r, "Supplier ID"), A = site(s).acts, n = actOf(s, sid0); A[n] = A[n] || [0, 0]; A[n][0] += amt; // counted, nothing delivered
        addCls(s, n, top(SUPC[sid0 + "|" + n.toLowerCase()]) || "No class", amt, 0); // supplier's usual class for that activity
      });
      const keys = Object.keys(S).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!keys.length) return { error: "Site " + want + " has no " + scopeText(sc).replace(/^POs/, "POs") + " in Ecost.csv or POVALUE2.csv." };

      const sName = (k) => { const r = siteT && siteT.find("Warehouse", k); return r ? siteT.get(r, "Description") : ""; };
      const m = x.money, pct = (d, p) => p ? Math.round(d / p * 100) + "%" : "";
      const csv = [["Site", "Site name", "Activity", "PO amount", "Delivered", "Committed (balance)", "% delivered"]];
      const G = [0, 0, 0];
      let body = "";
      keys.forEach((k) => {
        const s = S[k], T = [0, 0];
        const names = ACTS.concat(Object.keys(s.acts).filter((n) => !ACTS.includes(n)));
        body += "<tr class=\"cc-site\"><td colspan=\"5\">Site " + x.esc(k) + (sName(k) ? " · " + x.esc(sName(k)) : "") + "</td></tr>";
        names.forEach((n) => {
          const v = s.acts[n] || [0, 0]; if (!ACTS.includes(n) && !v[0]) return;
          T[0] += v[0]; T[1] += v[1];
          const run = x.esc(JSON.stringify({ id: "balance", args: { site: k, act: n, scope: sc } })); // p644: click = its POs
          body += "<tr class=\"cc-go\" data-run=\"" + run + "\" title=\"Show the POs of " + x.esc(n) + "\"><td>" + x.esc(n) + " <span class=\"cc-arrow\">›</span></td><td class=\"r\">" + m(v[0]) + "</td><td class=\"r\">" + m(v[1]) + "</td><td class=\"r\">" + m(v[0] - v[1]) + "</td><td class=\"r\">" + pct(v[1], v[0]) + "</td></tr>";
          csv.push([k, sName(k), n, v[0].toFixed(2), v[1].toFixed(2), (v[0] - v[1]).toFixed(2), pct(v[1], v[0])]);
        });
        body += "<tr class=\"cc-tot\"><td>Total site " + x.esc(k) + "</td><td class=\"r\">" + m(T[0]) + "</td><td class=\"r\">" + m(T[1]) + "</td><td class=\"r\">" + m(T[0] - T[1]) + "</td><td class=\"r\">" + pct(T[1], T[0]) + "</td></tr>";
        csv.push([k, sName(k), "Total", T[0].toFixed(2), T[1].toFixed(2), (T[0] - T[1]).toFixed(2), pct(T[1], T[0])]);
        if (older.n) {
          body += "<tr class=\"cc-oth\"><td>of which older POs still open (" + older.n + ")</td><td class=\"r\">" + m(older.amt) + "</td><td class=\"r\">" + m(older.del) + "</td><td class=\"r\">" + m(older.amt - older.del) + "</td><td class=\"r\">" + pct(older.del, older.amt) + "</td></tr>";
          csv.push([k, sName(k), "of which older POs still open (" + older.n + ")", older.amt.toFixed(2), older.del.toFixed(2), (older.amt - older.del).toFixed(2), pct(older.del, older.amt)]);
        }
        G[0] += T[0]; G[1] += T[1];
      });
      /* p639 (Irwin): a closed PO (POVALUE2 Open FALSE) should have no balance. Its balance stays counted in Committed
         (like a balance sheet, until it is cleared) and the PO is listed below to be checked. */
      const shut = Object.keys(PER).filter((po) => PVO[po] === false && PER[po][0] - PER[po][1] > 0.01)
        .sort((a, b) => (PER[b][0] - PER[b][1]) - (PER[a][0] - PER[a][1]));
      let check = "";
      if (shut.length) {
        const C = [0, 0];
        check = "<h3 class=\"cc-chk-h\">Closed POs with balance - check (" + shut.length + ")</h3><p class=\"cc-note\">Open = FALSE in POVALUE2 but Ecost still shows a balance. Counted in Committed above until checked.</p>" +
          "<table class=\"cc-t cc-chk\"><thead><tr><th>PO</th><th>Supplier</th><th>PO amount</th><th>Delivered</th><th>Balance</th></tr></thead><tbody>";
        csv.push([]); csv.push(["Closed POs with balance - check", "", "PO", "PO amount", "Delivered", "Balance", "Supplier"]);
        shut.forEach((po) => {
          const v = PER[po]; C[0] += v[0]; C[1] += v[1];
          check += "<tr><td>" + x.esc(po) + "</td><td>" + x.esc(v[2]) + "</td><td class=\"r\">" + m(v[0]) + "</td><td class=\"r\">" + m(v[1]) + "</td><td class=\"r\">" + m(v[0] - v[1]) + "</td></tr>";
          csv.push([want, sName(want), po, v[0].toFixed(2), v[1].toFixed(2), (v[0] - v[1]).toFixed(2), v[2]]);
        });
        check += "<tr class=\"cc-tot\"><td colspan=\"2\">Total to check</td><td class=\"r\">" + m(C[0]) + "</td><td class=\"r\">" + m(C[1]) + "</td><td class=\"r\">" + m(C[0] - C[1]) + "</td></tr></tbody></table>";
      }
      const csvCls = [["Site", "Site name", "Activity", "Class Description", "PO amount", "Delivered", "Committed (balance)", "% delivered"]];
      /* p652: page 2 = each activity with its Class Description sub-entries (same totals as page 1) */
      /* p654 (Irwin): one block per activity - heading bar, its classes, subtotal, space before the next */
      let clsBody = "";
      const bar = (d, t) => { const v = t ? Math.max(0, Math.min(100, d / t * 100)) : 0; return "<span class=\"cb-bar\"><i style=\"width:" + v.toFixed(0) + "%\"></i></span>" + pct(d, t); };
      const cRow = (cls, a, v) => "<tr class=\"" + cls + "\"><td>" + a + "</td><td class=\"r\">" + m(v[0]) + "</td><td class=\"r\">" + m(v[1]) + "</td><td class=\"r cb-com\">" + m(v[0] - v[1]) + "</td><td class=\"r\">" + bar(v[1], v[0]) + "</td></tr>";
      const cHead = "<thead><tr><th>Class Description</th><th>PO amount</th><th>Delivered</th><th>Committed (balance)</th><th>% delivered</th></tr></thead>";
      keys.forEach((k) => {
        const s = S[k];
        const names = ACTS.concat(Object.keys(s.acts).filter((n) => !ACTS.includes(n)));
        names.forEach((n, i) => {
          const v = s.acts[n]; if (!v || (!v[0] && !v[1])) return;
          const C = s.cls[n] || {};
          const list = Object.keys(C).sort((a, b) => (C[b][0] - C[b][1]) - (C[a][0] - C[a][1]));
          let rows = "";
          list.forEach((c) => {
            const w = C[c];
            rows += cRow("cb-row", x.esc(c), w);
            csvCls.push([k, sName(k), n, c, w[0].toFixed(2), w[1].toFixed(2), (w[0] - w[1]).toFixed(2), pct(w[1], w[0])]);
          });
          clsBody += "<section class=\"cb-blk\"><div class=\"cb-h\"><span class=\"cb-n\">" + (ACTS.indexOf(n) + 1 || "") + "</span><b>" + x.esc(n) + "</b><span class=\"cb-meta\">" + list.length + " class" + (list.length === 1 ? "" : "es") + "</span><span class=\"cb-hc\">Committed <b>" + m(v[0] - v[1]) + "</b></span></div>" +
            "<table class=\"cc-t cb-t\">" + cHead + "<tbody>" + rows + cRow("cb-sub", "Total " + x.esc(n), v) + "</tbody></table></section>";
        });
      });
      let sumRows = "";
      keys.forEach((k) => { const s = S[k]; ACTS.concat(Object.keys(s.acts).filter((n) => !ACTS.includes(n))).forEach((n) => { const v = s.acts[n]; if (v && (v[0] || v[1])) sumRows += cRow("cb-row", x.esc(n), v); }); });
      clsBody += "<section class=\"cb-blk cb-sumblk\"><div class=\"cb-h cb-h2\"><b>Summary by activity</b></div><table class=\"cc-t cb-t\"><thead><tr><th>Activity</th><th>PO amount</th><th>Delivered</th><th>Committed (balance)</th><th>% delivered</th></tr></thead><tbody>" + sumRows + cRow("cb-grand", "Total site " + x.esc(want), G) + "</tbody></table></section>";
      const one = keys.length === 1;
      if (!one) {
        body += "<tr class=\"cc-grand\"><td>Grand total (" + keys.length + " sites)</td><td class=\"r\">" + m(G[0]) + "</td><td class=\"r\">" + m(G[1]) + "</td><td class=\"r\">" + m(G[0] - G[1]) + "</td><td class=\"r\">" + pct(G[1], G[0]) + "</td></tr>";
        csv.push(["All", "", "Grand total", G[0].toFixed(2), G[1].toFixed(2), (G[0] - G[1]).toFixed(2), pct(G[1], G[0])]);
      }
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const title = "Committed cost - site " + want + (kind === "all" ? "" : " - " + (kind === "c" ? "complete " : "") + (Y2 !== Y ? Y + " to " + Y2 : Y));
      const html = "<div class=\"cc-page\"><div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>Committed Cost Report</h2>" +
        "<div class=\"cc-sub\">" + (want === "all" ? "All sites" : "Site " + x.esc(want) + (sName(want) ? " · " + x.esc(sName(want)) : "")) + " · " + x.esc(scopeText(sc)) + " · Epicor data as of " + x.esc(asOf) + " · QAR</div></div></div>" +
        "<table class=\"cc-t\"><thead><tr><th>Activity</th><th>PO amount</th><th>Delivered</th><th>Committed (balance)</th><th>% delivered</th></tr></thead><tbody>" + body + "</tbody></table><p class=\"cc-hint\">Click an activity to see its POs.</p>" + check +
        "<p class=\"cc-note\">PO amount and Delivered from Ecost (PO lines by Activity Name). Committed = PO amount - Delivered. Year = PO date in POVALUE2; still open = Open TRUE in POVALUE2. A PO with no Ecost lines yet counts (nothing delivered, all committed) only when POVALUE2 says Open TRUE, under the supplier's usual activity; others are closed or cancelled.</p></div>" +
        "<div class=\"cc-page pb-break\"><div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>Committed Cost by Class</h2>" +
        "<div class=\"cc-sub\">" + (want === "all" ? "All sites" : "Site " + x.esc(want) + (sName(want) ? " · " + x.esc(sName(want)) : "")) + " · " + x.esc(scopeText(sc)) + " · Epicor data as of " + x.esc(asOf) + " · QAR</div></div></div>" +
        clsBody +
        "<p class=\"cc-note\">Each activity with its Class Description lines, biggest committed first; the activity total matches page 1. Class from Ecost; an open PO with no Ecost lines yet uses the supplier's usual class for that activity.</p></div>";
      const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      return { title, html, csv: { name: title.replace(/[\\/:*?"<>|]/g, " ") + ".csv", text: "\ufeff" + csv.concat([[]], csvCls).map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: PO QAR " + m(G[0]) + ", delivered " + m(G[1]) + ", committed " + m(G[0] - G[1]) + "." + (shut.length ? " " + shut.length + " closed PO" + (shut.length > 1 ? "s still show" : " still shows") + " a balance: listed at the bottom to check." : "") };
    },
  });
})();
