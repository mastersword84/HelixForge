"use client";
/**
 * Input / output / split / join blocks. They hold real preset parameters (Trim, Gate, Output Level, ...)
 * but are not part of the draggable effects chain, so they get their own strip. Selecting one opens the
 * normal block inspector; the dropdown changes its source (/ModelSet, same as swapping an amp).
 */
import { useEffect, useRef, useState } from 'react';
import numericIdMap from '@/lib/helix-numeric-id-map.json';
import { BlockInspector, type ParamValue } from './BlockInspector';
import type { EditableBlock } from './SignalChainEditor';

type Pair = { slotIdx: number; block: unknown };
const IDS = numericIdMap as Record<string, string>;
const NUMERIC_OF: Record<string, number> = Object.fromEntries(Object.entries(IDS).map(([k, v]) => [v, Number(k)]));

// Stadium-app order, names and icons for the source lists
const INPUTS: Array<[string, string, string]> = [
  ['P35_InputNone', 'None', 'None'], ['P35_InputInst1', 'Instrument 1', 'Guitar1'], ['P35_InputInst2', 'Instrument 2', 'Guitar2'],
  ['P35_InputInst1_2', 'Instrument 1+2', 'Guitar12Stereo'], ['P35_InputMic', 'Mic', 'Mic'], ['P35_InputSPDIF', 'S/PDIF', 'SPDIF'],
  ['P35_InputReturn1', 'Return 1', 'Return'], ['P35_InputReturn2', 'Return 2', 'Return'], ['P35_InputReturn3', 'Return 3', 'Return'],
  ['P35_InputReturn4', 'Return 4', 'Return'], ['P35_InputReturn1_2', 'Return 1/2', 'Return'], ['P35_InputReturn3_4', 'Return 3/4', 'Return'],
  ['P35_InputUSB3_4', 'USB 3/4', 'USB'], ['P35_InputUSB5_6', 'USB 5/6', 'USB'], ['P35_InputUSB7_8', 'USB 7/8', 'USB'],
];
const OUTPUTS: Array<[string, string, string]> = [
  ['P35_OutputNone', 'None', 'None'], ['P35_OutputPath2A', 'Path 2A', 'Path2'], ['P35_OutputPath2B', 'Path 2B', 'Path2'],
  ['P35_OutputPath2A_B', 'Path 2A+B', 'Path2'], ['P35_OutputMatrix', 'Matrix', 'Matrix'], ['P35_OutputXLR', 'XLR', 'XLRDirect'],
  ['P35_OutputQtrInch', '1/4 inch', '14Direct'], ['P35_OutputPhones', 'Phones', 'PhonesDirect'], ['P35_OutputSPDIF', 'S/PDIF', 'SPDIF'],
  ['P35_OutputUSB1_2', 'USB 1/2', 'USB'], ['P35_OutputUSB3_4', 'USB 3/4', 'USB'], ['P35_OutputUSB5_6', 'USB 5/6', 'USB'],
  ['P35_OutputSend1_2', 'Send 1/2', 'Send'], ['P35_OutputSend3_4', 'Send 3/4', 'Send'],
];
const KNOWN = new Map([...INPUTS, ...OUTPUTS, ['P35_InputVariax', 'Variax', 'Variax'], ['P35_InputVariaxMags', 'Variax Mags', 'VariaxMags']].map(([c, n, i]) => [c, { name: n, icon: i }]));

/** The Stadium app's round chain-block image for an input/output model (numeric id from the edit buffer). */
export const ioBlockIcon = (numericId?: number) => {
  const cat = numericId != null ? IDS[String(numericId)] : undefined;
  return `/helix-icons/io/Block_IO_${(cat && KNOWN.get(cat)?.icon) || 'Guitar1'}.png`;
};

function pretty(cat: string): string {
  const k = KNOWN.get(cat);
  if (k) return k.name;
  return cat.replace(/^P35_(Input|Output|AppDSP)/, '').replace(/(\d)_(\d)/g, '$1/$2')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).trim() || cat;
}
const iconOf = (cat: string) => { const i = KNOWN.get(cat)?.icon ?? (cat.startsWith('P35_Input') ? 'Guitar1' : 'Path2'); return `/helix-icons/io/Inspector_IO_${i}.png`; };

