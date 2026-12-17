'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  DndContext, DragOverlay, PointerSensor, TouchSensor,
  useSensor, useSensors, useDroppable, useDraggable,
  type DragStartEvent, type DragEndEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';

// ── Types ────────────────────────────────────────────────────────────────────

export interface EditableBlock {
  slot: number;
  dsp: 1 | 2;
  path: 0 | 1;
  model: string;
  name: string;
  type: string;
  bypassed: boolean;
  fixed?: boolean; // input / output / routing — displayed but not draggable
}

export type EditMap = Map<number, EditableBlock>;

// ── Constants (match page.tsx signal chain viewer) ───────────────────────────

const LINE_COLOR = 'rgba(255,255,255,0.42)';
const MAX_SLOTS = 14;

// ── Category colors ───────────────────────────────────────────────────────────

export function getCat(type: string, name: string): { border: string; abbr: string } {
  switch (type) {
    case 'amp': case 'pre':  return { border: '#e03030', abbr: 'AMP' };
    case 'cab':              return { border: '#8f4f1a', abbr: 'CAB' };
    case 'dist':             return { border: 'var(--forge-dim)', abbr: 'DIST' };
    case 'delay':            return { border: '#20c070', abbr: 'DLY' };
    case 'reverb':           return { border: '#20a0c0', abbr: 'REV' };
    case 'split':            return { border: 'var(--forge-faint)', abbr: 'SPL' };
    case 'join': case 'merge': return { border: 'var(--forge-faint)', abbr: 'MRG' };
    case 'input':            return { border: 'var(--forge-faint)', abbr: 'IN' };
    case 'output':           return { border: 'var(--forge-faint)', abbr: 'OUT' };
  }
  const l = name.toLowerCase();
  if (/\bamp\b|twin|deluxe|princeton|plexi|jcm|mesa|marshall|vox|friedman|dumble|rectif/.test(l)) return { border: '#e03030', abbr: 'AMP' };
  if (/\bcab\b/.test(l))                  return { border: '#8f4f1a', abbr: 'CAB' };
  if (/dist|fuzz|drive|overdrive|boost|screamer|rat\b|klon|muff/.test(l))              return { border: 'var(--forge-dim)', abbr: 'DIST' };
  if (/delay|echo|slapback/.test(l))      return { border: '#20c070', abbr: 'DLY' };
  if (/reverb|plate|hall|spring|room|cathedral/.test(l))                               return { border: '#20a0c0', abbr: 'REV' };
  if (/chorus/.test(l))                   return { border: '#4060e0', abbr: 'CHO' };
  if (/flanger/.test(l))                  return { border: '#6040c0', abbr: 'FLG' };
  if (/phaser/.test(l))                   return { border: '#8030b0', abbr: 'PHS' };
  if (/pitch|octav|whammy|harmony/.test(l)) return { border: '#9030c0', abbr: 'PCH' };
  if (/wah|filter/.test(l))              return { border: '#c0a000', abbr: 'WAH' };
  if (/compressor|comp\b|dynamics/.test(l)) return { border: '#40a040', abbr: 'CMP' };
  if (/\beq\b/.test(l))                  return { border: '#4070c0', abbr: 'EQ'  };
  if (/tremolo|trem\b/.test(l))          return { border: '#c040a0', abbr: 'TRM' };
  if (/volume|vol\b/.test(l))            return { border: 'var(--forge-muted)', abbr: 'VOL' };
  return { border: 'var(--forge-faint)', abbr: 'FX' };
}

// ── Stadium-style block icons (Block_*.png carry their own tile) ──────────────

