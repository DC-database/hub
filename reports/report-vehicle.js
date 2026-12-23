/* Report: Vehicle costs (p675, Irwin; p676 vehicle page). Ecost lines whose Comment Text names a vehicle:
 * "Veh.No. 32218", "Vehicle no -206713", "Vehicle# 655163", "Vh. 890149" (plate, any capitals; Qatar plates up to 6 digits)
 * or a fleet no. like 9.905.01455. Fleet.csv (CSV folder) is the company list: Fleet No. + "Vh No.:<plate>-<what>"
 * + Location (HO Vehicle / Site Vehicle), so a line with either number lands on the same vehicle (older lines only
 * have the plate). Plates under 4 digits count only when they are in Fleet.csv ("Vehicle No. 2", "Total Vehicle
 * No. 6 (list)" are counts). Numbers not in Fleet.csv are shown in their own section, so no cost is lost.
 * One vehicle = vehicle page: plate, picture, cost per year, cost history by PO for the previous + current month
 * (click a PO for its lines: Line #, Class Description, Line Amount; Show older POs for the rest).
 */
(function () {
  "use strict";
  const VRE = /\b(?:veh(?:icle)?|vh)\s*(?:no\b|#|:|\.|-)[\s.:#\-]*(\d{1,6})(?!\d)/gi;
  const FRE = /(?<![\d.])(\d\.\d{3}\.\d{5})(?!\d)/g;
  const FLABEL = /fleet\s*(?:no\b|#)?[\s.:#\-]*(\d\.\d{3}\.\d{5})(?!\d)/gi;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function vehFrom(text) {
    const t = String(text || "");
    if (/\b(all|every|each)\b/i.test(t)) return "all";
    let m = t.match(/(\d\.\d{3}\.\d{5})/); if (m) return m[1];
    m = t.match(/\b(?:veh(?:icle)?|vh|plate|car|no\.?)\s*[.:#\-]*\s*(\d{1,6})\b/i); if (m) return m[1];
    m = t.match(/^\s*(\d{1,6})\s*$/); if (m) return m[1];
    m = t.match(/\b(\d{5,6})\b/); return m ? m[1] : "";      // "vehicle report 206713"
  }
  /* a date as a JS Date (UTC). Ecost Order Date is an Excel day number (45220); POVALUE2 is text */
  function toDate(d, x) {
    const s = String(d || "").trim();
    if (!s) return null;
    if (/^\d{5}(\.\d+)?$/.test(s)) return new Date((+s - 25569) * 864e5);
    const t = Date.parse(x.niceDate(s) + " UTC"); return isNaN(t) ? null : new Date(t);
  }
  const dTxt = (dt) => (dt ? dt.getUTCDate() + " " + MON[dt.getUTCMonth()] + " " + dt.getUTCFullYear() : "");

  /* drawn picture by vehicle type (Fleet.csv name) */
  function pic(what) {
    const w = String(what || "").toUpperCase();
    const base = '<defs><linearGradient id="vhg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset="1" stop-color="#c3ccd4"/></linearGradient></defs><ellipse cx="210" cy="152" rx="190" ry="9" fill="#00000022"/>';
    const wheel = (cx) => '<circle cx="' + cx + '" cy="130" r="20" fill="#222"/><circle cx="' + cx + '" cy="130" r="9" fill="#9aa3ab"/>';
    let body;
    if (/BUS|COASTER|HIACE|CIVILIAN/.test(w)) {
      body = '<path d="M28 128 V52 Q30 30 56 28 H352 Q380 30 392 60 L398 96 Q400 128 388 130 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><rect x="28" y="108" width="370" height="10" fill="#7a1f2b"/>' +
        '<g fill="#2b3a48"><rect x="48" y="44" width="46" height="34" rx="4"/><rect x="102" y="44" width="46" height="34" rx="4"/><rect x="156" y="44" width="46" height="34" rx="4"/><rect x="210" y="44" width="46" height="34" rx="4"/><rect x="264" y="44" width="40" height="34" rx="4"/><path d="M318 44 H350 Q372 46 380 78 H318 Z"/></g>' + wheel(98) + wheel(330);
    } else if (/TANKER/.test(w)) {
      body = '<rect x="30" y="50" width="250" height="70" rx="34" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><rect x="30" y="112" width="370" height="12" fill="#55606b"/>' +
        '<path d="M292 122 V48 H350 Q372 50 384 80 L396 96 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><path d="M306 58 H346 Q362 60 372 86 H306 Z" fill="#2b3a48"/>' + wheel(80) + wheel(150) + wheel(350);
    } else if (/TRAILER|TIPPER|TRUCK|ACTROS|ACTORS/.test(w)) {
      body = '<rect x="24" y="56" width="250" height="56" fill="#d9dee3" stroke="#55606b" stroke-width="2"/><path d="M24 56 L44 40 H262 L274 56" fill="#c3ccd4" stroke="#55606b" stroke-width="2"/><rect x="24" y="112" width="376" height="12" fill="#55606b"/>' +
        '<path d="M290 122 V44 H352 Q374 46 386 78 L398 96 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><path d="M304 54 H348 Q364 56 374 84 H304 Z" fill="#2b3a48"/>' + wheel(76) + wheel(140) + wheel(352);
    } else if (/PICKUP|PICK UP|FUSO|HI-LUX|HILUX|T60/.test(w)) {
      body = '<path d="M30 122 V84 H200 V52 Q204 40 222 40 H300 Q318 40 332 62 L346 84 H384 Q398 86 398 104 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/>' +
        '<path d="M214 50 H262 V82 H214 Z M270 50 H298 Q312 52 324 82 H270 Z" fill="#2b3a48"/><rect x="30" y="84" width="170" height="8" fill="#9aa3ab"/>' + wheel(96) + wheel(330);
    } else {                                                     // saloon / SUV
      const suv = /SUV|CRUISER|EXPEDITION|DENALI|GV80|OUTLANDER|RAV4|TRAIL/.test(w);
      body = (suv ? '<path d="M24 122 V86 Q26 72 46 68 L92 40 Q104 32 124 32 H290 Q312 32 326 50 L352 70 Q392 74 398 98 V122 Z"'
        : '<path d="M24 122 V96 Q26 80 50 76 L110 50 Q126 42 146 42 H268 Q290 42 306 58 L330 76 Q390 80 398 100 V122 Z"') +
        ' fill="url(#vhg)" stroke="#55606b" stroke-width="2"/>' +
        (suv ? '<path d="M104 48 Q112 42 126 42 H200 V70 H76 Z M208 42 H286 Q304 42 314 56 L326 70 H208 Z" fill="#2b3a48"/>'
          : '<path d="M120 56 Q132 50 148 50 H206 V76 H96 Z M214 50 H266 Q284 50 296 62 L310 76 H214 Z" fill="#2b3a48"/>') + wheel(96) + wheel(320);
    }
    return '<svg class="vh-pic" viewBox="0 0 420 170">' + base + body + "</svg>";
  }

  IbaReports.add({
    id: "vehicle",
    need: "reports-vehicle",
    icon: "VH",
    name: "Vehicle costs",
    desc: "One vehicle: cost per year + recent POs, or all vehicles",
    keywords: ["vehicle", "vehicles", "veh", "fleet", "fleet no", "car", "cars", "plate", "vehicle cost", "vehicle report", "fleet report"],
    inputs: [
      { key: "veh", label: "a vehicle", ask: "Which vehicle? Type the plate (e.g. 206713) or fleet no. (e.g. 9.905.01453), or pick All vehicles.",
        hint: "Type a plate or fleet no., or pick All vehicles.", extract: vehFrom, choices: [{ label: "All vehicles", value: "all" }] }],

    async build(x, args) {
      const [ec, pv, fl] = await Promise.all(["Ecost", "POVALUE2", "Fleet"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      if (!fl) return { error: "I can't find Fleet.csv in the CSV folder (the fleet list: Fleet No., Description with Vh No., Location)." };

      /* the fleet list */
      const V = {}, byFleet = {}, byPlate = {};
      fl.rows.forEach((r) => {
        const f = fl.get(r, "Fleet No.", "Fleet No", "Fleet"); const d = fl.get(r, "Description");
        if (!f) return;
        const pm = d.match(/\bvh\b[^:\d]*[:\s]\s*(\d{1,6})\b/i);
        const plate = pm ? String(+pm[1]) : "";
        const what = d.replace(/^\s*vh[^:]*:\s*\d+\s*-?\s*/i, "").trim();
        const ym = what.match(/((?:19|20)\d\d)(?!.*(?:19|20)\d\d)/);
        const k = "F" + f;
        V[k] = { k, fleet: f, plate, year: ym ? ym[1] : "", loc: fl.get(r, "Location") || "Other", lines: [], amt: 0, known: true,
          what: what.replace(/\s*-?\s*((?:19|20)\d\d)\b.*$/, "").replace(/\s*-\s*/g, " · ").trim() };
        byFleet[f] = k; if (plate) byPlate[plate] = k;
      });

      const PVD = {};
      if (pv) pv.rows.forEach((r) => { PVD[pv.get(r, "PO")] = pv.get(r, "Order Date"); });

      let multi = 0;
      ec.rows.forEach((r) => {
        const t = ec.get(r, "Comment Text");                    // Irwin: only Comment Text names the vehicle
        if (!t) return;
        const keys = [];
        for (const m of t.matchAll(FRE)) if (byFleet[m[1]]) keys.push(byFleet[m[1]]);
        for (const m of t.matchAll(VRE)) {
          const p = String(+m[1]);                              // 004735 = 4735
          if (byPlate[p]) keys.push(byPlate[p]);
          else if (p.length >= 4 && !/total\s*$/i.test(t.slice(0, m.index))) keys.push("V" + p);
        }
        for (const m of t.matchAll(FLABEL)) if (!byFleet[m[1]]) keys.push("F" + m[1]);
        const uniq = [...new Set(keys)]; if (!uniq.length) return;
        const k = uniq.find((u) => V[u] && V[u].known) || uniq[0]; // one line counts once (on the first vehicle it names)
        if (uniq.length > 1) multi++;
        const po = ec.get(r, "PO #");
        const dt = toDate(PVD[po], x) || toDate(ec.get(r, "Order Date"), x);
        if (!V[k]) V[k] = { k, fleet: k[0] === "F" ? k.slice(1) : "", plate: k[0] === "V" ? k.slice(1) : "", what: "", year: "", loc: "Not in Fleet.csv", lines: [], amt: 0 };
        const amt = x.num(ec.get(r, "Line Amount"));
        V[k].lines.push({ po, dt, line: ec.get(r, "Line #"), site: ec.get(r, "Project #"), sup: ec.get(r, "Name"), desc: ec.get(r, "Description"),
          note: t.replace(/\s+/g, " ").trim(), cls: ec.get(r, "Class Description"), amt });
        V[k].amt += amt;
      });

      const m = x.money, q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
      const asOf = ec.modified ? ec.modified.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
      const now = new Date(), NY = now.getFullYear(), NM = now.getMonth();
      const from = Date.UTC(NM === 0 ? NY - 1 : NY, (NM + 11) % 12, 1);           // 1st of the previous month
      const monTxt = MON[(NM + 11) % 12] + "–" + MON[NM] + " " + NY;
      const label = (v) => (v.fleet ? "Fleet " + v.fleet : "") + (v.fleet && v.plate ? " · " : "") + (v.plate ? "Plate " + v.plate : "");
      const head = (h2, sub) => "<div class=\"cc-head\"><img src=\"../logo%20(1).png\" alt=\"IBA\"><div><h2>" + x.esc(h2) + "</h2><div class=\"cc-sub\">" + sub + "</div></div></div>";
      const yearOf = (l) => (l.dt ? l.dt.getUTCFullYear() : 0);
      const sumY = (v, y) => v.lines.reduce((s, l) => s + (yearOf(l) === y ? l.amt : 0), 0);
      const want = String(args.veh || "all");

      /* ---------- one vehicle: vehicle page ---------- */
      if (want !== "all") {
        const k = byFleet[want] || byPlate[String(+want)] || (/^\d+$/.test(want) && V["V" + (+want)] ? "V" + (+want) : "") || (V["F" + want] ? "F" + want : "V" + want);
        const v = V[k];
        if (!v || !v.lines.length) return { error: (v ? label(v) : "Vehicle " + want) + ": no Ecost line names it in Comment Text." };
        v.lines.sort((a, b) => (a.dt ? +a.dt : 0) - (b.dt ? +b.dt : 0) || (+a.po - +b.po) || (+a.line - +b.line));
        /* per year */
        const Y = {}; v.lines.forEach((l) => { const y = yearOf(l); const o = Y[y] = Y[y] || { amt: 0, n: 0, pos: new Set() }; o.amt += l.amt; o.n++; o.pos.add(l.po); });
        const ys = Object.keys(Y).map(Number).filter((y) => y); const y0 = Math.min(...ys, NY);
        let mx = 0; for (let y = y0; y <= NY; y++) mx = Math.max(mx, (Y[y] || {}).amt || 0);
        let yRows = "";
        for (let y = y0; y <= NY; y++) {
          const o = Y[y] || { amt: 0, n: 0, pos: new Set() };
          yRows += "<tr" + (y === NY ? " class=\"vh-cur\"" : "") + "><td><b>" + y + "</b>" + (y === NY ? " <em>current</em>" : "") + "</td><td class=\"r\">" + o.pos.size + "</td><td class=\"r\">" + o.n +
            "</td><td><span class=\"vh-bar\"><i style=\"width:" + (mx ? Math.round(o.amt / mx * 100) : 0) + "%\"></i></span></td><td class=\"r\"><b>" + m(o.amt) + "</b></td></tr>";
        }
        const allPos = new Set(v.lines.map((l) => l.po));
        /* by PO */
        const P = {}; const order = [];
        v.lines.forEach((l) => { if (!P[l.po]) { P[l.po] = { po: l.po, dt: l.dt, site: l.site, sup: l.sup, lines: [], amt: 0 }; order.push(l.po); } P[l.po].lines.push(l); P[l.po].amt += l.amt; });
        const poRow = (p, old) => {
          /* p676 (Irwin: nested table "ugly"): lines are plain sub-rows of the same table, amount under PO total */
          const ls = p.lines.map((l) => "<tr class=\"vh-ln\"><td></td><td>Line " + x.esc(l.line) + "</td><td colspan=\"4\">" + x.esc(l.cls) + "</td><td class=\"r\">" + m(l.amt) + "</td></tr>").join("");
          return "<tbody class=\"vh-po" + (old ? " vh-old\" hidden" : "\"") + "><tr class=\"vh-por\" onclick=\"this.parentNode.classList.toggle('op')\" title=\"Show / hide the lines\"><td class=\"c\"><span class=\"vh-tg\"></span></td><td>" + x.esc(dTxt(p.dt)) + "</td><td><b>" + x.esc(p.po) +
            "</b></td><td>" + x.esc(p.sup) + "</td><td>" + x.esc(p.site) + "</td><td class=\"r\">" + p.lines.length + "</td><td class=\"r\"><b>" + m(p.amt) + "</b></td></tr>" +
            ls + "</tbody>";
        };
        const recent = order.filter((po) => P[po].dt && +P[po].dt >= from).reverse();   // newest first
        const older = order.filter((po) => !(P[po].dt && +P[po].dt >= from)).reverse();
        const rSum = recent.reduce((s, po) => s + P[po].amt, 0);
        const thead = "<thead><tr><th></th><th>PO date</th><th>PO #</th><th>Supplier</th><th>Site</th><th class=\"r\">Lines</th><th class=\"r\">PO total (this vehicle)</th></tr></thead>";
        const tog = "var t=this.closest('.vh-hist').querySelector('table');";
        const hist = "<div class=\"vh-hist\"><h3 class=\"vh-h\">Cost history by PO · " + monTxt +
          "<span class=\"vh-act\"><button type=\"button\" onclick=\"" + tog + "var o=t.querySelectorAll('.vh-po:not([hidden])');var all=[].every.call(o,function(b){return b.classList.contains('op')});[].forEach.call(o,function(b){b.classList.toggle('op',!all)})\">Expand all</button>" +
          (older.length ? "<button type=\"button\" onclick=\"" + tog + "var h=this.textContent.indexOf('Show')===0;[].forEach.call(t.querySelectorAll('.vh-old'),function(b){b.hidden=!h});this.textContent=h?'Hide older POs':'Show older POs (" + older.length + ")'\">Show older POs (" + older.length + ")</button>" : "") + "</span></h3>" +
          (recent.length ? "" : "<p class=\"vh-empty\">No costs in " + monTxt + ".</p>") +
          "<table class=\"vh-t\">" + thead + recent.map((po) => poRow(P[po])).join("") + older.map((po) => poRow(P[po], true)).join("") +
          "<tbody><tr class=\"vh-tot\"><td></td><td colspan=\"5\">Total " + monTxt + " (" + recent.length + " PO" + (recent.length === 1 ? "" : "s") + ")</td><td class=\"r\">" + m(rSum) + "</td></tr></tbody></table></div>";
        const sites = new Set(v.lines.map((l) => l.site)).size;
        const fact = (l, val) => "<div class=\"vh-fact\"><div class=\"vh-lab\">" + l + "</div><div class=\"vh-val\">" + x.esc(val || "-") + "</div></div>";
        const kpi = (l, val) => "<div class=\"vh-kpi\"><span>" + l + "</span><b>" + val + "</b></div>";
        const title = "Vehicle costs - " + label(v);
        const html = "<div class=\"cc-page vh-page\">" + head("Vehicle Cost Report", "All years · Epicor data as of " + x.esc(asOf) + " · QAR") +
          "<div class=\"vh-hero\"><div><div class=\"vh-plate\"><i>QATAR</i><b>" + x.esc(v.plate || "?") + "</b></div>" +
          "<div class=\"vh-lab\">Vehicle</div><div class=\"vh-val vh-name\">" + x.esc(v.what || "Not in Fleet.csv") + "</div>" +
          "<div class=\"vh-facts\">" + fact("Fleet No.", v.fleet) + fact("Model year", v.year) + fact("Location", v.loc) + fact("Sites used", String(sites)) + "</div></div>" +
          "<div>" + pic(v.what) + "</div></div>" +
          "<div class=\"vh-kpis\">" + kpi("Total cost", m(v.amt)) + kpi(NY + " (current)", m(sumY(v, NY))) + kpi(String(NY - 1), m(sumY(v, NY - 1))) + kpi("POs / lines", allPos.size + " / " + v.lines.length) + "</div>" +
          "<h3 class=\"vh-h\">Cost per year</h3><table class=\"vh-t vh-yt\"><thead><tr><th>Year</th><th class=\"r\">POs</th><th class=\"r\">Lines</th><th style=\"width:38%\"></th><th class=\"r\">Cost</th></tr></thead><tbody>" + yRows +
          "<tr class=\"vh-tot\"><td>Total</td><td class=\"r\">" + allPos.size + "</td><td class=\"r\">" + v.lines.length + "</td><td></td><td class=\"r\">" + m(v.amt) + "</td></tr></tbody></table>" +
          hist +
          "<p class=\"cc-note\">Ecost lines whose Comment Text names this vehicle (plate or fleet no.). PO date from POVALUE2. Click a PO to show its lines.</p></div>";
        const csv = [["Fleet No.", "Plate", "Vehicle", "PO date", "PO", "Line #", "Site", "Supplier", "Class Description", "Description", "Comment Text", "Line Amount"]];
        v.lines.forEach((l) => csv.push([v.fleet, v.plate, v.what, dTxt(l.dt), l.po, l.line, l.site, l.sup, l.cls, l.desc, l.note, l.amt.toFixed(2)]));
        csv.push(["", "", "", "", "Total", "", "", "", "", "", "", v.amt.toFixed(2)]);
        return { title, html, csv: { name: title.replace(/[\\/:*?"<>|]/g, " ") + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
          note: title + " ready: total QAR " + m(v.amt) + ", " + NY + " QAR " + m(sumY(v, NY)) + ", " + recent.length + " PO" + (recent.length === 1 ? "" : "s") + " in " + monTxt + "." };
      }

      /* ---------- all vehicles: summary, click a row for the vehicle page ---------- */
      const all = Object.values(V);
      const used = all.filter((v) => v.lines.length);
      if (!used.length) return { error: "No Ecost line names a vehicle in Comment Text." };
      const GROUPS = {}; all.forEach((v) => { if (v.known || v.lines.length) (GROUPS[v.loc] = GROUPS[v.loc] || []).push(v); });
      const order = Object.keys(GROUPS).sort((a, b) => (a === "Not in Fleet.csv") - (b === "Not in Fleet.csv") || a.localeCompare(b));
      const title = "Vehicle costs - all vehicles";
      const csv = [["Group", "Fleet No.", "Plate", "Vehicle", "Lines", String(NY - 1), String(NY), "Total"]];
      let body = ""; const G = [0, 0, 0, 0];
      order.forEach((g) => {
        const list = GROUPS[g].sort((a, b) => (g === "Not in Fleet.csv" ? b.amt - a.amt : (a.fleet || "").localeCompare(b.fleet || "")));
        const S = [0, 0, 0, 0];
        body += "<tr class=\"pb-act\"><td colspan=\"7\">" + x.esc(g) + " <span>" + list.length + "</span></td></tr>";
        list.forEach((v) => {
          const a1 = sumY(v, NY - 1), a2 = sumY(v, NY);
          const run = x.esc(JSON.stringify({ id: "vehicle", args: { veh: v.fleet || v.plate } }));
          const go = v.lines.length ? " class=\"cc-go\" data-run=\"" + run + "\" title=\"Open the vehicle page of " + x.esc(label(v)) + "\"" : " class=\"vh-none\"";
          body += "<tr" + go + "><td>" + x.esc(v.fleet || "-") + (v.lines.length ? " <span class=\"cc-arrow\">›</span>" : "") + "</td><td>" + x.esc(v.plate || "-") + "</td><td>" + x.esc(v.what) +
            "</td><td class=\"r\">" + v.lines.length + "</td><td class=\"r\">" + m(a1) + "</td><td class=\"r\">" + m(a2) + "</td><td class=\"r cb-com\">" + m(v.amt) + "</td></tr>";
          S[0] += v.lines.length; S[1] += a1; S[2] += a2; S[3] += v.amt;
          csv.push([g, v.fleet, v.plate, v.what, v.lines.length, a1.toFixed(2), a2.toFixed(2), v.amt.toFixed(2)]);
        });
        body += "<tr class=\"pb-actsub\"><td colspan=\"3\">Total " + x.esc(g) + "</td><td class=\"r\">" + S[0] + "</td><td class=\"r\">" + m(S[1]) + "</td><td class=\"r\">" + m(S[2]) + "</td><td class=\"r\">" + m(S[3]) + "</td></tr>";
        S.forEach((s, i) => (G[i] += s));
      });
      body += "<tr class=\"cc-tot\"><td colspan=\"3\">Total all vehicles</td><td class=\"r\">" + G[0] + "</td><td class=\"r\">" + m(G[1]) + "</td><td class=\"r\">" + m(G[2]) + "</td><td class=\"r\">" + m(G[3]) + "</td></tr>";
      csv.push(["All", "Total", "", "", G[0], G[1].toFixed(2), G[2].toFixed(2), G[3].toFixed(2)]);
      const nUnk = (GROUPS["Not in Fleet.csv"] || []).length;
      const html = "<div class=\"cc-page\">" + head("Vehicle costs", "All vehicles · all years · Epicor data as of " + x.esc(asOf) + " · QAR") +
        "<div class=\"cb-h\"><b>By vehicle</b><span class=\"cb-hc\">Click a vehicle for its page</span></div>" +
        "<table class=\"cc-t cb-t vh-st\"><thead><tr><th>Fleet No.</th><th>Plate</th><th>Vehicle</th><th class=\"r\">Lines</th><th class=\"r\">" + (NY - 1) + "</th><th class=\"r\">" + NY + "</th><th class=\"r\">Total</th></tr></thead><tbody>" + body + "</tbody></table>" +
        "<p class=\"cc-note\">Ecost lines whose Comment Text names a vehicle: Veh.No. / Vehicle No. / Vh No. / Vehicle# + plate, or a fleet no. (9.905.01455). Fleet list = Fleet.csv in the CSV folder." +
        (nUnk ? " Not in Fleet.csv = plate or fleet numbers found in Ecost that are not on the fleet list (old, sold, hired or a typo): add them to Fleet.csv to group them." : "") +
        (multi ? " " + multi + " line" + (multi > 1 ? "s name" : " names") + " two vehicles: counted once, on the first one." : "") + "</p></div>";
      return { title, html, csv: { name: title + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + " ready: " + used.length + " vehicles with costs, QAR " + m(G[3]) + (nUnk ? ". " + nUnk + " numbers are not in Fleet.csv (own section at the bottom)." : ".") };
    },
  });
})();
