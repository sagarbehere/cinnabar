// Types for the Peggy-generated parser.js (hand-written; regenerate parser.js with `npm run gen`).
import type { RawNode } from '../raw';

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
