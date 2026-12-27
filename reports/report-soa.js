/* Report: PO statement of account (martin, 18.0.0 p738, sample approved 26-Dec-2026).
 * One PO: vendor, scope, site + project name highlighted; PO value, delivered (SRV / DN), already with Accounts,
 * delivered but not yet with Accounts, remaining balance = PO value - delivered (martin's pick).
 * "With Accounts" = invoice status With Accounts or Paid. The report never says "paid": payment is not confirmed
 * in the system (Finance's payment mails are not fully reliable).
 * Sources: POVALUE2 (header), Ecost (lines, delivered), Site (project name), ECommit2 / ECommit (packing slips = DN),
 * invoice records invoice_entries/<PO> through the app (ibaReportsBot.poInvoices), only when opened inside the app.
 */
(function () {
  "use strict";
  const LOGO = "../logo%20(1).png";
  const poFrom = (text) => { const m = String(text).match(/\b(\d{4,6})\b/); return m ? m[1] : ""; };
  const key = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function dateNum(v) {                       // 19-Dec-26 or 10-14-26 -> sortable number
    const s = String(v || "").trim(); let m;
    const y = (t) => (t.length === 2 ? 2000 + +t : +t);
    if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) return y(m[3]) * 1e4 + (MON[m[2].toLowerCase()] || 0) * 100 + +m[1];
    if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/))) return y(m[3]) * 1e4 + (+m[1] - 1) * 100 + +m[2];
    return 0;
  }
  const WITH_ACC = /with\s*accounts?|^paid$/i;
  const DEAD = /cancel|reject|void|deleted/i;
  /* a packing slip like 6.13E+11 written by Excel -> the full number (same as the app's ECommit reader) */
  function slipText(s) {
    let t = String(s || "").trim();
    if (/e\+/i.test(t)) { const n = Number(t); if (!isNaN(n)) t = n.toLocaleString("fullwide", { useGrouping: false }); }
    return t;
  }

  IbaReports.add({
    id: "soa",
    need: "reports-status",
    icon: "SA",
    name: "PO statement of account",
    desc: "One PO: delivered, with Accounts, balance",
    keywords: ["statement of account", "statement of accounts", "account statement", "po statement", "statement", "soa", "po status"],
    files: ["POVALUE2", "Ecost", "Site", "ECommit2", "ECommit"],
    inputs: [{ key: "po", label: "a PO number", ask: "Which PO? Type the PO number, or part of the vendor name, site or project.", hint: "Type the number, e.g. 67867.", extract: poFrom,
      /* p760 (martin): find the PO by vendor (any part of the name), site or project when the number is not known */
      searchFromText: true, searchTop: 5,
      searchHint: "Search: vendor, PO no., site or project (e.g. fahad, 62600, M40)",
      searchAsk: "Latest POs that match (newest on top). Pick one, or See more for older ones:",
      searchNone: "Nothing matches. Try another part of the vendor name, or type the PO number.",
      search: async (x) => {
        const [hdrT, siteT] = await Promise.all([x.load("POVALUE2"), x.load("Site")]);
        if (!hdrT) return [];
        const proj = {}; if (siteT) siteT.rows.forEach((r) => { proj[siteT.get(r, "Warehouse").toUpperCase()] = siteT.get(r, "Description"); });
        const seen = new Set(), out = [];
        hdrT.rows.forEach((r) => {
          const po = hdrT.get(r, "PO"); if (!po || seen.has(po)) return; seen.add(po);
          const site = hdrT.get(r, "Project ID").toUpperCase(), d = hdrT.get(r, "Order Date");
          out.push({ value: po, dn: dateNum(d), label: "PO " + po + " · " + hdrT.get(r, "Supplier Name"),
            sub: [site ? "Site " + site + (proj[site] ? " " + proj[site] : "") : "", x.niceDate(d), "QAR " + x.money(hdrT.get(r, "Amount")), /^(true|yes|1)$/i.test(hdrT.get(r, "Open")) ? "Open" : "Closed"].filter(Boolean).join(" · ") });
        });
        return out.sort((a, b) => b.dn - a.dn || +b.value - +a.value);
      } }],

    async build(x, args) {
      const po = args.po;
      const [hdrT, lineT, siteT, ec2T, ecT] = await Promise.all(["POVALUE2", "Ecost", "Site", "ECommit2", "ECommit"].map(x.load));
      if (!hdrT && !lineT) return { error: "I can't find POVALUE2.csv or Ecost.csv in the CSV folder." };
      const h = hdrT && hdrT.find("PO", po);
      const lines = lineT ? lineT.where("PO #", po).sort((a, b) => x.num(lineT.get(a, "Line #")) - x.num(lineT.get(b, "Line #"))) : [];
      if (!h && !lines.length) return { error: "PO " + po + " is not in POVALUE2.csv or Ecost.csv. Check the number, or the CSV may be older than the PO." };
      const g = (n) => (h ? hdrT.get(h, n) : "");
      const l0 = (n) => (lines[0] ? lineT.get(lines[0], n) : "");
      const vendor = g("Supplier Name") || l0("Name");
      const proj = (g("Project ID") || l0("Project #")).toUpperCase();
      const site = siteT && proj ? siteT.find("Warehouse", proj) : null;
      const projName = site ? siteT.get(site, "Description") : "";
      const date = g("Order Date") || l0("Order Date");
      const openTxt = h ? (/^(true|yes|1)$/i.test(g("Open")) ? "Open" : "Closed") : (/^(true|yes|1)$/i.test(l0("Open")) ? "Open" : "Closed");

      /* PO lines: same value rule as PO status (Ecost lines when there are any, else POVALUE2 amount) */
      let lineSum = 0, delSum = 0;
      const lineRows = lines.map((r, i) => {
        const amt = x.num(lineT.get(r, "Line Amount")), del = x.num(lineT.get(r, "Delivered Amount"));
        lineSum += amt; delSum += del;
        return { n: lineT.get(r, "Line #") || i + 1, d: lineT.get(r, "Description"), c: lineT.get(r, "Comment Text"), amt, del };
      });
      const value = lines.length ? lineSum : x.num(g("Amount"));

      /* deliveries = packing slips (DN) received in Epicor; ECommit2 is the fuller list, ECommit when it has nothing */
      let ecRows = [], ecTab = null;
      for (const t of [ec2T, ecT]) { if (!t) continue; const r = t.where("PO", po); if (r.length) { ecRows = r; ecTab = t; break; } }
      const dnMap = new Map();
      ecRows.forEach((r) => {
        const slip = slipText(ecTab.get(r, "Packing Slip")); if (!slip) return;
        const d = ecTab.get(r, "Date") || ecTab.get(r, "Sys Date");
        const o = dnMap.get(slip) || { slip, date: d, dn: dateNum(d), amt: 0 };
        o.amt += x.num(ecTab.get(r, "Extended Cost"));
        if (dateNum(d) && (!o.dn || dateNum(d) < o.dn)) { o.date = d; o.dn = dateNum(d); }
        dnMap.set(slip, o);
      });
      const dns = Array.from(dnMap.values()).sort((a, b) => a.dn - b.dn || a.slip.localeCompare(b.slip));
      const dnSum = dns.reduce((s, d) => s + d.amt, 0);
      const delivered = lines.length ? delSum : dnSum;

      /* invoices from the app (inside the app only) */
      let invs = null, invErr = "";
      if (x.host && x.host.poInvoices) { try { invs = await x.host.poInvoices(po); } catch (e) { invErr = "Invoice records could not load."; } }
      const live = (invs || []).filter((i) => !DEAD.test(String(i.status || "")) && !/^epicor/i.test(String(i.status || "")));
      const ival = (i) => x.num(i.invValue || i.invoiceValue || i.amount);
      const used = new Set();
      /* invoice no. = packing slip (Find packing slip / ECommit); exact matches first, then one contains the other */
      [true, false].forEach((exact) => dns.forEach((d) => {
        if (d.inv) return;
        const k = key(d.slip); if (!k || (!exact && k.length < 4)) return;
        const hit = live.find((i) => { if (used.has(i)) return false; const n = key(i.invNumber); return exact ? n === k : n.length >= 4 && (n.includes(k) || k.includes(n)); });
        if (hit) { used.add(hit); d.inv = hit; }
      }));
      const loose = live.filter((i) => !used.has(i));
      const accSum = live.filter((i) => WITH_ACC.test(String(i.status || "").trim())).reduce((s, i) => s + ival(i), 0);
      const notAcc = Math.max(0, delivered - accSum);
      const left = value - delivered;

      const tag = (i) => {
        if (!i) return invs ? "<span class=\"soa-tag n\">Not invoiced yet</span>" : "<span class=\"soa-tag n\">—</span>";
        const st = String(i.status || "").trim();
        return WITH_ACC.test(st) ? "<span class=\"soa-tag a\">With Accounts</span>" : "<span class=\"soa-tag p\">" + x.esc(st || "No status") + "</span>";
      };
      const pct = (v) => (value > 0 ? Math.max(0, Math.min(100, (v / value) * 100)) : 0);
      const accBar = Math.min(accSum, delivered);
      const B = [["#1A8FA0", accBar, "With Accounts"], ["#E9A23B", notAcc, "Delivered, not with Accounts"], ["#cfcfcf", Math.max(0, left), "Not delivered yet"]];

      const scopes = [];
      lineRows.forEach((l) => { const t = (l.d || "").trim(); if (t && !scopes.some((s) => s.toLowerCase() === t.toLowerCase())) scopes.push(t); });
      let scope = scopes.slice(0, 3).join(" · ");
      if (scopes.length > 3) scope += " · +" + (scopes.length - 3) + " more";
      if (!scope) scope = "No PO lines in Ecost.csv";

      const tile = (label, v, cls) => "<div class=\"" + (cls || "") + "\"><small>" + label + "</small><b>" + x.money(v) + "</b></div>";
      let run = value;
      const dnHtml = dns.length
        ? "<tr><td colspan=\"6\"><b>PO value</b></td><td class=\"r\"><b>" + x.money(value) + "</b></td></tr>" +
          dns.map((d) => { run -= d.amt; return "<tr><td>" + x.esc(x.niceDate(d.date)) + "</td><td>" + x.esc(d.slip) + "</td><td>" + x.esc((d.inv && d.inv.srvName) || "") + "</td><td class=\"r\">" + x.money(d.amt) + "</td><td>" + x.esc((d.inv && d.inv.invNumber) || "—") + "</td><td>" + tag(d.inv) + "</td><td class=\"r\">" + x.money(run) + "</td></tr>"; }).join("")
        : "<tr><td colspan=\"7\" class=\"soa-empty\">No packing slips (DN) for this PO in ECommit2.csv / ECommit.csv.</td></tr>";
      const looseHtml = loose.length
        ? "<h3>Invoices on this PO without a matching DN</h3><table class=\"soa-t\"><thead><tr><th>Invoice no.</th><th>Invoice date</th><th class=\"r\">Amount</th><th>Where it is</th></tr></thead><tbody>" +
          loose.map((i) => "<tr><td>" + x.esc(i.invNumber || i.invEntryID || "—") + "</td><td>" + x.esc(i.invoiceDate || "") + "</td><td class=\"r\">" + x.money(ival(i)) + "</td><td>" + tag(i) + "</td></tr>").join("") + "</tbody></table>"
        : "";
      const invNote = invs ? "" : "<div class=\"soa-warn\">" + (invErr || "Invoice status shows only when the Reports bot is opened inside the invoice app.") + " With Accounts is 0.00 here.</div>";
      const dnNote = lines.length && dns.length && Math.abs(dnSum - delSum) > 0.5
        ? "<div class=\"soa-warn\">The DN list adds up to " + x.money(dnSum) + ", Ecost says delivered " + x.money(delSum) + ". The figures above use Ecost.</div>" : "";

      const foot = (n) => "<div class=\"soa-foot\"><span>PO " + x.esc(po) + " · " + x.esc(vendor) + (proj ? " · Site " + x.esc(proj) : "") + "</span><span>Page " + n + " of 2</span></div>";
      const html =
        "<div class=\"soa-page\">" +
        "<div class=\"soa-top\"><div><img src=\"" + LOGO + "\" alt=\"IBA\"><h1>PO Statement of Account</h1>" +
        "<div class=\"soa-sub\">Epicor CSV " + x.esc(lineT && lineT.modified ? lineT.modified.toLocaleDateString("en-GB") : "") + " · printed " + x.esc(new Date().toLocaleDateString("en-GB")) + "</div></div>" +
        "<table class=\"soa-meta\"><tr><td>PO No.</td><td class=\"v\">" + x.esc(po) + "</td></tr><tr><td>PO date</td><td class=\"v\">" + x.esc(x.niceDate(date)) + "</td></tr>" +
        "<tr><td>PO status</td><td class=\"v\">" + openTxt + "</td></tr></table></div>" +
        "<div class=\"soa-hl\"><div><small>Vendor</small><b>" + x.esc(vendor || "—") + "</b></div>" +
        "<div><small>Site · Project name</small><b>" + x.esc((proj ? "Site " + proj : "—") + (projName ? " · " + projName : "")) + "</b></div>" +
        "<div class=\"wide\"><small>Scope</small><b>" + x.esc(scope) + "</b></div></div>" +
        "<div class=\"soa-sum\">" + tile("PO value", value) + tile("Delivered (SRV / DN)", delivered) + tile("Already with Accounts", accSum, "acc") +
        tile("Delivered, not yet with Accounts", notAcc, "gap") + tile("Remaining balance (PO value − delivered)", left, "bal") + "</div>" +
        "<div class=\"soa-bar\">" + B.map((b) => "<i style=\"background:" + b[0] + ";width:" + pct(b[1]) + "%\"></i>").join("") + "</div>" +
        "<div class=\"soa-leg\">" + B.map((b) => "<span style=\"--c:" + b[0] + "\">" + b[2] + " " + Math.round(pct(b[1])) + "%</span>").join("") + "<span class=\"q\">All amounts QAR</span></div>" +
        invNote + dnNote +
        "<h3>PO lines (scope)</h3><table class=\"soa-t" + (lineRows.length > 12 ? " many" : "") + "\"><thead><tr><th>Line</th><th>Description</th><th class=\"r\">Line amount</th><th class=\"r\">Delivered</th><th class=\"r\">Not delivered</th></tr></thead><tbody>" +
        (lineRows.length ? lineRows.map((l) => "<tr><td>" + x.esc(l.n) + "</td><td>" + x.esc(l.d) + (l.c ? "<div class=\"soa-cm\">" + x.esc(l.c) + "</div>" : "") + "</td><td class=\"r\">" + x.money(l.amt) + "</td><td class=\"r\">" + x.money(l.del) + "</td><td class=\"r\">" + x.money(l.amt - l.del) + "</td></tr>").join("") +
          "<tr class=\"tot\"><td></td><td>Total</td><td class=\"r\">" + x.money(lineSum) + "</td><td class=\"r\">" + x.money(delSum) + "</td><td class=\"r\">" + x.money(lineSum - delSum) + "</td></tr>"
          : "<tr><td colspan=\"5\" class=\"soa-empty\">No PO lines in Ecost.csv (value from POVALUE2).</td></tr>") + "</tbody></table>" +
        "<div class=\"soa-bot\"><div class=\"soa-fn\"><b>What \"With Accounts\" means</b><br>The invoice has reached Accounts / Finance (status With Accounts, or marked Paid). This report does not say whether it is paid, because payment is not confirmed in the system.<br><br>" +
        "<b>Where the figures come from</b><br>PO value: Ecost lines (POVALUE2 when the PO has no lines) · Delivered: Ecost · SRV / DN: " + x.esc(ecTab ? ecTab.file : "ECommit2") + " · Invoice and status: invoice records.</div>" +
        "<table class=\"soa-bal\"><tr><td>PO value</td><td class=\"v\">" + x.money(value) + "</td></tr><tr><td>Delivered (SRV / DN)</td><td class=\"v\">" + x.money(delivered) + "</td></tr>" +
        "<tr><td>Already with Accounts</td><td class=\"v\">" + x.money(accSum) + "</td></tr><tr class=\"k\"><td>Remaining balance<small>PO value − delivered: what the vendor can still deliver</small></td><td class=\"v\">" + x.money(left) + "</td></tr></table></div>" +
        foot(1) + "</div>" +
        /* p745 (martin): With Accounts note + balance box sit under the PO lines. p743: 2 pages - page 1 summary + PO lines, page 2 the deliveries */
        "<div class=\"soa-page p2\"><div class=\"soa-strip\"><b>PO " + x.esc(po) + "</b><span>" + x.esc(vendor || "") + "</span><span>" + x.esc((proj ? "Site " + proj : "") + (projName ? " · " + projName : "")) + "</span></div>" +
        "<h3>Deliveries (SRV / DN) and where each one is now</h3><table class=\"soa-t\"><thead><tr><th>Date</th><th>DN / packing slip</th><th>SRV</th><th class=\"r\">Delivered</th><th>Invoice no.</th><th>Where it is</th><th class=\"r\">PO balance after</th></tr></thead><tbody>" +
        dnHtml + "</tbody>" + (dns.length ? "<tfoot><tr><td colspan=\"3\">Total delivered</td><td class=\"r\">" + x.money(dnSum) + "</td><td colspan=\"2\">With Accounts " + x.money(accSum) + "</td><td class=\"r\">" + x.money(value - dnSum) + "</td></tr></tfoot>" : "") + "</table>" +
        looseHtml +
        foot(2) + "</div>";

      const q = (v) => "\"" + String(v == null ? "" : v).replace(/"/g, "\"\"") + "\"";
      const csv = "\ufeff" + [["PO", "Vendor", "Site", "Project", "Date", "DN / packing slip", "SRV", "Delivered", "Invoice no.", "Where it is"].map(q).join(",")]
        .concat(dns.map((d) => [po, vendor, proj, projName, x.niceDate(d.date), d.slip, (d.inv && d.inv.srvName) || "", d.amt.toFixed(2), (d.inv && d.inv.invNumber) || "",
          d.inv ? (WITH_ACC.test(String(d.inv.status || "").trim()) ? "With Accounts" : d.inv.status || "") : (invs ? "Not invoiced yet" : "")].map(q).join(","))).join("\r\n");
      return { title: "PO " + po + " statement of account", html, csv: { name: "PO " + po + " statement.csv", text: csv },
        note: "PO " + po + " statement ready: delivered QAR " + x.money(delivered) + ", with Accounts QAR " + x.money(accSum) + ", remaining QAR " + x.money(left) + "." };
    },
  });
})();
