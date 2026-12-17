import { NextRequest } from "next/server";
import * as zmq from "zeromq";
import { decode, encode } from "@msgpack/msgpack";
import { encodeIntKeys } from "@/lib/stadium/msgpack-int-keys";
import numericIdMapRaw from "@/lib/helix-numeric-id-map.json";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

const SAMPLES_DIR = join(process.cwd(), "samples");

// Load DSP2 block topology from the matching .hsp file (same logic as resolve-models).
function loadHspDsp2Server(presetName: string): Array<{ slot: number; model: string; type: string }> | null {
  if (!presetName) return null;
  try {
    const files = readdirSync(SAMPLES_DIR).filter(f => f.endsWith(".hsp"));
    const target = presetName.trim().toLowerCase();
    const targetNorm = target.replace(/[_\s-]+/g, "");
    const match = files.find(f => {
      const n = f.replace(/\.hsp$/i, "").toLowerCase();
      const nNorm = n.replace(/[_\s-]+/g, "");
      return n === target || nNorm === targetNorm || targetNorm.startsWith(nNorm);
    });
    if (!match) return null;
    const buf = readFileSync(join(SAMPLES_DIR, match));
    const start = buf.indexOf(0x7b);
    if (start < 0) return null;
    const json = JSON.parse(buf.slice(start).toString("utf8")) as { preset?: { flow?: unknown[] } };
    const flow = json?.preset?.flow;
    if (!Array.isArray(flow) || flow.length < 2 || !flow[1]) return null;
    const blocks: Array<{ slot: number; model: string; type: string }> = [];
    for (const [key, blkObj] of Object.entries(flow[1] as Record<string, unknown>)) {
      if (!key.match(/^b\d+$/) || !blkObj || typeof blkObj !== "object") continue;
      const bk = blkObj as Record<string, unknown>;
      const slots = bk["slot"] as Array<Record<string, unknown>> | undefined;
      if (Array.isArray(slots) && slots.length > 0 && typeof slots[0]?.["model"] === "string") {
        blocks.push({ slot: parseInt(key.slice(1), 10), model: slots[0]["model"] as string, type: (bk["type"] as string) ?? "" });
      }
    }
    return blocks;
  } catch { return null; }
}

// Reverse map: catalogId → first matching numericId
const CATALOG_TO_NUMERIC: Record<string, number> = {};
for (const [numStr, catId] of Object.entries(numericIdMapRaw as Record<string, string>)) {
  if (!(catId in CATALOG_TO_NUMERIC)) CATALOG_TO_NUMERIC[catId] = parseInt(numStr, 10);
}

// FourCC uint32 keys as numeric strings (how @msgpack/msgpack decodes integer map keys)
const K_SFG_  = String(0x7366675F); // "sfg_"
const K_FLOW  = String(0x666c6f77); // "flow"
const K_BLKS  = String(0x626c6b73); // "blks"
const K_MDLS  = String(0x6d646c73); // "mdls"
const K_ID__  = String(0x69645F5F); // "id__"

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function padTo4(len: number) { return Math.ceil(len / 4) * 4; }

function encodeStr(s: string): Buffer {
  const bytes = Buffer.from(s + "\x00", "utf8");
  const padded = Buffer.alloc(padTo4(bytes.length));
  bytes.copy(padded);
  return padded;
}

function encodeOSCi(address: string, reqId: number): Buffer {
  const addrBuf = encodeStr(address);
  const tagBuf  = encodeStr(",i");
  const argBuf  = Buffer.alloc(4); argBuf.writeInt32BE(reqId);
  return Buffer.concat([addrBuf, tagBuf, argBuf]);
}

function encodeOSCii(address: string, reqId: number, arg2: number): Buffer {
  const addrBuf = encodeStr(address);
  const tagBuf  = encodeStr(",ii");
  const a1 = Buffer.alloc(4); a1.writeInt32BE(reqId);
  const a2 = Buffer.alloc(4); a2.writeInt32BE(arg2);
  return Buffer.concat([addrBuf, tagBuf, a1, a2]);
}

