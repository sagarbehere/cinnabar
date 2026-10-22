import { arch, platform } from 'node:os';
import { describe, expect, it } from 'vitest';
import { joinText } from '../../packages/core/src/account';
import { qrModules } from '../../packages/ui/src/logic/qr';
import { readCode, type Picture } from '../../packages/ui/src/logic/qr-scan';
import { SCAN_EVERY_MS, SCAN_PICTURE_MAX_PX } from '../../packages/ui/src/logic/timing';

// [UI-23] ADR 171: a read of the largest picture the scanner reads fits between its reads with room to spare, on an M-series
// Mac (a phone is a few times slower), for a frame without a code (most of them) and one with. Measured alone, as every
// budget is (ADR 051); elsewhere measured but not enforced, and nothing prints it (Q63 (b)).
const onAppleSilicon = platform() === 'darwin' && arch() === 'arm64';
const WIDTH = SCAN_PICTURE_MAX_PX;
const HEIGHT = (SCAN_PICTURE_MAX_PX * 3) / 4;

/** A light picture of the scanner's largest size, with the app's code drawn on it (`withCode`) as a screen shows it, or none. */
function picture(withCode: boolean): Picture {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255);
  if (withCode) {
    const { dark } = qrModules(joinText(`${'abandon '.repeat(23)}art`, 'wss://sync.example.com'));
    const scale = 6;
    for (let y = 0; y < dark.length * scale; y++) {
      for (let x = 0; x < dark.length * scale; x++) {
        if (dark[Math.floor(y / scale)]![Math.floor(x / scale)]) data.set([0, 0, 0, 255], ((y + 50) * WIDTH + x + 200) * 4);
      }
    }
  }
  return { data, width: WIDTH, height: HEIGHT };
}

async function msPerRead(p: Picture, runs = 10): Promise<number> {
  await readCode(p); // the decoder loaded
  const start = performance.now();
  for (let i = 0; i < runs; i++) await readCode(p);
  return (performance.now() - start) / runs;
}

describe('the scanner’s read (ADR 171)', () => {
  it('reads the app’s code from the largest picture it reads', async () => {
    expect(await readCode(picture(true))).toMatch(/^cinnabar-join:1\?/);
    expect(await readCode(picture(false))).toBeNull();
  });

  it.runIf(onAppleSilicon)('[UI-23] a read, with a code or without, takes under a third of SCAN_EVERY_MS', async () => {
    for (const withCode of [false, true]) expect(await msPerRead(picture(withCode))).toBeLessThan(SCAN_EVERY_MS / 3);
  });
});
