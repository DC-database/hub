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
  /* p684 (Irwin): wider labels: Veh No. / Vehicle 59150 / Vehcile / Vechile / V# / Plate No. */
  const VRE = /\b(?:veh(?:icle)?|veh?c[hi]+le|vech?ile|vh|v(?=#)|plate)\s*(?:no\b|number\b|#|:|\.|-)?[\s.:#\-]*(\d{1,6})(?!\d)/gi;
  /* p684: ANY number that is a plate in Fleet.csv / Vehicle.csv counts, whatever words are around it ("no. 59150", "59150 | driver") */
  const NRE = /(?<!\d)(?<!\d[.,])0*(\d{3,6})(?![.,]\d|\d)/g; // p686: "NO.820045" counts (only 1.234 style decimals are skipped)
  const FRE = /(?<![\d.])(\d\.\d{3}\.\d{5})(?!\d)/g;
  const FLABEL = /fleet\s*(?:no\b|#)?[\s.:#\-]*(\d\.\d{3}\.\d{5})(?!\d)/gi;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function vehFrom(text) {
    const t = String(text || "");
    if (/\b(list|lists|all|every|each)\b/i.test(t)) return "list";   // p679: no all-vehicles costs, the list instead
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
    } else if (/BOBCAT|LOADER|SHOVEL|CRANE|TELEHANDLER|EXCAVATOR|JCB|CATERP|CATEPIL|KUMATS|KOMATS/.test(w)) {
      body = '<rect x="120" y="70" width="190" height="52" rx="8" fill="#F7C948" stroke="#55606b" stroke-width="2"/><path d="M200 70 V34 H272 L290 70 Z" fill="#F7C948" stroke="#55606b" stroke-width="2"/><path d="M212 42 H266 L278 66 H212 Z" fill="#2b3a48"/>' +
        '<path d="M120 86 L70 70 L44 96" fill="none" stroke="#55606b" stroke-width="10" stroke-linecap="round"/><path d="M20 92 H70 L62 128 H28 Z" fill="#8a949c" stroke="#55606b" stroke-width="2"/>' + wheel(160) + wheel(280);
    } else if (/TANKER/.test(w)) {
      body = '<rect x="30" y="50" width="250" height="70" rx="34" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><rect x="30" y="112" width="370" height="12" fill="#55606b"/>' +
        '<path d="M292 122 V48 H350 Q372 50 384 80 L396 96 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><path d="M306 58 H346 Q362 60 372 86 H306 Z" fill="#2b3a48"/>' + wheel(80) + wheel(150) + wheel(350);
    } else if (/TRAILER|TIPPER|TRUCK|ACTROS|ACTORS/.test(w)) {
      body = '<rect x="24" y="56" width="250" height="56" fill="#d9dee3" stroke="#55606b" stroke-width="2"/><path d="M24 56 L44 40 H262 L274 56" fill="#c3ccd4" stroke="#55606b" stroke-width="2"/><rect x="24" y="112" width="376" height="12" fill="#55606b"/>' +
        '<path d="M290 122 V44 H352 Q374 46 386 78 L398 96 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/><path d="M304 54 H348 Q364 56 374 84 H304 Z" fill="#2b3a48"/>' + wheel(76) + wheel(140) + wheel(352);
    } else if (/PICKUP|PICK UP|FUSO|HI-LUX|HILUX|T60|F150|\bRAM\b|6 WHEEL/.test(w)) {
      body = '<path d="M30 122 V84 H200 V52 Q204 40 222 40 H300 Q318 40 332 62 L346 84 H384 Q398 86 398 104 V122 Z" fill="url(#vhg)" stroke="#55606b" stroke-width="2"/>' +
        '<path d="M214 50 H262 V82 H214 Z M270 50 H298 Q312 52 324 82 H270 Z" fill="#2b3a48"/><rect x="30" y="84" width="170" height="8" fill="#9aa3ab"/>' + wheel(96) + wheel(330);
    } else {                                                     // saloon / SUV
      const suv = /SUV|CRUISER|EXPEDITION|DENALI|GV80|OUTLANDER|RAV4|TRAIL|PRADO|YUKON|GMC|WAGON/.test(w);
      body = (suv ? '<path d="M24 122 V86 Q26 72 46 68 L92 40 Q104 32 124 32 H290 Q312 32 326 50 L352 70 Q392 74 398 98 V122 Z"'
        : '<path d="M24 122 V96 Q26 80 50 76 L110 50 Q126 42 146 42 H268 Q290 42 306 58 L330 76 Q390 80 398 100 V122 Z"') +
        ' fill="url(#vhg)" stroke="#55606b" stroke-width="2"/>' +
        (suv ? '<path d="M104 48 Q112 42 126 42 H200 V70 H76 Z M208 42 H286 Q304 42 314 56 L326 70 H208 Z" fill="#2b3a48"/>'
          : '<path d="M120 56 Q132 50 148 50 H206 V76 H96 Z M214 50 H266 Q284 50 296 62 L310 76 H214 Z" fill="#2b3a48"/>') + wheel(96) + wheel(320);
    }
    return '<svg class="vh-pic" viewBox="0 0 420 170">' + base + body + "</svg>";
  }

  /* Fleet.csv + Vehicle.csv -> vehicles (p681: shared with the vehicle search box) */
  /* p688 (Irwin): Vehicle.csv with a "Fleet" column is now THE list (Fleet.csv no longer needed):
     Vehicle No., Type, Brand, Model Year, Driver, Fleet. Grouped by fleet no. family. */
  const FAM = { "9.904": "Cars & pick-ups (9.904)", "9.905": "Buses, trucks & trailers (9.905)", "9.906": "Machines & equipment (9.906)" };
  function readVehicleOnly(vt) {
    const V = {}, byFleet = {}, byPlate = {};
    const tidy = (t) => String(t || "").replace(/\s+/g, " ").replace(/\s*-\s*$/, "").trim();
    vt.rows.forEach((r) => {
      const f = tidy(vt.get(r, "Fleet", "Fleet No.", "Fleet No")).match(/\d\.\d{3}\.\d{5}/); const fleet = f ? f[0] : "";
      const n = String(vt.get(r, "Vehicle No.", "Vehicle No") || "").replace(/\D/g, ""); const plate = n ? String(+n) : "";
      if (!fleet && !plate) return;
      const type = tidy(vt.get(r, "Type")), brand = tidy(vt.get(r, "Brand"));
      const k = fleet ? "F" + fleet : "V" + plate;
      const what = (type + (brand && type.toUpperCase().indexOf(brand.toUpperCase()) < 0 ? " · " + brand : "")).toUpperCase();
      V[k] = { k, fleet, plate, type, brand, year: tidy(vt.get(r, "Model Year")), driver: tidy(vt.get(r, "Driver")),
        loc: FAM[fleet.slice(0, 5)] || (fleet ? "Other fleet nos." : "No fleet no."), lines: [], amt: 0, known: true, what };
      if (fleet) byFleet[fleet] = k; if (plate && !byPlate[plate]) byPlate[plate] = k;
    });
    return { V, byFleet, byPlate };
  }
  function readLists(fl, vt) {
  if (vt && vt.has("Fleet")) return readVehicleOnly(vt);
  if (!fl) return { V: {}, byFleet: {}, byPlate: {} };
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
      what: what.replace(/\s*-?\s*((?:19|20)\d\d)\b.*$/, "").replace(/\s*-\s*/g, " · ").replace(/\bHI · LUX\b/g, "HI-LUX").trim() };
    byFleet[f] = k; if (plate) byPlate[plate] = k;
  });
  /* p679: Vehicle.csv (CSV folder) = vehicle list: Vehicle No., Type, Brand, Model Year (also machines not in Fleet.csv) */
  if (vt && vt.has("Vehicle No.", "Vehicle No")) vt.rows.forEach((r) => {
    const n = vt.get(r, "Vehicle No.", "Vehicle No"); if (!/^\d{1,7}$/.test(n)) return;
    const plate = String(+n), type = vt.get(r, "Type").trim(), brand = vt.get(r, "Brand").trim(), yr = vt.get(r, "Model Year").trim();
    const k0 = byPlate[plate];
    /* p680 (Irwin): merge with the fleet vehicle only when they match (brand or type is in the Fleet.csv name);
       otherwise list the Vehicle.csv row on its own and flag it (costs stay on the fleet vehicle with that plate) */
    const nm = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const same = (o) => [brand, type].some((t) => { const w = nm(t).slice(0, 4); return w.length >= 3 && nm(o.what).indexOf(w) >= 0; });
    if (k0 && same(V[k0])) { const o = V[k0]; o.type = type; o.brand = brand; if (!o.year) o.year = yr; return; }
    const k = k0 ? "X" + plate : "V" + plate;
    V[k] = { k, fleet: "", plate, type, brand, year: yr, loc: "Not in fleet list", lines: [], amt: 0, known: true,
      what: [type.replace(/\s*-\s*$/, ""), brand].filter(Boolean).join(" · ").toUpperCase(), clash: k0 ? V[k0].fleet : "" };
    if (!k0) byPlate[plate] = k;
  });
    return { V, byFleet, byPlate };
  }

  IbaReports.add({
    id: "vehicle",
    need: "reports-vehicle",
    icon: "VH",
    name: "Vehicle costs",
    desc: "One vehicle: cost per year + recent POs, or all vehicles",
    keywords: ["vehicle", "vehicles", "veh", "fleet", "fleet no", "car", "cars", "plate", "vehicle cost", "vehicle report", "fleet report"],
    inputs: [
      { key: "veh", label: "a vehicle", ask: "Which vehicle? Search below and pick it, or open the full list.",
        hint: "Type a plate or fleet no., or open the Vehicle & fleet list.", extract: vehFrom, choices: [{ label: "Vehicle & fleet list", value: "list" }],
        searchHint: "Search: plate, fleet no., type or brand (e.g. coaster, 2065, hilux)",
        /* p681 (Irwin): search box with a drop-down of every vehicle (Fleet.csv + Vehicle.csv) */
        search: async (x) => {
          const [fl, vt] = await Promise.all(["Fleet", "Vehicle"].map(x.load));
          if (!fl && !(vt && vt.has("Fleet"))) return [];
          const { V } = readLists(fl, vt);
          return Object.values(V).filter((v) => v.known && !v.clash)
            .sort((a, b) => (a.fleet || "~").localeCompare(b.fleet || "~") || (+a.plate - +b.plate))
            .map((v) => ({ value: v.fleet || v.plate, label: (v.fleet ? v.fleet + " · " : "") + (v.plate ? "Plate " + v.plate : ""), sub: [v.what, v.year].filter(Boolean).join(" · ") }));
        } }],

    async build(x, args) {
      const [ec, pv, fl, vt] = await Promise.all(["Ecost", "POVALUE2", "Fleet", "Vehicle"].map(x.load));
      if (!ec) return { error: "I can't find Ecost.csv in the CSV folder." };
      if (!(vt && vt.has("Fleet")) && !fl) return { error: "I can't find Vehicle.csv (with a Fleet column) in the CSV folder." };

      const { V, byFleet, byPlate } = readLists(fl, vt);

      const PVD = {};
      if (pv) pv.rows.forEach((r) => { PVD[pv.get(r, "PO")] = pv.get(r, "Order Date"); });

      let multi = 0; const hits = [];
      const POS = {}, PK = {};                                   // p692: per PO: lines, 203xx lines; lines naming each vehicle
      ec.rows.forEach((r) => {
        const po0 = ec.get(r, "PO #"), part = String(ec.get(r, "Part #") || "").trim(), is203 = /^203/.test(part);
        const st = POS[po0] = POS[po0] || { n: 0, n203: 0 }; st.n++; if (is203) st.n203++;
        const t = ec.get(r, "Comment Text");                    // Irwin: only Comment Text names the vehicle
        if (!t) return;
        const keys = [];
        for (const m of t.matchAll(FRE)) if (byFleet[m[1]]) keys.push(byFleet[m[1]]);
        for (const m of t.matchAll(NRE)) if (byPlate[m[1]]) keys.push(byPlate[m[1]]);
        for (const m of t.matchAll(VRE)) {
          const p = String(+m[1]);                              // 004735 = 4735
          if (byPlate[p]) keys.push(byPlate[p]);
          else if (p.length >= 4 && !/total\s*$/i.test(t.slice(0, m.index))) keys.push("V" + p);
        }
        for (const m of t.matchAll(FLABEL)) if (!byFleet[m[1]]) keys.push("F" + m[1]);
        const uniq = [...new Set(keys)]; if (!uniq.length) return;
        /* p684: a line naming several vehicles is shared equally between them (each gets amount / N) */
        const ks = uniq.some((u) => V[u] && V[u].known) ? uniq.filter((u) => V[u] && V[u].known) : uniq;
        ks.forEach((k) => { PK[po0 + "|" + k] = (PK[po0 + "|" + k] || 0) + 1; });
        hits.push({ r, t, ks, part, is203, po: po0 });
      });
      /* p689 (Irwin): only Part # 203xx (vehicle items) count. p692 exemption (Irwin): a line with another Part # also counts
         only when most lines of its PO are 203xx AND every line of that PO names the same vehicle (plate or fleet no.).
         So a 1-line insurance PO (20102) never counts. */
      const okPo = (po, k) => { const st = POS[po]; return !!st && st.n203 * 2 > st.n && PK[po + "|" + k] === st.n; };
      hits.forEach(({ r, t, ks: ks0, part, is203, po }) => {
        const ks = is203 ? ks0 : ks0.filter((k) => okPo(po, k));
        if (!ks.length) return;
        if (ks.length > 1) multi++;
        const dt = toDate(PVD[po], x) || toDate(ec.get(r, "Order Date"), x);
        ks.forEach((k) => {
        if (!V[k]) V[k] = { k, fleet: k[0] === "F" ? k.slice(1) : "", plate: k[0] === "V" ? k.slice(1) : "", what: "", year: "", loc: "Not in Fleet.csv / Vehicle.csv", lines: [], amt: 0 };
        const full = x.num(ec.get(r, "Line Amount")), amt = full / ks.length;
        V[k].lines.push({ po, dt, line: ec.get(r, "Line #"), site: ec.get(r, "Project #"), sup: ec.get(r, "Name"), desc: ec.get(r, "Description"),
          note: t.replace(/\s+/g, " ").trim(), cls: ec.get(r, "Class Description"), act: ec.get(r, "Activity Name") || "No activity", amt, share: ks.length, full, part, ex: !is203 });
        V[k].amt += amt;
        });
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
      /* p693 (Irwin): the running cost year stays open until the end of January (late bills of Dec are still being booked);
         every year before it is closed and shown as one accumulated "Up to <year>" total */
      const CY = NM === 0 ? NY - 1 : NY;
      const sumBefore = (v, y) => v.lines.reduce((s, l) => { const z = yearOf(l); return s + (z && z < y ? l.amt : 0); }, 0);
      const want = String(args.veh || "list");

      /* ---------- one vehicle: vehicle page ---------- */
      if (want !== "list") {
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
          yRows += "<tr" + (y === CY ? " class=\"vh-cur\"" : "") + "><td><b>" + y + "</b>" + (y === CY ? " <em>current</em>" : "") + "</td><td class=\"r\">" + o.pos.size + "</td><td class=\"r\">" + o.n +
            "</td><td><span class=\"vh-bar\"><i style=\"width:" + (mx ? Math.round(o.amt / mx * 100) : 0) + "%\"></i></span></td><td class=\"r\"><b>" + m(o.amt) + "</b></td></tr>";
        }
        const allPos = new Set(v.lines.map((l) => l.po));
        /* by PO */
        const P = {}; const order = [];
        v.lines.forEach((l) => { if (!P[l.po]) { P[l.po] = { po: l.po, dt: l.dt, site: l.site, sup: l.sup, lines: [], amt: 0 }; order.push(l.po); } P[l.po].lines.push(l); P[l.po].amt += l.amt; });
        const poRow = (p, old) => {
          /* p676 (Irwin: nested table "ugly"): lines are plain sub-rows of the same table, amount under PO total */
          const ls = p.lines.map((l) => "<tr class=\"vh-ln\"><td></td><td>Line " + x.esc(l.line) + "</td><td colspan=\"4\">" + x.esc(l.cls) + (l.ex ? " <span class=\"vh-shr\">Part # " + x.esc(l.part) + " (PO mostly 203xx, all lines this vehicle)</span>" : "") + (l.share > 1 ? " <span class=\"vh-shr\">shared by " + l.share + " vehicles (line " + m(l.full) + ")</span>" : "") + "</td><td class=\"r\">" + m(l.amt) + "</td></tr>").join("");
          return "<tbody class=\"vh-po" + (old ? " vh-old\" hidden" : "\"") + "><tr class=\"vh-por\" onclick=\"this.parentNode.classList.toggle('op')\" title=\"Show / hide the lines\"><td class=\"c\"><span class=\"vh-tg\"></span></td><td>" + x.esc(dTxt(p.dt)) + "</td><td><b>" + x.esc(p.po) +
            "</b></td><td>" + x.esc(p.sup) + "</td><td>" + x.esc(p.site) + "</td><td class=\"r\">" + p.lines.length + "</td><td class=\"r\"><b>" + m(p.amt) + "</b></td></tr>" +
            ls + "</tbody>";
        };
        const recent = order.filter((po) => P[po].dt && +P[po].dt >= from).reverse();   // newest first
        const older = order.filter((po) => !(P[po].dt && +P[po].dt >= from)).reverse();
        const rSum = recent.reduce((s, po) => s + P[po].amt, 0);
        const thead = "<thead><tr><th></th><th>PO date</th><th>PO #</th><th>Supplier</th><th>Site</th><th class=\"r\">Lines</th><th class=\"r\">PO total (this vehicle)</th></tr></thead>";
        const tog = "var t=this.closest('.vh-hist').querySelector('table');";
        /* p684 (Irwin): cost by Activity Name, each with the sites it was spent on */
        const A = {};
        v.lines.forEach((l) => {
          const o = A[l.act] = A[l.act] || { n: l.act, t: 0, y1: 0, y0: 0, S: {} };
          const st = o.S[l.site || "-"] = o.S[l.site || "-"] || { n: l.site || "-", t: 0, y1: 0, y0: 0, P: {} };
          /* p712 (martin): which POs make up the activity cost, per site */
          const pp = st.P[l.po] = st.P[l.po] || { n: l.po, sup: l.sup, dt: l.dt, t: 0, y1: 0, y0: 0 };
          const y = yearOf(l);
          [o, st, pp].forEach((q) => { q.t += l.amt; if (y === CY) q.y0 += l.amt; if (y && y < CY) q.y1 += l.amt; });
        });
        const acts = Object.values(A).sort((a, b) => b.t - a.t);
        const actRows = acts.map((o) => "<tbody class=\"vh-ag\" onclick=\"this.classList.toggle('op')\"><tr class=\"vh-ah\"><td><i class=\"vh-car\">&#9656;</i><b>" + x.esc(o.n) + "</b> <span class=\"vh-sc\">" + Object.keys(o.S).length + " site" + (Object.keys(o.S).length === 1 ? "" : "s") + "</span></td><td class=\"r\">" + m(o.y1) + "</td><td class=\"r\">" + m(o.y0) + "</td><td class=\"r\"><b>" + m(o.t) + "</b></td></tr>" +
          Object.values(o.S).sort((a, b) => b.t - a.t).map((st) => "<tr class=\"vh-as\"><td>Site " + x.esc(st.n) + "</td><td class=\"r\">" + m(st.y1) + "</td><td class=\"r\">" + m(st.y0) + "</td><td class=\"r\">" + m(st.t) + "</td></tr>" +
            Object.values(st.P).sort((a, b) => b.t - a.t).map((pp) => "<tr class=\"vh-ap\"><td>PO <b>" + x.esc(pp.n) + "</b> <span class=\"vh-sc\">" + x.esc(pp.sup || "") + (pp.dt ? " · " + x.esc(dTxt(pp.dt)) : "") + "</span></td><td class=\"r\">" + m(pp.y1) + "</td><td class=\"r\">" + m(pp.y0) + "</td><td class=\"r\">" + m(pp.t) + "</td></tr>").join("")).join("") + "</tbody>").join("");
        const actHtml = "<h3 class=\"vh-h\">Cost by activity <span class=\"vh-act\"><button type=\"button\" onclick=\"var t=this.closest('h3').nextElementSibling,o=this.textContent.indexOf('Expand')===0;[].forEach.call(t.querySelectorAll('.vh-ag'),function(b){b.classList.toggle('op',o)});this.textContent=o?'Collapse sites':'Expand sites'\">Expand sites</button></span></h3><table class=\"vh-t vh-at\"><thead><tr><th>Activity (click for sites)</th><th class=\"r\">Up to " + (CY - 1) + "</th><th class=\"r\">" + CY + "</th><th class=\"r\">All years</th></tr></thead>" + actRows +
          "<tbody><tr class=\"vh-tot\"><td>Total</td><td class=\"r\">" + m(sumBefore(v, CY)) + "</td><td class=\"r\">" + m(sumY(v, CY)) + "</td><td class=\"r\">" + m(v.amt) + "</td></tr></tbody></table>";
        const hist = "<div class=\"vh-hist\"><h3 class=\"vh-h\">Cost history by PO · " + monTxt +
          "<span class=\"vh-act\"><button type=\"button\" onclick=\"" + tog + "var o=t.querySelectorAll('.vh-po:not([hidden])');var all=[].every.call(o,function(b){return b.classList.contains('op')});[].forEach.call(o,function(b){b.classList.toggle('op',!all)})\">Expand all</button>" +
          (older.length ? "<button type=\"button\" onclick=\"" + tog + "var h=this.textContent.indexOf('Show')===0;[].forEach.call(t.querySelectorAll('.vh-old'),function(b){b.hidden=!h});t.classList.toggle('vh-show',h);this.textContent=h?'Hide older POs':'Show older POs (" + older.length + ")'\">Show older POs (" + older.length + ")</button>" : "") + "</span></h3>" +
          (recent.length ? "" : "<p class=\"vh-empty\">No costs in " + monTxt + ".</p>") +
          "<table class=\"vh-t" + (recent.length ? "" : " vh-none-yet") + "\">" + thead + recent.map((po) => poRow(P[po])).join("") + older.map((po) => poRow(P[po], true)).join("") +
          "<tbody><tr class=\"vh-tot\"><td></td><td colspan=\"5\">Total " + monTxt + " (" + recent.length + " PO" + (recent.length === 1 ? "" : "s") + ")</td><td class=\"r\">" + m(rSum) + "</td></tr></tbody></table></div>";
        const sites = new Set(v.lines.map((l) => l.site)).size;
        const fact = (l, val) => "<div class=\"vh-fact\"><div class=\"vh-lab\">" + l + "</div><div class=\"vh-val\">" + x.esc(val || "-") + "</div></div>";
        const kpi = (l, val) => "<div class=\"vh-kpi\"><span>" + l + "</span><b>" + val + "</b></div>";
        /* p683: real photo from "Vehicle photos": named by plate or fleet no. first, else by model (HILUX.jpg, COASTER.jpg), else the drawing */
        let picHtml = pic((v.what || "") + " " + (v.type || "") + " " + (v.brand || ""));
        try {
          const ph = await x.photos(), al = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          const own = ph.find((f) => (v.plate && f.n === al(v.plate)) || (v.fleet && f.n === al(v.fleet)));
          const desc = al([v.what, v.type, v.brand].join(" "));
          const mod = own ? null : ph.filter((f) => f.n.length >= 3 && !/^\d+$/.test(f.n) && desc.indexOf(f.n) >= 0).sort((a, b) => b.n.length - a.n.length)[0];
          const f = own || mod, url = f && await f.url();
          if (url) picHtml = "<img class=\"vh-photo\" src=\"" + url + "\" alt=\"" + x.esc(f.name) + "\"><div class=\"vh-phcap\">" + (own ? "Photo of this vehicle" : "Model photo (" + x.esc(f.name) + ")") + "</div>";
        } catch (e) { console.error(e); }
        const title = "Vehicle costs - " + label(v);
        const html = "<div class=\"cc-page vh-page\">" + head("Vehicle Cost Report", "All years · Epicor data as of " + x.esc(asOf) + " · QAR") +
          "<div class=\"vh-hero\"><div><div class=\"vh-plate\"><i>QATAR</i><b>" + x.esc(v.plate || "?") + "</b></div>" +
          "<div class=\"vh-lab\">Vehicle</div><div class=\"vh-val vh-name\">" + x.esc((v.what || "Not in Fleet.csv / Vehicle.csv") + (v.brand && v.what && v.what.toUpperCase().indexOf(v.brand.toUpperCase()) < 0 ? " · " + v.brand.toUpperCase() : "")) + "</div>" +
          "<div class=\"vh-facts\">" + fact("Fleet No.", v.fleet) + fact("Model year", v.year) + (v.driver !== undefined ? fact("Group", (v.loc || "").replace(/\s*\(.*\)$/, "")) : fact("Location", v.loc)) + fact("Sites used", String(sites)) + "</div></div>" +
          "<div>" + picHtml + (v.driver ? "<div class=\"vh-drv\"><svg viewBox=\"0 0 24 24\" width=\"18\" height=\"18\"><circle cx=\"12\" cy=\"8\" r=\"4\" fill=\"#F7C948\"/><path d=\"M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7\" fill=\"#F7C948\"/></svg><span>Driver</span><b>" +
            x.esc(v.driver.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())) + "</b></div>" : "") + "</div></div>" +
          "<div class=\"vh-kpis\">" + kpi("Total cost", m(v.amt)) + kpi(CY + " (current)", m(sumY(v, CY))) + kpi("Up to " + (CY - 1), m(sumBefore(v, CY))) + kpi("POs / lines", allPos.size + " / " + v.lines.length) + "</div>" +
          "<h3 class=\"vh-h\">Cost per year</h3><table class=\"vh-t vh-yt\"><thead><tr><th>Year</th><th class=\"r\">POs</th><th class=\"r\">Lines</th><th style=\"width:38%\"></th><th class=\"r\">Cost</th></tr></thead><tbody>" + yRows +
          "<tr class=\"vh-tot\"><td>Total</td><td class=\"r\">" + allPos.size + "</td><td class=\"r\">" + v.lines.length + "</td><td></td><td class=\"r\">" + m(v.amt) + "</td></tr></tbody></table>" +
          actHtml + hist +
          "<p class=\"cc-note\">Ecost lines with Part # 203xx (vehicle items; other Part #s only when most lines of the PO are 203xx and every line names this vehicle) whose Comment Text names this vehicle (plate or fleet no.). PO date from POVALUE2. Click a PO to show its lines.</p></div>";
        const csv = [["Fleet No.", "Plate", "Vehicle", "PO date", "PO", "Line #", "Site", "Supplier", "Part #", "Class Description", "Activity Name", "Description", "Comment Text", "Shared by vehicles", "Line Amount (this vehicle)"]];
        v.lines.forEach((l) => csv.push([v.fleet, v.plate, v.what, dTxt(l.dt), l.po, l.line, l.site, l.sup, l.part, l.cls, l.act, l.desc, l.note, l.share > 1 ? l.share : "", l.amt.toFixed(2)]));
        csv.push(["", "", "", "", "Total", "", "", "", "", "", "", "", "", "", v.amt.toFixed(2)]);
        return { title, html, csv: { name: title.replace(/[\\/:*?"<>|]/g, " ") + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
          note: title + " ready: total QAR " + m(v.amt) + ", " + CY + " QAR " + m(sumY(v, CY)) + ", " + recent.length + " PO" + (recent.length === 1 ? "" : "s") + " in " + monTxt + "." };
      }

      /* ---------- p679 (Irwin): Vehicle & fleet list - no costs, click a vehicle for its page ---------- */
      const cnt = {}; Object.values(V).forEach((v) => { cnt[v.k] = v.lines.length; });
      const GROUPS = {}; Object.values(V).filter((v) => v.known).forEach((v) => (GROUPS[v.loc] = GROUPS[v.loc] || []).push(v));
      const order = Object.keys(GROUPS).sort((a, b) => (a === "Not in fleet list") - (b === "Not in fleet list") || a.localeCompare(b));
      const title = "Vehicle & fleet list";
      const csv = [["Group", "Fleet No.", "Plate", "Vehicle", "Brand", "Model year", "Ecost lines"]];
      let body = "", n = 0;
      order.forEach((g) => {
        const list = GROUPS[g].sort((a, b) => (a.fleet || "~").localeCompare(b.fleet || "~") || (+a.plate - +b.plate));
        body += "<tr class=\"pb-act\"><td colspan=\"6\">" + x.esc(g === "Not in fleet list" ? "Other vehicles and machines (Vehicle.csv only, no fleet no.)" : g) + " <span>" + list.length + "</span></td></tr>";
        list.forEach((v) => {
          n++;
          if (v.clash) {                                   // same plate as a fleet vehicle, but a different vehicle
            body += "<tr class=\"vh-clash\"><td>-</td><td>" + x.esc(v.plate) + "</td><td>" + x.esc(v.what) + "<div class=\"vh-note\">Same plate as Fleet " + x.esc(v.clash) +
              " but a different vehicle: check Fleet.csv / Vehicle.csv. Costs with this plate show on the fleet vehicle.</div></td><td>" + x.esc(v.brand || "") + "</td><td>" + x.esc(v.year || "") + "</td><td class=\"r\">-</td></tr>";
            csv.push([g, "", v.plate, v.what + " (same plate as Fleet " + v.clash + ")", v.brand || "", v.year || "", ""]);
            return;
          }
          const run = x.esc(JSON.stringify({ id: "vehicle", args: { veh: v.fleet || v.plate } }));
          body += "<tr class=\"cc-go\" data-run=\"" + run + "\" title=\"Open the vehicle page\"><td>" + x.esc(v.fleet || "-") + " <span class=\"cc-arrow\">›</span></td><td>" + x.esc(v.plate || "-") +
            "</td><td>" + x.esc(v.what) + "</td><td>" + x.esc(v.brand || "") + "</td><td>" + x.esc(v.year || "") + "</td><td class=\"r\">" + (cnt[v.k] || "-") + "</td></tr>";
          csv.push([g, v.fleet, v.plate, v.what, v.brand || "", v.year || "", cnt[v.k] || 0]);
        });
      });
      if (!n) return { error: "Fleet.csv / Vehicle.csv have no vehicles." };
      const html = "<div class=\"cc-page\">" + head("Vehicle & fleet list", (vt && vt.has("Fleet") ? "Vehicle.csv (CSV folder)" : "Fleet.csv + Vehicle.csv (CSV folder)") + " · Ecost as of " + x.esc(asOf)) +
        "<div class=\"cb-h\"><b>" + n + " vehicles</b><span class=\"cb-hc\">Click a vehicle for its cost page</span></div>" +
        "<table class=\"cc-t cb-t vh-st\"><thead><tr><th>Fleet No.</th><th>Plate</th><th>Vehicle</th><th>Brand</th><th>Model year</th><th class=\"r\">Ecost lines</th></tr></thead><tbody>" + body + "</tbody></table>" +
        "<p class=\"cc-note\">Ecost lines = how many Ecost lines name this vehicle in Comment Text (- = none yet).</p></div>";
      return { title, html, csv: { name: title.replace(/&/g, "and") + ".csv", text: "\ufeff" + csv.map((r) => r.map(q).join(",")).join("\r\n") },
        note: title + ": " + n + " vehicles. Click one for its cost page." };
    },
  });
})();
