// Prints Helix events with the level-meter spam filtered out, FourCC keys decoded.
// Run:  node scripts/watch-events.mjs [ip] [ports]     (dev server must be running)
// Then turn ONE knob in the Stadium app (or on the unit) and watch what prints.
const ip = process.argv[2] || "192.168.0.117";
const ports = process.argv[3] || "2003";
const fourcc = (n) => {
  const c = [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  return c.every((x) => x >= 32 && x < 127) ? String.fromCharCode(...c) : String(n);
};
const norm = (v) => {
  if (Array.isArray(v)) return v.length > 12 ? `[${v.length} values]` : v.map(norm);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [/^\d+$/.test(k) ? fourcc(+k) : k, norm(x)]));
  return v;
};
const res = await fetch(`http://localhost:3000/api/stadium?ip=${ip}&ports=${ports}`);
const dec = new TextDecoder();
let buf = "", last = "";
console.log("listening… turn a knob (meter spam is hidden). Ctrl+C to stop.\n");
for await (const chunk of res.body) {
  buf += dec.decode(chunk, { stream: true });
  let i;
  while ((i = buf.indexOf("\n\n")) >= 0) {
    const line = buf.slice(0, i).replace(/^data: /, "");
    buf = buf.slice(i + 2);
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== "msg") continue;
    const d = e.data;
    // meter frames: a big array of floats under 'vals'
    if (e.topic === "/dspEvent" && d && JSON.stringify(d).length > 600) continue;
    if (e.topic === "/trigger") continue;
    if (e.topic === "/dspEvent" && norm(d)?.id__?.eid_ === 10 && norm(d)?.id__?.mid_ === 796) continue; // idle heartbeat
    const out = `${e.port} ${e.topic} ${d?.tags ? "," + d.tags + " " : ""}${JSON.stringify(norm(d?.args ?? d))}`;
    if (out === last) continue;
    last = out;
    console.log(new Date().toLocaleTimeString(), out.slice(0, 300));
  }
}
