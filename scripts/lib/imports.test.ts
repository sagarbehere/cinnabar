import { describe, expect, it } from 'vitest';
import { importsOf } from './imports';

const specs = (path: string, text: string) => importsOf(path, text).map((i) => i.spec);

describe('importsOf', () => {
  it('reads every form, in the order written: static, re-export, side effect, dynamic', () => {
    const source = [
      "import './platform';",
      "import { a, type B } from './one';",
      "import {\n  d,\n  e,\n} from '@x';",
      "export { f } from './re';",
      "export * from './all';",
      'import G from "./double";',
      "const h = await import('./four');",
      'const i = import(`./tick`);',
    ].join('\n');
    expect(specs('x.ts', source)).toEqual([
      './platform',
      './one',
      '@x',
      './re',
      './all',
      './double',
      './four',
      './tick',
    ]);
    expect(
      importsOf('x.ts', source)
        .filter((i) => i.dynamic)
        .map((i) => i.spec),
    ).toEqual(['./four', './tick']);
  });

  it('marks type-only imports: `import type`, `export type`, or every name a `type`; a default or a namespace beside is a value', () => {
    const source = [
      "import type { C } from './two';",
      "import { type H, type I } from './five';",
      "import {\n  type J,\n} from './six';",
      "export type { K } from './seven';",
      "import L, { type M } from './eight';",
      "import * as N from './nine';",
      "import { type O, p } from './ten';",
    ].join('\n');
    expect(importsOf('x.ts', source).map((i) => [i.spec, i.typesOnly])).toEqual([
      ['./two', true],
      ['./five', true],
      ['./six', true],
      ['./seven', true],
      ['./eight', false],
      ['./nine', false],
      ['./ten', false],
    ]);
  });

  it('a commented-out import imports nothing, by a line comment or a block', () => {
    const source = [
      "// import { gone } from './line';",
      "/* import { gone } from './block'; */",
      '/**',
      " * import { gone } from './doc';",
      ' */',
      "import { kept } from './kept'; // import { x } from './after'",
    ].join('\n');
    expect(specs('x.ts', source)).toEqual(['./kept']);
  });

  it('reads a component’s script blocks, not its template or its comments', () => {
    const vue = [
      '<script setup lang="ts">',
      "import Row from './Row.vue';",
      "// import Old from './Old.vue';",
      '</script>',
      '<template><!-- import X from "./X.vue" --><Row /></template>',
    ].join('\n');
    expect(specs('A.story.vue', vue)).toEqual(['./Row.vue']);
  });
});
