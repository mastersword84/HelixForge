// Extracts model numeric ids + parameter ranges from the Helix Stadium app's own modeldefs (msgpack).
// usage: node scripts/extract-model-db.mjs [path-to-p35md-*.bin]
import fs from "node:fs";
const file = process.argv[2] ?? "C:/Program Files (x86)/Line6/Helix Stadium/res/modeldefs/p35md-1_5_0_0.bin";
const b = fs.readFileSync(file);
let p = b.indexOf("ldompgsm") + 8;
function rd() {
  const t = b[p++];
  if (t <= 0x7f) return t; if (t >= 0xe0) return t - 256;
  if ((t & 0xf0) === 0x80) return map(t & 15); if ((t & 0xf0) === 0x90) return arr(t & 15); if ((t & 0xe0) === 0xa0) return str(t & 31);
  switch (t) {
    case 0xc0: return null; case 0xc2: return false; case 0xc3: return true;
    case 0xcc: return b[p++]; case 0xcd: { const v = b.readUInt16BE(p); p += 2; return v; } case 0xce: { const v = b.readUInt32BE(p); p += 4; return v; }
    case 0xcf: { const v = Number(b.readBigUInt64BE(p)); p += 8; return v; }
    case 0xd0: return b.readInt8(p++); case 0xd1: { const v = b.readInt16BE(p); p += 2; return v; } case 0xd2: { const v = b.readInt32BE(p); p += 4; return v; }
    case 0xca: { const v = b.readFloatBE(p); p += 4; return v; } case 0xcb: { const v = b.readDoubleBE(p); p += 8; return v; }
    case 0xd9: return str(b[p++]); case 0xda: { const n = b.readUInt16BE(p); p += 2; return str(n); }
    case 0xdc: { const n = b.readUInt16BE(p); p += 2; return arr(n); } case 0xde: { const n = b.readUInt16BE(p); p += 2; return map(n); }
    case 0xc4: { const n = b[p++]; const v = b.slice(p, p + n); p += n; return v; }
    default: throw new Error("msgpack type 0x" + t.toString(16) + " at " + (p - 1));
  }
}
const str = n => { const s = b.slice(p, p + n).toString("utf8"); p += n; return s; };
const arr = n => Array.from({ length: n }, rd);
const map = n => { const o = {}; for (let i = 0; i < n; i++) { const k = rd(); o[k] = rd(); } return o; };
const root = rd();
const out = {};
for (const [name, m] of Object.entries(root)) {
  if (m && typeof m === "object" && typeof m.id === "number") out[name] = { id: m.id, cat: m.category, params: m.params };
}
console.log(Object.keys(root).length, "entries,", Object.keys(out).length, "models with ids");
const ids = {}; for (const [k, v] of Object.entries(out)) ids[v.id] = k;
fs.writeFileSync("lib/model-ids-from-app.json", JSON.stringify(ids));
console.log("sample", out.Agoura_AmpEssexTB30CC && { id: out.Agoura_AmpEssexTB30CC.id, params: Object.keys(out.Agoura_AmpEssexTB30CC.params ?? {}) });
fs.writeFileSync("lib/model-ranges.json", JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Object.fromEntries(Object.entries(v.params ?? {}).map(([pn, pv]) => [pn, { id: pv.id, min: pv.min, max: pv.max, def: pv.def, type: pv.type }]))]))));
