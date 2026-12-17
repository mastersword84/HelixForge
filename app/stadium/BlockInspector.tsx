'use client';

import React, { useMemo, useRef, useState } from 'react';
import { getCat, blockIcon, PowerIcon, type EditableBlock } from './SignalChainEditor';
import { catToType } from './BlockPickerModal';
import { modelParams, kindOf, formatValue, toDisplay, fromDisplay } from '@/lib/param-format';

export interface CatalogEntry {
  id: string; name: string; cat: string; abbr: string; border: string; bg: string; img: string | null;
}
export interface ParamValue { pid: number; value: number | boolean | string; cid?: number; snap?: boolean; tid?: number }
export type PedalSource = 'exp1' | 'exp2' | 'toe';
/** A pedal / toe-switch controller attached to a parameter. min/max are 0..1 of the parameter's range. */
export interface PedalInfo { cid: number; src: PedalSource | 'other'; behv: number; min: number; max: number }
const SRC_LABEL: Record<string, string> = { exp1: 'EXP 1', exp2: 'EXP 2', toe: 'TOE', other: 'PEDAL' };

function PedalEditor({ name, accent, info, tag, rmin, rmax, onAssign, onBounds, onBehavior, onClose }: {
  name: string; accent: string; info?: PedalInfo; tag: string | string[]; rmin?: number; rmax?: number;
  onAssign: (src: PedalSource | null, behv: number, bounds?: [number, number]) => void;
  onBounds: (cid: number, min: number, max: number) => void;
  onBehavior: (cid: number, behv: number) => void;
  onClose: () => void;
}) {
  const [lo, setLo] = useState(Math.round((info?.min ?? 0) * 100));
  const [hi, setHi] = useState(Math.round((info?.max ?? 1) * 100));
  const at = (pct: number) => (rmin != null && rmax != null ? formatValue(tag, rmin + (rmax - rmin) * (pct / 100)) : pct + '%');
  const pill = (on: boolean) => ({
    padding: '6px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none',
    background: on ? accent : 'var(--forge-iron)', color: on ? '#000' : 'var(--forge-muted)',
  }) as const;
  const group = { display: 'inline-flex', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--forge-border)' } as const;
  const sliderStyle = (v: number) => ({ ['--pct' as string]: v + '%', ['--from' as string]: '0%', ['--acc' as string]: accent, cursor: 'pointer' });
  const bounds: [number, number] = [lo / 100, hi / 100];
  return (
    <div style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 10, border: `1px solid color-mix(in srgb, ${accent} 50%, transparent)`, background: 'var(--forge-iron)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>Pedal control: <span style={{ color: accent }}>{name}</span></span>
        <span style={group}>
          <button onClick={() => onAssign(null, 0)} style={pill(!info)}>None</button>
          {(['exp1', 'exp2', 'toe'] as PedalSource[]).map(s => (
            <button key={s} onClick={() => { if (info?.src !== s) onAssign(s, 0, info ? bounds : undefined); }} style={pill(info?.src === s)}>{SRC_LABEL[s]}</button>
          ))}
        </span>
        {info?.src === 'toe' && (
          <span style={group}>
            <button onClick={() => onBehavior(info.cid, 0)} style={pill(info.behv === 0)}>Latching</button>
            <button onClick={() => onBehavior(info.cid, 1)} style={pill(info.behv === 1)}>Momentary</button>
          </span>
        )}
        <button onClick={onClose} title="Close" style={{ marginLeft: 'auto', width: 28, height: 28, borderRadius: '50%', cursor: 'pointer', fontSize: 12, background: 'transparent', border: '1px solid var(--forge-border)', color: 'var(--forge-muted)' }}>✕</button>
      </div>
      {info && info.src !== 'other' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28, marginTop: 12 }}>
          {([['Min (heel / off)', lo, setLo, 0], ['Max (toe / on)', hi, setHi, 1]] as const).map(([lab, v, set, which]) => (
            <div key={lab}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                <span>{lab}</span><span style={{ color: accent, fontWeight: 700 }}>{at(v)}</span>
              </div>
              <input type="range" min={0} max={100} step={1} value={v} className="hf-slider" style={sliderStyle(v)}
                onChange={e => set(Number(e.target.value))}
                onPointerUp={e => { const n = Number((e.target as HTMLInputElement).value); onBounds(info.cid, (which === 0 ? n : lo) / 100, (which === 1 ? n : hi) / 100); }} />
            </div>
          ))}
        </div>
      )}
      {info?.src === 'other' && <div style={{ marginTop: 8, fontSize: 12, color: 'var(--forge-faint)' }}>Assigned to another controller source. Choose None to clear it.</div>}
    </div>
  );
}

