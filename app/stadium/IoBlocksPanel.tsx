"use client";
/**
 * Input / output / split / join blocks. They hold real preset parameters (Trim, Gate, Output Level, ...)
 * but are not part of the draggable effects chain, so they get their own strip. Selecting one opens the
 * normal block inspector; the dropdown changes its source (/ModelSet, same as swapping an amp).
 */
import { useState } from 'react';
import numericIdMap from '@/lib/helix-numeric-id-map.json';
import { BlockInspector, type ParamValue } from './BlockInspector';
import type { EditableBlock } from './SignalChainEditor';

type Pair = { slotIdx: number; block: unknown };
const IDS = numericIdMap as Record<string, string>;
const NUMERIC_OF: Record<string, number> = Object.fromEntries(Object.entries(IDS).map(([k, v]) => [v, Number(k)]));

function pretty(cat: string): string {
  return cat.replace(/^P35_(Input|Output|AppDSP)/, '')
    .replace(/Inst(\d)_(\d)/, 'Instrument $1+$2').replace(/Inst(\d)/, 'Instrument $1')
    .replace(/SPDIF/, 'S/PDIF').replace(/QtrInch/, '1/4 inch').replace(/(\d)_(\d)/g, '$1/$2')
    .replace(/Path(\d)A_B/, 'Path $1A+B').replace(/Path(\d)([AB])/, 'Path $1$2')
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).trim() || cat;
}

interface Item { flow: number; slot: number; cat: string; kind: 'input' | 'output' | 'split' | 'join'; parm: Array<Record<string, unknown>> }

export function IoBlocksPanel({ ip, chainA, chainB, liveVals, onChanged, sel, setSel }: {
  ip: string; chainA: Pair[]; chainB: Pair[]; liveVals: Record<string, number | boolean>; onChanged: () => void;
  sel: { flow: number; slot: number } | null; setSel: (s: { flow: number; slot: number } | null) => void;
}) {
  const [openState, setOpen] = useState(false);
  const open = openState || sel !== null;
  const [seq, setSeq] = useState(40000);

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

  const label = (i: Item) => {
    const path = i.slot < 14 ? 'Path 1' : 'Path 2';
    return i.kind === 'input' ? `Input ${path}` : i.kind === 'output' ? `Output ${path}` : i.kind === 'split' ? 'Split' : 'Join';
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
    ? Object.entries(NUMERIC_OF).filter(([c]) => c.startsWith(cur.kind === 'input' ? 'P35_Input' : 'P35_Output') && !/Nexus|^C63/.test(c))
        .map(([c, n]) => ({ cat: c, n, name: pretty(c) })).sort((a, b) => a.n - b.n)
    : [];

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)' }}>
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
                        <div style={{ fontWeight: 700 }}>{pretty(i.cat)}</div>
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
                  <select value={NUMERIC_OF[cur.cat]} onChange={e => void setSource(Number(e.target.value))} style={{
                    padding: '6px 10px', borderRadius: 8, background: 'var(--forge-iron)', color: 'var(--forge-text)', border: '1px solid var(--forge-border)', fontSize: 13,
                  }}>
                    {options.map(o => <option key={o.cat} value={o.n}>{o.name}</option>)}
                  </select>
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
