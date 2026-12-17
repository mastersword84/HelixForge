/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Dev = { id: string; label: string };
type SinkCtx = AudioContext & { setSinkId?: (id: string) => Promise<void> };

const LS = "hf-audio";

export default function AudioMonitor() {
  const [open, setOpen] = useState(false);
  const [inputs, setInputs] = useState<Dev[]>([]);
  const [outputs, setOutputs] = useState<Dev[]>([]);
  const [inId, setInId] = useState("");
  const [outId, setOutId] = useState("");
  const [pair, setPair] = useState(0);        // 0 = ch1/2, 1 = ch3/4 ...
  const [mono, setMono] = useState(false);    // single channel to both ears
  const [channels, setChannels] = useState(2);
  const [gain, setGain] = useState(0.8);
  const [live, setLive] = useState(false);
  const [error, setError] = useState("");
  const [latency, setLatency] = useState<number | null>(null);

  const ctxRef = useRef<SinkCtx | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const meterRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef(0);

  const refreshDevices = useCallback(async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    setInputs(all.filter(d => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications")
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Input ${i + 1}` })));
    setOutputs(all.filter(d => d.kind === "audiooutput" && d.deviceId !== "communications")
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Output ${i + 1}` })));
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    gainRef.current = null;
    if (meterRef.current) meterRef.current.style.width = "0%";
    setLive(false);
    setLatency(null);
  }, []);

  const start = useCallback(async () => {
    setError("");
    stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: inId ? { exact: inId } : undefined,
          echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: 48000, ...({ latency: 0 } as object),
          channelCount: { ideal: 8 },
        },
      });
      streamRef.current = stream;
      await refreshDevices(); // labels are available now
      const ctx: SinkCtx = new AudioContext({ latencyHint: 0, sampleRate: 48000 });
      ctxRef.current = ctx;
      if (outId && ctx.setSinkId) await ctx.setSinkId(outId).catch(() => {});

      const nCh = stream.getAudioTracks()[0].getSettings().channelCount ?? 2;
      setChannels(nCh);
      const src = ctx.createMediaStreamSource(stream);
      const splitter = ctx.createChannelSplitter(Math.max(nCh, 2));
      const merger = ctx.createChannelMerger(2);
      const l = Math.min(pair * 2, nCh - 1);
      const r = Math.min(pair * 2 + 1, nCh - 1);
      src.connect(splitter);
      splitter.connect(merger, l, 0);
      splitter.connect(merger, mono ? l : r, 1);

      const g = ctx.createGain();
      g.gain.value = gain;
      gainRef.current = g;
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      merger.connect(g);
      g.connect(an);
      g.connect(ctx.destination);

      const buf = new Float32Array(an.fftSize);
      const tick = () => {
        an.getFloatTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
        if (meterRef.current) meterRef.current.style.width = `${Math.min(100, Math.sqrt(peak) * 100)}%`;
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
      const inLat = (stream.getAudioTracks()[0].getSettings() as { latency?: number }).latency || 0;
      setLatency(Math.round(((ctx.baseLatency || 0) + ((ctx as { outputLatency?: number }).outputLatency || 0) + inLat) * 1000));
      setLive(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      stop();
    }
  }, [inId, outId, pair, mono, gain, stop, refreshDevices]);

  // restore settings + device list
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(LS) || "{}");
      if (s.inId) setInId(s.inId);
      if (s.outId) setOutId(s.outId);
      if (typeof s.pair === "number") setPair(s.pair);
      if (typeof s.mono === "boolean") setMono(s.mono);
      if (typeof s.gain === "number") setGain(s.gain);
    } catch { /* ignore */ }
    refreshDevices().catch(() => {});
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => { navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices); stop(); };
  }, [refreshDevices, stop]);

  useEffect(() => {
    localStorage.setItem(LS, JSON.stringify({ inId, outId, pair, mono, gain }));
  }, [inId, outId, pair, mono, gain]);

  // live volume change without restarting
  useEffect(() => { if (gainRef.current) gainRef.current.gain.value = gain; }, [gain]);

  // restart when routing changes while live
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (live) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inId, outId, pair, mono]);

  const pairs = Array.from({ length: Math.max(1, Math.ceil(channels / 2)) }, (_, i) => i);
  const sel: React.CSSProperties = {
    width: "100%", padding: "8px 10px", borderRadius: 12, fontSize: 13,
    background: "var(--forge-iron)", color: "var(--forge-text)", border: "1px solid var(--forge-border)",
  };
  const lbl: React.CSSProperties = { fontSize: 11, fontWeight: 700, color: "var(--forge-faint)", margin: "10px 2px 4px" };

  return (
    <div style={{ position: "fixed", left: 18, bottom: 18, zIndex: 9999 }}>
      {open && (
        <div style={{
          position: "absolute", left: 0, bottom: 52, width: 300, padding: 14,
          background: "var(--forge-steel)", border: "1px solid var(--forge-border)",
          borderRadius: 20, boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
        }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 14 }}>Sound</strong>
            <button
              onClick={live ? stop : start}
              style={{
                padding: "6px 14px", borderRadius: 999, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 700,
                background: live ? "#e5484d" : "var(--forge-ember)", color: "#fff",
              }}
            >
              {live ? "■ Stop monitoring" : "▶ Start monitoring"}
            </button>
          </div>

          <div style={lbl}>INPUT (your Helix over USB)</div>
          <select style={sel} value={inId} onChange={e => setInId(e.target.value)}>
            <option value="">System default</option>
            {inputs.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>

          <div style={lbl}>CHANNELS {live ? `(${channels} available)` : ""}</div>
          <div style={{ display: "flex", gap: 6 }}>
            <select style={sel} value={pair} onChange={e => setPair(Number(e.target.value))}>
              {pairs.map(p => <option key={p} value={p}>{`Ch ${p * 2 + 1}/${p * 2 + 2}`}</option>)}
            </select>
            <button
              onClick={() => setMono(!mono)}
              style={{ ...sel, width: 90, cursor: "pointer", background: mono ? "var(--forge-ember)" : "var(--forge-iron)", color: mono ? "#fff" : "var(--forge-text)" }}
            >
              Mono
            </button>
          </div>

          <div style={lbl}>OUTPUT (where you hear it)</div>
          <select style={sel} value={outId} onChange={e => setOutId(e.target.value)}>
            <option value="">System default</option>
            {outputs.map(d => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>

          <div style={lbl}>VOLUME</div>
          <input type="range" min={0} max={1.5} step={0.01} value={gain}
            onChange={e => setGain(Number(e.target.value))} style={{ width: "100%" }} />

          <div style={{ ...lbl, display: "flex", justifyContent: "space-between" }}>
            <span>LEVEL</span>{latency !== null && <span>~{latency} ms total latency</span>}
          </div>
          <div style={{ height: 8, borderRadius: 999, background: "var(--forge-iron)", overflow: "hidden" }}>
            <div ref={meterRef} style={{ height: "100%", width: "0%", background: "var(--forge-ember)", transition: "width 60ms linear" }} />
          </div>

          {error && <div style={{ marginTop: 10, fontSize: 12, color: "#f87171" }}>{error}</div>}
          <p style={{ marginTop: 10, fontSize: 11, color: "var(--forge-faint)", lineHeight: 1.5 }}>
            Tip: for zero-delay playing, keep the Helix&apos;s own output going to your speakers/headphones and use this
            only to listen on the computer. Monitoring in the browser adds latency.
          </p>
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        aria-label="Sound settings"
        title="Sound"
        style={{
          height: 42, padding: "0 16px", borderRadius: 999, cursor: "pointer", fontSize: 13, fontWeight: 700,
          background: "var(--forge-steel)", border: `1px solid ${live ? "var(--forge-ember)" : "var(--forge-border)"}`,
          color: live ? "var(--forge-ember)" : "var(--forge-text)", display: "flex", alignItems: "center", gap: 8,
        }}
      >
        🔊 {live ? "Live" : "Sound"}
      </button>
    </div>
  );
}
