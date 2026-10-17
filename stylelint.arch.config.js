/**
 * The structural style rules (ADR 046), checked by `npm run arch:check` against its baseline:
 * the colour rules of stylelint.config.js, applied to Vue files too, plus radii, font sizes, font
 * families, shadows and stacking layers only from packages/ui/tokens.css.
 */
import base from './stylelint.config.js';

const TOKEN = '/^var\\(--[a-z0-9-]+\\)$/';
// ADR 111: components name a role, never a step (`--type-…`, `--round-…`) or another token.
const role = (...prefixes) => `/^var\\(--(${prefixes.join('|')})-[a-z0-9-]+\\)$/`;

export default {
  ...base,
  rules: {
    ...base.rules,
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['deep', 'global', 'slotted'] }],
    'declaration-property-value-allowed-list': {
      '/^border(-(top|bottom)-(left|right))?-radius$/': [role('radius'), '0', '50%', 'inherit'],
      'font-size': [role('text'), 'inherit', '100%'],
      'font-family': [TOKEN, 'inherit'],
      'box-shadow': [role('shadow', 'ring'), 'none'],
      'z-index': [role('layer'), 'auto'], // ADR 132: the stacking order is named layers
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