function decodeOSC(buf: Buffer): { address: string; typeTags: string; args: unknown[] } | null {
  try {
    let offset = 0;
    function readStr(): string {
      const end = buf.indexOf(0, offset);
      const s = buf.toString("utf8", offset, end);
      offset = padTo4(end + 1);
      return s;
    }
    const address  = readStr();
    const tagStr   = readStr();
    const typeTags = tagStr.startsWith(",") ? tagStr.slice(1) : tagStr;
    const args: unknown[] = [];
    for (const tag of typeTags) {
      if (tag === "i") { args.push(buf.readInt32BE(offset)); offset += 4; }
      else if (tag === "h") {
        const hi = BigInt(buf.readInt32BE(offset));
        const lo = BigInt(buf.readUInt32BE(offset + 4));
        args.push(Number((hi << BigInt(32)) | lo)); offset += 8;
      }
      else if (tag === "f") { args.push(buf.readFloatBE(offset)); offset += 4; }
      else if (tag === "d") { args.push(buf.readDoubleBE(offset)); offset += 8; }
      else if (tag === "s") { args.push(readStr()); }
      else if (tag === "b") {
        const len = buf.readUInt32BE(offset); offset += 4;
        args.push({ _b64: buf.slice(offset, offset + len).toString("base64"), _len: len });
        offset += padTo4(len);
      }
      else if (tag === "T") { args.push(true); }
      else if (tag === "F") { args.push(false); }
      else if (tag === "N") { args.push(null); }
      else { args.push(`<${tag}?>`); }
    }
    return { address, typeTags, args };
  } catch { return null; }
}

async function queryOnce(ip: string, osc: Buffer): Promise<Buffer | null> {
  const sock = new zmq.Dealer();
  await sock.connect(`tcp://${ip}:2002`);
  await new Promise((r) => setTimeout(r, 150));
  try {
    await sock.send(osc);
    for await (const frames of sock) {
      const bufs: Buffer[] = [];
      for (const f of frames) bufs.push(Buffer.from(f));
      return Buffer.concat(bufs);
    }
    return null;
  } finally { try { sock.close(); } catch { /* ok */ } }
}

async function sendOnce(ip: string, osc: Buffer): Promise<void> {
  const sock = new zmq.Dealer();
  await sock.connect(`tcp://${ip}:2002`);
  await new Promise((r) => setTimeout(r, 150));
  try { await sock.send(osc); }
  finally { try { sock.close(); } catch { /* ok */ } }
}

// Build /EditBufferStateSet ,ib [reqId, blob]
function encodeEditBufferSet(reqId: number, blob: Buffer): Buffer {
  const addrBuf = encodeStr("/EditBufferStateSet");
  const tagBuf  = encodeStr(",ib");
  const reqBuf  = Buffer.alloc(4); reqBuf.writeInt32BE(reqId);
  const lenBuf  = Buffer.alloc(4); lenBuf.writeUInt32BE(blob.length);
  const padded  = Buffer.alloc(padTo4(blob.length)); blob.copy(padded);
  return Buffer.concat([addrBuf, tagBuf, reqBuf, lenBuf, padded]);
}

// Convert a normalized 4-char FourCC string key back to its uint32 number.
// Used to re-encode JSON with string keys back into msgpack with integer keys.
function fourCCToInt(s: string): number | null {
  if (s.length !== 4) return null;
  const codes = [...s].map(c => c.charCodeAt(0));
  if (!codes.every(c => c >= 32 && c < 127)) return null;
  return (codes[0] << 24) | (codes[1] << 16) | (codes[2] << 8) | codes[3];
}

// Recursively convert FourCC string keys back to numeric integer keys for msgpack encoding.
function denormalize(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(denormalize);
  if (val !== null && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const n = fourCCToInt(k);
      const key = n !== null ? String(n) : k;
      out[key] = denormalize(v);
    }
    return out;
  }
  return val;
}

// Convert uint32 FourCC key to its 4-char ASCII string if all bytes are printable.
function toFourCC(n: number): string {
  const chars = [(n >>> 24) & 0xFF, (n >>> 16) & 0xFF, (n >>> 8) & 0xFF, n & 0xFF];
  if (chars.every(c => c >= 32 && c < 127)) return chars.map(c => String.fromCharCode(c)).join("");
  return `0x${n.toString(16).padStart(8, "0")}`;
}

// Non-truncating key normalizer — converts integer msgpack keys to FourCC only.
// Used for data extraction (stomps, etc.) where truncation would drop entries.
function normalizeKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(normalizeKeys);
  if (val instanceof Uint8Array || val instanceof Buffer) return null;
  if (val !== null && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const n = Number(k);
      const key = Number.isInteger(n) && n >= 0 && String(n) === k ? toFourCC(n) : k;
      out[key] = normalizeKeys(v);
    }
    return out;
  }
  return val;
}

