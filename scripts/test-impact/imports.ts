// ADR 058: the files an end-to-end spec loads in Node (its helpers, and the product code they run
// there), which the coverage map can't see: it records only what ran in the browser. Pure: the caller
// reads the files and the workspace packages' exports (see gather.ts).
import { posix } from 'node:path';
import ts from 'typescript';

/** `@cinnabar/core/seed` → `packages/core/src/seed/index.ts`: each workspace package's `exports`, repo-relative. */
export type PackageExports = Record<string, string>;

/** Whether an import or export declaration loads its module when run (a type-only one is erased). */
function loadsModule(n: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(n)) {
    if (n.isTypeOnly) return false;
    const named = n.exportClause && ts.isNamedExports(n.exportClause) ? n.exportClause.elements : null;
    return !named || named.length === 0 || named.some((e) => !e.isTypeOnly);
  }
  const clause = n.importClause;
  if (!clause) return true; // `import './x'`: run for its effects
  if (clause.isTypeOnly) return false;
  if (clause.name) return true;
  const bindings = clause.namedBindings;
  if (!bindings || ts.isNamespaceImport(bindings)) return true;
  // `import { type A } from './x'` is erased whole; one value name keeps it.
  return bindings.elements.length === 0 || bindings.elements.some((e) => !e.isTypeOnly);
}

/**
 * The module names a file loads when it runs: static imports and re-exports that aren't type-only,
 * and dynamic imports. A load it can't name (a dynamic import of a computed name, a `require`)
 * throws, so a file can't drop out of a closure silently (review F1).
 */
export function runtimeImports(file: { name: string; text: string }): string[] {
  const sf = ts.createSourceFile(file.name, file.text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const out: string[] = [];
  const unknownLoad = (n: ts.Node) => {
    const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
    return new Error(`${file.name}:${line + 1}: a load whose module isn't a literal name; the test chooser can't follow it`);
  };
  const visit = (n: ts.Node): void => {
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
      if (loadsModule(n)) out.push(n.moduleSpecifier.text);
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [arg] = n.arguments;
      if (!arg || !ts.isStringLiteralLike(arg)) throw unknownLoad(n);
      out.push(arg.text);
    } else if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'require') {
      throw unknownLoad(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/**
 * The repo file a module name refers to, or null for a dependency outside the repo (those are
 * `package.json` and the lock file, shared ground). `exists` says whether a repo path is a file.
 */
export function resolveImport(from: string, name: string, o: { exports: PackageExports; exists: (path: string) => boolean }): string | null {
  if (name.startsWith('@cinnabar/')) {
    const target = o.exports[name];
    if (!target) throw new Error(`${from}: ${name} isn't an export of a workspace package`);
    return target;
  }
  if (!name.startsWith('.')) return null;
  const base = posix.normalize(posix.join(posix.dirname(from), name));
  const candidates = [base, `${base}.ts`, `${base}.js`, `${base}/index.ts`, base.replace(/\.js$/, '.ts')];
  const found = candidates.find((c) => o.exists(c));
  if (!found) throw new Error(`${from}: can't find ${name}`);
  return found;
}

/**
 * Every repo file `entry` loads in Node, directly or through other files, `entry` itself left out.
 * Only `.ts` files are read for their imports; anything else (a `.vue` or `.css` file) ends the walk.
 */
export function nodeClosure(entry: string, o: { exports: PackageExports; exists: (path: string) => boolean; read: (path: string) => string }): string[] {
  const seen = new Set<string>([entry]);
  const todo = [entry];
  while (todo.length > 0) {
    const file = todo.pop() as string;
    if (!file.endsWith('.ts')) continue;
    for (const name of runtimeImports({ name: file, text: o.read(file) })) {
      const target = resolveImport(file, name, o);
      if (target && !seen.has(target)) {
        seen.add(target);
        todo.push(target);
      }
    }
  }
  seen.delete(entry);
  return [...seen].sort();
}
