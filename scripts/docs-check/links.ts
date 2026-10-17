// docs:check's rules for links in the docs (Q64, ADR 133): an ADR that amends or supersedes another is named back in
// that ADR's Status line and its index row (docs/adr/README.md's "Links both ways"), and a backticked repo path in the
// owner map or an accepted ADR's "Where this lives" exists. Pure: the entry point reads the files and prints.

/** An ADR as docs:check reads it: its number, its Status line, the ADRs its header says it changes, and its text. */
export interface AdrDoc {
  number: string;
  status: string;
  /** From its `- Amends:` and `- Supersedes:` lines. */
  changes: string[];
  text: string;
}

const HEADER = /^- (Amends|Supersedes): (.*)$/gm;

/** An ADR's file read for docs:check (`number` from its file name, `NNN-…`). */
export function readAdr(number: string, text: string): AdrDoc {
  const status = /^- Status: (.*)$/m.exec(text)?.[1] ?? '';
  const changes = [...text.matchAll(HEADER)].flatMap((m) => [...(m[2] ?? '').matchAll(/\bADR (\d{3})\b/g)].map((n) => n[1] as string));
  return { number, status, changes: [...new Set(changes)].filter((n) => n !== number), text };
}

/** The Status column of the index's row for each ADR (docs/adr/README.md), by number. */
export function indexStatuses(readme: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of readme.matchAll(/^\| \[(\d{3})\]\([^)]*\) \|.*\| ([^|]*) \|\s*$/gm)) out.set(m[1] as string, m[2] as string);
  return out;
}

/** Whether `text` names ADR `n` ("ADR 126", or "126" in a list of numbers). */
const names = (text: string, n: string) => new RegExp(`(^|[^\\d])${n}([^\\d]|$)`).test(text);

/** Every changed ADR whose Status line, or index row, doesn't name the ADR that changes it back. */
export function backLinkProblems(adrs: readonly AdrDoc[], index: ReadonlyMap<string, string>): string[] {
  const byNumber = new Map(adrs.map((a) => [a.number, a]));
  const problems: string[] = [];
  for (const a of adrs) {
    for (const n of a.changes) {
      const changed = byNumber.get(n);
      if (!changed) {
        problems.push(`ADR ${a.number} names ADR ${n} in its header, which doesn't exist`);
        continue;
      }
      if (!names(changed.status, a.number)) problems.push(`ADR ${n}'s Status line doesn't name ADR ${a.number}, which changes it`);
      if (!names(index.get(n) ?? '', a.number)) problems.push(`the index's row for ADR ${n} doesn't name ADR ${a.number}, which changes it`);
    }
  }
  return problems;
}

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

/** The text docs:check holds to the repo's paths: the owner map's §1, and each accepted ADR's "Where this lives". */
export function checkedText(architecture: string, adrs: readonly AdrDoc[]): { source: string; text: string }[] {
  const owners = /## 1\. Who owns what([\s\S]*?)\n## 2\./.exec(architecture)?.[1] ?? '';
  const where = adrs
    .filter((a) => /^accepted/.test(a.status) && !/superseded/i.test(a.status))
    .map((a) => ({ source: `ADR ${a.number}`, text: /## Where this lives\n([\s\S]*?)(?=\n## |$)/.exec(a.text)?.[1] ?? '' }));
  return [{ source: 'docs/architecture.md §1', text: owners }, ...where];
}

/** Every checked path that doesn't exist (`exists` asks the file system). */
export function pathProblems(texts: readonly { source: string; text: string }[], exists: (path: string) => boolean): string[] {
  return texts.flatMap(({ source, text }) => repoPaths(text).filter((p) => !exists(p)).map((p) => `${source} names \`${p}\`, which doesn't exist`));
}
