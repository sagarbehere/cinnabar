// The unresolved tree produced by the generated parser (see grammar.peggy).
import type { PeggyLocation } from './generated/parser';
import type { Op, RelDate, RelNow, RelRange } from './ast';

export type RawValue =
  | { kind: 'string'; v: string }
  | { kind: 'word'; v: string }
  | { kind: 'squote'; v: string } // [FILT-28] 'text' in single quotes: refused
  | { kind: 'id'; v: string }
  | { kind: 'number'; v: number }
  | { kind: 'duration'; text: string }
  | { kind: 'date'; v: string }
  | { kind: 'time'; v: string }
  | { kind: 'bool'; v: boolean; text: string } // `text` as typed: a word for any field that isn't yes/no
  | { kind: 'rel'; rel: RelDate | RelNow; text?: string } // `text` as typed: a day's name is a word for a field that isn't a date
  | { kind: 'range'; rel: RelRange }
  | { kind: 'list'; items: RawValue[] };

export type RawNode =
  | { type: 'and'; items: RawNode[] }
  | { type: 'or'; items: RawNode[] }
  | { type: 'not'; item: RawNode }
  | { type: 'status'; value: string; loc: PeggyLocation }
  | { type: 'flag'; field: string; loc: PeggyLocation }
  | { type: 'tag'; tag: string; loc: PeggyLocation }
  | { type: 'empty'; field: string; negate: boolean; loc: PeggyLocation }
  | { type: 'under'; ref: { title: string } | { id: string }; includeSelf: boolean; loc: PeggyLocation }
  | { type: 'sql'; sql: string; loc: PeggyLocation }
  | { type: 'cond'; field: string; op: Op; value: RawValue; loc: PeggyLocation };