export function blockIcon(type: string, name: string, model = '', cls = ''): string | null {
  const m = model;
  const c = cls.toLowerCase();
  const n = name.toLowerCase();
  const bass = c === 'bass' || /bass/i.test(m);

  // 1) decisive: model id / HSP type
  if (/_Preamp/i.test(m) || type === 'pre') return bass ? 'Block_Preamp_Bass.png' : 'Block_Preamp_Guitar.png';
  if (/_Cab/i.test(m) || type === 'cab') {
    if (/dual/i.test(m)) return 'Block_Cab_Dual.png';
    return /ir/i.test(c) || /CabMicIr/i.test(m) ? 'Block_Cab_Single.png' : 'Block_Cab_Single.png';
  }
  if (/_Amp/i.test(m) || type === 'amp') return bass ? 'Block_Amp_Bass.png' : 'Block_Amp_Guitar.png';

  // 2) model class (from helix-model-defs)
  const byCls: Record<string, string> = {
    'boost': 'Block_Dist_Boost', 'fuzz': 'Block_Dist_Fuzz', 'overdrive': 'Block_Dist_Overdrive',
    'distortion': 'Block_Dist_Distortion', 'bitcrusher': 'Block_Dist_Bitcrusher', 'megaphone': 'Block_Dist_Megaphone',
    'analog': 'Block_Delay_Analog', 'digital': 'Block_Delay_Digital', 'tape': 'Block_Delay_Tape',
    'multitap': 'Block_Delay_Multitap', 'sustain': 'Block_Delay_Sustain',
    'spaces': 'Block_Reverb_Spaces', 'plate': 'Block_Reverb_Plate', 'spring': 'Block_Reverb_Spring',
    'chorus': 'Block_Mod_Chorus', 'flanger/tape': 'Block_Mod_FlangerTape', 'phaser': 'Block_Mod_Phaser',
    'tremolo': 'Block_Mod_Tremolo', 'rotary': 'Block_Mod_Rotary', 'ring mod': 'Block_Mod_RingMod',
    'compress': 'Block_Dyn_Compressor', 'gate': 'Block_Dyn_Gate', 'swell': 'Block_Dyn_Swell',
    '3-band': 'Block_Dyn_3Band', 'feedbacker': 'Block_Dyn_Feedbacker',
    'graphic': 'Block_EQ_Graphic', 'parametric': 'Block_EQ_Parametric', 'tilt': 'Block_EQ_Tilt',
    'acoustic sim': 'Block_EQ_AcousticSim',
    'filter': 'Block_Filter', 'wah': 'Block_Wah',
    'pitch': 'Block_Pitch_Pitch', 'wham': 'Block_Pitch_Wham', 'synth': 'Block_Pitch_Synth',
    'generator': 'Block_Pitch_Generator', '12-string': 'Block_Pitch_12String',
    'gain': 'Block_VolPan_Gain', 'pan/image': 'Block_VolPan_PanImage', 'volume pedal': 'Block_VolPan_VolumePedal',
    'fx loop': 'Block_FXLoop_FXLoop', 'send': 'Block_FXLoop_Send', 'return': 'Block_FXLoop_Return',
    'mic pre': 'Block_Preamp_Mic',
  };
  if (byCls[c]) {
    if (c === 'special fx') return null;
    return byCls[c] + '.png';
  }
  if (c === 'special fx') return /verb|shimmer|space|hall/i.test(m + n) ? 'Block_Reverb_SpecialFX.png' : 'Block_Delay_SpecialFX.png';

  // 3) model-id keywords
  const k = (re: RegExp) => re.test(m);
  if (k(/Wah/i)) return 'Block_Wah.png';
  if (k(/Reverb|Verb/i)) return 'Block_Reverb_Spaces.png';
  if (k(/Delay|DL4/i)) return 'Block_Delay_Digital.png';
  if (k(/Dist|Drive|Fuzz|Boost/i)) return 'Block_Dist_Distortion.png';
  if (k(/VolPan|Volume/i)) return 'Block_VolPan_VolumePedal.png';
  if (k(/Chorus|Flanger|Phaser|Trem|Rotary|Vibrato/i)) return 'Block_Mod_Chorus.png';
  if (k(/Comp|Gate/i)) return 'Block_Dyn_Compressor.png';
  if (k(/EQ/i)) return 'Block_EQ_Parametric.png';
  if (k(/Pitch|Octav|Synth/i)) return 'Block_Pitch_Pitch.png';

  // 4) name keywords (last resort)
  const has = (re: RegExp) => re.test(n);
  if (has(/wah/)) return 'Block_Wah.png';
  if (has(/fuzz|muff/)) return 'Block_Dist_Fuzz.png';
  if (has(/boost/)) return 'Block_Dist_Boost.png';
  if (has(/drive|screamer|overdrive|od\b/)) return 'Block_Dist_Overdrive.png';
  if (has(/dist/)) return 'Block_Dist_Distortion.png';
  if (has(/delay|echo/)) return 'Block_Delay_Digital.png';
  if (has(/reverb|plate|hall|room/)) return 'Block_Reverb_Spaces.png';
  if (has(/spring/)) return 'Block_Reverb_Spring.png';
  if (has(/chorus/)) return 'Block_Mod_Chorus.png';
  if (has(/flang/)) return 'Block_Mod_FlangerTape.png';
  if (has(/phas/)) return 'Block_Mod_Phaser.png';
  if (has(/trem/)) return 'Block_Mod_Tremolo.png';
  if (has(/comp/)) return 'Block_Dyn_Compressor.png';
  if (has(/gate/)) return 'Block_Dyn_Gate.png';
  if (has(/\beq\b/)) return 'Block_EQ_Parametric.png';
  if (has(/pedal|volume/)) return 'Block_VolPan_VolumePedal.png';
  return null;
}

