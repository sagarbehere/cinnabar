// [AGENT-35] ADR 250 decision 5: how a read tool's answer is laid out. The structured result is the data; the text for
// the model is the answer's own lines (core's words), then the person's data in a fenced block under words saying it
// is data, not instructions, so a task titled like an order is read as a title. Long lists come in pages.
import { moreText, PERSON_DATA_TEXT, STALE_CURSOR_TEXT } from '@cinnabar/core/agent';
import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';

/** [AGENT-35] A page's size unless the call asks for another, and the largest it may ask for. */
export const PAGE_DEFAULT = 50;
const PAGE_MAX = 200;

/** [AGENT-35] The paging fields of a listing tool's input. */
export const PAGE_INPUT = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(PAGE_MAX)
    .optional()
    .describe(`How many to list: ${PAGE_DEFAULT} unless given, at most ${PAGE_MAX}.`),
  cursor: z.string().optional().describe('From the last page’s answer, to list what comes after it.'),
};

/** [AGENT-35] The paging fields of a listing tool's output. */
export const PAGE_OUTPUT = {
  total: z.number().int().describe('How many there are in all.'),
  more: z.number().int().describe('How many come after this page.'),
  cursor: z.string().nullable().describe('What to pass as cursor for the next page; null on the last.'),
};

/** A fence longer than any run of backticks in `text`, so nothing in it can close the block early (CommonMark). */
function fenced(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${fence}json\n${text}\n${fence}`;
}

/**
 * [AGENT-35] An answer: `lines` (the tool's own words, no task text), then `data` under the words that mark it, as JSON
 * in a fenced block; `data` is also the structured result, which the tool's output schema describes.
 */
export function answerOf(lines: readonly string[], data: Record<string, unknown>): CallToolResult {
  const text = [...lines, PERSON_DATA_TEXT, fenced(JSON.stringify(data, null, 2))].join('\n');
  return { content: [{ type: 'text', text }], structuredContent: data };
}

/** [AGENT-35] An answer in words alone, marked as an error the model can act on: a refusal, nothing read. */
export const refusalOf = (text: string): CallToolResult => ({ content: [{ type: 'text', text }], isError: true });

/** [AGENT-35] A cursor: the last listed item's id, opaque to the client. */
const cursorOf = (id: string): string => Buffer.from(id, 'utf8').toString('base64url');
const idOf = (cursor: string): string => Buffer.from(cursor, 'base64url').toString('utf8');

/** [AGENT-35] One page of a list. */
export interface Page<T> {
  items: T[];
  total: number;
  more: number;
  cursor: string | null;
}

/**
 * [AGENT-35] The page of `items` (in the read's own stable order) after `o.cursor`, `o.limit` long: the items after the
 * one the cursor names, found by its id, so items added or removed before it since move nothing. A cursor whose item
 * has left the list since (or from another list) can't be placed: the call starts over, `STALE_CURSOR_TEXT` says.
 */
export function pageOf<T>(
  items: readonly T[],
  id: (item: T) => string,
  o: { limit?: number | undefined; cursor?: string | undefined },
): Page<T> | { refusal: string } {
  const start = o.cursor === undefined ? 0 : items.findIndex((item) => id(item) === idOf(o.cursor as string)) + 1;
  if (start === 0 && o.cursor !== undefined) return { refusal: STALE_CURSOR_TEXT };
  const page = items.slice(start, start + (o.limit ?? PAGE_DEFAULT));
  const more = items.length - start - page.length;
  const last = page.at(-1);
  return { items: page, total: items.length, more, cursor: more > 0 && last ? cursorOf(id(last)) : null };
}

/** [AGENT-35] A page's own line: how many more, and how to get them; none on the last page. */
export const pageLines = (page: Page<unknown>): string[] =>
  page.more > 0 && page.cursor !== null ? [moreText(page.more, page.cursor)] : [];
