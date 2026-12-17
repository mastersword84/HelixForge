"use client";
/**
 * Tuner display. The Helix streams the detected pitch on its live feed as dspEvent 10:796
 * (a fractional MIDI note number: 40 = E2, 69 = A4; -1 when nothing is detected), so this works without putting the Helix
 * in tuner mode. Reference pitch is read from global.tuner.reference.pitch.
 */
import { useEffect, useRef, useState } from 'react';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function TunerPanel({ ip, hz }: { ip: string; hz: number | undefined }) {
  const [open, setOpen] = useState(false);
  const [ref, setRef] = useState(440);
  const [shown, setShown] = useState<{ hz: number; at: number } | null>(null);
  const lastHz = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    let dead = false;
    fetch(`/api/stadium/property?ip=${encodeURIComponent(ip)}&path=global.tuner.reference.pitch`)
      .then(r => r.json())
      .then((j: { ok?: boolean; raw?: { val_?: unknown } }) => { if (!dead && j.ok && typeof j.raw?.val_ === 'number') setRef(j.raw.val_); })
      .catch(() => {});
    return () => { dead = true; };
  }, [open, ip]);

  // keep the last valid reading for a moment so the display doesn't flicker
  useEffect(() => {
    if (hz === lastHz.current) return;
    lastHz.current = hz;
    if (hz === undefined || hz < 20 || hz > 110) return;
    const t = setTimeout(() => setShown({ hz, at: Date.now() }), 0);
    return () => clearTimeout(t);
  }, [hz]);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [open]);

  const live = shown && now - shown.at < 1200 ? shown.hz : null;
  let note = '–', octave = '', cents = 0;
  if (live) {
    const n = live;
    const r = Math.round(n);
    cents = Math.round((n - r) * 100);
    note = NAMES[((r % 12) + 12) % 12];
    octave = String(Math.floor(r / 12) - 1);
  }
  const inTune = live !== null && Math.abs(cents) <= 5;
  const col = live === null ? 'var(--forge-faint)' : inTune ? '#3ddc84' : Math.abs(cents) <= 20 ? '#f5c542' : '#ff6b57';

  return (
    <div style={{ borderTop: '1px solid var(--forge-border)', background: 'var(--forge-black)' }}>
      <button onClick={() => setOpen(o => !o)} style={{
        width: '100%', textAlign: 'left', padding: '12px 22px', fontSize: 14, fontWeight: 700, cursor: 'pointer',
        background: 'transparent', border: 'none', color: 'var(--forge-text)',
      }}>{open ? '▾' : '▸'} Tuner <span style={{ fontWeight: 500, color: 'var(--forge-faint)', fontSize: 12 }}>play a note, no need to switch the Helix into tuner mode</span></button>
      {open && (
        <div style={{ padding: '6px 22px 22px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <div style={{ fontSize: 88, fontWeight: 800, lineHeight: 1, color: col }}>
            {note}<span style={{ fontSize: 28, fontWeight: 600, marginLeft: 4 }}>{octave}</span>
          </div>
          <div style={{ position: 'relative', width: 'min(560px, 90%)', height: 34 }}>
            <div style={{ position: 'absolute', inset: '14px 0', borderRadius: 4, background: 'var(--forge-iron)' }} />
            <div style={{ position: 'absolute', left: '45%', width: '10%', top: 10, bottom: 10, borderRadius: 4, background: 'color-mix(in srgb, #3ddc84 35%, transparent)' }} />
            {[-50, -25, 0, 25, 50].map(c => (
              <div key={c} style={{ position: 'absolute', left: `${50 + c}%`, top: c === 0 ? 4 : 10, bottom: c === 0 ? 4 : 10, width: 2, background: 'var(--forge-border)' }} />
            ))}
            {live !== null && (
              <div style={{
                position: 'absolute', left: `${50 + Math.max(-50, Math.min(50, cents))}%`, top: 0, bottom: 0, width: 5, marginLeft: -2.5,
                borderRadius: 3, background: col, boxShadow: `0 0 10px ${col}`, transition: 'left 0.12s linear',
              }} />
            )}
          </div>
          <div style={{ fontSize: 14, color: 'var(--forge-muted)' }}>
            {live === null ? 'No note detected' : `${(ref * Math.pow(2, (live - 69) / 12)).toFixed(1)} Hz   ${cents > 0 ? '+' : ''}${cents} cents ${cents < -5 ? '(flat)' : cents > 5 ? '(sharp)' : '(in tune)'}`}
            <span style={{ marginLeft: 16, color: 'var(--forge-faint)' }}>A = {Number(ref.toFixed(1))} Hz</span>
          </div>
        </div>
      )}
    </div>
  );
}
