/* IBA Reports bot - report-only assistant.
 * Reads Epicor CSV exports from a folder on this PC (picked once, remembered by the browser).
 * No Firebase, no app data. Each report type is registered with IbaReports.add({...}) in its own file.
 */
(function () {
  "use strict";

  const REPORTS = [];
  const cache = {};          // file base name (lower) -> table
  let dirHandle = null;      // FileSystemDirectoryHandle
  let pickedFiles = null;    // Map lower name -> File (fallback when folder pick is not supported)
  let pending = null;        // { report, args, needIdx }
  let waitFolder = false;    // the bot asked for the CSV folder

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- CSV ---------- */
  function decode(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder("windows-1252").decode(buf); }
  }
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = []; let row = []; let f = ""; let q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  function makeTable(rows) {
    const head = (rows[0] || []).map((h) => String(h).trim());
    const idx = {};
    head.forEach((h, i) => { const k = norm(h); if (k && !(k in idx)) idx[k] = i; });
    const data = rows.slice(1).filter((r) => r.some((v) => String(v).trim() !== ""));
    const t = {
      head, rows: data,
      has(...names) { return names.some((n) => norm(n) in idx); },
      /* value of the first matching column name; '' when none */
      get(r, ...names) {
        for (const n of names) { const i = idx[norm(n)]; if (i != null) return String(r[i] == null ? "" : r[i]).trim(); }
        return "";
      },
      /* first column whose name matches the regex */
      getLike(r, re) { const i = head.findIndex((h) => re.test(h)); return i < 0 ? "" : String(r[i] || "").trim(); },
      where(name, value) { const i = idx[norm(name)]; const v = String(value).trim(); return i == null ? [] : data.filter((r) => String(r[i]).trim() === v); },
      find(name, value) { return t.where(name, value)[0] || null; },
    };
    return t;
  }

  /* ---------- data source ---------- */
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("iba-reports", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function kv(key, val) {
    const db = await idb();
    return new Promise((res) => {
      const tx = db.transaction("kv", val === undefined ? "readonly" : "readwrite");
      const st = tx.objectStore("kv");
      const r = val === undefined ? st.get(key) : st.put(val, key);
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    });
  }
  /* the folder chip in the header: "CSV folder: CSV" once known */
  function setSrc(text) { const b = $("pickDir"); b.textContent = text; b.classList.add("ok"); }

  async function restoreDir() {
    if (!window.showDirectoryPicker) return;
    const h = await kv("dir").catch(() => null);
    if (!h) return;
    dirHandle = h;
    const p = await h.queryPermission({ mode: "read" });
    setSrc("CSV folder: " + h.name);
  }
  /* true = files readable; "ask" = folder known but the browser needs a click to allow it again */
  async function ensureAccess() {
    if (pickedFiles) return true;
    if (dirHandle) {
      let p = await dirHandle.queryPermission({ mode: "read" });
      if (p !== "granted") { try { p = await dirHandle.requestPermission({ mode: "read" }); } catch (e) { return "ask"; } }
      if (p === "granted") { setSrc("CSV folder: " + dirHandle.name); return true; }
      return "ask";
    }
    return false;
  }
  async function pickDir() {
    if (!window.showDirectoryPicker) { $("pickFiles").click(); return; }
    try {
      dirHandle = await window.showDirectoryPicker({ id: "iba-csv", mode: "read" });
      await kv("dir", dirHandle);
      for (const k in cache) delete cache[k];
      setSrc("CSV folder: " + dirHandle.name);
      say("Folder set: " + dirHandle.name + ". Ask me for a report.");
      if (pending && waitFolder) { waitFolder = false; next(); }
    } catch (e) { /* cancelled */ }
  }
  async function fileFor(base) {
    const want = base.toLowerCase() + ".csv";
    if (pickedFiles) return pickedFiles.get(want) || null;
    if (!dirHandle) return null;
    for await (const [name, h] of dirHandle.entries()) {
      if (h.kind === "file" && name.toLowerCase() === want) return h.getFile();
    }
    return null;
  }
  /* p683 (Irwin): pictures in a "Vehicle photos" sub-folder of the CSV folder (or picked with the CSVs).
     Returns [{ n: name without extension, letters+digits only, lower case, name, url() }]. */
  const IMG = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
  let photoCache = null;
  async function photos() {
    const out = [], add = (name, get) => out.push({ n: name.replace(IMG, "").toLowerCase().replace(/[^a-z0-9]/g, ""), name,
      url: async () => { const f = await get(); return f ? URL.createObjectURL(f) : ""; } });
    if (pickedFiles) { pickedFiles.forEach((f, name) => { if (IMG.test(name)) add(f.name, async () => f); }); return out; }
    if (!dirHandle) return out;
    if (photoCache && Date.now() - photoCache.t < 60000) return photoCache.list;
    try {
      for await (const [name, h] of dirHandle.entries()) {
        if (h.kind !== "directory" || !/^(vehicle\s*photos?|photos?)$/i.test(name.trim())) continue;
        for await (const [fn, fh] of h.entries()) if (fh.kind === "file" && IMG.test(fn)) add(fn, () => fh.getFile());
      }
    } catch (e) { console.error(e); }
    photoCache = { t: Date.now(), list: out };
    return out;
  }
  async function load(base) {
    const key = base.toLowerCase();
    const f = await fileFor(base);
    if (!f) { if (cache[key]) return cache[key].t; return null; }
    if (cache[key] && cache[key].m === f.lastModified && cache[key].s === f.size) return cache[key].t;
    const t = makeTable(parseCsv(decode(await f.arrayBuffer())));
    t.file = f.name; t.modified = new Date(f.lastModified);
    cache[key] = { m: f.lastModified, s: f.size, t };
    return t;
  }

  /* ---------- chat ---------- */
  function bubble(cls, html) {
    const d = document.createElement("div");
    d.className = "msg " + cls; d.innerHTML = html;
    $("chat").appendChild(d); $("chat").scrollTop = 1e9;
    return d;
  }
  function say(text) { return bubble("bot", esc(text)); }
  /* inside the invoice app the bot runs in a frame: the app decides which reports this person may use */
  function host() { try { return window.parent !== window && window.parent.ibaReportsBot ? window.parent.ibaReportsBot : null; } catch (e) { return null; } }
  function usable(r) {
    const h = host();
    if (r.inApp && !h) return false;              // needs the app's data (e.g. Material Stock)
    if (h && r.need) return !!h.can(r.need);
    return true;
  }
  function list() { return REPORTS.filter(usable); }
  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8;" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /* p694 (Irwin): after a report: start the same report again, pick another, or clear the chat - no scrolling up */
  let lastRep = null;
  function againBtns(d, report) {
    const box = document.createElement("div"); box.className = "picks again";
    const add = (label, fn) => { const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.textContent = label; b.addEventListener("click", fn); box.appendChild(b); };
    if (report && (report.inputs || []).length) add("New " + report.name + " search", () => { bubble("me", esc("New " + report.name)); begin(report, {}); });
    add("Other report", () => showPicks("Which report do you need?"));
    add("Clear & start again", () => { pending = null; $("chat").innerHTML = ""; showPicks("Which report do you need?"); });
    d.appendChild(box);
  }
  function showPicks(intro) {
    const d = say(intro);
    d.classList.add("wide");
    const box = document.createElement("div"); box.className = "tiles";
    const L = list();
    if (!L.length) { d.textContent = "No reports are on for your account."; return; }
    L.forEach((r) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "tile";
      const ic = r.icon || r.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
      b.innerHTML = "<i>" + esc(ic) + "</i><span><b>" + esc(r.name) + "</b>" + (r.desc ? "<small>" + esc(r.desc) + "</small>" : "") + "</span>";
      b.addEventListener("click", () => { bubble("me", esc(r.name)); begin(r, {}); });
      box.appendChild(b);
    });
    d.appendChild(box);
  }

  const REPORT_WORDS = /\b(report|reports|rpt|reprt|repot|rerpot|reort|print|printout|form|generate|summary|statement|list)\b/;
  function matchReport(t) {
    let best = null, score = 0;
    list().forEach((r) => {
      (r.keywords || []).forEach((k) => {
        const re = k instanceof RegExp ? k : new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
        const m = t.match(re);
        if (m && m[0].length > score) { best = r; score = m[0].length; }
      });
    });
    return best;
  }

  function onText(raw) {
    const text = raw.trim(); if (!text) return;
    bubble("me", esc(text));
    const t = text.toLowerCase();

    if (pending) {                       // answering a question
      if (/^(cancel|stop|no|back)$/.test(t)) { pending = null; fromView = null; say("Cancelled."); return; }
      const need = pending.report.inputs[pending.needIdx];
      const v = need.extract ? need.extract(text) : text;
      if (!v && need.search) {           // p760 (martin): no number typed = use the words to search (e.g. a vendor name)
        const d = say(need.searchAsk || "Pick it from the list:"); d.classList.add("wide"); d.appendChild(searchBox(pending, need, text)); return;
      }
      if (!v) { say("I need " + need.label + ". " + (need.hint || "")); return; }
      pending.args[need.key] = v; pending.needIdx++;
      next(); return;
    }

    const r = matchReport(t);
    if (r) { begin(r, prefill(r, text), null, leftover(r, text)); return; }
    if (REPORT_WORDS.test(t)) { showPicks("Which report do you want?"); return; }
    showPicks("I only make reports from the Epicor CSV files. Pick one:");
  }
  function prefill(r, text) {
    const a = {};
    (r.inputs || []).forEach((n) => { if (n.extract) { const v = n.extract(text); if (v) a[n.key] = v; } });
    return a;
  }
  /* p760: words typed with the report name that are not the report name (e.g. "po statement fahad" -> "fahad") */
  function leftover(r, text) {
    let t = " " + String(text || "").toLowerCase() + " ";
    (r.keywords || []).slice().sort((a, b) => String(b).length - String(a).length).forEach((k) => { if (typeof k === "string") t = t.split(" " + k + " ").join(" "); });
    return t.replace(/\b(for|of|the|a|an|report|show|me|make|give|please|po|pos|statement|account|accounts)\b/g, " ").replace(/\s+/g, " ").trim();
  }
  function begin(report, args, from, q) {
    fromView = from || null;              // p674: the report this one was opened from (Back returns to it)
    pending = { report, args: args || {}, needIdx: 0, q: q || "" };
    next();
  }
  async function next() {
    const p = pending; if (!p) return;
    while (p.needIdx < (p.report.inputs || []).length && p.args[p.report.inputs[p.needIdx].key]) p.needIdx++;
    if (p.needIdx < (p.report.inputs || []).length) {
      const n = p.report.inputs[p.needIdx];
      uncover();
      const d = say(n.ask || ("Which " + n.label + "?"));
      const ch = typeof n.choices === "function" ? n.choices(host()) : n.choices;
      if (ch && ch.length) {
        const box = document.createElement("div"); box.className = "picks";
        ch.forEach((c) => {
          const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.textContent = c.label;
          b.addEventListener("click", () => { if (pending !== p || p.needIdx >= p.report.inputs.length) return; bubble("me", esc(c.label)); p.args[n.key] = c.value; p.needIdx++; next(); });
          box.appendChild(b);
        });
        d.appendChild(box);
      }
      if (n.search) { d.classList.add("wide"); d.appendChild(searchBox(p, n, n.searchFromText ? p.q : "")); p.q = ""; return; }
      $("q").focus(); return;
    }
    pending = null;
    const acc = p.report.inApp ? true : await ensureAccess();
    if (acc === "ask") {
      pending = p; uncover();
      const d = say("Allow me to read your CSV folder (" + dirHandle.name + ") once for this visit.");
      const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.textContent = "Allow folder";
      b.addEventListener("click", async () => {
        let ok = "denied"; try { ok = await dirHandle.requestPermission({ mode: "read" }); } catch (e) {}
        if (ok === "granted") { b.disabled = true; next(); } else say("Not allowed. Use Choose CSV folder at the top.");
      });
      const box = document.createElement("div"); box.className = "picks"; box.appendChild(b); d.appendChild(box);
      return;
    }
    if (!acc) {
      pending = p; uncover();
      waitFolder = true;
      say("First choose your CSV folder (OneDrive - IBA > DC Files > CSV) with the button at the top. I'll remember it.");
      return;
    }
    const wait = say("Making " + p.report.name + "…");
    try {
      const out = await p.report.build({ load, photos, esc, money, num, niceDate, host: host(), download }, p.args);
      wait.remove();
      if (out.error) { uncover(); fromView = null; againBtns(say(out.error), p.report); return; }
      if (out.file) {                         // a file report (CSV): download, no viewer
        uncover(); fromView = null;
        download(out.file.name, out.file.text);
        const d = say(out.note || "Downloaded " + out.file.name + ".");
        if (out.warn) {                       // important notice (e.g. keep rows whole)
          const w = document.createElement("div"); w.className = "warn"; w.textContent = out.warn; d.appendChild(w);
        }
        const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.textContent = "Download again";
        b.addEventListener("click", () => download(out.file.name, out.file.text));
        const box = document.createElement("div"); box.className = "picks"; box.appendChild(b); d.appendChild(box);
        againBtns(d, p.report);
        return;
      }
      lastRep = (p.report.inputs || []).length ? p.report : null; $("vnew").hidden = !lastRep;
      openViewer(out.title, out.html, out.csv);
      const d = say((out.note || "Done: " + out.title) + " ");
      const b = document.createElement("button"); b.type = "button"; b.className = "pick"; b.textContent = "Open again";
      b.addEventListener("click", () => openViewer(out.title, out.html, out.csv));
      const box = document.createElement("div"); box.className = "picks"; box.appendChild(b); d.appendChild(box);
      againBtns(d, p.report);
    } catch (e) {
      wait.remove(); uncover(); fromView = null; say("Something went wrong: " + (e && e.message || e));
      console.error(e);
    }
  }

  /* p681: a search box with a drop-down list for an input that has search(tools) -> [{value,label,sub}].
     The list loads on the first click / typing (the CSV folder may need that click to be allowed). */
  function searchBox(p, n, init) {
    const wrap = document.createElement("div"); wrap.className = "sbox";
    const inp = document.createElement("input"); inp.type = "text"; inp.placeholder = n.searchHint || "Search…"; inp.autocomplete = "off";
    const dd = document.createElement("div"); dd.className = "sdrop"; dd.hidden = true;
    wrap.append(inp, dd);
    if (init) inp.value = init;
    let items = null, loading = null, hits = [], sel = 0, more = 0, lastQ = null;
    const pick = (it) => {
      if (pending !== p || p.report.inputs[p.needIdx] !== n) return;
      dd.hidden = true; inp.disabled = true; inp.value = it.label;
      bubble("me", esc(it.label)); p.args[n.key] = it.value; p.needIdx++; next();
    };
    const paint = () => {
      const words = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
      const all = (items || []).filter((it) => { const t = (it.label + " " + (it.sub || "")).toLowerCase(); const t2 = t.replace(/[^a-z0-9]/g, ""); return words.every((w) => t.includes(w) || t2.includes(w.replace(/[^a-z0-9]/g, ""))); });
      /* p760 (martin): n.searchTop = show only the top N (newest first) + "See more" for older ones */
      if (lastQ !== inp.value) { lastQ = inp.value; more = 0; }
      const cap = n.searchTop ? n.searchTop + more : 40;
      hits = all.slice(0, cap);
      const rest = n.searchTop ? all.length - hits.length : 0;
      sel = Math.min(sel, Math.max(0, hits.length - 1));
      dd.innerHTML = hits.length ? hits.map((it, i) => "<div class=\"sopt" + (i === sel ? " on" : "") + "\" data-i=\"" + i + "\"><b>" + esc(it.label) + "</b>" + (it.sub ? "<small>" + esc(it.sub) + "</small>" : "") + "</div>").join("") + (rest > 0 ? "<div class=\"smore\">See more (" + rest + " older)</div>" : "")
        : "<div class=\"snone\">" + (items ? (n.searchNone || "Nothing matches. Type the plate or fleet no. below and press Send.") : "Loading…") + "</div>";
      dd.hidden = false;
      const on = dd.querySelector(".sopt.on"); if (on) on.scrollIntoView({ block: "nearest" });
    };
    const ensure = async () => {
      if (items || loading) return loading;
      paint();
      loading = (async () => {
        const acc = await ensureAccess();
        if (acc !== true) { items = []; dd.innerHTML = "<div class=\"snone\">Allow the CSV folder first (Choose CSV folder at the top), or type the number below.</div>"; return; }
        try { items = await n.search({ load, esc, money, num, niceDate, host: host() }); } catch (e) { console.error(e); items = []; }
        paint();
      })();
      return loading;
    };
    inp.addEventListener("focus", ensure);
    inp.addEventListener("click", ensure);
    inp.addEventListener("input", () => { sel = 0; ensure(); if (items) paint(); });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, hits.length - 1); paint(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); paint(); }
      else if (e.key === "Enter") { e.preventDefault(); if (hits[sel]) pick(hits[sel]); }
      else if (e.key === "Escape") { dd.hidden = true; e.stopPropagation(); }
    });
    dd.addEventListener("mousedown", (e) => { if (e.target.closest(".smore")) { e.preventDefault(); more += 10; paint(); return; } const o = e.target.closest(".sopt"); if (o) { e.preventDefault(); pick(hits[+o.dataset.i]); } });
    inp.addEventListener("blur", () => setTimeout(() => { dd.hidden = true; }, 150));
    setTimeout(() => inp.focus(), 0);
    return wrap;
  }

  /* ---------- viewer ---------- */
  let viewCsv = null;
  /* p674 (Irwin): a report opened from another one (click Preliminaries / MEP in Committed cost) keeps the one
   * you came from, exactly as it was (same place on the page). "‹ Back", Esc, Alt+Left or the browser Back go to it. */
  const back = [];            // [{ title, csv, holder, top, pushed }]
  let fromView = null;        // { title, csv } of the report on screen when an activity row was clicked
  let skipPop = 0;
  function backBtn() {
    const b = $("vback"), last = back[back.length - 1];
    b.hidden = !last; if (last) b.title = "Back to " + last.title + " (Esc)";
  }
  function uncover() { if (fromView && $("viewer").classList.contains("on")) closeViewer(true); }
  function goBack() {
    const v = back.pop(); if (!v) return;
    const vb = $("vbody"); vb.innerHTML = "";
    while (v.holder.firstChild) vb.appendChild(v.holder.firstChild);
    $("vtitle").textContent = v.title; document.title = v.title;
    viewCsv = v.csv; $("vcsv").hidden = !viewCsv;
    if (!$("viewer").classList.contains("on")) { $("viewer").classList.add("on"); try { const h = host(); if (h && h.size) h.size(true); } catch (e) {} }
    vb.scrollTop = v.top; requestAnimationFrame(() => { vb.scrollTop = v.top; });
    backBtn();
  }
  function dropBack() {                     // forget the Back steps, also in the browser history
    if (!back.length) return 0;
    const n = back.filter((v) => v.pushed).length; back.length = 0; backBtn();
    if (n) { skipPop++; try { history.go(-n); } catch (e) { skipPop--; } }
    return n;
  }
  window.ibaReportsDropBack = dropBack;     // the app calls it when it closes the bot
  function backClick() {
    const last = back[back.length - 1]; if (!last) return;
    if (last.pushed) history.back(); else goBack();     // popstate then calls goBack
  }
  window.addEventListener("popstate", () => { if (skipPop) { skipPop--; return; } if (back.length) goBack(); });
  function openViewer(title, html, csv) {
    if (fromView) {                         // keep the report we came from (its nodes, not a copy)
      const vb = $("vbody"), holder = document.createElement("div");
      const top = vb.scrollTop;
      while (vb.firstChild) holder.appendChild(vb.firstChild);
      const v = { title: fromView.title, csv: fromView.csv, holder, top: fromView.top != null ? fromView.top : top, pushed: false };
      try { history.pushState({ ibaReport: back.length + 1 }, ""); v.pushed = true; } catch (e) {}
      back.push(v); fromView = null;
    } else dropBack();                        // a fresh report from the chat starts a new trail
    $("vtitle").textContent = title; $("vbody").innerHTML = html; $("vbody").scrollTop = 0;
    viewCsv = csv || null; $("vcsv").hidden = !viewCsv;
    document.title = title; $("viewer").classList.add("on");
    try { const h = host(); if (h && h.size) h.size(true); } catch (e) {}
    backBtn();
  }
  document.addEventListener("click", (e) => { // p644: [data-run='{"id":..,"args":{..}}'] in a report opens that report
    const el = e.target.closest && e.target.closest("#vbody [data-run]"); if (!el) return;
    try { const o = JSON.parse(el.getAttribute("data-run")); run(o.id, o.args); } catch (er) { console.error(er); }
  });
  function closeViewer(keepBack) {
    if (keepBack !== true) dropBack();      // Close = leave all reports
    try { const h = host(); if (h && h.size) h.size(false); } catch (e) {} $("viewer").classList.remove("on"); document.title = "IBA Reports"; $("chat").scrollTop = 1e9; $("q").focus(); }

  /* ---------- formats ---------- */
  function num(v) { const n = parseFloat(String(v == null ? "" : v).replace(/[^0-9.\-]/g, "")); return isNaN(n) ? 0 : n; }
  function money(v) { let n = Math.round(num(v) * 100) / 100; if (n === 0) n = 0; return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* Epicor dates come as 16-Dec-26 or 08-30-26; show as 16 Dec 2026 */
  function niceDate(v) {
    const s = String(v || "").trim(); let m;
    if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) return +m[1] + " " + m[2][0].toUpperCase() + m[2].slice(1).toLowerCase() + " " + (m[3].length === 2 ? "20" + m[3] : m[3]);
    if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/))) return +m[2] + " " + MON[+m[1] - 1] + " " + (m[3].length === 2 ? "20" + m[3] : m[3]);
    return s;
  }

  /* ---------- start ---------- */
  function start() {
    $("f").addEventListener("submit", (e) => { e.preventDefault(); const v = $("q").value; $("q").value = ""; onText(v); });
    $("pickDir").addEventListener("click", pickDir);
    $("pickFiles").addEventListener("change", (e) => {
      pickedFiles = new Map(); for (const f of e.target.files) pickedFiles.set(f.name.toLowerCase(), f);
      for (const k in cache) delete cache[k];
      setSrc(pickedFiles.size + " CSV files picked");
      if (pending && waitFolder) { waitFolder = false; next(); }
    });
    $("vclose").addEventListener("click", closeViewer);
    $("vnew").addEventListener("click", () => { const r = lastRep; closeViewer(); if (r) { bubble("me", esc("New " + r.name)); begin(r, {}); } });
    $("vback").addEventListener("click", backClick);
    $("vprint").addEventListener("click", () => window.print());
    $("vcsv").addEventListener("click", () => { if (viewCsv) download(viewCsv.name, viewCsv.text); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && $("viewer").classList.contains("on")) { if (back.length) backClick(); else closeViewer(); } });
    const qs = new URLSearchParams(location.search);
    if (qs.get("embed")) {
      document.body.classList.add("embed");
      $("xClose").hidden = false;
      $("xClose").addEventListener("click", () => { try { window.ibaReportsClose && window.ibaReportsClose(); } catch (e) {} });
    }
    { if (!list().some((r) => !r.inApp)) $("pickDir").hidden = true; } // only file-free reports for this person
    restoreDir().then(() => { const q = qs.get("q"); if (q) onText(q); });
    if (!qs.get("q")) showPicks("Which report do you need?");
    $("q").focus();
  }

  /* p644: open another report straight away (e.g. a click on an activity row of Committed cost) */
  function run(id, args) {
    const r = REPORTS.find((x) => x.id === id);
    if (!r || !usable(r)) { say("That report is not on for your account. Ask Irwin to tick it in Page access."); return; }
    let from = null;
    if ($("viewer").classList.contains("on")) {   // p674: stay on screen while it is made; Back returns here
      from = { title: $("vtitle").textContent, csv: viewCsv, top: $("vbody").scrollTop };
      $("vtitle").textContent = "Making " + r.name + "…";
    }
    bubble("me", esc(r.name)); begin(r, Object.assign({}, args || {}), from);
  }
  /* p650 (Irwin): always keep the newest question + its buttons in view (buttons are added after the bubble) */
  new MutationObserver(() => { const c = $("chat"); if (c) c.scrollTop = c.scrollHeight; }).observe(document.getElementById("chat") || document.body, { childList: true, subtree: true });
  window.IbaReports = { add: (r) => REPORTS.push(r), start, run, list: () => REPORTS.slice() };
})();
