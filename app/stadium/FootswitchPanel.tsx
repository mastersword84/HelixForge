'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LED, COLOR_OFF, COLOR_AUTO } from '@/lib/led-colors';

/**
 * The Helix Stadium floor: two rows of six footswitches (the sixth of each row is a mode switch).
 * Protocol (from captures):
 *   attach   /attachBlockBypassController [seq, flow, slot, 1]  -> reply [seq, cid, cid]  (new or existing controller)
 *   source   /ControllerSourceSet        [seq, cid, 1, localId, 1]  + /CidBehaviorSet [seq, cid, 0]
 *   clear    /removeControllerSource [seq, cid] + /removeController [seq, cid]
 *   label    /PropertyValueSet iib  {key_: "preset.floorboard.stomp.a.N.label", type: "s", val_}
 *   press    /BlockEnableSet [seq, flow, slot, enable]
 * Top row stomps 1-5 are labels a.1-a.5 on local ids 25-29; bottom row 6-10 are a.7-a.11 on local ids 31-35.
 */

interface Pos { key: string; label: number; local: number; row: 0 | 1; col: number }
const POSITIONS: Pos[] = [
  ...[1, 2, 3, 4, 5].map(n => ({ key: `t${n}`, label: n, local: 24 + n, row: 0 as const, col: n - 1 })),
  ...[1, 2, 3, 4, 5].map(n => ({ key: `b${n}`, label: 6 + n, local: 30 + n, row: 1 as const, col: n - 1 })),
];
const OFF = COLOR_OFF, AUTO = COLOR_AUTO;

interface Ctrl { cid_: number; tid_: number; trig: number }
interface Src { id__: number; locl: number; ctxt: number; cmds?: number[] }
interface BlockRef { flow: number; slot: number; cid: number; tid: number; on: boolean }
interface Cmd { func: number; pvlc: number; pvlg: number; pvlh: number }
interface State {
  cmds: Map<number, Cmd>;
  ctrls: Ctrl[]; srcs: Src[]; scid: Map<number, number[]>;
  blocks: BlockRef[]; labels: Record<number, string>; colors: Record<number, number>;
  labelsB: Record<number, string>; colorsB: Record<number, number>;
}
export interface BlockInfo { name: string; color: string }

function parse(d: Record<string, unknown>): State | null {
  const cg = d['cg__'] as { entt?: { ctrl?: Ctrl[]; srcs?: Src[]; cmnd?: Array<Record<string, number>>; sm__?: { scid?: unknown[] } } } | undefined;
  const entt = cg?.entt;
  if (!entt?.ctrl || !entt.srcs) return null;
  const scid = new Map<number, number[]>();
  const sc = entt.sm__?.scid ?? [];
  for (let i = 0; i + 1 < sc.length; i += 2) scid.set(Number(sc[i]), sc[i + 1] as number[]);
  const blocks: BlockRef[] = [];
  const flows = (d['sfg_'] as { flow?: Array<{ blks?: unknown[] }> } | undefined)?.flow ?? [];
  flows.forEach((f, fi) => {
    const b = f.blks ?? [];
    for (let i = 0; i + 1 < b.length; i += 2) {
      const blk = b[i + 1] as { cid_?: number; tid_?: number; enbl?: number | boolean; mdls?: unknown[] } | null;
      if (blk && Array.isArray(blk.mdls) && blk.mdls.length)
        blocks.push({ flow: fi, slot: Number(b[i]), cid: blk.cid_ ?? 0, tid: blk.tid_ ?? 0, on: blk.enbl === 1 || blk.enbl === true });
    }
  });
  const labels: Record<number, string> = {}, colors: Record<number, number> = {};
  const labelsB: Record<number, string> = {}, colorsB: Record<number, number> = {};
  for (const p of (d['pm__'] as Array<{ key_: string; val_: unknown }> | undefined) ?? []) {
    const m = /^preset\.floorboard\.stomp\.([ab])\.(\d+)\.(label|color)$/.exec(p.key_);
    if (!m) continue;
    const [lt, ct] = m[1] === 'a' ? [labels, colors] : [labelsB, colorsB];
    if (m[3] === 'label') lt[Number(m[2])] = String(p.val_ ?? ''); else ct[Number(m[2])] = Number(p.val_);
  }
  const cmds = new Map<number, Cmd>();
  for (const c of entt.cmnd ?? []) cmds.set(c.cid_, { func: c.func, pvlc: c.pvlc, pvlg: c.pvlg, pvlh: c.pvlh });
  return { cmds, ctrls: entt.ctrl, srcs: entt.srcs, scid, blocks, labels, colors, labelsB, colorsB };
}

