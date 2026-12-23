/* Report: Vehicle costs (p675, Irwin). Ecost lines whose Comment Text (or Description) names a vehicle:
 * "Veh.No. 32218", "Vehicle no -206713", "Vehicle# 655163", "Vh. 890149" (plate = 1 to 6 digits, any capitals)
 * (plates under 4 digits only when they are in Fleet.csv: "Vehicle No. 2", "Total Vehicle No. 6" are counts)
 * or a fleet no. like 9.905.01455. Fleet.csv (CSV folder) is the company list: Fleet No. + "Vh No.:<plate>-<what>"
 * + Location (HO Vehicle / Site Vehicle), so a line with either number lands on the same vehicle.
 * Numbers not in Fleet.csv are still shown, in their own section, so no cost is lost.
 */
(function () {
  "use strict";
  const CC = window.IbaCC;
  const VRE = /\b(?:veh(?:icle)?|vh)\s*(?:no\b|#|:|\.|-)[\s.:#\-]*(\d{1,6})(?!\d)/gi;
  const FRE = /(?<![\d.])(\d\.\d{3}\.\d{5})(?!\d)/g;
  const FLABEL = /fleet\s*(?:no\b|#)?[\s.:#\-]*(\d\.\d{3}\.\d{5})(?!\d)/gi;

  function vehFrom(text) {
    const t = String(text || "");
    if (/\b(all|every|each)\b/i.test(t)) return "all";
    let m = t.match(/(\d\.\d{3}\.\d{5})/); if (m) return m[1];
    m = t.match(/\b(?:veh(?:icle)?|vh|plate|car|no\.?)\s*[.:#\-]*\s*(\d{1,6})\b/i); if (m) return m[1];
    m = t.match(/^\s*(\d{1,6})\s*$/); if (m) return m[1];
    m = t.match(/\b(\d{5,6})\b/); return m ? m[1] : "";      // "vehicle report 206713"
  }
  /* Ecost Order Date can be an Excel day number (45220) or text */
  function yearOfAny(d) {
    const s = String(d || "").trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) return new Date((+s - 25569) * 864e5).getUTCFullYear();
    return CC.yearOf(s);
  }
  function dateText(d, x) {
    const s = String(d || "").trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) return new Date((+s - 25569) * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    return x.niceDate(s);
  }
  function dateKey(d) {
    const s = String(d || "").trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) return +s;
    const t = Date.parse(s); return isNaN(t) ? 0 : t / 864e5 + 25569;
  }

  IbaReports.add({
    id: "vehicle",
    need: "reports-vehicle",
    icon: "VH",
    name: "Vehicle costs",
    desc: "Costs per vehicle / fleet no. from Ecost Comment Text",
    keywords: ["vehicle", "vehicles", "veh", "fleet", "fleet no", "car", "cars", "plate", "vehicle cost", "vehicle report", "fleet report"],
    inputs: [
      { key: "veh", label: "a vehicle", ask: "Which vehicle? Type the plate (e.g. 206713) or fleet no. (e.g. 9.905.01453), or pick All vehicles.",
        hint: "Type a plate or fleet no., or pick All vehicles.", extract: vehFrom, choices: [{ label: "All vehicles", value: "all" }] },
      { key: "scope", label: "which POs", ask: "Which POs?", hint: "Pick one below, or type e.g. 2026 or all years.", extract: CC.scopeFrom, choices: CC.SCOPE_CHOICES }],

    async build(x, args) {
      const [ec, pv, fl, siteT] = await Promise.all(["Ecost", "POVALUE2", "Fleet", "Site"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      if (!fl) return { error: "I can't find Fleet.csv in the CSV folder (the fleet list: Fleet No., Description with Vh No., Location)." };
      const sc = String(args.scope || "all"), kind = sc.split(":")[0];
      const yr = String(sc.split(":")[1] || ""), Y = +yr.split("-")[0] || 0, Y2 = +(yr.split("-")[1] || Y);

      /* the fleet list */
      const V = {}, byFleet = {}, byPlate = {};
      fl.rows.forEach((r) => {
        const f = fl.get(r, "Fleet No.", "Fleet No", "Fleet"); const d = fl.get(r, "Description");
        if (!f) return;
        const pm = d.match(/\bvh\b[^:\d]*[:\s]\s*(\d{1,6})\b/i);
        const plate = pm ? pm[1] : "";
        const what = d.replace(/^\s*vh[^:]*:\s*\d+\s*-?\s*/i, "").trim();
        const k = "F" + f;
        V[k] = { k, fleet: f, plate, what, loc: fl.get(r, "Location") || "Other", lines: [], amt: 0, del: 0, known: true };
        byFleet[f] = k; if (plate) byPlate[String(+plate)] = k;
      });

      /* PO date from POVALUE2 (the correct PO date), else the Ecost line date */
      const PVD = {}, PVO = {};
      if (pv) pv.rows.forEach((r) => { const po = pv.get(r, "PO"); PVD[po] = pv.get(r, "Order Date"); PVO[po] = /^(true|yes|1)$/i.test(pv.get(r, "Open")); });
      const takeYear = (po, y) => kind === "all" || (y >= Y && y <= Y2) || (kind === "c" && y && y < Y && PVO[po]);

      let multi = 0;
      ec.rows.forEach((r) => {
        const t = ec.get(r, "Comment Text") + " | " + ec.get(r, "Description");
        const keys = [];
        for (const m of t.matchAll(FRE)) if (byFleet[m[1]]) keys.push(byFleet[m[1]]);
        for (const m of t.matchAll(VRE)) {
          const p = String(+m[1]);                     // 004735 = 4735
          if (byPlate[p]) keys.push(byPlate[p]);
          else if (p.length >= 4 && !/total\s*$/i.test(t.slice(0, m.index))) keys.push("V" + p); // "Vehicle No. 2" / "Total Vehicle No. 6" = a count, not a plate
        }
        for (const m of t.matchAll(FLABEL)) if (!byFleet[m[1]]) keys.push("F" + m[1]);
        const uniq = [...new Set(keys)]; if (!uniq.length) return;
        const known = uniq.filter((k) => V[k] && V[k].known);
        const k = known[0] || uniq[0];                 // one line counts once (on the first vehicle it names)
        if (uniq.length > 1) multi++;
        const po = ec.get(r, "PO #"), date = PVD[po] || ec.get(r, "Order Date");
        if (!takeYear(po, yearOfAny(date))) return;
        if (!V[k]) V[k] = k[0] === "F" ? { k, fleet: k.slice(1), plate: "", what: "", loc: "Not in Fleet.csv", lines: [], amt: 0, del: 0 }
          : { k, fleet: "", plate: k.slice(1), what: "", loc: "Not in Fleet.csv", lines: [], amt: 0, del: 0 };
        const amt = x.num(ec.get(r, "Line Amount")), del = x.num(ec.get(r, "Delivered Amount"));
        V[k].lines.push({ po, date, site: ec.get(r, "Project #"), sup: ec.get(r, "Name"), desc: ec.get(r, "Description"),
          note: ec.get(r, "Comment Text"), cls: ec.get(r, "Class Description"), amt, del, also: uniq.length > 1 ? uniq.filter((u) => u !== k) : null });
        V[k].amt += amt; V[k].del += del;
      });

      const m = x.money, q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const scopeTxt = CC.scopeText(sc);
      const label = (v) => (v.fleet ? "Fleet " + v.fleet : "") + (v.fleet && v.plate ? " · " : "") + (v.plate ? "Plate " + v.plate : "");
      const head = (h2, sub) => "<div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>" + x.esc(h2) + "</h2><div class=\"cc-sub\">" + sub + "</div></div></div>";
      const yrTxt = kind === "all" ? "" : " - " + (kind === "c" ? "complete " : "") + (Y2 !== Y ? Y + " to " + Y2 : Y);
      const want = String(args.veh || "all");

      /* ---------- one vehicle ---------- */
      if (want !== "all") {
        const k = byFleet[want] || byPlate[String(+want)] || (/^\d+$/.test(want) && V["V" + (+want)] ? "V" + (+want) : "") || (V["F" + want] ? "F" + want : "V" + want);
        const v = V[k];
        if (!v || !v.lines.length) return { error: (v ? label(v) : "Vehicle " + want) + ": no Ecost lines found for " + scopeTxt + "." };
        v.lines.sort((a, b) => dateKey(a.date) - dateKey(b.date) || (+a.po - +b.po));
        const title = "Vehicle costs - " + label(v) + yrTxt;
        const csv = [["Fleet No.", "Plate", "Vehicle", "PO date", "PO", "Site", "Supplier", "Description", "Comment Text", "Class", "Line amount", "Delivered"]];
        let rows = "";
        v.lines.forEach((l, i) => {
          rows += "<tr><td class=\"r\">" + (i + 1) + "</td><td>" + x.esc(dateText(l.date, x)) + "</td><td>" + x.esc(l.po) + "</td><td>" + x.esc(l.site) + "</td><td>" + x.esc(l.sup) +
            "</td><td>" + x.esc(l.desc) + (l.note && l.note !== l.desc ? "<div class=\"vh-note\">" + x.esc(l.note) + "</div>" : "") + (l.also ? "<div class=\"vh-note\">Also names " + x.esc(l.also.map((a) => a.slice(1)).join(", ")) + " (counted here only)</div>" : "") +
            "</td><td class=\"r\">" + m(l.amt) + "</td><td class=\"r\">" + m(l.del) + "</td></tr>";
          csv.push([v.fleet, v.plate, v.what, dateText(l.date, x), l.po, l.site, l.sup, l.desc, l.note, l.cls, l.amt.toFixed(2), l.del.toFixed(2)]);
        });
        csv.push(["", "", "", "", "Total", "", "", "", "", "", v.amt.toFixed(2), v.del.toFixed(2)]);
        const sub = x.esc(label(v)) + (v.what ? " · " + x.esc(v.what) : "") + " · " + x.esc(v.loc) + " · " + x.esc(scopeTxt) + " · Epicor data as of " + x.esc(asOf) + " · QAR";
        const html = "<div class=\"cc-page\">" + head("Vehicle costs", sub) +
          "<div class=\"cb-h\"><b>" + x.esc(label(v)) + "</b><span class=\"cb-meta\">" + v.lines.length + " line" + (v.lines.length > 1 ? "s" : "") + "</span><span class=\"cb-hc\">Total <b>" + m(v.amt) + "</b></span></div>" +
          "<table class=\"cc-t cb-t vh-t\"><thead><tr><th>#</th><th>PO date</th><th>PO</th><th>Site</th><th>Supplier</th><th>Description / Comment Text</th><th class=\"r\">Line amount</th><th class=\"r\">Delivered</th></tr></thead><tbody>" + rows +
          "<tr class=\"cc-tot\"><td colspan=\"6\">Total " + x.esc(label(v)) + "</td><td class=\"r\">" + m(v.amt) + "</td><td class=\"r\">" + m(v.del) + "</td></tr></tbody></table>" +
          "<p class=\"cc-note\">Ecost lines whose Comment Text or Description names this vehicle (fleet no. or plate), oldest first. PO date from POVALUE2.</p></div>";
        return { title, html, csv: { name: title + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
          note: title + " ready: " + v.lines.length + " lines, QAR " + m(v.amt) + "." };
      }

      /* ---------- all vehicles: summary, click a row for its lines ---------- */
      const all = Object.values(V);
      const used = all.filter((v) => v.lines.length);
      if (!used.length) return { error: "No vehicle lines found in Ecost for " + scopeTxt + "." };
      const GROUPS = {}; all.forEach((v) => { if (v.known || v.lines.length) (GROUPS[v.loc] = GROUPS[v.loc] || []).push(v); });
      const order = Object.keys(GROUPS).sort((a, b) => (a === "Not in Fleet.csv") - (b === "Not in Fleet.csv") || a.localeCompare(b));
      const title = "Vehicle costs - all vehicles" + yrTxt;
      const csv = [["Group", "Fleet No.", "Plate", "Vehicle", "Lines", "Line amount", "Delivered"]];
      let body = "", G = [0, 0, 0];
      order.forEach((g) => {
        const list = GROUPS[g].sort((a, b) => (g === "Not in Fleet.csv" ? b.amt - a.amt : (a.fleet || "").localeCompare(b.fleet || "")));
        const S = [0, 0, 0];
        body += "<tr class=\"pb-act\"><td colspan=\"6\">" + x.esc(g) + " <span>" + list.length + "</span></td></tr>";
        list.forEach((v) => {
          const run = x.esc(JSON.stringify({ id: "vehicle", args: { veh: v.fleet || v.plate, scope: sc } }));
          const go = v.lines.length ? " class=\"cc-go\" data-run=\"" + run + "\" title=\"Show the lines of " + x.esc(label(v)) + "\"" : " class=\"vh-none\"";
          body += "<tr" + go + "><td>" + x.esc(v.fleet || "-") + (v.lines.length ? " <span class=\"cc-arrow\">›</span>" : "") + "</td><td>" + x.esc(v.plate || "-") + "</td><td>" + x.esc(v.what) +
            "</td><td class=\"r\">" + v.lines.length + "</td><td class=\"r cb-com\">" + m(v.amt) + "</td><td class=\"r\">" + m(v.del) + "</td></tr>";
          S[0] += v.lines.length; S[1] += v.amt; S[2] += v.del;
          csv.push([g, v.fleet, v.plate, v.what, v.lines.length, v.amt.toFixed(2), v.del.toFixed(2)]);
        });
        body += "<tr class=\"pb-actsub\"><td colspan=\"3\">Total " + x.esc(g) + "</td><td class=\"r\">" + S[0] + "</td><td class=\"r\">" + m(S[1]) + "</td><td class=\"r\">" + m(S[2]) + "</td></tr>";
        G[0] += S[0]; G[1] += S[1]; G[2] += S[2];
      });
      body += "<tr class=\"cc-tot\"><td colspan=\"3\">Total all vehicles</td><td class=\"r\">" + G[0] + "</td><td class=\"r\">" + m(G[1]) + "</td><td class=\"r\">" + m(G[2]) + "</td></tr>";
      csv.push(["All", "Total", "", "", G[0], G[1].toFixed(2), G[2].toFixed(2)]);
      const nUnk = (GROUPS["Not in Fleet.csv"] || []).length;
      const sub = "All vehicles · " + x.esc(scopeTxt) + " · Epicor data as of " + x.esc(asOf) + " · QAR";
      const html = "<div class=\"cc-page\">" + head("Vehicle costs", sub) +
        "<div class=\"cb-h\"><b>By vehicle</b><span class=\"cb-hc\">Click a vehicle to see its lines</span></div>" +
        "<table class=\"cc-t cb-t vh-t\"><thead><tr><th>Fleet No.</th><th>Plate</th><th>Vehicle</th><th class=\"r\">Lines</th><th class=\"r\">Line amount</th><th class=\"r\">Delivered</th></tr></thead><tbody>" + body + "</tbody></table>" +
        "<p class=\"cc-note\">Ecost lines whose Comment Text or Description names a vehicle: Veh.No. / Vehicle No. / Vh No. / Vehicle# + plate (1 to 6 digits), or a fleet no. (9.905.01455). Fleet list = Fleet.csv in the CSV folder." +
        (nUnk ? " Not in Fleet.csv = plate or fleet numbers found in Ecost that are not on the fleet list (old, sold, hired or a typo): add them to Fleet.csv to group them." : "") +
        (multi ? " " + multi + " line" + (multi > 1 ? "s name" : " names") + " two vehicles: counted once, on the first one." : "") + "</p></div>";
      return { title, html, csv: { name: title + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: " + used.length + " vehicles with lines, QAR " + m(G[1]) + (nUnk ? ". " + nUnk + " numbers are not in Fleet.csv (own section at the bottom)." : ".") };
    },
  });
})();
