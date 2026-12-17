// Builds lib/model-ui.json (param names, display types, pid, min/max/default) and refreshes lib/helix-numeric-id-map.json
// from the Helix Stadium app's own resource files. Run extract-model-db.mjs first.
import fs from "node:fs";
const R = "C:/Program Files (x86)/Line6/Helix Stadium/res/";
const U = JSON.parse(fs.readFileSync(R + "P35ModelUIDefs.json", "utf8"));
const C = JSON.parse(fs.readFileSync(R + "P35Controls.json", "utf8"));
const ranges = JSON.parse(fs.readFileSync("lib/model-ranges.json", "utf8"));
const models = {}, tags = new Set();
for (const [k, v] of Object.entries(U)) {
  models[k] = (v.params ?? []).map((p, i) => {
    const r = ranges[k]?.[p.id];
    if (typeof p.display_tag === "string") tags.add(p.display_tag);
    return { n: p.name, t: p.display_tag, pid: r?.id ?? i + 1, min: typeof r?.min === "number" ? r.min : undefined, max: typeof r?.max === "number" ? r.max : undefined, def: typeof r?.def === "number" ? r.def : undefined, ty: r?.type };
  });
}
const controls = Object.fromEntries([...tags].filter(t => C[t]).map(t => [t, C[t]]));
fs.writeFileSync("lib/model-ui.json", JSON.stringify({ models, controls }));
// numeric id map: the app's file wins
const app = JSON.parse(fs.readFileSync("lib/model-ids-from-app.json", "utf8"));
const old = JSON.parse(fs.readFileSync("lib/helix-numeric-id-map.json", "utf8"));
const merged = { ...old, ...app };
fs.writeFileSync("lib/helix-numeric-id-map.json", JSON.stringify(merged, null, 2));
console.log("models", Object.keys(models).length, "ids", Object.keys(merged).length);
