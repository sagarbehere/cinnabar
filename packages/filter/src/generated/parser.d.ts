// Types for the Peggy-generated parser.js (hand-written; regenerate parser.js with `npm run gen`).
import type { RawNode, RawValue } from '../raw';

export interface PeggyLocation {
  start: { offset: number; line: number; column: number };
  end: { offset: number; line: number; column: number };
}

export class SyntaxError extends Error {
  location: PeggyLocation;
  expected: unknown;
  found: string | null;
}

export function parse(input: string, options?: { startRule?: 'Start' }): RawNode;
/** ADR 119: the view editor's value box. */
export function parse(input: string, options: { startRule: 'BoxValue' }): RawValue;
export function parse(input: string, options: { startRule: 'BoxItems' }): { kind: 'string' | 'word'; v: string; from: number }[];
