import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './paths';
import { opaquePng } from './png-opaque';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function chunks(png: Buffer): { type: string; data: Buffer; crcOk: boolean }[] {
  const found = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const data = png.subarray(at + 8, at + 8 + length);
    const crcOk = crc32(png.subarray(at + 4, at + 8 + length)) === png.readUInt32BE(at + 8 + length);
    found.push({ type: png.toString('latin1', at + 4, at + 8), data, crcOk });
    at += 12 + length;
  }
  return found;
}

/** An 8-bit RGBA PNG whose row y is written with filter `filterOf(y)` (by default y % 5), each computed here as PNG defines it. */
function rgbaPng(width: number, pixels: number[][], extra: Buffer[] = [], filterOf = (y: number) => y % 5): Buffer {
  const height = pixels.length / width;
  const bpp = 4;
  const rows = Array.from({ length: height }, (_, y) => Buffer.from(pixels.slice(y * width, (y + 1) * width).flat()));
  const raw = rows.map((row, y) => {
    const above = rows[y - 1] ?? Buffer.alloc(row.length);
    const filter = filterOf(y);
    const out = Buffer.alloc(row.length + 1);
    out[0] = filter;
    for (let i = 0; i < row.length; i++) {
      const a = i >= bpp ? row[i - bpp]! : 0;
      const b = above[i]!;
      const c = i >= bpp ? above[i - bpp]! : 0;
      const p = a + b - c;
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
          ? a
          : Math.abs(p - b) <= Math.abs(p - c)
            ? b
            : c;
      out[i + 1] = (row[i]! - [0, a, b, (a + b) >> 1, paeth][filter]! + 256) & 0xff;
    }
    return out;
  });
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    ...extra,
    chunk('IDAT', deflateSync(Buffer.concat(raw))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An RGB PNG written with filter 0 (as `opaquePng` writes it): its pixels. */
function rgbPixels(png: Buffer): number[][] {
  const all = chunks(png);
  const header = all.find((c) => c.type === 'IHDR')!.data;
  const width = header.readUInt32BE(0);
  const raw = inflateSync(Buffer.concat(all.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const pixels: number[][] = [];
  for (let at = 0; at < raw.length; at += width * 3 + 1) {
    expect(raw[at]).toBe(0);
    for (let x = 0; x < width; x++) pixels.push([...raw.subarray(at + 1 + x * 3, at + 4 + x * 3)]);
  }
  return pixels;
}

describe('B-154: the iOS icons written without an alpha channel', () => {
  // 8 × 20, so each of PNG's five filters is used on four rows, with pseudo-random pixels (a fixed LCG) so that every
  // branch of each predictor is met, its ties too.
  const width = 8;
  let seed = 7;
  const next = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) >> 8) & 0xff;
  const colours = Array.from({ length: 160 }, () => [next() & 0xf0, next() & 0xf0, next() & 0xf0]); // coarse, so predictors tie

  it('keeps every pixel, whichever filter its row was written with, and the chunks it doesn’t touch', () => {
    const srgb = chunk('sRGB', Buffer.from([0]));
    const out = opaquePng(
      rgbaPng(
        width,
        colours.map((c) => [...c, 255]),
        [srgb],
      ),
    );
    const written = chunks(out);
    expect(out.subarray(0, 8)).toEqual(SIGNATURE);
    expect(written.map((c) => c.type)).toEqual(['IHDR', 'sRGB', 'IDAT', 'IEND']);
    expect(written.every((c) => c.crcOk)).toBe(true);
    const header = written[0]!.data;
    expect([header.readUInt32BE(0), header.readUInt32BE(4), header[8], header[9]]).toEqual([8, 20, 8, 2]);
    expect(rgbPixels(out)).toEqual(colours);
  });

  it('breaks a Paeth tie between up and up-left as PNG does: up', () => {
    // Left 15, up 0, up-left 10: up and up-left are both 5 from the estimate 5; PNG takes up.
    const pixels = [
      [10, 10, 10, 255],
      [0, 0, 0, 255],
      [15, 15, 15, 255],
      [200, 100, 50, 255],
    ];
    expect(rgbPixels(opaquePng(rgbaPng(2, pixels, [], (y) => (y === 1 ? 4 : 0))))).toEqual(
      pixels.map((p) => p.slice(0, 3)),
    );
  });

  it('refuses a pixel that isn’t opaque, rather than drop what it can’t see', () => {
    const pixels = colours.map((c) => [...c, 255]);
    pixels[19] = [10, 20, 30, 128];
    expect(() => opaquePng(rgbaPng(width, pixels))).toThrow("the pixel at 3,2 isn't opaque");
  });

  it('leaves an RGB PNG as it is, and refuses a form it doesn’t read', () => {
    const rgb = opaquePng(
      rgbaPng(
        width,
        colours.map((c) => [...c, 255]),
      ),
    );
    expect(opaquePng(rgb)).toBe(rgb);
    const sixteenBit = Buffer.from(rgbaPng(1, [[0, 0, 0, 255]]));
    sixteenBit[8 + 8 + 8] = 16; // IHDR's bit depth
    expect(() => opaquePng(sixteenBit)).toThrow('only 8-bit RGBA PNGs');
    expect(() => opaquePng(Buffer.from('not a png'))).toThrow('not a PNG');
  });

  it('reads what `tauri icon` writes for iOS (an 80 px icon of before B-154, kept as it wrote it), and every committed iOS icon is RGB', () => {
    const icon = readFileSync(join(import.meta.dirname, 'png-opaque.tauri-rgba.png'));
    expect(chunks(icon).find((c) => c.type === 'IHDR')!.data[9]).toBe(6);
    const out = opaquePng(icon);
    expect(chunks(out).find((c) => c.type === 'IHDR')!.data[9]).toBe(2);
    expect(rgbPixels(out)).toHaveLength(80 * 80);
    const appIcon = join(REPO_ROOT, 'apps/app/src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset');
    const pngs = readdirSync(appIcon).filter((f) => f.endsWith('.png'));
    expect(pngs.length).toBeGreaterThan(0);
    for (const png of pngs)
      expect([png, chunks(readFileSync(join(appIcon, png))).find((c) => c.type === 'IHDR')!.data[9]]).toEqual([png, 2]);
  });

  it('refuses a chunk whose meaning depends on the colour type (PLTE, tRNS, sBIT), rather than carry it to RGB', () => {
    for (const [type, data] of [
      ['PLTE', [0, 0, 0]],
      ['tRNS', [0, 0]],
      ['sBIT', [8, 8, 8, 8]],
    ] as const) {
      expect(() => opaquePng(rgbaPng(1, [[0, 0, 0, 255]], [chunk(type, Buffer.from(data))])), type).toThrow(
        `a ${type} chunk`,
      );
    }
  });
});
