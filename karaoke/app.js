/* Home Karaoke: number pad, song book, YouTube player, mic score. */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const STORE_KEY = "homeKaraoke.customSongs";
  const MAX_DIGITS = 5;

  // ---------- Songs ----------
  function youTubeId(link) {
    if (!link) return null;
    const s = String(link).trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    const m = s.match(/(?:v=|youtu\.be\/|\/embed\/|\/live\/|\/shorts\/|\/v\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function loadCustom() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); } catch (e) { return []; }
  }
  function saveCustom(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* storage off */ }
    // With the desktop app, songs are also saved on the computer so every device sees them.
    if (link.on) fetch("/api/songs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(list) }).catch(() => {});
  }

  const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const link = { on: false, info: null };
  let customSongs = loadCustom();
  function allSongs() {
    const map = new Map();
    (window.CATALOG || []).forEach(([number, title, artist, group]) => map.set(number, { number, title, artist, group, custom: false }));
    (window.SONGS || []).forEach((s) => map.set(Number(s.number), { ...s, group: "Favorites", custom: false }));
    customSongs.forEach((s) => map.set(Number(s.number), { ...s, group: "My songs", custom: true }));
    return [...map.values()]
      .map((s) => ({ ...s, number: Number(s.number), ids: (s.videos || [s.video]).map(youTubeId).filter(Boolean), find: norm(`${s.number} ${s.title} ${s.artist || ""}`) }))
      .filter((s) => s.ids.length || link.on) // without the app's song finder, only songs with a saved link can play
      .sort((a, b) => a.number - b.number);
  }
  let songs = allSongs();
  const findSong = (n) => songs.find((s) => s.number === Number(n));

  // ---------- Finding a video that really plays (desktop app) ----------
  function askFinder(s, fresh) {
    if (!link.on) return Promise.resolve({ ok: true, ids: [] });
    const q = new URLSearchParams({ title: s.title, artist: s.artist || "", fresh: fresh ? "1" : "" });
    return fetch("/api/resolve?" + q).then((r) => r.json()).catch(() => ({ ok: false, ids: [] }));
  }
  function report(s, id, ok) {
    if (link.on) fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ok, title: s.title, artist: s.artist || "" }) }).catch(() => {});
  }
  function reserve(s) {
    queue.push(s);
    if (!s.ids.length) askFinder(s); // look for its video now, so it starts without waiting
  }

  // ---------- State ----------
  let typed = "";
  let remoteMic = false, remoteScoreWaiter = null;
  const queue = [];
  let current = null;       // song playing now
  let tried = new Set(), waitingIds = [], searched = false, playToken = 0, currentId = null;
  let screen = "home";

  // ---------- Number display ----------
  function renderDisplay() {
    publishSoon();
    const d = $("numberDisplay");
    const info = $("numberInfo");
    info.classList.remove("warn");
    if (!typed) {
      d.textContent = "----";
      d.classList.add("empty");
      info.textContent = queue.length ? "Press Enter to start the next song" : "Type a number, then press Enter";
    } else {
      d.textContent = typed;
      d.classList.remove("empty");
      const s = findSong(typed);
      info.textContent = s ? `${s.title}${s.artist ? " · " + s.artist : ""}` : "…";
    }
    document.querySelectorAll(".song").forEach((el) => {
      el.classList.toggle("selected", typed && el.dataset.number === typed);
    });
  }

  // Restart a CSS animation class on an element.
  function flash(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function warn(msg) {
    const info = $("numberInfo");
    info.textContent = msg;
    info.classList.add("warn");
  }

  function pressKey(k) {
    if (screen === "stage") return reserveKey(k);
    if (screen === "score") { if (k === "enter") $("nextBtn").click(); return; }
    if (/^\d$/.test(k)) {
      if (typed.length < MAX_DIGITS) { typed += k; FX.sfx.key(k); } else FX.sfx.error();
    } else if (k === "back") {
      typed = typed.slice(0, -1); FX.sfx.back();
    } else if (k === "clear") {
      typed = ""; FX.sfx.back();
    } else if (k === "enter") {
      return enter();
    }
    renderDisplay();
    flash($("numberDisplay"), "pop");
  }

  function enter() {
    if (!typed) {
      if (queue.length) playNext();
      return;
    }
    const s = findSong(typed);
    if (!s) { const bad = typed; typed = ""; renderDisplay(); warn(`No song with number ${bad}`); FX.sfx.error(); flash($("numberDisplay").parentElement, "shake"); return; }
    typed = "";
    FX.sfx.enter();
    flash($("numberDisplay").parentElement, "glow");
    queue.push(s);
    renderQueue();
    playNext();
  }

  // ---------- Queue ----------
  function renderQueue() {
    publishSoon();
    const ol = $("queueList");
    ol.innerHTML = "";
    queue.forEach((s, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="q-num"></span><span class="q-title"></span><button type="button" aria-label="Remove">&times;</button>`;
      li.querySelector(".q-num").textContent = s.number;
      li.querySelector(".q-title").textContent = `${s.title}${s.artist ? " · " + s.artist : ""}`;
      li.querySelector("button").onclick = () => { queue.splice(i, 1); renderQueue(); renderDisplay(); };
      ol.appendChild(li);
    });
    $("queueEmpty").hidden = queue.length > 0;
    $("nextBtn").textContent = queue.length ? `Next song: ${queue[0].number}` : "Pick another song";
  }

  // ---------- Song book ----------
  const PAGE = 60;
  let group = "All", shown = PAGE;
  function renderGroups() {
    const have = [...new Set(songs.map((s) => s.group))];
    const order = ["All", "My songs", "Favorites", "60s", "70s", "80s", "90s", "2000s", "2010s", "2020s", "OPM", "K-pop", "Disney & Movies", "Party & Christmas"].filter((g) => g === "All" || have.includes(g));
    if (!order.includes(group)) group = "All";
    $("groupTabs").innerHTML = "";
    order.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = g === "2020s" ? "2020 to 2026" : g;
      b.setAttribute("aria-pressed", g === group ? "true" : "false");
      b.onclick = () => { group = g; shown = PAGE; $("search").value = ""; renderGroups(); renderBook(); };
      $("groupTabs").appendChild(b);
    });
  }

  // Any song on YouTube, even if it isn't in the book.
  let onlineFor = "";
  function renderOnline() {
    const q = $("search").value.trim();
    $("online").hidden = !link.on || q.length < 2;
    $("onlineBtn").textContent = `Search YouTube for "${q}"`;
    if (q !== onlineFor) { $("onlineList").innerHTML = ""; $("onlineMsg").hidden = true; onlineFor = ""; }
  }
  const cleanTitle = (t) => t.replace(/[([{|][^)\]}|]*(karaoke|videoke|lyrics|instrumental|version|hd|4k)[^)\]}|]*[)\]}|]?/gi, " ").replace(/\b(karaoke|videoke)( version)?\b/gi, " ").replace(/\s+/g, " ").replace(/^[\s\-–|:~]+|[\s\-–|:~]+$/g, "") || t;
  function searchOnline() {
    const q = $("search").value.trim(), msg = $("onlineMsg");
    if (q.length < 2) return;
    onlineFor = q; msg.hidden = false; msg.textContent = "Searching YouTube…"; $("onlineList").innerHTML = "";
    fetch("/api/find?q=" + encodeURIComponent(q)).then((r) => r.json()).catch(() => ({ ok: false })).then((r) => {
      if (onlineFor !== q) return;
      const res = r.results || [];
      msg.textContent = !r.ok ? "Couldn't reach YouTube. Check the internet connection." : res.length ? "Tap one to sing it. It's saved in your song book with its own number." : "No karaoke version found. Try the title and the singer's name.";
      res.forEach((v) => {
        const li = document.createElement("li");
        li.innerHTML = `<button type="button" class="song"><span class="song-num">&#9654;</span><span class="song-text"><div class="song-title"></div><div class="song-artist"></div></span></button>`;
        li.querySelector(".song-title").textContent = cleanTitle(v.title);
        li.querySelector(".song-artist").textContent = `${v.channel} · ${Math.floor(v.seconds / 60)}:${String(v.seconds % 60).padStart(2, "0")}`;
        li.querySelector("button").onclick = () => singOnline(v.id, cleanTitle(v.title));
        $("onlineList").appendChild(li);
      });
    });
  }
  function freeNumber() { const used = new Set(songs.map((s) => s.number)); let n = 9001; while (used.has(n)) n++; return n; }
  function singOnline(id, title) {
    let s = songs.find((x) => x.custom && x.ids[0] === id);
    if (!s) {
      const number = freeNumber();
      customSongs.push({ number, title, artist: "", videos: [id] });
      saveCustom(customSongs); songs = allSongs(); renderGroups(); renderBook();
      s = findSong(number);
    }
    if (screen === "stage") { reserveTyped = String(s.number); reserveKey("enter"); }
    else if (screen === "score") { reserve(s); renderQueue(); FX.sfx.reserve(); }
    else { typed = String(s.number); enter(); }
  }

  function renderBook() {
    const words = norm($("search").value).split(" ").filter(Boolean);
    const ul = $("songList");
    ul.innerHTML = "";
    const all = songs.filter((s) => (group === "All" || words.length || s.group === group) && words.every((w) => s.find.includes(w)));
    if (words.length) { const q = words.join(" "); all.sort((a, b) => (norm(b.title).startsWith(q) - norm(a.title).startsWith(q)) || a.number - b.number); }
    const list = all.slice(0, shown);
    $("bookCount").textContent = `${all.length.toLocaleString()} ${all.length === 1 ? "song" : "songs"}`;
    $("moreBtn").hidden = all.length <= shown;
    renderOnline();
    list.forEach((s) => {
      const li = document.createElement("li");
      li.className = "song-row";
      li.innerHTML = `<button type="button" class="song"><span class="song-num"></span><span class="song-text"><div class="song-title"></div><div class="song-artist"></div></span></button>`;
      const b = li.querySelector(".song");
      b.dataset.number = String(s.number);
      li.querySelector(".song-num").textContent = s.number;
      li.querySelector(".song-title").textContent = s.title;
      li.querySelector(".song-artist").textContent = s.artist || "";
      b.onclick = () => { typed = String(s.number); renderDisplay(); };
      b.ondblclick = () => { typed = String(s.number); enter(); };
      if (s.custom) {
        const tag = document.createElement("div");
        tag.className = "song-tag"; tag.textContent = "Added by you";
        li.querySelector(".song-text").appendChild(tag);
        const del = document.createElement("button");
        del.type = "button"; del.className = "song-del"; del.setAttribute("aria-label", `Remove ${s.title}`);
        del.innerHTML = "&times;";
        del.onclick = (e) => {
          e.stopPropagation();
          if (del.dataset.armed) {
            customSongs = customSongs.filter((c) => Number(c.number) !== s.number);
            saveCustom(customSongs); songs = allSongs(); renderGroups(); renderBook();
          } else {
            del.dataset.armed = "1"; del.textContent = "Remove?";
            setTimeout(() => { if (del.isConnected) { delete del.dataset.armed; del.innerHTML = "&times;"; } }, 3000);
          }
        };
        li.appendChild(del);
      }
      ul.appendChild(li);
    });
    $("noResults").hidden = list.length > 0;
    renderDisplay();
  }

  // ---------- Screens ----------
  function show(name) {
    screen = name;
    publishSoon();
    $("home").hidden = name !== "home";
    $("stage").hidden = name !== "stage";
    $("scoreScreen").hidden = name !== "score";
  }

  function goFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }
  function leaveFullscreen() {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }

  // ---------- YouTube ----------
  let player = null;
  let playerReady = false;
  let pendingStart = null;

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player("player", {
      width: "100%", height: "100%",
      playerVars: { autoplay: 1, controls: 1, rel: 0, playsinline: 1, modestbranding: 1, origin: location.origin },
      events: {
        onReady: () => { playerReady = true; if (pendingStart) { const f = pendingStart; pendingStart = null; f(); } },
        onStateChange: onPlayerState,
        onError: onPlayerError
      }
    });
  };

  function loadVideo(id) {
    const go = () => player.loadVideoById(id);
    if (playerReady) go(); else pendingStart = go;
  }

  function playNext() {
    if (!queue.length) return;
    FX.stopConfetti();
    current = queue.shift();
    playToken++; tried = new Set(); waitingIds = current.ids.slice(); searched = false; currentId = null;
    renderQueue();
    $("nowNumber").textContent = current.number;
    $("nowTitle").textContent = `${current.title}${current.artist ? " · " + current.artist : ""}`;
    show("stage");
    goFullscreen();
    startMic();           // asks once; keeps going if refused
    scorer.reset();
    finishing = false;
    sendLink({ type: "song", event: "start" });
    if (!window.YT || !window.YT.Player) {
      $("nowTitle").textContent = "Can't reach YouTube. Check the internet connection.";
    }
    tryNextVideo();
    $("sceneLabel").textContent = Scenery.start();
    $("screenBtn").hidden = !Scenery.is3d;
    $("screenLabel").textContent = Scenery.screenName;
  }

  function onPlayerState(e) {
    if (!window.YT) return;
    playing = e.data === YT.PlayerState.PLAYING;
    sendLink({ type: "song", event: playing ? "playing" : "paused" });
    if (e.data === YT.PlayerState.PLAYING) { scorer.resume(); finding(""); noteGood(); }
    else scorer.pause();
    if (e.data === YT.PlayerState.ENDED && screen === "stage") finishSong();
  }

  function finding(text, busy) {
    $("finding").hidden = !text;
    $("findingText").textContent = text || "";
    $("finding").querySelector(".spin").hidden = !busy;
  }

  // Play the next link we haven't tried. When they run out, ask the finder for more.
  function tryNextVideo() {
    const id = waitingIds.find((x) => !tried.has(x));
    if (id) { tried.add(id); currentId = id; finding(""); loadVideo(id); return; }
    const s = current, token = playToken;
    if (!searched && link.on) {
      searched = true;
      finding(`Finding a video for ${s.title}…`, true);
      askFinder(s, tried.size > 0).then((r) => {
        if (token !== playToken || screen !== "stage") return;
        waitingIds = r.ids || [];
        if (waitingIds.some((x) => !tried.has(x))) tryNextVideo();
        else giveUp(r.ok ? `No working video found for ${s.title}.` : r.err === "busy" ? "YouTube wants a short break from searching. Try this song again in a few minutes." : "Couldn't reach YouTube. Check the internet connection.");
      });
      return;
    }
    giveUp(`No working video found for ${s.title}.`);
  }
  function giveUp(why) {
    const token = playToken;
    try { player && playerReady && player.stopVideo(); } catch (e) {}
    finding(`${why} ${queue.length ? "Playing the next song." : "Pick another song."}`, false);
    FX.sfx.error();
    setTimeout(() => { if (token !== playToken || screen !== "stage") return; finding(""); if (queue.length) playNext(); else goHome(); }, 4000);
  }
  function otherVideo() {
    if (screen !== "stage" || !current) return;
    scorer.reset();
    sendLink({ type: "song", event: "start" });
    tryNextVideo();
  }

  function onPlayerError(e) {
    if (!current || screen !== "stage") return;
    // 100, 101, 150: removed, or the owner doesn't allow it here. Remember that, so it isn't picked again.
    if (currentId && [100, 101, 150].includes(e && e.data)) report(current, currentId, false);
    tryNextVideo();
  }

  // After ten seconds of real playing, remember this link as the good one for the song.
  let goodTimer = null;
  function noteGood() {
    clearTimeout(goodTimer);
    const s = current, id = currentId, token = playToken;
    goodTimer = setTimeout(() => { if (playing && token === playToken && id === currentId && s) report(s, id, true); }, 10000);
  }

  let finishing = false, playing = false;
  function finishSong() {
    if (finishing || screen !== "stage") return;
    finishing = true;
    playToken++; finding("");
    try { player && player.stopVideo(); } catch (e) {}
    Scenery.stop();
    scorer.pause();
    playing = false;
    const local = scorer.result();
    if (local.hasMic || !remoteMic || !link.on) { sendLink({ type: "song", event: "end" }); showScore(local); return; }
    // Use the phone's microphone score: ask the remote for it and wait a moment.
    $("nowTitle").textContent = "Adding up your score…";
    let done = false;
    const finish = (r) => { if (done) return; done = true; remoteScoreWaiter = null; showScore(r ? Object.assign({ hasMic: true }, r) : local); };
    remoteScoreWaiter = finish;
    sendLink({ type: "song", event: "end" });
    setTimeout(() => finish(null), 3000);
  }

  function goHome() {
    playToken++; finding("");
    FX.stopConfetti();
    try { player && player.stopVideo(); } catch (e) {}
    Scenery.stop();
    scorer.pause();
    leaveFullscreen();
    current = null;
    show("home");
    renderQueue(); renderDisplay();
  }

  // ---------- Reserve while singing ----------
  let reserveTyped = "";
  let reserveTimer = null;
  function reserveKey(k) {
    if (k === "escape") { if (reserveTyped) { reserveTyped = ""; hideReserve(); } else finishSong(); return; }
    if (/^\d$/.test(k) && reserveTyped.length < MAX_DIGITS) { reserveTyped += k; FX.sfx.key(k); }
    else if (k === "back") { reserveTyped = reserveTyped.slice(0, -1); FX.sfx.back(); }
    else if (k === "clear") reserveTyped = "";
    else if (k === "enter") {
      const s = findSong(reserveTyped);
      if (s) { reserve(s); renderQueue(); $("reserveInfo").textContent = `Added: ${s.title}`; FX.sfx.reserve(); }
      else if (reserveTyped) { $("reserveInfo").textContent = `No song ${reserveTyped}`; FX.sfx.error(); }
      reserveTyped = "";
      $("reserveDigits").textContent = "";
      clearTimeout(reserveTimer); reserveTimer = setTimeout(hideReserve, 2200);
      return;
    }
    if (!reserveTyped) { hideReserve(); return; }
    const s = findSong(reserveTyped);
    $("reserveToast").hidden = false;
    $("reserveDigits").textContent = reserveTyped;
    $("reserveInfo").textContent = s ? s.title : "Press Enter to add";
    clearTimeout(reserveTimer); reserveTimer = setTimeout(() => { reserveTyped = ""; hideReserve(); }, 8000);
  }
  function hideReserve() { $("reserveToast").hidden = true; }

  // ---------- Microphone + scoring (see mic.js) ----------
  const mic = Mic.create({
    onState: () => setMicUI(),
    onLevel: (v) => { if (screen === "stage") { $("meterFill").style.width = v + "%"; Scenery.level(v / 100); } }
  });
  const scorer = mic.scorer;
  const startMic = () => mic.start();
  function setMicUI() {
    const st = mic.state;
    $("micBtn").setAttribute("aria-pressed", st === "on" ? "true" : "false");
    $("micLabel").textContent = { off: "Turn on mic", asking: "Allow the mic…", on: "Mic on", denied: "Mic blocked", insecure: "Mic: use the phone remote" }[st];
    $("meterLabel").textContent = st === "on" ? "Mic" : remoteMic ? "Phone mic" : "No mic";
  }

  // ---------- Score screen ----------
  function comment(score) {
    if (score >= 95) return "Superstar!";
    if (score >= 85) return "Amazing voice!";
    if (score >= 75) return "Great singing!";
    if (score >= 60) return "Nice job!";
    if (score >= 40) return "Keep practising!";
    return "Sing louder next time!";
  }

  function showScore(r) {
    show("score");
    $("scoreSong").textContent = current ? `${current.number} · ${current.title}` : "";
    const pct = (v) => Math.round(v * 100) + "%";
    $("bdTime").textContent = pct(r.part);
    $("bdSteady").textContent = pct(r.steady);
    $("bdPower").textContent = pct(r.power);
    $("scoreBreakdown").hidden = !r.hasMic;
    renderQueue();

    const num = $("scoreNumber");
    delete num.dataset.final;
    const stars = $("scoreStars");
    if (!r.hasMic) {
      num.textContent = "--";
      stars.innerHTML = "";
      $("scoreComment").textContent = "No score this time";
      $("scoreNote").textContent = "Turn on the microphone (button at the top of the song book) to get a score.";
    } else {
      $("scoreNote").textContent = r.sampled < 40 ? "That was short, so the score is a rough guess." : "";
      $("scoreComment").textContent = "";
      const card = document.querySelector(".score-card");
      card.classList.remove("revealed", "tier-top", "tier-good", "tier-ok", "tier-low");
      num.classList.add("rolling");
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const dur = reduce ? 0 : 3000;
      FX.sfx.drumroll(dur / 1000 || 0.1);
      const t0 = performance.now();
      let shownStars = 0;
      const step = (now) => {
        const k = dur ? Math.min(1, (now - t0) / dur) : 1;
        // Numbers flicker randomly at first, then settle on the score.
        const v = k < 0.6 ? Math.floor(Math.random() * 100) : Math.round(r.score * (1 - Math.pow(1 - (k - 0.6) / 0.4, 3)));
        num.textContent = v;
        if (k < 1) { requestAnimationFrame(step); return; }
        num.textContent = r.score;
        num.dataset.final = r.score;
        publishSoon();
        num.classList.remove("rolling");
        const tier = r.score >= 80 ? "tier-top" : r.score >= 60 ? "tier-good" : r.score >= 40 ? "tier-ok" : "tier-low";
        card.classList.add("revealed", tier);
        $("scoreComment").textContent = comment(r.score);
        FX.sfx.fanfare(r.score);
        if (r.score >= 80) { FX.confetti(1.4); setTimeout(() => FX.confetti(1), 700); }
        else if (r.score >= 60) FX.confetti(0.7);
        else if (r.score >= 40) FX.confetti(0.25);
        const full = Math.round(r.score / 20);
        const addStar = () => {
          stars.innerHTML = [0, 1, 2, 3, 4].map((i) => `<span class="${i < shownStars ? "on" : ""}">&#9733;</span>`).join("");
          if (shownStars < full) { shownStars++; FX.sfx.key(String(shownStars * 2)); setTimeout(addStar, 180); }
        };
        addStar();
      };
      stars.innerHTML = [0, 1, 2, 3, 4].map(() => `<span>&#9733;</span>`).join("");
      requestAnimationFrame(step);
    }
    $("nextBtn").focus();
  }

  // ---------- Add song dialog ----------
  function openAdd() {
    $("fNumber").value = freeNumber();
    $("fTitle").value = ""; $("fArtist").value = ""; $("fLink").value = "";
    $("formError").hidden = true;
    $("addDialog").hidden = false;
    screen = "dialog";
    $("fTitle").focus();
  }
  function closeAdd() { $("addDialog").hidden = true; screen = "home"; }

  $("addForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const number = Number($("fNumber").value);
    const id = youTubeId($("fLink").value);
    const err = $("formError");
    if (!id) { err.textContent = "That doesn't look like a YouTube link. Copy it from the address bar of the video page."; err.hidden = false; return; }
    const clash = songs.find((s) => s.number === number && !s.custom);
    if (clash) { err.textContent = `Number ${number} is already used by "${clash.title}". Pick another number.`; err.hidden = false; return; }
    customSongs = customSongs.filter((c) => Number(c.number) !== number);
    customSongs.push({ number, title: $("fTitle").value.trim(), artist: $("fArtist").value.trim(), videos: [id] });
    saveCustom(customSongs);
    songs = allSongs();
    renderGroups();
    closeAdd();
    renderBook();
    typed = String(number); renderDisplay();
  });
  $("cancelAdd").onclick = closeAdd;
  $("addSongBtn").onclick = openAdd;

  // ---------- Wiring ----------
  $("keypad").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-key]");
    if (b) pressKey(b.dataset.key);
  });
  $("search").addEventListener("input", () => { shown = PAGE; renderBook(); });
  $("search").addEventListener("keydown", (e) => { if (e.key === "Enter" && link.on) searchOnline(); });
  $("moreBtn").onclick = () => { shown += PAGE * 2; renderBook(); };
  $("onlineBtn").onclick = searchOnline;
  function setSoundUI() {
    $("soundBtn").setAttribute("aria-pressed", FX.sfx.muted ? "false" : "true");
    $("soundLabel").textContent = FX.sfx.muted ? "Sounds off" : "Sounds on";
  }
  $("soundBtn").onclick = () => { FX.sfx.setMuted(!FX.sfx.muted); setSoundUI(); FX.sfx.enter(); };
  setSoundUI();
  $("keypad").addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    const r = b.getBoundingClientRect();
    const dot = document.createElement("span");
    dot.className = "ripple";
    dot.style.left = (e.clientX - r.left) + "px";
    dot.style.top = (e.clientY - r.top) + "px";
    b.appendChild(dot);
    setTimeout(() => dot.remove(), 600);
  });
  $("micBtn").onclick = startMic;
  $("stopBtn").onclick = finishSong;
  // Scenery controls
  const sel = $("scenerySelect");
  Scenery.options().forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); });
  if (Scenery.choice === "own") Scenery.set("3d-mix");
  sel.value = Scenery.choice;
  sel.addEventListener("change", () => {
    if (sel.value === "own") { $("ownVideo").click(); return; }
    Scenery.set(sel.value);
  });
  $("ownVideo").addEventListener("change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) Scenery.setOwnFile(f); else sel.value = "mix", Scenery.set("mix");
  });
  $("sceneBtn").onclick = () => {
    $("sceneLabel").textContent = Scenery.next();
    sel.value = Scenery.choice;
    $("screenBtn").hidden = !Scenery.is3d;
    setTimeout(() => { $("sceneLabel").textContent = Scenery.label(); }, 400);
  };
  $("screenBtn").onclick = () => { $("screenLabel").textContent = Scenery.nextScreen(); };
  $("otherBtn").onclick = otherVideo;
  $("homeBtn").onclick = goHome;
  $("nextBtn").onclick = () => { if (queue.length) playNext(); else goHome(); };

  document.addEventListener("keydown", (e) => {
    if (screen === "dialog") { if (e.key === "Escape") closeAdd(); return; }
    if (e.target && e.target.id === "search") return;
    let k = null;
    if (/^\d$/.test(e.key)) k = e.key;
    else if (e.key === "Enter") k = "enter";
    else if (e.key === "Backspace") k = "back";
    else if (e.key === "Delete") k = "clear";
    else if (e.key === "Escape") k = "escape";
    if (!k) return;
    e.preventDefault();
    if (k === "escape" && screen === "score") { goHome(); return; }
    if (k === "escape" && screen === "home") k = "clear";
    pressKey(k);
    const pad = document.querySelector(`#keypad [data-key="${k}"]`);
    if (pad && screen === "home") { pad.classList.add("pressed"); setTimeout(() => pad.classList.remove("pressed"), 120); }
  });

  // ---------- Other devices: phone remote, TVs, other PCs ----------
  function sendLink(msg) {
    if (!link.on) return;
    fetch("/api/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg) }).catch(() => {});
  }
  let publishTimer = null;
  function publishSoon() {
    if (!link.on) return;
    clearTimeout(publishTimer);
    publishTimer = setTimeout(() => {
      const st = {
        screen, typed, playing,
        now: current ? { number: current.number, title: current.title, artist: current.artist || "" } : null,
        queue: queue.map((q) => ({ number: q.number, title: q.title })),
        songs: songs.filter((x) => x.custom).map((x) => ({ number: x.number, title: x.title, artist: x.artist || "" })),
        score: screen === "score" ? $("scoreNumber").dataset.final || null : null,
        scenery: Scenery.label()
      };
      fetch("/api/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(st) }).catch(() => {});
    }, 120);
  }
  function onLinkMessage(m) {
    if (m.type === "cmd") {
      FX.unlock && FX.unlock();
      hideSplash();
      if (m.cmd === "key" && typeof m.key === "string") {
        if (screen === "dialog") return;
        if (m.key === "escape" && screen === "score") return goHome();
        pressKey(m.key === "escape" && screen === "home" ? "clear" : m.key);
      } else if (m.cmd === "number" && /^\d{1,5}$/.test(String(m.number))) {
        // Tapped a song in the phone's song book.
        if (screen === "home") { typed = String(m.number); enter(); }
        else if (screen === "stage") { reserveTyped = String(m.number); reserveKey("enter"); }
        else { const s2 = findSong(m.number); if (s2) { reserve(s2); renderQueue(); FX.sfx.reserve(); } }
      } else if (m.cmd === "stop") { if (screen === "stage") finishSong(); }
      else if (m.cmd === "online") { if (youTubeId(m.id) && screen !== "dialog") singOnline(youTubeId(m.id), cleanTitle(String(m.title || "My song").slice(0, 120))); }
      else if (m.cmd === "other") otherVideo();
      else if (m.cmd === "scene") { if (screen === "stage") $("sceneBtn").click(); }
      else if (m.cmd === "next") { if (screen === "score") $("nextBtn").click(); else if (screen === "home" && queue.length) playNext(); }
      else if (m.cmd === "home") { if (screen !== "home") goHome(); }
    } else if (m.type === "remoteMic") {
      remoteMic = !!m.on; setMicUI();
    } else if (m.type === "remoteScore") {
      if (remoteScoreWaiter && m.result) remoteScoreWaiter(m.result);
    } else if (m.type === "songs") {
      loadServerSongs();
    }
  }
  function loadServerSongs() {
    return fetch("/api/songs").then((r) => r.json()).then((list) => {
      if (!Array.isArray(list)) return;
      if (!list.length && customSongs.length) { saveCustom(customSongs); return; } // move this browser's songs to the computer
      customSongs = list;
      try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) {}
      songs = allSongs(); renderGroups(); renderBook();
    }).catch(() => {});
  }
  function connectLink() {
    fetch("/api/info").then((r) => (r.ok ? r.json() : null)).then((info) => {
      if (!info) return;
      link.on = true;
      link.info = info;
      $("devicesBtn").hidden = false;
      songs = allSongs(); renderGroups(); renderBook();
      const es = new EventSource("/api/events");
      es.onmessage = (e) => { try { const m = JSON.parse(e.data); if (m.type !== "state") onLinkMessage(m); } catch (err) {} };
      loadServerSongs().then(publishSoon);
    }).catch(() => {});
  }

  // Devices panel
  function renderDevices(info) {
    const box = $("devicesList");
    box.innerHTML = "";
    const add = (title, url, note) => {
      const row = document.createElement("div");
      row.className = "dev-row";
      row.innerHTML = `<div class="dev-text"><div class="dev-title"></div><div class="dev-url"></div><div class="dev-note muted"></div></div><div class="dev-qr"></div>`;
      row.querySelector(".dev-title").textContent = title;
      row.querySelector(".dev-url").textContent = url;
      row.querySelector(".dev-note").textContent = note || "";
      if (window.QRCode) { try { new QRCode(row.querySelector(".dev-qr"), { text: url, width: 112, height: 112, colorDark: "#170f2b", colorLight: "#ffffff" }); } catch (e) {} }
      box.appendChild(row);
    };
    const sec = info.secure;
    if (sec && sec.ready) {
      add("Tailscale secure link (best)", sec.url + "remote", "Phone remote with its own mic. Works anywhere on your Tailscale.");
      add("Karaoke screen for a TV or another PC", sec.url, "");
    }
    info.urls.filter((u) => u.kind === "tailscale").forEach((u) => add("Phone remote over Tailscale", u.url + "remote", sec && sec.ready ? "Remote only. Use the secure link above for the phone mic." : "Remote buttons work. The phone mic needs the secure link."));
    info.urls.filter((u) => u.kind === "wifi").forEach((u) => add("Phone remote on home Wi-Fi", u.url + "remote", "Same Wi-Fi only. Remote buttons work; the phone mic needs the Tailscale secure link."));
    info.urls.forEach((u) => add(u.kind === "tailscale" ? "Karaoke screen over Tailscale (TV or PC)" : "Karaoke screen on home Wi-Fi (TV or PC)", u.url, ""));
    const ts = $("tsSetup");
    ts.hidden = !(info.tailscaleInstalled && sec && !sec.ready) || location.hostname !== "localhost";
  }
  $("devicesBtn").onclick = () => {
    $("devicesDialog").hidden = false; screen = "dialog";
    renderDevices(link.info || { urls: [] });
    fetch("/api/info").then((r) => r.json()).then((i) => { link.info = i; renderDevices(i); }).catch(() => {});
  };
  $("closeDevices").onclick = () => { $("devicesDialog").hidden = true; screen = "home"; };
  $("tsBtn").onclick = () => {
    $("tsMsg").textContent = "Turning it on…";
    fetch("/api/tailscale-serve", { method: "POST" }).then((r) => r.json()).then((r) => {
      $("tsMsg").textContent = r.ok ? "Done. The secure link is ready." : `Tailscale said: ${r.err || "it didn't work"}. You may need to turn on HTTPS in the Tailscale admin page (DNS tab).`;
      if (r.info) { link.info = r.info; renderDevices(r.info); }
    }).catch(() => { $("tsMsg").textContent = "Couldn't reach Tailscale."; });
  };

  // Start screen: one tap unlocks sound and video autoplay (needed on TVs and phones).
  function hideSplash() { const sp = $("splash"); if (sp && !sp.hidden) { sp.hidden = true; FX.sfx.enter(); } }
  $("splash").addEventListener("click", hideSplash);
  document.addEventListener("keydown", (e) => {
    if (!$("splash").hidden) { e.preventDefault(); e.stopImmediatePropagation(); hideSplash(); }
  }, { capture: true });

  connectLink();
  setMicUI();
  renderQueue();
  renderGroups();
  renderBook();
  if (location.protocol === "file:") warn("Open this with the Start Karaoke file so YouTube can play.");

  // test hook
  window.__karaoke = { scorer, findSong, pressKey, showScore, get screen() { return screen; } };
})();
