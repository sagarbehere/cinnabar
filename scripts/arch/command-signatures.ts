// The ownership signatures over commands and their keys (ADR 046, ADR 064, ADR 101, ADR 102): behaviour keyed by a
// command's id, a key handled or written out by hand, a command run by a wrapper, work queued by hand (ADR 053).
// `signatures.ts` lists these with its own.
import { STORIES } from '../lib/paths';
import { COMPONENTS, PRODUCT, type Signature } from './scopes';

/** The first part of every command id (a test checks it against the registry, so a new area is covered). */
export const COMMAND_AREAS = [
  'task',
  'view',
  'trash',
  'help',
  'edit',
  'selection',
  'settings',
  'palette',
  'detail',
  'pane',
  'tag',
  'tree',
  'data',
  'property',
  'group',
  'sync',
  'app',
];

/** The first part of a command id, as a regex group (`(?:task|view|…)\.`). */
const COMMAND_ID = `(?:${COMMAND_AREAS.join('|')})\\.`;

/**
 * `command-id-list`: a list of command ids or one id compared (behaviour keyed by a command's id). A list written as
 * `offeredOf(available, [...])`'s order is a surface's commands to show, filtered by the registry's availability
 * (B-36): let through (`notOfferedOf`).
 */
const COMMAND_ID_LIST = new RegExp(
  [
    `(?:new Set\\(\\[|\\.includes\\(|\\[)\\s*'${COMMAND_ID}[\\w.]+'(?:\\s+as\\s+const)?\\s*,\\s*'${COMMAND_ID}`,
    `[!=]==?\\s*(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\1`,
    `(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\2\\s*[!=]==?`,
    // R-134: a list of one id, or one written `as const` (`['view.restoreTask' as const]`); not an index (`CommandArgs['task.x']`).
    `(?<![\\w)\\]])\\[\\s*(['"])${COMMAND_ID}[A-Za-z][\\w.]*\\3(?:\\s+as\\s+const)?\\s*\\]`,
  ].join('|'),
);

/**
 * Whether a `command-id-list` match is a hit: what the line holds once the list literals in the `order` of each
 * `offeredOf(available, order)` call are taken out (B-36). Only those lists are let through, and only when `available`
 * is the registry's answer (`ids`, `d.commandsOn(d.now())`), holding no list and no quoted id: the rest of the line, the
 * rest of the order included (an id compared to pick a list), is checked as any line is.
 */
function notOfferedOf(lines: readonly string[], i: number): boolean {
  return COMMAND_ID_LIST.test(withoutOfferedOrders(offeredOfCallAround(lines, i) ?? (lines[i] as string)));
}

/**
 * The `offeredOf(…)` call line `i` is an argument of, read as one line, when the formatter broke it over lines (Prettier's
 * form: the line ends `offeredOf(`, an argument a line, then `)` at that line's indent); null when line `i` is none.
 * Only the call itself is joined: what comes before it on its first line, or after its `)`, is checked on its own line.
 */
function offeredOfCallAround(lines: readonly string[], i: number): string | null {
  const indent = (l: string) => /^\s*/.exec(l)?.[0].length ?? 0;
  for (let start = i - 1; start >= Math.max(0, i - MAX_CALL_LINES); start--) {
    const open = /\bofferedOf\($/.exec((lines[start] as string).trimEnd());
    if (!open) continue;
    const end = lines.findIndex(
      (l, k) => k > start && /^\s*\)/.test(l) && indent(l) === indent(lines[start] as string),
    );
    if (end < i || end - start > MAX_CALL_LINES) return null;
    return [open[0], ...lines.slice(start + 1, end).map((l) => l.trim()), ')'].join(' ');
  }
  return null;
}

/** How many lines a broken `offeredOf(…)` call may span: its two arguments, each wrapped once at most. */
const MAX_CALL_LINES = 6;

