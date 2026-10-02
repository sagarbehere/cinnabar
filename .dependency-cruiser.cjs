/**
 * Package dependency rules (docs/spec + brief §3):
 *   ui → core, filter · app → ui, core, filter, storage · agent → core, filter, storage
 *   core → filter, storage (interface only) · filter → nothing
 * @type {import('dependency-cruiser').IConfiguration}
 */
const pkg = (name) => `^packages/${name}/`;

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
      comment: 'core may depend only on filter and the storage adapter interface (tests, testing.ts and the seed may use a concrete adapter; ADR 050).',
      severity: 'error',
      from: { path: pkg('core'), pathNot: '(\\.test\\.ts|/testing\\.ts|/seed/[^/]+\\.ts)$' },
      to: { path: '^packages/(?!core/|filter/|storage/src/adapter\\.ts$)' },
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
      from: { path: pkg('ui'), pathNot: '(\\.test\\.ts|\\.story\\.vue)$' },
      to: { path: '^packages/(?!ui/|core/|filter/)' },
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
    tsConfig: { fileName: 'tsconfig.base.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ['exports'], conditionNames: ['import', 'default'] },
  },
};
