// What a module imports, read from its code with comments blanked (`codeOf`), so a commented-out import imports nothing.
import { codeOf } from './comments.ts';

/** One import of a module: its specifier as written, whether it brings types alone, and whether it is `import(…)`. */
export interface Import {
  spec: string;
  typesOnly: boolean;
  dynamic: boolean;
}

/** `import [type] <clause> from '…'`, `export [type] <clause> from '…'`, `import '…'` and `import('…')`. */
const IMPORT =
  /\b(?:(import|export)\s+(type\s+)?([^'"`;]*?)\s*\bfrom\s*(['"])([^'"]+)\4|import\s*(['"])([^'"]+)\6|import\(\s*(['"`])([^'"`]+)\8\s*\))/g;

/** Whether a clause names types alone: every name in `{ … }` a `type`, with no default or namespace beside it. */
function clauseTypesOnly(clause: string): boolean {
  const named = /^\{([^}]*)\}$/.exec(clause.trim())?.[1];
  const names =
    named
      ?.split(',')
      .map((n) => n.trim())
      .filter(Boolean) ?? [];
  return names.length > 0 && names.every((n) => n.startsWith('type '));
}

/**
 * Every import of the file at `path` (a module, or a component's `<script>`), in the order written: static ones,
 * re-exports, side-effect ones and dynamic ones. A string that only looks like an import (a test's fixture) is read too.
 */
export function importsOf(path: string, text: string): Import[] {
  return [...codeOf(path, text).matchAll(IMPORT)].map((m) => {
    if (m[5] !== undefined)
      return { spec: m[5], typesOnly: m[2] !== undefined || clauseTypesOnly(m[3] ?? ''), dynamic: false };
    if (m[7] !== undefined) return { spec: m[7], typesOnly: false, dynamic: false };
    return { spec: m[9] as string, typesOnly: false, dynamic: true };
  });
}
