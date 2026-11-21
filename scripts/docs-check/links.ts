// docs:check's rules for links in the docs (Q64, ADR 133): an ADR that amends or supersedes another is named back in
// that ADR's Status line and its index row (docs/adr/README.md's "Links both ways"), and a backticked repo path in the
// reading set, the runbooks, the owner map or an accepted ADR's "Where this lives" exists. Pure: the entry point reads the files and prints.

/** An ADR as docs:check reads it: its number, its Status line, the ADRs its header says it changes, and its text. */
export interface AdrDoc {
  number: string;
  status: string;
  /** The ADRs its `- Amends:` lines name; a line that starts with "none" amends nothing ("none (extends ADR 046)", review F2 of `b17f0d9`). */
  amends: string[];
  /** The ADRs its `- Supersedes:` lines name: their back-link says "superseded". */
  supersedes: string[];
  text: string;
}

/** The ADR numbers a header line of this kind names, but its own; none for a line that starts with "none". */
function headerAdrs(text: string, kind: 'Amends' | 'Supersedes', own: string): string[] {
  const lines = [...text.matchAll(new RegExp(`^- ${kind}: (.*)$`, 'gm'))]
    .map((m) => m[1] as string)
    .filter((l) => !/^none\b/i.test(l));
  return [...new Set(lines.flatMap((l) => [...l.matchAll(/\bADR (\d{3})\b/g)].map((n) => n[1] as string)))].filter(
    (n) => n !== own,
  );
}

/** An ADR's file read for docs:check (`number` from its file name, `NNN-…`). */
export function readAdr(number: string, text: string): AdrDoc {
  const status = /^- Status: (.*)$/m.exec(text)?.[1] ?? '';
  return {
    number,
    status,
    amends: headerAdrs(text, 'Amends', number),
    supersedes: headerAdrs(text, 'Supersedes', number),
    text,
  };
}

/** The Status column of the index's row for each ADR (docs/adr/README.md), by number. */
export function indexStatuses(readme: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of readme.matchAll(/^\| \[(\d{3})\]\([^)]*\) \|.*\| ([^|]*) \|\s*$/gm))
    out.set(m[1] as string, m[2] as string);
  return out;
}

/** Whether `text` names ADR `n` ("ADR 126", or "126" in a list of numbers). */
const names = (text: string, n: string) => new RegExp(`(^|[^\\d])${n}([^\\d]|$)`).test(text);

/** Every changed ADR whose Status line, or index row, doesn't name the ADR that changes it back. */
export function backLinkProblems(adrs: readonly AdrDoc[], index: ReadonlyMap<string, string>): string[] {
  const byNumber = new Map(adrs.map((a) => [a.number, a]));
  const problems: string[] = [];
  for (const a of adrs) {
    for (const [n, superseding] of [
      ...a.amends.map((x) => [x, false] as const),
      ...a.supersedes.map((x) => [x, true] as const),
    ]) {
      const changed = byNumber.get(n);
      if (!changed) {
        problems.push(`ADR ${a.number} names ADR ${n} in its header, which doesn't exist`);
        continue;
      }
      const how = superseding ? 'supersedes' : 'changes';
      // A superseded ADR says so (review F3 of `b17f0d9`); an amendment may be worded as the writer likes.
      const linked = (text: string) => names(text, a.number) && (!superseding || /supersed/i.test(text));
      if (!linked(changed.status))
        problems.push(`ADR ${n}'s Status line doesn't name ADR ${a.number}, which ${how} it`);
      if (!linked(index.get(n) ?? ''))
        problems.push(`the index's row for ADR ${n} doesn't name ADR ${a.number}, which ${how} it`);
    }
  }
  return problems;
}

/**
 * Every decision an ADR's `Amends:` lines name that the named ADR's Decision section doesn't number (R-230: ADR 171 named ADR
 * 146's decision 6, of five). Each `ADR nnn` up to the next one or a `;` is its clause; in it, every "decision k" or "decisions
 * k, l and m–n" counts (review F1 of 96c95df, F1 of 66cd6a8: a bare second one, one after other words or a `;` in parentheses,
 * a range), but one "replaced by" or after the clause's end (the amending ADR's own).
 */
export function decisionProblems(adrs: readonly AdrDoc[]): string[] {
  const byNumber = new Map(adrs.map((a) => [a.number, a.text]));
  return adrs.flatMap((a) =>
    amendedDecisions(a.text)
      .filter(({ adr, decision }) => byNumber.has(adr) && !hasDecision(byNumber.get(adr) as string, decision))
      .map(
        ({ adr, decision }) => `ADR ${a.number} names ADR ${adr} decision ${decision}, which ADR ${adr} doesn't have`,
      ),
  );
}

