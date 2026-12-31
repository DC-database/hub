// IBA 12.9.3 shell: analog clock + date, unified nav, dashboard left-stack focus.
// (14.0.0 patch 8: previous-version links)
(function () {
  const PHOTO_BASE = "https://raw.githubusercontent.com/DC-database/hub/main/photo/";
  // 14.0.0 patch 7: the photo list is read from the GitHub "photo" folder
  // itself (see loadPhotoList), so a photo added there shows up in Settings
  // without a code change. This list is only the fallback when GitHub cannot
  // be asked (offline / rate limit).
  const PHOTO_FILES = ["D-Beach.jpg","D-Beach-1.jpg","D-Beach-2.jpg","D-Car-1.jpeg","D-Japan-1.jpg","D-Japan-2.jpg","D-Nature-1.jpg","D-Nature-2.jpg","D-Night-1.jpg","D-Night-2.jpg","D-Road.jpg","D-Sunrise-1.jpg","D-Sunrise-1.png","D-Sunset-1.png","D-Sunset-2.jpg","D-Sunset-3.png","D-Sunset-4.jpg","M-Road-1.jpg","M-Road-2.jpg","M-Stairs-1.jpg"]; // 17.0.5 patch 154: new photo names
  const PHOTO_LIST_API = "https://api.github.com/repos/DC-database/hub/contents/photo?ref=main";
  const PHOTO_LIST_CACHE = "iba-photo-list-v2"; // v2 (patch 154): photos renamed, forget the old list
  const PHOTO_LIST_TTL = 6 * 60 * 60 * 1000;
  const PHOTO_NONE = "none";
  const GROUPS = ["workdesk", "dashboard", "inventory", "invoice", "hr", "login"]; // p537: HR has its own photo
  // phone workspace backgrounds (patch 7): one per side, shared like the rest
  // 17.0.0 patch 21: "phone-cover" = small cover screens (Z Flip 7 / 8),
  // its own photo so that view is easy to tell apart (Fold / Duo keep the
  // normal phone photos)
  const PHONE_GROUPS = ["phone-invoice", "phone-inventory", "phone-cover"];
  const ALL_BG_GROUPS = GROUPS.concat(PHONE_GROUPS);
  const PHONE_FOLLOWS = { "phone-invoice": "invoice", "phone-inventory": "inventory", "dashboard": "workdesk", "hr": "workdesk" }; // 18.0.0 patch 22: Dashboard follows WorkDesk until it has its own photo
  const BG_SETTINGS_PATH = "system_settings/shell_backgrounds";
  const DEFAULTS = {
    workdesk: PHOTO_BASE + "D-Road.jpg",
    inventory: PHOTO_BASE + "D-Nature-2.jpg",
    invoice: PHOTO_BASE + "D-Sunset-4.jpg",
    login: PHOTO_BASE + "D-Beach-1.jpg",
    "phone-cover": PHOTO_BASE + "M-Stairs-1.jpg"
  };
  let photoFiles = PHOTO_FILES.slice();

  function $(id) { return document.getElementById(id); }

  function bgKey(group) { return "iba-shell-bg-" + group; }
  function bgSettingKey(group) { return String(group).replace(/-/g, "_"); }

  function storedBg(group) {
    try {
      const v = localStorage.getItem(bgKey(group));
      if (v) return v;
      if (group === "workdesk") {
        const legacy = localStorage.getItem("iba-shell-background");
        if (legacy) return legacy;
      }
    } catch (_) {}
    // a phone side with no own choice uses the desktop photo of that area
    if (PHONE_FOLLOWS[group]) return storedBg(PHONE_FOLLOWS[group]);
    return DEFAULTS[group] || DEFAULTS.workdesk;
  }

  function naturalSort(list) {
    return list.slice().sort(function (a, b) {
      return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
    });
  }

  function cachedPhotoList() {
    try {
      const raw = JSON.parse(localStorage.getItem(PHOTO_LIST_CACHE) || "null");
      if (raw && Array.isArray(raw.files) && raw.files.length) return raw;
    } catch (_) {}
    return null;
  }

  // Ask GitHub which photos are in the folder (cached for 6 hours on this
  // browser). Falls back to the cached / built-in list on any failure.
  let photoListPromise = null;
  let photoListFailedAt = 0;
  function loadPhotoList(force) {
    const cached = cachedPhotoList();
    if (cached) photoFiles = cached.files.slice();
    if (!force && cached && (Date.now() - (cached.at || 0) < PHOTO_LIST_TTL)) return Promise.resolve(photoFiles);
    if (typeof fetch !== "function") return Promise.resolve(photoFiles);
    // one question at a time, and after a failed one wait 30 minutes
    if (photoListPromise) return photoListPromise;
    if (!force && photoListFailedAt && Date.now() - photoListFailedAt < 30 * 60 * 1000) return Promise.resolve(photoFiles);
    photoListPromise = fetch(PHOTO_LIST_API, { headers: { "Accept": "application/vnd.github+json" }, cache: "no-store" })
      .then(function (res) { if (!res.ok) throw new Error("GitHub " + res.status); return res.json(); })
      .then(function (items) {
        if (!Array.isArray(items)) throw new Error("no list");
        const files = naturalSort(items
          .filter(function (it) { return it && it.type === "file" && /\.(jpe?g|png|webp)$/i.test(String(it.name || "")); })
          .map(function (it) { return String(it.name); }));
        if (!files.length) throw new Error("empty");
        photoFiles = files;
        photoListFailedAt = 0;
        try { localStorage.setItem(PHOTO_LIST_CACHE, JSON.stringify({ at: Date.now(), files: files })); } catch (_) {}
        return photoFiles;
      })
      .catch(function () { photoListFailedAt = Date.now(); return photoFiles; })
      .then(function (list) { photoListPromise = null; return list; });
    return photoListPromise;
  }

  function currentGroup() {
    const hrHome = $("iba-hr-home"), workdesk = $("workdesk-view");
    if (hrHome && workdesk && !hrHome.classList.contains("hidden") && !workdesk.classList.contains("hidden")) return "hr";
    const m = String(window.__ibaActiveModule || "").toLowerCase();
    if (m === "inventory") return "inventory";
    if (m === "invoice" || m === "invoice-management") return "invoice";
    if (m === "login" || m === "home") return "login";
    // p537 (martin): HR = its own background: while an HR window is open, and always for HR-only people (Page access)
    try {
      const hd = document.getElementById("iba-hr-dim"); if (hd && !hd.hidden) return "hr";
      const PA = window.ibaPageAccess; if (PA && PA.app && PA.app("hr") === true && PA.data("invoice") === false && PA.data("material") === false) return "hr";
    } catch (_) {}
    const dsec = document.getElementById("wd-dashboard"); // 18.0.0 patch 22 (martin): Dashboard = its own background
    if (dsec && !dsec.classList.contains("hidden") && dsec.offsetParent !== null) return "dashboard";
    return "workdesk";
  }
  // Dashboard and the other WorkDesk pages are in the same module: repaint the photo when switching between them
  let lastPaintGroup = "";
  setInterval(function () {
    if (!document.body || !document.body.classList.contains("iba-shell-on")) { lastPaintGroup = ""; return; }
    const g = currentGroup();
    if (g === lastPaintGroup) return;
    const was = lastPaintGroup; lastPaintGroup = g;
    if (was && (g === "dashboard" || was === "dashboard" || g === "hr" || was === "hr")) paintLayer(storedBg(g));
  }, 300);

  function paintLayer(src) {
    const layer = $("iba-bg-layer");
    const onShell = document.body.classList.contains("iba-shell-on");
    if (layer) {
      if (onShell) {
        layer.style.display = "block";
        layer.style.backgroundImage = 'url("' + src + '")';
      } else {
        layer.style.backgroundImage = "";
        layer.style.display = "none";
      }
    }
    document.documentElement.style.setProperty("--iba-shell-bg", 'url("' + src + '")');
    document.body.style.backgroundImage = 'url("' + src + '")';
  }

  function notifyBackgrounds() {
    try { window.dispatchEvent(new CustomEvent("iba:backgrounds-changed")); } catch (_) {}
  }

  function applyGroupBackground(group, url) {
    if (PHONE_GROUPS.indexOf(group) >= 0) {
      if (url) { try { localStorage.setItem(bgKey(group), url); } catch (_) {} }
      notifyBackgrounds();
      return;
    }
    const g = GROUPS.indexOf(group) >= 0 ? group : currentGroup();
    if (url) {
      try { localStorage.setItem(bgKey(g), url); } catch (_) {}
    }
    const src = storedBg(g);
    const onShell = document.body.classList.contains("iba-shell-on");
    if (g === "login") {
      document.documentElement.style.setProperty("--iba-login-bg", 'url("' + src + '")');
      if (!onShell) {
        document.body.style.backgroundImage = 'url("' + src + '")';
        document.body.style.backgroundSize = "cover";
        document.body.style.backgroundPosition = "center center";
        const layer = $("iba-bg-layer");
        if (layer) {
          layer.style.display = "block";
          layer.style.backgroundImage = 'url("' + src + '")';
          layer.style.backgroundSize = "cover";
          layer.style.backgroundPosition = "center center";
        }
      }
    }
    if (onShell && g === currentGroup()) paintLayer(src);
  }

  function applyBackground() {
    GROUPS.forEach(function (g) {
      const src = storedBg(g);
      if (g === "login") document.documentElement.style.setProperty("--iba-login-bg", 'url("' + src + '")');
    });
    if (document.body.classList.contains("iba-shell-on")) paintLayer(storedBg(currentGroup()));
    else {
      const src = storedBg("login");
      document.documentElement.style.setProperty("--iba-login-bg", 'url("' + src + '")');
      document.body.style.backgroundImage = 'url("' + src + '")';
      document.body.style.backgroundSize = "cover";
      document.body.style.backgroundPosition = "center center";
      const layer = $("iba-bg-layer");
      if (layer) {
        layer.style.display = "block";
        layer.style.backgroundImage = 'url("' + src + '")';
        layer.style.backgroundSize = "cover";
        layer.style.backgroundPosition = "center center";
      }
    }
  }

  function isIrwin() {
    const superName = String(typeof SUPER_ADMIN_NAME !== "undefined" ? SUPER_ADMIN_NAME : "Irwin").trim().toLowerCase();
    const candidates = [
      window.currentApprover && (window.currentApprover.Name || window.currentApprover.name),
      typeof currentApprover !== "undefined" && currentApprover && (currentApprover.Name || currentApprover.name),
      window.currentUser && (window.currentUser.username || window.currentUser.Name),
      $("settings-name") && $("settings-name").value,
      $("iba-shell-username") && $("iba-shell-username").textContent
    ];
    return candidates.some(function (n) { return String(n || "").trim().toLowerCase() === superName; });
  }

  function tickClock() {
    if (document.hidden || (document.body && document.body.classList.contains('iba-office-on'))) return; // 18.0.0 patch 787: no clock work hidden / under the AI Office
    const now = (window.ibaQatarNow ? window.ibaQatarNow() : new Date()); // 18.0.0 patch 95: Qatar time on every device
    const h = now.getHours() % 12;
    const m = now.getMinutes();
    const s = now.getSeconds();
    const hourEl = $("iba-clock-hour");
    const minEl = $("iba-clock-minute");
    const secEl = $("iba-clock-second");
    if (hourEl) hourEl.style.transform = "rotate(" + (h * 30 + m * 0.5) + "deg)";
    if (minEl) minEl.style.transform = "rotate(" + (m * 6) + "deg)";
    if (secEl) secEl.style.transform = "rotate(" + (s * 6) + "deg)";
    const dateEl = $("iba-shell-date");
    if (dateEl) {
      const dt = now.toLocaleDateString("en-GB", {
        weekday: "short", day: "2-digit", month: "short", year: "numeric"
      });
      if (dateEl.textContent !== dt) dateEl.textContent = dt;
    }
  }

  function resolveUserName() {
    const list = [
      window.currentApprover && (window.currentApprover.Name || window.currentApprover.name),
      typeof currentApprover !== "undefined" && currentApprover && (currentApprover.Name || currentApprover.name),
      window.currentUser && (window.currentUser.Name || window.currentUser.username),
      $("settings-name") && $("settings-name").value,
      $("dashboard-username") && $("dashboard-username").textContent,
      $("welcome-person-name") && $("welcome-person-name").textContent
    ];
    for (let i = 0; i < list.length; i++) {
      const s = String(list[i] || "").trim();
      if (s && s.toLowerCase() !== "user") return s;
    }
    return "";
  }

  function paintUsername() {
    const el = $("iba-shell-username");
    if (!el) return;
    const name = resolveUserName();
    if (name) el.textContent = name;
    applyShellAccess();
  }

  function shellAccessMap() {
    const user = window.currentApprover || (typeof currentApprover !== "undefined" ? currentApprover : null) || null;
    const name = String(user && (user.Name || user.name) || "").trim().toLowerCase();
    const role = String(user && (user.Role || user.role) || "").trim().toLowerCase();
    const pos = String(user && (user.Position || user.position) || "").trim().toLowerCase();
    const superName = String(typeof SUPER_ADMIN_NAME !== "undefined" ? SUPER_ADMIN_NAME : "Irwin").trim().toLowerCase();
    const isSuper = !!(name && name === superName);
    const isAdmin = role === "admin";
    let vacation = false;
    try { vacation = typeof isVacationDelegateUser === "function" && !!isVacationDelegateUser(); } catch (_) {}
    const tokens = pos.split(/[^a-z0-9]+/).filter(Boolean);
    const finance = tokens.some(function (t) { return ["finance", "accounts", "accounting", "ceo", "coo"].indexOf(t) >= 0; });
    const epicorePos = tokens.some(function (t) { return ["finance", "accounts", "accounting", "ceo", "coo", "qs", "seniorqs"].indexOf(t) >= 0; });
    const payments = (typeof canCurrentUserAccessPayments === "function")
      ? !!canCurrentUserAccessPayments()
      : (isSuper || (isAdmin && tokens.some(function (t) { return ["finance", "accounts", "accounting"].indexOf(t) >= 0; })));
    return {
      "im-invoice-entry": isSuper,
      "im-batch-entry": isSuper,
      "im-summary-note": isSuper,
      "im-po-closeout": isSuper,
      "im-reporting": isAdmin || isSuper || vacation,
      "im-payments": payments,
      "epicore": isSuper || vacation || (isAdmin && epicorePos),
      "finance-report": isSuper || (isAdmin && finance),
      "po-system": isSuper
    };
  }

  const BRANCH_SEARCH = { "im-invoice-entry": "im-po-search-input", "im-reporting": "im-reporting-search" };
  function openBranchDefault(group) {
    const btns = group.querySelectorAll(":scope > .iba-nav-sub > li > [data-iba-nav]");
    let key = "";
    let access = {};
    try { access = shellAccessMap() || {}; } catch (_) {}
    for (let i = 0; i < btns.length; i++) {
      const k = btns[i].getAttribute("data-iba-nav");
      const li = btns[i].closest("li");
      if (k === "epicore" || (li && li.style.display === "none") || access[k] === false) continue;
      key = k; break;
    }
    if (!key) return;
    openPage(key);
    const id = BRANCH_SEARCH[key];
    // no keyboard pop-up on touch screens
    if (!id || (window.matchMedia && !window.matchMedia("(pointer: fine)").matches)) return;
    let n = 0;
    (function tryFocus() {
      const el = document.getElementById(id);
      if (el && el.offsetParent !== null && !el.disabled) { try { el.focus({ preventScroll: false }); el.select(); } catch (_) {} return; }
      if (++n < 12) setTimeout(tryFocus, 120);
    })();
  }

  function firstAllowedImPage() {
    const root = document.querySelector("#iba-app-shell [data-iba-im-root]");
    if (!root) return "";
    const order = ["im-invoice-entry", "im-batch-entry", "im-summary-note", "im-reporting", "im-payments", "im-po-closeout"];
    for (let i = 0; i < order.length; i++) {
      const el = root.querySelector('[data-iba-nav="' + order[i] + '"]');
      const li = el && el.closest("li");
      if (li && li.style.display !== "none") return order[i];
    }
    return "";
  }

  function applyShellAccess() {
    const map = shellAccessMap();
    document.querySelectorAll("#iba-app-shell [data-iba-nav]").forEach(function (el) {
      const key = el.getAttribute("data-iba-nav");
      if (!Object.prototype.hasOwnProperty.call(map, key)) return;
      const li = el.closest("li") || el;
      li.style.display = map[key] ? "" : "none";
    });
    document.querySelectorAll("#iba-app-shell [data-iba-im-branch], #iba-app-shell [data-iba-im-root]").forEach(function (group) {
      const items = group.querySelectorAll(":scope > ul > li");
      const any = Array.from(items).some(function (li) { return li.style.display !== "none"; });
      group.style.display = any ? "" : "none";
    });
    const park = document.querySelector('#iba-dash-stack [data-iba-sys="im"]');
    if (park) {
      const first = firstAllowedImPage();
      park.style.display = first ? "" : "none";
      if (first) park.setAttribute("data-iba-dash-park", first);
    }
  }

  function stripSearchChrome(sectionId) {
    const root = $(sectionId);
    if (!root) return;
    root.querySelectorAll(".wd-premium-searchbar, .search-and-filter-group, .wd-search-field, .search-bar-local").forEach(function (el) {
      el.style.setProperty("background", "transparent", "important");
      el.style.setProperty("background-color", "transparent", "important");
      el.style.setProperty("box-shadow", "none", "important");
      el.style.setProperty("border", "0", "important");
      el.style.setProperty("padding", "0", "important");
    });
    // 14.0.0 patch 3: the search field colours now come from css/iba-ui.css
    // (glass field, gold focus ring), so no inline white background here.
  }

  function placeJobOtherField() {
    const other = $("job-other-specify");
    const jobFor = $("job-for");
    if (!other || !jobFor) return;
    const typeGroup = jobFor.closest(".form-group");
    if (!typeGroup || !typeGroup.parentNode) return;
    if (other.parentNode !== typeGroup.parentNode || other.previousElementSibling !== typeGroup) {
      typeGroup.parentNode.insertBefore(other, typeGroup.nextSibling);
    }
  }

  function unlockJobDropdowns() {
    const modal = $("standard-job-modal");
    if (!modal) return;
    const nodes = [modal];
    modal.querySelectorAll(".transfer-2col-grid, .transfer-col, .form-group, .choices").forEach(function (el) { nodes.push(el); });
    nodes.forEach(function (el) {
      el.style.setProperty("overflow", "visible", "important");
    });
    // 14.0.0 patch 6: the form scrolls inside its panel (Add / Clear / Cancel stay
    // in view on short screens). The page's lists are plain selects now, so the
    // panel and its body no longer need to spill over.
    modal.querySelectorAll(".modal-container, .modal-content").forEach(function (el) {
      el.style.removeProperty("overflow");
    });
  }

  function copyChoicesToSelect(instance, selectEl) {
    if (!instance || !selectEl || !instance._store) return false;
    const list = instance._store.choices || [];
    if (!list.length) return false;
    const cur = selectEl.value;
    selectEl.innerHTML = "";
    list.forEach(function (c) {
      if (!c || c.placeholder) return;
      const opt = document.createElement("option");
      opt.value = c.value;
      opt.textContent = c.label || c.value;
      opt.disabled = !!c.disabled;
      selectEl.appendChild(opt);
    });
    if (cur) selectEl.value = cur;
    return selectEl.options.length > 1;
  }

  function paintNativeJobSelects() {
    const siteEl = $("job-site");
    if (siteEl) {
      let filled = false;
      try {
        if (typeof allSitesCSVData !== "undefined" && allSitesCSVData && allSitesCSVData.length) {
          siteEl.innerHTML = "";
          const first = document.createElement("option");
          first.value = "";
          first.textContent = "Select a Site";
          siteEl.appendChild(first);
          allSitesCSVData.forEach(function (site) {
            if (!site || !site.site) return;
            const opt = document.createElement("option");
            opt.value = site.site;
            opt.textContent = site.description ? (site.site + " - " + site.description) : String(site.site);
            siteEl.appendChild(opt);
          });
          filled = siteEl.options.length > 1;
        }
      } catch (_) {}
      if (!filled) {
        try { copyChoicesToSelect(siteSelectChoices, siteEl); } catch (_) {}
      }
    }
    const attEl = $("job-attention");
    if (attEl) {
      let filled = false;
      const keep = attEl.value;
      try { filled = copyChoicesToSelect(attentionSelectChoices, attEl); } catch (_) {}
      if (!filled) {
        try {
          const cache = (typeof allApproverDataCache !== "undefined") ? allApproverDataCache : null;
          const rows = cache && (Array.isArray(cache) ? cache : Object.values(cache));
          if (rows && rows.length) {
            attEl.innerHTML = "";
            const first = document.createElement("option");
            first.value = "";
            first.textContent = "Select Attention";
            attEl.appendChild(first);
            rows.forEach(function (p) {
              const name = (p && (p.Name || p.name)) || "";
              if (!name) return;
              const opt = document.createElement("option");
              opt.value = name;
              opt.textContent = name;
              attEl.appendChild(opt);
            });
          }
        } catch (_) {}
      }
      // 17.0.4 p8: "None" is always offered (job saved with no attention)
      if (attEl.options.length && !Array.prototype.some.call(attEl.options, function (o) { return o.value === "None"; })) {
        const none = document.createElement("option");
        none.value = "None";
        none.textContent = "None (Clear Selection)";
        attEl.insertBefore(none, attEl.options[1] || null);
      }
      if (keep && attEl.value !== keep && Array.prototype.some.call(attEl.options, function (o) { return o.value === keep; })) attEl.value = keep;
    }
  }

  function refillJobDropdowns() {
    try {
      if (typeof populateSiteDropdown === "function") {
        const p = populateSiteDropdown();
        if (p && typeof p.then === "function") p.then(paintNativeJobSelects).catch(function () { paintNativeJobSelects(); });
      }
    } catch (_) {}
    try {
      if (typeof populateAttentionDropdown === "function" && typeof attentionSelectChoices !== "undefined" && attentionSelectChoices) {
        const p = populateAttentionDropdown(attentionSelectChoices);
        if (p && typeof p.then === "function") p.then(paintNativeJobSelects).catch(function () { paintNativeJobSelects(); });
      }
    } catch (_) {}
    paintNativeJobSelects();
    setTimeout(paintNativeJobSelects, 400);
    setTimeout(paintNativeJobSelects, 1200);
  }

  function portJobChoicesDropdown(select, show) {
    return;
  }

  let dashFocusPinnedWas = null;
  let dashFocusSection = "";
  let dashFocusStatus = "";
  let dashFocusPay = "";

  function resolveFocusCard() {
    const cards = document.querySelectorAll("#wd-active-dashboard-cards .wd-active-status-card");
    if (dashFocusStatus) {
      const live = Array.prototype.find.call(cards, function (el) {
        if ((el.getAttribute("data-status") || "") !== dashFocusStatus) return false;
        if (!dashFocusPay) return true;
        return (el.getAttribute("data-payment-view") || "") === dashFocusPay;
      });
      if (live) return live;
    }
    const section = dashSections().find(function (s) { return s.id === dashFocusSection; });
    if (section) {
      const direct = section.el.querySelector(".wd-active-status-card.active:not(.wd-search-category-match)");
      if (direct) return direct;
      const any = section.el.querySelector(".wd-active-status-card.active");
      if (any) return any;
      const first = section.el.querySelector(".wd-active-status-card");
      if (first) return first;
    }
    return document.querySelector("#wd-active-dashboard-cards .wd-active-status-card.active");
  }

  function rememberFocusCard(card) {
    if (!card) return;
    dashFocusStatus = card.getAttribute("data-status") || "";
    dashFocusPay = card.getAttribute("data-payment-view") || "";
  }

  function dashSections() {
    return [
      { id: "person", el: document.querySelector("#wd-active-dashboard-cards .wd-dashboard-person-section"), label: "My tasks" },
      { id: "01", el: document.querySelector("#wd-active-dashboard-cards .wd-preliminary-section"), label: "1 Preliminary" },
      { id: "02", el: document.querySelector("#wd-active-dashboard-cards .wd-approval-section"), label: "2 Approval" },
      { id: "03", el: document.querySelector("#wd-active-dashboard-cards .wd-finance-section"), label: "3 Finance" }
    ].filter(function (s) { return s.el; });
  }

  function dashSectionIcon(id) {
    if (id === "person") return "fa-regular fa-user";
    if (id === "01") return "fa-solid fa-house";
    if (id === "02") return "fa-regular fa-file-lines";
    return "fa-solid fa-database";
  }

  function dashMiniIcon(name) {
    const n = String(name || "").toLowerCase();
    if (n.indexOf("srv") >= 0) return "fa-regular fa-star";
    if (n.indexOf("new") >= 0 || n.indexOf("entry") >= 0) return "fa-regular fa-file";
    if (n.indexOf("pending") >= 0) return "fa-regular fa-clock";
    if (n.indexOf("hold") >= 0) return "fa-solid fa-pause";
    if (n.indexOf("ipc") >= 0) return "fa-solid fa-layer-group";
    if (n.indexOf("approval") >= 0 || n.indexOf("ceo") >= 0) return "fa-solid fa-user-check";
    if (n.indexOf("summary") >= 0) return "fa-solid fa-book";
    if (n.indexOf("process") >= 0) return "fa-solid fa-gears";
    if (n.indexOf("report") >= 0) return "fa-solid fa-chart-column";
    if (n.indexOf("paid") >= 0 || n.indexOf("history") >= 0) return "fa-solid fa-clock-rotate-left";
    if (n.indexOf("account") >= 0 || n.indexOf("payment") >= 0) return "fa-solid fa-wallet";
    return "fa-regular fa-circle";
  }

  let lastDashBuild = "";
  function syncDashStack(opts) {
    const keepSection = !!(opts && opts.keepSection);
    const layers = $("iba-dash-layers");
    const cardsBox = $("iba-dash-front-cards");
    const stack = $("iba-dash-stack");
    let hero = $("iba-dash-hero");
    if (!layers || !cardsBox || !stack) return;
    if (!hero) {
      hero = document.createElement("div");
      hero.id = "iba-dash-hero";
      hero.className = "iba-dash-hero";
      stack.insertBefore(hero, cardsBox);
    }
    if (layers.parentNode !== stack) {
      stack.insertBefore(layers, hero);
    }
    const activeCard = resolveFocusCard();
    if (!activeCard) {
      if (!(document.body.classList.contains("iba-dash-focus") && dashFocusSection)) {
        exitDashFocus();
      }
      return;
    }
    const sections = dashSections();
    const activeSection = sections.find(function (s) { return s.el.contains(activeCard); }) || sections[0];
    if (!keepSection || !dashFocusSection) dashFocusSection = (activeSection && activeSection.id) || dashFocusSection;
    const showSection = sections.find(function (s) { return s.id === dashFocusSection; }) || activeSection;
    // 15.0.0 patch 11: a background refresh of the same area rebuilds the cards
    // without replaying their slide-in, so the Dashboard no longer looks like it
    // reloads every time a task changes.
    const quietId = (showSection && showSection.id) || "";
    const quiet = keepSection && quietId === lastDashBuild && !!cardsBox.querySelector(".iba-dash-mini");
    lastDashBuild = quietId;
    stack.classList.toggle("iba-dash-quiet", quiet);
    const frontLabel = (activeCard.getAttribute("data-dashboard-label") || (showSection && showSection.label) || "My personal tasks").trim();
    const tag = (showSection && showSection.id === "person") ? "Personal" : ((showSection && showSection.label) || "").replace(/^\d+\s*/, "");
    layers.innerHTML = "";
    layers.style.removeProperty("height");
    const peek = sections.filter(function (s) { return !(showSection && s.id === showSection.id); });
    peek.forEach(function (s) {
      const rail = document.createElement("button");
      rail.type = "button";
      rail.className = "iba-dash-rail";
      rail.setAttribute("data-iba-dash-rail", s.id);
      rail.innerHTML = '<i class="' + dashSectionIcon(s.id) + '"></i><span></span>';
      rail.querySelector("span").textContent = s.label.replace(/^\d+\s*/, "");
      layers.appendChild(rail);
    });
    hero.innerHTML = '<span class="iba-dash-hero-ico"><i class="' + dashSectionIcon((showSection && showSection.id) || "person") + '"></i></span><span class="iba-dash-hero-copy"><small>WELCOME</small><strong></strong><em></em></span>';
    hero.querySelector("strong").textContent = frontLabel;
    hero.querySelector("em").textContent = tag;
    // 14.0.0 patch 10: the picked area's card stays lit in its own colour
    hero.setAttribute("data-section", (showSection && showSection.id) || "person");
    cardsBox.innerHTML = "";
    if (showSection) {
      const group = document.createElement("div");
      group.className = "iba-dash-section-label";
      group.textContent = showSection.id === "person" ? "MY ENTRY" : tag.toUpperCase();
      cardsBox.appendChild(group);
      const q = String(($("wd-active-dashboard-search") || {}).value || "").trim();
      const selectedStatus = activeCard.getAttribute("data-status") || "";
      const selectedPay = activeCard.getAttribute("data-payment-view") || "";
      const foundTitles = [];
      showSection.el.querySelectorAll(".wd-active-status-card").forEach(function (card) {
        if (q) {
          const sectionHasHit = !!showSection.el.querySelector(".wd-search-category-match");
          if (sectionHasHit && !card.classList.contains("wd-search-category-match")) return;
        }
        const status = card.getAttribute("data-status") || "";
        const pay = card.getAttribute("data-payment-view") || "";
        const em = card.querySelector("em");
        const title = ((em && em.textContent.trim()) || card.getAttribute("data-dashboard-label") || "Card").replace(/\s+\d+\s*$/, "");
        const btn = document.createElement("button");
        btn.type = "button";
        const isCurrent = status === selectedStatus && pay === selectedPay;
        const isFound = !!(q && card.classList.contains("wd-search-category-match") && !isCurrent);
        btn.className = "iba-dash-mini" + (isCurrent ? " is-active" : "") + (isFound ? " iba-dash-found" : "");
        if (isFound) foundTitles.push(title);
        btn.setAttribute("data-iba-mini-status", status);
        if (pay) btn.setAttribute("data-iba-mini-pay", pay);
        btn.innerHTML = '<i class="' + dashMiniIcon(title) + '"></i><span></span>';
        btn.querySelector("span").textContent = title;
        btn.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          let sel = '#wd-active-dashboard-cards .wd-active-status-card[data-status="' + status.replace(/"/g, "") + '"]';
          if (pay) sel += '[data-payment-view="' + pay.replace(/"/g, "") + '"]';
          const live = document.querySelector(sel);
          if (!live) return;
          rememberFocusCard(live);
          live.click();
        });
        cardsBox.appendChild(btn);
      });
      if (foundTitles.length) {
        const note = document.createElement("div");
        note.className = "iba-dash-found-note";
        note.textContent = "Found in " + foundTitles.join(", ");
        const firstMini = cardsBox.querySelector(".iba-dash-mini");
        if (firstMini) cardsBox.insertBefore(note, firstMini);
        else cardsBox.appendChild(note);
      }
    }
    const label = (activeCard.getAttribute("data-dashboard-label") || "").trim();
    if (window.__ibaNavKey === "wd-dashboard") setTitle("WorkDesk", label || "Dashboard");
    stack.hidden = false;
    blinkDashSearchRails();
    setTimeout(blinkDashSearchRails, 60);
  }

    function blinkDashSearchRails() {
    const q = String(($("wd-active-dashboard-search") || {}).value || "").trim().toLowerCase();
    document.querySelectorAll(".iba-dash-rail").forEach(function (rail) {
      rail.classList.remove("iba-dash-blink");
    });
    if (!q || q.length < 2) return;

    const payHit = typeof wdGlobalPaymentSearchHasMatch === "function" && (
      wdGlobalPaymentSearchHasMatch(q) ||
      (typeof wdDashboardSearchValue === "function" && wdGlobalPaymentSearchHasMatch(wdDashboardSearchValue()))
    );

    dashSections().forEach(function (s) {
      const rail = document.querySelector('.iba-dash-rail[data-iba-dash-rail="' + s.id + '"]');
      if (!rail || rail.classList.contains("is-front")) return;
      const hit = !!(s.el && s.el.querySelector(".wd-active-status-card.wd-search-category-match"));
      if (hit || (s.id === "03" && payHit)) rail.classList.add("iba-dash-blink");
    });
  }

  function captureByAttr(sel, attr) {
    const map = {};
    document.querySelectorAll(sel).forEach(function (el) {
      const k = el.getAttribute(attr);
      if (!k) return;
      const r = el.getBoundingClientRect();
      if (r.width > 2 && r.height > 2) map[k] = r;
    });
    return map;
  }

  function flipEl(el, from) {
    if (!el || !from) return;
    const to = el.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const sx = from.width / Math.max(to.width, 1);
    const sy = from.height / Math.max(to.height, 1);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.03 && Math.abs(sy - 1) < 0.03) return;
    el.style.transition = "none";
    el.style.transformOrigin = "top left";
    el.style.willChange = "transform";
    el.style.transform = "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")";
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        el.style.transition = "transform 0.52s cubic-bezier(.22,.82,.24,1)";
        el.style.transform = "none";
      });
    });
    setTimeout(function () {
      el.style.transition = "";
      el.style.transform = "";
      el.style.transformOrigin = "";
      el.style.willChange = "";
    }, 600);
  }

  function glowHero() {
    const hero = $("iba-dash-hero");
    if (!hero) return;
    hero.classList.remove("iba-dash-hero-glow");
    void hero.offsetWidth;
    hero.classList.add("iba-dash-hero-glow");
  }

  function playSectionMorph(fromRect, railsBefore) {
    const hero = $("iba-dash-hero");
    if (hero && fromRect) flipEl(hero, fromRect);
    glowHero();
    document.querySelectorAll(".iba-dash-rail").forEach(function (el) {
      const id = el.getAttribute("data-iba-dash-rail");
      if (id && railsBefore && railsBefore[id]) flipEl(el, railsBefore[id]);
    });
  }

  function enterDashFocus() {
    const staying = document.body.classList.contains("iba-dash-focus") && !!dashFocusSection;
    const sysFrom = staying ? null : captureByAttr(".iba-nav-list [data-iba-sys]", "data-iba-sys");
    if (!document.body.classList.contains("iba-dash-focus")) {
      dashFocusPinnedWas = document.body.classList.contains("iba-sidebar-pinned");
      document.body.classList.add("iba-dash-focus");
      document.body.classList.add("iba-sidebar-pinned");
    }
    const stack = $("iba-dash-stack");
    if (stack) stack.hidden = false;
    syncDashStack({ keepSection: staying });
    if (!staying) {
      requestAnimationFrame(function () {
        document.querySelectorAll("#iba-dash-stack [data-iba-sys]").forEach(function (el) {
          const k = el.getAttribute("data-iba-sys");
          if (sysFrom && sysFrom[k]) flipEl(el, sysFrom[k]);
        });
        const hero = $("iba-dash-hero");
        if (hero) {
          hero.classList.remove("iba-dash-hero-in");
          void hero.offsetWidth;
          hero.classList.add("iba-dash-hero-in");
        }
        setTimeout(glowHero, 480);
      });
    }
    applyViewDensity();
  }

  function exitDashFocus() {
    lastDashBuild = "";
    document.body.classList.remove("iba-dash-focus");
    const stack = $("iba-dash-stack");
    if (stack) stack.hidden = true;
    if (dashFocusPinnedWas === false) document.body.classList.remove("iba-sidebar-pinned");
    dashFocusPinnedWas = null;
    dashFocusSection = "";
    dashFocusStatus = "";
    dashFocusPay = "";
    applyViewDensity();
  }

  function glideSystemHome(sysFrom) {
    if (!sysFrom) return;
    const run = function () {
      document.querySelectorAll(".iba-nav-list > li.iba-nav-group").forEach(function (li) {
        const btn = li.querySelector(":scope > [data-iba-sys]");
        if (!btn) return;
        const from = sysFrom[btn.getAttribute("data-iba-sys")];
        if (!from) return;
        const to = li.getBoundingClientRect();
        if (to.width < 2 || to.height < 2) return;
        const dy = from.top - to.top;
        if (Math.abs(dy) < 6) return;
        li.style.transition = "none";
        li.style.transform = "translateY(" + dy + "px)";
        li.style.opacity = "0.4";
        li.style.zIndex = "5";
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            li.style.transition = "transform 0.72s cubic-bezier(.22,.82,.24,1), opacity 0.4s ease";
            li.style.transform = "none";
            li.style.opacity = "1";
          });
        });
        setTimeout(function () {
          li.style.transition = "";
          li.style.transform = "";
          li.style.opacity = "";
          li.style.zIndex = "";
        }, 800);
      });
    };
    setTimeout(run, 30);
  }

  function bindDashFocus() {
    document.addEventListener("click", function (e) {
      const back = e.target.closest && e.target.closest("#iba-dash-back");
      if (back) {
        e.preventDefault();
        e.stopPropagation();
        const sysFrom = captureByAttr("#iba-dash-stack [data-iba-sys]", "data-iba-sys");
        try {
          if (typeof WD_DASHBOARD_NONE !== "undefined") wdActiveDashboardSelectedStatus = WD_DASHBOARD_NONE;
          else wdActiveDashboardSelectedStatus = "";
          wdAllActiveCorkboardSelectedSiteKey = "";
          wdActiveDashboardSelectedQueueDate = "";
          wdPaymentPocketShowPaidHistory = false;
        } catch (_) {}
        exitDashFocus();
        try {
          document.querySelectorAll("#wd-active-dashboard-cards .wd-active-status-card.active").forEach(function (el) {
            el.classList.remove("active");
          });
          if (typeof wdRenderDashboardCards === "function") wdRenderDashboardCards();
          if (typeof wdRenderDashboardList === "function") wdRenderDashboardList();
        } catch (_) {}
        setTitle("WorkDesk", "Dashboard");
        glideSystemHome(sysFrom);
        return;
      }
      const rail = e.target.closest && e.target.closest("[data-iba-dash-rail]");
      if (rail) {
        e.preventDefault();
        e.stopPropagation();
        rail.classList.add("iba-dash-pick");
        const fromRect = rail.getBoundingClientRect();
        const railsBefore = captureByAttr(".iba-dash-rail", "data-iba-dash-rail");
        dashFocusSection = rail.getAttribute("data-iba-dash-rail") || "";
        const section = dashSections().find(function (s) { return s.id === dashFocusSection; });
        const q = String(($("wd-active-dashboard-search") || {}).value || "").trim();
        const firstMatch = section && q ? section.el.querySelector(".wd-active-status-card.wd-search-category-match") : null;
        const selected = document.querySelector("#wd-active-dashboard-cards .wd-active-status-card.active");
        const alreadyOn = !!(section && selected && section.el.contains(selected) && !selected.classList.contains("wd-search-category-muted"));
        const first = firstMatch || (section && section.el.querySelector(".wd-active-status-card"));
        const finish = function () {
          playSectionMorph(fromRect, railsBefore);
        };
        if (first && (!alreadyOn || (firstMatch && firstMatch !== selected))) {
          rememberFocusCard(first);
          first.click();
          setTimeout(finish, 40);
        } else {
          syncDashStack({ keepSection: true });
          finish();
        }
        return;
      }
      const park = e.target.closest && e.target.closest("[data-iba-dash-park]");
      if (park) {
        e.preventDefault();
        const sysFrom = captureByAttr("#iba-dash-stack [data-iba-sys]", "data-iba-sys");
        const key = park.getAttribute("data-iba-dash-park");
        exitDashFocus();
        glideSystemHome(sysFrom);
        if (key) openPage(key);
        return;
      }
      if (e.target.closest && e.target.closest("#wd-active-dashboard-clear")) {
        return;
      }
      if (e.target.closest && e.target.closest("#wd-active-dashboard-cards .wd-active-status-card")) {
        const card = e.target.closest(".wd-active-status-card");
        rememberFocusCard(card);
        setTimeout(function () {
          const none = (typeof WD_DASHBOARD_NONE !== "undefined") ? WD_DASHBOARD_NONE : "";
          const selected = (typeof wdActiveDashboardSelectedStatus !== "undefined") ? wdActiveDashboardSelectedStatus : "";
          if (selected && selected !== none) enterDashFocus();
        }, 80);
      }
    });
  }

  function setTitle(group, detail) {
    const t = $("iba-shell-page-title");
    const d = $("iba-shell-page-detail");
    window.__ibaShellTitle = { group: group || "", detail: detail || "" };
    if (t) t.textContent = group || "";
    if (d) d.textContent = detail || "";
  }

  function lockTitle(group, detail) {
    setTitle(group, detail);
    [0, 40, 160, 400].forEach(function (ms) {
      setTimeout(function () { setTitle(group, detail); }, ms);
    });
  }

  function setActiveNav(key) {
    document.querySelectorAll("#iba-app-shell [data-iba-nav]").forEach(el => {
      el.classList.toggle("is-active", el.getAttribute("data-iba-nav") === key);
    });
    const list = document.querySelector("#iba-app-shell .iba-nav-list");
    if (list) {
      list.querySelectorAll(":scope > .iba-nav-group").forEach(function (group) {
        group.classList.toggle("is-open", !!group.querySelector('[data-iba-nav].is-active'));
      });
    }
    const imRoot = document.querySelector("[data-iba-im-root]");
    if (imRoot) {
      const entryKeys = ["im-invoice-entry", "im-batch-entry", "im-summary-note"];
      const financeKeys = ["im-reporting", "im-payments", "im-po-closeout", "epicore"];
      imRoot.querySelectorAll("[data-iba-im-branch]").forEach(function (branch) {
        const kind = branch.getAttribute("data-iba-im-branch");
        const open = (kind === "entry" && entryKeys.indexOf(key) >= 0) || (kind === "finance" && financeKeys.indexOf(key) >= 0);
        branch.classList.toggle("is-open", open);
      });
    }
  }

  function applyViewDensity() {
    const pinned = document.body.classList.contains("iba-sidebar-pinned");
    const side = pinned ? 248 : 0;
    const w = Math.max(0, window.innerWidth - side);
    const h = window.innerHeight;
    document.body.classList.toggle("iba-view-narrow", w < 1200);
    document.body.classList.toggle("iba-view-tight", w < 980);
    document.body.classList.toggle("iba-view-short", h < 860);
    document.body.classList.toggle("iba-view-short2", h < 760);
  }

  function isPinned() {
    try { return localStorage.getItem("iba-sidebar-pinned") === "1"; } catch (_) { return false; }
  }

  function setPinned(on) {
    document.body.classList.toggle("iba-sidebar-pinned", !!on);
    document.body.classList.remove("iba-sidebar-peek");
    try { localStorage.setItem("iba-sidebar-pinned", on ? "1" : "0"); } catch (_) {}
    const btn = $("iba-sidebar-pin");
    if (btn) btn.title = on ? "Unpin side panel" : "Pin side panel";
    applyViewDensity();
  }

  let peekTimer = 0;
  function peekSidebar(on) {
    if (document.body.classList.contains("iba-sidebar-pinned")) return;
    clearTimeout(peekTimer);
    if (on) document.body.classList.add("iba-sidebar-peek");
    else peekTimer = setTimeout(function () { document.body.classList.remove("iba-sidebar-peek"); }, 160);
  }

  function showShell() {
    document.body.classList.add("iba-shell-on");
    const shell = $("iba-app-shell");
    if (shell) shell.classList.remove("hidden");
    const name = resolveUserName();
    if ($("iba-shell-username")) $("iba-shell-username").textContent = name || "User";
    paintUsername();
    document.body.classList.toggle("iba-is-super-admin", isIrwin());
    setPinned(isPinned());
    applyBackground();
    if (isIrwin()) {
      renderBgPicker();
      paintOpeningPicker();
    }
  }

  function hideShell() {
    document.body.classList.remove("iba-shell-on", "iba-shell-nav-open");
    const shell = $("iba-app-shell");
    if (shell) shell.classList.add("hidden");
    const layer = $("iba-bg-layer");
    if (layer) {
      layer.style.backgroundImage = "";
      layer.style.display = "none";
    }
    applyGroupBackground("login");
  }

  async function openPage(key) {
    const access = shellAccessMap();
    if (Object.prototype.hasOwnProperty.call(access, key) && !access[key]) return;
    window.__ibaNavKey = key;
    showShell();
    document.body.classList.remove("iba-shell-nav-open", "iba-sidebar-peek");
    if (key !== "wd-add-job") {
      document.body.classList.remove("iba-add-job-page");
      const jobModal = $("standard-job-modal");
      if (jobModal) jobModal.classList.add("hidden");
    }
    const review = $("wd-inv-request-review");
    if (review) {
      if (key === "inv-request-review") review.classList.remove("hidden");
      else review.classList.add("hidden");
    }
    document.body.classList.toggle("iba-page-request-review", key === "inv-request-review");
    setActiveNav(key);
    if (key !== "dashboard") exitDashFocus();

    const showViewFn = window.showView;
    const showWd = window.showWorkdeskSection;
    const showIm = window.showIMSection;

    const bindInv = window.ibaBindTaskSurface;

    const hrHome = $("iba-hr-home");
    if (hrHome) {
      hrHome.classList.add("hidden");
      if (key !== "hr-home") window.ibaHr?.closePreview?.();
    }

    switch (key) {
      case "hr-home": {
        const access = window.ibaPageAccess;
        if (!["hr-list", "hr-schedule", "hr-new"].some(id => access?.can(id) === true) && !window.ibaHr?.canDeploymentReport?.()) return;
        window.__ibaActiveModule = "hr";
        document.body.classList.remove("inventory-mode");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        document.querySelectorAll("#workdesk-view .workdesk-section").forEach(section => section.classList.add("hidden"));
        const home = hrHome || document.createElement("section");
        home.id = "iba-hr-home";
        home.className = "workdesk-section";
        if (!home.querySelector("[data-iba-hr-preview]")) {
          home.innerHTML = '<div data-iba-hr-preview aria-label="HR workspace"></div>';
        }
        document.querySelector('#iba-app-shell [data-iba-hr-group]')?.classList.add("is-open");
        const content = $("workdesk-content-area");
        if (content && home.parentElement !== content) content.appendChild(home);
        setTitle("Manpower (HR)", "Home");
        lastPaintGroup = "hr";
        paintLayer(storedBg("hr"));
        break;
      }
      case "dashboard":
        try { window.__ibaActiveModule = "workdesk"; } catch (_) {}
        document.body.classList.remove("inventory-mode");
        exitDashFocus();
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-dashboard");
        if (typeof window.wdResetDashboardSearchAndSelection === "function") window.wdResetDashboardSearchAndSelection();
        else exitDashFocus();
        setTitle("WorkDesk", "Dashboard");
        break;
      case "wd-add-job":
        try { window.__ibaActiveModule = "workdesk"; } catch (_) {}
        document.body.classList.remove("inventory-mode");
        document.body.classList.add("iba-add-job-page");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        document.querySelectorAll("#workdesk-view .workdesk-section").forEach(function (s) { s.classList.add("hidden"); });
        const pendingEdit = window.__ibaJobEditEntry || null;
        if (pendingEdit) window.__ibaJobEditEntry = null;
        if (pendingEdit && typeof window.openStandardJobModal === "function") window.openStandardJobModal("Edit", pendingEdit);
        else if (typeof window.openStandardJobModal === "function") window.openStandardJobModal("Add");
        placeJobOtherField();
        unlockJobDropdowns();
        refillJobDropdowns();
        setTimeout(placeJobOtherField, 50);
        setTimeout(unlockJobDropdowns, 50);
        setTimeout(refillJobDropdowns, 80);
        setTitle("WorkDesk", "Add New Job");
        break;
      case "wd-active-task":
        try { window.__ibaActiveModule = "workdesk"; } catch (_) {}
        document.body.classList.remove("inventory-mode");
        if (typeof bindInv === "function") bindInv("workdesk");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-activetask");
        stripSearchChrome("wd-activetask");
        setTitle("WorkDesk", "Active Task");
        break;
      case "wd-job-records":
        try { window.__ibaActiveModule = "workdesk"; } catch (_) {}
        document.body.classList.remove("inventory-mode");
        if (typeof isolateJobRecordsStage === "function") isolateJobRecordsStage("workdesk");
        try {
          if (typeof wdReportDefaultJobTypes === "function") {
            const types = wdReportDefaultJobTypes();
            if (typeof currentReportFilter !== "undefined" && !types.includes(currentReportFilter)) currentReportFilter = types[0];
          }
        } catch (_) {}
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-reporting");
        stripSearchChrome("wd-reporting");
        lockTitle("WorkDesk", "Job Records");
        if (typeof wdUiSetRecordsHeroContext === "function") wdUiSetRecordsHeroContext("workdesk");
        break;
      case "inv-active-job":
        try { window.__ibaActiveModule = "inventory"; } catch (_) {}
        document.body.classList.add("inventory-mode");
        if (typeof isolateJobRecordsStage === "function") isolateJobRecordsStage("");
        if (typeof bindInv === "function") bindInv("inventory");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("inv-active-job");
        lockTitle("Inventory", "Active Job");
        break;
      case "inv-work-history":
        try { window.__ibaActiveModule = "inventory"; } catch (_) {}
        document.body.classList.add("inventory-mode");
        if (typeof isolateJobRecordsStage === "function") isolateJobRecordsStage("inventory");
        try {
          if (typeof wdReportDefaultJobTypes === "function") {
            const types = wdReportDefaultJobTypes();
            if (typeof currentReportFilter !== "undefined" && !types.includes(currentReportFilter)) currentReportFilter = types[0];
          }
        } catch (_) {}
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-reporting");
        lockTitle("Inventory", "Work History");
        if (typeof wdUiSetRecordsHeroContext === "function") wdUiSetRecordsHeroContext("inventory");
        break;
      case "inv-request-review":
        try { window.__ibaActiveModule = "inventory"; } catch (_) {}
        document.body.classList.add("inventory-mode");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof window.openInventoryRequestReview === "function") window.openInventoryRequestReview();
        setTitle("Inventory", "Request Review");
        break;
      case "inv-material-stock":
        try { window.__ibaActiveModule = "inventory"; } catch (_) {}
        document.body.classList.add("inventory-mode");
        if (typeof isolateJobRecordsStage === "function") isolateJobRecordsStage("");
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-material-stock");
        setTitle("Inventory", "Material Stock");
        break;
      case "im-invoice-entry":
      case "im-batch-entry":
      case "im-summary-note":
      case "im-reporting":
      case "im-payments":
      case "im-po-closeout":
        try { window.__ibaActiveModule = "invoice"; } catch (_) {}
        document.body.classList.remove("inventory-mode");
        if (typeof showViewFn === "function") showViewFn("invoice-management");
        if (typeof showIm === "function") showIm(key);
        setTitle("Invoice Management", ({
          "im-invoice-entry": "Invoice Entry",
          "im-batch-entry": "Batch Entry",
          "im-summary-note": "Summary Note",
          "im-reporting": "Invoice Records",
          "im-payments": "Payments",
          "im-po-closeout": "PO Close Out"
        })[key]);
        break;
      case "settings":
        if (typeof showViewFn === "function") showViewFn("workdesk");
        if (typeof showWd === "function") await showWd("wd-settings");
        setTitle("Settings", isIrwin() ? "Super Admin" : "Account");
        renderBgPicker(isIrwin());
        paintOpeningPicker();
        break;
      default:
        break;
    }
    applyBackground();
  }

  function fileNameFromUrl(url) {
    const s = String(url || "");
    const i = s.lastIndexOf("/");
    return i >= 0 ? s.slice(i + 1) : s;
  }

  function fillBgRow(row, url) {
    const src = url || storedBg(row.getAttribute("data-iba-bg-group"));
    const img = row.querySelector(".iba-bg-preview");
    const name = row.querySelector(".iba-bg-filename");
    const select = row.querySelector(".iba-bg-select");
    const none = src === PHOTO_NONE;
    if (img) {
      img.src = none ? "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" : src;
      img.classList.toggle("is-none", none);
    }
    if (name) name.textContent = none ? "Plain dark (no photo)" : fileNameFromUrl(src);
    if (select) {
      // a saved photo that is no longer in the folder list still shows
      if (!none && src && !Array.prototype.some.call(select.options, function (o) { return o.value === src; })) {
        const opt = document.createElement("option");
        opt.value = src;
        opt.textContent = fileNameFromUrl(src);
        select.appendChild(opt);
      }
      select.value = src;
    }
    row.dataset.pending = src;
  }

  function fillBgOptions(select, group) {
    const keep = select.value;
    select.innerHTML = "";
    if (PHONE_GROUPS.indexOf(group) >= 0) {
      const plain = document.createElement("option");
      plain.value = PHOTO_NONE;
      plain.textContent = "Plain dark (no photo)";
      select.appendChild(plain);
    }
    photoFiles.forEach(function (file) {
      const opt = document.createElement("option");
      opt.value = PHOTO_BASE + file;
      opt.textContent = file;
      select.appendChild(opt);
    });
    if (keep) select.value = keep;
  }

  function renderBgPicker(askGitHub) {
    const paint = function () {
      document.querySelectorAll(".iba-bg-row[data-iba-bg-group]").forEach(function (row) {
        const group = row.getAttribute("data-iba-bg-group");
        const select = row.querySelector(".iba-bg-select");
        if (select) fillBgOptions(select, group);
        fillBgRow(row, row.dataset.pending && row.dataset.dirty === "1" ? row.dataset.pending : storedBg(group));
      });
    };
    paint();
    // on the Settings page: refresh the list from GitHub (new photos appear
    // without a code change)
    // 17.0.5 patch 174: opening Settings always asks GitHub again (a photo just uploaded shows
    // within a minute instead of after the 6-hour saved list); one small call per Settings visit
    if (askGitHub) loadPhotoList(true).then(paint);
  }

  // Backgrounds are shared through Firebase like the Opening choice, so the
  // Super Admin's Save reaches every desktop and phone (before patch 7 it
  // stayed on the browser where it was saved).
  function watchBackgroundPref() {
    try {
      if (typeof db === "undefined" || !db || typeof db.ref !== "function") return;
      if (window.__ibaBgWatch) return;
      window.__ibaBgWatch = true;
      db.ref(BG_SETTINGS_PATH).on("value", function (snap) {
        const val = (snap && snap.val()) || {};
        let changed = false;
        ALL_BG_GROUPS.forEach(function (g) {
          const v = val[bgSettingKey(g)];
          if (typeof v !== "string" || !v) return;
          if (v !== PHOTO_NONE && !/^https:\/\//i.test(v)) return;
          try {
            if (localStorage.getItem(bgKey(g)) !== v) { localStorage.setItem(bgKey(g), v); changed = true; }
          } catch (_) {}
        });
        if (!changed) return;
        applyBackground();
        notifyBackgrounds();
        document.querySelectorAll(".iba-bg-row[data-iba-bg-group]").forEach(function (row) {
          if (row.dataset.dirty !== "1") fillBgRow(row, storedBg(row.getAttribute("data-iba-bg-group")));
        });
      });
    } catch (_) {}
  }

  function saveBackgroundPref(group, url, row) {
    const note = row ? row.querySelector(".iba-bg-note") : null;
    const say = function (text) { if (note) note.textContent = text; };
    try {
      if (typeof db !== "undefined" && db && typeof db.ref === "function") {
        return db.ref(BG_SETTINGS_PATH + "/" + bgSettingKey(group)).set(url).then(function () {
          say("Saved for everyone.");
        }).catch(function () {
          say("Saved on this browser only (Firebase did not accept it).");
        });
      }
    } catch (_) {}
    say("Saved on this browser only.");
    return Promise.resolve();
  }

  // 14.0.0 patch 4: five openings (a-e). Unknown values fall back to B as before.
  const OPENING_KINDS = ["a", "b", "c", "d", "e", "f", "g"];
  function isOpeningKind(v) { return OPENING_KINDS.indexOf(v) >= 0; }

  function openingKind() {
    const v = String(window.__ibaLoginOpening || "").toLowerCase();
    if (isOpeningKind(v)) return v;
    try {
      const saved = String(localStorage.getItem("iba-login-opening") || "").toLowerCase();
      if (isOpeningKind(saved)) return saved;
    } catch (_) {}
    return "b";
  }

  function rememberOpening(kind) {
    const k = String(kind || "").toLowerCase();
    const v = isOpeningKind(k) ? k : "b";
    window.__ibaLoginOpening = v;
    try { localStorage.setItem("iba-login-opening", v); } catch (_) {}
    return v;
  }

  function paintOpeningPicker() {
    const kind = openingKind();
    document.querySelectorAll(".iba-open-choice").forEach(function (btn) {
      btn.classList.toggle("is-selected", btn.getAttribute("data-iba-open") === kind);
    });
  }

  function watchOpeningPref() {
    try {
      const cached = localStorage.getItem("iba-login-opening");
      if (cached) rememberOpening(cached);
    } catch (_) {}
    paintOpeningPicker();
    try {
      if (typeof db === "undefined" || !db || typeof db.ref !== "function") return;
      if (window.__ibaOpeningWatch) return;
      window.__ibaOpeningWatch = true;
      db.ref("system_settings/login_opening").on("value", function (snap) {
        const v = String(snap.val() || "").toLowerCase();
        if (isOpeningKind(v)) {
          rememberOpening(v);
          paintOpeningPicker();
        }
      });
    } catch (_) {}
  }

  function saveOpeningPref(kind) {
    const v = rememberOpening(kind);
    paintOpeningPicker();
    const note = $("iba-open-message");
    const writeLocal = function (text) { if (note) note.textContent = text; };
    try {
      if (typeof db !== "undefined" && db && typeof db.ref === "function") {
        return db.ref("system_settings/login_opening").set(v).then(function () {
          writeLocal("Saved. Every login will use " + v.toUpperCase() + ".");
        }).catch(function () {
          writeLocal("Saved on this browser. Firebase did not accept the write.");
        });
      }
    } catch (_) {}
    writeLocal("Saved on this browser only.");
    return Promise.resolve();
  }

  // 14.0.0 patch 4: redrawn openings. Same timing as before (the page is
  // ready underneath and the opening lifts off after about 3 seconds).
  function openingReduced() {
    try { return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
    catch (_) { return false; }
  }

  function openingGreeting() {
    let name = "";
    try { name = String((window.currentApprover && window.currentApprover.Name) || (typeof currentApprover !== "undefined" && currentApprover && currentApprover.Name) || "").trim(); } catch (_) {}
    const first = name.split(/\s+/)[0] || "";
    return first ? "Welcome back, " + first : "Welcome back";
  }

  function openingMarkup(kind) {
    const letters = '<span class="iba-op-l">I</span><span class="iba-op-l">B</span><span class="iba-op-l">A</span>';
    const mark = '<div class="iba-op-mark" aria-hidden="true">' + letters + '</div>';
    const hello = '<div class="iba-op-hello">' + openingGreeting().replace(/[<>&]/g, "") + '</div>';
    if (kind === "a") {
      return '<div class="iba-op-glow"></div><div class="iba-op-center">' + mark + '<div class="iba-op-line"></div>' + hello + '</div>';
    }
    if (kind === "b") {
      return '<div class="iba-op-center"><svg class="iba-op-seal" viewBox="0 0 200 200" aria-hidden="true">' +
        '<circle class="iba-op-ticks" cx="100" cy="100" r="92"></circle>' +
        '<circle class="iba-op-ring" cx="100" cy="100" r="84"></circle>' +
        '<circle class="iba-op-ring-in" cx="100" cy="100" r="70"></circle></svg>' + mark + hello + '</div>';
    }
    if (kind === "c") {
      return '<div class="iba-op-photo"></div><div class="iba-op-beam"></div><div class="iba-op-center">' + mark + hello + '</div>';
    }
    if (kind === "d") {
      return '<div class="iba-op-grid"></div><svg class="iba-op-frame" viewBox="0 0 400 240" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
        '<path d="M60 220 L60 70 L200 20 L340 70 L340 220 Z"></path>' +
        '<path d="M60 120 L340 120 M60 170 L340 170 M130 220 L130 45 M270 220 L270 45"></path>' +
        '<path class="iba-op-ground" d="M20 220 L380 220"></path></svg>' +
        '<div class="iba-op-center iba-op-low">' + mark + hello + '</div>';
    }
    // 15.0.0 patch 15: F - Command center. A futuristic HUD boots up: rings
    // spin up, systems report online, the IBA letters lock into place and the
    // screen flashes, with its own synthesized sound (original, no film audio).
    if (kind === "f") {
      const log = ["IBA CORE", "WORKDESK", "INVOICES", "INVENTORY", "SITE LINK"].map(function (t, i) {
        return '<li style="--i:' + i + '"><span>' + t + '</span><b>ONLINE</b></li>';
      }).join("");
      return '<div class="iba-hud-grid"></div><div class="iba-hud-scan"></div>' +
        '<div class="iba-hud-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
        '<svg class="iba-hud-rings" viewBox="0 0 400 400" aria-hidden="true">' +
          '<g class="iba-hud-r1"><circle cx="200" cy="200" r="186"></circle></g>' +
          '<g class="iba-hud-r2"><circle cx="200" cy="200" r="160"></circle></g>' +
          '<g class="iba-hud-r3"><circle cx="200" cy="200" r="134"></circle></g>' +
          '<g class="iba-hud-r4"><circle cx="200" cy="200" r="112"></circle></g>' +
        '</svg>' +
        '<ul class="iba-hud-log" aria-hidden="true">' + log + '</ul>' +
        '<div class="iba-hud-ver" aria-hidden="true">IBA SYSTEMS · 15.0.0</div>' +
        '<div class="iba-op-center">' + mark + '<div class="iba-hud-online">SYSTEM ONLINE</div>' + hello + '</div>' +
        '<div class="iba-hud-flash"></div>';
    }
    // 15.0.0 patch 16: G - Site build. A concrete mixer truck drives in,
    // transforms into the engineer robot, and the robot builds three
    // buildings that form the word IBA; the windows light up. Original
    // drawing and sound (no film characters, logos or music).
    if (kind === "g") return siteBuildMarkup();
    let towers = "";
    [38, 62, 46, 80, 54, 92, 66, 44, 74, 50, 60, 36].forEach(function (h, i) {
      towers += '<span class="iba-op-tower" style="--h:' + h + '%;--i:' + i + '"></span>';
    });
    return '<div class="iba-op-sky"></div><div class="iba-op-skyline">' + towers + '</div><div class="iba-op-center iba-op-high">' + mark + hello + '</div>';
  }

  function siteBuildMarkup() {
    // 15.0.0 patch 17: redrawn with more detail and effects (see css/iba-shell.css)
    const L = {
      I: ["111", "010", "010", "010", "111"],
      B: ["1110", "1001", "1110", "1001", "1110"],
      A: ["0110", "1001", "1111", "1001", "1001"]
    };
    const starts = { I: 372, B: 468, A: 590 };
    const widths = { I: 3, B: 4, A: 4 };
    const order = ["I", "B", "A"];
    let blocks = "", scaff = "", beacons = "";
    order.forEach(function (ch, li) {
      const x0 = starts[ch], w = widths[ch] * 25 - 2;
      scaff += '<rect class="sb-scaf" x="' + (x0 - 4) + '" y="251" width="' + (w + 8) + '" height="129" style="--d:' + (2.4 + li * 0.5).toFixed(2) + 's"></rect>' +
        '<path class="sb-scaf" d="M' + (x0 - 4) + ' 315 H' + (x0 + w + 4) + '" style="--d:' + (2.45 + li * 0.5).toFixed(2) + 's"></path>';
      let topLeft = null;
      L[ch].forEach(function (row, ri) {
        const fromBottom = 4 - ri;
        row.split("").forEach(function (bit, ci) {
          if (bit !== "1") return;
          const x = x0 + ci * 25, y = 355 - fromBottom * 25;
          if (ri === 0 && topLeft === null) topLeft = x;
          const d = (2.55 + li * 0.5 + fromBottom * 0.085 + ci * 0.025).toFixed(3);
          const wv = ((x - 372) / 320 * 0.6).toFixed(3);
          blocks += '<g class="sb-blk" style="--d:' + d + 's;--w:' + wv + 's"><rect class="sb-blk-face" x="' + x + '" y="' + y + '" width="23" height="23" rx="2"></rect>' +
            '<rect class="sb-blk-top" x="' + x + '" y="' + y + '" width="23" height="4" rx="1.5"></rect>' +
            '<rect class="sb-win" x="' + (x + 5) + '" y="' + (y + 7) + '" width="5" height="5"></rect><rect class="sb-win" x="' + (x + 13) + '" y="' + (y + 7) + '" width="5" height="5"></rect>' +
            '<rect class="sb-win" x="' + (x + 5) + '" y="' + (y + 15) + '" width="5" height="5"></rect><rect class="sb-win" x="' + (x + 13) + '" y="' + (y + 15) + '" width="5" height="5"></rect></g>';
        });
      });
      beacons += '<circle class="sb-beacon" cx="' + (topLeft + 11) + '" cy="247" r="3" style="--b:' + (li * 0.2).toFixed(1) + 's"></circle>';
    });
    let skyline = "";
    [[20, 300, 34], [58, 318, 26], [88, 286, 30], [124, 330, 22], [150, 296, 28], [640, 310, 30], [676, 290, 26], [706, 322, 34], [744, 300, 24], [772, 330, 30]].forEach(function (b) {
      skyline += '<rect x="' + b[0] + '" y="' + b[1] + '" width="' + b[2] + '" height="' + (380 - b[1]) + '"></rect>';
    });
    let sparks = "";
    [[-34, -22], [30, -30], [-40, 8], [42, 6], [-14, -40], [18, -44], [-26, 30], [26, 28], [0, -50], [48, -14]].forEach(function (v, i) {
      sparks += '<circle cx="222" cy="252" r="' + (i % 3 ? 2 : 3) + '" style="--dx:' + v[0] + 'px;--dy:' + v[1] + 'px"></circle>';
    });
    const wheel = function (cls, cx) {
      return '<g class="sb-p ' + cls + '"><circle cx="' + cx + '" cy="352" r="17" class="sb-tyre"></circle><circle cx="' + cx + '" cy="352" r="9" class="sb-rim"></circle>' +
        '<g class="sb-spokes"><path d="M' + cx + ' 344 V360 M' + (cx - 8) + ' 352 H' + (cx + 8) + '" class="sb-spoke"></path></g><circle cx="' + cx + '" cy="352" r="3" class="sb-hub"></circle></g>';
    };
    const truck =
      '<g class="sb-truck">' +
        '<g class="sb-exhaust"><rect x="252" y="250" width="5" height="30" rx="2" class="sb-steel-dark"></rect>' +
          '<circle class="sb-puff" cx="254" cy="246" r="5"></circle><circle class="sb-puff p2" cx="254" cy="246" r="6"></circle><circle class="sb-puff p3" cx="254" cy="246" r="4"></circle></g>' +
        '<g class="sb-p sb-drum">' +
          '<ellipse cx="188" cy="300" rx="66" ry="36" class="sb-drum-body"></ellipse>' +
          '<ellipse cx="188" cy="300" rx="52" ry="26" class="sb-drum-stripe"></ellipse><ellipse cx="188" cy="300" rx="34" ry="16" class="sb-drum-stripe s2"></ellipse>' +
          '<ellipse cx="188" cy="300" rx="66" ry="36" class="sb-drum-shine"></ellipse>' +
          '<rect x="250" y="292" width="12" height="16" rx="3" class="sb-steel"></rect></g>' +
        '<g class="sb-p sb-chute"><rect x="106" y="312" width="34" height="8" rx="3" class="sb-orange" transform="rotate(-18 123 316)"></rect></g>' +
        '<g class="sb-p sb-legl"><rect x="128" y="331" width="98" height="17" rx="4" class="sb-frame"></rect><rect x="132" y="336" width="90" height="3" class="sb-frame-line"></rect></g>' +
        '<g class="sb-p sb-legr"><rect x="226" y="331" width="98" height="17" rx="4" class="sb-frame"></rect><rect x="230" y="336" width="90" height="3" class="sb-frame-line"></rect></g>' +
        '<g class="sb-p sb-fenl"><path d="M134 350 Q134 326 176 326 Q218 326 218 350 Z" class="sb-fender"></path></g>' +
        '<g class="sb-p sb-fenr"><path d="M272 350 Q272 328 292 328 Q312 328 312 350 Z" class="sb-fender"></path></g>' +
        '<g class="sb-p sb-bump"><rect x="300" y="330" width="28" height="7" rx="2" class="sb-steel"></rect></g>' +
        '<g class="sb-p sb-cab">' +
          '<path d="M262 334 V286 Q262 274 274 274 H304 Q310 274 314 280 L324 296 V334 Z" class="sb-cab-body"></path>' +
          '<path d="M292 280 H305 L317 297 H292 Z" class="sb-glass"></path><rect x="268" y="281" width="19" height="15" rx="3" class="sb-glass"></rect>' +
          '<rect x="306" y="312" width="16" height="13" rx="2" class="sb-grille"></rect><path d="M309 315 H319 M309 318.5 H319 M309 322 H319" class="sb-grille-line"></path>' +
          '<circle cx="322" cy="305" r="3.4" class="sb-headlight"></circle><rect x="258" y="288" width="4" height="10" rx="1.5" class="sb-steel"></rect>' +
          '<rect x="279" y="268" width="12" height="6" rx="2" class="sb-roof-beacon"></rect></g>' +
        wheel("sb-w1", 156) + wheel("sb-w2", 196) + wheel("sb-w3", 292) +
        '<path class="sb-lightcone" d="M324 304 L430 282 L430 352 Z"></path>' +
      '</g>';
    const robot =
      '<g class="sb-robot">' +
        '<g class="sb-arm-l"><rect x="185" y="228" width="12" height="52" rx="6" class="sb-limb"></rect><circle cx="191" cy="230" r="6" class="sb-joint"></circle><circle cx="191" cy="283" r="7.5" class="sb-hand"></circle></g>' +
        '<g class="sb-arm-r"><rect x="247" y="228" width="12" height="52" rx="6" class="sb-limb"></rect><circle cx="253" cy="230" r="6" class="sb-joint"></circle><circle cx="253" cy="283" r="7.5" class="sb-hand"></circle>' +
          '<circle class="sb-spark" cx="253" cy="292" r="5"></circle></g>' +
        '<g class="sb-eyes"><rect x="205" y="167" width="9" height="12" rx="4.5"></rect><rect x="226" y="167" width="9" height="12" rx="4.5"></rect></g>' +
        '<g class="sb-hat"><path d="M186 160 Q186 126 220 126 Q254 126 254 160 Z" class="sb-hat-dome"></path>' +
          '<rect x="213" y="127" width="14" height="32" rx="6" class="sb-hat-ridge"></rect><rect x="178" y="156" width="84" height="8" rx="4" class="sb-hat-brim"></rect>' +
          '<circle cx="220" cy="142" r="4.5" class="sb-lamp"></circle><text x="220" y="153" class="sb-hat-text">IBA</text></g>' +
        '<g class="sb-vest"><rect x="199" y="242" width="46" height="5" rx="1" class="sb-reflect"></rect><rect x="199" y="257" width="46" height="5" rx="1" class="sb-reflect"></rect></g>' +
      '</g>';
    return '<div class="sb-sky"></div>' +
      '<svg class="sb-scene" viewBox="0 70 800 380" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
        '<defs>' +
          '<radialGradient id="sbSun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#FFD58A" stop-opacity=".95"/><stop offset=".35" stop-color="#F59E0B" stop-opacity=".45"/><stop offset="1" stop-color="#F59E0B" stop-opacity="0"/></radialGradient>' +
          '<linearGradient id="sbDrumG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F1F5F9"/><stop offset=".55" stop-color="#CBD5E1"/><stop offset="1" stop-color="#7C8899"/></linearGradient>' +
          '<linearGradient id="sbCabG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDE047"/><stop offset=".6" stop-color="#FACC15"/><stop offset="1" stop-color="#CA8A04"/></linearGradient>' +
          '<linearGradient id="sbHatG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FEF08A"/><stop offset=".55" stop-color="#FACC15"/><stop offset="1" stop-color="#D99A06"/></linearGradient>' +
          '<linearGradient id="sbGlassG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#BAE6FD"/><stop offset=".45" stop-color="#1E3A5F"/><stop offset="1" stop-color="#0B1622"/></linearGradient>' +
          '<linearGradient id="sbBlkG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B8C4D2"/><stop offset="1" stop-color="#7B8A9C"/></linearGradient>' +
          '<linearGradient id="sbCone" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFF7D6" stop-opacity=".55"/><stop offset="1" stop-color="#FFF7D6" stop-opacity="0"/></linearGradient>' +
          '<linearGradient id="sbGlint" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".85"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
        '</defs>' +
        '<g class="sb-cam">' +
          '<circle class="sb-sun" cx="560" cy="380" r="170" fill="url(#sbSun)"></circle>' +
          '<g class="sb-skyline">' + skyline + '</g>' +
          '<g class="sb-cranes"><path d="M742 380 V112 M742 120 H570 M722 120 L742 98 L762 120 M742 120 H780" class="sb-crane"></path>' +
            '<path d="M742 380 V112" class="sb-crane-lattice"></path><path class="sb-hook" d="M612 120 V164 M606 164 H618"></path></g>' +
          '<rect x="-800" y="380" width="2400" height="700" class="sb-ground"></rect><path d="M-800 380 H1600" class="sb-ground-line"></path>' +
          '<g class="sb-barrier"><rect x="20" y="368" width="70" height="8" class="sb-hazard"></rect><rect x="26" y="376" width="4" height="6" class="sb-steel-dark"></rect><rect x="80" y="376" width="4" height="6" class="sb-steel-dark"></rect></g>' +
          '<g class="sb-cones"><path d="M708 380 L716 356 L724 380 Z" class="sb-cone"></path><path d="M711 371 H721" class="sb-cone-band"></path>' +
            '<path d="M738 380 L746 356 L754 380 Z" class="sb-cone"></path><path d="M741 371 H751" class="sb-cone-band"></path></g>' +
          '<g class="sb-scaffold">' + scaff + '</g>' +
          '<g class="sb-blocks">' + blocks + '</g>' +
          '<g class="sb-beacons">' + beacons + '</g>' +
          '<rect class="sb-glint" x="330" y="240" width="60" height="150" fill="url(#sbGlint)"></rect>' +
          '<g class="sb-dust"><ellipse cx="110" cy="372" rx="12" ry="7"></ellipse><ellipse cx="86" cy="366" rx="15" ry="9"></ellipse><ellipse cx="62" cy="372" rx="10" ry="6"></ellipse></g>' +
          '<path class="sb-beam" d="M312 232 L470 300"></path>' +
          '<g class="sb-drive">' + truck + robot + '</g>' +
          '<g class="sb-sparks">' + sparks + '</g>' +
          '<g class="sb-flash"><circle cx="222" cy="250" r="80"></circle></g>' +
        '</g>' +
      '</svg>' +
      '<div class="iba-op-center sb-hello"><div class="iba-op-hello">' + openingGreeting().replace(/[<>&]/g, "") + '</div></div>';
  }

  function buildOpening(kind) {
    const old = $("iba-login-opening");
    if (old) old.remove();
    const el = document.createElement("div");
    el.id = "iba-login-opening";
    el.className = "iba-op iba-op-" + kind + (openingReduced() ? " iba-op-reduced" : "");
    el.setAttribute("data-kind", kind);
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = openingMarkup(kind);
    document.body.appendChild(el);
    if (kind === "f" && !openingReduced()) playHudSound();
    if (kind === "g") {
      if (!openingReduced()) playSiteSound();
      // a longer story: a click (or Esc) skips it
      const skip = function () { if (el.parentNode) { el.classList.add("is-skip"); setTimeout(function () { if (el.parentNode) el.remove(); document.body.classList.remove("iba-opening-active"); }, 260); } document.removeEventListener("keydown", onKey); };
      const onKey = function (e) { if (e.key === "Escape") skip(); };
      el.addEventListener("click", skip);
      document.addEventListener("keydown", onKey);
    }
    // start on the next frame so every opening begins from its first keyframe
    requestAnimationFrame(function () { el.classList.add("is-play"); });
    return el;
  }

  function openingMs(el) {
    if (openingReduced()) return 1100;
    const k = el && el.getAttribute ? el.getAttribute("data-kind") : "";
    return k === "g" ? 6000 : k === "f" ? 3600 : 2900;
  }
  function dismissOpening(el) {
    setTimeout(function () {
      if (el && el.parentNode) el.remove();
      document.body.classList.remove("iba-opening-active");
    }, openingMs(el));
  }

  // The Site build sound, made in the browser: diesel engine while the truck
  // drives in, servo whirrs and clanks while it transforms, a thud for each
  // floor of blocks, then a bright chime when the lights come on.
  function playSiteSound() {
    try {
      if (window.isAudioMuted) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = window.__ibaHudAudio || (window.__ibaHudAudio = new Ctx());
      if (ac.state === "suspended") ac.resume();
      const t0 = ac.currentTime + 0.05;
      const master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
      const env = function (node, at, peak, attack, decay) {
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + attack); g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
        node.connect(g); g.connect(master); return g;
      };
      const noise = function (len) {
        const b = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate); const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const s = ac.createBufferSource(); s.buffer = b; return s;
      };
      // diesel engine: low sawtooth with a fast tremolo
      const eng = ac.createOscillator(); eng.type = "sawtooth"; eng.frequency.setValueAtTime(48, t0); eng.frequency.linearRampToValueAtTime(62, t0 + 0.9); eng.frequency.linearRampToValueAtTime(40, t0 + 1.35);
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 320; eng.connect(lp);
      const trem = ac.createGain(); trem.gain.value = 0.5; const lfo = ac.createOscillator(); lfo.frequency.value = 18; const lfoG = ac.createGain(); lfoG.gain.value = 0.35;
      lfo.connect(lfoG); lfoG.connect(trem.gain); lp.connect(trem);
      env(trem, t0, 0.5, 0.25, 1.15); eng.start(t0); lfo.start(t0); eng.stop(t0 + 1.5); lfo.stop(t0 + 1.5);
      const hiss = noise(0.25); const bp0 = ac.createBiquadFilter(); bp0.type = "highpass"; bp0.frequency.value = 2500; hiss.connect(bp0); env(bp0, t0 + 1.25, 0.15, 0.01, 0.2); hiss.start(t0 + 1.25); // air brake
      // transformation: servo whirrs + clanks
      [1.4, 1.62, 1.84, 2.06].forEach(function (dt, i) {
        const o = ac.createOscillator(); o.type = "square";
        o.frequency.setValueAtTime(220 + i * 60, t0 + dt); o.frequency.exponentialRampToValueAtTime(700 + i * 120, t0 + dt + 0.16);
        const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 1.5; o.connect(f);
        env(f, t0 + dt, 0.12, 0.02, 0.15); o.start(t0 + dt); o.stop(t0 + dt + 0.2);
        const n = noise(0.09); const b2 = ac.createBiquadFilter(); b2.type = "bandpass"; b2.frequency.value = 1800; b2.Q.value = 2; n.connect(b2);
        env(b2, t0 + dt + 0.17, 0.5, 0.003, 0.08); n.start(t0 + dt + 0.17);
      });
      // building: a thud per floor (I, B, A rising)
      [2.6, 2.8, 3.0, 3.15, 3.35, 3.55, 3.7, 3.9, 4.1].forEach(function (dt) {
        const o = ac.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(120, t0 + dt); o.frequency.exponentialRampToValueAtTime(48, t0 + dt + 0.12);
        env(o, t0 + dt, 0.45, 0.005, 0.14); o.start(t0 + dt); o.stop(t0 + dt + 0.2);
      });
      // lights on: chime
      [659, 880, 1319].forEach(function (f, i) {
        const o = ac.createOscillator(); o.type = "triangle"; o.frequency.value = f;
        env(o, t0 + 4.4 + i * 0.08, 0.1, 0.02, 1.1); o.start(t0 + 4.4 + i * 0.08); o.stop(t0 + 5.8);
      });
    } catch (_) {}
  }

  // The Command center sound, made in the browser (Web Audio): a low rumble
  // that powers up, three mechanical clicks as the letters lock, then an
  // impact with a bright shimmer. Silent when sounds are switched off.
  function playHudSound() {
    try {
      if (window.isAudioMuted) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ac = window.__ibaHudAudio || (window.__ibaHudAudio = new Ctx());
      if (ac.state === "suspended") ac.resume();
      const t0 = ac.currentTime + 0.05;
      const master = ac.createGain();
      master.gain.value = 0.55;
      master.connect(ac.destination);
      const env = function (node, at, peak, attack, decay) {
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(peak, at + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
        node.connect(g); g.connect(master);
        return g;
      };
      const noise = function (len) {
        const b = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate);
        const d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const s = ac.createBufferSource(); s.buffer = b; return s;
      };
      // 1) power-up rumble + rising sweep
      const hum = ac.createOscillator(); hum.type = "sine";
      hum.frequency.setValueAtTime(42, t0); hum.frequency.linearRampToValueAtTime(64, t0 + 1.5);
      env(hum, t0, 0.5, 0.6, 1.0); hum.start(t0); hum.stop(t0 + 1.7);
      const sweep = ac.createOscillator(); sweep.type = "sawtooth";
      sweep.frequency.setValueAtTime(90, t0 + 0.1); sweep.frequency.exponentialRampToValueAtTime(1400, t0 + 1.45);
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(400, t0); lp.frequency.exponentialRampToValueAtTime(3200, t0 + 1.45);
      sweep.connect(lp); env(lp, t0 + 0.1, 0.07, 1.2, 0.2); sweep.start(t0 + 0.1); sweep.stop(t0 + 1.6);
      // 2) mechanical clicks (letters locking)
      [1.0, 1.15, 1.3].forEach(function (dt) {
        const n = noise(0.08); const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 3;
        n.connect(bp); env(bp, t0 + dt, 0.6, 0.004, 0.07); n.start(t0 + dt);
        const k = ac.createOscillator(); k.type = "square"; k.frequency.setValueAtTime(140, t0 + dt); k.frequency.exponentialRampToValueAtTime(60, t0 + dt + 0.06);
        env(k, t0 + dt, 0.12, 0.003, 0.06); k.start(t0 + dt); k.stop(t0 + dt + 0.1);
      });
      // 3) impact + shimmer
      const hit = ac.createOscillator(); hit.type = "sine";
      hit.frequency.setValueAtTime(110, t0 + 1.55); hit.frequency.exponentialRampToValueAtTime(34, t0 + 2.3);
      env(hit, t0 + 1.55, 0.9, 0.01, 0.9); hit.start(t0 + 1.55); hit.stop(t0 + 2.6);
      const whoosh = noise(0.9); const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900;
      whoosh.connect(hp); env(hp, t0 + 1.5, 0.22, 0.05, 0.75); whoosh.start(t0 + 1.5);
      [880, 1320, 1760].forEach(function (f, i) {
        const o = ac.createOscillator(); o.type = "triangle"; o.frequency.value = f;
        env(o, t0 + 1.6 + i * 0.04, 0.08, 0.02, 1.3); o.start(t0 + 1.6 + i * 0.04); o.stop(t0 + 3.1);
      });
    } catch (_) {}
  }

  function playLoginOpening() {
    return new Promise(function (resolve) {
      const kind = openingKind();
      document.body.classList.add("iba-opening-active");
      const el = buildOpening(kind);
      setTimeout(function () { resolve(el); }, 40);
    });
  }

  // Settings > Opening > Preview: play the chosen opening over the current page
  window.ibaPreviewOpening = function (kind) {
    const k = isOpeningKind(String(kind || "").toLowerCase()) ? String(kind).toLowerCase() : openingKind();
    const el = buildOpening(k);
    el.classList.add("is-preview");
    setTimeout(function () { if (el && el.parentNode) el.remove(); }, openingMs(el));
    return el;
  };

  // 14.0.0 patch 8: "Use the previous version" links (login screen, Settings).
  // On the live site they open https://port.iba.com.qa/invoice-v1/ in the same
  // tab (one IBA tab at a time). Anywhere else (a test copy) they point to the
  // invoice-v1 folder next to this one.
  const OLD_VERSION_URL = "https://port.iba.com.qa/invoice-v1/";
  function wireOldVersionLinks() {
    const live = /(^|\.)iba\.com\.qa$/i.test(location.hostname || "");
    const url = live ? OLD_VERSION_URL : "../invoice-v1/";
    document.querySelectorAll("a[data-iba-old-version]").forEach(function (a) {
      a.setAttribute("href", url);
      a.removeAttribute("target");
      a.setAttribute("title", "Open the previous version of the IBA system (same data, same login)");
    });
    window.IBA_OLD_VERSION_URL = url;
  }

  // 15.0.0 patch 14: Messages (top bar + side menu) opens the same Messages
  // window as before; the red number is the unread count kept by app-chat.js.
  function openMessages() {
    try {
      if (typeof dmState !== "undefined" && dmState && !dmState.initialized && typeof initDirectMessages === "function") initDirectMessages();
      if (typeof dmOpen === "function") dmOpen();
    } catch (err) { console.warn("[IBA shell] messages", err); }
  }
  function wireMessages() {
    document.addEventListener("click", function (e) {
      const b = e.target.closest && e.target.closest("#iba-app-shell [data-iba-messages]");
      if (!b) return;
      e.preventDefault();
      openMessages();
    });
    try { if (typeof dmUpdateBadges === "function") dmUpdateBadges(); } catch (_) {}
  }
  window.ibaOpenMessages = openMessages;

  function bind() {
    wireMessages();
    wireOldVersionLinks();
    tickClock();
    setInterval(tickClock, 1000);
    applyBackground();
    watchOpeningPref();
    watchBackgroundPref();

    document.addEventListener("click", function (e) {
      const nav = e.target.closest && e.target.closest("[data-iba-nav]");
      if (nav) {
        const key = nav.getAttribute("data-iba-nav");
        // 17.0.5 p51: outside sites (Procure, Epicore, Finance, PO) open as a real
        // link click, so Chrome / Edge can hand them to the installed app
        // ("Open supported links"); window.open() is never handed over.
        if (nav.tagName === "A" && /^https?:\/\//i.test(nav.getAttribute("href") || "") && nav.target === "_blank") return;
        e.preventDefault();
        if (key === "epicore") {
          window.open("https://port.iba.com.qa/Epicore/", "_blank", "noopener");
          return;
        }
        if (key === "requisition") {
          window.open("https://port.iba.com.qa/Procure/", "_blank", "noopener");
          return;
        }
        if (key === "finance-report") {
          window.open("https://port.iba.com.qa/Finance/", "_blank", "noopener");
          return;
        }
        if (key === "po-system") {
          window.open("https://port.iba.com.qa/PO/", "_blank", "noopener");
          return;
        }
        openPage(key);
        return;
      }
      const toggle = e.target.closest && e.target.closest("[data-iba-group-toggle]");
      if (toggle) {
        e.preventDefault();
        const group = toggle.closest(".iba-nav-group");
        if (!group) return;
        if (group.hasAttribute("data-iba-im-branch")) {
          const opening = !group.classList.contains("is-open");
          const root = group.closest("[data-iba-im-root]");
          if (root) root.querySelectorAll("[data-iba-im-branch]").forEach(function (b) { b.classList.remove("is-open"); });
          if (opening) group.classList.add("is-open");
          if (root) root.classList.add("is-open");
          // 17.0.5 p53: Entry opens Invoice Entry, Finance opens Invoice Records
          // (first page this account may use), with the search box ready
          if (opening) openBranchDefault(group);
          const list = document.querySelector("#iba-app-shell .iba-nav-list");
          if (list) list.querySelectorAll(":scope > .iba-nav-group").forEach(function (g) {
            if (g !== root) g.classList.remove("is-open");
          });
        } else {
          const list = document.querySelector("#iba-app-shell .iba-nav-list");
          if (list) list.querySelectorAll(":scope > .iba-nav-group").forEach(function (g) {
            g.classList.toggle("is-open", g === group);
          });
          if (!list) group.classList.add("is-open");
          const sys = toggle.getAttribute("data-iba-sys");
          if (sys === "wd") openPage("wd-active-task");
          else if (sys === "inv") openPage("inv-active-job");
          else if (sys === "im") {
            const first = firstAllowedImPage();
            if (first) openPage(first);
          }
        }
        return;
      }
      if (document.body.classList.contains("iba-add-job-page") && e.target.closest && e.target.closest("#standard-job-modal")) {
        unlockJobDropdowns();
        placeJobOtherField();
      }
    });

    const settingsBtn = $("iba-shell-settings-btn");
    if (settingsBtn) settingsBtn.addEventListener("click", () => openPage("settings"));

    const logoutBtn = $("iba-shell-logout-btn");
    if (logoutBtn) logoutBtn.addEventListener("click", function () {
      if (typeof handleLogout === "function") handleLogout();
    });

    const menuBtn = $("iba-shell-menu-btn");
    if (menuBtn) menuBtn.addEventListener("click", function () {
      document.body.classList.toggle("iba-shell-nav-open");
    });

    const pinBtn = $("iba-sidebar-pin");
    if (pinBtn) pinBtn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      setPinned(!document.body.classList.contains("iba-sidebar-pinned"));
    });
    const hotspot = $("iba-sidebar-hotspot");
    const sidebar = $("iba-shell-sidebar");
    if (hotspot) {
      hotspot.addEventListener("mouseenter", function () { peekSidebar(true); });
      hotspot.addEventListener("click", function () { peekSidebar(true); });
    }
    if (sidebar) {
      sidebar.addEventListener("mouseenter", function () { peekSidebar(true); });
      sidebar.addEventListener("mouseleave", function () { peekSidebar(false); });
    }
    setPinned(isPinned());

    const bgHost = $("iba-shell-bg-settings");
    if (bgHost) {
      bgHost.addEventListener("click", function (e) {
        if (!isIrwin()) return;
        const row = e.target.closest(".iba-bg-row");
        if (!row) return;
        const group = row.getAttribute("data-iba-bg-group");
        const select = row.querySelector(".iba-bg-select");
        if (e.target.closest(".iba-bg-browse")) {
          if (select) {
            select.classList.remove("hidden");
            select.focus();
            if (typeof select.showPicker === "function") {
              try { select.showPicker(); } catch (_) {}
            }
          }
          return;
        }
        if (e.target.closest(".iba-bg-save")) {
          const url = row.dataset.pending || (select && select.value) || storedBg(group);
          applyGroupBackground(group, url);
          row.dataset.dirty = "";
          fillBgRow(row, url);
          if (select) select.classList.add("hidden");
          saveBackgroundPref(group, url, row);
        }
      });
      bgHost.addEventListener("change", function (e) {
        const select = e.target.closest(".iba-bg-select");
        if (!select) return;
        const row = select.closest(".iba-bg-row");
        if (!row) return;
        row.dataset.dirty = "1";
        fillBgRow(row, select.value);
      });
    }

    const openHost = $("iba-login-opening-settings");
    if (openHost) {
      openHost.addEventListener("click", function (e) {
        if (!isIrwin()) return;
        const choice = e.target.closest && e.target.closest(".iba-open-choice");
        if (choice) {
          rememberOpening(choice.getAttribute("data-iba-open"));
          paintOpeningPicker();
          return;
        }
        if (e.target.closest && e.target.closest("#iba-open-save")) {
          const selected = openHost.querySelector(".iba-open-choice.is-selected");
          saveOpeningPref(selected ? selected.getAttribute("data-iba-open") : openingKind());
        }
        if (e.target.closest && e.target.closest("#iba-open-preview")) {
          const selected = openHost.querySelector(".iba-open-choice.is-selected");
          window.ibaPreviewOpening(selected ? selected.getAttribute("data-iba-open") : openingKind());
        }
      });
    }

    const origShowView = window.showView;
    if (typeof origShowView === "function") {
      window.showView = function (viewName) {
        if (viewName === "dashboard") {
          openPage("dashboard");
          return;
        }
        const result = origShowView.apply(this, arguments);
        if (viewName === "workdesk" || viewName === "invoice-management" || viewName === "inventory") {
          showShell();
        } else if (viewName === "login" || viewName === "password" || viewName === "setup") {
          hideShell();
        }
        paintUsername();
        return result;
      };
    }

    const origLogin = window.handleSuccessfulLogin;
    if (typeof origLogin === "function") {
      window.handleSuccessfulLogin = function () {
        const play = window.__ibaPlayLoginOpening === true;
        window.__ibaPlayLoginOpening = false;
        const run = function () {
          const result = origLogin.apply(this, arguments);
          paintUsername();
          setTimeout(paintUsername, 150);
          setTimeout(paintUsername, 800);
          return result;
        }.bind(this);
        if (!play) return run();
        return playLoginOpening().then(function (el) {
          let result;
          try { result = run(); }
          catch (err) {
            dismissOpening(el);
            throw err;
          }
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { dismissOpening(el); });
          });
          return result;
        });
      };
    }
    paintUsername();
    setInterval(paintUsername, 2500);

    document.addEventListener("showDropdown", function (e) {
      if (!document.body.classList.contains("iba-add-job-page")) return;
      unlockJobDropdowns();
      const select = e.target;
      setTimeout(function () { portJobChoicesDropdown(select, true); }, 0);
    }, true);
    document.addEventListener("hideDropdown", function (e) {
      portJobChoicesDropdown(e.target, false);
    }, true);
    bindDashFocus();
    applyViewDensity();
    window.addEventListener("resize", applyViewDensity);
    document.addEventListener("input", function (e) {
      if (!e.target || e.target.id !== "wd-active-dashboard-search") return;
      if (document.body.classList.contains("iba-dash-focus")) return;
      setTimeout(blinkDashSearchRails, 80);
    });
  }

  window.ibaOpenShellPage = openPage;
  // 18.0.0 patch 34: IRIS asks before opening, so she can say "not part of your access areas"
  window.ibaShellPageAllowed = function (key) { try { const a = shellAccessMap(); return !(Object.prototype.hasOwnProperty.call(a, key) && !a[key]); } catch (_) { return true; } };
  window.ibaShowShell = showShell;
  window.ibaApplyShellBackground = applyBackground;
  // patch 7: the phone workspace asks for its side's photo ("none" = plain)
  window.ibaShellBackgroundFor = function (group) { return storedBg(group); };
  window.ibaSyncDashFocus = function () {
    const none = (typeof WD_DASHBOARD_NONE !== "undefined") ? WD_DASHBOARD_NONE : "";
    const selected = (typeof wdActiveDashboardSelectedStatus !== "undefined") ? wdActiveDashboardSelectedStatus : "";
    if ((!selected || selected === none) && !dashFocusSection) {
      exitDashFocus();
      return;
    }
    enterDashFocus();
  };
  window.ibaEnterDashFocus = enterDashFocus;
  window.ibaBlinkDashSearch = blinkDashSearchRails;
  window.ibaExitDashFocus = exitDashFocus;

  function injectRowHoverCss() {
    if (document.getElementById("iba-row-hover-css")) return;
    const s = document.createElement("style");
    s.id = "iba-row-hover-css";
    s.textContent = [
      "html body.iba-shell-on:not(.inventory-mode) #workdesk-view#workdesk-view#workdesk-view table tbody tr:nth-child(even) td,",
      "html body.iba-shell-on:not(.inventory-mode) #workdesk-view#workdesk-view#workdesk-view table tbody tr:nth-child(odd) td {",
      "  background: transparent !important;",
      "  background-color: transparent !important;",
      "}",
      "html body.iba-shell-on:not(.inventory-mode) #workdesk-view#workdesk-view#workdesk-view table tbody tr:hover td,",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view table tbody tr:hover td {",
      "  background: rgba(255,255,255,0.16) !important;",
      "  background-color: rgba(255,255,255,0.16) !important;",
      "  background-image: none !important;",
      "  color: #0b1c2e !important;",
      "  -webkit-text-fill-color: #0b1c2e !important;",
      "  text-shadow: none !important;",
      "}",
      "html body.iba-shell-on:not(.inventory-mode) #workdesk-view#workdesk-view#workdesk-view table tbody tr:hover td *,",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view table tbody tr:hover td * {",
      "  color: #0b1c2e !important;",
      "  -webkit-text-fill-color: #0b1c2e !important;",
      "  text-shadow: none !important;",
      "}",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-dashboard-pdf-btn.srv,",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-dashboard-pdf-btn.srv * {",
      "  background: #dc2626 !important;",
      "  color: #fff !important;",
      "  -webkit-text-fill-color: #fff !important;",
      "}",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-payment-pocket-mark-paid,",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-payment-pocket-mark-paid *,",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-paid-po-view-btn,",
      "html body.iba-shell-on #workdesk-view table tbody tr:hover .wd-paid-po-view-btn * {",
      "  background: #1e4d8c !important;",
      "  color: #fff !important;",
      "  -webkit-text-fill-color: #fff !important;",
      "}",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view#workdesk-view .wd-payment-pocket-table tbody tr:hover td,",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view#workdesk-view .wd-paid-po-history-table tbody tr:hover td,",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view#workdesk-view #wd-activetask table tbody tr:hover td,",
      "html body.iba-shell-on #workdesk-view#workdesk-view#workdesk-view#workdesk-view #wd-reporting #job-records-table tbody tr:hover td {",
      "  background: transparent !important;",
      "  background-color: transparent !important;",
      "  background-image: none !important;",
      "  border-left: 0 !important;",
      "  border-right: 0 !important;",
      "  box-shadow: none !important;",
      "  backdrop-filter: none !important;",
      "}"
    ].join("\n");
    (document.body || document.documentElement).appendChild(s);
  }

  function bindPaymentRowHover() {
    if (document.documentElement.dataset.ibaPayHover === "1") return;
    document.documentElement.dataset.ibaPayHover = "1";
    const TABLE = ".wd-payment-pocket-table, .wd-paid-po-history-table, #wd-activetask table, #wd-reporting #job-records-table";
    const SKIP = "button, a, .wd-dashboard-pdf-btn, .wd-payment-pocket-mark-paid, .wd-paid-po-view-btn, .history-btn, .wd-action-history";
    const FG = "#122033";
    let current = null;
    let held = null;

    function openGroupRow() {
      if (!document.body.classList.contains("inventory-mode")) return null;
      const reporting = document.getElementById("wd-reporting");
      if (!reporting || reporting.classList.contains("hidden")) return null;
      return reporting.querySelector("tr.inv-job-group-row.is-open");
    }

    function holdOpenGroup() {
      const open = openGroupRow();
      if (held && held !== open) paintText(held, false);
      held = open;
      if (!held) {
        const table = document.querySelector("#wd-reporting #job-records-table");
        const bar = table && table.parentElement && table.parentElement.querySelector(":scope > .iba-open-frost");
        if (bar) bar.style.display = "none";
        return;
      }
      paintText(held, true);
      placeOpenBar(held);
      if (current && current !== held) return;
    }

    function placeOpenBar(tr) {
      const table = tr && tr.closest("table");
      if (!table) return;
      const parent = table.parentElement;
      if (!parent) return;
      if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
      let bar = parent.querySelector(":scope > .iba-open-frost");
      if (!tr || !tr.classList.contains("is-open")) {
        if (bar) bar.style.display = "none";
        return;
      }
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "iba-row-frost iba-open-frost";
        parent.insertBefore(bar, table);
      }
      let top = 0;
      let node = tr;
      const seen = new Set();
      while (node && node !== parent && !seen.has(node)) {
        seen.add(node);
        top += node.offsetTop || 0;
        node = node.offsetParent;
      }
      bar.style.display = "block";
      bar.style.zIndex = "0";
      bar.style.pointerEvents = "none";
      bar.style.top = top + "px";
      bar.style.height = (tr.offsetHeight || 0) + "px";
      bar.style.left = "0px";
      bar.style.width = "100%";
    }

    function rowFrom(el) {
      if (!el || !el.closest) return null;
      const tr = el.closest("tbody tr");
      if (!tr || tr.closest("thead")) return null;
      if (!tr.closest(TABLE)) return null;
      return tr;
    }

    function barFor(table) {
      const parent = table.parentElement;
      if (!parent) return null;
      if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
      let bar = parent.querySelector(":scope > .iba-row-frost:not(.iba-open-frost)");
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "iba-row-frost";
        parent.insertBefore(bar, table);
      }
      return bar;
    }

    function hideBar(tr) {
      const table = tr && tr.closest("table");
      const bar = table && table.parentElement && table.parentElement.querySelector(":scope > .iba-row-frost:not(.iba-open-frost)");
      if (bar) bar.style.display = "none";
    }

    function paintText(tr, on) {
      tr.querySelectorAll("td, td *").forEach(function (el) {
        if (el.closest && el.closest(SKIP)) return;
        if (on) {
          const openHead = tr.classList.contains("inv-job-group-row") && tr.classList.contains("is-open");
          el.style.setProperty("color", FG, "important");
          el.style.setProperty("-webkit-text-fill-color", FG, "important");
          el.style.setProperty("text-shadow", "none", "important");
          if (!(openHead && el.tagName === "TD")) {
            el.style.setProperty("background", "transparent", "important");
            el.style.setProperty("background-color", "transparent", "important");
          }
          el.style.setProperty("border", "0", "important");
          el.style.setProperty("border-left", "0", "important");
          el.style.setProperty("border-right", "0", "important");
          el.style.setProperty("border-top", "0", "important");
          el.style.setProperty("border-bottom", "0", "important");
          el.style.setProperty("outline", "none", "important");
          el.style.setProperty("box-shadow", "none", "important");
          el.style.setProperty("backdrop-filter", "none", "important");
          el.style.setProperty("-webkit-backdrop-filter", "none", "important");
        } else {
          ["color", "-webkit-text-fill-color", "text-shadow", "background", "background-color", "border", "border-left", "border-right", "border-top", "border-bottom", "outline", "box-shadow", "backdrop-filter", "-webkit-backdrop-filter"].forEach(function (p) {
            el.style.removeProperty(p);
          });
        }
      });
    }

    function showBar(tr) {
      const table = tr.closest("table");
      const bar = barFor(table);
      if (!bar) return;
      const parent = bar.parentElement;
      let top = 0;
      let node = tr;
      const seen = new Set();
      while (node && node !== parent && !seen.has(node)) {
        seen.add(node);
        top += node.offsetTop || 0;
        node = node.offsetParent;
      }
      bar.style.display = "block";
      bar.style.zIndex = "0";
      bar.style.top = top + "px";
      bar.style.height = (tr.offsetHeight || 0) + "px";
      bar.style.left = "0px";
      bar.style.width = "100%";
    }

    document.addEventListener("mouseover", function (e) {
      const tr = rowFrom(e.target);
      if (tr === current) return;
      if (current && current !== held) paintText(current, false);
      current = tr;
      if (!current) return;
      paintText(current, true);
      showBar(current);
    }, true);
    document.addEventListener("mouseout", function (e) {
      if (!current) return;
      if (rowFrom(e.relatedTarget) === current) return;
      if (current !== held) paintText(current, false);
      current = null;
      holdOpenGroup();
    }, true);
    document.addEventListener("scroll", function (e) {
      const row = (current && (!held || current !== held)) ? current : held;
      if (held && held.classList.contains("is-open")) placeOpenBar(held);
      if (!row || !e.target || !e.target.contains || !e.target.contains(row)) return;
      if (row !== held) showBar(row);
    }, true);
    window.ibaHoldOpenGroupFrost = holdOpenGroup;
  }

  // 14.0.0 patch 4: row hover is one style for every list (css/iba-ui.css).
  // The old white frost bar + dark text painting is no longer switched on.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();

  if (/[?&]preview=shell/.test(location.search || "")) {
    window.addEventListener("load", function () {
      document.body.classList.add("iba-shell-on", "iba-is-super-admin");
      ["login-view", "password-view", "setup-view", "dashboard-view"].forEach(id => {
        const el = $(id);
        if (el) el.classList.add("hidden");
      });
      const wd = $("workdesk-view");
      if (wd) wd.classList.remove("hidden");
      const app = $("app-container");
      if (app) app.style.display = "none";
      showShell();
      setTitle("WorkDesk", "Active Task");
      const section = $("wd-activetask") || $("inv-active-job");
      if (section) section.classList.remove("hidden");
    });
  }
})();
