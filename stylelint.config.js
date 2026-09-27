/** Colors are defined only in packages/ui/tokens.css (docs/spec/ui.md). */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
    // Tailwind v4 imports packages by name and adds its own at-rules.
    'import-notation': 'string',
    'at-rule-no-unknown': [true, { ignoreAtRules: ['theme', 'source', 'layer', 'apply', 'utility', 'variant', 'custom-variant', 'plugin', 'reference'] }],
    'at-rule-no-deprecated': [true, { ignoreAtRules: ['apply'] }],
  },
  overrides: [
    {
      files: ['packages/ui/tokens.css'],
      rules: { 'color-no-hex': null, 'color-named': null, 'function-disallowed-list': null },
    },
  ],
};
