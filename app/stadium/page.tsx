"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import modelDefsRaw from "@/lib/helix-model-defs.json";
import allModelsRaw from "@/lib/helix-all-models.json";
import paramNames from "@/lib/param-names.json";
import numericIdMap from "@/lib/helix-numeric-id-map.json";
import { BlockInspector, type ParamValue, type PedalInfo, type PedalSource } from "./BlockInspector";
import { SignalChainEditor, type EditableBlock, type EditMap } from "./SignalChainEditor";
import { BlockPickerModal } from "./BlockPickerModal";
import { FootswitchPanel } from "./FootswitchPanel";
import { GlobalSettings } from "./GlobalSettings";
import { TunerPanel } from "./TunerPanel";
import { IoBlocksPanel, ioBlockIcon } from "./IoBlocksPanel";
import { SnapshotEditor } from "./SnapshotEditor";

// ── Helix color palette (matches companion app colour names) ─────────────────
const HELIX_COLORS: Array<{ id: number; name: string; hex: string }> = [
  { id: 0,  name: "White",   hex: "#ffffff" },
  { id: 1,  name: "Red",     hex: "#ff3333" },
  { id: 2,  name: "Orange",  hex: "#ff6b00" },
  { id: 3,  name: "Yellow",  hex: "#ffcc00" },
  { id: 4,  name: "Green",   hex: "#33cc33" },
  { id: 5,  name: "Cyan",    hex: "#00cccc" },
  { id: 6,  name: "Blue",    hex: "#3366ff" },
  { id: 7,  name: "Violet",  hex: "#9933ff" },
  { id: 8,  name: "Pink",    hex: "#ff33cc" },
  { id: 9,  name: "Aqua",    hex: "#00ffcc" },
  { id: 10, name: "Lime",    hex: "#99ff00" },
  { id: 11, name: "Mint",    hex: "#66ffaa" },
];

// ── Block category → color + abbreviation ─────────────────────────────────────
function getBlockCat(label: string): { border: string; bg: string; abbr: string } {
  const l = label.toLowerCase();
  if (l === "input")  return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "IN" };
  if (l === "output") return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "OUT" };
  if (/\bamp\b|twin|deluxe|princeton|plexi|jcm|mesa|marshall|vox|ac\d|fender|friedman|matchless|dumble|rectif/i.test(l))
    return { border: "#e03030", bg: "#200808", abbr: "AMP" };
  if (/\bcab\b/i.test(l))
    return { border: "#8f4f1a", bg: "#180c05", abbr: "CAB" };
  if (/dist|fuzz|drive|overdrive|boost|screamer|rat\b|klon|muff/i.test(l))
    return { border: "var(--forge-dim)", bg: "#180e03", abbr: "DIST" };
  if (/delay|echo|slapback/i.test(l))
    return { border: "#20c070", bg: "#061a0e", abbr: "DLY" };
  if (/reverb|plate|hall|spring|room|cathedral/i.test(l))
    return { border: "#20a0c0", bg: "#061318", abbr: "REV" };
  if (/chorus/i.test(l))
    return { border: "#4060e0", bg: "#08081e", abbr: "CHO" };
  if (/flanger/i.test(l))
    return { border: "#6040c0", bg: "#0e0818", abbr: "FLG" };
  if (/phaser/i.test(l))
    return { border: "#8030b0", bg: "#120814", abbr: "PHS" };
  if (/pitch|octav|whammy|harmony/i.test(l))
    return { border: "#9030c0", bg: "#14081c", abbr: "PCH" };
  if (/wah|filter/i.test(l))
    return { border: "#c0a000", bg: "#181200", abbr: "WAH" };
  if (/compressor|comp\b|dynamics/i.test(l))
    return { border: "#40a040", bg: "#081408", abbr: "CMP" };
  if (/\beq\b/i.test(l))
    return { border: "#4070c0", bg: "#080e18", abbr: "EQ" };
  if (/tremolo|trem\b/i.test(l))
    return { border: "#c040a0", bg: "#180810", abbr: "TRM" };
  if (/volume|vol\b/i.test(l))
    return { border: "var(--forge-muted)", bg: "#0c0c16", abbr: "VOL" };
  if (/looper/i.test(l))
    return { border: "#00b060", bg: "#001a0c", abbr: "LP" };
  return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "FX" };
}

// ── Catalog model helpers ─────────────────────────────────────────────────────
interface CatalogModel { id: string; name: string; abbr: string; cat: string; border: string; bg: string; img: string | null; }

const MODEL_DEFS = modelDefsRaw as Record<string, { name: string; short: string; cls: string; img: string | null }>;

// Official cat abbreviation → getBlockCat hint
const CAT_HINT: Record<string, string> = {
  AMP: 'amp', PRE: 'amp', CAB: 'cab', DIST: 'dist', DLY: 'delay',
  REV: 'reverb', MOD: 'chorus', DYN: 'compressor', EQ: 'eq',
  PCH: 'pitch', WAH: 'wah', VOL: 'volume', LP: 'looper',
  FXL: 'fx loop', IN: 'input', OUT: 'output', SPL: 'fx', MRG: 'fx',
};

function lookupDef(id: string) {
  return MODEL_DEFS[id]
    ?? MODEL_DEFS[id.replace(/Stereo$/, 'Mono')]
    ?? MODEL_DEFS[id.replace(/Mono$/, 'Stereo')]
    ?? null;
}

function modelDisplayName(id: string): string {
  const d = lookupDef(id);
  if (d) return d.name;
  let s = id.replace(/^(HD2_|Agoura_|VIC_|HX2_|P35_|EPIC_)/, '');
  s = s.replace(/(Mono|Stereo)$/, '');
  const strips = ['CabMicIr','Cab','AmpCab','Amp','Dist','Delay','DL4','Reverb','Chorus','Phaser','Flanger','Pitch','VolPan','Vol','Dyn','EQ','Eq','Gate','Wah','Filter'];
  for (const p of strips) { if (s.startsWith(p)) { s = s.slice(p.length); break; } }
  return s.replace(/([A-Z][a-z]+)/g,' $1').replace(/([A-Z]+)(?=[A-Z][a-z])/g,' $1').replace(/([a-z])(\d)/g,'$1 $2').replace(/(\d)([A-Z])/g,'$1 $2').trim() || id;
}

const LED_BY_CAT: Record<string, string> = { Amp: "#f04848", Preamp: "#f04848", Cab: "#e8559a", Distortion: "#ff8a1f", Delay: "#2fd47a", Reverb: "#f0703a", Modulation: "#2aa8ff", Dynamics: "#e8d03a", EQ: "#e8d03a", "Pitch/Synth": "#a064ff", "Wah/Filter": "#a064ff", "Volume/Pan": "#2ad8d0" };
const ledColorOf = (model: string): string => LED_BY_CAT[ALL_MODELS.find(m => m.id === model)?.cat ?? ""] ?? "#9aa0ac";

const ALL_MODELS: CatalogModel[] = (allModelsRaw as Array<{ id: string; name: string; short: string; cat: string; abbr: string; img: string | null }>)
  .map(m => {
    const hint = CAT_HINT[m.abbr] ?? m.name;
    const info = getBlockCat(hint);
    // For AMP/PRE use the abbr override so they stay distinct
    const abbr = m.abbr;
    return { id: m.id, name: m.name, abbr, cat: m.cat, border: info.border, bg: info.bg, img: m.img };
  });

// ── Visual Pedalboard component ──────────────────────────────────────────────
interface StompSlot {
  slot: number;
  label: string;
  color: number;
  model?: string;       // catalog key e.g. "HD2_DistScream808Mono"
  midiEnabled?: boolean;
  midiCC?: number;      // 0-127
  midiCh?: number;      // 1-16
  midiMin?: number;     // 0-127
  midiMax?: number;     // 0-127
}
interface BlockInfo { slot: number; model: string; name: string; type: string; }
interface PedalboardProps {
  stomps: StompSlot[];
  ip: string;
  devicePresetName: string;
  stompMap: { bankA: BlockInfo[]; bankB: BlockInfo[] } | null;
  onStompsChange: (stomps: StompSlot[]) => void;
}

