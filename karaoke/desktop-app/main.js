// Home Karaoke desktop app.
// Runs a small web server so YouTube can play (it needs a web address), and so
// phones, TVs and other computers on your Wi-Fi or Tailscale can open the karaoke
// screen or a phone remote.
const { app, BrowserWindow, session, shell, Menu, net } = require("electron");
const fs = require("fs");
const path = require("path");

// Small updates: files in the "update" folder beside Home Karaoke.exe (passed as --home) are used instead of the installed
// ones when their version.json is newer, so an update doesn't need a new installer.
function appFiles() {
  const own = { root: path.join(__dirname, "app"), server: path.join(__dirname, "server.js") };
  try {
    const home = (process.argv.find((a) => a.startsWith("--home=")) || "").slice(7).replace(/"/g, "");
    const dir = path.join(home || path.join(app.getPath("desktop"), "karaoke"), "update");
    const v = (s) => String(s).split(".").map(Number), a = v(JSON.parse(fs.readFileSync(path.join(dir, "version.json"), "utf8")).version), b = v(app.getVersion());
    const newer = (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
    const files = { root: path.join(dir, "app"), server: path.join(dir, "server.js") };
    if (newer && fs.existsSync(path.join(files.root, "index.html")) && fs.existsSync(files.server)) return files;
  } catch (e) { /* no update there */ }
  return own;
}

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(["media", "fullscreen", "speaker-selection"].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ["media", "fullscreen"].includes(permission));

  const files = appFiles();
  // net.fetch uses the same connection settings as the browser part of the app.
  const start = (f) => require(f.server).start({ root: f.root, dataDir: app.getPath("userData"), fetch: (u, o) => net.fetch(u, o) });
  const port = await start(files);
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 420, minHeight: 600,
    backgroundColor: "#170f2b", title: "Home Karaoke", autoHideMenuBar: true,
    icon: require("path").join(__dirname, "app", "icon.png"),
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  win.maximize();
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL(`http://localhost:${port}/`);
});

app.on("window-all-closed", () => app.quit());
