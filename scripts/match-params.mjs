// Derive pid -> parameter-name maps by matching the live edit-buffer preset
// (numeric pids) against the same preset as an .hsp file (named params).
// Usage: node scripts/match-params.mjs [ip]   (read-only; needs dev server on :3000)
import fs from "fs";
import path from "path";

const ip = process.argv[2] || "192.168.0.117";
const idMap = JSON.parse(fs.readFileSync("lib/helix-numeric-id-map.json", "utf8"));
const eb = await (await fetch(`http://localhost:3000/api/stadium/editbuffer?ip=${ip}`)).json();
if (!eb.ok) throw new Error("editbuffer failed: " + JSON.stringify(eb).slice(0, 200));
const sfg = eb.data.sfg_ ?? eb.data;

const dev = []; // {slot, model, params:{pid:value}}
sfg.flow.forEach((fl, fi) => {
  (fl.blks || []).forEach((b, i) => {
    const m = b?.mdls?.[0];
    if (!m) return;
    const model = idMap[String(m.id__)];
    if (!model) return;
    const params = {};
    for (const p of m.parm || []) if (p.pid_ < 100) params[p.pid_] = p.valu;
    dev.push({ flow: fi, i, model, params });
  });
});
console.log(`device blocks with known model: ${dev.length}`);

const dir = "samples";
const out = {};
const report = [];
for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".hsp"))) {
  const buf = fs.readFileSync(path.join(dir, f));
  let j; try { j = JSON.parse(buf.slice(buf.indexOf(0x7b)).toString("utf8")); } catch { continue; }
  const blocks = [];
  for (const fl of j.preset?.flow || []) for (const [k, v] of Object.entries(fl || {})) {
    if (!/^b\d+$/.test(k) || !v?.slot?.[0]) continue;
    const s = v.slot[0];
    const params = {};
    for (const [n, o] of Object.entries(s.params || {})) params[n] = o?.value;
    blocks.push({ model: s.model, params });
  }
  let hits = 0, tried = 0;
  const local = {};
  for (const d of dev) {
    const cand = blocks.filter(b => b.model === d.model);
    for (const c of cand) {
      const names = Object.keys(c.params);
      // exact matching: every numeric device value must appear among names' values
      const pids = Object.keys(d.params);
      if (pids.length === 0) continue;
      tried++;
      const map = {};
      const used = new Set();
      let ok = 0;
      for (const pid of pids) {
        const dv = d.params[pid];
        const matches = names.filter(n => !used.has(n) && (typeof dv === "number" && typeof c.params[n] === "number"
          ? Math.abs(dv - c.params[n]) < 1e-4 : dv === c.params[n]));
        if (matches.length === 1) { map[pid] = matches[0]; used.add(matches[0]); ok++; }
      }
      if (ok >= Math.max(2, Math.floor(pids.length * 0.6))) { hits++; local[d.model] = { map, matched: ok, of: pids.length, names: names.length }; }
    }
  }
  if (hits) report.push({ f, hits, tried, local });
}
report.sort((a, b) => b.hits - a.hits);
for (const r of report.slice(0, 5)) {
  console.log(`\n${r.f}: ${r.hits}/${r.tried} blocks matched`);
  for (const [m, v] of Object.entries(r.local)) console.log(`  ${m}: ${v.matched}/${v.of} pids named (${v.names} names)`, JSON.stringify(v.map));
}
if (!report.length) console.log("\nNo sample .hsp matches the preset currently on the device.");

// ── merge confident results into lib/param-names.json ──
const OUT = "lib/param-names.json";
const store = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
let added = 0;
for (const r of report) for (const [model, v] of Object.entries(r.local)) {
  const cur = store[model] ?? {};
  const map = { ...v.map };
  for (const [pid, name] of Object.entries(map)) if (!cur[pid]) { cur[pid] = name; added++; }
  store[model] = cur;
}
fs.writeFileSync(OUT, JSON.stringify(store, null, 1));
console.log(`\nSaved ${Object.keys(store).length} models (+${added} new pid names) to ${OUT}`);
