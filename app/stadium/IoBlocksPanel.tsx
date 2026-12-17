"use client";
/**
 * Input / output / split / join blocks. They hold real preset parameters (Trim, Gate, Output Level, ...)
 * but are not part of the draggable effects chain, so they get their own strip. Selecting one (here or by
 * clicking the circles at the ends of the chain) opens the normal block inspector with the Stadium-style
 * source list on the left; choosing a source sends /ModelSet, same as swapping an amp.
 */
import { useEffect, useRef, useState } from 'react';
import numericIdMap from '@/lib/helix-numeric-id-map.json';
import { modelParams } from '@/lib/param-format';
import { propBlobHex } from '@/lib/property-blob';
import { BlockInspector, type ParamValue } from './BlockInspector';
import type { EditableBlock } from './SignalChainEditor';

type Pair = { slotIdx: number; block: unknown };
const IDS = numericIdMap as Record<string, string>;
const NUMERIC_OF: Record<string, number> = Object.fromEntries(Object.entries(IDS).map(([k, v]) => [v, Number(k)]));

// [catalog id, Stadium name, icon token]
const INPUTS: Array<[string, string, string]> = [
  ['P35_InputNone', 'None', 'None'], ['P35_InputInst1', 'Instrument 1', 'Guitar1'], ['P35_InputInst2', 'Instrument 2', 'Guitar2'],
  ['P35_InputInst1_2', 'Instrument 1+2', 'Guitar12Stereo'], ['P35_InputMic', 'Mic', 'Mic'], ['P35_InputSPDIF', 'S/PDIF', 'SPDIF'],
  ['P35_InputReturn1', 'Return 1', 'Return'], ['P35_InputReturn2', 'Return 2', 'Return'], ['P35_InputReturn3', 'Return 3', 'Return'],
  ['P35_InputReturn4', 'Return 4', 'Return'], ['P35_InputReturn1_2', 'Return 1/2', 'Return'], ['P35_InputReturn3_4', 'Return 3/4', 'Return'],
  ['P35_InputUSB3_4', 'USB 3/4', 'USB'], ['P35_InputUSB5_6', 'USB 5/6', 'USB'], ['P35_InputUSB7_8', 'USB 7/8', 'USB'],
];
// Stadium order. Greyed out in the Stadium app for this preset: Path 2B, Path 2A+B, S/PDIF, USB 1/2.
const OUTPUTS: Array<[string, string, string]> = [
  ['P35_OutputMatrix', 'Matrix 1/4", XLR, Phones', 'Matrix'], ['P35_OutputQtrInch', '1/4" Direct', '14Direct'],
  ['P35_OutputXLR', 'XLR Direct', 'XLRDirect'], ['P35_OutputPhones', 'Phones Direct', 'PhonesDirect'],
  ['P35_OutputPath2A', 'Path 2A', 'Path2'], ['P35_OutputPath2B', 'Path 2B', 'Path2'], ['P35_OutputPath2A_B', 'Path 2A+B', 'Path2'],
  ['P35_OutputSPDIF', 'S/PDIF', 'SPDIF'], ['P35_OutputSend1_2', 'Send 1/2', 'Send'], ['P35_OutputSend3_4', 'Send 3/4', 'Send'],
  ['P35_OutputUSB1_2', 'USB 1/2', 'USB'], ['P35_OutputUSB3_4', 'USB 3/4', 'USB'], ['P35_OutputUSB5_6', 'USB 5/6', 'USB'],
];
const OUT_DISABLED = new Set(['P35_OutputPath2B', 'P35_OutputPath2A_B', 'P35_OutputSPDIF', 'P35_OutputUSB1_2']);
const KNOWN = new Map<string, { name: string; icon: string }>([
  ...INPUTS, ...OUTPUTS, ['P35_InputVariax', 'Variax', 'Variax'], ['P35_InputVariaxMags', 'Variax Mags', 'VariaxMags'], ['P35_OutputNone', 'None', 'None'],
].map(([c, n, i]) => [c, { name: n, icon: i }] as [string, { name: string; icon: string }]));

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
const iconOf = (cat: string) => `/helix-icons/io/Inspector_IO_${KNOWN.get(cat)?.icon ?? (cat.startsWith('P35_Input') ? 'Guitar1' : 'Path2')}.png`;

interface Item { flow: number; slot: number; cat: string; kind: 'input' | 'output' | 'split' | 'join'; parm: Array<Record<string, unknown>> }

// Input Z is a per-preset property (not a block parameter): preset.inst1.z / preset.inst2.z
const Z_KEYS: Record<string, Array<[string, string]>> = {
  P35_InputInst1: [['preset.inst1.z', 'Input Z']], P35_InputInst2: [['preset.inst2.z', 'Input Z']],
  P35_InputInst1_2: [['preset.inst1.z', 'Input Z (Instrument 1)'], ['preset.inst2.z', 'Input Z (Instrument 2)']],
};
const Z_OPTIONS: string[] = (() => {
  const d = modelParams('P35_InputInst1')?.find(p => p.pid === 1);
  return Array.isArray(d?.t) ? (d!.t as string[]) : [];
})();

