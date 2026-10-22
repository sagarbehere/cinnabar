import { describe, expect, it } from 'vitest';
import { backLinkProblems, checkedText, decisionProblems, indexProblems, indexStatuses, pathProblems, readAdr, repoPaths, type AdrDoc } from './links';

const adr = (number: string, status: string, header = '', where = '') =>
  readAdr(number, `# ${number}. A decision\n\n- Status: ${status}\n- Date: 2026-10-17\n${header}\n\n## Decision\n\nText.\n\n## Where this lives\n\n${where}\n\n## Sync impact\n\nNone.\n`);

describe('docs:check: ADR back-links (Q64, ADR 133)', () => {
  const index = indexStatuses([
    '| ADR | Title | Status |',
    '|---|---|---|',
    '| [046](046-a.md) | Guard rails | accepted; amended by 047, 133 |',
    '| [084](084-b.md) | Synced values | accepted; amended by 087, 090, 126 |',
    '| [133](133-c.md) | docs:check | accepted |',
  ].join('\n'));

  it('reads the index’s Status column by number', () => {
    expect(index.get('084')).toBe('accepted; amended by 087, 090, 126');
    expect(index.has('999')).toBe(false);
  });

  it('lets through an amendment named back in the Status line and the index, in any wording', () => {
    const adrs = [adr('046', 'accepted; decision 8 amended by ADR 133 (the link checks)'), adr('133', 'accepted', '- Amends: ADR 046 (decision 8)')];
    expect(backLinkProblems(adrs, index)).toEqual([]);
  });

  it('names a Status line or an index row that doesn’t name the ADR that changes it, and a header naming no ADR', () => {
    const adrs = [adr('046', 'accepted'), adr('084', 'accepted; amended by ADR 126'), adr('133', 'accepted', '- Amends: ADR 046, ADR 084 decision 2\n- Supersedes: ADR 077')];
    expect(backLinkProblems(adrs, index)).toEqual([
      "ADR 046's Status line doesn't name ADR 133, which changes it",
      "ADR 084's Status line doesn't name ADR 133, which changes it",
      "the index's row for ADR 084 doesn't name ADR 133, which changes it",
      "ADR 133 names ADR 077 in its header, which doesn't exist",
    ]);
  });

  it('a number inside a longer one isn’t a back-link', () => {
    const adrs = [adr('046', 'accepted; see ADR 1330'), adr('133', 'accepted', '- Amends: ADR 046')];
    expect(backLinkProblems(adrs, index)).toEqual(["ADR 046's Status line doesn't name ADR 133, which changes it"]);
  });

  it('an Amends line that starts with "none" amends nothing, even naming an ADR it extends (review F2 of b17f0d9)', () => {
    const adrs = [adr('046', 'accepted'), adr('133', 'accepted', '- Amends: none (extends ADR 046\'s guard rails)')];
    expect(adrs[1]?.amends).toEqual([]);
    expect(backLinkProblems(adrs, index)).toEqual([]);
  });

  it('a superseded ADR’s back-link says so; a number alone isn’t enough (review F3 of b17f0d9)', () => {
    const index2 = indexStatuses('| [084](084-b.md) | Synced values | superseded by 133 |\n| [133](133-c.md) | x | accepted |');
    const said = [adr('084', 'superseded by ADR 133'), adr('133', 'accepted', '- Supersedes: ADR 084')];
    expect(backLinkProblems(said, index2)).toEqual([]);
    const unsaid = [adr('084', 'accepted; see ADR 133'), adr('133', 'accepted', '- Supersedes: ADR 084')];
    expect(backLinkProblems(unsaid, index2)).toEqual(["ADR 084's Status line doesn't name ADR 133, which supersedes it"]);
  });

  it('names an ADR the index has no row for', () => {
    expect(indexProblems([adr('046', 'accepted'), adr('132', 'accepted')], index)).toEqual(['the index (docs/adr/README.md) has no row for ADR 132']);
  });
});

