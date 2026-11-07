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
/** A value box's list item ([UI-97]): quoted or a word, and where it is in the box (`to` past any spaces before the next comma). */
export interface RawBoxItem { kind: 'string' | 'word'; v: string; from: number; to: number }
export function parse(input: string, options: { startRule: 'BoxItems' }): RawBoxItem[];