export function IoBlocksPanel({ ip, chainA, chainB, liveVals, onChanged, sel, setSel }: {
  ip: string; chainA: Pair[]; chainB: Pair[]; liveVals: Record<string, number | boolean>; onChanged: () => void;
  sel: { flow: number; slot: number } | null; setSel: (s: { flow: number; slot: number } | null) => void;
}) {
  const [openState, setOpen] = useState(false);
  const open = openState || sel !== null;
  const [seq, setSeq] = useState(40000);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [zVals, setZVals] = useState<Record<string, number>>({});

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

  const zKeys = cur ? (Z_KEYS[cur.cat] ?? []) : [];
  const zSig = zKeys.map(k => k[0]).join(',');
  useEffect(() => {
    if (!zSig) return;
    let dead = false;
    for (const key of zSig.split(',')) {
      fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(key)}`)
        .then(r => r.json())
        .then((j: { ok?: boolean; raw?: { val_?: unknown } }) => { if (!dead && j.ok && typeof j.raw?.val_ === 'number') setZVals(s => ({ ...s, [key]: j.raw!.val_ as number })); })
        .catch(() => {});
    }
    return () => { dead = true; };
  }, [zSig, ip]);

  const send = async (address: string, typeTags: string, args: Array<number | { hex: string }>) => {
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
  const snapToggle = async (pid: number, on: boolean, ty: string | undefined, value: number) => {
    if (!cur) return;
    if (on) {
      const tags = ty === 'b' ? (value ? 'iiiiiT' : 'iiiiiF') : ty === 'i' ? 'iiiiii' : 'iiiiif';
      await send('/assignSnapParam', tags, [cur.flow, cur.slot, 0, pid, ty === 'i' ? Math.round(value) : value]);
    } else {
      const tid = cur.parm.find(p => p['pid_'] === pid)?.['tid_'];
      if (typeof tid === 'number' && tid) await send('/removeSnapshotTarget', 'ii', [tid]);
    }
    setTimeout(onChanged, 500);
  };
  const setSource = async (cat: string) => {
    if (!cur) return;
    const n = NUMERIC_OF[cat];
    if (n == null) return;
    await send('/ModelSet', 'iiiii', [cur.flow, cur.slot, 0, n]);
    setTimeout(onChanged, 700);
  };
  const setZ = async (key: string, v: number) => {
    setZVals(s => ({ ...s, [key]: v }));
    await send('/PropertyValueSet', 'iib', [0, { hex: propBlobHex(key, 'i', v) }]);
  };

  const params: ParamValue[] | null = cur
    ? cur.parm.filter(p => typeof p['pid_'] === 'number' && (p['pid_'] as number) < 100)
        .map(p => ({
          pid: p['pid_'] as number,
          value: (liveVals[`${cur.flow}:${cur.slot}:${p['pid_']}`] ?? p['valu']) as number | boolean | string,
          snap: p['snap'] === true, tid: Number(p['tid_'] ?? 0),
        }))
    : null;
  const block: EditableBlock | null = cur
    ? { slot: cur.slot, dsp: (cur.flow + 1) as 1 | 2, path: cur.slot < 14 ? 0 : 1, model: cur.cat, name: pretty(cur.cat), type: cur.kind, bypassed: false, fixed: true } as EditableBlock
    : null;

  // source list (inputs and outputs only), in the Stadium's order
  const sourceItems = cur && (cur.kind === 'input' || cur.kind === 'output')
    ? (cur.kind === 'input' ? INPUTS : OUTPUTS)
        .filter(([c]) => !(cur.kind === 'output' && cur.flow === 1 && /Path2/.test(c)))
        .map(([c, n]) => ({ id: c, name: n, icon: iconOf(c), disabled: cur.kind === 'output' && OUT_DISABLED.has(c) && c !== cur.cat }))
    : null;
  if (cur && sourceItems && !sourceItems.some(o => o.id === cur.cat) && !cur.cat.endsWith('None')) {
    sourceItems.push({ id: cur.cat, name: pretty(cur.cat), icon: iconOf(cur.cat), disabled: false });
  }

  const zRows = zKeys.length > 0 && Z_OPTIONS.length > 0 ? (
    <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {zKeys.map(([key, lab]) => (
        <div key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 14 }}>{lab}</span>
          <select value={zVals[key] ?? 1} onChange={e => void setZ(key, Number(e.target.value))} style={{
            padding: '6px 10px', borderRadius: 8, background: 'var(--forge-iron)', color: 'var(--forge-text)', border: '1px solid var(--forge-border)', fontSize: 13, minWidth: 160,
          }}>
            {Z_OPTIONS.map((o, i) => <option key={i} value={i}>{o}</option>)}
          </select>
        </div>
      ))}
    </div>
  ) : null;

  return (
    <div ref={wrapRef} style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)', scrollMarginTop: 8 }}>
      <button onClick={() => { if (open) { setOpen(false); setSel(null); } else setOpen(true); }} style={{
        width: '100%', textAlign: 'left', padding: '12px 22px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        background: 'transparent', border: 'none', color: 'var(--forge-text)',
      }}>{open ? '▾' : '▸'} Inputs and outputs <span style={{ fontWeight: 500, color: 'var(--forge-faint)', fontSize: 12 }}>or click the guitar and the circles on the chain</span></button>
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
            <BlockInspector
              key={`${cur.flow}:${cur.slot}:${cur.cat}`}
              block={block}
              allModels={[]}
              params={cur.cat.endsWith('None') ? [] : params}
              onParamChange={sendParam}
              onSnapToggle={cur.kind === 'split' || cur.kind === 'join' ? undefined : snapToggle}
              hideBrowser
              sourceList={sourceItems ? {
                kind: cur.kind === 'input' ? 'Input' : 'Output', items: sourceItems, activeId: cur.cat, onPick: id => void setSource(id),
              } : undefined}
              headerKind={cur.kind === 'input' ? 'Input' : cur.kind === 'output' ? 'Output' : cur.kind === 'split' ? 'Split' : 'Join'}
              headerIcon={cur.kind === 'input' || cur.kind === 'output' ? iconOf(cur.cat) : undefined}
              topContent={zRows}
              onReplace={() => {}}
              onToggleBypass={() => {}}
              onClose={() => setSel(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}
