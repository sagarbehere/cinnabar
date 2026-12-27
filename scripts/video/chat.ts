/**
 * The social cut's Claude Code window on the timeline (docs/video.md, "The social cut"): one session, its lines as they
 * came, from the marks the beats leave (`ask:<n>` with the request, `tool:<n>` with each tool call (`toolLine`), `answer:<n>`
 * with its answer): each request, each tool call, while Claude works a counter of the seconds it has taken so far, then
 * its answer; a picture for each change, the last held until the beat of the last answer ends.
 */
import type { Mark } from './record';
import type { Placed } from './timeline';

/** A line of the window: a request typed, a tool called, Claude at work, its answer. */
export interface TermLine {
  kind: 'prompt' | 'tool' | 'working' | 'answer';
  text: string;
}

/** One picture of the window, over its span. */
export interface SessionSpan {
  lines: TermLine[];
  start: number;
  end: number;
}

/** A tool as Claude Code names an MCP server's: `mcp__cinnabar__create_task` → `cinnabar · create_task`. */
export function toolLabel(name: string): string {
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  return m ? `${m[1]} · ${m[2]}` : name;
}

/** The most of a call's arguments shown, and the longest a value is shown. */
const ARGS = { count: 3, chars: 28 } as const;

/**
 * A tool call as the window shows it: its name and its first few plain arguments as given (`create_task(title: "Book
 * the cleaners", deadline: "2026-12-30")`), so the request's words are seen to become a real value; a long value cut,
 * an id left out (a viewer reads nothing in one).
 */
export function toolLine(name: string, input: unknown): string {
  const plain = Object.entries(typeof input === 'object' && input !== null ? input : {})
    .filter(([k, v]) => ['string', 'number', 'boolean'].includes(typeof v) && !/(^|_)ids?$/.test(k))
    .slice(0, ARGS.count)
    .map(([k, v]) => {
      const text = JSON.stringify(v);
      return `${k}: ${text.length > ARGS.chars ? `${text.slice(0, ARGS.chars - 2)}"…` : text}`; // cut outside its quotes
    });
  return `${toolLabel(name)}(${plain.join(', ')})`;
}

const KINDS = { ask: 'prompt', tool: 'tool', answer: 'answer' } as const;

/** The window's lines at `t`: every line come by then, and the counter while a request waits for its answer. */
function linesAt(events: readonly (Mark & { kind: keyof typeof KINDS })[], t: number): TermLine[] {
  const lines: TermLine[] = [];
  let asked: number | null = null;
  for (const e of events.filter((x) => x.at <= t)) {
    lines.push({ kind: KINDS[e.kind], text: e.text as string });
    asked = e.kind === 'ask' ? e.at : e.kind === 'answer' ? null : asked;
  }
  if (asked !== null) lines.push({ kind: 'working', text: `Working… ${Math.floor(t - asked + 1e-9)} s` });
  return lines;
}

/** The window's pictures from the beats' marks; none when nothing was asked. A mark without its words throws. */
export function sessionSpans(marks: readonly Mark[], placed: readonly Placed[]): SessionSpan[] {
  const events = marks
    .map((m) => ({ ...m, kind: m.name.split(':')[0] as string }))
    .filter((m): m is Mark & { kind: keyof typeof KINDS } => m.kind in KINDS)
    .sort((a, b) => a.at - b.at);
  for (const e of events) if (e.text === undefined) throw new Error(`the mark “${e.name}” has no words`);
  const last = events.at(-1);
  if (!last) return [];
  if (last.kind !== 'answer') throw new Error(`the session ends on “${last.name}”, not an answer`);
  const beat = placed.find((p) => p.start <= last.at && last.at < p.end);
  if (!beat) throw new Error('the last answer came after the last beat');
  const times = new Set(events.map((e) => e.at));
  let asked: number | null = null;
  for (const e of events) {
    if (e.kind === 'answer' && asked !== null) for (let s = asked + 1; s < e.at; s++) times.add(s);
    asked = e.kind === 'ask' ? e.at : e.kind === 'answer' ? null : asked;
  }
  const sorted = [...times].sort((a, b) => a - b);
  return sorted.map((t, i) => ({ lines: linesAt(events, t), start: t, end: sorted[i + 1] ?? beat.end }));
}
