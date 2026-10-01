/**
 * The structural dependency rules (ADR 046), checked by `npm run arch:check` against its baseline,
 * on top of .dependency-cruiser.cjs (which `npm run lint:deps` enforces outright).
 * @type {import('dependency-cruiser').IConfiguration}
 */
import base from './.dependency-cruiser.cjs';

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
  ],
};
