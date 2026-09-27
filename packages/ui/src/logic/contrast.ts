// WCAG 2 contrast ratio between two sRGB hex colors ([UI-33]).
const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Reads the custom properties of `:root` and `[data-theme='dark']` from tokens.css. */
export function readThemes(css: string): { light: Record<string, string>; dark: Record<string, string> } {
  const block = (selector: RegExp) => {
    const m = selector.exec(css);
    const vars: Record<string, string> = {};
    for (const [, name, value] of (m?.[1] ?? '').matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[name as string] = (value as string).trim();
    return vars;
  };
  const light = block(/:root\s*\{([^}]*)\}/);
  return { light, dark: { ...light, ...block(/\[data-theme='dark'\]\s*\{([^}]*)\}/) } };
}
