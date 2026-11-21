import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// [UI-108] The notification plugin's permissions granted are exactly those the scheduler and the click use (D147,
// R-463): each plugin function `tauri-notifier.ts` imports, read in the plugin's own JS for the commands it invokes
// (a listener registers through `register_listener`), against `capabilities/notifications.json`. A function added to
// the notifier without its permission fails in the built app alone, which no automated test runs.
const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const PLUGIN = '@choochmeque/tauri-plugin-notifications-api';

/** The plugin functions the notifier imports, by name. */
function importedFunctions(): string[] {
  const source = read('apps/app/src/tauri-notifier.ts');
  const names = new RegExp(`import \\{([^}]+)\\} from '${PLUGIN}'`).exec(source)?.[1];
  if (names === undefined) throw new Error(`tauri-notifier.ts imports nothing from ${PLUGIN}`);
  return names
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name && !name.startsWith('type '));
}

/** The permissions a function needs: one per command its body invokes, and a listener's registration. */
function permissionsOf(name: string, pluginJs: string): string[] {
  const start = pluginJs.indexOf(`async function ${name}(`);
  if (start < 0) return []; // a class or a value (`Schedule`), not a command
  const body = pluginJs.slice(start, pluginJs.indexOf('\n}', start));
  const commands = [...body.matchAll(/plugin:notifications\|(\w+)/g)].map((m) => m[1] ?? '');
  if (body.includes('addPluginListener')) commands.push('register_listener'); // `addPluginListener(` in ESM, `(0, core.addPluginListener)(` in CJS
  return commands.map((command) => `notifications:allow-${command.replaceAll('_', '-')}`);
}

describe('[UI-108] the notification plugin’s permissions (D147, R-463)', () => {
  it('[UI-108] the capability grants exactly what the notifier’s plugin functions invoke', () => {
    const require = createRequire(new URL('apps/app/package.json', root));
    const pluginJs = readFileSync(require.resolve(PLUGIN), 'utf8');
    const needed = new Set(importedFunctions().flatMap((name) => permissionsOf(name, pluginJs)));
    const capability = JSON.parse(read('apps/app/src-tauri/capabilities/notifications.json')) as {
      permissions: string[];
    };
    expect([...new Set(capability.permissions)].sort()).toEqual([...needed].sort());
    expect(needed).toContain('notifications:allow-get-pending'); // the list of what the OS holds, earlier runs' too (rc.17, B-157)
    expect(needed).not.toContain('notifications:allow-cancel-all'); // nothing withdraws all at a start since rc.17 (R-439, R-482)
  });
});
