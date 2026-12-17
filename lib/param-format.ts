import ui from "./model-ui.json";

type Fmt = { lowerBound?: number; upperBound?: number; format?: string; formatUnits?: string; unitsMultiplier?: number };
type Control = {
  dspToDisplayScale?: number; minDisplayValue?: number; maxDisplayValue?: number;
  format?: string | Array<string | Fmt>; formatUnits?: string; unitsMultiplier?: number;
  step?: { fine: number; coarse: number } | Array<{ lowerBound: number; upperBound: number; fine: number; coarse: number }>;
  isDiscrete?: boolean;
};
export interface UiParam { n: string; t: string | string[]; pid: number; min?: number; max?: number; def?: number; ty?: string }

const MODELS = (ui as unknown as { models: Record<string, UiParam[]> }).models;
const CONTROLS = (ui as unknown as { controls: Record<string, Control> }).controls;

export function modelParams(catalogId: string): UiParam[] | null {
  return MODELS[catalogId] ?? null;
}

function sprintf(f: string, v: number): string {
  return f.replace(/%([+]?)\.(\d)f/g, (_m, plus: string, d: string) => (plus && v >= 0 ? "+" : "") + v.toFixed(Number(d))).replace(/%%/g, "%");
}

export type Kind =
  | { kind: "enum"; options: string[] }
  | { kind: "slider"; min: number; max: number; step: number; scale: number }
  | { kind: "number"; step: number; scale: number };

export function kindOf(tag: string | string[], raw: number, min?: number, max?: number): Kind {
  if (Array.isArray(tag)) return { kind: "enum", options: tag };
  if (tag === "pan") return { kind: "slider", min: -100, max: 100, step: 1, scale: 200 };
  const c = CONTROLS[tag];
  if (!c) return { kind: "number", step: 0.1, scale: 1 };
  if (Array.isArray(c.format) && c.format.every(x => typeof x === "string")) return { kind: "enum", options: c.format as string[] };
  const scale = effScale(c, raw);
  const stepObj = Array.isArray(c.step) ? c.step[0] : c.step;
  const fine = stepObj?.fine ?? 0.1;
  // exact range from the Stadium app's model data
  if (min != null && max != null && max > min) return { kind: "slider", min: min * scale, max: max * scale, step: Math.min(fine, (max - min) * scale / 100), scale };
  if (c.minDisplayValue != null && c.maxDisplayValue != null) return { kind: "slider", min: c.minDisplayValue, max: c.maxDisplayValue, step: fine, scale };
  if (tag === "volume") return { kind: "slider", min: Math.min(-20, Math.floor(raw)), max: Math.max(20, Math.ceil(raw)), step: 0.1, scale };
  if (scale > 1) return { kind: "slider", min: 0, max: scale, step: Math.min(fine, scale / 100), scale };
  return { kind: "number", step: fine, scale };
}

function effScale(c: Control, raw: number): number {
  let s = c.dspToDisplayScale ?? 1;
  // pan-style controls report ±100 on screen; the device holds ±1
  if (s === 1 && c.maxDisplayValue === 100 && Math.abs(raw) <= 1.0001) s = 100;
  return s;
}

export function toDisplay(tag: string | string[], raw: number): number {
  if (Array.isArray(tag)) return raw;
  if (tag === "pan") return raw * 200 - 100;
  const c = CONTROLS[tag];
  return c ? raw * effScale(c, raw) : raw;
}
export function fromDisplay(tag: string | string[], disp: number, rawHint: number): number {
  if (Array.isArray(tag)) return disp;
  if (tag === "pan") return (disp + 100) / 200;
  const c = CONTROLS[tag];
  return c ? disp / effScale(c, rawHint) : disp;
}

export function formatValue(tag: string | string[], raw: number | boolean | string): string {
  if (typeof raw === "boolean") return raw ? "On" : "Off";
  if (typeof raw === "string") return raw;
  if (Array.isArray(tag)) return tag[Math.round(raw)] ?? String(raw);
  const c = CONTROLS[tag];
  if (!c) return Number.isInteger(raw) ? String(raw) : raw.toFixed(2);
  if (Array.isArray(c.format) && c.format.every(x => typeof x === "string")) return (c.format as string[])[Math.round(raw)] ?? String(raw);
  const d = tag === "pan" ? raw * 200 - 100 : raw * effScale(c, raw);
  let f: Fmt | undefined;
  if (Array.isArray(c.format)) f = (c.format as Fmt[]).find(x => d >= (x.lowerBound ?? -Infinity) && d < (x.upperBound ?? Infinity));
  const text = f?.formatUnits ?? f?.format ?? c.formatUnits ?? (typeof c.format === "string" ? c.format : "%.2f");
  const mult = f?.unitsMultiplier ?? c.unitsMultiplier ?? 1;
  return text.includes("%") ? sprintf(text, d * mult) : text;
}
