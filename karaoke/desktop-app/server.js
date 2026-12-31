// Home Karaoke web server: serves the app files plus a tiny live link between
// the karaoke screen and phone remotes (Server-Sent Events + small POSTs).
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFile } = require("child_process");
const Finder = require("./finder");

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const PORTS = [47615, 47616, 47617, 47618, 47619];
const SEND_TYPES = new Set(["cmd", "remoteMic", "remoteScore", "song"]);

function start({ root, dataDir, fetch }) {
  const finder = Finder.create({ dataDir, fetch });
  const clients = new Set();
  let lastState = null;
  let port = 0;
  const songsFile = path.join(dataDir, "my-songs.json");

  const broadcast = (msg) => {
    const line = `data: ${JSON.stringify(msg)}\n\n`;
    for (const res of clients) res.write(line);
  };

  const readBody = (req) => new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(data || "{}")); } catch (e) { resolve(null); } });
  });

  const json = (res, code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-cache" }); res.end(JSON.stringify(obj)); };

  function tailscale(args) {
    const exe = process.platform === "win32" ? "C:\\Program Files\\Tailscale\\tailscale.exe" : "tailscale";
    return new Promise((resolve) => {
      execFile(fs.existsSync(exe) ? exe : "tailscale", args, { timeout: 15000, windowsHide: true }, (err, stdout, stderr) => {
        resolve({ ok: !err, out: String(stdout || ""), err: String(stderr || (err && err.message) || "") });
      });
    });
  }

  async function info() {
    const urls = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const a of list || []) {
        if (a.family !== "IPv4" || a.internal) continue;
        const isTs = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address) || /tailscale/i.test(name);
        urls.push({ kind: isTs ? "tailscale" : "wifi", url: `http://${a.address}:${port}/` });
      }
    }
    let secure = null;
    const st = await tailscale(["status", "--json"]);
    if (st.ok) {
      try {
        const dns = (JSON.parse(st.out).Self || {}).DNSName;
        if (dns) secure = { url: `https://${dns.replace(/\.$/, "")}/`, ready: false };
      } catch (e) {}
      if (secure) {
        const sv = await tailscale(["serve", "status"]);
        secure.ready = sv.ok && sv.out.includes(String(port));
      }
    }
    return { port, urls, secure, tailscaleInstalled: st.ok };
  }

  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);

    if (p === "/api/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
      res.write("retry: 2000\n\n");
      if (lastState) res.write(`data: ${JSON.stringify({ type: "state", state: lastState })}\n\n`);
      clients.add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => { clients.delete(res); clearInterval(ping); });
      return;
    }
    if (p === "/api/info") return json(res, 200, await info());
    if (p === "/api/state" && req.method === "POST") {
      const body = await readBody(req);
      if (!body) return json(res, 400, {});
      lastState = body;
      broadcast({ type: "state", state: body });
      return json(res, 200, { ok: true });
    }
    if (p === "/api/send" && req.method === "POST") {
      const body = await readBody(req);
      if (!body || !SEND_TYPES.has(body.type)) return json(res, 400, {});
      broadcast(body);
      return json(res, 200, { ok: true });
    }
    if (p === "/api/songs") {
      if (req.method === "POST") {
        const body = await readBody(req);
        if (!Array.isArray(body)) return json(res, 400, {});
        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(songsFile, JSON.stringify(body, null, 2));
        broadcast({ type: "songs" });
        return json(res, 200, { ok: true });
      }
      let list = [];
      try { list = JSON.parse(fs.readFileSync(songsFile, "utf8")); } catch (e) {}
      return json(res, 200, list);
    }
    // Song finder: a working YouTube karaoke video for a song, or a free search.
    if (p === "/api/resolve" || p === "/api/find") {
      const q = (k) => String(url.searchParams.get(k) || "").slice(0, 150);
      try {
        if (p === "/api/find") return json(res, 200, { ok: true, results: q("q").trim() ? await finder.find(q("q")) : [] });
        return json(res, 200, { ok: true, ids: await finder.resolve({ title: q("title"), artist: q("artist"), fresh: q("fresh") === "1" }) });
      } catch (e) { return json(res, 200, { ok: false, ids: [], results: [], err: String(e.message || e) }); }
    }
    if (p === "/api/report" && req.method === "POST") {
      const body = await readBody(req);
      if (!body) return json(res, 400, {});
      finder.report(body);
      return json(res, 200, { ok: true });
    }
    if (p === "/api/tailscale-serve" && req.method === "POST") {
      // Only the computer itself may change Tailscale settings.
      const ra = req.socket.remoteAddress || "";
      if (!/^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(ra)) return json(res, 403, { ok: false, err: "Do this on the computer running Home Karaoke." });
      const r = await tailscale(["serve", "--bg", String(port)]);
      return json(res, 200, { ok: r.ok, err: r.err.trim(), info: await info() });
    }

    let file = p === "/" ? "/index.html" : p === "/remote" ? "/remote.html" : p;
    const full = path.normalize(path.join(root, file));
    if (!full.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(full).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
      res.end(data);
    });
  });

  return new Promise((resolve, reject) => {
    let i = 0;
    const tryNext = () => {
      if (i >= PORTS.length) return reject(new Error("No free port"));
      port = PORTS[i++];
      srv.once("error", tryNext);
      srv.listen(port, "0.0.0.0", () => { srv.removeAllListeners("error"); resolve(port); });
    };
    tryNext();
  });
}

module.exports = { start };

// Run on its own for testing: node server.js <appFolder>
if (require.main === module) {
  start({ root: path.resolve(process.argv[2] || "app"), dataDir: path.resolve(".data") }).then((p) => console.log("listening", p));
}
