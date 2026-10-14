/**
 * The structural style rules (ADR 046), checked by `npm run arch:check` against its baseline:
 * the colour rules of stylelint.config.js, applied to Vue files too, plus radii, font sizes, font
 * families and shadows only from packages/ui/tokens.css.
 */
import base from './stylelint.config.js';

const TOKEN = '/^var\\(--[a-z0-9-]+\\)$/';

export default {
  ...base,
  rules: {
    ...base.rules,
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['deep', 'global', 'slotted'] }],
    'declaration-property-value-allowed-list': {
      'border-radius': [TOKEN, '0', '50%', 'inherit'],
      'font-size': [TOKEN, 'inherit', '100%'],
      'font-family': [TOKEN, 'inherit'],
      'box-shadow': [TOKEN, 'none'],
    },
  },
  overrides: [
    ...base.overrides,
    { files: ['**/*.vue'], customSyntax: 'postcss-html' },
    {
      files: ['packages/ui/tokens.css'],
      rules: { 'declaration-property-value-allowed-list': null },
    },
    {
      // Tailwind's reset, kept as shipped (R-32, ADR 109, the owner's choice): its fallbacks name system fonts and sizes.
      files: ['packages/ui/src/styles/reset.css'],
      rules: { 'declaration-property-value-allowed-list': null },
    },
  ],
};
