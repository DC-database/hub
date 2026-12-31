/* Home Karaoke phone remote: sends button presses to the karaoke screen and can act as the microphone. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  let state = null;
  let micWanted = false;

  const send = (msg) => fetch("/api/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg) }).catch(() => {});
  const key = (k) => send({ type: "cmd", cmd: "key", key: k });

  // The song book: the built-in list plus the songs added on the computer.
  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const base = (window.SONGS || []).concat((window.CATALOG || []).map(([number, title, artist]) => ({ number, title, artist })));
  let book = [], mineKey = null;
  function updateBook() {
    const mine = (state && state.songs) || [], k = JSON.stringify(mine);
    if (k === mineKey) return;
    mineKey = k;
    const map = new Map();
    base.concat(mine).forEach((s) => map.set(Number(s.number), Object.assign({}, s, { find: norm(`${s.number} ${s.title} ${s.artist || ""}`) })));
    book = [...map.values()].sort((a, b) => a.number - b.number);
    lastBookKey = null;
  }

  // Buttons
  $("keypad").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    key(b.dataset.key);
    if (navigator.vibrate) navigator.vibrate(12);
  });
  $("stopBtn").onclick = () => send({ type: "cmd", cmd: "stop" });
  $("sceneBtn").onclick = () => send({ type: "cmd", cmd: "scene" });
  $("nextBtn").onclick = () => send({ type: "cmd", cmd: "next" });
  $("otherBtn").onclick = () => send({ type: "cmd", cmd: "other" });
  $("search").addEventListener("input", renderBook);

  // Microphone on the phone
  const mic = Mic.create({
    onState: (st) => {
      const btn = $("micBtn");
      btn.setAttribute("aria-pressed", st === "on" ? "true" : "false");
      btn.textContent = st === "on" ? "This phone is the mic" : st === "asking" ? "Allow the mic…" : "Use this phone as the mic";
      $("micNote").textContent = {
        on: "Hold the phone near your mouth while you sing. Keep this page open.",
        denied: "The mic was blocked. Allow it in your browser settings and try again.",
        insecure: "Phones only allow the mic on a secure link. On the computer, open Phone remote & TV and turn on the Tailscale secure link, then open the https link here.",
        off: "", asking: ""
      }[st] || "";
      send({ type: "remoteMic", on: st === "on" });
    },
    onLevel: (v) => { $("meterFill").style.width = v + "%"; }
  });
  $("micBtn").onclick = () => { micWanted = true; mic.start(); };

  // Live updates from the karaoke screen
  function connect() {
    const es = new EventSource("/api/events");
    es.onopen = () => { $("conn").textContent = "Connected"; $("conn").classList.add("ok"); if (mic.state === "on") send({ type: "remoteMic", on: true }); };
    es.onerror = () => { $("conn").textContent = "Reconnecting…"; $("conn").classList.remove("ok"); };
    es.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.type === "state") { state = m.state; render(); }
      else if (m.type === "song") {
        if (m.event === "start") { mic.scorer.reset(); }
        else if (m.event === "playing") mic.scorer.resume();
        else if (m.event === "paused") mic.scorer.pause();
        else if (m.event === "end") {
          mic.scorer.pause();
          if (mic.state === "on") send({ type: "remoteScore", result: mic.scorer.result() });
        }
      }
    };
  }

  function render() {
    if (!state) return;
    updateBook();
    const now = state.now;
    $("nowLabel").textContent = state.screen === "stage" ? "Now singing" : state.screen === "score" ? "Score" : "Now";
    $("nowTitle").textContent = now ? `${now.number} · ${now.title}` : "Nothing playing";
    const sc = $("nowScore");
    sc.hidden = !(state.screen === "score" && state.score != null);
    sc.textContent = state.score != null ? state.score : "";

    const d = $("digits");
    const t = state.screen === "home" ? state.typed : "";
    d.textContent = t || "----";
    d.classList.toggle("empty", !t);
    const s = t && book.find((x) => String(x.number) === t);
    $("digitsInfo").textContent = state.screen === "stage" ? "Type a number + Enter to add a song to the line" : s ? s.title : t ? "…" : "Type a number, then press Enter";

    const ol = $("queueList");
    ol.innerHTML = "";
    (state.queue || []).forEach((q) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="q-num"></span><span class="q-title"></span>`;
      li.querySelector(".q-num").textContent = q.number;
      li.querySelector(".q-title").textContent = q.title;
      ol.appendChild(li);
    });
    $("queueEmpty").hidden = (state.queue || []).length > 0;
    renderBook();
  }

  let lastBookKey = "";
  function renderBook() {
    updateBook();
    const raw = $("search").value.trim(), words = norm(raw).split(" ").filter(Boolean);
    const k = raw + "|" + mineKey;
    if (k === lastBookKey) return;
    lastBookKey = k;
    const ul = $("songList");
    ul.innerHTML = "";
    const list = book.filter((s) => words.every((w) => s.find.includes(w)));
    $("bookCount").textContent = `${list.length.toLocaleString()} ${list.length === 1 ? "song" : "songs"}${list.length > 80 ? ". Type a title or singer to find yours." : ""}`;
    $("online").hidden = raw.length < 2;
    $("onlineBtn").textContent = `Search YouTube for "${raw}"`;
    $("onlineList").innerHTML = ""; $("onlineMsg").hidden = true;
    list.slice(0, 80).forEach((s) => {
      const li = document.createElement("li");
      li.innerHTML = `<button type="button" class="song"><span class="song-num"></span><span class="song-text"><div class="song-title"></div><div class="song-artist"></div></span></button>`;
      li.querySelector(".song-num").textContent = s.number;
      li.querySelector(".song-title").textContent = s.title;
      li.querySelector(".song-artist").textContent = s.artist;
      li.querySelector("button").onclick = () => { send({ type: "cmd", cmd: "number", number: s.number }); if (navigator.vibrate) navigator.vibrate(20); };
      ul.appendChild(li);
    });
  }

  function searchOnline() {
    const q = $("search").value.trim(), msg = $("onlineMsg");
    msg.hidden = false; msg.textContent = "Searching YouTube…"; $("onlineList").innerHTML = "";
    fetch("/api/find?q=" + encodeURIComponent(q)).then((r) => r.json()).catch(() => ({ ok: false })).then((r) => {
      if ($("search").value.trim() !== q) return;
      const res = r.results || [];
      msg.textContent = !r.ok ? "Couldn't reach YouTube." : res.length ? "Tap one to sing it." : "No karaoke version found. Try the title and the singer's name.";
      res.forEach((v) => {
        const li = document.createElement("li");
        li.innerHTML = `<button type="button" class="song"><span class="song-num">&#9654;</span><span class="song-text"><div class="song-title"></div><div class="song-artist"></div></span></button>`;
        li.querySelector(".song-title").textContent = v.title;
        li.querySelector(".song-artist").textContent = v.channel;
        li.querySelector("button").onclick = () => { send({ type: "cmd", cmd: "online", id: v.id, title: v.title }); msg.textContent = "Sent to the karaoke screen."; };
        $("onlineList").appendChild(li);
      });
    });
  }
  $("onlineBtn").onclick = searchOnline;
  renderBook();

  if (!window.isSecureContext) $("micNote").textContent = "To use this phone as the mic, open the Tailscale https link (see Phone remote & TV on the computer).";
  connect();
})();