const hex = (s: string) => Array.from(new TextEncoder().encode(s)).map(b => b.toString(16).padStart(2, '0')).join('');
const mpstr = (s: string) => { const n = new TextEncoder().encode(s).length; return (n < 32 ? (0xa0 + n).toString(16) : 'd9' + n.toString(16).padStart(2, '0')) + hex(s); };
const propBlob = (key: string, type: 's' | 'i', val: string | number) =>
  '6c6176707067736d' + '83' + 'ce' + hex('key_') + mpstr(key) + 'ce' + hex('type') + mpstr(type) + 'ce' + hex('val_') +
  (type === 's' ? mpstr(String(val)) : Number(val).toString(16).padStart(2, '0'));

function StompSwitch({ on, color, active }: { on: boolean; color: string; active: boolean }) {
  return (
    <div style={{
      width: 58, height: 58, borderRadius: '50%', position: 'relative',
      background: on ? color : `color-mix(in srgb, ${color} 18%, #15161a)`,
      boxShadow: on ? `0 0 14px ${color}99, inset 0 0 4px #0008` : 'inset 0 0 4px #0008',
      outline: active ? '2px solid #fff' : 'none', outlineOffset: 3,
    }}>
      <div style={{
        position: 'absolute', inset: 8, borderRadius: '50%',
        background: 'radial-gradient(circle at 35% 30%, #5b5e66, #2b2d33 55%, #1a1b1f)',
        border: '2px solid #0a0a0c', boxShadow: '0 2px 4px #000a',
      }}>
        <div style={{ position: 'absolute', inset: 5, borderRadius: '50%', background: 'radial-gradient(circle at 40% 35%, #8a8d95, #3a3c42 70%)' }} />
      </div>
    </div>
  );
}

function ModeSwitch({ title, sub }: { title: React.ReactNode; sub: string }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, opacity: 0.85 }}>
      <div style={{ width: '100%', height: 34, background: '#08090b', borderRadius: 4, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 13, fontWeight: 600, lineHeight: 1.1 }}>
        <span>{title}</span><span style={{ fontSize: 8, color: '#9aa', letterSpacing: 1 }}>{sub}</span>
      </div>
      <div style={{ width: 58, height: 58, borderRadius: '50%', background: '#2a2b30', position: 'relative' }}>
        <div style={{ position: 'absolute', inset: 8, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%, #5b5e66, #2b2d33 55%, #1a1b1f)', border: '2px solid #0a0a0c' }} />
      </div>
    </div>
  );
}

