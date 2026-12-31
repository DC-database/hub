// Set the app icon and details on the .exe without needing Windows tools.
const fs = require("fs");
const path = require("path");
exports.default = async function (context) {
  const ResEdit = await import("resedit").then((m) => m.default || m);
  const pngToIco = (await import("png-to-ico")).default;
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const ico = await pngToIco([path.join(__dirname, "icon.png")].map((p) => p));
  const data = fs.readFileSync(exe);
  const exeFile = ResEdit.NtExecutable.from(data, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exeFile);
  const iconFile = ResEdit.Data.IconFile.from(ico);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, iconFile.icons.map((i) => i.data));
  const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0];
  vi.setStringValues({ lang: 1033, codepage: 1200 }, { FileDescription: "Home Karaoke", ProductName: "Home Karaoke", CompanyName: "Home Karaoke", InternalName: "Home Karaoke", OriginalFilename: "Home Karaoke.exe" });
  vi.setFileVersion(1, 2, 1, 0, 1033); vi.setProductVersion(1, 2, 1, 0, 1033);
  vi.outputToResourceEntries(res.entries);
  res.outputResource(exeFile);
  fs.writeFileSync(exe, Buffer.from(exeFile.generate()));
};
