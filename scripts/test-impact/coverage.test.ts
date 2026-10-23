import { describe, expect, it } from 'vitest';
import { executedChars, inRanges, linesFromCoverage, sourceMapRef, toRanges } from './coverage';

// ADR 042: from Chromium's coverage to source lines.
describe('coverage → lines', () => {
  it('the innermost range decides whether a character ran', () => {
    const ran = executedChars(10, { url: 'x', functions: [{ ranges: [{ startOffset: 0, endOffset: 10, count: 1 }, { startOffset: 3, endOffset: 6, count: 0 }] }] });
    expect([...ran]).toEqual([1, 1, 1, 0, 0, 0, 1, 1, 1, 1]);
  });

  it('lines become sorted ranges, and back', () => {
    const r = toRanges(new Map([['b.ts', new Set([5, 1, 2, 3])], ['a.ts', new Set([7])]]));
    expect(r).toEqual({ 'a.ts': [[7, 7]], 'b.ts': [[1, 3], [5, 5]] });
    expect([inRanges(r['b.ts'], 2), inRanges(r['b.ts'], 4)]).toEqual([true, false]);
  });

  it('maps the code that ran back to the source file’s lines, inside the repo only', async () => {
    // Generated: two lines, each mapped to its own original line of /repo/src/a.ts (lines 10 and 20);
    // a third segment points at a dependency.
    const map = { version: 3, sources: ['a.ts', '/elsewhere/node_modules/dep.js'], names: [], mappings: 'AASA;AAUA,ECAA' };
    const code = 'ran();\nnot();';
    const source = `${code}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
    expect(sourceMapRef(source)).toMatchObject({ inline: expect.any(String) });
    const { executed, mappable } = await linesFromCoverage(
      [{ url: 'http://localhost/src/a.ts', source, functions: [{ ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }, { startOffset: 7, endOffset: 13, count: 0 }] }] }],
      { repoRoot: '/repo', fileOfUrl: () => '/repo/src/a.ts', loadMap: async () => null },
    );
    // arch-exception(quadratic-group): a set copied once to compare it, not a group grown item by item (R-251)
    expect([...(mappable.get('src/a.ts') ?? [])].sort()).toEqual([10, 20]);
    // arch-exception(quadratic-group): a set copied once to compare it, not a group grown item by item (R-251)
    expect([...(executed.get('src/a.ts') ?? [])]).toEqual([10]);
    expect([...mappable.keys()]).toEqual(['src/a.ts']);
  });

  it('a repo file whose source map is missing or can’t be loaded is listed, not dropped (ADR 048)', async () => {
    const plain = { url: 'http://localhost/@fs/repo/src/parser.js', source: 'parse();', functions: [] };
    const lost = { url: 'http://localhost/assets/b.js', source: 'b();\n//# sourceMappingURL=b.js.map', functions: [] };
    const outside = { url: 'http://localhost/@fs/elsewhere/c.js', source: 'c();', functions: [] };
    const noSource = { url: 'http://localhost/src/d.ts', functions: [] };
    const files: Record<string, string> = { [plain.url]: '/repo/src/parser.js', [lost.url]: '/repo/dist/b.js', [outside.url]: '/elsewhere/c.js', [noSource.url]: '/repo/src/d.ts' };
    const { unreadable } = await linesFromCoverage([plain, lost, outside, noSource], { repoRoot: '/repo', fileOfUrl: (u) => files[u] ?? null, loadMap: async () => null });
    expect([...unreadable].sort()).toEqual(['dist/b.js', 'src/d.ts', 'src/parser.js']);
  });

  it('a .vue file whose style part has no map but whose script does is readable (found in the first real map, 2026-10-02)', async () => {
    const map = { version: 3, sources: ['C.vue'], names: [], mappings: 'AAAA' };
    const script = `run();\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(map)).toString('base64')}`;
    const entries = [
      { url: 'http://localhost/src/C.vue', source: script, functions: [] },
      { url: 'http://localhost/src/C.vue?vue&type=style&index=0&lang.css', source: 'updateStyle();', functions: [] },
    ];
    const { unreadable, mappable } = await linesFromCoverage(entries, { repoRoot: '/repo', fileOfUrl: () => '/repo/src/C.vue', loadMap: async () => null });
    expect([...mappable.keys()]).toEqual(['src/C.vue']);
    expect([...unreadable]).toEqual([]);
  });
});
