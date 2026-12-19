// The ownership signatures over property definitions and their options (ADR 046, ADR 125, R-136, B-01, R-502): a property
// named by key where an id is meant, looked up by hand, an id made outside its decoder, an option's being known decided by hand, a value's words, a kind's words, a property's key written out.
// `signatures.ts` lists these with its own.
import { PRODUCT, type Signature } from './scopes';

export const PROPERTY_SIGNATURES: Signature[] = [
  {
    // ADR 125 (R-113): a command on one property definition takes its id; a key is a value sync can change or share.
    id: 'property-command-by-key',
    pattern: /\bkey\??:\s*string\b/,
    scope: ['packages/core/src/commands/**/*.ts'],
    allowed: [], // R-127: every command, its arguments' types (`args.ts`) too
    owner:
      "the property's id in the command's arguments (ADR 125); keys only where a person types one (`propertyByKey(schema, key, { flagged })` in query.ts)",
  },
  {
    // R-136 (lesson 3): a property is looked up in core's owner, which tolerates one gone (`findProperty`,
    // `findPropertyByKey`) or throws (`propertyById`, `propertyByKey`); never a `.find` written over the properties.
    // The forms: `x.properties.find((p) => p.key === k)`, `allProperties(schema).find((p) => p.id === id)`, `.some` alike, and a
    // condition before the test (`find((q) => groupsByProperty(q) && q.key === k)`, R-509).
    id: 'property-lookup',
    pattern:
      /(?:\b(?:properties|flagged|hidden)|allProperties\([^)]*\))\s*\.(?:find|some|filter|findIndex|every)\(\s*\(?(\w+)\)?\s*=>[^;]*?\b\1\.(?:id|key)\s*===/, // R-236: .filter, and the flagged and hidden lists too; R-509: the test anywhere in the arrow's body
    scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/query.ts'], // ui too (R-215): filter's findField there
    owner: 'findProperty, findPropertyByKey (and propertyById, propertyByKey) in packages/core/src/query.ts',
  },
  {
    // R-502 ([DATA-12]): whether an id still names one of a property's options is `isKnownOption`'s (`values.ts`), never a
    // `.some` written over the options; filter's literal check (`isOption`) is its own layer's. The forms found: `options.some(`,
    // `(p.options ?? []).some(`, `p.options?.some(`. A label looked up by id (`.find(…)?.label`) is display, each with its fallback.
    id: 'option-known-by-hand',
    pattern: /options(?:\s*\?\?\s*\[\]\))?\??\.some\(\s*\(?(\w+)\)?\s*=>\s*\1\.id\s*===/,
    scope: ['packages/core/src/**/*.ts', 'apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'],
    allowed: ['packages/core/src/values.ts'],
    owner:
      'isKnownOption in packages/core/src/values.ts; the app and ui take core’s list of the options a property has (`listGroupingOf`)',
  },
  {
    // B-01 (lesson 5): a string becomes a property's id or key only where one is decoded or created; elsewhere it
    // comes from a property (`p.id`, `p.key`), and text a person types reaches one through `propertyByKey`.
    // Every form that makes one: a call (`asPropId(x)`, `.map(asPropId)`), a cast (`as PropId`; only `null as PropId | null`,
    // which types an empty start, is let through), a call's type argument (`read<PropId>(`).
    id: 'prop-brand',
    pattern:
      /\basProp(?:Id|Key)\s*[()]|\bas\s+Prop(?:Id|Key)\b(?<!\bnull\s+as\s+Prop(?:Id|Key)(?=\s*\|\s*null\b))|<\s*Prop(?:Id|Key)\b[^>]*>\s*\(/,
    scope: PRODUCT,
    allowed: [
      'packages/filter/src/fields.ts',
      'packages/core/src/query.ts',
      'packages/core/src/operations/properties.ts',
      'packages/core/src/settings.ts',
    ],
    owner:
      'decodeProperty in packages/core/src/query.ts (a stored row), createProperty in packages/core/src/operations/properties.ts (a new id), readPBinding in packages/core/src/settings.ts (a stored setting)',
  },
  {
    // R-63: the duration example and "Not a …" words are core's (values.ts) and the filter's (durations.ts). R-133 (Q71): and the
    // rule editor's old words for them, "Enter a number", "Enter a duration", "is not an option of".
    id: 'value-words',
    pattern:
      /15m, 1h 30m|such as 45m|['"`]Not (?:a (?:duration|number|value it can hold)|yes or no)\b|Enter a (?:number|duration)\b|\bis(?: not|n[’']t) an option of\b/,
    scope: PRODUCT,
    allowed: ['packages/core/src/values.ts', 'packages/filter/src/durations.ts'],
    owner: 'DURATION_EXAMPLE, notAValue, notAValueNote and notAnOption in packages/core/src/values.ts ([PROP-20])',
  },
  {
    // ADR 260 decision 10: a reminder's words (dismiss, dismissed, undismiss, reminders) are a kind's row of `KIND_WORDS`,
    // read through task-words.ts' helpers; never written again beside them. The forms: a ternary on the kind, either side;
    // and the words themselves, a text starting "dismiss" or "undismiss" in any case, however the kind was decided (a
    // boolean set first, an `if`, a predicate).
    id: 'kind-words-by-hand',
    pattern: /[!=]==\s*'reminder'\s*\?|'reminder'\s*[!=]==\s*[\w.()]+\s*\?|['"`](?:un)?dismiss/i,
    scope: PRODUCT,
    allowed: ['packages/core/src/task-kind.ts', 'packages/core/src/commands/task-words.ts'],
    owner:
      'KIND_WORDS and its helpers (doneWord, countOf, completeVerb, …) in packages/core/src/commands/task-words.ts',
  },
  {
    id: 'literal-property-key',
    pattern: /['"]priority['"]/,
    scope: PRODUCT,
    allowed: ['packages/core/src/property-for-p.ts'],
    owner:
      'propertyForP (packages/core/src/property-for-p.ts): the property P sets (Q18), its read-time default the one place a key is named',
  },
];