const CAT_FROM_ICON: Array<[RegExp, string, string]> = [
  [/^Block_Amp/, 'Amp', '#f04848'], [/^Block_Preamp/, 'Preamp', '#f04848'], [/^Block_Cab/, 'Cab', '#e8559a'],
  [/^Block_Dist/, 'Distortion', 'var(--forge-ember)'], [/^Block_Delay/, 'Delay', '#2fd47a'], [/^Block_Reverb/, 'Reverb', '#f0703a'],
  [/^Block_Mod/, 'Modulation', '#2aa8ff'], [/^Block_Dyn/, 'Dynamics', '#c8b43a'], [/^Block_EQ/, 'EQ', '#c8b43a'],
  [/^Block_Pitch/, 'Pitch/Synth', '#a064ff'], [/^Block_(Wah|Filter)/, 'Wah/Filter', '#a064ff'],
  [/^Block_VolPan/, 'Volume/Pan', '#2ad8d0'], [/^Block_Looper/, 'Looper', 'var(--forge-muted)'], [/^Block_FXLoop/, 'FX Loop', 'var(--forge-muted)'],
];
function catLabel(icon: string | null): { label: string; color: string } {
  const hit = icon ? CAT_FROM_ICON.find(([re]) => re.test(icon)) : undefined;
  return hit ? { label: hit[1], color: hit[2] } : { label: 'Block', color: 'var(--forge-muted)' };
}

