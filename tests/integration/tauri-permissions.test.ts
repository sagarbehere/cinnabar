import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { isTestCode, readSources, REPO_ROOT } from '../../scripts/lib/paths';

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

// [UI-108] The core API the page imports (`@tauri-apps/api/<module>`) needs the core permissions of the commands each
// imported function invokes: `listen` for the wakes' end (ADR 208) needs `core:event:allow-listen`. They are granted
// today only through `core:default` (Tauri's default for each core plugin enables all its commands), so dropping it
// must name each one: this fails until it does. `invoke` of the app's own commands needs none.
const API = '@tauri-apps/api';

/** Each function the page imports from a core module, as `module.name`. */
function importedApi(): string[] {
  const sources = readSources(REPO_ROOT, ['apps/app/src/**/*.{ts,vue}']).filter((f) => !isTestCode(f.path));
  return sources.flatMap(({ content }) =>
    [...content.matchAll(new RegExp(`import \\{([^}]+)\\} from '${API}/(\\w+)'`, 'g'))].flatMap((m) =>
      (m[1] ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name && !name.startsWith('type '))
        .map((name) => `${m[2]}.${name}`),
    ),
  );
}

/** The core permissions a function of the API's own JS invokes (`plugin:<plugin>|<command>`). */
function corePermissionsOf(entry: string, require: NodeJS.Require): string[] {
  const [module, name] = entry.split('.') as [string, string];
  const js = readFileSync(require.resolve(`${API}/${module}`), 'utf8');
  const start = js.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${API}/${module} has no function ${name}`);
  const body = js.slice(start, js.indexOf('\n}', start));
  return [...body.matchAll(/plugin:(\w+)\|(\w+)/g)].map(
    (m) => `core:${m[1]}:allow-${(m[2] ?? '').replaceAll('_', '-')}`,
  );
}

describe('[UI-108] the core permissions the page uses', () => {
  it('[UI-108] each core command an imported API function invokes is granted, by name or by `core:default`', () => {
    const require = createRequire(new URL('apps/app/package.json', root));
    const imported = importedApi();
    const needed = new Set(imported.flatMap((entry) => corePermissionsOf(entry, require)));
    const granted = new Set(
      readdirSync(new URL('apps/app/src-tauri/capabilities/', root)).flatMap(
        (file) =>
          (JSON.parse(read(`apps/app/src-tauri/capabilities/${file}`)) as { permissions: string[] }).permissions,
      ),
    );
    const missing = [...needed].filter((p) => !granted.has(p) && !granted.has('core:default'));
    expect(missing).toEqual([]);
    expect(imported).toContain('event.listen'); // the derivation sees the wakes' listener
    expect(needed).toContain('core:event:allow-listen');
  });
});

// [UI-124] The deep-link plugin's permissions granted are exactly those the linker uses: each function `tauri-linker.ts`
// imports from the plugin, read in its own JS for the commands it invokes; its event is core's (`listen`), granted by
// `core:default` and held by the test above. Only on macOS and iOS, where the shell compiles the plugin in.
const LINK_PLUGIN = '@tauri-apps/plugin-deep-link';

describe('[UI-124] the deep-link plugin’s permissions', () => {
  it('[UI-124] the capability grants exactly what the linker’s plugin functions invoke, on macOS and iOS', () => {
    const require = createRequire(new URL('apps/app/package.json', root));
    const pluginJs = readFileSync(require.resolve(LINK_PLUGIN), 'utf8');
    const source = read('apps/app/src/tauri-linker.ts');
    const names = new RegExp(`import \\{([^}]+)\\} from '${LINK_PLUGIN}'`).exec(source)?.[1]?.split(',') ?? [];
    const needed = names.flatMap((raw) => {
      const name = raw.trim();
      const start = pluginJs.indexOf(`async function ${name}(`);
      const body = pluginJs.slice(start, pluginJs.indexOf('\n}', start));
      return [...body.matchAll(/plugin:deep-link\|(\w+)/g)].map(
        (m) => `deep-link:allow-${(m[1] ?? '').replaceAll('_', '-')}`,
      );
    });
    const capability = JSON.parse(read('apps/app/src-tauri/capabilities/deep-link.json')) as {
      platforms: string[];
      permissions: string[];
    };
    expect(names.map((n) => n.trim()).sort()).toEqual(['getCurrent', 'onOpenUrl']);
    expect([...capability.permissions].sort()).toEqual([...new Set(needed)].sort());
    expect(capability.permissions).toEqual(['deep-link:allow-get-current']);
    expect(capability.platforms).toEqual(['macOS', 'iOS']);
    expect(pluginJs).toMatch(/async function onOpenUrl\([^)]*\) \{\s*return await (?:event\.)?listen\(/); // core's event, `core:default`'s
  });
});
