import { arch, platform } from 'node:os';
import { measuresBudgets } from '../../scripts/lib/machine-reach';
import { describe, expect, it } from 'vitest';
import { joinText } from '../../packages/core/src/account';
import { readCode, type Picture } from '../../packages/ui/src/logic/qr-scan';
import { SCAN_EVERY_MS, SCAN_PICTURE_MAX_PX } from '../../packages/ui/src/logic/timing';
import { codePicture } from '../../packages/ui/src/testing';

// [UI-23] ADR 171: a read of the largest picture the scanner reads fits between its reads with room to spare, on an M-series
// Mac (a phone is a few times slower), for a frame without a code (most of them) and one with. Measured alone, as every
// budget is (ADR 051); elsewhere measured but not enforced, and nothing prints it (Q63 (b)).
const onAppleSilicon = measuresBudgets({ platform: platform(), arch: arch() }); // ADR 205's amendment: the run's record says so
const WIDTH = SCAN_PICTURE_MAX_PX;
const HEIGHT = (SCAN_PICTURE_MAX_PX * 3) / 4;

/** A light picture of the scanner's largest size, with the app's code on it (`withCode`) as a screen shows it, or none. */
const picture = (withCode: boolean): Picture =>
  withCode
    ? codePicture(joinText(`${'abandon '.repeat(23)}art`, 'wss://sync.example.com'), {
        scale: 6,
        size: { width: WIDTH, height: HEIGHT },
        at: { x: 200, y: 50 },
      })
    : { data: new Uint8ClampedArray(WIDTH * HEIGHT * 4).fill(255), width: WIDTH, height: HEIGHT };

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