export function FootswitchPanel({ ip, blockInfo, refreshKey, onChanged }: {
  ip: string;
  /** "flow:slot" -> name and category color for the blocks on screen */
  blockInfo: Record<string, BlockInfo>;
  refreshKey: unknown;
  onChanged: () => void;
}) {
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [bank, setBank] = useState<'a' | 'b'>('a');
  const ctxtNum = bank === 'a' ? 1 : 2;
  const seq = useRef(12000);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/stadium/editbuffer?ip=${encodeURIComponent(ip)}`);
      const j = await r.json() as { ok: boolean; data?: Record<string, unknown> };
      if (j.ok && j.data) setSt(parse(j.data));
    } catch { /* ignore */ }
  }, [ip]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fetches device state on mount and after chain changes
  useEffect(() => { void load(); }, [load, refreshKey]);

  const send = useCallback(async (address: string, typeTags: string, args: Array<number | { hex: string }>) => {
    const r = await fetch('/api/stadium/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip, port: '2002', address, typeTags, args, waitReply: true }),
    });
    return await r.json() as { reply?: { args?: number[] } };
  }, [ip]);

  const run = useCallback(async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } finally {
      setBusy(false);
      setTimeout(() => { void load(); onChanged(); }, 500);
    }
  }, [load, onChanged]);

  const assign = (b: BlockRef, local: number) => run(async () => {
    const att = await send('/attachBlockBypassController', 'iiii', [seq.current++, b.flow, b.slot, 1]);
    const cid = att.reply?.args?.[1];
    if (cid == null) return;
    await send('/ControllerSourceSet', 'iiiii', [seq.current++, cid, 1, local, ctxtNum]);
    await send('/CidBehaviorSet', 'iii', [seq.current++, cid, 0]);
  });
  const clear = (cid: number) => run(async () => {
    await send('/removeControllerSource', 'ii', [seq.current++, cid]);
    await send('/removeController', 'ii', [seq.current++, cid]);
  });
  const setProp = (n: number, what: 'label' | 'color', v: string | number) => run(async () => {
    await send('/PropertyValueSet', 'iib', [seq.current++, 0, { hex: propBlob(`preset.floorboard.stomp.${bank}.${n}.${what}`, what === 'label' ? 's' : 'i', v) }]);
  });
  /** MIDI command parameter: index 2 = channel, 6 = CC/note number, 7 = value */
  const setCmd = (cmdId: number, idx: number, v: number) => run(async () => {
    await send('/setCommandParamVal', 'iiii', [seq.current++, cmdId, idx, v]);
  });
  const press = (blocks: BlockRef[]) => run(async () => {
    for (const b of blocks) await send('/BlockEnableSet', 'iiii', [seq.current++, b.flow, b.slot, b.on ? 0 : 1]);
  });

  if (!st) return null;
  const L = bank === 'a' ? st.labels : st.labelsB;
  const Co = bank === 'a' ? st.colors : st.colorsB;

  const itemsFor = (p: Pos) => {
    const src = st.srcs.find(s => s.ctxt === ctxtNum && s.locl === p.local);
    const cids = src ? st.scid.get(src.id__) ?? [] : [];
    return cids.map(cid => {
      const c = st.ctrls.find(x => x.cid_ === cid);
      const blk = st.blocks.find(b => b.cid === cid) ?? st.blocks.find(b => c && b.tid === c.tid_);
      return { cid, blk };
    });
  };
  const info = (b?: BlockRef) => (b ? blockInfo[`${b.flow}:${b.slot}`] : undefined);

  const selPos = POSITIONS.find(p => p.key === sel) ?? null;
  const selItems = selPos ? itemsFor(selPos) : [];
  const selSrc = selPos ? st.srcs.find(x => x.ctxt === ctxtNum && x.locl === selPos.local) : undefined;
  const selCmdId = selSrc?.cmds?.[0] ?? -1;
  const selCmd = selCmdId >= 0 ? st.cmds.get(selCmdId) : undefined;

  const cell = (p: Pos) => {
    const items = itemsFor(p);
    const blks = items.map(i => i.blk).filter((b): b is BlockRef => !!b);
    const first = info(blks[0]);
    const text = L[p.label] || first?.name || '';
    const on0 = blks.length > 0 && blks.every(b => b.on);
    const custom = Co[p.label];
    const isOff = custom === OFF;
    const on = on0 && !isOff;
    const color = custom != null && LED[custom] ? LED[custom] : isOff ? '#3a3d44' : first?.color ?? '#6a6f7a';
    return (
      <div key={p.key} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <button onClick={() => setSel(sel === p.key ? null : p.key)} title="Edit this footswitch" style={{
          width: '100%', height: 34, background: '#08090b', borderRadius: 4, border: 'none', cursor: 'pointer',
          color: blks.length && !on ? '#5c606a' : '#fff', fontSize: 13, fontWeight: 600, padding: '0 6px',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>{text || <span style={{ color: '#3b3f48' }}>—</span>}</button>
        <button disabled={busy || blks.length === 0} onClick={() => void press(blks)} title={blks.length ? 'Press (toggle the block)' : 'Nothing assigned'}
          style={{ background: 'none', border: 'none', padding: 0, cursor: blks.length ? 'pointer' : 'default' }}>
          <StompSwitch on={on} color={color} active={sel === p.key} />
        </button>
      </div>
    );
  };

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', padding: '16px 18px', background: 'var(--forge-black)' }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--forge-faint)', marginBottom: 10, fontWeight: 700 }}>
        FOOTSWITCHES
        <span style={{ marginLeft: 12, display: 'inline-flex', gap: 4 }}>
          {(['a', 'b'] as const).map(b => (
            <button key={b} onClick={() => { setBank(b); setSel(null); }} style={{ padding: '2px 12px', borderRadius: 999, fontSize: 11, fontWeight: 700, cursor: 'pointer', border: '1px solid var(--forge-border)', background: bank === b ? 'var(--forge-text)' : 'transparent', color: bank === b ? '#000' : 'var(--forge-muted)' }}>STOMP {b.toUpperCase()}</button>
          ))}
        </span>
        {busy && <span style={{ color: 'var(--forge-ember)' }}>· working…</span>}
      </div>
      <div style={{ background: '#1b1c20', borderRadius: 12, padding: '14px 18px', maxWidth: 1060 }}>
        {[0, 1].map(row => (
          <div key={row} style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 14, marginBottom: row === 0 ? 18 : 0, paddingBottom: row === 0 ? 18 : 0, borderBottom: row === 0 ? '2px solid #0b0b0d' : undefined }}>
            {POSITIONS.filter(p => p.row === row).map(cell)}
            {row === 0
              ? <ModeSwitch title={<><span style={{ background: '#fff', color: '#000', padding: '0 4px', borderRadius: 2 }}>STOMP A</span> PRESET</>} sub="⤓ MORE" />
              : <ModeSwitch title="TAP" sub="⤓ TUNER" />}
          </div>
        ))}
      </div>

      {selPos && (
        <div style={{ marginTop: 14, padding: 14, background: 'var(--forge-iron)', border: '1px solid var(--forge-border)', borderRadius: 12, maxWidth: 1060 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <b style={{ color: 'var(--forge-ember)' }}>{selPos.row === 0 ? 'Top' : 'Bottom'} row, switch {selPos.col + 1}</b>
            <input defaultValue={L[selPos.label] ?? ''} key={selPos.key + ':' + (L[selPos.label] ?? '')} placeholder="label (blank = block name)" disabled={busy}
              onBlur={e => { if (e.target.value !== (L[selPos.label] ?? '')) void setProp(selPos.label, 'label', e.target.value); }}
              style={{ flex: 1, minWidth: 180, background: 'var(--forge-black)', border: '1px solid var(--forge-border)', borderRadius: 999, outline: 'none', color: 'var(--forge-text)', fontSize: 13, padding: '6px 14px' }} />
            <span style={{ display: 'flex', gap: 5, alignItems: 'center' }} title="LED color">
              <button onClick={() => void setProp(selPos.label, 'color', AUTO)} disabled={busy} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, cursor: 'pointer', background: 'transparent', color: 'var(--forge-muted)', border: '1px solid var(--forge-border)' }}>auto</button>
              <button onClick={() => void setProp(selPos.label, 'color', OFF)} disabled={busy} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 999, cursor: 'pointer', background: 'transparent', color: 'var(--forge-muted)', border: Co[selPos.label] === OFF ? '2px solid #fff' : '1px solid var(--forge-border)' }}>off</button>
              {Object.entries(LED).map(([n, c]) => (
                <button key={n} onClick={() => void setProp(selPos.label, 'color', Number(n))} disabled={busy} title={`color ${n}`}
                  style={{ width: 18, height: 18, borderRadius: '50%', background: c, cursor: 'pointer', border: Co[selPos.label] === Number(n) ? '2px solid #fff' : '1px solid #0006' }} />
              ))}
            </span>
          </div>
          <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {selItems.map(({ cid, blk }) => (
              <span key={cid} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 6px 4px 12px', borderRadius: 999, background: 'var(--forge-black)', fontSize: 13 }}>
                {info(blk)?.name ?? `Controller ${cid}`}
                <button disabled={busy} onClick={() => void clear(cid)} title="Clear assignment" style={{ border: 'none', background: 'transparent', color: 'var(--forge-muted)', cursor: 'pointer' }}>✕</button>
              </span>
            ))}
            {selItems.length === 0 && !selCmd && <span style={{ fontSize: 13, color: 'var(--forge-faint)' }}>Nothing assigned.</span>}
            <select disabled={busy} value="" onChange={e => { const [f, s] = e.target.value.split(':').map(Number); const b = st.blocks.find(x => x.flow === f && x.slot === s); if (b) void assign(b, selPos.local); }}
              style={{ background: 'var(--forge-black)', color: 'var(--forge-text)', border: '1px dashed var(--forge-border)', borderRadius: 999, padding: '5px 12px', fontSize: 13 }}>
              <option value="" disabled>＋ add block…</option>
              {st.blocks.map(b => <option key={`${b.flow}:${b.slot}`} value={`${b.flow}:${b.slot}`}>{info(b)?.name ?? `Block ${b.slot}`}{b.cid ? ' (move here)' : ''}</option>)}
            </select>
          </div>
          {selCmd && (
            <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', fontSize: 13 }}>
              <b style={{ color: 'var(--forge-muted)' }}>MIDI {selCmd.func === 1 ? 'CC' : `command ${selCmd.func}`}</b>
              {([['Channel', 2, selCmd.pvlc, 1, 16], [selCmd.func === 1 ? 'CC #' : 'Number', 6, selCmd.pvlg, 0, 127], ['Value', 7, selCmd.pvlh, 0, 127]] as Array<[string, number, number, number, number]>).map(([label, idx, val, lo, hi]) => (
                <label key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{label}
                  <input type="number" min={lo} max={hi} defaultValue={val} key={idx + ':' + val} disabled={busy}
                    onBlur={e => { const n = Math.max(lo, Math.min(hi, Math.round(Number(e.target.value)))); if (!Number.isNaN(n) && n !== val) void setCmd(selCmdId, idx, n); }}
                    onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
                    style={{ width: 70, background: 'var(--forge-black)', border: '1px solid var(--forge-border)', borderRadius: 8, color: 'var(--forge-text)', padding: '4px 8px', outline: 'none' }} />
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
