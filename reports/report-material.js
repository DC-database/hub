/* Report: Material list CSV (Irwin, for the COO). One family (Civil, Architectural ...) or all, from Material Stock in the
 * invoice app (so it works only when the bot is opened inside the app). Same columns as the Super Admin
 * Download Titles file (can go back through the titles import) + stock at sites, in transit, total.
 */
(function () {
  "use strict";
  IbaReports.add({
    id: "material",
    need: "reports-material",
    inApp: true,
    icon: "ML",
    name: "Material list (CSV)",
    desc: "Material Stock by group: Civil, Architectural ...",
    keywords: ["material", "materials", "material list", "material stock", "stock list", "civil", "architectural", "archi",
      "electrical", "mechanical", "hvac", "hse", "ppe", "equipment", "tools", "consumables", "unclassified"],
    inputs: [{
      key: "fam", label: "a group", ask: "Which group?", hint: "Pick a group below, or type e.g. civil.",
      extract: (text) => { try { return window.parent.ibaReportsBot.familyFrom(text); } catch (e) { return ""; } },
      choices: (h) => h ? h.families().map((f) => ({ label: f.name, value: f.code })).concat([{ label: "All groups", value: "all" }]) : [],
    }],
    async build(x, args) {
      if (!x.host) return { error: "Open the Reports bot from the invoice app for this report." };
      const r = await x.host.materialCsv(args.fam);
      if (r.error) return { error: r.error };
      if (!r.count) return { error: "No materials in that group." };
      return { file: { name: r.name, text: r.csv }, note: r.name + " downloaded (" + r.count + " materials).",
        warn: "Important: each row is one material saved in our main database, linked by its Firebase Key and Product ID. " +
          "Don't change those two columns and don't move cells between rows. If you sort or reorder, select ALL columns " +
          "so every row stays whole. A key that ends up on the wrong row will update the wrong material." };
    },
  });
})();
