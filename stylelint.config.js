/** Colors are defined only in packages/ui/tokens.css (docs/spec/ui.md). */
export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'color-no-hex': true,
    'color-named': 'never',
    'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color'],
    // The styles import the fonts' packages by name.
    'import-notation': 'string',
    // ADR 215 decision 2: blank lines are layout, which Prettier owns, as eslint-config-prettier leaves ESLint's to it
    // (lines-around-comment among them). A comment sits on the line above the declaration it explains, with no blank
    // line around it, and a declaration Prettier wraps sits where it wrote it.
    'custom-property-empty-line-before': null,
    'declaration-empty-line-before': null,
    'comment-empty-line-before': null,
  },
  overrides: [
    {
      files: ['packages/ui/tokens.css'],
      rules: { 'color-no-hex': null, 'color-named': null, 'function-disallowed-list': null },
    },
    {
      // Tailwind's reset, kept as shipped (R-32, ADR 109, the owner's choice): its prefixes and spelling are
      // Tailwind's, and fixing them would change what WebKit does. Every other rule still checks it.
      files: ['packages/ui/src/styles/reset.css'],
      rules: {
        'value-keyword-case': null,
        'property-no-vendor-prefix': null,
        'declaration-property-value-keyword-no-deprecated': null,
      },
    },
  ],
};
