/**
 * Package dependency rules (docs/spec + brief §3):
 *   ui → core, filter · app → ui, core, filter, storage · agent → core, filter, storage
 *   core → filter, storage (interface only) · filter → nothing
 * @type {import('dependency-cruiser').IConfiguration}
 */
const pkg = (name) => `^packages/${name}/`;

// Test code is one list (`TEST_CODE`, scripts/lib/paths.ts, ADR 123).
// eslint-disable-next-line @typescript-eslint/no-require-imports -- a CommonJS config can read the list only by require (renaming it would rewrite the ADRs that name it)
const { TEST_CODE_PATTERN } = require('./scripts/lib/paths.ts');

module.exports = {
  forbidden: [
    {
      name: 'filter-is-standalone',
      comment: 'packages/filter depends on no other workspace package.',
      severity: 'error',
      from: { path: pkg('filter') },
      to: { path: '^packages/(?!filter/)' },
    },
    {
      name: 'core-allowed-deps',
      comment:
        'core may depend only on filter and the storage adapter interface (tests, testing.ts and the seed may use a concrete adapter; ADR 050).',
      severity: 'error',
      from: { path: pkg('core'), pathNot: `${TEST_CODE_PATTERN}|/seed/[^/]+\\.ts$` },
      to: { path: '^packages/(?!core/|filter/|storage/src/adapter\\.ts$)' },
    },
    {
      name: 'product-never-imports-scripts',
      comment:
        "Scripts are tooling: product code imports none (a test that reads the repo's files may take its path classes, D11; a build's config may read the build's facts).",
      severity: 'error',
      from: { path: '^(packages|apps)/[^/]+/src/', pathNot: TEST_CODE_PATTERN },
      to: { path: '^scripts/' },
    },
    {
      name: 'core-npm-allowlist',
      comment:
        "[SYNC-01] core's own npm dependencies: chrono-node (dates for quick entry, ADR 039) and fractional-indexing (order keys, behind ordering.ts); no Node built-in, no Evolu (tests, testing.ts and the seed aside).",
      severity: 'error',
      from: { path: pkg('core'), pathNot: `${TEST_CODE_PATTERN}|/seed/[^/]+\\.ts$` },
      to: {
        dependencyTypes: ['core', 'npm', 'npm-dev', 'npm-optional', 'npm-peer', 'npm-no-pkg', 'npm-unknown'],
        pathNot: '^node_modules/(chrono-node|fractional-indexing)/',
      },
    },
    {
      name: 'storage-no-upward-deps',
      severity: 'error',
      from: { path: pkg('storage') },
      to: { path: '^packages/(?!storage/)' },
    },
    {
      name: 'ui-allowed-deps',
      comment: 'ui may depend only on core and filter (never storage); tests may use a concrete store.',
      severity: 'error',
      from: { path: pkg('ui'), pathNot: TEST_CODE_PATTERN },
      to: { path: '^packages/(?!ui/|core/|filter/)' },
    },
    {
      name: 'ui-and-app-change-data-by-command',
      comment: '[CMD-02] The UI and the app change data only through commands: never a core operation itself (R-187).',
      severity: 'error',
      from: { path: '^(apps/(?!agent/)[^/]+/src|packages/ui)/', pathNot: TEST_CODE_PATTERN },
      to: { path: '^packages/core/src/operations/' },
    },
    {
      name: 'agent-writes-through-runner',
      comment:
        "ADR 250 decision 14: the agent names no operation; it gives core's runner a tool's name and input, and the runner runs that tool's step (core's agent/steps.ts) inside its checks.",
      severity: 'error',
      from: { path: '^apps/agent/', pathNot: TEST_CODE_PATTERN },
      to: { path: '^packages/core/src/operations/' },
    },
    {
      name: 'agent-allowed-deps',
      comment:
        "ADR 250's build order, unit 5: the agent depends on core, filter and storage, never on ui or another app (it shows nothing).",
      severity: 'error',
      from: { path: '^apps/agent/' },
      to: { path: '^(packages/ui/|apps/(?!agent/))' },
    },
    {
      name: 'packages-never-import-apps',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Build output (gitignored): a build left in the checkout (an experiment, a preview) is bundled code, not ours to
    // check, and its chunks import each other in circles. Anchored to where our builds go: unanchored, it hid every npm
    // module that ships a dist/ folder (@evolu/common among them), so no rule saw an import of one (R-199).
    exclude: { path: '^apps/[^/]+/dist(-e2e)?/|^packages/[^/]+/dist/|^\\.histoire/dist/|^dist/' },
    tsConfig: { fileName: 'tsconfig.base.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'] },
  },
};