/** `line` with the list literals of each `offeredOf(available, order)` call's `order` emptied, when `available` holds no list or quoted text. */
function withoutOfferedOrders(line: string): string {
  const call = /\bofferedOf\(/g;
  let out = '';
  let from = 0;
  for (let m = call.exec(line); m; m = call.exec(line)) {
    const args = callArguments(line, m.index + m[0].length);
    if (!args || /['"`[]/.test(args.first)) continue; // `available` holds no list and no id: the registry's answer
    out += line.slice(from, args.orderStart) + line.slice(args.orderStart, args.end).replace(/\[[^[\]]*\]/g, '[]');
    from = args.end;
    call.lastIndex = args.end;
  }
  return out + line.slice(from);
}

/** The call's first argument and where its second starts and the call ends, from just after its `(`; null when it doesn't close on the line. */
function callArguments(line: string, start: number): { first: string; orderStart: number; end: number } | null {
  let depth = 0;
  let comma = -1;
  let quote: string | null = null;
  for (let k = start; k < line.length; k++) {
    const ch = line[k] as string;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) {
      if (depth === 0) return comma < 0 ? null : { first: line.slice(start, comma), orderStart: comma + 1, end: k };
      depth--;
    } else if (ch === ',' && depth === 0 && comma < 0) comma = k;
  }
  return null;
}

export const COMMAND_SIGNATURES: Signature[] = [
  // R-481: "at most one of these waiting": a flag set to true, then a job posted on the next two lines (both copies' form).
  {
    id: 'hand-made-one-waiting',
    pattern: /^\s*[A-Za-z_$][\w$]*\s*=\s*true\s*;?\s*$/,
    context: (lines, i) => lines.slice(i + 1, i + 3).some((l) => /\bpost\(/.test(l)),
    scope: PRODUCT,
    allowed: ['apps/app/src/runner.ts'],
    owner: 'oneWaiting() in apps/app/src/runner.ts (R-481)',
  },
  // ADR 053: one serial queue. A promise chain reassigned to itself (`queue = queue.then(…)`) is a second one.
  {
    id: 'hand-made-queue',
    pattern: /(?<![\w$.])([A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*=\s*\1\.then\(/,
    scope: PRODUCT,
    allowed: ['apps/app/src/runner.ts'],
    owner: 'enqueue() in apps/app/src/runner.ts (ADR 053)',
  },
  {
    // A list of ids, or (ADR 134) one id compared (`id === 'task.delete'`, either side): behaviour keyed by a command's id.
    id: 'command-id-list',
    pattern: COMMAND_ID_LIST,
    context: notOfferedOf,
    // Product code but the registry's own folder (packages/core/src/commands/), where a command's metadata is defined.
    scope: [
      'apps/*/src/**/*.{ts,vue}',
      'packages/!(core)/src/**/*.{ts,vue}',
      'packages/core/src/*.ts',
      'packages/core/src/!(commands)/**/*.ts',
    ],
    allowed: [],
    owner:
      "the command's own metadata (screen, lingers) in packages/core/src/commands/defaults.ts (ADR 064); a surface's commands to show: offeredOf (B-36)",
  },
  {
    // ADR 101: a command's key read by its id beside a click that may run another; `useKeyHint` takes only `keys:…` (its type).
    id: 'hint-with-command',
    pattern: new RegExp(`\\bkeyOf\\(\\s*['"](?:${COMMAND_AREAS.join('|')})\\.`),
    scope: PRODUCT,
    allowed: ['packages/ui/src/components/CommandButton.vue'],
    owner: 'CommandButton.vue: the tooltip and the click from one command id (ADR 101)',
  },
  {
    // R-67: a written-out key is decoded by keyOfFor alone; whether a command destroys, by the registry alone.
    id: 'key-or-danger-by-hand',
    pattern: /startsWith\(\s*['"]keys:['"]\s*\)|\?\.danger\s*===\s*true/,
    scope: PRODUCT,
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/core/src/commands/registry.ts'],
    owner:
      'keyOfFor in packages/ui/src/logic/key-hints.ts; registry.dangerOf in packages/core/src/commands/registry.ts',
  },
  {
    id: 'literal-key-glyph',
    pattern: /[⌘⇧⌥⏎⌫⎋]/,
    scope: [...COMPONENTS, ...STORIES],
    includeTests: true,
    allowed: [],
    owner: 'formatKeys / the key-hint helper, from the command registry',
  },
  {
    // ADR 102: a key handled outside the scope stack, with its own stopPropagation contract; App.vue holds the one listener.
    id: 'key-handler',
    pattern:
      /@key(?:down|press)\b|v-on:key(?:down|press)\b|addEventListener\(\s*['"]key(?:down|press)['"]|\bonKeyStroke\(|\buseEventListener\([^;]*['"]key(?:down|press)['"]|\.onkey(?:down|press)\s*=|\bonKey(?:down|press)\s*:/,
    scope: PRODUCT,
    allowed: ['apps/app/src/App.vue'],
    owner: 'a scope: useKeymap / useFieldKeys / useEnterKey in packages/ui/src/logic/keymap.ts (ADR 102)',
  },
  {
    // ADR 165 (review F1 of 5ba686f): a key shown by formatting one written out (a literal, or the `ESCAPE`/`ENTER` constants)
    // instead of the key a keymap or a command declares. Forms: `formatKeys('Escape', …)`, `formatKeys(ESCAPE, …)`.
    id: 'key-written-out',
    pattern: /\bformatKeys\(\s*(?:['"`]|ESCAPE\b|ENTER\b)/,
    scope: ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: [],
    owner:
      'the declared key: `keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`)` in the app, or useKeyText(KEYMAP.entry) in ui (packages/core/src/commands/keymaps.ts)',
  },
  {
    // R-281: a key formatted beside the one formatter (`keyOfFor`, gated by [UI-86]'s glyphs; Help's `helpKeysFor`, by design not):
    // a second formatter shows a key after a touch. Form: any call of core's `formatKeys` in ui or the app.
    id: 'format-keys-outside-owner',
    pattern: /\bformatKeys\(/,
    scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts'],
    owner:
      "the store's `keyOf` / `KEY_OF` (`keyOf(`keys:${DRAG_KEYS.cancel.keys[0]}`)`), or `useKeyText` in ui (packages/ui/src/logic/key-hints.ts)",
  },
  {
    // ADR 165 (R-132): a key shown in the registry's notation, for keys data declares and binds itself: a question's choice
    // letter; every other hint names its declared key (`useKeyHint`, `useKeyText` take a `ScopedKey`). [UI-86] It gives nothing
    // after a touch, so Help's pages take `useHelpKeys` (signature `help-keys`).
    id: 'key-notation',
    pattern: /\buseKeyNotation\b/,
    scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/ui/src/components/ConfirmDialog.vue'],
    owner:
      'useKeyHint / useKeyText with the declared key (`VIEW_EDITOR_KEYS.save`) from packages/core/src/commands/keymaps.ts',
  },
  {
    // [UI-86] D78 (review F1 of 274add6): keys shown whatever the input, for Help's pages alone (help content's `{keys:…}`);
    // anywhere else a key would stay after a touch.
    id: 'help-keys',
    pattern: /\buseHelpKeys\b/,
    scope: ['packages/ui/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}'],
    allowed: ['packages/ui/src/logic/key-hints.ts', 'packages/ui/src/components/HelpText.vue'],
    owner: 'useKeyText / useKeyHint, which follow the glyphs (packages/ui/src/logic/key-hints.ts)',
  },
  {
    // ADR 164 (R-148): a store action that only runs a command; its control runs the command itself (`CommandButton`, `CommandSwitch`,
    // `useCommand().run`). The forms: `name: (…) => d.run(…)`, `d.runControl(…)`, `void d.run(…)`, and `d.runThen(…, {})` with no handler
    // (a `runThen` whose handler puts an error under a field is that field's action). Not seen: a block body that only awaits a run.
    // And in a component of the app, a handler that runs a command it names (`@x="… store.run('…'`); a menu or the palette handing
    // over a chosen id (`(id) => store.run(id)`) isn't one. Not seen: a command chosen by a conditional (`store.run(x ? 'a' : 'b')`)
    // or a handler written over several lines. And a `const` arrow that only runs a command it names (`const save = (…) => run('task.rename', …)`,
    // R-213); one handing over an id it was given (`const again = (id) => run(id, …)`) isn't one.
    id: 'command-wrapper-action',
    pattern:
      /^\s*[\w$]+:\s*(?:async\s+)?\([^)]*\)\s*=>\s*(?:void\s+)?d\.(?:run(?:Control)?\(|runThen\([^;]*,\s*\{\s*\}\s*\))|@[\w-]+="[^"]*\bstore!?\.run\('|^\s*(?:const|let)\s+[\w$]+\s*=\s*(?:async\s+)?\([^)]*\)\s*(?::\s*[^=]+)?=>\s*(?:void\s+)?(?:d\.)?(?:run(?:Control)?\('|runThen\('[^;]*,\s*\{\s*\}\s*\))/,
    scope: ['apps/*/src/state/**/*.ts', 'apps/*/src/**/*.vue'],
    allowed: [],
    owner: 'the control runs its command: CommandButton, CommandSwitch, or useCommand().run with its value (ADR 164)',
  },
];
