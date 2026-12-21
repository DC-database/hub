/* Report: Purchase Order (same layout as the Epicor PO print, without signature/seal).
 * Header: POVALUE2. Lines: Ecost. Vendor: VendorEmail (+ Vendors). Project: Site. Contact: Site_Contacts. Unit: Item.
 */
(function () {
  "use strict";
  const LOGO = "../logo%20(1).png";

  function poFrom(text) {
    const m = String(text).match(/\b(\d{4,6})\b/);
    return m ? m[1] : "";
  }

  IbaReports.add({
    id: "po",
    need: "reports-po",
    icon: "PO",
    name: "Purchase Order",
    desc: "PO print like Epicor, by PO number",
    keywords: ["purchase order", "purchase orders", "po", "lpo", "p.o", "p.o."],
    files: ["POVALUE2", "Ecost", "VendorEmail", "Vendors", "Site", "Site_Contacts", "Item"],
    inputs: [{ key: "po", label: "a PO number", ask: "Which PO number?", hint: "Type the number, e.g. 67867.", extract: poFrom }],

    async build(x, args) {
      const po = args.po;
      const [hdrT, lineT, venT, ven2T, siteT, conT, itemT] = await Promise.all(
        ["POVALUE2", "Ecost", "VendorEmail", "Vendors", "Site", "Site_Contacts", "Item"].map(x.load));
      if (!hdrT) return { error: "I can't find POVALUE2.csv in the CSV folder." };
      if (!lineT) return { error: "I can't find Ecost.csv in the CSV folder." };

      const h = hdrT.find("PO", po);
      const lines = lineT.where("PO #", po)
        .sort((a, b) => x.num(lineT.get(a, "Line #")) - x.num(lineT.get(b, "Line #")));
      if (!h && !lines.length) return { error: "PO " + po + " is not in POVALUE2.csv or Ecost.csv. Check the number, or the CSV may be older than the PO." };

      const g = (n) => h ? hdrT.get(h, n) : "";
      const supId = g("Supplier ID") || (lines[0] ? lineT.get(lines[0], "Supplier ID") : "");
      const supName = g("Supplier Name") || (lines[0] ? lineT.get(lines[0], "Name") : "");
      const proj = g("Project ID") || (lines[0] ? lineT.get(lines[0], "Project #") : "");
      const date = g("Order Date") || (lines[0] ? lineT.get(lines[0], "Order Date") : "");
      const buyer = g("Buyer Name");
      const terms = h ? (hdrT.get(h, "Terms and Conditions", "Terms & Conditions", "Terms", "PO Comment", "Comment Text") || hdrT.getLike(h, /term|condition/i)) : "";

      const v = venT && venT.find("Supplier ID", supId);
      const v2 = ven2T && ven2T.find("Supplier ID", supId);
      const vv = (n) => v ? venT.get(v, n) : "";
      const vEmail = vv("Email Address") || vv("Email") || (v2 ? ven2T.get(v2, "Email") : "");

      const site = siteT && siteT.find("Warehouse", proj);
      const projName = site ? siteT.get(site, "Description") : "";
      const con = conT && buyer ? conT.rows.find((r) => conT.get(r, "Name").toLowerCase() === buyer.toLowerCase()) : null;

      let sub = 0;
      const rows = lines.map((r, i) => {
        const part = lineT.get(r, "Part #", "Part");
        const qty = lineT.get(r, "Quantity", "Qty", "Order Qty");
        const price = lineT.get(r, "Unit Price", "Unit Cost", "Price");
        const amt = x.num(lineT.get(r, "Line Amount", "Amount"));
        const it = itemT && part ? itemT.find("Part Code", part) : null;
        const uom = lineT.get(r, "UOM", "Unit") || (it ? itemT.get(it, "UOM") : "") || "Pcs";
        const cm = lineT.get(r, "Comment Text", "Line Comment", "Comment");
        sub += amt;
        return "<tr><td class=\"c\">" + (i + 1) + "</td>" +
          "<td>" + x.esc(part) + "<br>" + x.esc(lineT.get(r, "Group Description")) + "</td>" +
          "<td>" + x.esc(lineT.get(r, "Description")) + (cm ? "<div class=\"cm\">" + x.esc(cm) + "</div>" : "") + "</td>" +
          "<td class=\"r\">" + (qty !== "" ? x.money(qty) : "") + "</td>" +
          "<td class=\"c\">" + x.esc(uom) + "</td>" +
          "<td class=\"r\">" + (price !== "" ? x.money(price) : "") + "</td>" +
          "<td class=\"r\">" + x.money(amt) + "</td></tr>";
      }).join("");

      const kv = (k, val) => "<tr><td>" + k + "</td><td>: " + x.esc(val) + "</td></tr>";
      const html =
        "<div class=\"po-page\">" +
        "<div class=\"po-top\"><div><img src=\"" + LOGO + "\" alt=\"IBA\">" +
        "<div class=\"po-co\"><span>Tel: +974 4040 3535<br>P.O.Box: 15-Doha, Qatar</span><span>Fax: +974 4040 3580<br>Email: contracting@iba.com.qa</span></div></div>" +
        "<div><h2>Purchase Order</h2><table class=\"po-meta\">" +
        "<tr><td>P.O. Number</td><td class=\"v\">" + x.esc(po) + "</td></tr>" +
        "<tr><td>P.O. Date</td><td class=\"v\">" + x.esc(x.niceDate(date)) + "</td></tr>" +
        "<tr><td>Req. Number</td><td class=\"v\">" + x.esc(g("ReqNum")) + "</td></tr></table></div></div>" +
        "<div class=\"po-boxes\">" +
        "<div class=\"po-box\"><h3>Vendor</h3><table>" + kv("ID", supId) + kv("Name", supName) + kv("Address", vv("Address")) +
        kv("Phone", vv("Phone")) + kv("Fax", vv("Fax")) + kv("E-mail", vEmail) + "</table></div>" +
        "<div class=\"po-box\"><h3>Ship To</h3><table>" + kv("Project No.", proj) + kv("Project Name", projName) + kv("Contact Person", buyer) +
        kv("Contact No.", con ? conT.get(con, "Mobile", "Phone") : "") + kv("E-mail", con ? conT.get(con, "Email", "E-mail", "Email Address") : "") + "</table></div></div>" +
        "<table class=\"po-items\"><thead><tr><th>SN</th><th>Part No.</th><th>Description</th><th>Qty</th><th>Unit</th><th>Price</th><th>Total</th></tr></thead><tbody>" +
        "<tr><td colspan=\"7\" class=\"contract\"><b>CONTRACT</b> : " + x.esc(proj + " " + projName) + "</td></tr>" + rows + "</tbody></table>" +
        "<div class=\"po-bottom\"><div class=\"po-terms\"><b><u>Terms &amp; Conditions:</u></b>\n" + x.esc(terms) + "</div>" +
        "<table class=\"po-tot\"><tr><td>Sub Total</td><td class=\"v\">" + x.money(sub) + "</td></tr><tr><td>&nbsp;</td><td></td></tr>" +
        "<tr><td>Grand Total</td><td class=\"v\">" + x.money(sub) + "</td></tr></table></div>" +
        "<div class=\"po-foot\"><span>From Epicor CSV " + x.esc(lineT.modified ? lineT.modified.toLocaleDateString("en-GB") : "") + "</span>" +
        "<span>This Purchase Order is considered invalid without the Company Seal</span><span></span></div>" +
        "</div>";

      const hv = x.num(g("Amount"));
      let note = "Purchase Order " + po + " ready (" + lines.length + " line" + (lines.length === 1 ? "" : "s") + ", QAR " + x.money(sub) + ").";
      if (h && hv && Math.abs(hv - sub) > 0.01) note += " Note: POVALUE2 says QAR " + x.money(hv) + ".";
      if (!h) note += " Note: PO not in POVALUE2, header is partly empty.";
      return { title: "Purchase Order " + po, html, note };
    },
  });
})();
