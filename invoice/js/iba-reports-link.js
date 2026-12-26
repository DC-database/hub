/* p628: Reports bot link. "make me a report", "can you do a report", "purchase order 67867" typed in
 * IRIS, IBA Information or the AI Office command bar opens the Reports bot (../reports/) on top.
 * The bot reads only the Epicor CSV folder on this PC (no Firebase). Super Admin, or Page access 'Reports bot' ticked (p629).
 * Existing commands keep working: PO report N, Vendor report X, CEO report, cheque / payment reports.
 */
(function () {
  "use strict";
  if (window.ibaReportsBot) return;
  const KEEP = [
    /^(?:po report\s+|(?:make a )?report (?:for )?po\s+)\d/i,
    /^(?:vendor report\s+|(?:make a )?report (?:for )?vendor\s+)/i,
    /\b(?:ceo|cheques?|payments?|paid|bank transfers?|weekly|manpower|hr|site)\s+(?:list|reports?)\b/i,
    /\b(?:commands?|print readiness)\b/i,
    /\bunder review\b|\bupload\b/i,
  ];
  const WANT = /\b(?:reports?|rpt|reprt|repot|rerpot|reort|raport|csv)\b|\bpurchase\s+orders?\b|\bmaterials?\s+(?:list|csv)\b|\bpo\s+balances?\b|\bstatement\s+of\s+accounts?\b|\bpo\s+statement\b|\b(?:vehicle|fleet)\s+(?:costs?|list|report)\b/i;
  /* p629-631: Page access > Main system > Reports bot, one tick per report: reports-po, reports-committed,
     reports-material. Super Admin has all. */
  function can(id) {
    try {
      if (window.ibaTestAs) return false;
      if (typeof imIsCurrentUserSuperAdmin === "function" && imIsCurrentUserSuperAdmin()) return true;
      const pa = window.ibaPageAccess; if (!pa) return false;
      if (pa.can(id) === true) return true;
      return id === "reports-po" && pa.can("reports-bot") === true; // p629 tick (one for all Epicor reports) = Purchase Order
    } catch (_) { return false; }
  }
  const REPORT_IDS = ["reports-po", "reports-committed", "reports-balance", "reports-material", "reports-vehicle", "reports-status"]; // p738 PO status tick also = PO statement of account; p631: one Page access tick per report (p675 vehicle)
  function allowed() { return REPORT_IDS.some(can); }

  /* p630: Material list CSV for one family (or all), same columns as the Super Admin Download Titles file
     (so it can go back through the titles import) + stock at sites / in transit / total. Reads Material Stock
     the normal way (populateMaterialStock: cache first, Firebase when needed). */
  const FAMS = { "1": /civil|struct/i, "2": /archi|finish/i, "3": /electric|elec\b/i, "4": /mechan|hvac|mech\b/i, "5": /hse|ppe|safety/i,
    "6": /office|facilit/i, "7": /equip|plant/i, "8": /tool|consumab/i, "9": /other|unclass/i };
  function families() {
    let L = {}; try { L = (typeof STOCK_LEGENDS !== "undefined" && STOCK_LEGENDS) || {}; } catch (_) {}
    return Object.keys(L).sort((a, b) => +a - +b).map((k) => ({ code: k, name: L[k].name }));
  }
  function familyFrom(text) {
    const t = String(text || "");
    if (/\ball\b/i.test(t)) return "all";
    return Object.keys(FAMS).find((k) => FAMS[k].test(t)) || "";
  }
  async function materialCsv(fam) {
    if (!can("reports-material")) return { error: "Material list is not on for your account. Ask Irwin to tick it in Page access." };
    try { if (!window.__ibaMaterialStockFullyLoaded && typeof populateMaterialStock === "function") await populateMaterialStock(); } catch (e) { console.warn("[reports] material load", e); }
    const all = (window.__ibaGetMaterialStockData && window.__ibaGetMaterialStockData()) || [];
    if (!all.length) return { error: "Material Stock could not load. Open Inventory > Material Stock once, then try again." };
    let L = {}; try { L = (typeof STOCK_LEGENDS !== "undefined" && STOCK_LEGENDS) || {}; } catch (_) {}
    let tf = []; try { tf = (typeof allTransferData !== "undefined" && allTransferData) || []; } catch (_) {}
    const byId = new Map();
    tf.forEach((t) => { const id = String((t && (t.productID || t.productId)) || "").trim(); if (!byId.has(id)) byId.set(id, []); byId.get(id).push(t); });
    const pid = (it) => String(it.productID || it.productId || "").trim();
    const rows = all.filter((it) => fam === "all" || String(it.familyCode || "").trim() === fam)
      .sort((a, b) => String(a.relationCode || "").localeCompare(String(b.relationCode || "")) || pid(a).localeCompare(pid(b), undefined, { numeric: true }));
    const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const r3 = (n) => Math.round((parseFloat(n) || 0) * 1000) / 1000;
    const lines = ["Firebase Key,Product ID,New Title,Unit,Family,Relationship,Family name (info only),Relationship name (info only),At sites,In transit,Total"];
    rows.forEach((it) => {
      const id = pid(it), f = String(it.familyCode || "").trim(), r = String(it.relationCode || "").trim();
      const list = byId.get(id) || [];
      let sites = "";
      try { if (typeof msDisplayStockFromReceipts === "function") sites = msDisplayStockFromReceipts(it, list).total; } catch (_) {}
      const transit = r3(list.filter((t) => String((t && (t.remarks || t.status)) || "").trim() === "In Transit" && /^(Transfer|Return)$/.test(String((t && (t.jobType || t.for)) || "Transfer")))
        .reduce((n, t) => n + (parseFloat(t.approvedQty ?? t.orderedQty ?? t.requiredQty) || 0), 0));
      lines.push(["FB:" + (it.key || ""), id, it.productName || "", it.unit || "", f, r, (L[f] && L[f].name) || it.family || "",
        (L[f] && L[f].relations && L[f].relations[r]) || it.relationship || "", sites, transit, r3((parseFloat(sites) || 0) + transit)].map(q).join(","));
    });
    const clean = (v) => String(v || "").replace(/[\\/:*?"<>|\[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).trim();
    const name = (fam === "all" ? "All materials" : clean((L[fam] && L[fam].name) || "Family " + fam)) + ".csv";
    return { name, csv: "\ufeff" + lines.join("\r\n"), count: rows.length };
  }
  function wants(text) {
    const s = String(text || "").trim();
    if (!s || !allowed() || !WANT.test(s)) return false;
    return !KEEP.some((re) => re.test(s));
  }
  let box = null;
  function close() {
    if (box) {
      // p674: a report opened from another report adds Back steps to the browser history; take them out first
      // so the browser Back still works for the app after the bot is closed
      const b = box; box = null; let wait = 0;
      try { const w = b.querySelector("iframe").contentWindow; if (w.ibaReportsDropBack) wait = w.ibaReportsDropBack(); } catch (_) {}
      if (wait) { b.style.display = "none"; setTimeout(() => b.remove(), 400); } else b.remove();
    }
    document.removeEventListener("keydown", onKey, true);
  }
  function onKey(e) { if (e.key === "Escape" && box) { e.stopPropagation(); close(); } }
  const SMALL = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:min(680px,94vw);height:min(780px,90vh);z-index:2147482000;background:transparent;border:0;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.55);overflow:hidden";
  const BIG = "position:fixed;inset:3vh 3vw;z-index:2147482000;background:#0c151d;border:1px solid rgba(120,202,207,.34);border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.55);overflow:hidden";
  /* p633: the bot is a small glass window like the office panels; it grows to a big window while a report is shown */
  function size(big) { if (box) box.style.cssText = big ? BIG : SMALL; }
  function open(text) {
    close();
    box = document.createElement("div");
    box.id = "iba-reports-bot";
    box.style.cssText = SMALL;
    const f = document.createElement("iframe");
    f.title = "IBA Reports";
    f.src = "../reports/?embed=1&v=" + encodeURIComponent(window.IBA_PATCH || "") + (text ? "&q=" + encodeURIComponent(text) : "");
    f.style.cssText = "width:100%;height:100%;border:0;display:block;background:transparent";
    f.setAttribute("allowtransparency", "true");
    f.addEventListener("load", () => { try { f.contentWindow.addEventListener("keydown", (e) => { const v = f.contentDocument.getElementById("viewer"); if (e.key === "Escape" && !(v && v.classList.contains("on"))) close(); }); f.contentWindow.ibaReportsClose = close; f.contentWindow.focus(); } catch (_) {} });
    box.append(f);
    // an open modal dialog (IRIS, IBA Information) sits in the top layer: put the bot inside it so it shows on top
    const modal = Array.from(document.querySelectorAll("dialog[open]")).reverse().find((d) => { try { return d.matches(":modal"); } catch (_) { return false; } });
    (modal || document.body).appendChild(box);
    document.addEventListener("keydown", onKey, true);
    return true;
  }
  /* p738: PO statement of account - the invoices of ONE PO (invoice_entries/<PO>), kept 10 min (Firebase 10 GB limit) */
  const INV = {};
  async function poInvoices(po) {
    if (!can("reports-status")) return null;
    const k = String(po || "").trim(); if (!/^[A-Za-z0-9-]+$/.test(k)) return null;
    const c = INV[k]; if (c && Date.now() - c.t < 600000) return c.list;
    let db = null; try { db = typeof invoiceDb !== "undefined" && invoiceDb && invoiceDb.ref ? invoiceDb : null; } catch (_) {}
    if (!db) return null;
    const snap = await db.ref("invoice_entries/" + k).once("value");
    const v = (snap && snap.val()) || {};
    const list = Object.keys(v).map((id) => Object.assign({ key: id }, v[id] || {}));
    INV[k] = { t: Date.now(), list };
    return list;
  }
  window.ibaReportsBot = { wants, open, close, size, allowed, can, families, familyFrom, materialCsv, poInvoices };
})();