function Pedalboard({ stomps, ip, devicePresetName, stompMap, onStompsChange }: PedalboardProps) {
  const [pickerSlot, setPickerSlot] = useState<number | null>(null);
  const [pickerTab, setPickerTab] = useState<'block'|'midi'|'label'>('block');
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCat, setPickerCat] = useState('ALL');
  const [draft, setDraft] = useState<StompSlot | null>(null);
  const [pushing, setPushing] = useState(false);
  const [pushStatus, setPushStatus] = useState("");
  const [captureMode, setCaptureMode] = useState(false);
  const [captureName, setCaptureName] = useState("");
  const [captureDesc, setCaptureDesc] = useState("");
  const [captureStatus, setCaptureStatus] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [stompBank, setStompBank] = useState<'a'|'b'>('a');

  // stomp.a.1-12 → slots 1-12 (11+12 are fixed buttons, shown as static UI)
  // stomp.b.1-12 → slots 13-24 (bankOffset=12 avoids collision)
  const maxSlot = Math.max(24, ...stomps.map(s => s.slot));
  const slots: StompSlot[] = Array.from({ length: maxSlot + 1 }, (_, i) => {
    const found = stomps.find(s => s.slot === i);
    return found ?? { slot: i, label: "", color: 0 };
  });

  function openPicker(slot: number) {
    setDraft({ ...slots[slot] });
    setPickerTab('block');
    setPickerSearch('');
    setPickerCat('ALL');
    setPickerSlot(slot);
  }

  function applyPicker() {
    if (pickerSlot == null || !draft) return;
    const updated = slots.map(s => s.slot === pickerSlot ? { ...draft } : s)
      .filter(s => s.label || s.model || stomps.some(o => o.slot === s.slot));
    onStompsChange(updated);
    setPickerSlot(null);
  }

  async function pushToDevice() {
    setPushing(true);
    setPushStatus("Pushing…");
    try {
      const res = await fetch("/api/stadium/forge-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ip,
          basePresetName: "",
          stomps: slots.filter(s => s.label),
          skipLoad: true,
        }),
      });
      const j = await res.json() as { ok: boolean; blobBytes?: number; error?: string };
      setPushStatus(j.ok ? `Pushed ${j.blobBytes}b` : `ERR: ${j.error}`);
    } catch (e) { setPushStatus(`ERR: ${String(e)}`); }
    finally { setPushing(false); }
  }

  async function doCapture() {
    if (!captureName.trim()) return;
    setCapturing(true);
    setCaptureStatus("Reading device…");
    try {
      const res = await fetch("/api/stadium/capture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, presetName: captureName.trim(), description: captureDesc.trim() }),
      });
      const j = await res.json() as {
        ok: boolean; id?: string; error?: string;
        snapshotCount?: number; stompCount?: number; blobBytes?: number; chainBlocks?: number;
      };
      if (j.ok) {
        setCaptureStatus(`Saved — ${j.blobBytes}b · ${j.chainBlocks} blocks · ${j.snapshotCount} snaps`);
        setCaptureMode(false);
      } else {
        setCaptureStatus(`ERR: ${j.error}`);
      }
    } catch (e) { setCaptureStatus(`ERR: ${String(e)}`); }
    finally { setCapturing(false); }
  }

  // STOMP A: stomp.a.1-10 → slots 1-10  (11/12 are fixed, rendered as static UI)
  // STOMP B: stomp.b.1-12 → slots 13-24 (bankOffset=12)
  const off = stompBank === 'a' ? 0 : 12;
  const row1 = slots.filter(s => s.slot >= 1+off  && s.slot <= 5+off);
  const row2 = slots.filter(s => s.slot >= 6+off  && s.slot <= 10+off);

  // blockForSlot: given a physical stomp slot number, return the signal-chain block it controls.
  // Bank A: slot 1-10 → stompMap.bankA[0..9]; Bank B: slot 13-22 → stompMap.bankB[0..9]
  const blockForSlot = (stompSlot: number): BlockInfo | undefined => {
    if (!stompMap) return undefined;
    if (stompSlot >= 1 && stompSlot <= 10)   return stompMap.bankA[stompSlot - 1];
    if (stompSlot >= 13 && stompSlot <= 22)  return stompMap.bankB[stompSlot - 13];
    return undefined;
  };

  return (
    <div
      className="flex flex-col gap-4 px-4 py-4 rounded-xl"
      style={{ background: "var(--forge-black)", border: "1px solid var(--forge-iron)" }}
    >
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="text-xs font-mono tracking-widest" style={{ color: "var(--forge-muted)" }}>STOMP SWITCHES</span>
        {/* A / B bank toggle */}
        <div className="flex rounded overflow-hidden" style={{ border: "1px solid var(--forge-metal)" }}>
          {(['a','b'] as const).map(bank => (
            <button
              key={bank}
              onClick={() => setStompBank(bank)}
              className="px-3 py-0.5 text-xs font-mono font-bold tracking-widest"
              style={stompBank === bank
                ? { background: "color-mix(in srgb, var(--forge-ember) 25%, transparent)", color: "var(--forge-ember)" }
                : { background: "transparent", color: "rgba(255,255,255,0.25)" }}
            >
              {bank.toUpperCase()}
            </button>
          ))}
        </div>
        <button
          onClick={pushToDevice}
          disabled={pushing}
          className="ml-auto px-3 py-1 text-xs font-mono rounded"
          style={{ background: "color-mix(in srgb, var(--forge-ember) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 40%, transparent)", color: "var(--forge-ember)", opacity: pushing ? 0.5 : 1 }}
        >
          {pushing ? "…" : "WRITE TO DEVICE"}
        </button>
        <button
          onClick={() => {
            setCaptureName(devicePresetName || "Captured Preset");
            setCaptureDesc("");
            setCaptureStatus("");
            setCaptureMode(c => !c);
          }}
          className="px-3 py-1 text-xs font-mono rounded"
          style={{
            background: captureMode ? "rgba(74,222,128,0.18)" : "rgba(74,222,128,0.08)",
            border: `1px solid ${captureMode ? "rgba(74,222,128,0.6)" : "rgba(74,222,128,0.3)"}`,
            color: "#4ade80",
          }}
        >
          {captureMode ? "▾ CAPTURE" : "↓ CAPTURE TO LIBRARY"}
        </button>
      </div>

      {/* Capture form */}
      {captureMode && (
        <div
          className="flex flex-col gap-2 p-3 rounded"
          style={{ background: "rgba(74,222,128,0.05)", border: "1px solid rgba(74,222,128,0.2)" }}
        >
          <span className="text-xs font-mono tracking-widest" style={{ color: "#4ade80", opacity: 0.7 }}>CAPTURE CURRENT PRESET TO LIBRARY</span>
          <input
            value={captureName}
            onChange={e => setCaptureName(e.target.value)}
            placeholder="Preset name"
            className="px-2 py-1 text-sm font-mono rounded"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", color: "white" }}
            autoFocus
            onKeyDown={e => { if (e.key === "Enter") doCapture(); if (e.key === "Escape") setCaptureMode(false); }}
          />
          <input
            value={captureDesc}
            onChange={e => setCaptureDesc(e.target.value)}
            placeholder="Description (optional)"
            className="px-2 py-1 text-sm font-mono rounded"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.2)", color: "white" }}
            onKeyDown={e => { if (e.key === "Enter") doCapture(); if (e.key === "Escape") setCaptureMode(false); }}
          />
          <div className="flex items-center gap-2">
            <button
              onClick={doCapture}
              disabled={capturing || !captureName.trim()}
              className="px-3 py-1 text-xs font-mono rounded font-bold"
              style={{ background: "#4ade80", color: "#000", opacity: capturing || !captureName.trim() ? 0.5 : 1 }}
            >
              {capturing ? "Saving…" : "SAVE TO LIBRARY"}
            </button>
            <button
              onClick={() => setCaptureMode(false)}
              className="px-3 py-1 text-xs font-mono rounded opacity-40"
              style={{ border: "1px solid rgba(255,255,255,0.2)" }}
            >
              CANCEL
            </button>
            {captureStatus && (
              <span className="text-xs font-mono ml-1" style={{ color: captureStatus.startsWith("ERR") ? "#f87171" : "#4ade80" }}>
                {captureStatus}
              </span>
            )}
          </div>
        </div>
      )}

      {pushStatus && (
        <div className="text-xs font-mono">
          <span style={{ color: pushStatus.startsWith("ERR") ? "#f87171" : "#4ade80" }}>{pushStatus}</span>
        </div>
      )}

      {/* Active bank — 2 rows of 5 + fixed buttons */}
      <div className="flex flex-col gap-2">
        {/* Top row + TAP/STOMP/PRESET */}
        <div className="flex gap-2">
          <div className="grid gap-2 flex-1" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
            {row2.map((s) => <StompButton key={s.slot} slot={s} block={blockForSlot(s.slot)} onEdit={openPicker} />)}
          </div>
          <div className="flex flex-col items-center rounded justify-between" style={{
            minHeight: 96, minWidth: 80, padding: "8px 4px 7px", gap: 5,
            background: "linear-gradient(180deg, var(--forge-steel) 0%, var(--forge-black) 100%)",
            border: "1px solid #3a2a1a", boxShadow: "0 0 14px color-mix(in srgb, var(--forge-ember) 8%, transparent), inset 0 1px 0 rgba(255,255,255,0.03)",
            flexShrink: 0,
          }}>
            <div style={{ width: 30, height: 30, borderRadius: 7, background: "radial-gradient(135deg, #1e1410, #0e0a06)", border: "1.5px solid color-mix(in srgb, var(--forge-ember) 33%, transparent)", boxShadow: "0 0 8px color-mix(in srgb, var(--forge-ember) 25%, transparent)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 9, fontFamily: "monospace", fontWeight: 700, color: "var(--forge-ember)" }}>⬡</span>
            </div>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--forge-ember)", boxShadow: "0 0 7px 2px color-mix(in srgb, var(--forge-ember) 50%, transparent)" }} />
            <span style={{ fontSize: 6.5, fontFamily: "monospace", letterSpacing: "0.04em", color: "color-mix(in srgb, var(--forge-ember) 70%, transparent)", textAlign: "center", lineHeight: 1.3 }}>TAP<br/>STOMP<br/>PRESET</span>
          </div>
        </div>
        {/* Bottom row + TUNER */}
        <div className="flex gap-2">
          <div className="grid gap-2 flex-1" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
            {row1.map((s) => <StompButton key={s.slot} slot={s} block={blockForSlot(s.slot)} onEdit={openPicker} />)}
          </div>
          <div className="flex flex-col items-center rounded justify-between" style={{
            minHeight: 96, minWidth: 80, padding: "8px 4px 7px", gap: 5,
            background: "linear-gradient(180deg, var(--forge-steel) 0%, var(--forge-black) 100%)",
            border: "1px solid #1a2a3a", boxShadow: "0 0 14px rgba(0,200,255,0.06), inset 0 1px 0 rgba(255,255,255,0.03)",
            flexShrink: 0,
          }}>
            <div style={{ width: 30, height: 30, borderRadius: 7, background: "radial-gradient(135deg, #0e141e, #060a0e)", border: "1.5px solid #00ccff44", boxShadow: "0 0 8px rgba(0,200,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 10, fontFamily: "monospace", fontWeight: 700, color: "#00ccff" }}>𝄞</span>
            </div>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#00ccff", boxShadow: "0 0 7px 2px rgba(0,200,255,0.4)" }} />
            <span style={{ fontSize: 7.5, fontFamily: "monospace", letterSpacing: "0.05em", color: "rgba(0,200,255,0.7)", textAlign: "center", lineHeight: 1.2 }}>TUNER</span>
          </div>
        </div>
      </div>

      {/* Stomp Picker */}
      {pickerSlot != null && draft && (() => {
        const cats = ['ALL','AMP','PRE','CAB','DIST','DLY','REV','MOD','DYN','EQ','PCH','WAH','VOL','LP','FXL'];
        const filtered = ALL_MODELS.filter(m => {
          const catOk = pickerCat === 'ALL' || m.abbr === pickerCat;
          const searchOk = !pickerSearch || m.name.toLowerCase().includes(pickerSearch.toLowerCase()) || m.id.toLowerCase().includes(pickerSearch.toLowerCase());
          // Hide input/output/split/merge from picker by default unless searched
          const notInternal = pickerSearch || !['IN','OUT','SPL','MRG'].includes(m.abbr);
          return catOk && searchOk && notInternal;
        });
        return (
          <div
            className="flex flex-col rounded-xl overflow-hidden"
            style={{ background: "var(--forge-black)", border: "1px solid color-mix(in srgb, var(--forge-ember) 33%, transparent)", boxShadow: "0 0 24px color-mix(in srgb, var(--forge-ember) 12%, transparent)" }}
          >
            {/* Picker header */}
            <div className="flex items-center gap-2 px-3 py-2 border-b" style={{ borderColor: "var(--forge-steel)", background: "var(--forge-black)" }}>
              <span className="text-xs font-mono tracking-widest" style={{ color: "var(--forge-ember)" }}>
                {pickerSlot != null && pickerSlot <= 12
                  ? `STOMP A · ${pickerSlot}`
                  : pickerSlot != null
                  ? `STOMP B · ${pickerSlot - 12}`
                  : ""} ASSIGN
              </span>
              <div className="flex gap-1 ml-2">
                {(['block','midi','label'] as const).map(t => (
                  <button key={t} onClick={() => setPickerTab(t)}
                    className="px-2 py-0.5 text-xs font-mono rounded tracking-widest"
                    style={pickerTab === t
                      ? { background: "color-mix(in srgb, var(--forge-ember) 25%, transparent)", border: "1px solid var(--forge-ember)", color: "var(--forge-ember)" }
                      : { background: "transparent", border: "1px solid var(--forge-metal)", color: "rgba(255,255,255,0.35)" }}
                  >
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
              <button onClick={() => setPickerSlot(null)} className="ml-auto text-xs font-mono opacity-30 hover:opacity-70">✕</button>
            </div>

            {/* BLOCK tab */}
            {pickerTab === 'block' && (
              <div className="flex flex-col gap-2 p-3">
                {/* Category chips */}
                <div className="flex flex-wrap gap-1">
                  {cats.map(c => (
                    <button key={c} onClick={() => setPickerCat(c)}
                      className="px-2 py-0.5 text-xs font-mono rounded"
                      style={pickerCat === c
                        ? { background: "color-mix(in srgb, var(--forge-ember) 25%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 33%, transparent)", color: "var(--forge-ember)" }
                        : { background: "rgba(255,255,255,0.04)", border: "1px solid var(--forge-iron)", color: "rgba(255,255,255,0.35)" }}
                    >{c}</button>
                  ))}
                  {draft.model && (
                    <button onClick={() => setDraft({ ...draft, model: undefined })}
                      className="px-2 py-0.5 text-xs font-mono rounded ml-2"
                      style={{ background: "rgba(248,113,113,0.1)", border: "1px solid rgba(248,113,113,0.3)", color: "#f87171" }}
                    >CLEAR</button>
                  )}
                </div>
                {/* Search */}
                <input
                  value={pickerSearch}
                  onChange={e => setPickerSearch(e.target.value)}
                  placeholder="Search models…"
                  autoFocus
                  className="px-2 py-1 text-xs font-mono rounded"
                  style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", color: "white" }}
                />
                {/* Model grid */}
                <div className="overflow-y-auto" style={{ maxHeight: 520 }}>
                  <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))" }}>
                    {filtered.map(m => {
                      const isSelected = draft.model === m.id;
                      return (
                        <button
                          key={m.id}
                          onClick={() => setDraft({ ...draft, model: m.id, label: draft.label || m.name.slice(0, 10) })}
                          className="flex flex-col items-center rounded transition-all"
                          style={{
                            width: 140, height: 140, borderRadius: 22,
                            background: isSelected ? m.bg : "rgba(255,255,255,0.02)",
                            border: `2px solid ${isSelected ? m.border : "var(--forge-iron)"}`,
                            boxShadow: isSelected
                              ? `0 0 28px ${m.border}66, inset 0 0 36px ${m.border}0c`
                              : "none",
                            display: "flex", flexDirection: "column",
                            alignItems: "center", justifyContent: "center", gap: 6,
                            padding: "10px 8px 12px",
                          }}
                          title={m.id}
                        >
                          <div style={{
                            width: 116, height: 116, borderRadius: 18,
                            background: m.img ? "var(--forge-black)" : m.bg,
                            border: `2px solid ${isSelected ? m.border : m.border + "55"}`,
                            display: "flex", alignItems: "center", justifyContent: "center",
                            overflow: "hidden", flexShrink: 0,
                          }}>
                            {m.img
                              ? <img src={`/helix-icons/${m.img}`} alt={m.name} style={{ width: 100, height: 100, objectFit: "contain" }} />
                              : <span style={{ fontSize: 18, fontFamily: "monospace", fontWeight: "bold", color: m.border }}>{m.abbr}</span>
                            }
                          </div>
                          <span style={{
                            fontSize: 11, fontWeight: 600, fontFamily: "monospace", textAlign: "center",
                            color: isSelected ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.5)",
                            lineHeight: 1.2, maxWidth: 130, overflow: "hidden",
                            textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block",
                          }}>
                            {m.name || m.id}
                          </span>
                        </button>
                      );
                    })}
                    {filtered.length === 0 && (
                      <div className="col-span-full text-xs font-mono opacity-30 py-4 text-center">no matches</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* MIDI tab */}
            {pickerTab === 'midi' && (
              <div className="flex flex-col gap-3 p-4">
                <label className="flex items-center gap-2 cursor-pointer">
                  <div
                    onClick={() => setDraft({ ...draft, midiEnabled: !draft.midiEnabled })}
                    style={{
                      width: 36, height: 20, borderRadius: 10, transition: "all 0.2s",
                      background: draft.midiEnabled ? "#4ade80" : "var(--forge-metal)",
                      position: "relative", flexShrink: 0, cursor: "pointer",
                    }}
                  >
                    <div style={{
                      position: "absolute", top: 3, left: draft.midiEnabled ? 18 : 3,
                      width: 14, height: 14, borderRadius: "50%", background: "white",
                      transition: "left 0.2s",
                    }} />
                  </div>
                  <span className="text-xs font-mono" style={{ color: draft.midiEnabled ? "#4ade80" : "rgba(255,255,255,0.4)" }}>
                    MIDI CC ENABLED
                  </span>
                </label>
                {draft.midiEnabled && (
                  <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
                    {([
                      ["CC NUMBER", "midiCC", 0, 127],
                      ["CHANNEL", "midiCh", 1, 16],
                      ["VALUE MIN", "midiMin", 0, 127],
                      ["VALUE MAX", "midiMax", 0, 127],
                    ] as [string, keyof StompSlot, number, number][]).map(([lbl, key, mn, mx]) => (
                      <div key={key} className="flex flex-col gap-1">
                        <span className="text-xs font-mono opacity-40">{lbl}</span>
                        <input
                          type="number" min={mn} max={mx}
                          value={(draft[key] as number) ?? (key === 'midiCh' ? 1 : key === 'midiMax' ? 127 : 0)}
                          onChange={e => setDraft({ ...draft, [key]: Math.max(mn, Math.min(mx, Number(e.target.value))) })}
                          className="px-2 py-1 text-sm font-mono rounded w-full"
                          style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.18)", color: "white" }}
                        />
                      </div>
                    ))}
                  </div>
                )}
                <p className="text-xs font-mono opacity-25 leading-relaxed">
                  MIDI CC will be sent when this stomp is toggled via Command Center instant commands.
                </p>
              </div>
            )}

            {/* LABEL tab */}
            {pickerTab === 'label' && (
              <div className="flex flex-col gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-mono opacity-40">DISPLAY LABEL (MAX 10)</span>
                  <input
                    value={draft.label}
                    onChange={e => setDraft({ ...draft, label: e.target.value.slice(0, 10) })}
                    placeholder="e.g. DRIVE"
                    className="px-2 py-1 text-sm font-mono rounded"
                    style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.18)", color: "white" }}
                    autoFocus
                    onKeyDown={e => { if (e.key === "Enter") applyPicker(); if (e.key === "Escape") setPickerSlot(null); }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-mono opacity-40">LED COLOR</span>
                  <div className="flex flex-wrap gap-2">
                    {HELIX_COLORS.map(c => (
                      <button key={c.id} onClick={() => setDraft({ ...draft, color: c.id })} title={c.name}
                        className="rounded-full transition-transform"
                        style={{
                          width: 22, height: 22, background: c.hex,
                          outline: draft.color === c.id ? "2px solid white" : "none",
                          outlineOffset: 2,
                          transform: draft.color === c.id ? "scale(1.25)" : "scale(1)",
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Picker footer */}
            <div className="flex items-center gap-2 px-3 py-2 border-t" style={{ borderColor: "var(--forge-steel)" }}>
              {draft.model && (
                <span className="text-xs font-mono opacity-40 flex-1 truncate">{draft.model}</span>
              )}
              <button onClick={applyPicker}
                className="px-4 py-1.5 text-xs font-mono rounded font-bold ml-auto"
                style={{ background: "var(--forge-ember)", color: "#000" }}
              >APPLY</button>
              <button onClick={() => setPickerSlot(null)}
                className="px-3 py-1.5 text-xs font-mono rounded opacity-40"
                style={{ border: "1px solid rgba(255,255,255,0.2)" }}
              >CANCEL</button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function StompButton({ slot, block, onEdit }: { slot: StompSlot; block?: BlockInfo; onEdit: (n: number) => void }) {
  const helixColor = HELIX_COLORS.find(c => c.id === slot.color) ?? HELIX_COLORS[0];
  const modelInfo = slot.model ? ALL_MODELS.find(m => m.id === slot.model) : null;
  const labelTrimmed = slot.label.trim();
  const hasContent = labelTrimmed.length > 0 || !!slot.model;

  // Derive display from manually-assigned model > auto block > empty
  const blockCat = block ? (() => {
    switch (block.type) {
      case "amp": case "pre": return { border: "#e03030", bg: "#200808", abbr: "AMP" };
      case "cab": return { border: "#8f4f1a", bg: "#180c05", abbr: "CAB" };
      case "dist": return { border: "var(--forge-dim)", bg: "#180e03", abbr: "DIST" };
      case "delay": return { border: "#20c070", bg: "#061a0e", abbr: "DLY" };
      case "reverb": return { border: "#20a0c0", bg: "#061318", abbr: "REV" };
      default: return getBlockCat(block.name);
    }
  })() : null;
  const blockModelInfo = block ? ALL_MODELS.find(m => m.id === block.model || m.id === block.model.replace(/Stereo$/,"Mono") || m.id === block.model.replace(/Mono$/,"Stereo")) : null;

  const accentColor = modelInfo?.border ?? blockCat?.border ?? (hasContent ? helixColor.hex : null);
  const ledColor = accentColor ?? "var(--forge-steel)";
  const borderColor = accentColor ? accentColor + "66" : "var(--forge-iron)";
  const displayName = labelTrimmed || modelInfo?.name || block?.name || "";

  return (
    <button
      onClick={() => onEdit(slot.slot)}
      className="rounded transition-all"
      style={{
        display: "flex", flexDirection: "column", alignItems: "stretch",
        background: "linear-gradient(180deg, var(--forge-steel) 0%, var(--forge-black) 100%)",
        border: `1px solid ${borderColor}`,
        boxShadow: (hasContent || block)
          ? `0 0 14px ${ledColor}18, inset 0 1px 0 rgba(255,255,255,0.04)`
          : "inset 0 1px 0 rgba(255,255,255,0.02)",
        cursor: "pointer",
        minWidth: 0,
      }}
      title={block ? `${block.name} — stomp ${slot.slot}` : `Stomp ${slot.slot} — click to assign`}
    >
      {/* Body: icon + LED stacked */}
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", gap: 5, padding: "10px 6px 8px", flex: 1,
      }}>
        {/* Icon: manual model > auto block icon > knob */}
        {modelInfo ? (
          <div style={{
            width: 34, height: 34, borderRadius: 7,
            background: modelInfo.img ? "transparent" : modelInfo.bg,
            border: `1.5px solid ${modelInfo.border}`,
            boxShadow: `0 0 8px ${modelInfo.border}44`,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0, overflow: "hidden",
          }}>
            {modelInfo.img
              ? <img src={`/helix-icons/${modelInfo.img}`} alt={modelInfo.name} style={{ width: 30, height: 30, objectFit: "contain" }} />
              : <span style={{ fontSize: 8, fontFamily: "monospace", fontWeight: "bold", color: modelInfo.border, letterSpacing: "0.05em" }}>{modelInfo.abbr}</span>
            }
          </div>
        ) : block && blockCat ? (
          <div style={{
            width: 34, height: 34, borderRadius: 7,
            background: blockModelInfo?.img ? "transparent" : blockCat.bg,
            border: `1.5px solid ${blockCat.border}`,
            boxShadow: `0 0 8px ${blockCat.border}55`,
            display: "flex", alignItems: "center", justifyContent: "center",
            flexShrink: 0, overflow: "hidden",
          }}>
            {blockModelInfo?.img
              ? <img src={`/helix-icons/${blockModelInfo.img}`} alt={block.name} style={{ width: 30, height: 30, objectFit: "contain" }} />
              : <span style={{ fontSize: 8, fontFamily: "monospace", fontWeight: "bold", color: blockCat.border, letterSpacing: "0.05em" }}>{blockCat.abbr}</span>
            }
          </div>
        ) : (
          <div style={{
            width: 30, height: 30, borderRadius: "50%",
            background: "radial-gradient(circle at 38% 32%, #2e2e46, #181824)",
            border: "2px solid #26263a",
            boxShadow: "0 3px 7px rgba(0,0,0,0.7)",
            display: "flex", alignItems: "flex-start", justifyContent: "center",
            paddingTop: 5, flexShrink: 0,
          }}>
            <div style={{ width: 2, height: 9, background: "#58587a", borderRadius: 1 }} />
          </div>
        )}
        {/* LED */}
        <div style={{
          width: 7, height: 7, borderRadius: "50%",
          background: (hasContent || block) ? ledColor : "var(--forge-steel)",
          boxShadow: (hasContent || block) ? `0 0 7px 2px ${ledColor}66` : "none",
          transition: "all 0.2s", flexShrink: 0,
        }} />
      </div>

      {/* Label strip — always visible at the bottom */}
      <div style={{
        background: (hasContent || block) ? ledColor + "22" : "rgba(0,0,0,0.3)",
        borderTop: `1px solid ${(hasContent || block) ? ledColor + "55" : "rgba(255,255,255,0.08)"}`,
        padding: "6px 6px 6px",
        minHeight: 38,
        display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
        flexShrink: 0,
      }}>
        <span style={{
          fontSize: 11, fontFamily: "monospace", fontWeight: 700,
          color: displayName ? "#ffffff" : "rgba(255,255,255,0.3)",
          textAlign: "center", lineHeight: 1.3,
          whiteSpace: "normal", wordBreak: "break-word",
        }}>
          {block?.name || displayName || `FS${slot.slot}`}
        </span>
        {slot.midiEnabled && (
          <span style={{ fontSize: 7, fontFamily: "monospace", color: "#4ade80", opacity: 0.8, letterSpacing: "0.04em" }}>
            CC{slot.midiCC ?? "?"}
          </span>
        )}
      </div>
    </button>
  );
}

// ── Command Center component ─────────────────────────────────────────────────

interface MidiSlot {
  id: number;      // 1-6
  label: string;   // user display name
  channel: number; // 1-16
  cc: number;      // 0-127
  value: number;   // 0-127 (for instant) or min for toggle
  maxVal: number;  // 127 for instant; 0 for off toggle
  type: "cc" | "note" | "pc" | "none";
}

const DEFAULT_MIDI_SLOTS: MidiSlot[] = Array.from({ length: 6 }, (_, i) => ({
  id: i + 1, label: `INSTANT ${i + 1}`, channel: 1, cc: 64 + i,
  value: 127, maxVal: 0, type: "cc" as const,
}));

function CommandCenter({ ip }: { ip: string }) {
  const [slots, setSlots] = useState<MidiSlot[]>(DEFAULT_MIDI_SLOTS);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editSlot, setEditSlot] = useState<MidiSlot | null>(null);
  const [status, setStatus] = useState("");
  const [fetching, setFetching] = useState(false);

  // Read MIDI instant CC values from device property API
  async function fetchMidi() {
    setFetching(true);
    setStatus("Reading…");
    const updates: Partial<Record<number, Partial<MidiSlot>>> = {};
    await Promise.all(DEFAULT_MIDI_SLOTS.map(async (s) => {
      const base = `preset.cmdcenter.inst.${s.id}`;
      try {
        const [rType, rCh, rCc, rVal] = await Promise.all([
          fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(base + ".type")}`).then(r => r.json()),
          fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(base + ".channel")}`).then(r => r.json()),
          fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(base + ".cc")}`).then(r => r.json()),
          fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(base + ".value")}`).then(r => r.json()),
        ]);
        updates[s.id] = {
          type: (rType.value as MidiSlot["type"]) ?? "none",
          channel: Number(rCh.value ?? 1),
          cc: Number(rCc.value ?? 0),
          value: Number(rVal.value ?? 127),
        };
      } catch { /* leave default */ }
    }));
    setSlots(prev => prev.map(s => ({ ...s, ...updates[s.id] })));
    setStatus(Object.keys(updates).length > 0 ? `Loaded ${Object.keys(updates).length} slots` : "No data — try DECODE PRESET first");
    setFetching(false);
  }

  async function writeSlot(s: MidiSlot) {
    setStatus(`Writing INSTANT ${s.id}…`);
    const base = `preset.cmdcenter.inst.${s.id}`;
    try {
      await Promise.all([
        fetch("/api/stadium/property", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ip, path: base + ".channel", value: s.channel }) }),
        fetch("/api/stadium/property", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ip, path: base + ".cc", value: s.cc }) }),
        fetch("/api/stadium/property", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ip, path: base + ".value", value: s.value }) }),
      ]);
      setStatus(`INSTANT ${s.id} written`);
    } catch (e) { setStatus(`ERR: ${String(e)}`); }
  }

  function openEdit(s: MidiSlot) { setEditSlot({ ...s }); setEditingId(s.id); }

  function applyEdit() {
    if (!editSlot) return;
    setSlots(prev => prev.map(s => s.id === editSlot.id ? editSlot : s));
    setEditingId(null);
    writeSlot(editSlot);
  }

  return (
    <div className="flex flex-col rounded-xl" style={{ border: "1px solid #2a2010", background: "#0d0d10" }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-2 border-b" style={{ borderColor: "#1a1808" }}>
        <span className="text-xs font-mono tracking-widest" style={{ color: "#fbbf24" }}>COMMAND CENTER</span>
        <span className="text-xs opacity-30 font-mono">MIDI instant CC</span>
        <div className="ml-auto flex items-center gap-3">
          {status && <span className="text-xs font-mono opacity-60">{status}</span>}
          <button onClick={fetchMidi} disabled={fetching} className="px-3 py-1 text-xs font-mono rounded"
            style={{ background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.35)", color: "#fbbf24", opacity: fetching ? 0.5 : 1 }}>
            {fetching ? "…" : "READ DEVICE"}
          </button>
        </div>
      </div>

      {/* Slot grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-0">
        {slots.map((s, si) => (
          <button key={s.id} onClick={() => openEdit(s)}
            className="flex flex-col items-start gap-0.5 px-3 py-2.5 text-left transition-all"
            style={{
              borderBottom: si < 3 ? "1px solid var(--forge-dark)" : undefined,
              borderRight: si % 3 !== 2 ? "1px solid var(--forge-dark)" : undefined,
            }}
            onMouseEnter={e => (e.currentTarget.style.background = "rgba(251,191,36,0.04)")}
            onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
          >
            <div className="flex items-center gap-2 w-full">
              <span className="text-xs font-mono font-bold" style={{ color: "#fbbf24" }}>#{s.id}</span>
              <span className="text-xs font-mono truncate flex-1" style={{ color: s.type !== "none" ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.2)" }}>
                {s.label}
              </span>
            </div>
            <div className="text-xs font-mono opacity-40">
              {s.type === "none" ? "—" : `Ch${s.channel} · CC${s.cc} · ${s.value}`}
            </div>
          </button>
        ))}
      </div>

      {/* Inline editor */}
      {editingId != null && editSlot && (
        <div className="flex flex-col gap-3 px-4 py-3 border-t" style={{ borderColor: "#1a1808", background: "#0a0a0d" }}>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono" style={{ color: "#fbbf24" }}>INSTANT {editSlot.id}</span>
            <input value={editSlot.label} maxLength={12}
              onChange={e => setEditSlot(p => p && { ...p, label: e.target.value })}
              placeholder="Name"
              className="px-2 py-1 text-xs font-mono rounded flex-1"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", color: "white" }}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs opacity-40 font-mono">CHANNEL</span>
              <input type="number" min={1} max={16} value={editSlot.channel}
                onChange={e => setEditSlot(p => p && { ...p, channel: Math.max(1, Math.min(16, parseInt(e.target.value) || 1)) })}
                className="px-2 py-1 text-xs font-mono rounded"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", color: "white" }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs opacity-40 font-mono">CC #</span>
              <input type="number" min={0} max={127} value={editSlot.cc}
                onChange={e => setEditSlot(p => p && { ...p, cc: Math.max(0, Math.min(127, parseInt(e.target.value) || 0)) })}
                className="px-2 py-1 text-xs font-mono rounded"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", color: "white" }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs opacity-40 font-mono">VALUE</span>
              <input type="number" min={0} max={127} value={editSlot.value}
                onChange={e => setEditSlot(p => p && { ...p, value: Math.max(0, Math.min(127, parseInt(e.target.value) || 0)) })}
                className="px-2 py-1 text-xs font-mono rounded"
                style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", color: "white" }}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={applyEdit} className="px-3 py-1 text-xs font-mono rounded font-bold"
              style={{ background: "#fbbf24", color: "#000" }}>WRITE TO DEVICE</button>
            <button onClick={() => setEditingId(null)} className="px-3 py-1 text-xs font-mono rounded opacity-40"
              style={{ border: "1px solid rgba(255,255,255,0.2)" }}>CANCEL</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Msgpack field names packed as big-endian uint32:
// "id__" = 0x69645F5F, "eid_" = 0x6569645F, "mid_" = 0x6D69645F, "vals" = 0x76616C73
const K_ID   = 1768185695;
const K_EID  = 1701405791;
const K_MID  = 1835623519;
const K_VALS = 1986096243;

// Container CIDs (signed int32)
const CONTAINER_FACTORY  = -1;   // 0xFFFFFFFF
const CONTAINER_USER     = -2;   // 0xFFFFFFFE
const CONTAINER_SETLISTS = -5;   // 0xFFFFFFFB

interface PresetEntry { name: string; cid: number; }

type BrowserTab = "factory" | "user" | "setlists";

type DspRaw = Record<string, unknown>;

interface RawEvent {
  type: "connected" | "msg" | "error";
  ip?: string;
  port?: string;
  topic?: string;
  data?: unknown;
  message?: string;
  ports?: string;
}

interface ParamEntry {
  eid: number;
  mid: number;
  vals: number[];
  ts: number;
}

export default function StadiumPage() {
  const [ip, setIp] = useState("192.168.0.117");
  const [ports, setPorts] = useState("2001,2003");
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [params, setParams] = useState<Map<string, ParamEntry>>(new Map());
  const [log, setLog] = useState<string[]>([]);
  const [msgCount, setMsgCount] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [captured, setCaptured] = useState<RawEvent[]>([]);
  const [sendStatus, setSendStatus] = useState("");
  const [cidInput, setCidInput] = useState("176");
  const [reqIdInput, setReqIdInput] = useState("105");
  const [loadStatus, setLoadStatus] = useState("");
  const [queryAddr, setQueryAddr] = useState("/GetContainerContents");
  const [queryTags, setQueryTags] = useState("i");
  const [queryArgs, setQueryArgs] = useState("1");
  const [queryResult, setQueryResult] = useState<string>("");
  const [queryPending, setQueryPending] = useState(false);
  const [readingBuffer, setReadingBuffer] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [replayFile, setReplayFile] = useState<RawEvent[] | null>(null);
  const [replayName, setReplayName] = useState("");
  const [replayStatus, setReplayStatus] = useState("");
  // preset browser
  const [browserTab, setBrowserTab] = useState<BrowserTab>("setlists");
  const [browserSearch, setBrowserSearch] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [browserPresets, setBrowserPresets] = useState<PresetEntry[]>([]);
  const [browserLoading, setBrowserLoading] = useState(false);
  const [browserError, setBrowserError] = useState("");
  const [browserRaw, setBrowserRaw] = useState<string>("");
  const [activeCid, setActiveCid] = useState<number | null>(null);
  // setlist drill-down nav stack: [{cid, label}]
  const [browserCidStack, setBrowserCidStack] = useState<Array<{cid: number; label: string}>>([]);
  // device status
  const [deviceCid, setDeviceCid] = useState<number | null>(null);
  const [devicePresetName, setDevicePresetName] = useState("");
  const [snapshotIdx, setSnapshotIdx] = useState<number | null>(null);
  const [statusFetching, setStatusFetching] = useState(false);
  // decoded preset
  const [editingSnap, setEditingSnap] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [presetSnaps, setPresetSnaps] = useState<Array<{name: string; si__: number; colr: number}>>([]);
  const [presetSignalChain, setPresetSignalChain] = useState<Array<{slotIdx: number; block: unknown}>>([]);
  const [presetSignalChainB, setPresetSignalChainB] = useState<Array<{slotIdx: number; block: unknown}>>([]);
  const [presetStomps, setPresetStomps] = useState<Array<{slot: number; label: string; color: number}>>([]);
  const [stompDebug, setStompDebug] = useState<{ topKeys: string[]; stompCount: number; sampleSource?: Record<string, unknown> | null } | null>(null);
  const [modelNames, setModelNames] = useState<Record<number, string>>({});
  const [modelCatalogIds, setModelCatalogIds] = useState<Record<number, string>>({});
  // HSP flow[1] topology — used to supplement DSP 2 display (sfg_ omits amps in DSP 2)
  const [hspDsp2, setHspDsp2] = useState<Array<{slot: number; model: string; name: string; type: string; path: number}> | null>(null);
  // Stomp→block mapping derived from HSP auto-assignment
  const [stompMap, setStompMap] = useState<{ bankA: Array<{slot:number;model:string;name:string;type:string}>; bankB: Array<{slot:number;model:string;name:string;type:string}> } | null>(null);
  // ── Editable signal chain ─────────────────────────────────────────────────
  const [dsp1EditMap,  setDsp1EditMap]  = useState<EditMap | null>(null);
  const [dsp2EditMap,  setDsp2EditMap]  = useState<EditMap | null>(null);
  const [origDsp1Map,  setOrigDsp1Map]  = useState<EditMap>(new Map());
  const [origDsp2Map,  setOrigDsp2Map]  = useState<EditMap>(new Map());
  const [chainPickerInfo, setChainPickerInfo] = useState<{ slotId: string; block: EditableBlock } | null>(null);
  const [editBlobB64, setEditBlobB64] = useState<string>("");
  const [pushStatus, setPushStatus] = useState("");
  const [pushingChain, setPushingChain] = useState(false);
  const [chainPushStatus, setChainPushStatus] = useState("");
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [saveAsName, setSaveAsName] = useState("");
  const [savingAsNew, setSavingAsNew] = useState(false);
  const [saveAsStatus, setSaveAsStatus] = useState("");
  // command center
  // pending forge import (from /forge "Send to Stadium")
  const [pendingImport, setPendingImport] = useState<{
    presetName: string; basePresetName: string; libraryPresetId?: string | null;
    snapshots: Array<{name: string}>; chain: string[]; description: string;
  } | null>(null);
  const [importStatus, setImportStatus] = useState("");
  const esRef = useRef<EventSource | null>(null);
  // Live parameter values pushed by the device (pedal / controller movement), keyed flow:slot:pid.
  const [ioSel, setIoSel] = useState<{ flow: number; slot: number } | null>(null);
  const [liveVals, setLiveVals] = useState<Record<string, number | boolean>>({});
  const refreshBypassRef = useRef<() => void>(() => {});
  const saveSeq = useRef(16000);
  const paramsRef = useRef<Map<string, ParamEntry>>(new Map());
  const capturingRef = useRef(false);
  const capturedRef = useRef<RawEvent[]>([]);
  const browserPresetsRef = useRef<PresetEntry[]>([]);

  // Check for pending forge import on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = localStorage.getItem("helixforge_pending_import");
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as {
        presetName: string; basePresetName: string; libraryPresetId?: string | null;
        snapshots: Array<{name: string}>; chain: string[]; description: string;
        timestamp: number;
      };
      // Ignore stale imports (older than 10 minutes)
      if (Date.now() - pending.timestamp > 600_000) {
        localStorage.removeItem("helixforge_pending_import");
        return;
      }
      setPendingImport(pending);
    } catch { localStorage.removeItem("helixforge_pending_import"); }
  }, []);

  const appendLog = useCallback((line: string) => {
    setLog((prev) => [...prev.slice(-199), line]);
  }, []);

  const connect = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }

    setStatus("connecting");
    setStatusMsg(`Connecting to ${ip} ports ${ports}…`);
    setMsgCount(0);
    setParams(new Map());
    paramsRef.current = new Map();

    const url = `/api/stadium?ip=${encodeURIComponent(ip)}&ports=${encodeURIComponent(ports)}`;
    const es = new EventSource(url);
    esRef.current = es;

    es.onmessage = (e) => {
      let evt: RawEvent;
      try {
        evt = JSON.parse(e.data) as RawEvent;
      } catch {
        return;
      }

      if (evt.type === "connected") {
        setStatus("live");
        setStatusMsg(`Live — ${evt.ip} ports ${ports}`);
        appendLog(`[connected :${evt.port}] ${evt.ip}`);
        return;
      }

      if (evt.type === "error") {
        setStatus("error");
        setStatusMsg(evt.message ?? "unknown error");
        appendLog(`[error] ${evt.message}`);
        es.close();
        return;
      }

      if (evt.type === "msg") {
        setMsgCount((n) => n + 1);
        // capture every non-dspEvent message for replay
        if (capturingRef.current && evt.topic !== "/dspEvent") {
          capturedRef.current = [...capturedRef.current, evt];
          setCaptured([...capturedRef.current]);
        }
        const portLabel = evt.port ? `:${evt.port}` : "";

        if (evt.topic === "/activateSnapshot") {
          const a = (evt.data as { args?: unknown[] })?.args;
          const idx = Array.isArray(a) ? a[a.length - 1] : undefined;
          if (typeof idx === "number" && idx >= 0 && idx < 8) {
            setSnapshotIdx(idx);
            setTimeout(() => refreshBypassRef.current(), 450);
          }
        }

        if (evt.topic === "/setBatchedParamVals" || evt.topic === "/setParamValue") {
          const dd = evt.data as { paramUpdates?: Array<{ flow: number; slot: number; pid: number; value: number | boolean }>; args?: unknown[] };
          let ups = dd.paramUpdates;
          if (!ups && Array.isArray(dd.args) && dd.args.length >= 7) {
            const a = dd.args;
            ups = [{ flow: Number(a[2]), slot: Number(a[3]), pid: Number(a[5]), value: a[6] as number | boolean }];
          }
          if (ups && ups.length) {
            const u = ups;
            setLiveVals(prev => { const n = { ...prev }; for (const x of u) n[`${x.flow}:${x.slot}:${x.pid}`] = x.value; return n; });
          }
        }

        if (evt.topic === "/dspEvent") {
          const d = evt.data as DspRaw;
          const idObj = d[K_ID] as DspRaw | undefined;
          const vals = d[K_VALS];

          if (idObj && Array.isArray(vals)) {
            const eid = idObj[K_EID] as number;
            const mid = idObj[K_MID] as number;
            const key = `${eid}:${mid}`;
            const entry: ParamEntry = { eid, mid, vals: vals as number[], ts: Date.now() };
            paramsRef.current = new Map(paramsRef.current).set(key, entry);
            setParams(new Map(paramsRef.current));
          } else {
            appendLog(`[/dspEvent${portLabel}] ${JSON.stringify(evt.data).slice(0, 120)}`);
          }
        } else {
          // Compact log: replace _b64 blobs with <b64 Nb> and _msgpack with decoded preview
          const compact = JSON.stringify(evt.data, (_, v) => {
            if (v && typeof v === "object" && "_b64" in v) return `<b64 ${(v as {_len:number})._len}b>`;
            if (v && typeof v === "object" && "_magic" in v) return `<${(v as {_magic:string})._magic}:${JSON.stringify((v as {_msgpack:unknown})._msgpack).slice(0,80)}>`;
            if (v && typeof v === "object" && "_msgpack" in v) return `<mp:${JSON.stringify((v as {_msgpack:unknown})._msgpack).slice(0,60)}>`;
            return v;
          }).slice(0, 200);
          appendLog(`[${evt.topic}${portLabel}] ${compact}`);
        }
      }
    };

    es.onerror = () => {
      if (status !== "error") {
        setStatus("error");
        setStatusMsg("EventSource disconnected");
      }
      es.close();
    };
  }, [ip, ports, appendLog, status]);

  const disconnect = useCallback(() => {
    esRef.current?.close();
    esRef.current = null;
    setStatus("idle");
    setStatusMsg("");
  }, []);

  const toggleCapture = useCallback(() => {
    if (capturingRef.current) {
      capturingRef.current = false;
      setCapturing(false);
    } else {
      capturedRef.current = [];
      setCaptured([]);
      capturingRef.current = true;
      setCapturing(true);
    }
  }, []);

  const downloadCapture = useCallback(() => {
    const blob = new Blob([JSON.stringify(capturedRef.current, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `stadium-capture-${Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
  }, []);

  const loadPresetByCid = useCallback(async (cid: number, reqId: number) => {
    setLoadStatus("sending…");
    try {
      const res = await fetch("/api/stadium/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address: "/LoadPresetWithCID", typeTags: "ii", args: [reqId, cid] }),
      });
      const j = await res.json() as { ok: boolean; bytes?: number; error?: string };
      setLoadStatus(j.ok ? `sent ${j.bytes}b — watch event log` : `error: ${j.error}`);
    } catch (e) {
      setLoadStatus(`fetch error: ${String(e)}`);
    }
    setTimeout(() => setLoadStatus(""), 5000);
  }, [ip]);

  // ── Build editable maps whenever signal chain + model IDs are resolved ───────

  useEffect(() => {
    const hasChain = presetSignalChain.length > 0 || presetSignalChainB.length > 0;
    const hasIds   = Object.keys(modelCatalogIds).length > 0;
    if (!hasChain && !hspDsp2) { setDsp1EditMap(null); setDsp2EditMap(null); return; }

    const d1 = new Map<number, EditableBlock>();
    // presetSignalChainB = DSP2 device data (flowArr[1]), not DSP1 path B.
    // flowArr[0] already contains all DSP1 blocks (path A slots 0-13 + path B slots 14-27).
    const allDsp1 = [...presetSignalChain];

    for (const { slotIdx, block } of allDsp1) {
      const b = block as Record<string, unknown>;
      const mdls  = b["mdls"] as Array<Record<string, unknown>> | undefined;
      const modelId = Array.isArray(mdls) && mdls.length > 0 ? (mdls[0]["id__"] as number) : null;
      const catalogId = (modelId != null && hasIds) ? modelCatalogIds[modelId] : undefined;
      // Skip "None" placeholder slots (e.g. HD2_GateNone, HD2_DistNone)
      if (catalogId?.toLowerCase().endsWith("none")) continue;
      const typeNum   = b["type"] as number | undefined;
      const typeStr   = catalogId
        ? catalogId.toLowerCase().includes("input")  ? "input"
        : catalogId.toLowerCase().includes("output") ? "output"
        : catalogId.toLowerCase().includes("split")  ? "split"
        : catalogId.toLowerCase().includes("join")   ? "join"
        : ""
        : typeNum === 8 ? "input" : typeNum === 4 ? "output" : "";
      // Skip infrastructure blocks — Input/Output are routing, not editable effects
      if (typeStr === "input" || typeStr === "output") continue;
      const name = (modelId != null ? modelNames[modelId] : undefined)
        ?? `Block ${slotIdx}`;
      const fixed = !catalogId;
      d1.set(slotIdx, {
        slot: slotIdx, dsp: 1, path: slotIdx < 14 ? 0 : 1,
        model: catalogId ?? "", name, type: typeStr,
        bypassed: b["enbl"] === 0 || b["enbl"] === false, fixed,
      });
    }

    const d2 = new Map<number, EditableBlock>();
    if (hspDsp2) {
      for (const hb of hspDsp2) {
        if (hb.model.startsWith("P35_Input") || hb.type === "input" || hb.type === "output") continue;
        const isRouting = hb.type === "split" || hb.type === "join" || hb.type === "merge";
        d2.set(hb.slot, {
          slot: hb.slot, dsp: 2, path: hb.path as 0 | 1,
          model: hb.model, name: hb.name, type: hb.type,
          bypassed: false, fixed: isRouting,
        });
      }
    } else {
      // No HSP data — fall back to sfg_ DSP2 blocks (presetSignalChainB).
      // Catalog IDs were resolved at slot+1000 offset in the slotPayload.
      for (const { slotIdx, block } of presetSignalChainB) {
        const b = block as Record<string, unknown>;
        const mdls = b["mdls"] as Array<Record<string, unknown>> | undefined;
        const numId = Array.isArray(mdls) && mdls.length > 0 ? (mdls[0]["id__"] as number) : null;
        if (!numId || numId === 0) continue;
        const catalogId = modelCatalogIds[slotIdx + 1000] ?? modelCatalogIds[numId];
        const name = modelNames[slotIdx + 1000] ?? modelNames[numId] ?? catalogId ?? `ID:${numId}`;
        if (!catalogId || catalogId.toLowerCase().endsWith("none")) continue;
        const typeStr = catalogId.toLowerCase().includes("input")  ? "input"
          : catalogId.toLowerCase().includes("output") ? "output"
          : catalogId.toLowerCase().includes("split")  ? "split"
          : catalogId.toLowerCase().includes("join")   ? "join"
          : "";
        if (typeStr === "input" || typeStr === "output") continue;
        const isRouting = typeStr === "split" || typeStr === "join";
        d2.set(slotIdx, {
          slot: slotIdx, dsp: 2, path: slotIdx >= 14 ? 1 : 0,
          model: catalogId, name, type: typeStr || "fx",
          bypassed: b["enbl"] === 0 || b["enbl"] === false, fixed: isRouting,
        });
      }
    }

    setDsp1EditMap(d1);
    setDsp2EditMap(d2);
    setOrigDsp1Map(new Map(d1));

    // Auto-assign stomps when no HSP stompMap is available (Forge presets, unknown presets).
    if (!hspDsp2) {
      const assignable = [...d1.entries()]
        .filter(([, b]) => !b.fixed)
        .sort(([a], [b]) => a - b)
        .map(([, b]) => ({ slot: b.slot, model: b.model, name: b.name, type: b.type }));
      setStompMap({ bankA: assignable.slice(0, 10), bankB: assignable.slice(10, 20) });
    }
    setOrigDsp2Map(new Map(d2));
  }, [presetSignalChain, presetSignalChainB, modelCatalogIds, modelNames, hspDsp2]);

  // ── Edit map handlers ────────────────────────────────────────────────────────

  // Live edits on the Helix: /doAgenda carries a msgpack map such as {bloc, cmnd:"clrb", flow}
  const agendaSeq = useRef(9800);
  const sendAgenda = useCallback((fields: Array<[string, number | string]>) => {
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    const str = (t: string) => "a4" + Buffer.from(t, "latin1").toString("hex");
    let h = "91" + hex(0x80 + fields.length);
    for (const [k, v] of fields) h += str(k) + (typeof v === "number" ? hex(v) : "ce" + Buffer.from(v, "latin1").toString("hex"));
    return fetch("/api/stadium/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address: "/doAgenda", typeTags: "ib", args: [agendaSeq.current++, { hex: h }] }),
    }).then(() => setTimeout(() => readEditBufferRef.current(), 700)).catch(() => {});
  }, [ip]);

  const sendHistory = useCallback((cmd: "undo" | "redo") => {
    fetch("/api/stadium/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address: "/" + cmd, typeTags: "i", args: [agendaSeq.current++] }),
    }).then(() => setTimeout(() => readEditBufferRef.current(), 700)).catch(() => {});
  }, [ip]);

  const handleChainSwap = useCallback((slotIdA: string, slotIdB: string) => {
    {
      const [pa, sa] = slotIdA.split(":"), [pb, sb] = slotIdB.split(":");
      if (!hspDsp2 || (pa === "d1" && pb === "d1")) {
        void sendAgenda([["bl_d", Number(sb)], ["bl_s", Number(sa)], ["cmnd", "movb"], ["fl_d", pb === "d1" ? 0 : 1], ["fl_s", pa === "d1" ? 0 : 1]]);
        return;
      }
    }
    const parse = (id: string) => { const [p, s] = id.split(":"); return { pfx: p as "d1"|"d2", slot: Number(s) }; };
    const a = parse(slotIdA), b = parse(slotIdB);
    setDsp1EditMap(prev => {
      const next = new Map(prev ?? new Map<number,EditableBlock>());
      const setMap = (pfx: "d1"|"d2") => pfx === "d1" ? next : new Map(dsp2EditMap ?? new Map<number,EditableBlock>());
      const mA = a.pfx === "d1" ? next : new Map(dsp2EditMap ?? new Map<number,EditableBlock>());
      const mB = b.pfx === "d1" ? next : new Map(dsp2EditMap ?? new Map<number,EditableBlock>());
      const blkA = mA.get(a.slot), blkB = mB.get(b.slot);
      if (a.pfx === b.pfx) {
        const m = a.pfx === "d1" ? next : mA;
        if (blkA) m.set(b.slot, { ...blkA, slot: b.slot, path: b.slot < 14 ? 0 : 1 }); else m.delete(b.slot);
        if (blkB) m.set(a.slot, { ...blkB, slot: a.slot, path: a.slot < 14 ? 0 : 1 }); else m.delete(a.slot);
        if (a.pfx === "d2") setDsp2EditMap(new Map(m)); return next;
      }
      // cross-DSP swap
      const nd2 = new Map(dsp2EditMap ?? new Map<number,EditableBlock>());
      const d1 = a.pfx === "d1" ? next : nd2;
      const d2 = a.pfx === "d1" ? nd2  : next;
      if (blkA) d2.set(b.slot, { ...blkA, slot: b.slot, dsp: 2, path: b.slot < 14 ? 0 : 1 }); else d2.delete(b.slot);
      if (blkB) d1.set(a.slot, { ...blkB, slot: a.slot, dsp: 1, path: a.slot < 14 ? 0 : 1 }); else d1.delete(a.slot);
      setDsp2EditMap(nd2); return next;
    });
  }, [dsp2EditMap, hspDsp2, sendAgenda]);

  const handleChainDelete = useCallback((slotId: string) => {
    const [pfx, s] = slotId.split(":");
    const slot = Number(s);
    if (pfx === "d1" || !hspDsp2) { void sendAgenda([["bloc", slot], ["cmnd", "clrb"], ["flow", pfx === "d1" ? 0 : 1]]); return; }
    if (pfx === "d1") setDsp1EditMap(p => { const m = new Map(p ?? new Map<number,EditableBlock>()); m.delete(slot); return m; });
    else              setDsp2EditMap(p => { const m = new Map(p ?? new Map<number,EditableBlock>()); m.delete(slot); return m; });
  }, [hspDsp2, sendAgenda]);

  const handleChainEditBlock = useCallback((slotId: string, block: EditableBlock) => {
    // split / join circles open their settings in the inputs-and-outputs inspector
    if (block.type === "split" || block.type === "join" || block.type === "merge") {
      setSelectedSlotId(null);
      setIoSel({ flow: block.dsp - 1, slot: block.slot });
      return;
    }
    setSelectedSlotId(slotId);
  }, []);

  const selectedBlock: EditableBlock | null = (() => {
    if (!selectedSlotId) return null;
    const [pfx, s] = selectedSlotId.split(":");
    const slot = Number(s);
    // an empty slot gets a placeholder so the model list can fill it
    return (pfx === "d1" ? dsp1EditMap : dsp2EditMap)?.get(slot)
      ?? { slot, dsp: pfx === "d1" ? 1 : 2, path: slot < 14 ? 0 : 1, model: "", name: "Empty slot", type: "", bypassed: false, fixed: false } as EditableBlock;
  })();

  // Locate the live device block (and its parameter list) behind the selected chain block.
  const selectedLive = (() => {
    if (!selectedSlotId || !selectedBlock) return null;
    const slot = Number(selectedSlotId.split(":")[1]);
    const chain = selectedBlock.dsp === 1 ? presetSignalChain : presetSignalChainB;
    const catOf = (e: { slotIdx: number; block: unknown }) => {
      const m = ((e.block as Record<string, unknown>)["mdls"] as Array<Record<string, unknown>> | undefined)?.[0];
      const numId = m?.["id__"] as number | undefined;
      return modelCatalogIds[e.slotIdx + 1000] ?? (numId != null ? modelCatalogIds[numId] : undefined);
    };
    let entry = chain.find(e => e.slotIdx === slot && (selectedBlock.dsp === 1 || catOf(e) === selectedBlock.model));
    if (!entry && selectedBlock.dsp === 2) entry = chain.find(e => catOf(e) === selectedBlock.model);
    if (!entry) return null;
    const mdls = (entry.block as Record<string, unknown>)["mdls"] as Array<Record<string, unknown>> | undefined;
    const parm = mdls?.[0]?.["parm"] as Array<Record<string, unknown>> | undefined;
    if (!Array.isArray(parm)) return null;
    // only meaningful while the block still has its original model
    const orig = (selectedBlock.dsp === 1 ? origDsp1Map : origDsp2Map).get(slot);
    if (orig && orig.model !== selectedBlock.model) return null;
    return { flow: selectedBlock.dsp - 1, slot: entry.slotIdx, parm };
  })();

  // Controllers (expression pedal / toe switch assignments) read from the edit buffer.
  const [ctrlData, setCtrlData] = useState<{ ctrl: Array<Record<string, unknown>>; srcs: Array<Record<string, unknown>> }>({ ctrl: [], srcs: [] });

  const selectedParams: ParamValue[] | null = selectedLive
    ? selectedLive.parm
        .filter(p => typeof p["pid_"] === "number" && (p["pid_"] as number) < 100)
        .map(p => ({ pid: p["pid_"] as number, value: (liveVals[`${selectedLive.flow}:${selectedLive.slot}:${p["pid_"]}`] ?? p["valu"]) as number | boolean | string, cid: Number(p["cid_"] ?? 0), snap: p["snap"] === true, tid: Number(p["tid_"] ?? 0) }))
    : null;

  // pid -> pedal assignment for the selected block
  const pedals: Record<number, PedalInfo> = {};
  for (const p of selectedParams ?? []) {
    if (!p.cid) continue;
    const c = ctrlData.ctrl.find(x => x["cid_"] === p.cid && x["type"] === 3);
    if (!c) continue;
    const src = ctrlData.srcs.find(x => x["id__"] === c["trig"]);
    const locl = Number(src?.["locl"]), ctxt = Number(src?.["ctxt"]);
    const kind: PedalInfo["src"] = locl === 42 && ctxt === 0 ? "exp1" : locl === 42 && ctxt === 1 ? "exp2" : locl === 37 && ctxt === 0 ? "toe" : "other";
    pedals[p.pid] = { cid: p.cid, src: kind, behv: Number(c["behv"] ?? 0), min: Number(c["min_"] ?? 0), max: Number(c["max_"] ?? 1) };
  }

  const paramSeq = useRef(1000);
  const sendParam = useCallback((pid: number, value: number, ty?: string) => {
    if (!selectedLive) return;
    fetch("/api/stadium/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address: "/ParamValueSet", typeTags: ty === "b" ? (value ? "iiiiiTi" : "iiiiiFi") : ty === "i" ? "iiiiiii" : "iiiiifi", args: [paramSeq.current++, selectedLive.flow, selectedLive.slot, 0, pid, ty === "i" ? Math.round(value) : value, -1] }),
    }).catch(() => {});
  }, [ip, selectedLive?.flow, selectedLive?.slot]); // eslint-disable-line react-hooks/exhaustive-deps

  const pedalSeq = useRef(20000);
  const sendCtl = useCallback(async (address: string, typeTags: string, args: number[]) => {
    const r = await fetch("/api/stadium/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address, typeTags, args: [pedalSeq.current++, ...args], waitReply: true }),
    });
    return (await r.json()) as { ok?: boolean; reply?: { args?: number[] } };
  }, [ip]);
  /** Assign (or clear, with src null) a pedal / toe switch on a parameter of the selected block. */
  const pedalAssign = async (pid: number, src: PedalSource | null, behv: number, bounds?: [number, number]) => {
    if (!selectedLive) return;
    const old = pedals[pid];
    try {
      if (old) { await sendCtl("/removeControllerSource", "ii", [old.cid]); await sendCtl("/removeController", "ii", [old.cid]); }
      if (src) {
        const a = await sendCtl("/attachParamController", "iiiii", [selectedLive.flow, selectedLive.slot, 0, pid]);
        const cid = a.reply?.args?.[1];
        if (cid) {
          const [locl, ctxt] = src === "exp1" ? [42, 0] : src === "exp2" ? [42, 1] : [37, 0];
          await sendCtl("/ControllerSourceSet", "iiiii", [cid, 1, locl, ctxt]);
          await sendCtl("/CidBehaviorSet", "iii", [cid, src === "toe" ? behv : 2]);
          if (bounds && (bounds[0] !== 0 || bounds[1] !== 1)) await sendCtl("/ControllerBoundsSet", "iiff", [cid, bounds[0], bounds[1]]);
        }
      }
    } catch { /* the refreshed state shows the outcome */ }
    setTimeout(() => readEditBufferRef.current(), 500);
  };
  /** Turn Snapshot Control on/off for a parameter of the selected block. */
  const snapToggle = async (pid: number, on: boolean, ty: string | undefined, value: number) => {
    if (!selectedLive) return;
    try {
      if (on) {
        const tags = ty === "b" ? (value ? "iiiiiT" : "iiiiiF") : ty === "i" ? "iiiiii" : "iiiiif";
        await sendCtl("/assignSnapParam", tags, [selectedLive.flow, selectedLive.slot, 0, pid, ty === "i" ? Math.round(value) : value]);
      } else {
        const tid = selectedParams?.find(x => x.pid === pid)?.tid;
        if (tid) await sendCtl("/removeSnapshotTarget", "ii", [tid]);
      }
    } catch { /* the refreshed state shows the outcome */ }
    setTimeout(() => readEditBufferRef.current(), 500);
  };
  const pedalBounds = useCallback(async (cid: number, min: number, max: number) => {
    try { await sendCtl("/ControllerBoundsSet", "iiff", [cid, min, max]); } catch { /* ignore */ }
    setTimeout(() => readEditBufferRef.current(), 400);
  }, [sendCtl]);
  const pedalBehavior = useCallback(async (cid: number, behv: number) => {
    try { await sendCtl("/CidBehaviorSet", "iii", [cid, behv]); } catch { /* ignore */ }
    setTimeout(() => readEditBufferRef.current(), 400);
  }, [sendCtl]);

  // catalog id -> device numeric model id
  const catalogToNumeric = useRef<Map<string, number> | null>(null);
  const readEditBufferRef = useRef<() => void>(() => {});
  const modelSeq = useRef(9000);
  const replaceSelected = useCallback((model: string, name: string, type: string) => {
    if (!selectedSlotId) return;
    const [pfx, s] = selectedSlotId.split(":");
    const slot = Number(s);
    // Live swap on the Helix (DSP 2 only when slots come from the device itself)
    if (!catalogToNumeric.current) {
      const inv = new Map<string, number>();
      for (const [k, v] of Object.entries(numericIdMap as Record<string, string>)) if (!inv.has(v)) inv.set(v, Number(k));
      catalogToNumeric.current = inv;
    }
    const numId = catalogToNumeric.current.get(model);
    if (numId != null && (pfx === "d1" || !hspDsp2)) {
      fetch("/api/stadium/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address: "/ModelSet", typeTags: "iiiii", args: [modelSeq.current++, pfx === "d1" ? 0 : 1, slot, 0, numId] }),
      }).then(() => setTimeout(() => readEditBufferRef.current(), 700)).catch(() => {});
      return;
    }
    const apply = (p: EditMap | null) => {
      const m = new Map(p ?? new Map<number, EditableBlock>());
      const cur = m.get(slot);
      if (cur) m.set(slot, { ...cur, model, name, type, fixed: false });
      else m.set(slot, { slot, dsp: pfx === "d1" ? 1 : 2, path: slot < 14 ? 0 : 1, model, name, type, bypassed: false, fixed: false } as EditableBlock);
      return m;
    };
    if (pfx === "d1") setDsp1EditMap(apply); else setDsp2EditMap(apply);
  }, [selectedSlotId, ip, hspDsp2]);

  const bypassSeq = useRef(5000);
  const toggleBlockBypass = useCallback((slotId: string) => {
    const [pfx, sl] = slotId.split(":");
    const slot = Number(sl);
    const map = pfx === "d1" ? dsp1EditMap : dsp2EditMap;
    const cur = map?.get(slot);
    if (!cur) return;
    const apply = (m0: EditMap | null) => {
      const m = new Map(m0 ?? new Map<number, EditableBlock>());
      const c = m.get(slot);
      if (c) m.set(slot, { ...c, bypassed: !c.bypassed });
      return m;
    };
    if (pfx === "d1") setDsp1EditMap(apply); else setDsp2EditMap(apply);
    // DSP 1 blocks: switch the real block on the Helix (enable = 1 when it was bypassed)
    // DSP 2 slots match the device only when they came from the device itself (no HSP file)
    if (pfx === "d1" || !hspDsp2) {
      fetch("/api/stadium/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address: "/BlockEnableSet", typeTags: "iiii", args: [bypassSeq.current++, pfx === "d1" ? 0 : 1, slot, cur.bypassed ? 1 : 0] }),
      }).catch(() => {});
    }
  }, [dsp1EditMap, dsp2EditMap, ip, hspDsp2]);

  const toggleSelectedBypass = useCallback(() => {
    if (selectedSlotId) toggleBlockBypass(selectedSlotId);
  }, [selectedSlotId, toggleBlockBypass]);

  const handleChainModelSelect = useCallback((model: string, name: string, type: string) => {
    if (!chainPickerInfo) return;
    const [pfx, s] = chainPickerInfo.slotId.split(":");
    const slot = Number(s);
    const updated: EditableBlock = { ...chainPickerInfo.block, model, name, type, fixed: false };
    if (pfx === "d1") setDsp1EditMap(p => { const m = new Map(p ?? new Map<number,EditableBlock>()); m.set(slot, updated); return m; });
    else              setDsp2EditMap(p => { const m = new Map(p ?? new Map<number,EditableBlock>()); m.set(slot, updated); return m; });
    setChainPickerInfo(null);
  }, [chainPickerInfo]);

  const pushChainToDevice = useCallback(async () => {
    if (!dsp1EditMap) return;
    const changes: Array<{ slotIdx: number; dsp: 1 | 2; newCatalogId: string; currentCatalogId?: string }> = [];
    for (const [slot, block] of dsp1EditMap) {
      if (block.fixed || !block.model) continue;
      const orig = origDsp1Map.get(slot);
      if (!orig || orig.model !== block.model) {
        changes.push({ slotIdx: slot, dsp: 1, newCatalogId: block.model, currentCatalogId: orig?.model });
      }
    }
    if (dsp2EditMap) {
      // When hspDsp2 is active, dsp2EditMap keys are HSP slot numbers which may
      // differ from the blob's actual slot IDs. Build a model-based mapping so
      // patchModelIds receives the correct blob slot ID.
      const normModel = (s: string) => s.replace(/(Stereo|Mono)(V\d+)?$/i, "").toLowerCase();
      const hspToBlobSlot = new Map<number, number>();
      if (hspDsp2 && presetSignalChainB.length > 0) {
        // Phase 1: model-based matching (handles Stereo/Mono variants).
        const hspByCatalog = new Map<string, number[]>();
        for (const hb of hspDsp2) {
          const key = normModel(hb.model);
          const arr = hspByCatalog.get(key) ?? [];
          arr.push(hb.slot);
          hspByCatalog.set(key, arr);
        }
        for (const arr of hspByCatalog.values()) arr.sort((a, b) => a - b);
        const matchCount = new Map<string, number>();
        const blobSorted = [...presetSignalChainB].sort((a, b) => a.slotIdx - b.slotIdx);
        for (const { slotIdx, block } of blobSorted) {
          const mdls = (block as Record<string, unknown>)["mdls"] as Array<Record<string, unknown>> | undefined;
          const numId = Array.isArray(mdls) && mdls.length > 0 ? (mdls[0]["id__"] as number) : null;
          if (!numId) continue;
          const catalogId = modelCatalogIds[numId];
          if (!catalogId) continue;
          const key = normModel(catalogId);
          const hspSlots = hspByCatalog.get(key);
          if (!hspSlots) continue;
          const n = matchCount.get(key) ?? 0;
          if (n < hspSlots.length) {
            hspToBlobSlot.set(hspSlots[n], slotIdx);
            matchCount.set(key, n + 1);
          }
        }
        // Phase 2: positional fallback for HSP slots whose model isn't in the catalog.
        // Sort unmatched slots from each side and pair them in order.
        const matchedBlobSlots = new Set(hspToBlobSlot.values());
        const unmatchedHsp = hspDsp2
          .filter(hb => !hspToBlobSlot.has(hb.slot) && hb.type !== "input" && hb.type !== "output")
          .map(hb => hb.slot)
          .sort((a, b) => a - b);
        const unmatchedBlob = blobSorted
          .filter(({ slotIdx, block }) => {
            if (matchedBlobSlots.has(slotIdx)) return false;
            const typeRaw = (block as Record<string, unknown>)["type"];
            const typeStr = typeof typeRaw === "string" ? typeRaw.toLowerCase() : "";
            return typeStr !== "input" && typeStr !== "output";
          })
          .map(({ slotIdx }) => slotIdx);
        unmatchedHsp.forEach((hspSlot, i) => {
          if (i < unmatchedBlob.length) hspToBlobSlot.set(hspSlot, unmatchedBlob[i]);
        });
      }
      for (const [slot, block] of dsp2EditMap) {
        if (block.fixed || !block.model) continue;
        const orig = origDsp2Map.get(slot);
        if (!orig || orig.model !== block.model) {
          const blobSlot = hspToBlobSlot.size > 0 ? (hspToBlobSlot.get(slot) ?? slot) : slot;
          changes.push({ slotIdx: blobSlot, dsp: 2, newCatalogId: block.model, currentCatalogId: orig?.model });
        }
      }
    }
    if (changes.length === 0) return;
    setPushingChain(true);
    setChainPushStatus("pushing…");
    try {
      const res = await fetch("/api/stadium/editbuffer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, changes, hspDsp2: hspDsp2 ?? null, presetName: devicePresetName || null }),
      });
      const j = await res.json() as { ok: boolean; blobBytes?: number; patchLog?: unknown; error?: string };
      if (j.ok) {
        setChainPushStatus(`✓ ${j.blobBytes}b written`);
        setOrigDsp1Map(new Map(dsp1EditMap));
        if (dsp2EditMap) setOrigDsp2Map(new Map(dsp2EditMap));
      } else {
        setChainPushStatus(`ERR: ${j.error}`);
      }
    } catch (err) {
      setChainPushStatus(`ERR: ${String(err)}`);
    } finally {
      setPushingChain(false);
      setTimeout(() => setChainPushStatus(""), 4000);
    }
  }, [dsp1EditMap, dsp2EditMap, origDsp1Map, origDsp2Map, ip, hspDsp2, presetSignalChainB, modelCatalogIds, devicePresetName]);

  const saveAsNewPreset = useCallback(async (name: string) => {
    if (!name.trim()) return;
    setSavingAsNew(true);
    setSaveAsStatus("saving…");
    const changes: Array<{ slotIdx: number; dsp: 1 | 2; newCatalogId: string }> = [];
    if (dsp1EditMap) {
      for (const [slot, block] of dsp1EditMap) {
        if (block.fixed || !block.model) continue;
        const orig = origDsp1Map.get(slot);
        if (!orig || orig.model !== block.model) {
          changes.push({ slotIdx: slot, dsp: 1, newCatalogId: block.model });
        }
      }
    }
    try {
      const res = await fetch("/api/stadium/editbuffer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, action: "saveAsNew", name: name.trim(), changes: changes.length > 0 ? changes : undefined }),
      });
      const j = await res.json() as { ok: boolean; newCid?: number; name?: string; error?: string };
      if (j.ok) {
        setSaveAsStatus(`✓ saved "${j.name}" (CID ${j.newCid})`);
        setShowSaveAs(false);
        if (dsp1EditMap) setOrigDsp1Map(new Map(dsp1EditMap));
      } else {
        setSaveAsStatus(`ERR: ${j.error}`);
      }
    } catch (err) {
      setSaveAsStatus(`ERR: ${String(err)}`);
    } finally {
      setSavingAsNew(false);
      setTimeout(() => setSaveAsStatus(""), 6000);
    }
  }, [dsp1EditMap, origDsp1Map, ip]);

  const isDirty = useCallback((): boolean => {
    if (!dsp1EditMap || !dsp2EditMap) return false;
    for (const [slot, b] of dsp1EditMap) {
      const o = origDsp1Map.get(slot);
      if (!o || o.model !== b.model) return true;
    }
    if (origDsp1Map.size !== dsp1EditMap.size) return true;
    for (const [slot, b] of dsp2EditMap) {
      const o = origDsp2Map.get(slot);
      if (!o || o.model !== b.model) return true;
    }
    return false;
  }, [dsp1EditMap, dsp2EditMap, origDsp1Map, origDsp2Map]);

  // ── device status ───────────────────────────────────────────────────────────

  const fetchDeviceStatus = useCallback(async () => {
    setStatusFetching(true);
    try {
      const getP = (path: string) =>
        fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(path)}`)
          .then(r => r.json() as Promise<{ ok: boolean; value?: unknown }>);

      const [jCid, jSnap] = await Promise.all([
        getP("server.active.preset.id"),
        getP("server.active.snapshot.index"),
      ]);

      if (jCid.ok && jCid.value !== undefined) {
        const cid = Number(jCid.value);
        if (!isNaN(cid)) {
          setDeviceCid(cid);
          setActiveCid(cid);
          let name = browserPresetsRef.current.find((x) => x.cid === cid)?.name;
          if (!name) {
            // Browser list not loaded yet — silently fetch factory presets to resolve name
            try {
              const r = await fetch(`/api/stadium/contents?ip=${encodeURIComponent(ip)}&cid=-1`);
              const j = await r.json() as { ok: boolean; presets?: PresetEntry[] };
              if (j.ok && j.presets) {
                browserPresetsRef.current = j.presets;
                name = j.presets.find(x => x.cid === cid)?.name;
              }
            } catch { /* best-effort */ }
          }
          setDevicePresetName(name ?? "");
        }
      }
      if (jSnap.ok && jSnap.value !== undefined) {
        const idx = Number(jSnap.value);
        if (!isNaN(idx)) setSnapshotIdx(idx);
      }

      // Fetch snapshot names from edit buffer independently (slower — don't block REFRESH UX)
      fetch(`/api/stadium/editbuffer?ip=${encodeURIComponent(ip)}`)
        .then(r => r.json() as Promise<{ ok: boolean; data?: unknown }>)
        .then(jBuf => {
          if (!jBuf.ok || !jBuf.data) return;
          const d = jBuf.data as Record<string, unknown>;
          const entt = (d?.['cg__'] as Record<string, unknown>)?.['entt'] as Record<string, unknown>;
          const snpsRaw = entt?.['snps'] as unknown[] | undefined;
          if (Array.isArray(snpsRaw) && snpsRaw.length > 0) {
            const snaps = snpsRaw
              .filter(s => s && typeof s === 'object')
              .map(s => {
                const so = s as Record<string, unknown>;
                return { name: String(so['name'] ?? ''), si__: Number(so['si__'] ?? 0), colr: Number(so['colr'] ?? 0) };
              })
              .sort((a, b) => a.si__ - b.si__);
            setPresetSnaps(snaps);
          }
        })
        .catch(() => { /* snapshots are optional */ });
    } catch { /* ignore */ } finally {
      setStatusFetching(false);
    }
  }, [ip]);

  const readEditBuffer = useCallback(async () => {
    setReadingBuffer(true);
    try {
      const res = await fetch(`/api/stadium/editbuffer?ip=${encodeURIComponent(ip)}`);
      const j = await res.json() as { ok: boolean; presetCid?: number; rawBlob?: string; stomps?: Array<{slot:number;label:string;color:number}>; stompDebug?: { topKeys: string[]; stompCount: number; sampleSource?: Record<string, unknown> | null }; data?: unknown; error?: string };
      if (!j.ok) return;
      if (j.rawBlob) setEditBlobB64(j.rawBlob);
      const d = j.data as Record<string, unknown>;
      setLiveVals({});
      try {
        const en = (d?.['cg__'] as Record<string,unknown>)?.['entt'] as Record<string,unknown>;
        setCtrlData({ ctrl: (en?.['ctrl'] as Array<Record<string, unknown>>) ?? [], srcs: (en?.['srcs'] as Array<Record<string, unknown>>) ?? [] });
      } catch { /* optional */ }
      // Snapshots
      try {
        const entt = (d?.['cg__'] as Record<string,unknown>)?.['entt'] as Record<string,unknown>;
        const snpsRaw = entt?.['snps'] as unknown[] | undefined;
        if (Array.isArray(snpsRaw) && snpsRaw.length > 0) {
          const snaps = snpsRaw.filter(s => s && typeof s === 'object').map(s => {
            const so = s as Record<string,unknown>;
            return { name: String(so['name'] ?? ''), si__: Number(so['si__'] ?? 0), colr: Number(so['colr'] ?? 0) };
          }).sort((a,b) => a.si__ - b.si__);
          setPresetSnaps(snaps);
        }
      } catch { /* optional */ }
      // Signal chain — both paths
      try {
        const flowArr = (d?.['sfg_'] as Record<string,unknown>)?.['flow'] as unknown[] | undefined;
        const parseFlow = (pathObj: unknown) => {
          const blks = (pathObj as Record<string,unknown>)?.['blks'] as unknown[] | undefined;
          if (!Array.isArray(blks)) return [];
          const pairs: Array<{slotIdx:number;block:unknown}> = [];
          for (let bi = 0; bi+1 < blks.length; bi+=2) pairs.push({ slotIdx: Number(blks[bi]), block: blks[bi+1] });
          return pairs;
        };
        if (Array.isArray(flowArr) && flowArr.length > 0) {
          const pathA = parseFlow(flowArr[0]);
          const pathB = flowArr.length > 1 ? parseFlow(flowArr[1]) : [];
          setPresetSignalChain(pathA);
          setPresetSignalChainB(pathB);
          // Build slot payload for name resolution.
          // flow[1] (DSP 2) slots are offset by 1000 so they don't collide with
          // HSP slot correlation (which only covers flow[0] slots 0-27). This forces
          // DSP 2 blocks to fall back to the numeric ID map, avoiding wrong names.
          const DSP2_OFFSET = 1000;
          const slotPayload = [
            ...pathA.flatMap(({ slotIdx, block }) => {
              const b = block as Record<string,unknown>;
              const mdls = b?.['mdls'] as Array<Record<string,unknown>> | undefined;
              const modelId = Array.isArray(mdls) && mdls.length > 0 ? mdls[0]['id__'] as number : null;
              return modelId != null ? [{ slot: slotIdx, modelId }] : [];
            }),
            ...pathB.flatMap(({ slotIdx, block }) => {
              const b = block as Record<string,unknown>;
              const mdls = b?.['mdls'] as Array<Record<string,unknown>> | undefined;
              const modelId = Array.isArray(mdls) && mdls.length > 0 ? mdls[0]['id__'] as number : null;
              return modelId != null ? [{ slot: slotIdx + DSP2_OFFSET, modelId }] : [];
            }),
          ];
          if (slotPayload.length > 0) {
            fetch("/api/stadium/resolve-models", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ presetName: devicePresetName, slots: slotPayload }),
            }).then(r => r.json()).then((nm: { ok: boolean; names?: Record<number,string>; catalogIds?: Record<number,string>; hspDsp2?: Array<{slot:number;model:string;name:string;type:string;path:number}> | null; stompMap?: { bankA: Array<{slot:number;model:string;name:string;type:string}>; bankB: Array<{slot:number;model:string;name:string;type:string}> } | null }) => {
              if (nm.ok && nm.names) setModelNames(nm.names);
              if (nm.ok && nm.catalogIds) setModelCatalogIds(nm.catalogIds);
              if (nm.ok) setHspDsp2(nm.hspDsp2 ?? null);
              if (nm.ok) setStompMap(nm.stompMap ?? null);
            }).catch(() => {});
          }
        }
      } catch { /* optional */ }
      // Stomps — use server-extracted data (source IDs + pm__ fallback)
      if (j.stompDebug) setStompDebug(j.stompDebug);
      if (Array.isArray(j.stomps)) {
        setPresetStomps(j.stomps);
      }
    } catch { /* ignore */ } finally {
      setReadingBuffer(false);
    }
  }, [ip, devicePresetName]);

  const loadFromBrowser = useCallback(async (entry: PresetEntry) => {
    setActiveCid(entry.cid);
    setDeviceCid(entry.cid);
    setDevicePresetName(entry.name);
    setCidInput(String(entry.cid));
    setPresetSignalChain([]);
    setPresetSignalChainB([]);
    setHspDsp2(null);
    setStompMap(null);
    setDsp1EditMap(null);
    setDsp2EditMap(null);
    setPresetStomps([]);
    setStompDebug(null);
    setModelNames({});
    setModelCatalogIds({});
    await loadPresetByCid(entry.cid, parseInt(reqIdInput, 10));
    await new Promise(r => setTimeout(r, 600));
    await readEditBuffer();
  }, [loadPresetByCid, readEditBuffer, reqIdInput]);

  // Re-read each block's on/off state (it differs per snapshot) and update the chain view.
  const hspDsp2Ref = useRef(hspDsp2);
  useEffect(() => { hspDsp2Ref.current = hspDsp2; }, [hspDsp2]);
  const refreshBypass = useCallback(async () => {
    try {
      const r = await fetch(`/api/stadium/editbuffer?ip=${encodeURIComponent(ip)}`);
      const j = await r.json() as { data?: { sfg_?: { flow?: Array<{ blks?: unknown[] }> }; flow?: Array<{ blks?: unknown[] }> } };
      const flow = j?.data?.sfg_?.flow ?? j?.data?.flow;
      const blks = flow?.[0]?.blks;
      if (!Array.isArray(blks)) return;
      const readEnabled = (arr: unknown[] | undefined) => {
        const out = new Map<number, boolean>();
        if (!Array.isArray(arr)) return out;
        for (let i = 0; i + 1 < arr.length; i += 2) {
          const b = arr[i + 1] as { enbl?: number | boolean } | null;
          if (b && typeof b === "object") out.set(Number(arr[i]), b.enbl === 1 || b.enbl === true);
        }
        return out;
      };
      const enabled = readEnabled(blks);
      if (!hspDsp2Ref.current) {
        const en2 = readEnabled(flow?.[1]?.blks);
        setDsp2EditMap(prev => {
          if (!prev) return prev;
          const m = new Map(prev); let changed = false;
          for (const [slot, blk] of m) { const e = en2.get(slot); if (e !== undefined && blk.bypassed === e) { m.set(slot, { ...blk, bypassed: !e }); changed = true; } }
          return changed ? m : prev;
        });
      }
      setDsp1EditMap(prev => {
        if (!prev) return prev;
        const m = new Map(prev);
        let changed = false;
        for (const [slot, blk] of m) {
          const e = enabled.get(slot);
          if (e !== undefined && blk.bypassed === e) { m.set(slot, { ...blk, bypassed: !e }); changed = true; }
        }
        return changed ? m : prev;
      });
    } catch { /* ignore */ }
  }, [ip]);
  useEffect(() => { refreshBypassRef.current = refreshBypass; }, [refreshBypass]);
  useEffect(() => { readEditBufferRef.current = readEditBuffer; }, [readEditBuffer]);

  const snapSeq = useRef(7000);
  const setSnapshotOnDevice = useCallback(async (index: number) => {
    setSnapshotIdx(index);
    await fetch("/api/stadium/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address: "/activateSnapshot", typeTags: "ii", args: [snapSeq.current++, index] }),
    });
    setTimeout(() => refreshBypassRef.current(), 600);
  }, [ip]);

  // Command center is now self-contained in the CommandCenter component.

  const sendQuery = useCallback(async (address: string, typeTags: string, rawArgs: string) => {
    setQueryPending(true);
    setQueryResult("waiting…");
    try {
      const parsed = rawArgs.trim() === ""
        ? []
        : rawArgs.split(",").map((a) => {
            const n = Number(a.trim());
            return isNaN(n) ? a.trim() : n;
          });
      const res = await fetch("/api/stadium/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address, typeTags, args: parsed, waitReply: true }),
      });
      const j = await res.json() as { ok: boolean; bytes?: number; reply?: unknown; replyRaw?: string; error?: string };
      if (!j.ok) { setQueryResult(`ERROR: ${j.error}`); return; }
      if (j.reply) {
        setQueryResult(JSON.stringify(j.reply, null, 2));
      } else if (j.replyRaw) {
        setQueryResult(`(no decode)\n${j.replyRaw}`);
      } else {
        setQueryResult("sent — no reply within 2s");
      }
    } catch (e) {
      setQueryResult(`fetch error: ${String(e)}`);
    } finally {
      setQueryPending(false);
    }
  }, [ip]);

  const fetchBrowserPresets = useCallback(async (tab: BrowserTab, overrideCid?: number) => {
    const cidMap: Record<BrowserTab, number> = {
      factory:  CONTAINER_FACTORY,
      user:     CONTAINER_USER,
      setlists: CONTAINER_SETLISTS,
    };
    const cid = overrideCid ?? cidMap[tab];
    setBrowserLoading(true);
    setBrowserError("");
    setBrowserPresets([]);
    setBrowserRaw("");
    try {
      const res = await fetch(`/api/stadium/contents?ip=${encodeURIComponent(ip)}&cid=${cid}`);
      const j = await res.json() as {
        ok: boolean;
        presets?: PresetEntry[];
        count?: number;
        error?: string;
        raw?: unknown;
        diag?: { typeTags: string; args: string[] };
      };
      if (!j.ok) {
        setBrowserError(j.error ?? "request failed");
        return;
      }
      const presets = j.presets ?? [];
      setBrowserPresets(presets);
      if (overrideCid === undefined) browserPresetsRef.current = presets;
      if (j.raw) setBrowserRaw(JSON.stringify(j.raw, null, 2).slice(0, 4000));
      if (j.diag) setBrowserRaw(prev => (prev ? prev : "") + "\n\n[OSC] " + JSON.stringify(j.diag));

      if (presets.length === 0 && (j.count === 0 || j.count == null)) {
        // "user" tab: user presets live in setlists on the Stadium, not a flat container.
        // Auto-fall-back to setlists so the user can navigate to their presets.
        if (tab === "user" && overrideCid === undefined) {
          setBrowserLoading(false);
          setBrowserError("");
          setBrowserTab("setlists");
          setBrowserCidStack([]);
          // Tail-call to setlists fetch — let the new tab's fetch run
          const resSL = await fetch(`/api/stadium/contents?ip=${encodeURIComponent(ip)}&cid=${CONTAINER_SETLISTS}`);
          const jSL = await resSL.json() as { ok: boolean; presets?: PresetEntry[]; count?: number; error?: string; raw?: unknown; diag?: unknown };
          if (!jSL.ok) { setBrowserError(jSL.error ?? "setlists request failed"); return; }
          const slPresets = jSL.presets ?? [];
          setBrowserPresets(slPresets);
          if (jSL.raw) setBrowserRaw(JSON.stringify(jSL.raw, null, 2).slice(0, 4000));
          if (slPresets.length === 0) setBrowserError("no setlists found — is the device connected and in edit mode?");
          return;
        }
        setBrowserError("empty container — no presets found");
      }
      // update device preset name now that we have the list
      if (overrideCid === undefined && deviceCid !== null) {
        const p = presets.find((x) => x.cid === deviceCid);
        if (p) setDevicePresetName(p.name);
      }
    } catch (e) {
      setBrowserError(String(e));
    } finally {
      setBrowserLoading(false);
    }
  }, [ip, deviceCid]);

  /** Save the current sound as a NEW preset at the end of the setlist that is open in the sidebar. */
  const saveAsNew = useCallback(async () => {
    const container = browserCidStack[browserCidStack.length - 1]?.cid;
    if (container == null || deviceCid === null || !browserPresets.some(p => p.cid === deviceCid)) {
      alert("Open the setlist that holds this preset in the left sidebar first, so the new copy is added next to it.");
      return;
    }
    const name = prompt("Name for the new preset:", ((devicePresetName || "NEW PRESET") + " (1)").slice(0, 32));
    if (!name) return;
    const hex = (t: string) => Array.from(new TextEncoder().encode(t)).map(b => b.toString(16).padStart(2, "0")).join("");
    const bytes = new TextEncoder().encode(name).length;
    const strHex = (bytes < 32 ? (0xa0 + bytes).toString(16) : "d9" + bytes.toString(16).padStart(2, "0")) + hex(name);
    const post = async (address: string, typeTags: string, args: Array<number | { hex: string }>) => {
      const r = await fetch("/api/stadium/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address, typeTags, args, waitReply: true }),
      });
      return await r.json() as { reply?: { args?: number[] } };
    };
    setSavedMsg("saving…");
    try {
      const created = await post("/CreateContent", "iiiib", [saveSeq.current++, -2, -1, 2, { hex: "81a46e616d65" + strHex }]);
      const newCid = created.reply?.args?.[1];
      if (newCid == null || newCid <= 0) throw new Error("no cid");
      await post("/SavePresetWithCID", "iiii", [saveSeq.current++, newCid, 0, 3]);
      await post("/SetContentAttrs", "iib", [saveSeq.current++, newCid, { hex: "81a4636f6c7201" }]);
      const pos = browserPresets.length;
      const cidHex = newCid < 256 ? "cc" + newCid.toString(16).padStart(2, "0") : "cd" + newCid.toString(16).padStart(4, "0");
      await post("/AddContentsToContainer", "iibiii", [saveSeq.current++, container, { hex: "91" + cidHex }, pos, 0, 0]);
      await post("/LoadPresetAtContainerPosition", "iii", [saveSeq.current++, container, pos]);
      setDeviceCid(newCid); setActiveCid(newCid); setDevicePresetName(name);
      await fetchBrowserPresets(browserTab, container);
      setSavedMsg("saved as new ✓");
    } catch { setSavedMsg("save failed"); }
    setTimeout(() => setSavedMsg(""), 3500);
  }, [browserCidStack, browserPresets, deviceCid, devicePresetName, ip, browserTab, fetchBrowserPresets]);

  /** Remove a preset from the open list. In a setlist that removes the reference; in the User library it deletes the preset. */
  const removableContainer = browserTab === "user" ? CONTAINER_USER : browserTab === "setlists" && browserCidStack.length > 0 ? browserCidStack[browserCidStack.length - 1].cid : null;
  const removeFromBrowser = useCallback(async (entry: PresetEntry) => {
    if (removableContainer == null) return;
    const inLibrary = browserTab === "user";
    if (!confirm(inLibrary ? `Delete "${entry.name}" from the User library? This cannot be undone.` : `Remove "${entry.name}" from this setlist? (The preset stays in the User library.)`)) return;
    const c = entry.cid;
    const arr = c < 128 ? c.toString(16).padStart(2, "0") : c < 256 ? "cc" + c.toString(16).padStart(2, "0") : "cd" + c.toString(16).padStart(4, "0");
    await fetch("/api/stadium/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ip, port: "2002", address: "/RemoveContent", typeTags: "iib", args: [saveSeq.current++, removableContainer, { hex: "91" + arr }] }),
    }).catch(() => {});
    setTimeout(() => { void fetchBrowserPresets(browserTab, removableContainer); }, 700);
  }, [removableContainer, browserTab, ip, fetchBrowserPresets]);

  const drillIntoBrowserEntry = useCallback(async (entry: PresetEntry) => {
    setBrowserCidStack(prev => [...prev, { cid: entry.cid, label: entry.name }]);
    await fetchBrowserPresets(browserTab, entry.cid);
  }, [fetchBrowserPresets, browserTab]);

  const browserNavBack = useCallback(async (toIndex: number) => {
    const newStack = browserCidStack.slice(0, toIndex);
    setBrowserCidStack(newStack);
    if (newStack.length === 0) {
      await fetchBrowserPresets(browserTab);
    } else {
      await fetchBrowserPresets(browserTab, newStack[newStack.length - 1].cid);
    }
  }, [browserCidStack, fetchBrowserPresets, browserTab]);

  const scanContainers = useCallback(async () => {
    setScanning(true);
    // Probe the known container CIDs (negative) plus a few positive IDs
    const probes: [string, number][] = [
      ["factory (-1)",  -1],
      ["user (-2)",     -2],
      ["cid -3",        -3],
      ["cid -4",        -4],
      ["setlists (-5)", -5],
      ["cid -6",        -6],
      ["cid -7",        -7],
      ["cid -8",        -8],
      ["cid 0",          0],
      ["cid 1",          1],
      ["cid 2",          2],
    ];
    setQueryResult(`scanning ${probes.length} container CIDs…`);
    const hits: string[] = [];
    for (const [label, cid] of probes) {
      try {
        const res = await fetch("/api/stadium/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ip, port: "2002", address: "/GetContainerContents", typeTags: "ii", args: [1, cid], waitReply: true }),
        });
        const j = await res.json() as { ok: boolean; reply?: { address: string; args: unknown[] } };
        if (j.ok && j.reply?.address === "/GetContainerContents") {
          const args = j.reply.args as [number, {_b64: string; _len: number}, number];
          const count = args[2] as number;
          const blen  = args[1]?._len ?? 0;
          hits.push(`${label}: count=${count} blobLen=${blen}`);
          setQueryResult(`scanning…\n${hits.join("\n")}`);
        }
      } catch { /* skip */ }
    }
    setQueryResult(hits.length > 0 ? `SCAN DONE:\n${hits.join("\n")}` : "scan done — no replies");
    setScanning(false);
  }, [ip]);

  const sendCmd = useCallback(async (address: string, typeTags: string, args: (number | string)[]) => {
    setSendStatus("sending…");
    try {
      const res = await fetch("/api/stadium/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", address, typeTags, args }),
      });
      const j = await res.json() as { ok: boolean; bytes?: number; error?: string };
      setSendStatus(j.ok ? `sent ${j.bytes}b` : `error: ${j.error}`);
    } catch (e) {
      setSendStatus(`fetch error: ${String(e)}`);
    }
    setTimeout(() => setSendStatus(""), 3000);
  }, [ip]);

  const loadReplayFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string) as RawEvent[];
        setReplayFile(data);
        setReplayName(file.name);
        setReplayStatus("");
      } catch {
        setReplayStatus("invalid JSON");
      }
    };
    reader.readAsText(file);
  }, []);

  const sendReplay = useCallback(async () => {
    if (!replayFile) return;
    setReplayStatus("replaying…");
    try {
      const res = await fetch("/api/stadium/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ip, port: "2002", events: replayFile }),
      });
      const j = await res.json() as { ok: boolean; sent?: number; total?: number; error?: string };
      setReplayStatus(j.ok ? `sent ${j.sent}/${j.total} cmds` : `error: ${j.error}`);
    } catch (e) {
      setReplayStatus(`fetch error: ${String(e)}`);
    }
    setTimeout(() => setReplayStatus(""), 5000);
  }, [replayFile, ip]);

  useEffect(() => () => { esRef.current?.close(); }, []);
  useEffect(() => { browserPresetsRef.current = browserPresets; }, [browserPresets]);
  useEffect(() => { if (status === "live") fetchDeviceStatus(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (status !== "live") return;
    let cancelled = false;
    (async () => {
      setBrowserTab("setlists");
      setBrowserCidStack([]);
      await fetchBrowserPresets("setlists");
      if (cancelled) return;
      const lists = browserPresetsRef.current;
      const pick = lists.find((x) => /user/i.test(x.name)) ?? lists[0];
      if (pick) {
        setBrowserCidStack([{ cid: pick.cid, label: pick.name }]);
        await fetchBrowserPresets("setlists", pick.cid);
      }
    })();
    return () => { cancelled = true; };
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusColor =
    status === "live"
      ? "var(--forge-green, #4ade80)"
      : status === "error"
      ? "var(--forge-red, #f87171)"
      : status === "connecting"
      ? "var(--forge-amber, #fbbf24)"
      : "var(--forge-dim, #666)";

  const sortedParams = [...params.values()].sort((a, b) => b.ts - a.ts);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        background: "#08080f",
        color: "#c8c8e0",
        fontFamily: "var(--font-mono, monospace)",
      }}
    >
      {/* header */}
      <header
        className="flex items-center justify-between px-6 py-4 border-b"
        style={{ borderColor: "#14141f", background: "#0a0a12" }}
      >
        <h1
          className="text-sm font-mono tracking-widest"
          style={{ color: "var(--forge-ember)" }}
        >
          STADIUM MONITOR
        </h1>
        <Link
          href="/forge"
          className="text-xs font-mono tracking-widest px-3 py-1.5 rounded transition-colors"
          style={{ color: "var(--forge-ember, var(--forge-ember))", border: "1px solid color-mix(in srgb, var(--forge-ember) 35%, transparent)" }}
        >
          ← FORGE
        </Link>
      </header>

      <div className="flex flex-1 min-h-0">
      <aside
        className="shrink-0 hidden md:block"
        style={{ width: 320, overflow: "hidden", height: "calc(100vh - 57px)", position: "sticky", top: 0, borderRight: "1px solid var(--forge-border)" }}
      >
        <div
          className="flex flex-col h-full"
          style={{ background: "var(--forge-dark)" }}
        >
          {/* browser header + tabs */}
          <div className="flex flex-wrap items-center border-b" style={{ borderColor: "color-mix(in srgb, var(--forge-ember) 20%, transparent)" }}>
            <span
              className="px-4 py-2.5 text-xs font-mono tracking-widest"
              style={{ color: "var(--forge-ember,var(--forge-ember))", order: 1, flex: 1 }}
            >
              PRESETS
            </span>
            <div className="flex w-full" style={{ order: 3, borderTop: "1px solid var(--forge-border)" }}>
              {(["factory", "user", "setlists"] as BrowserTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => { setBrowserTab(tab); setBrowserCidStack([]); fetchBrowserPresets(tab); }}
                  className="flex-1 px-1 py-2 text-xs font-mono tracking-wider transition-colors"
                  style={
                    browserTab === tab
                      ? {
                          background: "color-mix(in srgb, var(--forge-ember) 22%, transparent)",
                          borderBottom: "2px solid var(--forge-ember,var(--forge-ember))",
                          color: "var(--forge-ember,var(--forge-ember))",
                        }
                      : {
                          color: "rgba(255,255,255,0.35)",
                          borderBottom: "2px solid transparent",
                        }
                  }
                >
                  {tab.toUpperCase()}
                </button>
              ))}
            </div>
            {/* breadcrumb for drill-down */}
            {browserCidStack.length > 0 && (
              <div className="flex items-center gap-1 w-full px-4 py-1.5 text-xs font-mono overflow-hidden whitespace-nowrap" style={{ order: 4, borderTop: "1px solid var(--forge-border)" }}>
                <button
                  onClick={() => browserNavBack(0)}
                  className="opacity-40 hover:opacity-80 transition-opacity"
                  style={{ color: "var(--forge-ember,var(--forge-ember))" }}
                >
                  {browserTab.toUpperCase()}
                </button>
                {browserCidStack.map((crumb, ci) => (
                  <span key={ci} className="flex items-center gap-1">
                    <span className="opacity-25">/</span>
                    <button
                      onClick={() => browserNavBack(ci + 1)}
                      className="transition-opacity"
                      style={{
                        color: ci === browserCidStack.length - 1 ? "var(--forge-ember,var(--forge-ember))" : undefined,
                        opacity: ci === browserCidStack.length - 1 ? 1 : 0.5,
                      }}
                    >
                      {crumb.label.slice(0, 20)}
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="px-3 flex items-center gap-2" style={{ order: 2 }}>
              {browserPresets.length > 0 && (
                <span className="text-xs font-mono opacity-40">{browserPresets.length} items</span>
              )}
              <button
                onClick={() => browserCidStack.length > 0
                  ? fetchBrowserPresets(browserTab, browserCidStack[browserCidStack.length - 1].cid)
                  : fetchBrowserPresets(browserTab)
                }
                disabled={browserLoading}
                className="px-3 py-1.5 text-xs font-mono tracking-widest rounded transition-colors"
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  opacity: browserLoading ? 0.5 : 1,
                }}
              >
                {browserLoading ? "LOADING…" : "FETCH"}
              </button>
            </div>
          </div>

          {/* search */}
          <div className="px-3 py-2">
            <input
              value={browserSearch}
              onChange={(e) => setBrowserSearch(e.target.value)}
              placeholder="Search presets"
              className="w-full px-3 py-2 text-sm outline-none"
              style={{ background: "var(--forge-iron)", border: "1px solid var(--forge-border)", color: "var(--forge-text)", borderRadius: 999 }}
            />
          </div>
          {/* browser body */}
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
            {browserError && !browserLoading && (
              <div className="px-4 py-3 text-xs font-mono" style={{ color: "#f87171" }}>
                {browserError}
                {browserRaw && (
                  <details className="mt-2">
                    <summary className="cursor-pointer opacity-50">raw msgpack</summary>
                    <pre
                      className="mt-1 text-xs overflow-x-auto"
                      style={{ maxHeight: 160, overflowY: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all", opacity: 0.6 }}
                    >
                      {browserRaw}
                    </pre>
                  </details>
                )}
              </div>
            )}
            {browserLoading && (
              <div className="flex items-center justify-center h-24 text-xs font-mono opacity-40">
                querying device…
              </div>
            )}
            {!browserLoading && !browserError && browserPresets.length === 0 && (
              <div className="flex items-center justify-center h-24 text-xs font-mono opacity-30">
                click FETCH to load list
              </div>
            )}
            {!browserLoading && browserPresets.length > 0 && (
              <table className="w-full text-xs font-mono" style={{ borderCollapse: "collapse" }}>
                <tbody>
                  {browserPresets.map((p, i) => ({ p, i })).filter(({ p }) => !browserSearch || (p.name || "").toLowerCase().includes(browserSearch.toLowerCase())).map(({ p, i }) => {
                    const isActive = p.cid === activeCid;
                    return (
                      <tr
                        key={p.cid}
                        style={{
                          borderBottom: "1px solid rgba(255,255,255,0.04)",
                          background: isActive ? "color-mix(in srgb, var(--forge-ember) 18%, transparent)" : i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)",
                          cursor: "pointer",
                          transition: "background 0.15s",
                        }}
                        onClick={() => browserTab === "setlists" && browserCidStack.length < 1 ? drillIntoBrowserEntry(p) : loadFromBrowser(p)}
                      >
                        <td
                          className="px-3 py-1.5 text-right"
                          style={{ color: "rgba(255,255,255,0.25)", width: 48, userSelect: "none" }}
                        >
                          {browserTab === "setlists" && browserCidStack.length < 1 ? "" : `${Math.floor(i / 4) + 1}${'ABCD'[i % 4]}`}
                        </td>
                        <td
                          className="px-3 py-2"
                          style={{ fontSize: 13, color: isActive ? "var(--forge-ember,var(--forge-ember))" : "inherit" }}
                        >
                          {p.name || <span style={{ opacity: 0.3 }}>(unnamed)</span>}
                        </td>
                        
                        <td className="pr-3 text-right" style={{ width: 24, color: "var(--forge-faint)" }}>{browserTab === "setlists" && browserCidStack.length < 1 ? "›" : isActive ? "✓" : ""}</td>
                        {removableContainer != null && (
                          <td className="pr-2" style={{ width: 22 }}>
                            <button onClick={e => { e.stopPropagation(); void removeFromBrowser(p); }} title={browserTab === "user" ? "Delete this preset" : "Remove from setlist"}
                              style={{ border: "none", background: "transparent", color: "var(--forge-faint)", cursor: "pointer", fontSize: 13 }}>✕</button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {/* show raw debug if extraction failed but raw exists */}
            {!browserLoading && browserPresets.length === 0 && browserRaw && (
              <details className="px-4 py-2">
                <summary className="text-xs font-mono cursor-pointer opacity-40">raw decoded msgpack</summary>
                <pre
                  className="mt-1 text-xs font-mono overflow-x-auto"
                  style={{
                    maxHeight: 200,
                    overflowY: "auto",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-all",
                    color: "#fbbf24",
                    opacity: 0.7,
                  }}
                >
                  {browserRaw}
                </pre>
              </details>
            )}
          </div>
        </div>
      </aside>
      <main className="flex-1 min-w-0 flex flex-col gap-4 p-6">
        {/* connection bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs opacity-50">IP</label>
            <input
              value={ip}
              onChange={(e) => setIp(e.target.value)}
              className="px-2 py-1 text-sm rounded"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "inherit",
                width: 150,
              }}
              disabled={status === "live" || status === "connecting"}
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs opacity-50">PORTS</label>
            <input
              value={ports}
              onChange={(e) => setPorts(e.target.value)}
              className="px-2 py-1 text-sm rounded"
              style={{
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                color: "inherit",
                width: 110,
              }}
              disabled={status === "live" || status === "connecting"}
            />
          </div>
          {status !== "live" && status !== "connecting" ? (
            <button
              onClick={connect}
              className="px-4 py-1.5 text-xs font-mono tracking-widest rounded transition-colors"
              style={{
                background: "color-mix(in srgb, var(--forge-ember) 15%, transparent)",
                border: "1px solid color-mix(in srgb, var(--forge-ember) 50%, transparent)",
                color: "var(--forge-ember, var(--forge-ember))",
              }}
            >
              CONNECT
            </button>
          ) : (
            <button
              onClick={disconnect}
              className="px-4 py-1.5 text-xs font-mono tracking-widest rounded transition-colors"
              style={{
                background: "rgba(248,113,113,0.12)",
                border: "1px solid rgba(248,113,113,0.4)",
                color: "#f87171",
              }}
            >
              DISCONNECT
            </button>
          )}
          <span className="text-xs font-mono" style={{ color: statusColor }}>
            {statusMsg || "—"}
          </span>
          {status === "live" && (
            <span className="text-xs opacity-40 ml-auto font-mono">
              {msgCount.toLocaleString()} msgs · {params.size} params
            </span>
          )}
        </div>

        {/* pending forge import banner */}
        {pendingImport && (
          <div
            className="flex flex-col gap-2 px-4 py-3 rounded"
            style={{ background: "rgba(74,222,128,0.08)", border: "1px solid rgba(74,222,128,0.4)" }}
          >
            <div className="flex items-start gap-3 flex-wrap">
              <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                <span className="text-xs font-mono tracking-widest" style={{ color: "#4ade80" }}>FORGE IMPORT READY</span>
                <span className="text-sm font-mono font-bold truncate">{pendingImport.presetName}</span>
                <span className="text-xs opacity-50 font-mono">Base: {pendingImport.basePresetName || "auto"} · Snapshots: {pendingImport.snapshots.map(s => s.name).join(", ")}</span>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={async () => {
                    setImportStatus("Applying to device…");
                    try {
                      const res = await fetch("/api/stadium/forge-apply", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          ip,
                          basePresetName: pendingImport.libraryPresetId ? "" : pendingImport.basePresetName,
                          libraryPresetId: pendingImport.libraryPresetId ?? undefined,
                          snapshots: pendingImport.snapshots,
                          skipLoad: !pendingImport.basePresetName && !pendingImport.libraryPresetId,
                        }),
                      });
                      const j = await res.json() as { ok: boolean; log?: string[]; error?: string; blobBytes?: number };
                      if (j.ok) {
                        setImportStatus(`Applied — ${j.blobBytes}b`);
                        setDevicePresetName(pendingImport.presetName);
                        localStorage.removeItem("helixforge_pending_import");
                        setPendingImport(null);
                      } else {
                        setImportStatus(`ERR: ${j.error}`);
                      }
                    } catch (e) { setImportStatus(`ERR: ${String(e)}`); }
                  }}
                  className="px-3 py-1.5 text-xs font-mono font-bold rounded"
                  style={{ background: "#4ade80", color: "#000" }}
                >
                  PUSH TO DEVICE
                </button>
                <button
                  onClick={() => {
                    localStorage.removeItem("helixforge_pending_import");
                    setPendingImport(null);
                    setImportStatus("");
                  }}
                  className="px-3 py-1.5 text-xs font-mono rounded opacity-40 hover:opacity-70"
                  style={{ border: "1px solid rgba(255,255,255,0.2)" }}
                >
                  DISMISS
                </button>
              </div>
            </div>
            {importStatus && (
              <span className="text-xs font-mono" style={{ color: importStatus.startsWith("ERR") ? "#f87171" : "#4ade80" }}>
                {importStatus}
              </span>
            )}
          </div>
        )}

        {/* device status + snapshot switcher */}
        <div
          className="flex flex-wrap items-center gap-3 px-4 py-2 rounded-xl"
          style={{ background: "var(--forge-black)", border: "1px solid var(--forge-steel)" }}
        >
          <span className="text-xs font-mono opacity-40 tracking-widest">DEVICE:</span>
          <span className="text-xs font-mono" style={{ color: "var(--forge-ember,var(--forge-ember))" }}>
            {devicePresetName || (deviceCid !== null ? `CID ${deviceCid}` : "—")}
          </span>
          {deviceCid !== null && (
            <span className="text-xs font-mono opacity-30">#{deviceCid}</span>
          )}
          <div className="flex items-center gap-1 ml-2 flex-wrap">
            <span className="text-xs opacity-30 font-mono mr-1">SNAP:</span>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
              const snap = presetSnaps.find(s => s.si__ === i);
              const label = snap ? snap.name.slice(0, 11) : String(i + 1);
              const isActive = snapshotIdx === i;
              return (
                <button
                  key={i}
                  onClick={() => setSnapshotOnDevice(i)}
                  title={snap ? `${snap.name} — snapshot ${i}` : `Snapshot ${i + 1}`}
                  className="h-7 text-xs font-mono rounded transition-colors"
                  style={{
                    minWidth: snap ? "auto" : 28,
                    padding: snap ? "0 8px" : undefined,
                    width: snap ? undefined : 28,
                    ...(isActive
                      ? { background: "color-mix(in srgb, var(--forge-ember) 25%, transparent)", border: "1px solid var(--forge-ember)", color: "var(--forge-ember)", boxShadow: "0 0 10px color-mix(in srgb, var(--forge-ember) 30%, transparent)" }
                      : { background: "var(--forge-dark)", border: "1px solid var(--forge-iron)", color: "rgba(255,255,255,0.4)" })
                  }}
                >
                  {label}
                </button>
              );
            })}
            <button onClick={() => setEditingSnap(v => !v)} title="Rename, recolor or copy the current snapshot" className="h-7 px-2 text-xs font-mono rounded"
              style={{ background: "transparent", border: "1px solid var(--forge-iron)", color: editingSnap ? "var(--forge-ember)" : "rgba(255,255,255,0.5)" }}>✎</button>
          </div>
          {deviceCid !== null && (
            <button
              onClick={async () => {
                if (!confirm(`Save the current sound over "${devicePresetName || "CID " + deviceCid}" on the Helix? This replaces the saved preset.`)) return;
                setSavedMsg("saving…");
                try {
                  // use the preset the Helix says is loaded right now, not the id the page last stored
                  const live = await fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=server.active.preset.id`).then(x => x.json()) as { ok: boolean; value?: unknown };
                  const active = live.ok && !isNaN(Number(live.value)) ? Number(live.value) : deviceCid;
                  // A setlist entry is only a reference; the real preset sits in the user library (usually one id lower).
                  let cid = active;
                  try {
                    const ul = await fetch(`/api/stadium/contents?ip=${encodeURIComponent(ip)}&cid=-2`).then(x => x.json()) as { ok: boolean; presets?: PresetEntry[] };
                    const lib = ul.ok ? ul.presets ?? [] : [];
                    if (!lib.some(p => p.cid === active)) {
                      const refName = browserPresets.find(p => p.cid === active)?.name ?? devicePresetName;
                      const real = lib.find(p => p.cid === active - 1 && (!refName || p.name === refName));
                      if (real) cid = real.cid;
                    }
                  } catch { /* fall back to the loaded id */ }
                  const post = (address: string, typeTags: string, args: Array<number | { hex: string }>) => fetch("/api/stadium/send", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ip, port: "2002", address, typeTags, args, waitReply: true }),
                  }).then(x => x.json() as Promise<{ reply?: { args?: number[] } }>);
                  const j = await post("/SavePresetWithCID", "iiii", [saveSeq.current++, cid, 0, 3]);
                  await post("/SetContentAttrs", "iib", [saveSeq.current++, cid, { hex: "81a4636f6c7201" }]);
                  setSavedMsg(j.reply ? `saved #${cid} ✓` : "sent");
                } catch { setSavedMsg("save failed"); }
                setTimeout(() => setSavedMsg(""), 3000);
              }}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "color-mix(in srgb, var(--forge-ember) 18%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 50%, transparent)", color: "var(--forge-ember)" }}
            >{savedMsg || "SAVE PRESET"}</button>
          )}
          {deviceCid !== null && (
            <button onClick={() => void saveAsNew()} title="Save the current sound as a new preset in the open setlist" className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "transparent", border: "1px solid color-mix(in srgb, var(--forge-ember) 50%, transparent)", color: "var(--forge-ember)" }}>SAVE AS NEW</button>
          )}
          <button
            onClick={fetchDeviceStatus}
            disabled={statusFetching}
            className="ml-auto px-3 py-1 text-xs font-mono tracking-widest rounded transition-colors"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.12)",
              opacity: statusFetching ? 0.5 : 1,
            }}
          >
            {statusFetching ? "…" : "REFRESH"}
          </button>
          {editingSnap && snapshotIdx != null && (
            <SnapshotEditor ip={ip} snaps={presetSnaps} index={snapshotIdx} onChanged={() => readEditBufferRef.current()}
              onLocal={(i, patch) => setPresetSnaps(prev => prev.some(x => x.si__ === i) ? prev.map(x => x.si__ === i ? { ...x, ...patch } : x) : [...prev, { name: "", si__: i, colr: 1, ...patch }])}
              onClose={() => setEditingSnap(false)} />
          )}
        </div>

        {/* signal chain viewer — always visible when connected */}
        {status === "live" && (() => {
          const LINE_COLOR = "var(--forge-iron)";
          const LINE_W = 32;
          const BLK = 140; // block size

          const renderBlock = (slotIdx: number, block: unknown, key: string | number) => {
            if (!block || typeof block !== "object") return null;
            const b = block as Record<string, unknown>;
            const mdls = b["mdls"] as Array<Record<string, unknown>> | undefined;
            const modelId = Array.isArray(mdls) && mdls.length > 0 ? (mdls[0]["id__"] as number) : null;
            const isBypassed = b["enbl"] === 0 || b["enbl"] === false;
            const blockType = b["type"];
            const resolvedName = modelId != null ? modelNames[modelId] : undefined;
            const label = resolvedName ?? (modelId != null ? `mid:${modelId}` : blockType === 8 ? "INPUT" : blockType === 4 ? "OUTPUT" : `blk${slotIdx}`);
            const cat = getBlockCat(label);
            const catalogId = modelId != null ? modelCatalogIds[modelId] : undefined;
            const defEntry = catalogId ? MODEL_DEFS[catalogId] : undefined;
            const imgFile = defEntry?.img ?? null;
            const borderCol = isBypassed ? "var(--forge-iron)" : cat.border;
            return (
              <div key={key} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <div style={{
                  width: BLK, height: BLK, borderRadius: 22,
                  background: "#000",
                  border: `2px solid ${borderCol}`,
                  boxShadow: isBypassed ? "none" : `0 0 28px ${cat.border}40, inset 0 0 36px ${cat.border}0c`,
                  opacity: isBypassed ? 0.35 : 1,
                  display: "flex", flexDirection: "column",
                  alignItems: "center", justifyContent: "center", gap: 4,
                  flexShrink: 0, overflow: "hidden", position: "relative",
                }}>
                  {imgFile
                    ? <img src={`/helix-icons/${imgFile}`} alt={label} style={{ width: 116, height: 116, objectFit: "contain" }} />
                    : <span style={{ fontSize: 18, fontFamily: "monospace", fontWeight: "bold", color: borderCol, letterSpacing: "0.08em" }}>{cat.abbr}</span>
                  }
                </div>
                <span style={{
                  fontSize: 11, fontFamily: "monospace", color: isBypassed ? "var(--forge-metal)" : "rgba(255,255,255,0.85)",
                  textAlign: "center", lineHeight: 1.3, maxWidth: BLK, overflow: "hidden",
                  textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600,
                }}>
                  {resolvedName ?? (modelId != null ? `#${modelId}` : label)}
                </span>
              </div>
            );
          };

          // Empty slot placeholder for unoccupied grid positions
          const renderEmptySlot = () => (
            <div style={{
              width: BLK, height: BLK, borderRadius: 22,
              border: "1px dashed rgba(255,255,255,0.05)",
              flexShrink: 0,
            }} />
          );

          // Render a path at fixed slot positions (always 14 slots).
          // slotOffset: 0 for top arm (slots 0-13), 14 for bottom arm (slots 14-27 → displayed as 0-13).
          const renderPathRow = (chain: typeof presetSignalChain, slotOffset = 0) => {
            const MAX = 14;
            const slotMap = new Map(chain.map(e => [e.slotIdx - slotOffset, e]));
            return (
              <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
                {Array.from({ length: MAX }, (_, si) => {
                  const e = slotMap.get(si);
                  return (
                    <div key={si} style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
                      {e ? renderBlock(e.slotIdx, e.block, si) : renderEmptySlot()}
                      {si < MAX - 1 && <div style={{ width: LINE_W, height: 2, background: LINE_COLOR, flexShrink: 0 }} />}
                    </div>
                  );
                })}
              </div>
            );
          };

          // ── 4-row signal chain layout ─────────────────────────────────────
          // Each DSP (flow) has 2 arms: slots 0-13 (top arm) and 14-27 (bottom parallel arm).
          // flow[0] = DSP 1 (rows 1+2), flow[1] = DSP 2 (rows 3+4).
          // The bottom arm exists only when a Split block is used within that DSP.

          const isRealBlock = (block: unknown): boolean => {
            const b = block as Record<string, unknown>;
            const mdls = b["mdls"] as Array<Record<string, unknown>> | undefined;
            if (!Array.isArray(mdls) || mdls.length === 0) return false;
            const id = mdls[0]["id__"];
            if (typeof id !== "number" || id === 0) return false;
            const resolved = modelNames[id];
            if (resolved !== undefined && /^(none|no\s*cab)$/i.test(resolved)) return false;
            return true;
          };

          // DSP 1 (flow[0]): top arm = slots 0-13, bottom arm = slots 14-27
          const pathAReal      = presetSignalChain.filter(({ slotIdx }) => slotIdx < 14);
          const path1BFiltered = presetSignalChain.filter(({ slotIdx, block }) => slotIdx >= 14 && isRealBlock(block));

          // DSP 2 (flow[1]): sfg_ fallback (used when no HSP available)
          const path2AFiltered = presetSignalChainB.filter(({ slotIdx, block }) => slotIdx < 14 && isRealBlock(block));
          const path2BFiltered = presetSignalChainB.filter(({ slotIdx, block }) => slotIdx >= 14 && isRealBlock(block));

          // HSP topology for DSP 2 — more accurate than sfg_ (sfg_ omits amp blocks in DSP 2).
          // Skip "InputNone" routing connector; keep split, amps, cabs, join, fx, output.
          type HspBlk = { slot: number; model: string; name: string; type: string; path: number };
          const hspTop: HspBlk[] | null = hspDsp2
            ? hspDsp2.filter(b => b.path === 0 && !b.model.startsWith("P35_Input")).sort((a, b) => a.slot - b.slot)
            : null;
          const hspBot: HspBlk[] | null = hspDsp2
            ? hspDsp2.filter(b => b.path === 1).sort((a, b) => a.slot - b.slot)
            : null;

          const hasDSP1Split = path1BFiltered.length > 0;
          const hasDSP2      = hspDsp2
            ? (hspTop && hspTop.length > 0) || (hspBot && hspBot.length > 0)
            : path2AFiltered.length > 0 || path2BFiltered.length > 0;
          const hasDSP2Split = hspDsp2
            ? !!(hspBot && hspBot.length > 0)
            : path2BFiltered.length > 0;

          const UNIT = BLK + LINE_W;
          const BRIDGE_H = 44;

          const blockMatchesLabel = (block: unknown, re: RegExp) => {
            const b = block as Record<string, unknown>;
            const mdls = b["mdls"] as Array<Record<string, unknown>> | undefined;
            const modelId = Array.isArray(mdls) && mdls.length > 0 ? (mdls[0]["id__"] as number) : null;
            if (modelId == null) return false;
            return re.test(modelNames[modelId] ?? "") || re.test(modelCatalogIds[modelId] ?? "");
          };

          // Map HSP block type → category (guarantees correct colors for amps/cabs
          // even when the model name string doesn't match getBlockCat patterns)
          const hspTypeToCat = (type: string) => {
            switch (type) {
              case "amp": case "pre": return { border: "#e03030", bg: "#200808", abbr: "AMP" };
              case "cab": return { border: "#8f4f1a", bg: "#180c05", abbr: "CAB" };
              case "dist": return { border: "var(--forge-dim)", bg: "#180e03", abbr: "DIST" };
              case "delay": return { border: "#20c070", bg: "#061a0e", abbr: "DLY" };
              case "reverb": return { border: "#20a0c0", bg: "#061318", abbr: "REV" };
              case "split": return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "SPL" };
              case "join": return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "MRG" };
              case "input": return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "IN" };
              case "output": return { border: "var(--forge-faint)", bg: "var(--forge-dark)", abbr: "OUT" };
              default: return null;
            }
          };

          // Renderer for HSP-sourced blocks (uses model string directly, not numeric ID)
          const renderHspBlock = (hb: HspBlk, key: number | string) => {
            const name = modelDisplayName(hb.model) || hb.name;
            const cat  = hspTypeToCat(hb.type) ?? getBlockCat(name);
            const def  = lookupDef(hb.model);
            const img  = def?.img ?? null;
            return (
              <div key={key} style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:6, flexShrink:0 }}>
                <div style={{
                  width:BLK, height:BLK, borderRadius:22, background:"#000",
                  border:`2px solid ${cat.border}`,
                  boxShadow:`0 0 28px ${cat.border}40, inset 0 0 36px ${cat.border}0c`,
                  display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                  gap:4, flexShrink:0, overflow:"hidden",
                }}>
                  {img
                    ? <img src={`/helix-icons/${img}`} alt={name} style={{ width:116, height:116, objectFit:"contain" }} />
                    : <span style={{ fontSize:18, fontFamily:"monospace", fontWeight:"bold", color:cat.border, letterSpacing:"0.08em" }}>{cat.abbr}</span>
                  }
                </div>
                <span style={{
                  fontSize:11, fontFamily:"monospace", color:"rgba(255,255,255,0.85)",
                  textAlign:"center", lineHeight:1.3, maxWidth:BLK,
                  overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap", fontWeight:600,
                }}>{name}</span>
              </div>
            );
          };

          // Render an HSP-sourced row at fixed slot positions.
          // slotOffset: 0 for path=0 (slots 0-13), 14 for path=1 (slots 14-27 → displayed as 0-13).
          const renderHspRow = (blocks: HspBlk[], slotOffset = 0) => {
            const MAX = 14;
            const slotMap = new Map(blocks.map(b => [b.slot - slotOffset, b]));
            return (
              <div style={{ display:"flex", alignItems:"center", gap:0 }}>
                {Array.from({ length: MAX }, (_, si) => {
                  const hb = slotMap.get(si);
                  return (
                    <div key={si} style={{ display:"flex", alignItems:"center", flexShrink:0 }}>
                      {hb ? renderHspBlock(hb, si) : renderEmptySlot()}
                      {si < MAX - 1 && <div style={{ width:LINE_W, height:2, background:LINE_COLOR, flexShrink:0 }} />}
                    </div>
                  );
                })}
              </div>
            );
          };

          // Find split/join SLOT NUMBERS in each DSP's top arm (for bridge x-position).
          // Using slot numbers (not array indices) so bridge aligns with the fixed grid.
          const dsp1SplitSlot = pathAReal.find(({ block }) => blockMatchesLabel(block, /split/i))?.slotIdx ?? -1;
          const dsp1JoinSlot  = pathAReal.find(({ block }) => blockMatchesLabel(block, /\bjoin\b|merge/i))?.slotIdx ?? -1;
          const dsp2SplitSlot = hspTop
            ? (hspTop.find(b => /split/i.test(b.name) || /AppDSPSplit/.test(b.model))?.slot ?? -1)
            : (path2AFiltered.find(({ block }) => blockMatchesLabel(block, /split/i))?.slotIdx ?? -1);
          const dsp2JoinSlot  = hspTop
            ? (hspTop.find(b => /\bjoin\b|merge/i.test(b.name) || /AppDSPJoin|AppDSPMixer/.test(b.model))?.slot ?? -1)
            : (path2AFiltered.find(({ block }) => blockMatchesLabel(block, /\bjoin\b|merge/i))?.slotIdx ?? -1);

          const renderBridge = (splitSlot: number, joinSlot: number) => {
            const splitCX = splitSlot * UNIT + BLK / 2 - 1;
            const joinCX  = joinSlot >= 0 ? joinSlot * UNIT + BLK / 2 - 1 : -1;
            return (
              <div style={{ position: "relative", height: BRIDGE_H, flexShrink: 0 }}>
                <div style={{ position: "absolute", left: splitCX, top: 0, width: 2, height: BRIDGE_H, background: LINE_COLOR }} />
                {joinCX >= 0 && (
                  <div style={{ position: "absolute", left: joinCX, top: 0, width: 2, height: BRIDGE_H, background: LINE_COLOR }} />
                )}
              </div>
            );
          };

          const dsp2TopLen = hspTop ? hspTop.length : path2AFiltered.length;
          const dsp2BotLen = hspBot ? hspBot.length : path2BFiltered.length;
          const totalBlocks = pathAReal.length + path1BFiltered.length + dsp2TopLen + dsp2BotLen;

          return (
            <div className="flex flex-col rounded-xl overflow-hidden" style={{ background: "#000", border: "1px solid var(--forge-steel)" }}>
              {/* header */}
              <div className="flex items-center gap-3 px-4 py-2 border-b" style={{ borderColor: "var(--forge-dark)" }}>
                <span className="text-xs font-mono tracking-widest" style={{ color: "#3a3a58" }}>SIGNAL CHAIN</span>
                {totalBlocks > 0 && (
                  <span className="text-xs font-mono" style={{ color: "#252538" }}>
                    {totalBlocks} blocks{hasDSP2 ? " · 2 DSP" : ""}
                  </span>
                )}
                <button
                  onClick={readEditBuffer}
                  disabled={readingBuffer}
                  className="px-4 py-1 text-xs font-mono font-bold rounded tracking-widest transition-all"
                  style={{
                    background: readingBuffer ? "color-mix(in srgb, var(--forge-ember) 10%, transparent)" : "color-mix(in srgb, var(--forge-ember) 22%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--forge-ember) 60%, transparent)",
                    color: "var(--forge-ember)",
                    opacity: readingBuffer ? 0.6 : 1,
                  }}
                >
                  {readingBuffer ? "READING…" : "⟳ READ DEVICE"}
                </button>
                {(["undo", "redo"] as const).map(cmd => (
                  <button key={cmd} onClick={() => sendHistory(cmd)} title={cmd === "undo" ? "Undo the last change on the Helix" : "Redo"}
                    className="px-3 py-1 text-xs font-mono font-bold rounded tracking-widest"
                    style={{ background: "transparent", border: "1px solid var(--forge-border)", color: "var(--forge-text)", cursor: "pointer" }}
                  >{cmd === "undo" ? "↶ UNDO" : "↷ REDO"}</button>
                ))}
                {isDirty() && (
                  <span className="text-xs font-mono px-2 py-0.5 rounded" style={{ background: "rgba(255,215,0,0.12)", border: "1px solid rgba(255,215,0,0.35)", color: "#ffd700" }}>
                    ● UNSAVED CHANGES
                  </span>
                )}
                {isDirty() && (
                  <button
                    onClick={pushChainToDevice}
                    disabled={pushingChain}
                    className="text-xs font-mono px-2 py-0.5 rounded"
                    style={{ background: "color-mix(in srgb, var(--forge-ember) 18%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 50%, transparent)", color: "var(--forge-ember)", opacity: pushingChain ? 0.5 : 1, cursor: pushingChain ? "default" : "pointer" }}
                  >{pushingChain ? "PUSHING…" : "PUSH TO DEVICE"}</button>
                )}
                {chainPushStatus && (
                  <span className="text-xs font-mono" style={{ color: chainPushStatus.startsWith("ERR") ? "#ef4444" : "#4ade80" }}>
                    {chainPushStatus}
                  </span>
                )}
                {isDirty() && (
                  <button
                    onClick={() => { setDsp1EditMap(new Map(origDsp1Map)); setDsp2EditMap(new Map(origDsp2Map)); }}
                    className="text-xs font-mono"
                    style={{ color: "rgba(255,215,0,0.5)", cursor: "pointer" }}
                  >RESET</button>
                )}
                {presetSignalChain.length > 0 && !showSaveAs && (
                  <button
                    onClick={() => { setSaveAsName(devicePresetName || "My Preset"); setShowSaveAs(true); setSaveAsStatus(""); }}
                    className="text-xs font-mono px-2 py-0.5 rounded"
                    style={{ background: "rgba(99,102,241,0.18)", border: "1px solid rgba(99,102,241,0.5)", color: "#818cf8", cursor: "pointer" }}
                  >SAVE AS USER PRESET</button>
                )}
                {showSaveAs && (
                  <span className="flex items-center gap-1">
                    <input
                      type="text"
                      value={saveAsName}
                      onChange={e => setSaveAsName(e.target.value)}
                      onKeyDown={e => { if (e.key === "Enter") saveAsNewPreset(saveAsName); if (e.key === "Escape") setShowSaveAs(false); }}
                      className="text-xs font-mono px-2 py-0.5 rounded"
                      style={{ background: "var(--forge-dark)", border: "1px solid rgba(99,102,241,0.6)", color: "#e0e0ff", width: 180, outline: "none" }}
                      autoFocus
                    />
                    <button
                      onClick={() => saveAsNewPreset(saveAsName)}
                      disabled={savingAsNew}
                      className="text-xs font-mono px-2 py-0.5 rounded"
                      style={{ background: "rgba(99,102,241,0.3)", border: "1px solid rgba(99,102,241,0.7)", color: "#818cf8", opacity: savingAsNew ? 0.5 : 1, cursor: savingAsNew ? "default" : "pointer" }}
                    >{savingAsNew ? "SAVING…" : "SAVE"}</button>
                    <button
                      onClick={() => setShowSaveAs(false)}
                      className="text-xs font-mono"
                      style={{ color: "rgba(255,255,255,0.3)", cursor: "pointer" }}
                    >✕</button>
                  </span>
                )}
                {saveAsStatus && (
                  <span className="text-xs font-mono" style={{ color: saveAsStatus.startsWith("ERR") ? "#ef4444" : "#4ade80" }}>
                    {saveAsStatus}
                  </span>
                )}
                {presetSignalChain.length > 0 && (
                  <button
                    onClick={() => { setPresetSignalChain([]); setPresetSignalChainB([]); setHspDsp2(null); setModelNames({}); setModelCatalogIds({}); }}
                    className="ml-auto text-xs font-mono hover:opacity-100 transition-opacity"
                    style={{ color: "#2e2e48", opacity: 0.5 }}
                  >CLEAR</button>
                )}
              </div>

              {/* paths */}
              <div className="overflow-x-auto" style={{ scrollbarWidth: "thin", scrollbarColor: "var(--forge-iron) transparent" }}>
                <div style={{ position: "relative", display: dsp1EditMap ? "block" : "inline-flex", flexDirection: "column", gap: 0, padding: "20px 24px", minWidth: dsp1EditMap ? 0 : "max-content" }}>

                  {dsp1EditMap ? (
                    <SignalChainEditor
                      dsp1Map={dsp1EditMap}
                      dsp2Map={dsp2EditMap ?? new Map()}
                      origDsp1Map={origDsp1Map}
                      origDsp2Map={origDsp2Map}
                      modelDefs={MODEL_DEFS}
                      onSwap={handleChainSwap}
                      onDelete={handleChainDelete}
                      onEditBlock={handleChainEditBlock}
                      onSelectEmpty={setSelectedSlotId}
                      inputIcon={ioBlockIcon((presetSignalChain.find(e => e.slotIdx === 0)?.block as { mdls?: Array<{ id__?: number }> } | undefined)?.mdls?.[0]?.id__)}
                      selectedTerminal={selectedSlotId ? null : ioSel}
                      onSelectTerminal={(flow, slot) => { setSelectedSlotId(null); setIoSel({ flow, slot }); }}
                      onToggleBypass={toggleBlockBypass}
                      selectedSlotId={selectedSlotId}
                    />
                  ) : (
                    <>
                      {/* ── DSP 1 Row 1 ── */}
                      {pathAReal.length > 0 && renderPathRow(pathAReal)}
                      {hasDSP1Split && dsp1SplitSlot >= 0 && renderBridge(dsp1SplitSlot, dsp1JoinSlot)}
                      {hasDSP1Split && renderPathRow(path1BFiltered, 14)}
                      {pathAReal.length > 0 && hasDSP2 && (
                        <div style={{ height: 1, background: "var(--forge-steel)", margin: "16px 0", flexShrink: 0 }} />
                      )}
                      {hasDSP2 && (hspTop && hspTop.length > 0
                        ? renderHspRow(hspTop)
                        : path2AFiltered.length > 0 && renderPathRow(path2AFiltered)
                      )}
                      {hasDSP2Split && dsp2SplitSlot >= 0 && renderBridge(dsp2SplitSlot, dsp2JoinSlot)}
                      {hasDSP2Split && (hspBot && hspBot.length > 0
                        ? renderHspRow(hspBot, 14)
                        : renderPathRow(path2BFiltered, 14)
                      )}
                    </>
                  )}

                </div>
              </div>

              {selectedBlock && dsp1EditMap && (
                <BlockInspector
                  key={selectedSlotId + ':' + selectedBlock.model}
                  block={selectedBlock}
                  onParamChange={selectedParams ? sendParam : undefined}
                  pedals={pedals}
                  onSnapToggle={snapToggle}
                  onPedalAssign={pedalAssign}
                  onPedalBounds={pedalBounds}
                  onPedalBehavior={pedalBehavior}
                  allModels={ALL_MODELS}
                  params={selectedParams}
                  names={(paramNames as Record<string, Record<string, string>>)[selectedBlock.model]}
                  onReplace={replaceSelected}
                  onToggleBypass={toggleSelectedBypass}
                  onClose={() => setSelectedSlotId(null)}
                />
              )}
              <IoBlocksPanel ip={ip} chainA={presetSignalChain} chainB={presetSignalChainB} liveVals={liveVals} onChanged={() => readEditBufferRef.current()}
                sel={selectedSlotId ? null : ioSel} setSel={setIoSel} />
              {dsp1EditMap && (
                <FootswitchPanel
                  ip={ip}
                  refreshKey={presetSignalChain}
                  onChanged={() => readEditBufferRef.current()}
                  blockInfo={Object.fromEntries([
                    ...[...dsp1EditMap].map(([sl, b]) => [`0:${sl}`, { name: b.name, color: ledColorOf(b.model) }]),
                    ...[...(dsp2EditMap ?? new Map<number, EditableBlock>())].map(([sl, b]) => [`1:${sl}`, { name: b.name, color: ledColorOf(b.model) }]),
                  ])}
                />
              )}
              <TunerPanel ip={ip} hz={params.get("10:796")?.vals?.[0]} />
              <GlobalSettings ip={ip} />
            </div>
          );
        })()}

        {/* stomp debug — only when extraction finds nothing */}
        {stompDebug && stompDebug.stompCount === 0 && (
          <div className="px-3 py-2 rounded text-xs font-mono break-all" style={{ background: "var(--forge-dark)", border: "1px solid #2a1a1a", color: "var(--forge-ember)" }}>
            STOMP DEBUG — 0 sources found · blob keys: {stompDebug.topKeys.join(" · ")}
            {stompDebug.sampleSource && <span> · sample: {JSON.stringify(stompDebug.sampleSource)}</span>}
          </div>
        )}

        {/* visual pedalboard — show whenever a preset has been read */}
        {presetSignalChain.length > 0 && (
          <Pedalboard
            stomps={presetStomps}
            ip={ip}
            devicePresetName={devicePresetName}
            stompMap={stompMap}
            onStompsChange={setPresetStomps}
          />
        )}

        {/* capture + send bar */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={toggleCapture}
            className="px-3 py-1 text-xs font-mono tracking-widest rounded transition-colors"
            style={capturing
              ? { background: "rgba(248,113,113,0.18)", border: "1px solid rgba(248,113,113,0.5)", color: "#f87171" }
              : { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)", color: "inherit" }}
          >
            {capturing ? `■ STOP (${captured.length})` : "● CAPTURE"}
          </button>
          {captured.length > 0 && (
            <button
              onClick={downloadCapture}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.35)", color: "#4ade80" }}
            >
              ↓ JSON ({captured.length} cmds)
            </button>
          )}
          <div className="flex items-center gap-2 ml-auto">
            <span className="text-xs opacity-40 font-mono">SEND:</span>
            <button onClick={() => sendCmd("/heartbeat", "iii", [65535, -1, 1])}
              className="px-2 py-1 text-xs font-mono rounded"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}>
              heartbeat
            </button>
            <button onClick={() => sendCmd("/setParamValue", "iiiff", [66050, -1, 0, 4, 0.5])}
              className="px-2 py-1 text-xs font-mono rounded"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}>
              test param
            </button>
            {sendStatus && (
              <span className="text-xs font-mono" style={{ color: sendStatus.startsWith("error") ? "#f87171" : "#4ade80" }}>
                {sendStatus}
              </span>
            )}
          </div>
        </div>

        {/* replay bar */}
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs opacity-40 font-mono">REPLAY:</span>
          <label
            className="px-3 py-1 text-xs font-mono tracking-widest rounded cursor-pointer"
            style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)" }}
          >
            {replayName ? replayName.slice(0, 32) : "load capture…"}
            <input type="file" accept=".json" className="hidden" onChange={loadReplayFile} />
          </label>
          {replayFile && (
            <button
              onClick={sendReplay}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "rgba(74,222,128,0.12)", border: "1px solid rgba(74,222,128,0.4)", color: "#4ade80" }}
            >
              ▶ SEND TO {ip}
            </button>
          )}
          {replayStatus && (
            <span className="text-xs font-mono" style={{ color: replayStatus.startsWith("error") || replayStatus === "invalid JSON" ? "#f87171" : "#4ade80" }}>
              {replayStatus}
            </span>
          )}
        </div>

        {/* load preset by CID */}
        <div
          className="flex flex-wrap items-center gap-3 px-4 py-3 rounded"
          style={{ background: "color-mix(in srgb, var(--forge-ember) 6%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 25%, transparent)" }}
        >
          <span className="text-xs font-mono tracking-widest" style={{ color: "var(--forge-ember,var(--forge-ember))" }}>LOAD PRESET:</span>
          <div className="flex items-center gap-1.5">
            <label className="text-xs opacity-50 font-mono">REQ ID</label>
            <input
              value={reqIdInput}
              onChange={(e) => setReqIdInput(e.target.value)}
              className="px-2 py-1 text-xs rounded font-mono w-16"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "inherit" }}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-xs opacity-50 font-mono">CID</label>
            <input
              value={cidInput}
              onChange={(e) => setCidInput(e.target.value)}
              className="px-2 py-1 text-xs rounded font-mono w-20"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "inherit" }}
            />
          </div>
          <button
            onClick={() => loadPresetByCid(parseInt(cidInput, 10), parseInt(reqIdInput, 10))}
            className="px-3 py-1 text-xs font-mono tracking-widest rounded"
            style={{ background: "color-mix(in srgb, var(--forge-ember) 20%, transparent)", border: "1px solid color-mix(in srgb, var(--forge-ember) 60%, transparent)", color: "var(--forge-ember,var(--forge-ember))" }}
          >
            SEND /LoadPresetWithCID
          </button>
          <span className="text-xs opacity-40 font-mono">quick:</span>
          {([["Nashville", 176], ["Try 105", 105], ["Try 1", 1]] as [string, number][]).map(([name, cid]) => (
            <button
              key={cid}
              onClick={() => { setCidInput(String(cid)); loadPresetByCid(cid, parseInt(reqIdInput, 10)); }}
              className="px-2 py-1 text-xs font-mono rounded"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}
            >
              {name} ({cid})
            </button>
          ))}
          {loadStatus && (
            <span className="text-xs font-mono ml-auto" style={{ color: loadStatus.startsWith("error") ? "#f87171" : "#4ade80" }}>
              {loadStatus}
            </span>
          )}
        </div>

        {/* command center */}
        <CommandCenter ip={ip} />

        {/* raw query console */}
        <div
          className="flex flex-col gap-2 px-4 py-3 rounded"
          style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.1)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono tracking-widest opacity-50">QUERY:</span>
            <input
              value={queryAddr}
              onChange={(e) => setQueryAddr(e.target.value)}
              placeholder="/GetContainerContents"
              className="px-2 py-1 text-xs rounded font-mono flex-1"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "inherit", minWidth: 200 }}
            />
            <input
              value={queryTags}
              onChange={(e) => setQueryTags(e.target.value)}
              placeholder="tags e.g. ii"
              className="px-2 py-1 text-xs rounded font-mono w-20"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "inherit" }}
            />
            <input
              value={queryArgs}
              onChange={(e) => setQueryArgs(e.target.value)}
              placeholder="args e.g. 1,0"
              className="px-2 py-1 text-xs rounded font-mono w-28"
              style={{ background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", color: "inherit" }}
            />
            <button
              onClick={() => sendQuery(queryAddr, queryTags, queryArgs)}
              disabled={queryPending}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.2)", opacity: queryPending ? 0.5 : 1 }}
            >
              {queryPending ? "…" : "SEND + READ"}
            </button>
            <button
              onClick={scanContainers}
              disabled={scanning}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "rgba(251,191,36,0.1)", border: "1px solid rgba(251,191,36,0.4)", color: "#fbbf24", opacity: scanning ? 0.5 : 1 }}
            >
              {scanning ? "SCANNING…" : "SCAN CIDs"}
            </button>
            <button
              onClick={async () => {
                setQueryPending(true);
                setQueryResult("decoding edit buffer…");
                try {
                  const res = await fetch(`/api/stadium/editbuffer?ip=${encodeURIComponent(ip)}`);
                  const j = await res.json() as { ok: boolean; presetCid?: number; blobLen?: number; msgpackOffset?: number; prefix?: string; rawBlob?: string; data?: unknown; error?: string; hex64?: string };
                  if (!j.ok) {
                    setQueryResult(`ERROR: ${j.error}\nhex: ${j.hex64 ?? "none"}`);
                  } else {
                    // Store raw blob for round-trip write
                    if (j.rawBlob) setEditBlobB64(j.rawBlob);
                    // Extract named snapshots from cg__.entt.snps
                    try {
                      const d = j.data as Record<string, unknown>;
                      const entt = (d?.['cg__'] as Record<string, unknown>)?.['entt'] as Record<string, unknown>;
                      const snpsRaw = entt?.['snps'] as unknown[] | undefined;
                      if (Array.isArray(snpsRaw) && snpsRaw.length > 0) {
                        const snaps = snpsRaw
                          .filter(s => s && typeof s === 'object')
                          .map(s => {
                            const so = s as Record<string, unknown>;
                            return { name: String(so['name'] ?? ''), si__: Number(so['si__'] ?? 0), colr: Number(so['colr'] ?? 0) };
                          })
                          .sort((a, b) => a.si__ - b.si__);
                        setPresetSnaps(snaps);
                      }
                    } catch { /* ignore — snapshots optional */ }
                    // Extract signal chain from sfg_.flow[0..1].blks (alternating [slot_idx, blockObj, ...])
                    try {
                      const d = j.data as Record<string, unknown>;
                      const flowArr = (d?.['sfg_'] as Record<string, unknown>)?.['flow'] as unknown[] | undefined;
                      const parseFlow = (pathObj: unknown): Array<{slotIdx: number; block: unknown}> => {
                        const blks = (pathObj as Record<string, unknown>)?.['blks'] as unknown[] | undefined;
                        if (!Array.isArray(blks)) return [];
                        const pairs: Array<{slotIdx: number; block: unknown}> = [];
                        for (let bi = 0; bi + 1 < blks.length; bi += 2)
                          pairs.push({ slotIdx: Number(blks[bi]), block: blks[bi + 1] });
                        return pairs;
                      };
                      if (Array.isArray(flowArr) && flowArr.length > 0) {
                        const pathA = parseFlow(flowArr[0]);
                        const pathB = flowArr.length > 1 ? parseFlow(flowArr[1]) : [];
                        setPresetSignalChain(pathA);
                        setPresetSignalChainB(pathB);
                        // Resolve model names from .hsp file correlation
                        const allPairs = [...pathA, ...pathB];
                        const slotPayload = allPairs.flatMap(({ slotIdx, block }) => {
                          const b = block as Record<string, unknown>;
                          const mdls = b?.['mdls'] as Array<Record<string, unknown>> | undefined;
                          const modelId = Array.isArray(mdls) && mdls.length > 0 ? mdls[0]['id__'] as number : null;
                          return modelId != null ? [{ slot: slotIdx, modelId }] : [];
                        });
                        if (slotPayload.length > 0 && devicePresetName) {
                          fetch("/api/stadium/resolve-models", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ presetName: devicePresetName, slots: slotPayload }),
                          }).then(r => r.json()).then((nm: { ok: boolean; names?: Record<number, string>; catalogIds?: Record<number, string> }) => {
                            if (nm.ok && nm.names) setModelNames(nm.names);
                            if (nm.ok && nm.catalogIds) setModelCatalogIds(nm.catalogIds);
                          }).catch(() => { /* non-critical */ });
                        }
                      }
                    } catch { /* ignore */ }
                    // Extract stomp footswitch labels from pm__ (both stomp.a and stomp.b)
                    try {
                      const d = j.data as Record<string, unknown>;
                      const pm = d?.['pm__'] as unknown[] | undefined;
                      if (Array.isArray(pm)) {
                        const slotMap = new Map<number, {label: string; color: number}>();
                        for (const entry of pm) {
                          if (!entry || typeof entry !== 'object') continue;
                          const e = entry as Record<string, unknown>;
                          const key = String(e['key_'] ?? '');
                          const val = e['val_'];
                          const m = key.match(/^preset\.floorboard\.stomp\.(a|b)\.(\d+)\.(label|color)$/);
                          if (m) {
                            const bankOffset = m[1] === 'b' ? 12 : 0;
                            const s = parseInt(m[2], 10) + bankOffset;
                            const cur = slotMap.get(s) ?? { label: '', color: 0 };
                            if (m[3] === 'label') cur.label = String(val ?? '');
                            if (m[3] === 'color') cur.color = Number(val ?? 0);
                            slotMap.set(s, cur);
                          }
                        }
                        setPresetStomps(
                          [...slotMap.entries()]
                            .map(([slot, v]) => ({ slot, ...v }))
                            .sort((a, b) => a.slot - b.slot)
                        );
                      }
                    } catch { /* ignore */ }
                    setQueryResult(
                      `presetCid: ${j.presetCid}  blobLen: ${j.blobLen}  msgpackOffset: ${j.msgpackOffset}  prefix: ${j.prefix ?? "none"}\n\n` +
                      JSON.stringify(j.data, null, 2)
                    );
                  }
                } catch (e) {
                  setQueryResult(`fetch error: ${String(e)}`);
                } finally {
                  setQueryPending(false);
                }
              }}
              disabled={queryPending}
              className="px-3 py-1 text-xs font-mono tracking-widest rounded"
              style={{ background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.35)", color: "#4ade80", opacity: queryPending ? 0.5 : 1 }}
            >
              DECODE PRESET
            </button>
            {editBlobB64 && (
              <button
                onClick={async () => {
                  setPushStatus("pushing…");
                  try {
                    const res = await fetch(`/api/stadium/editbuffer`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ ip, rawBlob: editBlobB64 }),
                    });
                    const j = await res.json() as { ok: boolean; bytes?: number; blobBytes?: number; reply?: unknown; error?: string };
                    setPushStatus(j.ok ? `pushed ${j.blobBytes}b → reply: ${j.reply ? JSON.stringify(j.reply).slice(0, 60) : "none"}` : `ERR: ${j.error}`);
                  } catch (e) {
                    setPushStatus(String(e));
                  }
                  setTimeout(() => setPushStatus(""), 8000);
                }}
                disabled={queryPending}
                className="px-3 py-1 text-xs font-mono tracking-widest rounded"
                style={{ background: "rgba(251,191,36,0.12)", border: "1px solid rgba(251,191,36,0.4)", color: "#fbbf24", opacity: queryPending ? 0.5 : 1 }}
              >
                PUSH TO DEVICE
              </button>
            )}
            {pushStatus && (
              <span className="text-xs font-mono" style={{ color: pushStatus.startsWith("ERR") ? "#f87171" : "#4ade80", maxWidth: 320 }}>
                {pushStatus}
              </span>
            )}
            <span className="text-xs opacity-40 font-mono">quick:</span>
            {([
              ["/ProductInfoGet",        "i",  "1"],
              ["/EditBufferStateGet",    "i",  "1"],
              ["/GetContainerContents",  "ii", "1,-1"],
              ["/GetContainerContents",  "ii", "1,-2"],
              ["/GetContentRef",         "ii", "1,-1"],
              ["/PropertyValueGet",      "is", "1,server.active.preset.id"],
            ] as [string, string, string][]).map(([addr, tags, args], qi) => (
              <button
                key={qi}
                onClick={() => { setQueryAddr(addr); setQueryTags(tags); setQueryArgs(args); sendQuery(addr, tags, args); }}
                className="px-2 py-1 text-xs font-mono rounded opacity-60 hover:opacity-100"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}
              >
                {addr.replace("/Get","").replace("/","")}{args !== "1" ? ` (${args})` : ""}
              </button>
            ))}
          </div>
          {queryResult && (
            <pre
              className="text-xs font-mono p-3 rounded overflow-x-auto"
              style={{
                background: "rgba(0,0,0,0.4)",
                border: "1px solid rgba(255,255,255,0.06)",
                color: queryResult.startsWith("ERROR") ? "#f87171" : "#4ade80",
                maxHeight: 240,
                overflowY: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-all",
              }}
            >
              {queryResult}
            </pre>
          )}
        </div>

        {/* debug: event log + DSP params, tucked away */}
        <div>
          <button
            onClick={() => setShowDebug(v => !v)}
            className="px-4 py-2 text-xs rounded-full"
            style={{ background: "var(--forge-iron)", border: "1px solid var(--forge-border)", color: "var(--forge-muted)" }}
          >
            {showDebug ? "▾ Hide" : "▸ Show"} event log &amp; DSP params
          </button>
        </div>
        {showDebug && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4" style={{ minHeight: 0 }}>
          {/* param table */}
          <div
            className="rounded overflow-hidden flex flex-col"
            style={{ border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}
          >
            <div
              className="px-4 py-2 text-xs tracking-widest opacity-50 border-b flex justify-between"
              style={{ borderColor: "rgba(255,255,255,0.08)" }}
            >
              <span>DSP PARAMS</span>
              <span>{params.size}</span>
            </div>
            <div className="flex-1 overflow-y-auto">
              {sortedParams.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-xs opacity-30">
                  {status === "live" ? "waiting for /dspEvent…" : "not connected"}
                </div>
              ) : (
                <table className="w-full text-xs font-mono" style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                      <th className="text-left px-4 py-1.5 opacity-40 font-normal w-24">EID:MID</th>
                      <th className="text-left px-4 py-1.5 opacity-40 font-normal">VALS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedParams.map((p) => {
                      const age = Date.now() - p.ts;
                      const fresh = age < 800;
                      const display = p.vals.slice(0, 12);
                      const overflow = p.vals.length - display.length;
                      const nonZero = p.vals.some((v) => typeof v === "number" && v !== 0);
                      return (
                        <tr
                          key={`${p.eid}:${p.mid}`}
                          style={{
                            borderBottom: "1px solid rgba(255,255,255,0.04)",
                            background: fresh ? "color-mix(in srgb, var(--forge-ember) 8%, transparent)" : undefined,
                            transition: "background 0.6s",
                          }}
                        >
                          <td
                            className="px-4 py-1.5 font-mono align-top"
                            style={{ color: "var(--forge-ember, var(--forge-ember))", whiteSpace: "nowrap" }}
                          >
                            {p.eid}:{p.mid}
                          </td>
                          <td className="px-4 py-1.5 align-top" style={{ opacity: nonZero ? 1 : 0.3 }}>
                            {display.map((v) =>
                              typeof v === "number" ? v.toFixed(4) : String(v)
                            ).join("  ")}
                            {overflow > 0 && (
                              <span className="opacity-40 ml-2">+{overflow} more</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* event log */}
          <div
            className="rounded overflow-hidden flex flex-col"
            style={{ border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}
          >
            <div
              className="px-4 py-2 text-xs tracking-widest opacity-50 border-b flex justify-between"
              style={{ borderColor: "rgba(255,255,255,0.08)" }}
            >
              <span>EVENT LOG</span>
              <button
                onClick={() => setLog([])}
                className="opacity-40 hover:opacity-80 transition-opacity"
              >
                CLEAR
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-0.5">
              {log.length === 0 ? (
                <div className="flex items-center justify-center h-32 text-xs opacity-30">
                  non-DSP events appear here
                </div>
              ) : (
                log.map((line, i) => (
                  <div key={i} className="text-xs opacity-70 font-mono leading-relaxed">
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        )}
      </main>
      </div>

      {/* ── Block picker modal for signal chain editing ── */}
      {chainPickerInfo && (
        <BlockPickerModal
          currentBlock={chainPickerInfo.block}
          allModels={ALL_MODELS}
          onSelect={handleChainModelSelect}
          onClose={() => setChainPickerInfo(null)}
        />
      )}
    </div>
  );
}
