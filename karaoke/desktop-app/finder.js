// Finds a karaoke video on YouTube that is allowed to play inside the app.
// 1) loads YouTube's normal search page, 2) keeps likely karaoke versions,
// 3) asks YouTube (oEmbed) whether each one still exists and may be embedded.
// Links that worked, and links that failed, are remembered in song-links.json.
const fs = require("fs");
const path = require("path");

const ID = /^[A-Za-z0-9_-]{11}$/;
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const seconds = (t) => String(t || "").split(":").reduce((a, b) => a * 60 + Number(b), 0) || 0;

// Pull the JSON object that starts at html[from] (brace matching, ignoring braces in strings).
function readObject(html, from) {
  let depth = 0, str = false, esc = false;
  for (let i = from; i < html.length; i++) {
    const c = html[i];
    if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(html.slice(from, i + 1));
  }
  throw new Error("cut off");
}

function parseResults(html) {
  const m = /ytInitialData"?\]?\s*=\s*\{/.exec(html);
  if (!m) throw new Error("YouTube sent a page without results");
  const out = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    const v = o.videoRenderer;
    if (v && ID.test(v.videoId || "")) {
      const text = (x) => (x ? x.simpleText || (x.runs || []).map((r) => r.text).join("") : "");
      out.push({ id: v.videoId, title: text(v.title), channel: text(v.ownerText || v.longBylineText), seconds: seconds(text(v.lengthText)) });
    }
    for (const k in o) if (k !== "videoRenderer") walk(o[k]);
  };
  walk(readObject(html, m.index + m[0].length - 1));
  return out;
}

// Higher is better; below 0 is not usable.
function rank(v, title, artist) {
  const t = norm(v.title), words = norm(title).split(" ").filter(Boolean);
  const has = (re) => re.test(t);
  if (!v.seconds || v.seconds < 75 || v.seconds > 780) return -1;           // live streams, clips, medleys
  const hit = words.filter((w) => ` ${t} `.includes(` ${w} `)).length / (words.length || 1);
  if (title && hit < 0.6) return -1;
  let s = hit * 5;
  if (has(/karaoke|videoke|sing along|노래방/)) s += 6;
  else if (has(/instrumental|minus one|backing track/)) s += 1;
  else if (!/karaoke|videoke|sing king|kpop.*lyric/i.test(v.channel)) return -1;
  const a = norm(artist).split(" ").filter((w) => w.length > 2);
  if (a.length && a.some((w) => t.includes(w))) s += 2;
  if (has(/lyrics|with lyrics/)) s += 0.5;
  if (has(/reaction|tutorial|cover by|how to|guitar lesson|medley|nonstop|non stop|challenge/)) s -= 5;
  if (has(/lower key|higher key|female key|male key|piano|acoustic|slowed|8d|remix/)) s -= 1.5;
  return s;
}

function create({ dataDir, fetch: f = fetch }) {
  const file = path.join(dataDir, "song-links.json");
  let db = { good: {}, bad: {} };
  try { db = Object.assign(db, JSON.parse(fs.readFileSync(file, "utf8"))); } catch (e) {}
  let timer = null;
  const save = () => { clearTimeout(timer); timer = setTimeout(flush, 500); };
  const flush = () => { try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(db)); } catch (e) {} };
  const get = (url) => f(url, { signal: AbortSignal.timeout(12000), headers: { "Accept-Language": "en-US,en;q=0.9" } });

  // true: plays; false: gone or blocked from other sites; null: couldn't ask.
  async function playable(id) {
    if (db.bad[id]) return false;
    try {
      const r = await get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`);
      if (r.ok) return true;
      if ([400, 401, 403, 404].includes(r.status)) { db.bad[id] = r.status; save(); return false; }
    } catch (e) {}
    return null;
  }

  async function search(q) {
    const r = await get("https://www.youtube.com/results?hl=en&search_query=" + encodeURIComponent(q));
    // YouTube sends too many searches in a row to a "are you a robot" page. Stop and let the person wait.
    if (r.status === 429 || /google\.com\/sorry/.test(r.url || "")) throw new Error("busy");
    if (!r.ok) throw new Error("YouTube answered " + r.status);
    return parseResults(await r.text());
  }

  async function keepPlayable(list, want) {
    const good = [], unsure = [];
    for (let i = 0; i < list.length && good.length < want; i += 4) {
      const part = list.slice(i, i + 4);
      const ok = await Promise.all(part.map((v) => playable(v.id)));
      part.forEach((v, j) => { if (ok[j] === true) good.push(v); else if (ok[j] === null) unsure.push(v); });
    }
    return good.concat(unsure).slice(0, want);
  }

  const running = new Map();
  // Links for one song: remembered ones first, else a fresh search.
  function resolve({ title, artist, fresh }) {
    const key = norm(title) + "|" + norm(artist);
    const known = (db.good[key] || []).filter((id) => !db.bad[id]);
    if (known.length && !fresh) return Promise.resolve(known);
    if (running.has(key)) return running.get(key);
    const job = (async () => {
      const seen = new Set(known);
      let found = [];
      for (const q of [`${title} ${artist} karaoke`, `${title} karaoke version with lyrics`]) {
        const list = (await search(q)).filter((v) => !seen.has(v.id) && !db.bad[v.id]);
        list.forEach((v) => seen.add(v.id));
        const ranked = list.map((v, i) => [rank(v, title, artist) - i * 0.05, v]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 10);
        found = found.concat(await keepPlayable(ranked, 4 - found.length));
        if (found.length >= 2) break;
      }
      const ids = known.concat(found.map((v) => v.id));
      if (ids.length) { db.good[key] = ids; save(); }
      return ids;
    })().finally(() => running.delete(key));
    running.set(key, job);
    return job;
  }

  // Free search from the song book: any song on YouTube.
  async function find(q) {
    const list = (await search(/karaoke|videoke/i.test(q) ? q : q + " karaoke")).filter((v) => !db.bad[v.id]);
    const ranked = list.map((v, i) => [rank(v, "", "") - i * 0.1, v]).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 16);
    return keepPlayable(ranked, 8);
  }

  function report({ id, ok, title, artist }) {
    if (!ID.test(id || "")) return;
    const key = norm(title) + "|" + norm(artist);
    if (ok) { delete db.bad[id]; if (title) db.good[key] = [id].concat((db.good[key] || []).filter((x) => x !== id)); }
    else db.bad[id] = 1;
    save();
  }
  return { resolve, find, report, flush, playable };
}

module.exports = { create, parseResults, rank, norm };
