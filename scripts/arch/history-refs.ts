/**
 * ADR 215 decision 4, as amended: a comment or a test title explains the code, not the history that produced it. It names
 * no review finding, commit hash, or backlog, question or delegation number; those live in git, the ADRs and the backlog.
 * Spec ids (`[UI-17]`) and ADRs stay: they are a reader's links from the code to its rule.
 *
 * Self-contained (no imports), so `eslint.arch.config.js` loads it as it is.
 */

/* eslint-disable cinnabar/history-reference -- the rule's own examples of what it refuses */

/**
 * What names history, each a whole word: a review finding (`R-321`, "review F2" or "Review F2", "review note N1"), a backlog item
 * (`B-85`), an open question (`OQ-07`, `Q60`, `Q-N`), a delegated decision (`D92`), and a commit hash (7 to 40 hex
 * characters holding both a digit and a letter, not after `#`, so a colour such as `#c0392b` isn't one).
 */
const HISTORY_REFERENCE =
  /\b(?:R|B|OQ)-\d+\b|\bD\d{1,3}\b|\bQ(?:\d{1,3}|-[A-Z])\b|\b[Rr]eview (?:note )?[FN]\d+\b|(?<![#\w])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g;

/** Each history reference in `text`, in order. */
export const historyReferences = (text: string): string[] => [...text.matchAll(HISTORY_REFERENCE)].map((m) => m[0]);

/** The test functions whose first argument is a title: `it`, `test`, `describe`, and their forms (`it.each(…)`, `describe.skip`). */
const TEST_FUNCTIONS = new Set(['it', 'test', 'describe', 'suite', 'bench']);

interface Node {
  type: string;
  name?: string;
  object?: Node;
  callee?: Node;
  arguments?: Node[];
  value?: unknown;
  quasis?: { value: { cooked: string | null } }[];
}

/** The name a call's callee starts from: `it` in `it`, `it.each([…])`, `describe.skip`. */
function rootName(callee: Node | undefined): string | undefined {
  let n = callee;
  while (n && n.type !== 'Identifier')
    n = n.type === 'MemberExpression' ? n.object : n.type === 'CallExpression' ? n.callee : undefined;
  return n?.name;
}

/** A title's text: a string, or a template's fixed parts. */
function titleText(arg: Node | undefined): string | null {
  if (arg?.type === 'Literal' && typeof arg.value === 'string') return arg.value;
  if (arg?.type === 'TemplateLiteral') return (arg.quasis ?? []).map((q) => q.value.cooked ?? '').join(' ');
  return null;
}

/**
 * The ESLint rule (`cinnabar/history-reference`): every comment and every test title is read for history references,
 * each one reported. Template comments in `.vue` files are not read.
 */
export const historyReferenceRule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A comment or test title explains the code, not its history (ADR 215).' },
    messages: {
      history:
        '“{{ref}}” names history. Say what the code does and why; a spec id or an ADR may stay (ADR 215, docs/architecture.md).',
    },
    schema: [],
  },
  create(context: {
    sourceCode: { getAllComments: () => { value: string; loc: unknown }[] };
    report: (r: { loc?: unknown; node?: unknown; messageId: string; data: { ref: string } }) => void;
  }) {
    return {
      Program() {
        for (const c of context.sourceCode.getAllComments())
          for (const ref of historyReferences(c.value))
            context.report({ loc: c.loc, messageId: 'history', data: { ref } });
      },
      CallExpression(node: Node) {
        if (!TEST_FUNCTIONS.has(rootName(node.callee) ?? '')) return;
        const title = titleText(node.arguments?.[0]);
        if (title === null) return;
        for (const ref of historyReferences(title))
          context.report({ node: node.arguments?.[0], messageId: 'history', data: { ref } });
      },
    };
  },
};