export interface StompEntry { slot: number; label: string; color: number; }

// Stomp source IDs (same as HSP sources keys).
// Bank A: 0x01010100 – 0x0101010B → display slots 1-12
// Bank B: 0x01010200 – 0x0101020B → display slots 13-24
const STOMP_A_BASE = 0x01010100;
const STOMP_B_BASE = 0x01010200;
const STOMP_BANK_SIZE = 12;

const COLOR_NAMES: Record<string, number> = {
  auto: 0, white: 0, red: 1, orange: 2, yellow: 3, green: 4,
  cyan: 5, blue: 6, violet: 7, pink: 8, aqua: 9, lime: 10, mint: 11,
};

function parseColor(v: unknown): number {
  if (typeof v === "number") return v;
  const s = String(v ?? "").toLowerCase().trim();
  return COLOR_NAMES[s] ?? 0;
}

// Walk the full normalized blob looking for hex-keyed source objects.
// After normalizeKeys, non-printable integer keys become "0x01010100" etc.
function extractStomps(raw: unknown): { stomps: StompEntry[]; sampleSource: Record<string, unknown> | null } {
  const norm = normalizeKeys(raw) as Record<string, unknown>;
  const slotMap = new Map<number, { label: string; color: number }>();
  let sampleSource: Record<string, unknown> | null = null;

  function walk(obj: Record<string, unknown>) {
    for (const [k, v] of Object.entries(obj)) {
      if (k.startsWith("0x")) {
        const n = parseInt(k, 16);
        let slot: number | null = null;
        if (n >= STOMP_A_BASE && n < STOMP_A_BASE + STOMP_BANK_SIZE) {
          slot = (n - STOMP_A_BASE) + 1;       // 1-12
        } else if (n >= STOMP_B_BASE && n < STOMP_B_BASE + STOMP_BANK_SIZE) {
          slot = (n - STOMP_B_BASE) + 1 + 12;  // 13-24
        }
        if (slot !== null && v && typeof v === "object" && !Array.isArray(v)) {
          const src = v as Record<string, unknown>;
          if (!sampleSource) sampleSource = src; // capture first found for diagnosis
          const label = String(
            src["fs_l"] ?? src["labl"] ?? src["name"] ?? src["lbl_"] ?? src["fs_label"] ?? ""
          );
          const color = parseColor(
            src["fs_c"] ?? src["colr"] ?? src["clr_"] ?? src["fs_color"] ?? 0
          );
          slotMap.set(slot, { label, color });
        }
      }
      if (v && typeof v === "object" && !Array.isArray(v)) {
        walk(v as Record<string, unknown>);
      }
    }
  }

  walk(norm);

  // Supplement from pm__ — scan all values in each entry for stomp path strings.
  const pm = norm["pm__"];
  if (Array.isArray(pm)) {
    for (const entry of pm) {
      if (!entry || typeof entry !== "object") continue;
      const allVals = Object.values(entry as Record<string, unknown>);
      const keyStr = allVals.find(
        (v): v is string => typeof v === "string" &&
          /preset\.floorboard\.stomp\.(a|b)\.\d+\.(label|color)/.test(v)
      );
      if (!keyStr) continue;
      const m = keyStr.match(/preset\.floorboard\.stomp\.(a|b)\.(\d+)\.(label|color)/);
      if (!m) continue;
      const slot = parseInt(m[2], 10) + (m[1] === "b" ? 12 : 0);
      const valRaw = allVals.find(v => v !== keyStr);
      const cur = slotMap.get(slot) ?? { label: "", color: 0 };
      if (m[3] === "label" && !cur.label) cur.label = String(valRaw ?? "");
      if (m[3] === "color" && cur.color === 0) cur.color = parseColor(valRaw);
      slotMap.set(slot, cur);
    }
  }

  return {
    stomps: Array.from(slotMap.entries()).map(([slot, v]) => ({ slot, ...v })),
    sampleSource,
  };
}

