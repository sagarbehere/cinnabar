// Reading packages/ui/tokens.css: the design tests check it, and the web build's manifest and theme colour come from it
// (`scripts/lib/web-manifest.ts`, ADR 147 decision 7), so no colour is written twice.

/** Reads the custom properties of `:root` and `[data-theme='dark']` from tokens.css. */
export function readThemes(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const block = (selector: RegExp) => {
    const m = selector.exec(css);
    const vars: Record<string, string> = {};
    for (const [, name, value] of (m?.[1] ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g))
      vars[name as string] = (value as string).trim();
    return vars;
  };
  const light = block(/:root\s*\{([^}]*)\}/);
  return { light, dark: { ...light, ...block(/\[data-theme='dark'\]\s*\{([^}]*)\}/) } };
}

/** One token's value from a theme `readThemes` read; a name tokens.css doesn't declare is a mistake in the caller. */
export function token(theme: Record<string, string>, name: string): string {
  const value = theme[name];
  if (value === undefined) throw new Error(`tokens.css declares no --${name}`);
  return value;
}
