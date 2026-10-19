// [UI-80] A QR code as a grid of dark modules (ADR 141, uqr): one SVG path the component draws in the token
// colours, so no markup string is inserted and nothing but the text leaves this module.
import { encode } from 'uqr';

/** The quiet zone around the code, in modules: a reader needs it to find the code (ISO 18004 asks for 4). */
const QUIET_ZONE = 4;

export interface QrModules {
  /** Its width and height in modules, the quiet zone included: the SVG's viewBox. */
  size: number;
  /** Every dark module, a 1×1 square, as one path. */
  path: string;
  /** The dark modules, row by row (for a test to read it back). */
  dark: boolean[][];
}

/** [UI-80] `text` as a QR code, at medium error correction. */
export function qrModules(text: string): QrModules {
  const { size, data } = encode(text, { ecc: 'M', border: QUIET_ZONE });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('');
  return { size, path, dark: data };
}
