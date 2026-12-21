/* Report: Committed POs by activity (Irwin, p641 "PO balance list", p644 by activity + Which POs).
 * One site: every PO that still has a balance (PO amount - delivered), optionally only one activity, with the same
 * PO choice as Committed cost (year / complete / range / all), so its total matches that activity's Committed figure.
 * Same rules as report-committed.js: Ecost lines decide site + activity; POVALUE2 date = PO year; POVALUE2 POs without
 * Ecost lines only when Open TRUE, under the supplier's usual activity. Needs report-committed.js (window.IbaCC).
 */
(function () {
  "use strict";
  const CC = window.IbaCC;
  const isTrue = (v) => /^(true|yes|1)$/i.test(String(v || "").trim());
  function actFrom(text) {
    const t = String(text || "");
    if (/\ball\s+activit/i.test(t)) return "all";
    const hit = CC.ACTS.find((a) => new RegExp("\\b" + a.slice(0, 5), "i").test(t)) || (/\bprelim/i.test(t) ? "Preliminaries" : "");
    return hit || "";
  }

  IbaReports.add({
    id: "balance",
    need: "reports-balance",
    icon: "PA",
    name: "Committed POs by activity",
    desc: "One site: the POs behind each committed amount",
    keywords: ["po balance", "balance", "balances", "with balance", "po with balance", "close site", "close the site", "closing", "close project",
      "open po list", "outstanding", "committed po", "committed pos", "by activity", "po list"],
    inputs: [
      { key: "site", label: "a site", ask: "Which site? Type the site number, e.g. 176.", hint: "One list is one site. Type e.g. 176.", extract: CC.siteFrom },
      { key: "act", label: "an activity", ask: "Which activity?", hint: "Pick one below.", extract: actFrom,
        choices: CC.ACTS.map((a) => ({ label: a, value: a })).concat([{ label: "All activities", value: "all" }]) },
      { key: "scope", label: "which POs", ask: "Which POs?", hint: "Pick one below, or type e.g. 2026 or all years.", extract: CC.scopeFrom, choices: CC.SCOPE_CHOICES }],

    async build(x, args) {
      const [ec, pv, siteT] = await Promise.all(["Ecost", "POVALUE2", "Site"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      const want = String(args.site || "").toUpperCase();
      if (!want) return { error: "Type a site number, e.g. 176." };
      const actW = args.act && args.act !== "all" ? args.act : "";
      const sc = String(args.scope || "all"), kind = sc.split(":")[0];
      const yr = String(sc.split(":")[1] || ""), Y = +yr.split("-")[0] || 0, Y2 = +(yr.split("-")[1] || Y);
      const inYears = (y) => y >= Y && y <= Y2;
      const PV = {}, PVY = {}, PVO = {};
      if (pv) pv.rows.forEach((r) => { const po = pv.get(r, "PO"), y = CC.yearOf(pv.get(r, "Order Date")); PV[po] = r; if (y) PVY[po] = y; PVO[po] = isTrue(pv.get(r, "Open")); });
      const POY = {}, POO = {}, inEc = new Set();
      ec.rows.forEach((r) => {
        const po = ec.get(r, "PO #"); inEc.add(po);
        if (ec.get(r, "Project #").toUpperCase() !== want) return;
        if (!POY[po]) POY[po] = PVY[po] || CC.yearOf(ec.get(r, "Order Date"));
        POO[po] = (POO[po] || 0) + x.num(ec.get(r, "Outstanding"));
      });
      const takePo = (po, y, open) => kind === "all" || inYears(y) || (kind === "c" && y && y < Y && (po in PVO ? PVO[po] : open > 0.01));
      const normAct = (a) => { a = a || "No activity"; return CC.ACTS.find((n) => n.toLowerCase() === a.toLowerCase()) || a; };
      const P = {}; // po -> {amt, del, sup, date, acts:Set}
      const add = (po, a, amt, del, sup, date, noEc) => {
        if (actW && a !== actW) return;
        const o = P[po] = P[po] || { amt: 0, del: 0, sup, date, acts: new Set(), noEc };
        o.amt += amt; o.del += del; o.acts.add(a);
      };
      ec.rows.forEach((r) => {
        if (ec.get(r, "Project #").toUpperCase() !== want) return;
        const po = ec.get(r, "PO #"); if (!takePo(po, POY[po], POO[po])) return;
        add(po, normAct(ec.get(r, "Activity Name")), x.num(ec.get(r, "Line Amount")), x.num(ec.get(r, "Delivered Amount")), ec.get(r, "Name"), ec.get(r, "Order Date"));
      });
      const SUP = {}, SUPA = {};
      ec.rows.forEach((r) => {
        const a = ec.get(r, "Activity Name"); if (!a) return; const sid = ec.get(r, "Supplier ID");
        const k = ec.get(r, "Project #").toUpperCase() + "|" + sid;
        (SUP[k] = SUP[k] || {})[a] = (SUP[k][a] || 0) + 1; (SUPA[sid] = SUPA[sid] || {})[a] = (SUPA[sid][a] || 0) + 1;
      });
      const top = (o) => (o ? Object.keys(o).sort((a, b) => o[b] - o[a])[0] || "" : "");
      if (pv) pv.rows.forEach((r) => { // POVALUE2 POs with no Ecost lines on any site: only Open TRUE (FALSE = closed / cancelled)
        const po = pv.get(r, "PO"); if (inEc.has(po)) return;
        if (pv.get(r, "Project ID").toUpperCase() !== want || !isTrue(pv.get(r, "Open"))) return;
        const amt = x.num(pv.get(r, "Amount")); if (!amt) return;
        if (kind !== "all" && !inYears(CC.yearOf(pv.get(r, "Order Date")))) return;
        const sid = pv.get(r, "Supplier ID");
        add(po, normAct(top(SUP[want + "|" + sid]) || top(SUPA[sid])), amt, 0, pv.get(r, "Supplier Name"), pv.get(r, "Order Date"), true);
      });
      const sName = (k) => { const r = siteT && siteT.find("Warehouse", k); return r ? siteT.get(r, "Description") : ""; };
      const what = (actW || "all activities") + ", " + CC.scopeText(sc);
      if (!Object.keys(P).length) return { error: "Site " + want + " has no POs for " + what + "." };
      const list = Object.keys(P).filter((po) => Math.abs(P[po].amt - P[po].del) > 0.01)
        .sort((a, b) => (P[b].amt - P[b].del) - (P[a].amt - P[a].del));
      if (!list.length) return { error: "Site " + want + " (" + what + "): no PO has a balance left. Everything is delivered." };

      const m = x.money, T = [0, 0];
      const openTxt = (po) => (PV[po] ? (PVO[po] ? "Open" : "Closed") : "?");
      let nOpen = 0, nShut = 0;
      /* p648 (Irwin): two groups - POs with no delivery yet, then POs already (partly) delivered - each with a subtotal */
      const GROUPS = [{ name: "No delivery yet", pos: list.filter((po) => Math.abs(P[po].del) <= 0.01) },
        { name: "Partly delivered", pos: list.filter((po) => Math.abs(P[po].del) > 0.01) }];
      const csv = [["Site", "Group", "PO", "PO date", "Supplier", "Open in Epicor", "Activity", "PO amount", "Delivered", "Balance", "Note"]];
      const tot = (cls, label, a, d) => "<tr class=\"" + cls + "\"><td colspan=\"6\">" + x.esc(label) + "</td><td class=\"r\">" + m(a) + "</td><td class=\"r\">" + m(d) + "</td><td class=\"r\">" + m(a - d) + "</td><td></td></tr>";
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const title = "Committed POs - site " + want + (actW ? " - " + actW : "") + (kind === "all" ? "" : " - " + (kind === "c" ? "complete " : "") + (Y2 !== Y ? Y + " to " + Y2 : Y));
      const sub = "Site " + x.esc(want) + (sName(want) ? " · " + x.esc(sName(want)) : "") + " · " + x.esc(actW || "All activities") + " · " + x.esc(CC.scopeText(sc)) + " · Epicor data as of " + x.esc(asOf) + " · QAR";
      const head = "<thead><tr><th>#</th><th>PO</th><th>PO date</th><th>Supplier</th><th>Epicor</th><th>Activity</th><th>PO amount</th><th>Delivered</th><th>Balance</th><th>Note</th></tr></thead>";
      /* p649 (Irwin): each group on its own page (own heading + total), so it is clear which is which */
      const pages = [];
      GROUPS.forEach((g) => {
        g.amt = 0; g.del = 0;
        if (!g.pos.length) return;
        let rows = "";
        g.pos.forEach((po, i) => {
          const o = P[po], bal = o.amt - o.del, ot = openTxt(po), date = PV[po] ? pv.get(PV[po], "Order Date") : o.date;
          if (ot === "Closed") nShut++; else nOpen++;
          g.amt += o.amt; g.del += o.del;
          const note = o.noEc ? "No Ecost lines yet" : (ot === "Closed" && bal > 0.01 ? "Closed with balance" : (bal < 0 ? "Delivered more than PO" : ""));
          rows += "<tr" + (ot === "Closed" ? " class=\"pb-shut\"" : "") + "><td class=\"r\">" + (i + 1) + "</td><td>" + x.esc(po) + "</td><td>" + x.esc(x.niceDate(date)) +
            "</td><td>" + x.esc(o.sup) + "</td><td>" + ot + "</td><td>" + x.esc([...o.acts].join(", ")) + "</td><td class=\"r\">" + m(o.amt) + "</td><td class=\"r\">" + m(o.del) +
            "</td><td class=\"r\">" + m(bal) + "</td><td>" + x.esc(note) + "</td></tr>";
          csv.push([want, g.name, po, date, o.sup, ot, [...o.acts].join(", "), o.amt.toFixed(2), o.del.toFixed(2), bal.toFixed(2), note]);
        });
        rows += tot("cc-tot", "Total " + g.name.toLowerCase() + " (" + g.pos.length + " PO" + (g.pos.length > 1 ? "s" : "") + ")", g.amt, g.del);
        csv.push([want, g.name, "Total", "", "", "", "", g.amt.toFixed(2), g.del.toFixed(2), (g.amt - g.del).toFixed(2), ""]);
        T[0] += g.amt; T[1] += g.del;
        pages.push({ g, rows });
      });
      csv.push([want, "Both groups", "Total " + list.length + " POs", "", "", "", "", T[0].toFixed(2), T[1].toFixed(2), (T[0] - T[1]).toFixed(2), ""]);
      const html = pages.map((pg, i) => "<div class=\"cc-page pb-page" + (i ? " pb-break" : "") + "\"><div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>Committed POs" + (actW ? " - " + x.esc(actW) : "") + "</h2>" +
        "<div class=\"pb-grp\">" + x.esc(pg.g.name) + "</div><div class=\"cc-sub\">" + sub + "</div></div></div>" +
        "<table class=\"cc-t pb-t\">" + head + "<tbody>" + pg.rows + "</tbody></table>" +
        (i === pages.length - 1 && pages.length > 1 ? "<table class=\"cc-t pb-sum\"><tbody>" + pages.map((q) => tot("", "Total " + q.g.name.toLowerCase() + " (" + q.g.pos.length + ")", q.g.amt, q.g.del)).join("") + tot("cc-tot", "Total committed (" + list.length + " POs)", T[0], T[1]) + "</tbody></table>" : "") +
        "<p class=\"cc-note\">" + (pg.g.name === "No delivery yet" ? "Nothing delivered yet on these POs: the full PO amount is still committed." : "Part of these POs is delivered: Balance = PO amount - Delivered (Ecost).") +
        " Biggest balance first. Epicor = Open column in POVALUE2 (Closed = Open FALSE). A PO with no Ecost lines is listed only when Open TRUE, under the supplier's usual activity.</p></div>").join("");
      const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      return { title, html, csv: { name: title + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: " + list.length + " POs, committed QAR " + m(T[0] - T[1]) + ". No delivery yet: " + GROUPS[0].pos.length + " (QAR " + m((GROUPS[0].amt || 0) - (GROUPS[0].del || 0)) + "), partly delivered: " + GROUPS[1].pos.length + " (QAR " + m((GROUPS[1].amt || 0) - (GROUPS[1].del || 0)) + ")." };
    },
  });
})();
