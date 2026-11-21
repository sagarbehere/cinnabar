/**
 * The structural dependency rules (ADR 046), checked by `npm run arch:check` against its baseline,
 * on top of .dependency-cruiser.cjs (which `npm run lint:deps` enforces outright).
 * @type {import('dependency-cruiser').IConfiguration}
 */
import base from './.dependency-cruiser.cjs';
import { TEST_CODE_PATTERN } from './scripts/lib/paths.ts';

export default {
  ...base,
  forbidden: [
    ...base.forbidden,
    {
      name: 'apps-never-import-tests',
      comment: 'Test data lives in @cinnabar/core/seed and packages/*/src/testing.ts, not in tests/ (R-39).',
      severity: 'error',
      from: { path: '^apps/' },
      to: { path: '^tests/' },
    },
    {
      name: 'evolu-only-in-storage',
      comment: "Evolu's details stay behind the StorageAdapter (docs/architecture.md §2).",
      severity: 'error',
      from: { path: '^(packages/(?!storage/)|apps/)' },
      to: { path: '@evolu/' },
    },
    {
      name: 'app-takes-ui-logic-only',
      comment:
        "The app's .ts modules take ui's logic from @cinnabar/ui/logic, never its root or a .vue file, which Vitest can't load (ADR 112); main.ts mounts App.vue.",
      severity: 'error',
      from: { path: '^apps/app/src/.+\\.ts$', pathNot: '^apps/app/src/main\\.ts$' },
      to: { path: '(^packages/ui/src/index\\.ts|\\.vue)$' },
    },
    {
      name: 'test-helpers-only-in-tests',
      comment:
        "Core's test helpers and the app's test store are for test files only (ADR 112): test code (`TEST_CODE`, ADR 123); core's own modules may not either (R-99).",
      severity: 'error',
      from: { path: '^(apps|packages)/', pathNot: TEST_CODE_PATTERN },
      to: { path: '^(packages/core/src/testing|apps/app/src/state/testing)\\.ts$' },
    },
  ],
};
