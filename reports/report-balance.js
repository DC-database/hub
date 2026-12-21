/* Report: PO balance list by site (Irwin, p641). For a site that should be closed: every PO that still has a balance
 * (PO amount - delivered) so it can be checked against delivery notes and invoices. Ecost lines per PO (Open TRUE or
 * FALSE), plus POVALUE2 POs with no Ecost lines that are still Open TRUE (nothing delivered).
 */
(function () {
  "use strict";
  const isTrue = (v) => /^(true|yes|1)$/i.test(String(v || "").trim());
  function siteFrom(text) {
    const t = String(text || "");
    let m = t.match(/\bsite\s*(?:no\.?|#)?\s*([A-Za-z0-9]{1,6})\b/i);
    if (m) return m[1].toUpperCase();
    m = t.match(/^\s*([A-Za-z]?\d{1,4}|[A-Za-z]{1,3}\d?)\s*$/);
    if (m) return m[1].toUpperCase();
    m = t.match(/\b(\d{3})\b/);
    return m ? m[1] : "";
  }

  IbaReports.add({
    id: "balance",
    need: "reports-balance",
    icon: "PB",
    name: "PO balance list",
    desc: "One site: every PO with a balance left, to close the site",
    keywords: ["po balance", "balance", "balances", "with balance", "po with balance", "close site", "close the site", "closing", "close project", "open po list", "outstanding"],
    inputs: [{ key: "site", label: "a site", ask: "Which site? Type the site number, e.g. 176.", hint: "One list is one site. Type e.g. 176.", extract: siteFrom }],

    async build(x, args) {
      const [ec, pv, siteT] = await Promise.all(["Ecost", "POVALUE2", "Site"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      const want = String(args.site || "").toUpperCase();
      if (!want) return { error: "Type a site number, e.g. 176." };
      const PV = {}; if (pv) pv.rows.forEach((r) => { PV[pv.get(r, "PO")] = r; });
      const P = {}, inEc = new Set(); // po -> {amt, del, sup, date, acts:Set}; inEc = POs with Ecost lines on any site
      ec.rows.forEach((r) => {
        const po = ec.get(r, "PO #"); inEc.add(po);
        if (ec.get(r, "Project #").toUpperCase() !== want) return;
        const o = P[po] = P[po] || { amt: 0, del: 0, sup: ec.get(r, "Name"), date: ec.get(r, "Order Date"), acts: new Set() };
        o.amt += x.num(ec.get(r, "Line Amount")); o.del += x.num(ec.get(r, "Delivered Amount"));
        const a = ec.get(r, "Activity Name"); if (a) o.acts.add(a);
      });
      if (pv) pv.rows.forEach((r) => { // POVALUE2 POs with no Ecost lines: only Open TRUE (FALSE = closed / cancelled)
        const po = pv.get(r, "PO"); if (P[po] || inEc.has(po)) return; // p643: in Ecost under another site = counted there
        if (pv.get(r, "Project ID").toUpperCase() !== want || !isTrue(pv.get(r, "Open"))) return;
        const amt = x.num(pv.get(r, "Amount")); if (!amt) return;
        P[po] = { amt, del: 0, sup: pv.get(r, "Supplier Name"), date: pv.get(r, "Order Date"), acts: new Set(), noEc: true };
      });
      const list = Object.keys(P).filter((po) => P[po].amt - P[po].del > 0.01)
        .sort((a, b) => (P[b].amt - P[b].del) - (P[a].amt - P[a].del));
      const sName = (k) => { const r = siteT && siteT.find("Warehouse", k); return r ? siteT.get(r, "Description") : ""; };
      if (!Object.keys(P).length) return { error: "Site " + want + " has no POs in Ecost.csv or POVALUE2.csv." };
      if (!list.length) return { error: "Site " + want + ": no PO has a balance left. Every PO is fully delivered." };

      const m = x.money, T = [0, 0];
      const openTxt = (po) => { const r = PV[po]; if (!r) return "?"; return isTrue(pv.get(r, "Open")) ? "Open" : "Closed"; };
      const csv = [["Site", "PO", "PO date", "Supplier", "Open in Epicor", "Activity", "PO amount", "Delivered", "Balance", "Note"]];
      let body = "", nOpen = 0, nShut = 0;
      list.forEach((po, i) => {
        const o = P[po], bal = o.amt - o.del, ot = openTxt(po), date = PV[po] ? pv.get(PV[po], "Order Date") : o.date;
        if (ot === "Closed") nShut++; else nOpen++;
        T[0] += o.amt; T[1] += o.del;
        const note = o.noEc ? "Not in Ecost yet" : (ot === "Closed" ? "Closed with balance" : "");
        body += "<tr" + (ot === "Closed" ? " class=\"pb-shut\"" : "") + "><td class=\"r\">" + (i + 1) + "</td><td>" + x.esc(po) + "</td><td>" + x.esc(x.niceDate ? x.niceDate(date) : date) +
          "</td><td>" + x.esc(o.sup) + "</td><td>" + ot + "</td><td>" + x.esc([...o.acts].join(", ")) + "</td><td class=\"r\">" + m(o.amt) + "</td><td class=\"r\">" + m(o.del) +
          "</td><td class=\"r\">" + m(bal) + "</td><td>" + x.esc(note) + "</td></tr>";
        csv.push([want, po, date, o.sup, ot, [...o.acts].join(", "), o.amt.toFixed(2), o.del.toFixed(2), bal.toFixed(2), note]);
      });
      body += "<tr class=\"cc-tot\"><td colspan=\"6\">Total (" + list.length + " POs)</td><td class=\"r\">" + m(T[0]) + "</td><td class=\"r\">" + m(T[1]) + "</td><td class=\"r\">" + m(T[0] - T[1]) + "</td><td></td></tr>";
      csv.push([want, "Total", "", list.length + " POs", "", "", T[0].toFixed(2), T[1].toFixed(2), (T[0] - T[1]).toFixed(2), ""]);
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const title = "PO balance list - site " + want;
      const html = "<div class=\"cc-page pb-page\"><div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>PO Balance List</h2>" +
        "<div class=\"cc-sub\">Site " + x.esc(want) + (sName(want) ? " · " + x.esc(sName(want)) : "") + " · POs with a balance left · Epicor data as of " + x.esc(asOf) + " · QAR</div></div></div>" +
        "<table class=\"cc-t pb-t\"><thead><tr><th>#</th><th>PO</th><th>PO date</th><th>Supplier</th><th>Epicor</th><th>Activity</th><th>PO amount</th><th>Delivered</th><th>Balance</th><th>Note</th></tr></thead><tbody>" + body + "</tbody></table>" +
        "<p class=\"cc-note\">PO amount and Delivered from Ecost (all PO lines of this site). Balance = PO amount - Delivered, biggest first. Epicor = Open column in POVALUE2 (Closed = Open FALSE). POs not in Ecost are listed only when Open TRUE.</p></div>";
      const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      return { title, html, csv: { name: title + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: " + list.length + " POs with balance QAR " + m(T[0] - T[1]) + " (" + nOpen + " open, " + nShut + " closed in Epicor)." };
    },
  });
})();