// Recursively convert integer msgpack keys to FourCC strings.
// Truncates arrays > maxArr and strings > maxStr to keep JSON manageable.
function normalize(val: unknown, depth = 0): unknown {
  if (depth > 12) return "<deep>";
  if (Array.isArray(val)) {
    const slice = val.slice(0, 64).map(v => normalize(v, depth + 1));
    return val.length > 64 ? [...slice, `…+${val.length - 64} more`] : slice;
  }
  if (val instanceof Uint8Array || val instanceof Buffer) {
    return `<bin ${val.length}b: ${Buffer.from(val).slice(0, 16).toString("hex")}…>`;
  }
  if (val !== null && typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const n = Number(k);
      const key = Number.isInteger(n) && n >= 0 && String(n) === k ? toFourCC(n) : k;
      out[key] = normalize(v, depth + 1);
    }
    return out;
  }
  if (typeof val === "string" && val.length > 200) return val.slice(0, 200) + "…";
  return val;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ip = searchParams.get("ip") ?? "192.168.0.117";

  const osc = encodeOSCi("/EditBufferStateGet", 1);

  let replyBuf: Buffer | null;
  try { replyBuf = await queryOnce(ip, osc); }
  catch (err) { return Response.json({ ok: false, error: String(err) }, { status: 500 }); }
  if (!replyBuf) return Response.json({ ok: false, error: "no reply" }, { status: 504 });

  const oscDecoded = decodeOSC(replyBuf);
  if (!oscDecoded) return Response.json({ ok: false, error: "OSC decode failed" }, { status: 500 });

  // typeTags = "ihb":  args[0]=reqId  args[1]=presetCid(h)  args[2]=blob(b)
  const presetCid = oscDecoded.args[1] as number;
  const blobArg   = oscDecoded.args[2] as { _b64?: string; _len?: number } | null | undefined;

  if (!blobArg?._b64 || !blobArg._len) {
    return Response.json({ ok: false, error: "empty blob", presetCid });
  }

  const blobBytes = Buffer.from(blobArg._b64, "base64");

  // Try decoding as msgpack at several offsets.
  for (const off of [0, 4, 8, 12, 16]) {
    if (off >= blobBytes.length) break;
    try {
      const raw = decode(blobBytes.slice(off));
      const normalized = normalize(raw);
      const { stomps, sampleSource } = extractStomps(raw);
      const normFull = normalizeKeys(raw) as Record<string, unknown>;
      const topKeys = Object.keys(normFull);
      return Response.json({
        ok: true,
        presetCid,
        blobLen: blobArg._len,
        msgpackOffset: off,
        prefix: off > 0 ? blobBytes.slice(0, off).toString("hex") : null,
        rawBlob: blobArg._b64,
        stomps,
        stompDebug: { topKeys, stompCount: stomps.length, sampleSource },
        data: normalized,
      });
    } catch { /* try next offset */ }
  }

  // Not msgpack — return raw hex so we can see the format.
  return Response.json({
    ok: false,
    presetCid,
    blobLen: blobArg._len,
    error: "not msgpack at any offset",
    hex64: blobBytes.slice(0, 64).toString("hex"),
    ascii16: blobBytes.slice(0, 16).toString("ascii").replace(/[^\x20-\x7e]/g, "."),
  });
}

// /CreateContent ,iiiib  — creates a new user preset content entry on the device.
// parent=-2 and pos=-1 observed in HX Edit captures (append to current user setlist).
function encodeCreateContent(reqId: number, name: string): Buffer {
  const addrBuf = encodeStr("/CreateContent");
  const tagBuf  = encodeStr(",iiiib");
  const reqBuf  = Buffer.alloc(4); reqBuf.writeInt32BE(reqId);
  const p2Buf   = Buffer.alloc(4); p2Buf.writeInt32BE(-2);   // parentCid = -2
  const p3Buf   = Buffer.alloc(4); p3Buf.writeInt32BE(-1);   // pos = -1 (append)
  const p4Buf   = Buffer.alloc(4); p4Buf.writeInt32BE(2);    // type = 2 (preset)
  const blobData = Buffer.from(encode({ name }));
  const lenBuf   = Buffer.alloc(4); lenBuf.writeUInt32BE(blobData.length);
  const blobPad  = Buffer.alloc(padTo4(blobData.length)); blobData.copy(blobPad);
  return Buffer.concat([addrBuf, tagBuf, reqBuf, p2Buf, p3Buf, p4Buf, lenBuf, blobPad]);
}

