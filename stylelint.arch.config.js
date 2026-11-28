/**
 * The structural style rules (ADR 046), checked by `npm run arch:check` against its baseline:
 * the colour rules of stylelint.config.js, applied to Vue files too, plus radii, font sizes, font
 * families, shadows and stacking layers only from packages/ui/tokens.css; and sizes' lengths from tokens too (ADR 172).
 */
import base from './stylelint.config.js';

const TOKEN = '/^var\\(--[a-z0-9-]+\\)$/';
const SIZE_PROPERTY = '/^(min-|max-)?(width|height)$/';
const SIZE_UNITS = ['%', 'fr', 'vw', 'vh', 'dvw', 'dvh', 'svw', 'svh', 'lvw', 'lvh', 'lh'];
// ADR 111: components name a role, never a step (`--type-…`, `--round-…`) or another token.
const role = (...prefixes) => `/^var\\(--(${prefixes.join('|')})-[a-z0-9-]+\\)$/`;

export default {
  ...base,
  rules: {
    ...base.rules,
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['deep', 'global', 'slotted'] }],
    // The standard config's kebab-case, and never a class that starts `ad-` or `ads-`: ad blockers' generic rules hide such
    // an element (Add a device's QR code and note were hidden in the owner's Firefox, 2026-10-31); name it in full (`add-device-…`).
    'selector-class-pattern': [
      '^(?!ads?(-|$))([a-z][a-z0-9]*)(-[a-z0-9]+)*$',
      { message: (c) => `Class "${c}": kebab-case, and not starting "ad-" or "ads-" (ad blockers hide those)` },
    ],
    'declaration-property-value-allowed-list': {
      '/^border(-(top|bottom)-(left|right))?-radius$/': [role('radius'), '0', '50%', 'inherit'],
      'font-size': [role('text'), 'inherit', '100%'],
      'font-family': [TOKEN, 'inherit'],
      'box-shadow': [role('shadow', 'ring'), 'none'],
      'z-index': [role('layer'), 'auto'], // ADR 132: the stacking order is named layers
      // ADR 237: a line's height is one of three (`--leading-…`, the entry's), 0 or 1; or a length made of tokens (a line
      // as tall as the field beside it)
      'line-height': ['/^var\\(--(leading-[a-z]+|entry-line)\\)$/', '0', '1', '/^(calc|max)\\(/'],
    },
    // ADR 237: spacing is a step of the 4px grid (`--space-…`, `--margin-…`) or a token of its own; in pixels only a
    // hairline (1px, 1.5px, either way). A pull back is written as the parts it undoes (`calc(-1 * var(--space-3))`),
    // decision 2's "an offset made of other sizes is written as its parts", so it follows the padding it undoes.
    'declaration-property-value-disallowed-list': {
      '/^(padding|margin|gap|row-gap|column-gap)/': ['/(?<![\\w.])(?!(?:0|1|1\\.5)px)\\d+(?:\\.\\d+)?px/'],
      // the fixed point: no size outside tokens.css. A component's own custom property is made of tokens, never pixels
      // (0 aside), or it escapes every size rule above through `var(--…)`
      '/^--/': ['/(?<![\\w.])(?!0px)\\d+(?:\\.\\d+)?px/'],
    },
    // ADR 172: a size's length comes from a token; a component writes only relative units (`var(--sidebar-w)`, `100%`, `1fr`, `50vh`).
    // R-333: a line's height is a multiple of its text (unitless) or a length from a token, so it scales with the text size.
    'declaration-property-unit-allowed-list': { [SIZE_PROPERTY]: SIZE_UNITS, 'line-height': [] },
  },
  overrides: [
    ...base.overrides,
    { files: ['**/*.vue'], customSyntax: 'postcss-html' },
    {
      // ADR 172 decision 4, R-353: a component's layout follows its own width (a container query), never the app's arrangement
      files: ['packages/ui/src/components/**/*.{vue,css}'],
      rules: {
        'selector-disallowed-list': [
          ['/data-arrangement/'],
          { message: 'A component lays out by its own width (@container), not the arrangement (ADR 172 decision 4)' },
        ],
      },
    },
    {
      files: ['packages/ui/tokens.css'],
      rules: {
        'declaration-property-value-allowed-list': null,
        'declaration-property-unit-allowed-list': null,
        'declaration-property-value-disallowed-list': null,
      },
    },
    {
      // B-97, D102: a story's frame is its snapshot's canvas, sized as `ThemePair`'s width and height props size theirs, not a
      // size the app draws; the components inside it take their lengths from tokens like everywhere else.
      files: ['packages/ui/src/stories/**/*.vue'],
      rules: { 'declaration-property-unit-allowed-list': null, 'declaration-property-value-disallowed-list': null },
    },
    {
      // Tailwind's reset, kept as shipped (R-32, ADR 109, the owner's choice): its fallbacks name system fonts and sizes.
      files: ['packages/ui/src/styles/reset.css'],
      rules: {
        'declaration-property-value-allowed-list': null,
        'declaration-property-unit-allowed-list': null,
        'declaration-property-value-disallowed-list': null,
      },
    },
  ],
};