describe('docs:check: the paths the docs name (Q64, ADR 133)', () => {
  it('reads backticked repo paths, a line reference as its file; globs, placeholders and other names aren’t paths', () => {
    expect(repoPaths('`packages/core/src/tx.ts`, `apps/app/src/state/` and `scripts/lib/git.ts:12-20`; not `packages/*/src/testing.ts`, `docs/adr/<n>.md`, `tx.ts`, `npm run x`'))
      .toEqual(['packages/core/src/tx.ts', 'apps/app/src/state', 'scripts/lib/git.ts']);
  });

  it('checks the whole owner map and the "Where this lives" of an accepted ADR, not a superseded or proposed one', () => {
    const architecture = '# Guide\n\n## 1. Who owns what\n\n| x | `packages/gone.ts` |\n\n## 2. What each layer may contain\n\n`packages/also-gone.ts`\n';
    const adrs = [
      adr('100', 'accepted', '', '`packages/missing.ts`'),
      adr('101', 'accepted; superseded by ADR 102', '', '`packages/old.ts`'),
      adr('103', 'proposed', '', '`packages/planned.ts`'),
    ];
    expect(pathProblems(checkedText(architecture, adrs), () => false)).toEqual([
      "docs/architecture.md names `packages/gone.ts`, which doesn't exist",
      "docs/architecture.md names `packages/also-gone.ts`, which doesn't exist",
      "ADR 100 names `packages/missing.ts`, which doesn't exist",
    ]);
    expect(pathProblems(checkedText(architecture, adrs), () => true)).toEqual([]);
    // A document checked whole: every path in it, not only one section (ADR 134).
    expect(pathProblems(checkedText('', [], [{ source: 'docs/process.md', text: 'a `scripts/gone.ts` and `docs/spec/*`' }]), () => false)).toEqual([
      "docs/process.md names `scripts/gone.ts`, which doesn't exist",
    ]);
    // However its acceptance is written: in bold, or after a few words (review F1 of b17f0d9).
    const written = [adr('104', '**accepted (by owner, 2026-10-17)**', '', '`packages/bold.ts`'), adr('105', 'the guard is **accepted (by owner)**; the rest proposed', '', '`packages/later.ts`')];
    expect(pathProblems(checkedText('', written), () => false)).toEqual(["ADR 104 names `packages/bold.ts`, which doesn't exist", "ADR 105 names `packages/later.ts`, which doesn't exist"]);
  });
});

describe('the decisions an amendment names (R-230)', () => {
  const plain = readAdr('146', '# 146\n\n## Decision\n\n1. **A box.**\n3. **The text.**\n5. **jsQR.**\n\n## Consequences\n\n7. A numbered consequence.\n');
  const headed = readAdr('087', '# 087\n\n## Decision\n\n### 4. A task row\n### 6. Multi-select\n');
  const bold = readAdr('050', '# 050\n\n## Decision\n\n**2.** Seeds.\n');
  const ranged = readAdr('101', '# 101\n\n## Decision\n\n1. a\n2. b\n4. c\n5. d\n');
  const amending = (header: string) => readAdr('171', `# 171\n\n- Status: accepted\n- Amends: ${header}\n`);

  it('passes every decision each form names that the amended ADR has', () => {
    expect(decisionProblems([plain, headed, bold, ranged, amending('ADR 146 (decisions 3 and 5: jsQR), ADR 087 decisions 4 and 6, ADR 050 decision 2, ADR 101 decisions 1–2 and 4–5')])).toEqual([]);
    expect(decisionProblems([plain, amending('ADR 146 (its rule 1, replaced by decision 9)')])).toEqual([]); // the amending ADR's own decision 9
  });

  it('refuses a decision the amended ADR doesn\'t have, in each form the corpus writes (review F1 of 96c95df)', () => {
    const wrong = (header: string, ...with_: AdrDoc[]) => decisionProblems([...with_, amending(header)]);
    expect(wrong('ADR 146 (decision 6: the phone scans)', plain)).toEqual(["ADR 171 names ADR 146 decision 6, which ADR 146 doesn't have"]);
    expect(wrong('ADR 146 decision 5, decision 9', plain)).toEqual(["ADR 171 names ADR 146 decision 9, which ADR 146 doesn't have"]);
    expect(wrong("ADR 146 (Add a device's pages, decision 4)", plain)).toEqual(["ADR 171 names ADR 146 decision 4, which ADR 146 doesn't have"]);
    expect(wrong('ADR 101 decisions 1–2 and 4–6', ranged)).toEqual(["ADR 171 names ADR 101 decision 6, which ADR 101 doesn't have"]);
    expect(wrong('ADR 146 decision 7', plain)).toEqual(["ADR 171 names ADR 146 decision 7, which ADR 146 doesn't have"]); // a numbered consequence isn't a decision
  });
});
