/** Hex of a device property blob: magic "lavppgsm" + msgpack map {key_, type, val_}. */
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
export const propBlobHex = (key: string, type: 'i' | 'f', val: number) =>
  '6c6176707067736d' + '83' + 'ce' + hex('key_') + mpstr(key) + 'ce' + hex('type') + mpstr(type) + 'ce' + hex('val_') + mpnum(val, type);