/** Each (ADR, decision) an ADR's `Amends:` lines name. */
function amendedDecisions(text: string): { adr: string; decision: string }[] {
  const clauses = (text.match(/^- Amends: .*$/gm) ?? [])
    .flatMap((line) => line.split(/(?=\bADR \d{3}\b)/))
    .map(clauseEnd);
  return clauses.flatMap((clause) => {
    const adr = /^ADR (\d{3})/.exec(clause)?.[1];
    if (!adr) return [];
    const lists = [
      ...clause.matchAll(
        /(?<!replaced by )decisions? (\d+(?:\s*[–-]\s*\d+)?(?:\s*(?:,|and)\s*\d+(?:\s*[–-]\s*\d+)?)*)/g,
      ),
    ];
    return lists.flatMap((m) => decisionNumbers(m[1] as string)).map((decision) => ({ adr, decision }));
  });
}

/**
 * An `ADR nnn` clause up to its end: a `;` or a sentence's end outside parentheses (review F1, F2 of 66cd6a8: inside them a
 * `;` separates that ADR's own decisions, "(decision 3: …; decision 5: …)"; after them, the line goes on to others).
 */
function clauseEnd(clause: string): string {
  let depth = 0;
  for (let i = 0; i < clause.length; i++) {
    const ch = clause[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (depth === 0 && (ch === ';' || (ch === '.' && /\s/.test(clause[i + 1] ?? ' ')))) return clause.slice(0, i);
  }
  return clause;
}

/** "1–2 and 4, 6" as its numbers, ranges spelled out (one written backwards, "4–2", too: review F3). */
function decisionNumbers(list: string): string[] {
  return list.split(/\s*(?:,|and)\s*/).flatMap((part) => {
    const range = /^(\d+)\s*[–-]\s*(\d+)$/.exec(part.trim());
    if (!range) return /^\d+$/.test(part.trim()) ? [part.trim()] : [];
    const [from, to] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b) as [number, number];
    return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  });
}

/** Whether an ADR's Decision section numbers a decision `k` at a line's start: `5.`, `**5.**`, `**5. …`, `### 5.` (not a list in its Consequences, review F7). */
const hasDecision = (text: string, k: string): boolean => {
  const section = /^## Decisions?\b[\s\S]*?(?=^## |$(?![\s\S]))/m.exec(text)?.[0] ?? '';
  return new RegExp(`^(?:#+ |\\*\\*)?${k}\\.(?:\\*\\*)? `, 'm').test(section);
};

/** Every ADR the index has no row for. */
export const indexProblems = (adrs: readonly AdrDoc[], index: ReadonlyMap<string, string>): string[] =>
  adrs.filter((a) => !index.has(a.number)).map((a) => `the index (docs/adr/README.md) has no row for ADR ${a.number}`);

/** The backticked repo paths in `text`: under a top-level folder of the repo; globs and placeholders aren't paths. */
export function repoPaths(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/`((?:apps|packages|scripts|tests|docs)\/[^`\s]*)`/g)) {
    const path = (m[1] as string).replace(/:\d+(-\d+)?$/, ''); // a line reference is the file's
    if (!/[*<>{}…]/.test(path)) out.add(path.replace(/\/$/, ''));
  }
  return [...out];
}

/**
 * The text docs:check holds to the repo's paths: `docs/architecture.md` whole (review N3 of `eb2191d`), each accepted ADR's "Where this lives", and the
 * documents checked whole (`wholeDocs`: the rest of the reading set, the reference documents (the owner map outside its rows), `docs/backlog.md`; ADR 134), which now
 * describe what the superseded process ADRs did, so their paths stay checked (review F5 of `c72d86a`).
 */
export function checkedText(
  architecture: string,
  adrs: readonly AdrDoc[],
  whole: readonly { source: string; text: string }[] = [],
): { source: string; text: string }[] {
  // Accepted, however it is written ("**accepted (by owner …)**", "the guard is accepted"), and not superseded (review F1 of `b17f0d9`).
  const live = (status: string) => /\baccepted\b/i.test(status) && !/superseded by/i.test(status);
  const where = adrs
    .filter((a) => live(a.status))
    .map((a) => ({
      source: `ADR ${a.number}`,
      text: /## Where this lives\n([\s\S]*?)(?=\n## |$)/.exec(a.text)?.[1] ?? '',
    }));
  return [{ source: 'docs/architecture.md', text: architecture }, ...where, ...whole];
}

/** Every checked path that doesn't exist (`exists` asks the file system). */
export function pathProblems(
  texts: readonly { source: string; text: string }[],
  exists: (path: string) => boolean,
): string[] {
  return texts.flatMap(({ source, text }) =>
    repoPaths(text)
      .filter((p) => !exists(p))
      .map((p) => `${source} names \`${p}\`, which doesn't exist`),
  );
}
