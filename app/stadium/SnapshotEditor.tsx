'use client';

import React, { useRef, useState } from 'react';
import { LED } from '@/lib/led-colors';

/**
 * Rename / recolor / copy a snapshot on the Helix.
 *   /SetSnapshotName   iis [seq, index, name]
 *   /SnapshotColorSet  iii [seq, index, color]
 *   /CopySnapshot      iii [seq, from, to]   (the app then also sets the copy's name and color)
 */
export function SnapshotEditor({ ip, snaps, index, onChanged, onLocal, onClose }: {
  ip: string;
  snaps: Array<{ name: string; si__: number; colr: number }>;
  index: number;
  onChanged: () => void;
  /** apply the change on screen right away */
  onLocal: (index: number, patch: { name?: string; colr?: number }) => void;
  onClose: () => void;
}) {
  const snap = snaps.find(s => s.si__ === index);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const seq = useRef(15000);

  const send = (address: string, typeTags: string, args: Array<number | string>) =>
    fetch('/api/stadium/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ip, port: '2002', address, typeTags, args }),
    });
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      const r = await fn() as Response | undefined;
      setMsg(r && !r.ok ? 'failed' : 'sent ✓');
    } catch { setMsg('failed'); } finally { setBusy(false); setTimeout(onChanged, 900); setTimeout(() => setMsg(''), 2500); }
  };
  const rename = (name: string) => { onLocal(index, { name }); return run(() => send('/SetSnapshotName', 'iis', [seq.current++, index, name])); };
  const recolor = (c: number) => { onLocal(index, { colr: c }); return run(() => send('/SnapshotColorSet', 'iii', [seq.current++, index, c])); };
  const copyTo = (to: number) => run(async () => {
    await send('/CopySnapshot', 'iii', [seq.current++, index, to]);
    await send('/SetSnapshotName', 'iis', [seq.current++, to, snap?.name ?? '']);
    await send('/SnapshotColorSet', 'iii', [seq.current++, to, snap?.colr ?? 1]);
  });

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, width: '100%', padding: '8px 4px 2px' }}>
      <b style={{ fontSize: 12, color: 'var(--forge-ember)' }}>Snapshot {index + 1}</b>
      <input key={index + ':' + (snap?.name ?? '')} defaultValue={snap?.name ?? ''} disabled={busy} maxLength={24} placeholder="name"
        onBlur={e => { if (e.target.value !== (snap?.name ?? '')) void rename(e.target.value); }}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        style={{ width: 170, background: 'var(--forge-black)', border: '1px solid var(--forge-border)', borderRadius: 999, outline: 'none', color: 'var(--forge-text)', fontSize: 13, padding: '4px 12px' }} />
      <span style={{ display: 'flex', gap: 5 }}>
        {Object.entries(LED).map(([n, c]) => (
          <button key={n} disabled={busy} onClick={() => void recolor(Number(n))} title={`color ${n}`}
            style={{ width: 18, height: 18, borderRadius: '50%', background: c, cursor: 'pointer', border: snap?.colr === Number(n) ? '2px solid #fff' : '1px solid #0006' }} />
        ))}
      </span>
      <select disabled={busy} value="" onChange={e => { const to = Number(e.target.value); if (!Number.isNaN(to) && confirm(`Copy snapshot ${index + 1} over snapshot ${to + 1}? This replaces snapshot ${to + 1}.`)) void copyTo(to); }}
        style={{ background: 'var(--forge-black)', color: 'var(--forge-text)', border: '1px dashed var(--forge-border)', borderRadius: 999, padding: '4px 10px', fontSize: 12 }}>
        <option value="" disabled>copy to…</option>
        {[0, 1, 2, 3, 4, 5, 6, 7].filter(i => i !== index).map(i => <option key={i} value={i}>Snapshot {i + 1}</option>)}
      </select>
      {msg && <span style={{ fontSize: 12, color: msg === 'failed' ? '#ef4444' : '#4ade80' }}>{msg}</span>}
      <button onClick={onClose} style={{ marginLeft: 'auto', border: 'none', background: 'transparent', color: 'var(--forge-muted)', cursor: 'pointer' }}>✕</button>
    </div>
  );
}