const CATS: Array<{ id: string; color: string }> = [
  { id: 'Amp', color: '#f04848' }, { id: 'Preamp', color: '#f04848' }, { id: 'Cab', color: '#e8559a' },
  { id: 'Distortion', color: 'var(--forge-ember)' }, { id: 'Delay', color: '#2fd47a' },
  { id: 'Reverb', color: '#f0703a' }, { id: 'Modulation', color: '#2aa8ff' },
  { id: 'Dynamics', color: '#c8b43a' }, { id: 'EQ', color: '#c8b43a' },
  { id: 'Pitch/Synth', color: '#a064ff' }, { id: 'Wah/Filter', color: '#a064ff' },
  { id: 'Volume/Pan', color: '#2ad8d0' }, { id: 'Looper', color: 'var(--forge-muted)' }, { id: 'FX Loop', color: 'var(--forge-muted)' },
];

function catOfBlock(b: EditableBlock, all: CatalogEntry[]): string {
  return all.find(m => m.id === b.model)?.cat ?? '';
}

/** enum parameters that start above 0 (e.g. Pad runs 1..2) */
const enumOff = (opts: number, min?: number, max?: number) => (min != null && max != null && min > 0 && max - min + 1 === opts ? min : 0);

function Knob({ disp, min, max, step, accent, disabled, onChange }: {
  disp: number; min: number; max: number; step: number; accent: string; disabled: boolean;
  onChange: (d: number, final: boolean) => void;
}) {
  const span = max - min || 1;
  const frac = Math.min(1, Math.max(0, (disp - min) / span));
  const ang = -135 + frac * 270;
  const zeroAng = min < 0 && max > 0 ? -135 + ((0 - min) / span) * 270 : -135;
  const drag = useRef<{ y: number; v: number } | null>(null);
  const pt = (a: number, r: number) => [32 + r * Math.sin((a * Math.PI) / 180), 32 - r * Math.cos((a * Math.PI) / 180)];
  const arc = (a0: number, a1: number, r: number) => {
    const [x0, y0] = pt(a0, r); const [x1, y1] = pt(a1, r);
    return `M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
  };
  const clampSnap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const [ix, iy] = pt(ang, 8); const [ox, oy] = pt(ang, 22);
  return (
    <svg width={76} height={76} viewBox="0 0 64 64" style={{ cursor: disabled ? "default" : "ns-resize", touchAction: "none" }}
      onPointerDown={e => { if (disabled) return; (e.target as Element).setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: disp }; }}
      onPointerMove={e => { if (!drag.current) return; onChange(clampSnap(drag.current.v + ((drag.current.y - e.clientY) / 160) * span * (e.shiftKey ? 0.2 : 1)), false); }}
      onPointerUp={e => { if (!drag.current) return; const v = clampSnap(drag.current.v + ((drag.current.y - e.clientY) / 160) * span * (e.shiftKey ? 0.2 : 1)); drag.current = null; onChange(v, true); }}
      onDoubleClick={() => { if (!disabled) onChange(clampSnap(min + span / 2), true); }}>
      <path d={arc(-135, 135, 28)} fill="none" stroke={`color-mix(in srgb, ${accent} 16%, var(--forge-black))`} strokeWidth={4} strokeLinecap="round" />
      {Math.abs(ang - zeroAng) > 0.5 && <path d={arc(Math.min(zeroAng, ang), Math.max(zeroAng, ang), 28)} fill="none" stroke={accent} strokeWidth={4} strokeLinecap="round" />}
      <circle cx={32} cy={32} r={21} fill={`color-mix(in srgb, ${accent} 18%, var(--forge-black))`} stroke={`color-mix(in srgb, ${accent} 30%, var(--forge-black))`} />
      <line x1={ix} y1={iy} x2={ox} y2={oy} stroke="var(--forge-text)" strokeWidth={2.5} strokeLinecap="round" />
    </svg>
  );
}

export function BlockInspector({ block, allModels, params, names, onParamChange, hideBrowser, sourceList, headerKind, headerIcon, topContent, pedals, onSnapToggle, onPedalAssign, onPedalBounds, onPedalBehavior, onReplace, onToggleBypass, onClose }: {
  block: EditableBlock;
  allModels: CatalogEntry[];
  params: ParamValue[] | null;
  names?: Record<string, string>;
  /** when provided, sliders write to the device live */
  onParamChange?: (pid: number, value: number, ty?: string) => void;
  /** hide the model browser and the bypass button (input / output blocks) */
  hideBrowser?: boolean;
  /** Stadium-style list of sources on the left (inputs / outputs) */
  sourceList?: { kind: string; items: Array<{ id: string; name: string; icon: string; disabled?: boolean }>; activeId: string; onPick: (id: string) => void };
  /** header title word and icon for blocks that aren't in the effects catalogue (Input, Output, ...) */
  headerKind?: string;
  headerIcon?: string;
  /** extra rows shown above the parameters */
  topContent?: React.ReactNode;
  /** expression pedal / toe switch assignments by param id */
  pedals?: Record<number, PedalInfo>;
  /** Snapshot Control: remember this parameter per snapshot */
  onSnapToggle?: (pid: number, on: boolean, ty: string | undefined, value: number) => void;
  onPedalAssign?: (pid: number, src: PedalSource | null, behv: number, bounds?: [number, number]) => void;
  onPedalBounds?: (cid: number, min: number, max: number) => void;
  onPedalBehavior?: (cid: number, behv: number) => void;
  onReplace: (model: string, name: string, type: string) => void;
  onToggleBypass: () => void;
  onClose: () => void;
}) {
  const curCat = catOfBlock(block, allModels);
  const label = (pid: number) => {
    const n = names?.[String(pid)];
    return n ? n.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/^./, c => c.toUpperCase()) : `Param ${pid}`;
  };
  const [cat, setCat] = useState<string>(curCat || 'Distortion');
  const [search, setSearch] = useState('');
  const showBrowser = !hideBrowser;
  const [view, setView] = useState<'sliders' | 'knobs'>(() => (typeof window !== 'undefined' && localStorage.getItem('hf-param-view') === 'knobs' ? 'knobs' : 'sliders'));
  const chooseView = (v: 'sliders' | 'knobs') => { setView(v); try { localStorage.setItem('hf-param-view', v); } catch {} };
  // local value while dragging; ignored once the device reports a different value (e.g. pedal movement)
  const [live, setLive] = useState<Record<number, { v: number | boolean; base: unknown }>>({});
  const lastSent = useRef(0);
  const [pedalOpen, setPedalOpen] = useState<number | null>(null);
  const snapBtn = (pid: number, ty: string | undefined, num: number) => {
    if (!onSnapToggle) return null;
    const on = params?.find(p => p.pid === pid)?.snap === true;
    return (
      <button onClick={() => onSnapToggle(pid, !on, ty, num)} title={on ? 'Snapshot Control is ON: each snapshot remembers its own value. Click to turn off.' : 'Snapshot Control is OFF. Click so each snapshot remembers its own value.'} style={{
        marginLeft: 8, width: 22, height: 18, padding: 0, borderRadius: 5, cursor: 'pointer', verticalAlign: 'middle',
        border: `1px solid ${on ? accent : 'var(--forge-border)'}`, background: on ? accent : 'transparent', color: on ? '#000' : 'var(--forge-faint)',
      }}>
        <svg width="14" height="12" viewBox="0 0 14 12" style={{ display: 'block', margin: '0 auto' }}><path d="M1 3h2.5l1-1.5h3L8.5 3H13v7.5H1z" fill="currentColor" /><circle cx="7" cy="6.5" r="2" fill={on ? accent : 'var(--forge-black)'} /></svg>
      </button>
    );
  };
  const pedalBtn = (pid: number) => {
    if (!onPedalAssign) return null;
    const pi = pedals?.[pid];
    return (
      <button onClick={() => setPedalOpen(pedalOpen === pid ? null : pid)} title="Assign an expression pedal or the toe switch to this parameter" style={{
        marginLeft: 8, padding: '1px 8px', borderRadius: 999, fontSize: 10, fontWeight: 800, letterSpacing: 0.5, cursor: 'pointer',
        border: `1px solid ${pi ? accent : 'var(--forge-border)'}`, background: pi ? accent : 'transparent', color: pi ? '#000' : 'var(--forge-faint)',
      }}>{pi ? SRC_LABEL[pi.src] : 'EXP'}</button>
    );
  };

  const models = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allModels.filter(m => (q ? true : m.cat === cat) && (!q || m.name.toLowerCase().includes(q)));
  }, [allModels, cat, search]);

  const { border } = getCat(block.type, block.name);
  const setParam = (pid: number, v: number | boolean, final = false, ty?: string) => {
    setLive(s => ({ ...s, [pid]: { v, base: params?.find(p => p.pid === pid)?.value } }));
    if (!onParamChange) return;
    // eslint-disable-next-line react-hooks/purity -- only called from event handlers
    const now = Date.now();
    if (final || now - lastSent.current > 35) { lastSent.current = now; onParamChange(pid, typeof v === 'boolean' ? (v ? 1 : 0) : v, ty); }
  };
  // Parameters in the Stadium app's order, named and typed from its own model definitions.
  const uiDefs = useMemo(() => modelParams(block.model), [block.model]);
  const rows = useMemo(() => (params ?? []).flatMap(p => {
    const d = uiDefs?.find(x => x.pid === p.pid);
    if (uiDefs && !d) return [];
    return [{ pid: p.pid, name: d?.n ?? label(p.pid), tag: (d?.t ?? "generic_knob") as string | string[], value: p.value, min: d?.min, max: d?.max, ty: d?.ty }];
  }), [params, uiDefs]); // eslint-disable-line react-hooks/exhaustive-deps
  const accent = headerKind ? '#c4c8d0' : (CATS.find(c => c.id === (curCat || cat))?.color ?? border);
  const icon = blockIcon(block.type, block.name, block.model, '');

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)' }}>
      {/* header bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px',
        background: `color-mix(in srgb, ${accent} 22%, var(--forge-black))`,
        borderBottom: `1px solid color-mix(in srgb, ${accent} 40%, transparent)`,
      }}>
        {headerIcon ? <img src={headerIcon} alt="" width={30} height={30} style={{ objectFit: 'contain' }} /> : icon && <img src={`/helix-icons/${icon}`} alt="" width={30} height={30} style={{ borderRadius: 6 }} />}
        <span style={{ fontSize: 17, fontWeight: 700, color: accent }}>{headerKind ?? (curCat || 'Block')}</span>
        <span style={{ fontSize: 17, color: 'var(--forge-text)' }}>{block.name}</span>
        <button onClick={() => chooseView(view === 'knobs' ? 'sliders' : 'knobs')}
          title="Show parameters as sliders or knobs and switches." style={{
          marginLeft: 'auto', height: 36, padding: '0 14px', borderRadius: 999, cursor: 'pointer', fontSize: 13, fontWeight: 600,
          background: 'transparent', color: 'var(--forge-text)', border: '1px solid var(--forge-border)',
        }}>{view === 'knobs' ? '◉ Knobs' : '☰ Sliders'}</button>
        {block.model && !hideBrowser && <button
          onClick={onToggleBypass}
          title={block.bypassed ? 'Bypassed — click to enable' : 'Enabled — click to bypass'}
          style={{
            width: 36, height: 36, borderRadius: '50%', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'transparent', border: `1.5px solid ${block.bypassed ? 'var(--forge-faint)' : accent}`,
            color: block.bypassed ? 'var(--forge-faint)' : accent,
          }}
        ><PowerIcon size={20} /></button>}
        <button onClick={onClose} title="Close" style={{
          width: 32, height: 32, borderRadius: '50%', cursor: 'pointer', fontSize: 14,
          background: 'transparent', border: '1px solid var(--forge-border)', color: 'var(--forge-muted)',
        }}>✕</button>
      </div>

      <div style={{ display: 'flex', minHeight: 300, maxHeight: 420 }}>
        {/* categories */}
        {showBrowser && <div style={{ width: 170, overflowY: 'auto', borderRight: '1px solid var(--forge-border)', padding: '6px 0' }}>
          {CATS.filter(c => allModels.some(m => m.cat === c.id)).map(c => (
            <button key={c.id} onClick={() => { setCat(c.id); setSearch(''); }} style={{
              display: 'block', width: '100%', textAlign: 'left', padding: '9px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              background: cat === c.id && !search ? 'color-mix(in srgb, var(--forge-iron) 100%, transparent)' : 'transparent',
              border: 'none', color: c.color,
            }}>{c.id}</button>
          ))}
        </div>}

        {/* Stadium-style source list (inputs / outputs) */}
        {sourceList && <>
          <div style={{ width: 170, borderRight: '1px solid var(--forge-border)', padding: '6px 0' }}>
            <div style={{ padding: '9px 16px', fontSize: 14, fontWeight: 600, background: 'var(--forge-iron)', color: accent }}>{sourceList.kind}</div>
          </div>
          <div style={{ width: 300, overflowY: 'auto', borderRight: '1px solid var(--forge-border)', padding: '6px 0' }}>
            <div style={{ padding: '4px 14px 8px', fontSize: 12, color: 'var(--forge-faint)' }}>{sourceList.kind}</div>
            {sourceList.items.map(it => {
              const active = it.id === sourceList.activeId;
              return (
                <button key={it.id} disabled={it.disabled} onClick={() => { if (!active) sourceList.onPick(it.id); }} style={{
                  display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '8px 14px', border: 'none',
                  cursor: it.disabled ? 'default' : 'pointer', fontSize: 14, fontWeight: 700, opacity: it.disabled ? 0.35 : 1,
                  background: active ? 'color-mix(in srgb, var(--forge-iron) 100%, #fff 6%)' : 'transparent', color: 'var(--forge-text)',
                }}>
                  <img src={it.icon} alt="" width={24} height={24} style={{ objectFit: 'contain' }} />
                  {it.name}
                </button>
              );
            })}
          </div>
        </>}

        {/* models */}
        {showBrowser && <div style={{ width: 300, display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--forge-border)' }}>
          <div style={{ padding: 8 }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search all models"
              style={{ width: '100%', padding: '8px 14px', borderRadius: 999, fontSize: 13, outline: 'none',
                background: 'var(--forge-iron)', border: '1px solid var(--forge-border)', color: 'var(--forge-text)' }} />
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            {models.map(m => {
              const active = m.id === block.model;
              return (
                <button key={m.id} onClick={() => onReplace(m.id, m.name, catToType(m.cat))} style={{
                  display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', padding: '8px 14px',
                  cursor: 'pointer', border: 'none', fontSize: 14, fontWeight: active ? 700 : 500,
                  background: active ? `color-mix(in srgb, ${accent} 28%, var(--forge-black))` : 'transparent',
                  color: 'var(--forge-text)',
                }}>
                  {m.img && <img src={`/helix-icons/${m.img}`} alt="" width={24} height={24} style={{ objectFit: 'contain' }} />}
                  {m.name}
                </button>
              );
            })}
            {models.length === 0 && <div style={{ padding: 16, color: 'var(--forge-faint)', fontSize: 13 }}>No models</div>}
          </div>
        </div>}

        {/* parameters */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 22px' }}>
         
          {topContent}
          {!params || params.length === 0 ? (sourceList ? null :
            <div style={{ color: 'var(--forge-faint)', fontSize: 13, lineHeight: 1.6 }}>
              No parameter values were read for this block.
              
            </div>
          ) : (
            <>
              <div style={{ fontSize: 11, color: 'var(--forge-faint)', marginBottom: 12, lineHeight: 1.5 }}>
                Values are read from the Helix. Changes are sent to it live.
              </div>
              {pedalOpen != null && onPedalAssign && onPedalBounds && onPedalBehavior && (() => {
                const r = rows.find(x => x.pid === pedalOpen);
                if (!r) return null;
                const pi = pedals?.[pedalOpen];
                return <PedalEditor key={pedalOpen + ':' + (pi ? `${pi.cid}:${pi.src}:${pi.min}:${pi.max}` : 'none')} name={r.name} accent={accent} info={pi} tag={r.tag} rmin={r.min} rmax={r.max}
                  onAssign={(src, behv, b) => onPedalAssign(pedalOpen, src, behv, b)} onBounds={onPedalBounds} onBehavior={onPedalBehavior} onClose={() => setPedalOpen(null)} />;
              })()}
              {view === 'knobs' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '22px 8px', justifyItems: 'center', paddingTop: 8 }}>
                  {rows.map(({ pid, name, tag, value, min, max, ty }) => {
                    const cur = live[pid] && live[pid].base === value ? live[pid].v : value;
                    const num = typeof cur === 'boolean' ? (cur ? 1 : 0) : Number(cur);
                    const k = kindOf(tag, num, min, max);
                    const off = k.kind === 'enum' ? enumOff(k.options.length, min, max) : 0;
                    const disabled = !onParamChange;
                    return (
                      <div key={pid} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, width: 120 }}>
                        <span style={{ color: accent, fontWeight: 700, fontSize: 14, textAlign: 'center', minHeight: 20 }}>{formatValue(tag, num)}</span>
                        {k.kind === 'enum' && k.options.length === 2 ? (
                          <button disabled={disabled} onClick={() => setParam(pid, (Math.round(num) - off ? 0 : 1) + off, true, ty)} title={k.options.join(' / ')} style={{
                            width: 30, height: 56, margin: '10px 0', borderRadius: 6, cursor: disabled ? 'default' : 'pointer', padding: 3, display: 'flex',
                            flexDirection: 'column', justifyContent: Math.round(num) - off ? 'flex-start' : 'flex-end',
                            background: 'var(--forge-black)', border: `2px solid ${accent}`,
                          }}><span style={{ height: 22, borderRadius: 3, background: Math.round(num) - off ? accent : `color-mix(in srgb, ${accent} 30%, var(--forge-black))` }} /></button>
                        ) : k.kind === 'enum' ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, justifyContent: 'center', minHeight: 76, alignContent: 'center' }}>
                            {k.options.map((o, i) => (
                              <button key={i} disabled={disabled} onClick={() => setParam(pid, i + off, true, ty)} style={{
                                padding: '3px 8px', fontSize: 12, fontWeight: 700, borderRadius: 6, border: 'none', cursor: disabled ? 'default' : 'pointer',
                                background: Math.round(num) - off === i ? accent : 'var(--forge-iron)', color: Math.round(num) - off === i ? '#000' : 'var(--forge-muted)',
                              }}>{o}</button>
                            ))}
                          </div>
                        ) : k.kind === 'slider' ? (
                          <Knob disp={toDisplay(tag, num)} min={k.min} max={k.max} step={k.step} accent={accent} disabled={disabled}
                            onChange={(d, fin) => setParam(pid, fromDisplay(tag, d, num), fin, ty)} />
                        ) : (
                          <input type="number" defaultValue={Number(toDisplay(tag, num).toFixed(3))} step={k.step} key={pid + ':' + num} disabled={disabled}
                            onBlur={e => { const n = Number(e.target.value); if (!Number.isNaN(n)) setParam(pid, fromDisplay(tag, n, num), true, ty); }}
                            style={{ width: 80, margin: '22px 0', padding: '5px 8px', borderRadius: 8, fontSize: 13, outline: 'none', background: 'var(--forge-iron)', border: '1px solid var(--forge-border)', color: 'var(--forge-text)' }} />
                        )}
                        <span style={{ fontSize: 14, fontWeight: 600, textAlign: 'center' }}>{name}{k.kind !== 'enum' && pedalBtn(pid)}{snapBtn(pid, ty, num)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>
              {[rows.slice(0, Math.ceil(rows.length / 2)), rows.slice(Math.ceil(rows.length / 2))].map((col, ci) => (
              <div key={ci} style={{ padding: ci ? '0 0 0 28px' : '0 28px 0 0', borderLeft: ci ? '1px solid var(--forge-border)' : undefined }}>
              {col.map(({ pid, name, tag, value, min, max, ty }) => {
                const cur = live[pid] && live[pid].base === value ? live[pid].v : value;
                const num = typeof cur === "boolean" ? (cur ? 1 : 0) : Number(cur);
                const k = kindOf(tag, num, min, max);
                const off = k.kind === "enum" ? enumOff(k.options.length, min, max) : 0;
                const disabled = !onParamChange;
                const rowStyle = { padding: "8px 0" } as const;
                if (k.kind === "enum") {
                  return (
                    <div key={pid} style={{ ...rowStyle, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                      <span style={{ fontSize: 14 }}>{name}{snapBtn(pid, ty, num)}</span>
                      <span style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", borderRadius: 8, overflow: "hidden", border: "1px solid var(--forge-border)" }}>
                        {k.options.map((opt, i) => (
                          <button key={i} disabled={disabled} onClick={() => setParam(pid, i + off, true, ty)} style={{
                            padding: "6px 14px", fontSize: 13, fontWeight: 700, cursor: disabled ? "default" : "pointer", border: "none",
                            background: Math.round(num) - off === i ? accent : "var(--forge-iron)", color: Math.round(num) - off === i ? "#000" : "var(--forge-muted)",
                          }}>{opt}</button>
                        ))}
                      </span>
                    </div>
                  );
                }
                const shown = formatValue(tag, num);
                return (
                  <div key={pid} style={rowStyle}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 4 }}>
                      <span>{name}{pedalBtn(pid)}{snapBtn(pid, ty, num)}</span>
                      <span style={{ color: accent, fontWeight: 700 }}>{shown}</span>
                    </div>
                    {k.kind === "slider" ? (
                      <input type="range" min={k.min} max={k.max} step={k.step} value={toDisplay(tag, num)}
                        disabled={disabled}
                        onChange={e => setParam(pid, fromDisplay(tag, Number(e.target.value), num), false, ty)}
                        onPointerUp={e => setParam(pid, fromDisplay(tag, Number((e.target as HTMLInputElement).value), num), true, ty)}
                        className="hf-slider" style={{ ["--pct" as string]: `${((toDisplay(tag, num) - k.min) / (k.max - k.min || 1)) * 100}%`, ["--from" as string]: k.min < 0 && k.max > 0 ? `${(-k.min / (k.max - k.min)) * 100}%` : "0%", ["--acc" as string]: accent, cursor: disabled ? "default" : "pointer" }} />
                    ) : (
                      <input type="number" defaultValue={Number(toDisplay(tag, num).toFixed(3))} step={k.step} key={pid + ":" + num}
                        disabled={disabled}
                        onBlur={e => { const n = Number(e.target.value); if (!Number.isNaN(n)) setParam(pid, fromDisplay(tag, n, num), true, ty); }}
                        style={{ width: 120, padding: "5px 10px", borderRadius: 8, fontSize: 13, outline: "none",
                          background: "var(--forge-iron)", border: "1px solid var(--forge-border)", color: "var(--forge-text)" }} />
                    )}
                  </div>
                );
              })}
              </div>))}
              </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