// /SavePresetWithCID ,iiii — saves the current edit buffer to the given content CID.
// args 1 and 6 are constants observed in HX Edit captures.
function encodeSavePresetWithCID(reqId: number, cid: number): Buffer {
  const addrBuf = encodeStr("/SavePresetWithCID");
  const tagBuf  = encodeStr(",iiii");
  const reqBuf  = Buffer.alloc(4); reqBuf.writeInt32BE(reqId);
  const cidBuf  = Buffer.alloc(4); cidBuf.writeInt32BE(cid);
  const p3Buf   = Buffer.alloc(4); p3Buf.writeInt32BE(1);
  const p4Buf   = Buffer.alloc(4); p4Buf.writeInt32BE(6);
  return Buffer.concat([addrBuf, tagBuf, reqBuf, cidBuf, p3Buf, p4Buf]);
}

// /SavePresetWithCID ,iiiib — injects a blob directly into a preset slot.
// The device recognises this 5-arg variant (probe confirmed; failure was cid=0).
function encodeSavePresetWithBlob(reqId: number, cid: number, blobData: Buffer): Buffer {
  const addrBuf = encodeStr("/SavePresetWithCID");
  const tagBuf  = encodeStr(",iiiib");
  const r  = Buffer.alloc(4); r.writeInt32BE(reqId);
  const c  = Buffer.alloc(4); c.writeInt32BE(cid);
  const p3 = Buffer.alloc(4); p3.writeInt32BE(1);
  const p4 = Buffer.alloc(4); p4.writeInt32BE(6);
  const lenBuf = Buffer.alloc(4); lenBuf.writeUInt32BE(blobData.length);
  const padded = Buffer.alloc(padTo4(blobData.length)); blobData.copy(padded);
  return Buffer.concat([addrBuf, tagBuf, r, c, p3, p4, lenBuf, padded]);
}


// Patch changed model IDs directly into the raw decoded msgpack object.
// Works on the raw object (numeric string keys, Uint8Array values intact) to avoid
// normalizeKeys nulling out binary fields. Mutates in place.
interface BlockChange { slotIdx: number; dsp: 1 | 2; newCatalogId: string; currentCatalogId?: string; }
type HspBlockRef = { slot: number; model: string; type: string };
interface PatchLog { slotIdx: number; dsp: number; newCatalogId: string; currentCatalogId?: string; newNumId: number | null; oldNumId: number | null; found: boolean; actualSlotIds?: number[]; slotCorrected?: number; correctionNote?: string; }
function patchModelIds(raw: unknown, changes: BlockChange[]): PatchLog[] {
  const log: PatchLog[] = [];
  if (!raw || typeof raw !== "object") return log;
  const sfg = (raw as Record<string, unknown>)[K_SFG_];
  if (!sfg || typeof sfg !== "object") return log;
  const flow = (sfg as Record<string, unknown>)[K_FLOW];
  if (!Array.isArray(flow)) return log;
  for (const { slotIdx, dsp, newCatalogId, currentCatalogId } of changes) {
    const newNumId = CATALOG_TO_NUMERIC[newCatalogId] ?? null;
    const entry: PatchLog = { slotIdx, dsp, newCatalogId, currentCatalogId, newNumId, oldNumId: null, found: false };
    log.push(entry);
    const dspObj = flow[dsp - 1];
    if (!dspObj || typeof dspObj !== "object") continue;
    const blks = (dspObj as Record<string, unknown>)[K_BLKS];
    if (!Array.isArray(blks)) continue;
    // Collect all actual slot IDs present so the caller can see the real indices.
    entry.actualSlotIds = [];
    for (let i = 0; i + 1 < blks.length; i += 2) entry.actualSlotIds.push(Number(blks[i]));
    if (newNumId == null) continue;
    for (let i = 0; i + 1 < blks.length; i += 2) {
      if (Number(blks[i]) === slotIdx) {
        const block = blks[i + 1] as Record<string, unknown>;
        const mdls = block?.[K_MDLS];
        if (Array.isArray(mdls) && mdls.length > 0) {
          entry.oldNumId = (mdls[0] as Record<string, unknown>)[K_ID__] as number ?? null;
          (mdls[0] as Record<string, unknown>)[K_ID__] = newNumId;
          entry.found = true;
        }
        break;
      }
    }
  }
  return log;
}

// ── POST: write edit buffer back to device ───────────────────────────────────
// Body: { ip?, rawBlob?: string (base64 round-trip), data?: unknown (re-encode from normalized JSON),
//         changes?: Array<{slotIdx, dsp, newCatalogId}> (patch specific blocks) }

