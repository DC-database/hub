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

  IbaReports.add({
    id: "committed",
    need: "reports-committed",
    icon: "CC",
    name: "Committed cost by site",
    desc: "One site: PO total, delivered, committed per activity",
    keywords: ["committed", "commitment", "committed cost", "total committed", "balance", "delivered", "po vs delivery", "monthly", "cost report"],
    inputs: [{ key: "site", label: "a site", ask: "Which site? Type the site number, e.g. 177.", hint: "One report is one site. Type e.g. 177.",
      extract: siteFrom }],

    async build(x, args) {
      const [ec, pv, siteT] = await Promise.all(["Ecost", "POVALUE2", "Site"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      const want = String(args.site || "").toUpperCase(); // p632 (Irwin): one report = one site
      if (!want) return { error: "Type a site number, e.g. 177." };
      const S = {}; // site -> { acts: {name: [po, del]}, other: [po, count] }
      const site = (k) => (S[k] = S[k] || { acts: {}, other: [0, 0] });
      const seen = new Set();
      ec.rows.forEach((r) => {
        const s = ec.get(r, "Project #").toUpperCase(); if (want !== "all" && s !== want) return;
        seen.add(ec.get(r, "PO #"));
        let a = ec.get(r, "Activity Name") || "No activity";
        const hit = ACTS.find((n) => n.toLowerCase() === a.toLowerCase()); if (hit) a = hit;
        const o = site(s).acts; o[a] = o[a] || [0, 0];
        o[a][0] += x.num(ec.get(r, "Line Amount")); o[a][1] += x.num(ec.get(r, "Delivered Amount"));
      });
      if (pv) pv.rows.forEach((r) => {
        const po = pv.get(r, "PO"); if (seen.has(po)) return;
        const s = pv.get(r, "Project ID").toUpperCase(); if (want !== "all" && s !== want) return;
        const amt = x.num(pv.get(r, "Amount")); if (!amt) return;
        const o = site(s).other; o[0] += amt; o[1]++;
      });
      const keys = Object.keys(S).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!keys.length) return { error: want === "all" ? "No PO lines in Ecost.csv." : "Site " + want + " has no POs in Ecost.csv or POVALUE2.csv." };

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
          body += "<tr><td>" + x.esc(n) + "</td><td class=\"r\">" + m(v[0]) + "</td><td class=\"r\">" + m(v[1]) + "</td><td class=\"r\">" + m(v[0] - v[1]) + "</td><td class=\"r\">" + pct(v[1], v[0]) + "</td></tr>";
          csv.push([k, sName(k), n, v[0].toFixed(2), v[1].toFixed(2), (v[0] - v[1]).toFixed(2), pct(v[1], v[0])]);
        });
        body += "<tr class=\"cc-tot\"><td>Total site " + x.esc(k) + "</td><td class=\"r\">" + m(T[0]) + "</td><td class=\"r\">" + m(T[1]) + "</td><td class=\"r\">" + m(T[0] - T[1]) + "</td><td class=\"r\">" + pct(T[1], T[0]) + "</td></tr>";
        csv.push([k, sName(k), "Total", T[0].toFixed(2), T[1].toFixed(2), (T[0] - T[1]).toFixed(2), pct(T[1], T[0])]);
        if (s.other[0]) {
          body += "<tr class=\"cc-oth\"><td>POs not in Ecost (" + s.other[1] + "), not counted</td><td class=\"r\">" + m(s.other[0]) + "</td><td class=\"r\">-</td><td class=\"r\">-</td><td></td></tr>";
          csv.push([k, sName(k), "POs not in Ecost (not counted)", s.other[0].toFixed(2), "", "", ""]);
        }
        G[0] += T[0]; G[1] += T[1];
      });
      const one = keys.length === 1;
      if (!one) {
        body += "<tr class=\"cc-grand\"><td>Grand total (" + keys.length + " sites)</td><td class=\"r\">" + m(G[0]) + "</td><td class=\"r\">" + m(G[1]) + "</td><td class=\"r\">" + m(G[0] - G[1]) + "</td><td class=\"r\">" + pct(G[1], G[0]) + "</td></tr>";
        csv.push(["All", "", "Grand total", G[0].toFixed(2), G[1].toFixed(2), (G[0] - G[1]).toFixed(2), pct(G[1], G[0])]);
      }
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const title = "Committed cost" + (want === "all" ? " - all sites" : " - site " + want);
      const html = "<div class=\"cc-page\"><div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>Committed Cost Report</h2>" +
        "<div class=\"cc-sub\">" + (want === "all" ? "All sites" : "Site " + x.esc(want) + (sName(want) ? " · " + x.esc(sName(want)) : "")) + " · Epicor data as of " + x.esc(asOf) + " · QAR</div></div></div>" +
        "<table class=\"cc-t\"><thead><tr><th>Activity</th><th>PO amount</th><th>Delivered</th><th>Committed (balance)</th><th>% delivered</th></tr></thead><tbody>" + body + "</tbody></table>" +
        "<p class=\"cc-note\">PO amount and Delivered from Ecost (PO lines by Activity Name). Committed = PO amount - Delivered. POs with no Ecost lines are listed but not counted.</p></div>";
      const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      return { title, html, csv: { name: title.replace(/[\\/:*?"<>|]/g, " ") + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: PO QAR " + m(G[0]) + ", delivered " + m(G[1]) + ", committed " + m(G[0] - G[1]) + "." };
    },
  });
})();
