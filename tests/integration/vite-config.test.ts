import { join } from 'node:path';
import { loadConfigFromFile } from 'vite';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// Vite loads its config with Node, bundling the files it imports by path and leaving a package imported by its name
// to Node, which can't take a workspace package's TypeScript. Vitest resolves those, so a test that imports the config
// passes where the build fails (the end-to-end build broke so, on 2026-10-20: `relay.ts` had imported `@cinnabar/filter`).
describe('the Vite configs (the app’s, the stories’)', () => {
  for (const config of ['apps/app/vite.config.ts', 'packages/ui/histoire.config.ts']) {
    it(
      `[SYNC-22] ${config} loads as Vite loads it, for a build`,
      async () => {
        const file = join(REPO_ROOT, config);
        const loaded = await loadConfigFromFile({ command: 'build', mode: 'development' }, file, undefined, 'silent');
        expect(loaded?.path).toBe(file);
      },
      scaledTimeout(30_000),
    );
  }
});
