import { describe, expect, it } from 'vitest';
import { BUNDLE_ID } from './app-info';
import { createDefaultRegistry } from './commands/defaults';
import { MAC_REMOVAL_STEPS } from './removing-help';

describe('Help → Removing from this Mac (ADR 211, D171)', () => {
  it('[UI-112] every command it names in quotes is named by its title in the registry', () => {
    const titles = new Set(
      createDefaultRegistry()
        .all()
        .map((c) => c.title),
    );
    const named = MAC_REMOVAL_STEPS.flatMap((s) => [...s.text.matchAll(/“([^”]+)”/g)].map((m) => m[1]));
    expect(named).toEqual(['Export all data (JSON)', 'Erase this device’s data…']);
    expect(named.filter((t) => !titles.has(t ?? ''))).toEqual([]);
  });

  it('[UI-112] the folders and the Keychain item are the app’s own bundle id’s, the shell’s mark’s folder among them', () => {
    expect(MAC_REMOVAL_STEPS.flatMap((s) => s.paths ?? [])).toEqual([
      `~/Library/WebKit/${BUNDLE_ID}`,
      `~/Library/Caches/${BUNDLE_ID}`,
      `~/Library/Application Support/${BUNDLE_ID}`,
    ]);
    expect(MAC_REMOVAL_STEPS.at(-1)?.text).toContain(`\`${BUNDLE_ID}\``);
  });
});