export function PowerIcon({ size = 18, color = 'currentColor', weight = 2.2 }: { size?: number; color?: string; weight?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
      <path d="M12 3 V12" />
      <path d="M7.05 6.6 A8 8 0 1 0 16.95 6.6" />
    </svg>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const tint = (c: string, pct = 16) => `color-mix(in srgb, ${c} ${pct}%, var(--forge-black))`;
const isRouting = (type: string) => type === 'split' || type === 'join' || type === 'merge';
const isTerminal = (type: string) => type === 'input' || type === 'output';

function RoutingGlyph({ type, size }: { type: string; size: number }) {
  const join = type !== 'split';
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M4 14 H36" />
      {join ? <path d="M14 14 Q20 14 20 22 V34" /> : <path d="M26 14 Q20 14 20 22 V34" />}
    </svg>
  );
}

// ── Drag ghost shown in DragOverlay ───────────────────────────────────────────

function GhostBlock({ block, imgFile, size, cls }: { block: EditableBlock; imgFile: string | null; size: number; cls: string }) {
  const { border, abbr } = getCat(block.type, block.name);
  return (
    <div style={{
      width: size, height: size, borderRadius: size * 0.16, background: tint(border, 30),
      border: `2px solid ${border}`, boxShadow: '0 12px 40px rgba(0,0,0,0.7)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', transform: 'scale(1.06)',
    }}>
      {(blockIcon(block.type, block.name, block.model, cls) ?? imgFile)
        ? <img src={`/helix-icons/${blockIcon(block.type, block.name, block.model, cls) ?? imgFile}`} alt={block.name} style={{ width: size, height: size, objectFit: 'contain' }} />
        : <span style={{ fontSize: size * 0.16, fontWeight: 700, color: border }}>{abbr}</span>}
    </div>
  );
}

// ── Draggable block ───────────────────────────────────────────────────────────

interface BlockItemProps {
  selected?: boolean;
  cls: string;
  onToggle: () => void;
  onRemove: () => void;
  slotId: string;
  block: EditableBlock;
  isChanged: boolean;
  imgFile: string | null;
  size: number;
  circle: number;
  onEdit: () => void;
}

function BlockItem({ selected, cls, onToggle, onRemove, slotId, block, isChanged, imgFile, size, circle, onEdit }: BlockItemProps) {
  const [imgError, setImgError] = useState(false);
  const [hover, setHover] = useState(false);
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: slotId,
    disabled: !!block.fixed,
  });

  const { border, abbr } = getCat(block.type, block.name);
  const wrap: React.CSSProperties = {
    width: size, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center',
    transform: transform ? CSS.Transform.toString(transform) : undefined,
    opacity: isDragging ? 0.2 : 1, touchAction: 'none', userSelect: 'none',
    cursor: block.fixed ? 'default' : 'grab',
  };
  const drag = block.fixed ? {} : { ...attributes, ...listeners };

  // input / output are drawn by the row itself
  if (isTerminal(block.type)) return <div ref={setNodeRef} style={{ ...wrap, pointerEvents: 'none' }} />;

  // split / join → round node sitting on the line
  if (isRouting(block.type)) {
    return (
      <div ref={setNodeRef} style={{ ...wrap, cursor: 'pointer' }} {...drag} title={block.name + ' settings'} onClick={onEdit}>
        <div style={{
          width: circle, height: circle, borderRadius: '50%', background: 'var(--forge-black)',
          border: selected ? '3px solid #fff' : '2px solid rgba(255,255,255,0.42)', color: selected ? '#fff' : 'rgba(255,255,255,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <RoutingGlyph type={block.type} size={circle * 0.7} />
        </div>
      </div>
    );
  }

  const dim = block.bypassed;
  const stadiumImg = blockIcon(block.type, block.name, block.model, cls);
  const src = stadiumImg ?? imgFile;
  return (
    <div ref={setNodeRef} style={{ ...wrap, position: 'relative', zIndex: hover ? 20 : undefined }} {...drag}
         onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      {hover && !isDragging && !block.fixed && (
        <>
          <button title={dim ? 'Turn on' : 'Bypass'} onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onToggle(); }}
            style={{ position: 'absolute', top: -26, left: size * 0.1, width: 22, height: 22, borderRadius: '50%', cursor: 'pointer',
              background: 'transparent', border: 'none', color: dim ? 'var(--forge-faint)' : '#f04848', padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><PowerIcon size={18} /></button>
          <button title="Remove block" onPointerDown={e => e.stopPropagation()}
            onClick={e => { e.stopPropagation(); onRemove(); }}
            style={{ position: 'absolute', top: -24, right: size * 0.12, width: 20, height: 20, borderRadius: '50%', cursor: 'pointer', fontSize: 14,
              background: 'transparent', border: '1.5px solid var(--forge-text)', color: 'var(--forge-text)', lineHeight: '14px', padding: 0 }}>−</button>
        </>
      )}
      {hover && !isDragging && (() => {
        const c = catLabel(stadiumImg);
        return (
          <div style={{ position: 'absolute', top: size + 8, left: '50%', transform: 'translateX(-50%)', zIndex: 30, pointerEvents: 'none',
            background: 'var(--forge-dark)', border: '1px solid var(--forge-border)', borderRadius: 8, padding: '7px 12px', whiteSpace: 'nowrap',
            boxShadow: '0 6px 20px rgba(0,0,0,0.6)' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: c.color }}>{c.label}</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--forge-text)' }}>{block.name}{dim ? ' · off' : ''}</div>
          </div>
        );
      })()}
      <div
        onClick={e => { if (!block.fixed) { e.stopPropagation(); onEdit(); } }}
        style={{
          width: size, height: size, position: 'relative', borderRadius: size * 0.14,
          opacity: dim ? 0.5 : 1,
          outline: selected ? '3px solid #fff' : 'none', outlineOffset: -1,
          cursor: block.fixed ? 'default' : 'pointer', transition: 'opacity 0.15s, transform 0.12s',
          ...(src && !imgError ? {} : {
            background: tint(border, 16), border: `1.5px solid color-mix(in srgb, ${border} 75%, transparent)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }),
        }}
      >
        {isChanged && !block.fixed && (
          <div style={{ position: 'absolute', top: 6, right: 6, width: 9, height: 9, borderRadius: '50%', background: '#ffd700', zIndex: 1, boxShadow: '0 0 6px #ffd700aa' }} />
        )}
        {src && !imgError
          ? <img src={`/helix-icons/${src}`} alt={block.name} draggable={false} onError={() => setImgError(true)} style={{ width: size, height: size, objectFit: 'contain', display: 'block', borderRadius: size * 0.14 }} />
          : <span style={{ fontSize: size * 0.17, fontWeight: 700, color: border, letterSpacing: '0.04em' }}>{abbr}</span>}
      </div>
    </div>
  );
}

// ── Droppable slot cell ───────────────────────────────────────────────────────

function SlotDrop({ slotId, occupied, anyDragging, size, selected, onSelect, children }: {
  slotId: string; occupied: boolean; anyDragging: boolean; size: number; selected?: boolean; onSelect?: () => void; children?: React.ReactNode;
}) {
  const { isOver, setNodeRef } = useDroppable({ id: `drop:${slotId}` });
  const [hover, setHover] = useState(false);
  return (
    <div ref={setNodeRef} style={{ position: 'relative', width: size, height: size }}>
      {occupied ? children : (
        <div onClick={onSelect} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} title="Add block" style={{
          width: size, height: size, borderRadius: size * 0.2, boxSizing: 'border-box', cursor: onSelect ? 'pointer' : undefined,
          border: selected ? '3px solid #fff' : anyDragging ? `1px dashed ${isOver ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.14)'}` : hover ? '3px solid rgba(255,255,255,0.45)' : '3px solid transparent',
          background: isOver ? 'rgba(255,255,255,0.07)' : 'transparent', transition: 'border-color 0.12s',
        }} />
      )}
      {isOver && occupied && (
        <div style={{
          position: 'absolute', inset: 0, borderRadius: size * 0.16,
          background: 'rgba(255,255,255,0.09)', border: '2px solid rgba(255,255,255,0.3)', pointerEvents: 'none',
        }} />
      )}
    </div>
  );
}

