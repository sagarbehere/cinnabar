// ADR 048, decisions 1 and 2: the code around a changed line that the coverage map has no coverage
// for (a line of a multi-line string, a closing brace, an argument on its own line). The old file's
// syntax tree finds the smallest statement or expression around it that has covered lines.
import ts from 'typescript';

export type Around =
  /** Lines from…to (inclusive) of the old file: the tests that ran any of them are affected. */
  | { kind: 'lines'; from: number; to: number }
  /** The whole file: the tests that ran any of it. */
  | { kind: 'file' }
  /** Inside a type: only the compiler reads it, so nothing that runs changed. */
  | { kind: 'type' }
  /** New top-level declarations that run nothing when loaded: reached only through code that uses them. */
  | { kind: 'declaration' };

/** A changed old line, or an insertion after an old line (0: at the top) with its inserted text. */
export type ChangeAt = { line: number } | { after: number; added: readonly string[] };

const isTypeOnly = (n: ts.Node): boolean =>
  ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isTypeParameterDeclaration(n) ||
  (ts.isTypeNode(n) && !ts.isExpressionWithTypeArguments(n)) ||
  (ts.isImportDeclaration(n) && !!n.importClause?.isTypeOnly) || (ts.isExportDeclaration(n) && n.isTypeOnly) ||
  ((ts.isImportSpecifier(n) || ts.isExportSpecifier(n)) && n.isTypeOnly);

/** The last file parsed: a hunk asks about several lines of the same file (review F8). */
let last: { name: string; text: string; sf: ts.SourceFile } | null = null;
function parse(file: { name: string; text: string }): ts.SourceFile {
  if (last?.name !== file.name || last.text !== file.text) {
    const kind = file.name.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    last = { ...file, sf: ts.createSourceFile(file.name, file.text, ts.ScriptTarget.Latest, true, kind) };
  }
  return last.sf;
}

/**
 * The lines that hold code: any line a token touches, so every line of a multi-line string counts,
 * and blank lines and comments don't (review of 2026-10-02: a regex took `* 2` in a string for a comment).
 */
export function codeLines(file: { name: string; text: string }): Set<number> {
  const sf = parse(file);
  const lines = new Set<number>();
  const isDoc = (n: ts.Node) => n.kind >= ts.SyntaxKind.FirstJSDocNode && n.kind <= ts.SyntaxKind.LastJSDocNode;
  const visit = (n: ts.Node): void => {
    if (isDoc(n)) return; // a doc comment is a comment
    const children = n.getChildren(sf);
    if (children.length > 0) return children.forEach(visit);
    if (n.kind === ts.SyntaxKind.EndOfFileToken || n.getEnd() <= n.getStart(sf)) return;
    const from = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const to = sf.getLineAndCharacterOfPosition(n.getEnd() - 1).line + 1;
    for (let l = from; l <= to; l++) lines.add(l);
  };
  visit(sf);
  return lines;
}

/**
 * The nodes from the file down to the smallest one containing start…end. An insertion (`between`)
 * must fall strictly inside: one at a node's edge isn't in it.
 */
function pathTo(sf: ts.SourceFile, start: number, end: number, between: boolean): ts.Node[] {
  const path: ts.Node[] = [sf];
  const contains = (c: ts.Node) => (between ? c.getStart(sf) < start && end < c.getEnd() : c.getStart(sf) <= start && end <= c.getEnd());
  for (;;) {
    const node = path[path.length - 1] as ts.Node;
    const child = node.getChildren(sf).find((c) => c.getEnd() > c.getStart(sf) && contains(c));
    if (!child) return path;
    path.push(child);
  }
}

/** A value whose evaluation runs nothing: a function, or a literal. */
const isInert = (e: ts.Expression | undefined): boolean =>
  !e || ts.isArrowFunction(e) || ts.isFunctionExpression(e) || ts.isLiteralExpression(e) ||
  e.kind === ts.SyntaxKind.TrueKeyword || e.kind === ts.SyntaxKind.FalseKeyword || e.kind === ts.SyntaxKind.NullKeyword ||
  ((ts.isAsExpression(e) || ts.isSatisfiesExpression(e)) && isInert(e.expression));

/** A top-level statement that runs nothing when its module loads. */
const isDeclarationOnly = (s: ts.Statement): boolean =>
  ts.isFunctionDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEmptyStatement(s) ||
  (ts.isImportDeclaration(s) && !!s.importClause?.isTypeOnly) || (ts.isExportDeclaration(s) && s.isTypeOnly) ||
  (ts.isVariableStatement(s) && s.declarationList.declarations.every((d) => isInert(d.initializer)));

/**
 * The code around a change in `file` (its text at the map's commit). `hasCode(line)` says whether
 * the map recorded generated code on a line. An insertion's text is judged when it lands between
 * top-level statements.
 */
export function codeAround(file: { name: string; text: string }, at: ChangeAt, hasCode: (line: number) => boolean): Around {
  const { text } = file;
  const kind = file.name.endsWith('.js') ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = parse(file);
  const starts = sf.getLineStarts();
  const lineStart = (l: number) => starts[Math.min(Math.max(l, 1), starts.length) - 1] as number;
  const lineEnd = (l: number) => (l < starts.length ? (starts[l] as number) - 1 : text.length);
  const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;

  let start: number;
  let end: number;
  if ('line' in at) {
    const raw = text.slice(lineStart(at.line), lineEnd(at.line));
    start = lineStart(at.line) + (raw.length - raw.trimStart().length);
    end = Math.max(start, lineStart(at.line) + raw.trimEnd().length);
  } else {
    start = at.after === 0 ? 0 : lineEnd(at.after);
    end = at.after >= starts.length ? text.length : lineStart(at.after + 1);
  }
  const path = pathTo(sf, start, end, 'after' in at);
  if (path.some(isTypeOnly)) return { kind: 'type' };
  // The file and its list of top-level statements are the whole file, not "the code around".
  const top = path[1]?.kind === ts.SyntaxKind.SyntaxList ? 2 : 1;
  for (let i = path.length - 1; i >= top; i--) {
    const node = path[i] as ts.Node;
    const from = lineOf(node.getStart(sf));
    const to = lineOf(Math.max(node.getStart(sf), node.getEnd() - 1));
    for (let l = from; l <= to; l++) if (hasCode(l)) return { kind: 'lines', from, to };
  }
  if ('after' in at && path.length <= top) {
    const inserted = ts.createSourceFile('inserted.ts', at.added.join('\n'), ts.ScriptTarget.Latest, true, kind);
    if (inserted.statements.every(isDeclarationOnly)) return { kind: 'declaration' };
  }
  return { kind: 'file' };
}