export async function POST(req: NextRequest) {
  let ip: string, rawBlob: string | undefined, data: unknown | undefined, changes: BlockChange[] | undefined, action: string | undefined, name: string | undefined, hspDsp2: HspBlockRef[] | undefined, clientPresetName: string | undefined;
  try {
    const body = await req.json() as { ip?: string; rawBlob?: string; data?: unknown; changes?: BlockChange[]; action?: string; name?: string; hspDsp2?: HspBlockRef[]; presetName?: string };
    ip               = body.ip         ?? "192.168.0.117";
    rawBlob          = body.rawBlob;
    data             = body.data;
    changes          = body.changes;
    action           = body.action;
    name             = body.name;
    hspDsp2          = body.hspDsp2;
    clientPresetName = body.presetName || undefined;
  } catch {
    return Response.json({ ok: false, error: "bad JSON" }, { status: 400 });
  }

  let blob: Buffer;

  if (rawBlob) {
    // Round-trip: use the raw bytes received from the device unchanged.
    blob = Buffer.from(rawBlob, "base64");
  } else if (data !== undefined) {
    // Re-encode: read current blob to extract magic prefix, then re-pack from normalized JSON.
    const readOsc = encodeOSCi("/EditBufferStateGet", 1);
    let prefix = Buffer.alloc(8);  // default 8-byte zero prefix
    try {
      const replyBuf = await queryOnce(ip, readOsc);
      if (replyBuf) {
        const osc = decodeOSC(replyBuf);
        const bArg = osc?.args[2] as { _b64?: string } | undefined;
        if (bArg?._b64) {
          const bytes = Buffer.from(bArg._b64, "base64");
          for (const off of [8, 4, 12, 16]) {
            try { decode(bytes.slice(off)); prefix = bytes.slice(0, off); break; } catch { /* next */ }
          }
        }
      }
    } catch { /* use zero prefix */ }
    const denorm = denormalize(data);
    const mp = Buffer.from(encodeIntKeys(denorm));
    blob = Buffer.concat([prefix, mp]);
  } else if (changes && changes.length > 0) {
    // Read live blob, patch changed model IDs, overwrite the same preset CID in place.
    const readOsc = encodeOSCi("/EditBufferStateGet", 1);
    let prefix = Buffer.alloc(8);
    let rawDecoded: unknown;
    let presetCid: number | undefined;
    try {
      const replyBuf = await queryOnce(ip, readOsc);
      if (!replyBuf) throw new Error("no reply from device");
      const osc = decodeOSC(replyBuf);
      presetCid = osc?.args[1] as number | undefined;
      const bArg = osc?.args[2] as { _b64?: string } | undefined;
      if (!bArg?._b64) throw new Error("empty blob in reply");
      const bytes = Buffer.from(bArg._b64, "base64");
      for (const off of [0, 4, 8, 12, 16]) {
        try { rawDecoded = decode(bytes.slice(off)); prefix = bytes.slice(0, off); break; } catch { /* next */ }
      }
      if (rawDecoded === undefined) throw new Error("could not decode msgpack at any offset");
    } catch (err) {
      return Response.json({ ok: false, error: `read failed: ${String(err)}` }, { status: 500 });
    }
    if (!presetCid || !Number.isInteger(presetCid) || presetCid <= 0) {
      return Response.json({ ok: false, error: `invalid preset CID from device: ${presetCid}` }, { status: 500 });
    }
    const patchLog = patchModelIds(rawDecoded, changes);

    // Model-based fallback for found=false DSP2 entries.
    // currentCatalogId (client sends original model before edit) is primary; HSP file is secondary.
    const effectiveHspDsp2 = (clientPresetName ? loadHspDsp2Server(clientPresetName) : null) ?? hspDsp2 ?? null;
    {
      const sfg  = (rawDecoded as Record<string, unknown>)[K_SFG_];
      const flow = (sfg as Record<string, unknown>)?.[K_FLOW];
      const dsp2Blks = Array.isArray(flow) && flow.length >= 2
        ? (flow[1] as Record<string, unknown>)?.[K_BLKS] as unknown[] | undefined
        : undefined;
      if (Array.isArray(dsp2Blks)) {
        for (const entry of patchLog) {
          if (entry.found || entry.dsp !== 2 || entry.newNumId === null) continue;
          const lookupModel = entry.currentCatalogId
            ?? effectiveHspDsp2?.find(hb => hb.slot === entry.slotIdx)?.model;
          if (!lookupModel) { entry.correctionNote = `no model reference for slot ${entry.slotIdx}`; continue; }
          const hspNumId = CATALOG_TO_NUMERIC[lookupModel]
            ?? CATALOG_TO_NUMERIC[lookupModel.replace(/Stereo$/i, "Mono")]
            ?? CATALOG_TO_NUMERIC[lookupModel.replace(/Mono$/i, "Stereo")];
          if (!hspNumId) { entry.correctionNote = `model ${lookupModel} not in catalog`; continue; }
          for (let i = 0; i + 1 < dsp2Blks.length; i += 2) {
            const block = dsp2Blks[i + 1] as Record<string, unknown>;
            const mdls  = block?.[K_MDLS] as Array<Record<string, unknown>> | undefined;
            if (!Array.isArray(mdls) || mdls.length === 0) continue;
            if (Number(mdls[0][K_ID__]) === hspNumId) {
              entry.oldNumId       = hspNumId;
              mdls[0][K_ID__]      = entry.newNumId;
              entry.found          = true;
              entry.slotCorrected  = Number(dsp2Blks[i]);
              entry.correctionNote = `model-match: slot ${entry.slotIdx} → blob slot ${entry.slotCorrected}`;
              break;
            }
          }
          if (!entry.found) entry.correctionNote = `model numId ${hspNumId} not found in blob DSP2`;
        }
      }
    }

    // Collect blob DSP2 model IDs for diagnostics (before re-encoding).
    const blobDsp2ModelIds: number[] = [];
    try {
      const sfgD = (rawDecoded as Record<string, unknown>)[K_SFG_];
      const flowD = (sfgD as Record<string, unknown>)?.[K_FLOW];
      const d2BlksD = Array.isArray(flowD) && flowD.length >= 2
        ? (flowD[1] as Record<string, unknown>)?.[K_BLKS] as unknown[] | undefined : undefined;
      if (Array.isArray(d2BlksD)) {
        for (let i = 0; i + 1 < d2BlksD.length; i += 2) {
          const m = ((d2BlksD[i + 1] as Record<string, unknown>)?.[K_MDLS] as Array<Record<string, unknown>> | undefined)?.[0];
          if (m) blobDsp2ModelIds.push(Number(m[K_ID__]));
        }
      }
    } catch { /* diagnostic only */ }

    blob = Buffer.concat([prefix, Buffer.from(encodeIntKeys(rawDecoded))]);

    // Device rejects blob injection to the active CID (-21). Workaround:
    // 1. Inject patched blob into a temp CID.
    // 2. Load the temp CID (edit buffer = patched preset).
    // 3. Save the edit buffer back to the original presetCid (overwrites Nash Sesh / whoever in place).
    // 4. Load original presetCid so device plays the patched version.

    let tempCid: number;
    try {
      const createOsc = encodeCreateContent(2, "~forge~");
      const createReply = await queryOnce(ip, createOsc);
      if (!createReply) throw new Error("no reply from CreateContent");
      const createStatus = decodeOSC(createReply);
      if (!createStatus) throw new Error("bad CreateContent reply");
      tempCid = createStatus.args[1] as number;
      if (!Number.isInteger(tempCid) || tempCid <= 0) throw new Error(`bad tempCid: ${tempCid}`);
    } catch (err) {
      return Response.json({ ok: false, error: `CreateContent failed: ${String(err)}`, patchLog, blobDsp2ModelIds, clientPresetName }, { status: 500 });
    }

    let blobInjectOk = false;
    let blobInjectReply: unknown = null;
    try {
      const saveWithBlobOsc = encodeSavePresetWithBlob(3, tempCid, blob);
      const replyBuf = await queryOnce(ip, saveWithBlobOsc);
      const dec = replyBuf ? decodeOSC(replyBuf) : null;
      blobInjectReply = dec;
      blobInjectOk = dec?.address !== "/error";
    } catch (e) {
      blobInjectReply = String(e);
    }

    if (!blobInjectOk) {
      return Response.json({ ok: false, error: "blob inject to temp CID failed", blobInjectReply, tempCid, patchLog, blobDsp2ModelIds, clientPresetName }, { status: 500 });
    }

    // Load temp — this makes presetCid inactive so we can blob-inject to it.
    try {
      const loadTempOsc = encodeOSCii("/LoadPresetWithCID", 4, tempCid);
      await queryOnce(ip, loadTempOsc);
    } catch { /* best-effort — continue */ }

    // Edit buffer now holds patched preset (loaded from tempCid above).
    // Use 4-arg edit-buffer-save (same form as HX Edit) instead of blob injection.
    // Direct blob injection to the original CID was rejected with -21 even after
    // loading temp; SavePresetWithCID ,iiii saves the current edit buffer, not a blob.
    let saveOrigOk = false;
    let saveOrigReply: unknown = null;
    try {
      const saveOrigOsc = encodeSavePresetWithCID(5, presetCid);
      const saveReply = await queryOnce(ip, saveOrigOsc);
      const dec = saveReply ? decodeOSC(saveReply) : null;
      saveOrigReply = dec;
      saveOrigOk = dec?.address !== "/error";
    } catch (e) {
      saveOrigReply = String(e);
    }

    // Load original preset so the device plays the patched version.
    try {
      const loadOrigOsc = encodeOSCii("/LoadPresetWithCID", 6, presetCid);
      await queryOnce(ip, loadOrigOsc);
    } catch { /* best-effort */ }

    return Response.json({ ok: true, blobBytes: blob.length, presetCid, tempCid, patchLog, blobInjectOk, blobInjectReply, saveOrigOk, saveOrigReply, blobDsp2ModelIds, clientPresetName });
  } else if (action === "saveAsNew") {
    // If there are pending edits, push them to the edit buffer first.
    if (changes && changes.length > 0) {
      const readOsc = encodeOSCi("/EditBufferStateGet", 1);
      let prefix = Buffer.alloc(8);
      let rawDecoded: unknown;
      try {
        const replyBuf = await queryOnce(ip, readOsc);
        if (!replyBuf) throw new Error("no reply from device");
        const osc = decodeOSC(replyBuf);
        const bArg = osc?.args[2] as { _b64?: string } | undefined;
        if (!bArg?._b64) throw new Error("empty blob in reply");
        const bytes = Buffer.from(bArg._b64, "base64");
        for (const off of [0, 4, 8, 12, 16]) {
          try { rawDecoded = decode(bytes.slice(off)); prefix = bytes.slice(0, off); break; } catch { /* next */ }
        }
        if (rawDecoded === undefined) throw new Error("could not decode msgpack");
      } catch (err) {
        return Response.json({ ok: false, error: `read failed: ${String(err)}` }, { status: 500 });
      }
      patchModelIds(rawDecoded, changes);
      const patched = Buffer.concat([prefix, Buffer.from(encodeIntKeys(rawDecoded))]);
      const setOsc = encodeEditBufferSet(1, patched);
      try { await queryOnce(ip, setOsc); } catch { /* best-effort */ }
    }

    // CreateContent → get new CID from status reply.
    let newCid: number;
    try {
      const createOsc = encodeCreateContent(2, name ?? "My Preset");
      const replyBuf = await queryOnce(ip, createOsc);
      if (!replyBuf) throw new Error("no reply from CreateContent");
      const status = decodeOSC(replyBuf);
      if (!status) throw new Error("could not decode CreateContent reply");
      newCid = status.args[1] as number;
      if (!Number.isInteger(newCid) || newCid <= 0) throw new Error(`unexpected CID: ${newCid}`);
    } catch (err) {
      return Response.json({ ok: false, error: `CreateContent failed: ${String(err)}` }, { status: 500 });
    }

    // SavePresetWithCID → persist edit buffer to the new slot.
    try {
      const saveOsc = encodeSavePresetWithCID(3, newCid);
      await sendOnce(ip, saveOsc);
    } catch (err) {
      return Response.json({ ok: false, error: `SavePresetWithCID failed: ${String(err)}` }, { status: 500 });
    }

    return Response.json({ ok: true, newCid, name: name ?? "My Preset" });
  } else {
    return Response.json({ ok: false, error: "provide rawBlob, data, changes, or action=saveAsNew" }, { status: 400 });
  }

  const osc = encodeEditBufferSet(1, blob);
  try {
    // Try with reply first (some commands echo back); fall back to fire-and-forget.
    let reply: ReturnType<typeof decodeOSC> | null = null;
    try {
      const replyBuf = await queryOnce(ip, osc);
      if (replyBuf) reply = decodeOSC(replyBuf);
    } catch {
      await sendOnce(ip, osc);
    }
    return Response.json({ ok: true, bytes: osc.length, blobBytes: blob.length, reply });
  } catch (err) {
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
