/**
 * B-154 (ADR 207 unit 6): App Store Connect refuses an iOS app icon with an alpha channel, even a fully opaque one,
 * and `tauri icon` writes its iOS icons as RGBA (over its `--ios-color`, so every pixel is opaque). `opaquePng`
 * writes such a PNG again as RGB. It reads only what `tauri icon` writes (8-bit RGBA, not interlaced) and refuses
 * anything else, or a pixel that isn't opaque, rather than drop what it can't see.
 */
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const RGB = 2;
const RGBA = 6;

interface Chunk {
  type: string;
  data: Buffer;
}

function chunksOf(png: Buffer): Chunk[] {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const chunks: Chunk[] = [];
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    chunks.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return chunks;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** The image's rows, unfiltered (PNG's five filters, `bpp` bytes a pixel). */
function unfilter(raw: Buffer, width: number, height: number, bpp: number): Buffer[] {
  const stride = width * bpp;
  const rows: Buffer[] = [];
  let above = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const row = Buffer.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= bpp ? (row[i - bpp] ?? 0) : 0;
      const up = above[i] ?? 0;
      const upLeft = i >= bpp ? (above[i - bpp] ?? 0) : 0;
      const predicted = [0, left, up, (left + up) >> 1, paeth(left, up, upLeft)][filter ?? -1];
      if (predicted === undefined) throw new Error(`unknown PNG filter ${filter} on row ${y}`);
      row[i] = ((row[i] ?? 0) + predicted) & 0xff;
    }
    rows.push(row);
    above = row;
  }
  return rows;
}

/** The PNG as RGB: every chunk but the image's kept as it was. */
export function opaquePng(png: Buffer): Buffer {
  const chunks = chunksOf(png);
  const header = chunks.find((c) => c.type === 'IHDR')?.data;
  if (!header) throw new Error('a PNG without its header');
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  const [depth, colour, , , interlace] = header.subarray(8);
  if (colour === RGB) return png;
  if (depth !== 8 || colour !== RGBA || interlace !== 0) {
    throw new Error(
      `only 8-bit RGBA PNGs, not interlaced (this one: depth ${depth}, colour type ${colour}, interlace ${interlace})`,
    );
  }
  const raw = inflateSync(Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data)));
  const out = Buffer.alloc(height * (width * 3 + 1));
  unfilter(raw, width, height, 4).forEach((row, y) => {
    const base = y * (width * 3 + 1); // its filter byte 0: none
    for (let x = 0; x < width; x++) {
      if (row[x * 4 + 3] !== 0xff)
        throw new Error(`the pixel at ${x},${y} isn't opaque: flatten it over a colour first`);
      row.copy(out, base + 1 + x * 3, x * 4, x * 4 + 3);
    }
  });
  const rgbHeader = Buffer.from(header);
  rgbHeader[9] = RGB;
  const colourBound = chunks.find((c) => ['PLTE', 'tRNS', 'sBIT'].includes(c.type));
  if (colourBound)
    throw new Error(`a ${colourBound.type} chunk, whose meaning depends on the colour type: not carried to RGB`);
  const kept = chunks.filter((c) => c.type !== 'IHDR' && c.type !== 'IDAT' && c.type !== 'IEND');
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', rgbHeader),
    ...kept.map((c) => chunk(c.type, c.data)),
    chunk('IDAT', deflateSync(out, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