interface Item { flow: number; slot: number; cat: string; kind: 'input' | 'output' | 'split' | 'join'; parm: Array<Record<string, unknown>> }

export function IoBlocksPanel({ ip, chainA, chainB, liveVals, onChanged, sel, setSel }: {
  ip: string; chainA: Pair[]; chainB: Pair[]; liveVals: Record<string, number | boolean>; onChanged: () => void;
  sel: { flow: number; slot: number } | null; setSel: (s: { flow: number; slot: number } | null) => void;
}) {
  const [openState, setOpen] = useState(false);
  const open = openState || sel !== null;
  const [seq, setSeq] = useState(40000);
  const [pick, setPick] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  // bring the settings into view when a circle on the chain (or a chip) is clicked
  const selKey = sel ? `${sel.flow}:${sel.slot}` : '';
  useEffect(() => {
    if (!selKey) return;
    const t = setTimeout(() => wrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => clearTimeout(t);
  }, [selKey]);

  const items: Item[] = [];
  [chainA, chainB].forEach((chain, flow) => {
    for (const { slotIdx, block } of chain) {
      const m = (block as { mdls?: Array<{ id__?: number; parm?: Array<Record<string, unknown>> }> }).mdls?.[0];
      const cat = m?.id__ != null ? IDS[String(m.id__)] : undefined;
      if (!cat) continue;
      const kind = cat.startsWith('P35_Input') ? 'input' : cat.startsWith('P35_Output') ? 'output'
        : cat.startsWith('P35_AppDSPSplit') ? 'split' : cat.startsWith('P35_AppDSPJoin') ? 'join' : null;
      if (kind) items.push({ flow, slot: slotIdx, cat, kind, parm: m?.parm ?? [] });
    }
  });
  items.sort((a, b) => a.flow - b.flow || a.slot - b.slot);
  const cur = sel ? items.find(i => i.flow === sel.flow && i.slot === sel.slot) : undefined;

  // DSP 1 is Path 1 and DSP 2 is Path 2; slots 14+ are that path's lower (B) arm
  const label = (i: Item) => {
    const path = `Path ${i.flow + 1}${i.slot >= 14 ? ' (B arm)' : ''}`;
    return i.kind === 'input' ? `Input ${path}` : i.kind === 'output' ? `Output ${path}` : i.kind === 'split' ? `Split ${path}` : `Join ${path}`;
  };

  const send = async (address: string, typeTags: string, args: number[]) => {
    const n = seq; setSeq(s => s + 1);
    await fetch('/api/stadium/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip, port: '2002', address, typeTags, args: [n, ...args] }),
    }).catch(() => {});
  };
  const sendParam = (pid: number, value: number, ty?: string) => {
    if (!cur) return;
    void send('/ParamValueSet', ty === 'b' ? (value ? 'iiiiiTi' : 'iiiiiFi') : ty === 'i' ? 'iiiiiii' : 'iiiiifi',
      [cur.flow, cur.slot, 0, pid, ty === 'i' ? Math.round(value) : value, -1]);
  };
  const setSource = async (numId: number) => {
    if (!cur) return;
    await send('/ModelSet', 'iiiii', [cur.flow, cur.slot, 0, numId]);
    setTimeout(onChanged, 700);
  };

  const params: ParamValue[] | null = cur && !cur.cat.endsWith('None')
    ? cur.parm.filter(p => typeof p['pid_'] === 'number' && (p['pid_'] as number) < 100)
        .map(p => ({ pid: p['pid_'] as number, value: (liveVals[`${cur.flow}:${cur.slot}:${p['pid_']}`] ?? p['valu']) as number | boolean | string }))
    : null;
  const block: EditableBlock | null = cur
    ? { slot: cur.slot, dsp: (cur.flow + 1) as 1 | 2, path: cur.slot < 14 ? 0 : 1, model: cur.cat, name: pretty(cur.cat), type: cur.kind, bypassed: false, fixed: true } as EditableBlock
    : null;
  const options = cur && (cur.kind === 'input' || cur.kind === 'output')
    ? (cur.kind === 'input' ? INPUTS : OUTPUTS).map(([c, , ]) => ({ cat: c, n: NUMERIC_OF[c], name: pretty(c) })).filter(o => o.n != null)
    : [];
  // keep a current source that isn't in the standard list (e.g. Variax) selectable
  if (cur && options.length && !options.some(o => o.cat === cur.cat)) options.push({ cat: cur.cat, n: NUMERIC_OF[cur.cat], name: pretty(cur.cat) });

  return (
    <div ref={wrapRef} style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)', scrollMarginTop: 8 }}>
      <button onClick={() => { if (open) { setOpen(false); setSel(null); } else setOpen(true); }} style={{
        width: '100%', textAlign: 'left', padding: '12px 22px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        background: 'transparent', border: 'none', color: 'var(--forge-text)',
      }}>{open ? '▾' : '▸'} Inputs and outputs <span style={{ fontWeight: 500, color: 'var(--forge-faint)', fontSize: 12 }}>input source, trim, gate, output level and pan</span></button>
      {open && (
        <div>
          <div style={{ padding: '0 22px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[0, 1].map(flow => {
              const row = items.filter(i => i.flow === flow);
              if (!row.length) return null;
              return (
                <div key={flow} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ width: 56, fontSize: 12, fontWeight: 800, color: 'var(--forge-faint)', letterSpacing: 1 }}>DSP {flow + 1}</span>
                  {row.map(i => {
                    const on = sel?.flow === i.flow && sel?.slot === i.slot;
                    return (
                      <button key={i.slot} onClick={() => setSel(on ? null : { flow: i.flow, slot: i.slot })} style={{
                        padding: '8px 14px', borderRadius: 10, cursor: 'pointer', fontSize: 13, textAlign: 'left',
                        border: `1px solid ${on ? 'var(--forge-bronze, #c8863a)' : 'var(--forge-border)'}`,
                        background: on ? 'color-mix(in srgb, var(--forge-bronze, #c8863a) 22%, var(--forge-black))' : 'var(--forge-iron)',
                        color: 'var(--forge-text)',
                      }}>
                        <div style={{ fontSize: 11, color: 'var(--forge-faint)' }}>{label(i)}</div>
                        <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {(i.kind === 'input' || i.kind === 'output') && <img src={iconOf(i.cat)} alt="" width={18} height={18} style={{ objectFit: 'contain' }} />}
                          {pretty(i.cat)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          {cur && block && (
            <>
              {options.length > 0 && (
                <div style={{ padding: '0 22px 10px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                  <span style={{ color: 'var(--forge-muted)' }}>{cur.kind === 'input' ? 'Input source' : 'Output'}:</span>
                  <div style={{ position: 'relative' }}>
                    <button onClick={() => setPick(v => !v)} style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 12px', borderRadius: 8, cursor: 'pointer', fontSize: 14, fontWeight: 700,
                      background: 'var(--forge-iron)', color: 'var(--forge-text)', border: '1px solid var(--forge-border)',
                    }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={iconOf(cur.cat)} alt="" width={22} height={22} style={{ objectFit: 'contain' }} />
                      {pretty(cur.cat)} <span style={{ fontSize: 10, color: 'var(--forge-faint)' }}>▾</span>
                    </button>
                    {pick && (
                      <div style={{
                        position: 'absolute', zIndex: 20, top: '100%', left: 0, marginTop: 4, minWidth: 220, maxHeight: 420, overflowY: 'auto',
                        background: '#1b1c20', border: '1px solid var(--forge-border)', borderRadius: 10, boxShadow: '0 10px 30px #000a', padding: '4px 0',
                      }}>
                        {options.map(o => (
                          <button key={o.cat} onClick={() => { setPick(false); if (o.cat !== cur.cat) void setSource(o.n); }} style={{
                            display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '8px 16px', cursor: 'pointer', border: 'none',
                            fontSize: 15, fontWeight: 700, color: 'var(--forge-text)',
                            background: o.cat === cur.cat ? 'color-mix(in srgb, var(--forge-bronze, #c8863a) 25%, #1b1c20)' : 'transparent',
                          }}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={iconOf(o.cat)} alt="" width={26} height={26} style={{ objectFit: 'contain' }} />
                            {o.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              <BlockInspector
                key={`${cur.flow}:${cur.slot}:${cur.cat}`}
                block={block}
                allModels={[]}
                params={params}
                onParamChange={sendParam}
                hideBrowser
                onReplace={() => {}}
                onToggleBypass={() => {}}
                onClose={() => setSel(null)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}
