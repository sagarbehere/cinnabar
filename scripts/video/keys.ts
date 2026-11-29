/**
 * The keys the video presses: as the app writes them (`Mod+K`, core's `formatKeys` on a Mac for the badge) and as
 * Playwright presses them.
 */
import { formatKeys } from '../../packages/core/src/commands/registry';

/** Keys whose Mac glyph alone a viewer may not read: the badge adds the key's name. */
const NAMED: Readonly<Record<string, string>> = { Enter: 'Enter', Backspace: 'Delete' };

/** The badge for a press, in the Mac's glyphs as the app shows them (`⇧N`, `⌘K`), a lone named key with its name (`⏎ Enter`). */
export function badgeLabel(keys: string): string {
  const glyphs = formatKeys(keys, 'mac');
  const name = NAMED[keys];
  return name ? `${glyphs} ${name}` : glyphs;
}

/** The keys as Playwright presses them on a Mac: `Mod` is Meta, and a lone letter is lower case (an upper one would press Shift). */
export function playwrightKeys(keys: string): string {
  return keys
    .split(/\+(?!$)/)
    .map((k, i, all) => (k === 'Mod' ? 'Meta' : i === all.length - 1 && /^[A-Z]$/.test(k) ? k.toLowerCase() : k))
    .join('+');
}
