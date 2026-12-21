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
  ];
  const WANT = /\b(?:reports?|rpt|reprt|repot|rerpot|reort|raport)\b|\bpurchase\s+orders?\b/i;
  function allowed() {
    try {
      if (window.ibaTestAs) return false;
      if (typeof imIsCurrentUserSuperAdmin === "function" && imIsCurrentUserSuperAdmin()) return true;
      // p629: Page access > Main system > Reports bot ticked for this person or position
      return !!(window.ibaPageAccess && window.ibaPageAccess.can("reports-bot") === true);
    } catch (_) { return false; }
  }
  function wants(text) {
    const s = String(text || "").trim();
    if (!s || !allowed() || !WANT.test(s)) return false;
    return !KEEP.some((re) => re.test(s));
  }
  let box = null;
  function close() { if (box) { box.remove(); box = null; } document.removeEventListener("keydown", onKey, true); }
  function onKey(e) { if (e.key === "Escape" && box) { e.stopPropagation(); close(); } }
  function open(text) {
    close();
    box = document.createElement("div");
    box.id = "iba-reports-bot";
    box.style.cssText = "position:fixed;inset:3vh 3vw;z-index:2147482000;background:#0f1c2b;border:1px solid #3FB8C8;border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.6);overflow:hidden";
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "\u2715"; x.title = "Close (Esc)";
    x.style.cssText = "position:absolute;top:8px;right:10px;z-index:2;background:transparent;color:#e7eef5;border:0;font-size:20px;cursor:pointer";
    x.addEventListener("click", close);
    const f = document.createElement("iframe");
    f.title = "IBA Reports";
    f.src = "../reports/?embed=1" + (text ? "&q=" + encodeURIComponent(text) : "");
    f.style.cssText = "width:100%;height:100%;border:0;display:block";
    f.addEventListener("load", () => { try { f.contentWindow.addEventListener("keydown", (e) => { const v = f.contentDocument.getElementById("viewer"); if (e.key === "Escape" && !(v && v.classList.contains("on"))) close(); }); f.contentWindow.ibaReportsClose = close; } catch (_) {} });
    box.append(f, x);
    // an open modal dialog (IRIS, IBA Information) sits in the top layer: put the bot inside it so it shows on top
    const modal = Array.from(document.querySelectorAll("dialog[open]")).reverse().find((d) => { try { return d.matches(":modal"); } catch (_) { return false; } });
    (modal || document.body).appendChild(box);
    document.addEventListener("keydown", onKey, true);
    return true;
  }
  window.ibaReportsBot = { wants, open, close, allowed };
})();
