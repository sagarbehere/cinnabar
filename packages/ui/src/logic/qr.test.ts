import { joinText } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { qrModules } from './qr';
import { readCode } from './qr-scan';
import { codePicture } from '../testing';

const PHRASE =
  'abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual';

describe('the Add a device code (ADR 141, ADR 146)', () => {
  it('[UI-80] reads back as exactly the text it holds: the phrase and the relay', async () => {
    const text = joinText(PHRASE, 'wss://sync.example.com');
    const { dark, size } = qrModules(text);
    expect(dark).toHaveLength(size);
    expect(await readCode(codePicture(text))).toBe(text); // ADR 141: decoded back by the scanner's reader (ADR 171)
  });

  it('[UI-80] its path draws each dark module once, with a quiet zone of 4 around the code', () => {
    const { dark, path } = qrModules('x');
    expect(path.split('M').length - 1).toBe(dark.flat().filter(Boolean).length);
    for (const edge of [dark[0]!, dark[3]!, dark.map((row) => row[0]!), dark.map((row) => row.at(-4)!)])
      expect(edge.some(Boolean)).toBe(false);
    expect(dark[4]![4]).toBe(true); // the first finder pattern's corner
  });
});
