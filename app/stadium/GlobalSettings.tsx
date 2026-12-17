"use client";
/**
 * Global settings (tuner, screen, output EQ). These are device "properties" named global.*,
 * read with GET /api/stadium/property and written with /PropertyValueSet (msgpack blob,
 * the same mechanism the footswitch labels use). Writes apply immediately on the device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type Spec =
  | { key: string; label: string; kind: 'toggle' }
  | { key: string; label: string; kind: 'num'; min: number; max: number; step?: number; unit?: string }
  | { key: string; label: string; kind: 'choice'; note?: string };

const GROUPS: Array<{ title: string; hint?: string; items: Spec[] }> = [
  {
    title: 'Tuner',
    items: [
      { key: 'global.tuner.reference.pitch', label: 'Reference pitch', kind: 'num', min: 425, max: 455, step: 1, unit: 'Hz' },
      { key: 'global.tuner.type', label: 'Tuner type', kind: 'choice' },
      { key: 'global.tuner.indicator', label: 'Indicator', kind: 'choice' },
      { key: 'global.tuner.needle.sensitivity', label: 'Needle sensitivity', kind: 'choice' },
      { key: 'global.tuner.input', label: 'Tuner input', kind: 'choice' },
      { key: 'global.tuner.output', label: 'Tuner output', kind: 'choice' },
      { key: 'global.tuner.trails', label: 'Trails', kind: 'toggle' },
      { key: 'global.tuner.volpedalopens', label: 'Volume pedal opens tuner', kind: 'toggle' },
      { key: 'global.tuner.alwaysonplayview', label: 'Always on in Play view', kind: 'toggle' },
      { key: 'global.tuner.alwaysonstomp', label: 'Always on in Stomp mode', kind: 'toggle' },
      { key: 'global.tuner.offsets', label: 'String offsets', kind: 'toggle' },
      ...[1, 2, 3, 4, 5, 6].map((n): Spec => ({ key: `global.tuner.offset.string.${n}`, label: `String ${n} offset`, kind: 'num', min: -50, max: 50, step: 1, unit: 'cents' })),
    ],
  },
  {
    title: 'Screen and LEDs',
    items: [
      { key: 'global.brighness.main.lcd', label: 'Main screen brightness', kind: 'num', min: 0, max: 100, step: 5, unit: '%' },
      { key: 'global.brighness.scribble.strip', label: 'Scribble strip brightness', kind: 'num', min: 0, max: 100, step: 5, unit: '%' },
      { key: 'global.brightness.stomp.dim.led', label: 'Dimmed stomp LED brightness', kind: 'num', min: 0, max: 100, step: 5, unit: '%' },
      { key: 'global.brighness.auto', label: 'Auto brightness', kind: 'toggle' },
    ],
  },
  {
    title: 'Output EQ',
    hint: 'Turns the global EQ on or off per output.',
    items: [
      { key: 'global.eq.xlr.enable', label: 'XLR outputs', kind: 'toggle' },
      { key: 'global.eq.qtr.enable', label: '1/4" outputs', kind: 'toggle' },
      { key: 'global.eq.phones.enable', label: 'Headphones', kind: 'toggle' },
    ],
  },
];

// ---- property blob (msgpack) ----
const hex = (s: string) => Array.from(new TextEncoder().encode(s)).map(b => b.toString(16).padStart(2, '0')).join('');
const mpstr = (s: string) => { const n = new TextEncoder().encode(s).length; return (n < 32 ? (0xa0 + n).toString(16) : 'd9' + n.toString(16).padStart(2, '0')) + hex(s); };
function mpnum(v: number, type: 'i' | 'f'): string {
  if (type === 'f') {
    const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, v);
    return 'cb' + Array.from(new Uint8Array(dv.buffer)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  const n = Math.round(v);
  if (n >= 0 && n < 128) return n.toString(16).padStart(2, '0');
  if (n >= 0 && n < 256) return 'cc' + n.toString(16).padStart(2, '0');
  if (n >= 0 && n < 65536) return 'cd' + n.toString(16).padStart(4, '0');
  if (n < 0 && n >= -32) return ((n + 256) & 255).toString(16);
  if (n < 0 && n >= -128) return 'd0' + ((n + 256) & 255).toString(16).padStart(2, '0');
  throw new Error('value out of range');
}
const propBlob = (key: string, type: 'i' | 'f', val: number) =>
  '6c6176707067736d' + '83' + 'ce' + hex('key_') + mpstr(key) + 'ce' + hex('type') + mpstr(type) + 'ce' + hex('val_') + mpnum(val, type);

type Val = { v: number; t: 'i' | 'f' };

export function GlobalSettings({ ip }: { ip: string }) {
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Record<string, Val | null>>({});
  const [busy, setBusy] = useState(false);
  const seq = useRef(60000);

  const readOne = useCallback(async (key: string): Promise<Val | null> => {
    try {
      const r = await fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=${encodeURIComponent(key)}`);
      const j = await r.json() as { ok?: boolean; raw?: { type?: string; val_?: unknown } };
      if (!j.ok || typeof j.raw?.val_ !== 'number') return null;
      return { v: j.raw.val_, t: j.raw.type === 'f' ? 'f' : 'i' };
    } catch { return null; }
  }, [ip]);

  const loadAll = useCallback(async () => {
    setBusy(true);
    const keys = GROUPS.flatMap(g => g.items.map(i => i.key));
    const out: Record<string, Val | null> = {};
    for (let i = 0; i < keys.length; i += 4) {
      const part = await Promise.all(keys.slice(i, i + 4).map(k => readOne(k)));
      part.forEach((v, j) => { out[keys[i + j]] = v; });
    }
    setVals(out);
    setBusy(false);
  }, [readOne]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => { void loadAll(); }, 0);
    return () => clearTimeout(t);
  }, [open, loadAll]);

  const write = async (key: string, v: number) => {
    const cur = vals[key];
    if (!cur) return;
    setVals(s => ({ ...s, [key]: { ...cur, v } }));
    try {
      await fetch('/api/stadium/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip, port: '2002', address: '/PropertyValueSet', typeTags: 'iib', args: [seq.current++, 0, { hex: propBlob(key, cur.t, v) }], waitReply: true }),
      });
    } catch { /* re-read below shows what the device kept */ }
    const back = await readOne(key);
    if (back) setVals(s => ({ ...s, [key]: back }));
  };

  const accent = 'var(--forge-bronze, #c8863a)';
  const pill = (on: boolean) => ({
    padding: '6px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer', border: 'none',
    background: on ? accent : 'var(--forge-iron)', color: on ? '#000' : 'var(--forge-muted)',
  }) as const;

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)' }}>
      <button onClick={() => setOpen(o => !o)} style={{
        width: '100%', textAlign: 'left', padding: '12px 22px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        background: 'transparent', border: 'none', color: 'var(--forge-text)',
      }}>{open ? '▾' : '▸'} Global settings <span style={{ fontWeight: 500, color: 'var(--forge-faint)', fontSize: 12 }}>tuner, screen, output EQ. Changes apply to the whole Helix.</span></button>
      {open && (
        <div style={{ padding: '4px 22px 18px' }}>
          {busy && <div style={{ fontSize: 12, color: 'var(--forge-faint)', marginBottom: 8 }}>Reading from the Helix…</div>}
          {GROUPS.map(g => {
            const items = g.items.filter(i => vals[i.key] !== null);
            if (!busy && items.length === 0) return null;
            return (
              <div key={g.title} style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1, color: accent, marginBottom: 6 }}>{g.title.toUpperCase()}</div>
                {g.hint && <div style={{ fontSize: 12, color: 'var(--forge-faint)', marginBottom: 6 }}>{g.hint}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 40 }}>
                  {items.map(it => {
                    const cur = vals[it.key];
                    if (!cur) return null;
                    return (
                      <div key={it.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid var(--forge-border)' }}>
                        <span style={{ fontSize: 14 }}>{it.label}</span>
                        {it.kind === 'toggle' ? (
                          <span style={{ display: 'inline-flex', borderRadius: 8, overflow: 'hidden', border: '1px solid var(--forge-border)' }}>
                            <button onClick={() => write(it.key, 0)} style={pill(cur.v === 0)}>Off</button>
                            <button onClick={() => write(it.key, 1)} style={pill(cur.v !== 0)}>On</button>
                          </span>
                        ) : it.kind === 'num' ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <button onClick={() => write(it.key, Math.max(it.min, cur.v - (it.step ?? 1)))} style={{ ...pill(false), borderRadius: 6, padding: '4px 10px' }}>−</button>
                            <span style={{ minWidth: 64, textAlign: 'center', fontWeight: 700, color: accent }}>{Number(cur.v.toFixed(2))}{it.unit ? ' ' + it.unit : ''}</span>
                            <button onClick={() => write(it.key, Math.min(it.max, cur.v + (it.step ?? 1)))} style={{ ...pill(false), borderRadius: 6, padding: '4px 10px' }}>+</button>
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} title="Option number. Step through the options to see what each does on the Helix.">
                            <button onClick={() => write(it.key, Math.max(0, cur.v - 1))} style={{ ...pill(false), borderRadius: 6, padding: '4px 10px' }}>−</button>
                            <span style={{ minWidth: 64, textAlign: 'center', fontWeight: 700, color: accent }}>Option {cur.v}</span>
                            <button onClick={() => write(it.key, cur.v + 1)} style={{ ...pill(false), borderRadius: 6, padding: '4px 10px' }}>+</button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
