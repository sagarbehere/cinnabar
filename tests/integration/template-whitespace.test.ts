import { parse } from 'vue/compiler-sfc';
import { describe, expect, it } from 'vitest';
import { readSources, REPO_ROOT } from '../../scripts/lib/paths';

// Vue compiles templates with `whitespace: 'condense'`, which drops whitespace between two elements when it holds a line
// break, or when a comment sits in it (comments are left out of the build). HTML, and Prettier, which formats templates by
// HTML's rules, read that whitespace as a space. So a line broken between `·</span>` and `<b>` in running text lost the
// space the words needed ("⏎ done ·⇧⏎ add another", bb9ee0a's formatting). In text, the space is written so Vue keeps it,
// `{{ ' ' }}`, or the two siblings touch (`</button\n><button`), which says that nothing goes between them.

interface Lost {
  line: number;
  between: string;
}

interface TemplateNode {
  type: number;
  tag?: string;
  content?: unknown;
  children?: TemplateNode[];
  loc: { start: { offset: number }; end: { offset: number } };
}

const ELEMENT = 1;
const TEXT = 2;
const COMMENT = 3;
const INTERPOLATION = 5;

/**
 * The places in a `.vue` file's template where Vue drops whitespace that HTML would show: between two sibling elements
 * (components and `<template>`s included) whose parent holds text or an interpolation, so a reader sees words run together.
 * A `<template>`'s children are its parent's when drawn, so a template in text is text too.
 */
function lostSpaces(source: string): Lost[] {
  const template = parse(source).descriptor.template;
  if (!template?.ast) return [];
  const found: Lost[] = [];
  const walk = (node: TemplateNode, inText: boolean): void => {
    const kids = (node.children ?? []).filter((c) => c.type !== COMMENT);
    const text =
      kids.some((c) => (c.type === TEXT && String(c.content).trim() !== '') || c.type === INTERPOLATION) ||
      (node.tag === 'template' && inText);
    kids.forEach((a, i) => {
      const b = kids[i + 1];
      if (!text || a.type !== ELEMENT || b?.type !== ELEMENT) return;
      const gap = source.slice(a.loc.end.offset, b.loc.start.offset).replace(/<!--[\s\S]*?-->/g, '');
      if (gap !== '' && gap.trim() === '')
        found.push({ line: source.slice(0, a.loc.end.offset).split('\n').length, between: `<${a.tag}> <${b.tag}>` });
    });
    for (const c of node.children ?? []) walk(c, text);
  };
  walk(template.ast as unknown as TemplateNode, false);
  return found;
}

const sfc = (template: string) => `<template>\n${template}\n</template>\n`;

describe('whitespace Vue drops from a template', () => {
  it('no template loses a space between two elements in text', () => {
    const files = readSources(REPO_ROOT, ['packages/ui/src/**/*.vue', 'apps/app/src/**/*.vue']);
    expect(files.length).toBeGreaterThan(100); // the scan read the components and the stories
    const lost = files.flatMap((f) => lostSpaces(f.content).map((l) => `${f.path}:${l.line} ${l.between}`));
    expect(lost).toEqual([]);
  });

  it('catches a line break between two elements in text, and a comment between them', () => {
    expect(lostSpaces(sfc('<span><b>⏎</b> done <span>·</span>\n  <b>⇧⏎</b> add another</span>'))).toEqual([
      { line: 2, between: '<span> <b>' },
    ]);
    expect(lostSpaces(sfc('<p>Read <b>this</b> <!-- why --> <i>now</i></p>'))).toEqual([
      { line: 2, between: '<b> <i>' },
    ]);
    // a component, and a <template> in text, are elements as Vue sees them
    expect(lostSpaces(sfc('<p>{{ a }} <CommandButton />\n<kbd>K</kbd></p>'))).toHaveLength(1);
    expect(lostSpaces(sfc('<p>Text <template v-if="x"><b>a</b>\n<i>b</i></template></p>'))).toHaveLength(1);
  });

  it('lets through the spaces Vue keeps, siblings that touch, and elements with no text beside them', () => {
    const kept = [
      "<span><b>⏎</b> done <span>·</span>{{ ' '\n  }}<b>⇧⏎</b> add another</span>", // the space written out
      '<p><b>a</b> <i>b</i></p>', // a space on one line: Vue keeps it
      '<p>{{ a }}\n<b>b</b></p>', // beside an interpolation or text, a line break is a space
      '<span>{{ n }}<button>x</button\n><button>y</button></span>', // nothing between them, as the source says
      '<div>\n  <button>Cancel</button>\n  <button>Save</button>\n</div>', // layout: no text, so no words run together
    ];
    for (const t of kept) expect(lostSpaces(sfc(t)), t).toEqual([]);
  });
});
