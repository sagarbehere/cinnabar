import { joinText } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { qrModules } from './qr';
import { readCode } from './qr-scan';

/** The code drawn as pixels, `scale` to a module, dark on light, as a camera would see it (ADR 141: decoded back by the scanner's reader, ADR 171). */
function read(dark: boolean[][], scale = 4): Promise<string | null> {
  const side = dark.length * scale;
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const value = dark[Math.floor(y / scale)]![Math.floor(x / scale)] ? 0 : 255;
      pixels.set([value, value, value, 255], (y * side + x) * 4);
    }
  }
  return readCode({ data: pixels, width: side, height: side });
}

const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';

describe('the Add a device code (ADR 141, ADR 146)', () => {
  it('[UI-80] reads back as exactly the text it holds: the phrase and the relay', async () => {
    const text = joinText(PHRASE, 'wss://sync.example.com');
    const { dark, size } = qrModules(text);
    expect(dark).toHaveLength(size);
    expect(await read(dark)).toBe(text);
  });

  it('[UI-80] its path draws each dark module once, with a quiet zone of 4 around the code', () => {
    const { dark, path } = qrModules('x');
    expect(path.split('M').length - 1).toBe(dark.flat().filter(Boolean).length);
    for (const edge of [dark[0]!, dark[3]!, dark.map((row) => row[0]!), dark.map((row) => row.at(-4)!)]) expect(edge.some(Boolean)).toBe(false);
    expect(dark[4]![4]).toBe(true); // the first finder pattern's corner
  });
});
