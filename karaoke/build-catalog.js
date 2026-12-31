// Builds catalog.js (the numbered song book) from catalog/*.txt.
// Numbers are kept in catalog/numbers.json so a song never changes its number when songs are added.
const fs = require("fs"), path = require("path");
const dir = path.join(__dirname, "catalog"), numFile = path.join(dir, "numbers.json");
const GROUPS = [["60s",1101,99],["70s",2001,99],["80s",3001,99],["90s",4001,99],["2000s",5001,99],["2010s",6001,15],["2020s",7001,15],["OPM",10001,10],["K-pop",12001,8],["Disney & Movies",13001,99],["Party & Christmas",14001,99]];
const NO_CAP = /^(Ariana Grande|Taylor Swift|Adele|Ed Sheeran|Bruno Mars)/;
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
let nums = {}; try { nums = JSON.parse(fs.readFileSync(numFile, "utf8")); } catch (e) {}
const box = { window: {} }; new Function("window", fs.readFileSync(path.join(__dirname, "songs.js"), "utf8"))(box.window);
const seen = new Set(box.window.SONGS.map((s) => norm(s.title) + "|" + norm(s.artist)));
const used = new Set([...Object.values(nums), ...box.window.SONGS.map((s) => s.number)]);
const out = [];
for (const [g, start, cap] of GROUPS) {
  const rows = [];
  for (const line of fs.readFileSync(path.join(dir, g + ".txt"), "utf8").split("\n")) {
    const i = line.indexOf(": "); if (i < 0) continue;
    const artist = line.slice(0, i).trim();
    let ts = line.slice(i + 2).split("; ").map((t) => t.trim()).filter(Boolean);
    if (!NO_CAP.test(artist)) ts = ts.slice(0, cap);
    for (const t of ts) { const k = norm(t) + "|" + norm(artist); if (seen.has(k)) continue; seen.add(k); rows.push([t, artist, k]); }
  }
  let n = start;
  for (const [t, a, k] of rows) {
    if (!nums[k]) { while (used.has(n)) n++; nums[k] = n; used.add(n); }
    out.push([nums[k], t, a, g]);
  }
}
out.sort((a, b) => a[0] - b[0]);
fs.writeFileSync(numFile, JSON.stringify(nums, null, 0));
fs.writeFileSync(path.join(__dirname, "catalog.js"), "// Made by build-catalog.js. Each row: number, title, artist, group.\nwindow.CATALOG = [\n" + out.map((r) => JSON.stringify(r)).join(",\n") + "\n];\n");
const c = {}; out.forEach((r) => (c[r[3]] = (c[r[3]] || 0) + 1)); console.log(out.length, c, "dupe numbers:", out.length - new Set(out.map((r) => r[0])).size);
