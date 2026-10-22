import { joinText, readJoinText } from '@cinnabar/core';
import { describe, expect, it, vi } from 'vitest';
import { qrModules } from './qr';
import { readCode, scanCamera, type CameraHost, type Picture, type ScanVideo } from './qr-scan';
import { SCAN_EVERY_MS } from './timing';

const PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';

/** A code drawn as a camera would see it: dark modules on a light ground, `scale` pixels each. */
function pictureOf(text: string, scale = 4): Picture {
  const { dark } = qrModules(text);
  const side = dark.length * scale;
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const v = dark[Math.floor(y / scale)]![Math.floor(x / scale)] ? 0 : 255;
      data.set([v, v, v, 255], (y * side + x) * 4);
    }
  }
  return { data, width: side, height: side };
}

/** A camera that shows `pictures` in turn (the last one stays), with frames run by the test (`tick`). */
function fakeCamera(pictures: (Picture | null)[], o: { refuse?: unknown; pictureFails?: boolean } = {}) {
  const stop = vi.fn();
  const ended: (() => void)[] = [];
  const stream = { getTracks: () => [{ stop, addEventListener: (_: string, l: () => void) => void ended.push(l) }] } as unknown as MediaStream;
  let pending: ((now: number) => void) | null = null;
  let shown = 0;
  let now = 0;
  const host: CameraHost = {
    open: () => (o.refuse === undefined ? Promise.resolve(stream) : Promise.reject(o.refuse)),
    frame: (callback) => ((pending = callback), 1),
    cancelFrame: () => void (pending = null),
    picture: () => {
      if (o.pictureFails) throw new Error('the decoder’s chunk didn’t load');
      return pictures[Math.min(shown++, pictures.length - 1)] ?? null;
    },
  };
  const video: ScanVideo = { srcObject: null, play: () => Promise.resolve() };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  /** Runs the next frame, SCAN_EVERY_MS after the last, and lets its read finish. */
  const tick = async () => {
    await flush();
    const run = pending;
    pending = null;
    now += SCAN_EVERY_MS;
    run?.(now);
    await flush();
  };
  return { host, video, stop, tick, stream, endTrack: () => ended.forEach((l) => l()) };
}

const wantsJoin = (text: string) => readJoinText(text) !== null;

describe('scanning Add a device’s code (ADR 171)', () => {
  it('[UI-23] reads the text a code holds; a picture without one reads as none', async () => {
    const text = joinText(PHRASE, 'wss://sync.example.com');
    expect(await readCode(pictureOf(text))).toBe(text);
    expect(await readCode({ data: new Uint8ClampedArray(64 * 64 * 4).fill(255), width: 64, height: 64 })).toBeNull();
  });

  it('[UI-23] shows the camera until a code Join can use: another app’s is read past; then the camera is let go', async () => {
    const join = joinText(PHRASE, 'wss://sync.example.com');
    const c = fakeCamera([null, pictureOf('https://example.com/not-ours'), pictureOf(join)]);
    const scan = scanCamera(c.video, wantsJoin, c.host);
    for (let i = 0; i < 4; i++) await c.tick();
    expect(await scan.ended).toEqual({ read: join });
    expect([c.stop.mock.calls.length, c.video.srcObject]).toEqual([1, null]);
  });

  it('[UI-23] Cancel stops it and lets the camera go; a camera that can’t be had ends it with the browser’s reason', async () => {
    const c = fakeCamera([null]);
    const scan = scanCamera(c.video, wantsJoin, c.host);
    await c.tick();
    expect(c.video.srcObject).toBe(c.stream);
    scan.stop();
    expect(await scan.ended).toBe('stopped');
    expect([c.stop.mock.calls.length, c.video.srcObject]).toEqual([1, null]);
    const refused = new DOMException('Permission denied', 'NotAllowedError');
    const d = fakeCamera([null], { refuse: refused });
    expect(await scanCamera(d.video, wantsJoin, d.host).ended).toEqual({ unavailable: refused });
  });

  it('[UI-23] stopped while the camera is opening, the camera it then gets is let go at once', async () => {
    const c = fakeCamera([null]);
    const scan = scanCamera(c.video, wantsJoin, c.host);
    scan.stop();
    await c.tick();
    expect([await scan.ended, c.stop.mock.calls.length, c.video.srcObject]).toEqual(['stopped', 1, null]);
  });

  it('[UI-23] a read that fails, or the camera taken away (the app sent to the background), ends it and lets the camera go (review F2, F8 of da3f013)', async () => {
    const failing = fakeCamera([null], { pictureFails: true });
    const scan = scanCamera(failing.video, wantsJoin, failing.host);
    await failing.tick();
    expect(await scan.ended).toEqual({ unavailable: expect.any(Error) });
    expect(failing.stop).toHaveBeenCalledTimes(1);
    const taken = fakeCamera([null]);
    const other = scanCamera(taken.video, wantsJoin, taken.host);
    await taken.tick();
    taken.endTrack();
    expect(await other.ended).toEqual({ unavailable: 'the camera stopped' });
    expect(taken.video.srcObject).toBeNull();
  });

  it('[UI-23] a read of an 800 × 600 picture, the most the scanner reads, takes well under SCAN_EVERY_MS (review F4 of da3f013)', async () => {
    const code = pictureOf(joinText(PHRASE, 'wss://sync.example.com'), 6);
    const data = new Uint8ClampedArray(800 * 600 * 4).fill(255);
    for (let y = 0; y < code.height; y++) data.set(code.data.subarray(y * code.width * 4, (y + 1) * code.width * 4), ((y + 50) * 800 + 200) * 4);
    const picture = { data, width: 800, height: 600 };
    expect(await readCode(picture)).toBe(joinText(PHRASE, 'wss://sync.example.com'));
    const runs = 10;
    const start = performance.now();
    for (let i = 0; i < runs; i++) await readCode(picture);
    const each = (performance.now() - start) / runs;
    console.log(`a read of 800 × 600: ${each.toFixed(1)} ms on this machine`);
    expect(each).toBeLessThan(SCAN_EVERY_MS / 3); // a phone is a few times slower than this machine; the read still fits between reads
  });
});