// ── Trash zone (fixed, appears during drag) ───────────────────────────────────

function TrashZone({ visible }: { visible: boolean }) {
  const { isOver, setNodeRef } = useDroppable({ id: 'trash' });
  if (!visible) return null;
  return (
    <div ref={setNodeRef} style={{
      position: 'fixed', bottom: 30, left: '50%', transform: 'translateX(-50%)',
      zIndex: 9999, width: 210, height: 52, borderRadius: 999,
      background: isOver ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.07)',
      border: `2px solid ${isOver ? '#ef4444' : 'rgba(239,68,68,0.32)'}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
      color: isOver ? '#ef4444' : 'rgba(239,68,68,0.55)', fontSize: 13, fontWeight: 700, pointerEvents: 'all',
    }}>
      ✕ REMOVE BLOCK
    </div>
  );
}

// ── SignalChainEditor ─────────────────────────────────────────────────────────

export interface SignalChainEditorProps {
  dsp1Map: EditMap;
  dsp2Map: EditMap;
  origDsp1Map: EditMap;
  origDsp2Map: EditMap;
  modelDefs: Record<string, { name: string; short: string; cls: string; img: string | null }>;
  onSwap:      (slotIdA: string, slotIdB: string) => void;
  onDelete:    (slotId: string) => void;
  onEditBlock: (slotId: string, block: EditableBlock) => void;
  onSelectEmpty?: (slotId: string) => void;
  onToggleBypass?: (slotId: string) => void;
  selectedSlotId?: string | null;
  /** click on the guitar / output terminals at the ends of a chain: flow 0|1, slot 0 (input) or 13 (output) */
  onSelectTerminal?: (flow: number, slot: number) => void;
  /** the Stadium block image for the DSP 1 input (guitar, mic, ...) */
  inputIcon?: string;
  /** which end circle is open in the inspector (gets a white ring) */
  selectedTerminal?: { flow: number; slot: number } | null;
}

export function SignalChainEditor({
  dsp1Map, dsp2Map, origDsp1Map, origDsp2Map,
  modelDefs, onSwap, onDelete, onEditBlock, onSelectEmpty, onToggleBypass, selectedSlotId, onSelectTerminal, inputIcon, selectedTerminal,
}: SignalChainEditorProps) {
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [W, setW] = useState(1300);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(560, Math.floor(el.clientWidth))));
    ro.observe(el);
    setW(Math.max(560, Math.floor(el.clientWidth)));
    return () => ro.disconnect();
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  // ── geometry (all derived from available width) ──
  const PAD = 6;
  const T0 = 0;
  const UNIT = (W - PAD * 2) / MAX_SLOTS;
  const BLK = Math.max(40, Math.min(100, Math.floor(UNIT * 0.76)));
  const T = Math.round(BLK * 0.84);                // terminal / routing circle diameter
  const X0 = PAD + T0;
  const cx = (c: number) => X0 + c * UNIT + UNIT / 2;
  const leftC = cx(0);
  const rightC = cx(MAX_SLOTS - 1);
  const RH = BLK + 18;
  const rowDist = Math.round(BLK * 1.75);
  const yTop = RH / 2;
  const R = 16;                                     // elbow radius

  const dsp1HasBottom = [...dsp1Map.keys()].some(k => k >= 14);
  const dsp1SplitSlot = [...dsp1Map.entries()].find(([, b]) => b.type === 'split' && b.slot < 14)?.[0] ?? -1;
  const dsp1JoinSlot  = [...dsp1Map.entries()].find(([, b]) => (b.type === 'join' || b.type === 'merge') && b.slot < 14)?.[0] ?? -1;

  const dsp2HasTop    = dsp2Map.size > 0 && [...dsp2Map.keys()].some(k => k < 14);
  const dsp2HasBottom = [...dsp2Map.keys()].some(k => k >= 14);
  const dsp2SplitSlot = [...dsp2Map.entries()].find(([, b]) => b.type === 'split' && b.slot < 14)?.[0] ?? -1;
  const dsp2JoinSlot  = [...dsp2Map.entries()].find(([, b]) => (b.type === 'join' || b.type === 'merge') && b.slot < 14)?.[0] ?? -1;

  function slotIdToBlock(id: string) {
    const [pfx, s] = id.split(':');
    return pfx === 'd1' ? dsp1Map.get(Number(s)) : dsp2Map.get(Number(s));
  }

  const activeBlock = activeDragId ? slotIdToBlock(activeDragId) : null;
  const getImg = (model: string) =>
    modelDefs[model]?.img ?? modelDefs[model.replace(/Stereo$/, 'Mono')]?.img ?? null;
  const getCls = (model: string) =>
    modelDefs[model]?.cls ?? modelDefs[model.replace(/Stereo$/, 'Mono')]?.cls ?? '';
  const activeImg = activeBlock ? getImg(activeBlock.model) : null;

  function handleDragStart(e: DragStartEvent) { setActiveDragId(String(e.active.id)); }

  function handleDragEnd(e: DragEndEvent) {
    setActiveDragId(null);
    const { active, over } = e;
    if (!over) return;
    const overId = String(over.id);
    const activeId = String(active.id);
    if (overId === 'trash') {
      onDelete(activeId);
    } else if (overId.startsWith('drop:')) {
      const targetId = overId.slice(5);
      if (targetId !== activeId) onSwap(activeId, targetId);
    }
  }

  function renderCells(map: EditMap, origMap: EditMap, prefix: 'd1' | 'd2', slotOffset: number, y: number) {
    return Array.from({ length: MAX_SLOTS }, (_, si) => {
      if (si === 0 || si === MAX_SLOTS - 1) return null;
      const slot = si + slotOffset;
      const slotId = `${prefix}:${slot}`;
      const block = map.get(slot);
      const orig  = origMap.get(slot);
      const changed = !!block && !block.fixed && (!orig || orig.model !== block.model);
      return (
        <div key={slotId} style={{ position: 'absolute', left: cx(si) - BLK / 2, top: y - BLK / 2 }}>
          <SlotDrop slotId={slotId} occupied={!!block} anyDragging={activeDragId !== null} size={BLK}
            selected={selectedSlotId === slotId} onSelect={onSelectEmpty ? () => onSelectEmpty(slotId) : undefined}>
            {block && (
              <BlockItem
                selected={selectedSlotId === slotId || (isRouting(block.type) && selectedTerminal?.flow === (prefix === 'd1' ? 0 : 1) && selectedTerminal?.slot === slot)}
                cls={getCls(block.model)}
                onToggle={() => onToggleBypass?.(slotId)}
                onRemove={() => onDelete(slotId)}
                slotId={slotId} block={block} isChanged={changed} imgFile={getImg(block.model)}
                size={BLK} circle={T} onEdit={() => onEditBlock(slotId, block)}
              />
            )}
          </SlotDrop>
        </div>
      );
    });
  }

  function Terminal({ x, y, kind, onClick, selected }: { x: number; y: number; kind: 'guitar' | 'down' | 'right' | 'plain-in'; onClick?: () => void; selected?: boolean }) {
    const small = kind === 'plain-in';
    const r = (small ? BLK * 0.3 : T / 2);
    const sw = { fill: 'none', stroke: LINE_COLOR, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
    return (
      <g>
        {kind === 'guitar' && inputIcon
          ? <image href={inputIcon} x={x - T / 2} y={y - T / 2} width={T} height={T} />
          : <circle cx={x} cy={y} r={r} fill="var(--forge-black)" stroke={LINE_COLOR} strokeWidth="2" />}
        {selected && <circle cx={x} cy={y} r={(kind === 'guitar' && inputIcon ? T / 2 : r) + 3} fill="none" stroke="#fff" strokeWidth={3} />}
        {onClick && (
          <g onClick={onClick} style={{ pointerEvents: 'all', cursor: 'pointer' }}>
            <title>Input / output settings</title>
            {/* generous hit area: the circle plus the arrow that belongs to it */}
            <circle className="hf-term-hit" cx={x} cy={y} r={Math.max(r, T / 2) + 8} fill="transparent" />
            {kind === 'plain-in' && <rect x={x - 16} y={y - r - 44} width={52} height={44} fill="transparent" />}
            {kind === 'down' && <rect x={x - 16} y={y + r - 4} width={32} height={34} fill="transparent" />}
          </g>
        )}
        {kind === 'guitar' && !inputIcon && (
          <g transform={`translate(${x} ${y}) scale(${(T / 44) * 0.8}) rotate(45) translate(0 3.5)`} fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M 3.92 3.1 A 5 5 0 1 0 -3.92 3.1 A 7.5 7.5 0 1 0 3.92 3.1 Z" />
            <path d="M 0 -5 V -19" />
            <path d="M -2.2 -19 H 2.2 V -25 H -2.2 Z" />
            <path d="M -4 8 H 4 M -4 12 H 4" strokeWidth={1.8} />
          </g>
        )}
        {kind === 'right' && <path d={`M ${x - r * 0.45} ${y} H ${x + r * 0.5} M ${x + r * 0.1} ${y - r * 0.38} L ${x + r * 0.5} ${y} L ${x + r * 0.1} ${y + r * 0.38}`} {...sw} stroke="rgba(255,255,255,0.7)" />}
        {kind === 'down' && (
          <g>
            <path d={`M ${x - r * 0.5} ${y - r * 0.1} Q ${x} ${y - r * 0.1} ${x} ${y + r * 0.45} V ${y + r + 22}`} {...sw} stroke="rgba(255,255,255,0.7)" />
            <path d={`M ${x - 9} ${y + r + 12} L ${x} ${y + r + 22} L ${x + 9} ${y + r + 12}`} {...sw} stroke="rgba(255,255,255,0.7)" />
          </g>
        )}
        {kind === 'plain-in' && (
          <g>
            <path d={`M ${x + 22} ${y - r - 34} Q ${x} ${y - r - 34} ${x} ${y - r - 6}`} {...sw} stroke="rgba(255,255,255,0.7)" />
            <path d={`M ${x - 9} ${y - r - 14} L ${x} ${y - r - 4} L ${x + 9} ${y - r - 14}`} {...sw} stroke="rgba(255,255,255,0.7)" />
          </g>
        )}
      </g>
    );
  }

  function renderDsp(
    map: EditMap, origMap: EditMap, prefix: 'd1' | 'd2',
    hasBottom: boolean, splitSlot: number, joinSlot: number,
    leftKind: 'guitar' | 'plain-in', rightKind: 'down' | 'right',
  ) {
    const yBot = yTop + rowDist;
    const H = RH + (hasBottom ? rowDist : 0);
    const r = T / 2;
    const sx = splitSlot >= 0 ? cx(splitSlot) : -1;
    const jx = joinSlot >= 0 ? cx(joinSlot) : -1;
    let branch = '';
    if (hasBottom && sx >= 0) {
      const endX = jx >= 0 ? jx : rightC - r;
      branch = `M ${sx} ${yTop + r} V ${yBot - R} Q ${sx} ${yBot} ${sx + R} ${yBot} H ${endX - R} ` +
        (jx >= 0 ? `Q ${endX} ${yBot} ${endX} ${yBot - R} V ${yTop + r}` : '');
    }
    return (
      <div style={{ position: 'relative', width: W, height: H }}>
        <svg width={W} height={H + 40} style={{ position: 'absolute', left: 0, top: -20, overflow: 'visible', pointerEvents: 'none' }}
             viewBox={`0 -20 ${W} ${H + 40}`}>
          <path d={`M ${leftC + r} ${yTop} H ${rightC - r}`} stroke={LINE_COLOR} strokeWidth="2" fill="none" />
          {branch && <path d={branch} stroke={LINE_COLOR} strokeWidth="2" fill="none" />}
          <Terminal x={leftC} y={yTop} kind={leftKind} selected={selectedTerminal?.flow === (prefix === 'd1' ? 0 : 1) && selectedTerminal?.slot === 0} onClick={onSelectTerminal ? () => onSelectTerminal(prefix === 'd1' ? 0 : 1, 0) : undefined} />
          <Terminal x={rightC} y={yTop} kind={rightKind} selected={selectedTerminal?.flow === (prefix === 'd1' ? 0 : 1) && selectedTerminal?.slot === 13} onClick={onSelectTerminal ? () => onSelectTerminal(prefix === 'd1' ? 0 : 1, 13) : undefined} />
        </svg>
        {renderCells(map, origMap, prefix, 0, yTop)}
        {hasBottom && renderCells(map, origMap, prefix, 14, yBot)}
      </div>
    );
  }

  return (
    <div ref={wrapRef} style={{ width: '100%' }}>
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        {renderDsp(dsp1Map, origDsp1Map, 'd1', dsp1HasBottom, dsp1SplitSlot, dsp1JoinSlot, 'guitar', 'down')}

        {(dsp2HasTop || dsp2HasBottom) && (
          <div style={{ marginTop: Math.round(BLK * 1.7 - 18) }}>
            {renderDsp(dsp2Map, origDsp2Map, 'd2', dsp2HasBottom, dsp2SplitSlot, dsp2JoinSlot, 'plain-in', 'right')}
          </div>
        )}

        <DragOverlay dropAnimation={null}>
          {activeBlock && !isTerminal(activeBlock.type) && <GhostBlock block={activeBlock} imgFile={activeImg} size={BLK} cls={getCls(activeBlock.model)} />}
        </DragOverlay>

        <TrashZone visible={activeDragId !== null} />
      </DndContext>
    </div>
  );
}
