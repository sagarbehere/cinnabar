# 125. Property commands are addressed by id

- Status: **accepted (by owner, 2026-10-16, in conversation)**: the owner's answer to Q37 in `docs/reviews/2026-10-16-decisions.md` (option 1, the recommendation). Built 2026-10-16 (R-113); decision 2 amended 2026-10-20 (Q69, R-127: `task.setProperty` by id, below).
- Date: 2026-10-16
- Amends: ADR 077 unit e3 (the property operations took ids; the commands in front of them still took keys)

## Context

Settings → Properties selects a property by its id (§4 rule 5), but every action it ran passed the property's key: `property.update`, `property.rename`, `property.changeType`, `property.delete`, `property.setP`, and the core reads behind the panel (`propertyUsage`, `previewTypeChange`). Core looked the id up from the key when the command ran. A key is a value sync can change ([PROP-06]) or, until the repair runs, give to two live properties ([DATA-39]), so a Delete pressed for one property, queued while a sync gave its old key to another, deleted the other; a rename that arrived first made the command fail with "There's no property". The 2026-10-16 review (R-113) found it; the owner chose option 1 of Q37.

## Decision

1. **Every command that acts on one property definition takes its `id`:** `property.update { id, edit }`, `property.rename { id, newKey, confirmed? }`, `property.changeType { id, type, convert? }`, `property.delete { id }`, `property.setP { id, on }`. So do the reads behind the panel: `propertyUsage(ctx, schema, id)` and `previewTypeChange(ctx, schema, id, type)`. The key-takeover question names the property by id too (`{ id, newKey, text }`).
2. **Keys stay where a key is what the person types:** filters, quick entry, `task.setProperty`, the agent's `props`. Where a key that names no property is an error, it is resolved through one `propertyByKey(schema, key, { flagged })`, which makes each caller say whether a flagged property ([PROP-22]) counts (`setPropertyTx`, `changeOption`); lookups where a missing key is expected and handled (the view editor, quick entry, row edits, the seed, the pickers) keep their own `find`.
3. **The panel emits ids,** and holds its selection by id, as it already did.
4. **A guard:** the signature `property-command-by-key` refuses a `key: string` argument in the property commands' files.

## Where this lives

`packages/core/src/commands/properties.ts`, `commands/settings.ts` (`property.setP`), `packages/core/src/query.ts` (`propertyByKey`, `propertyById`, beside `allProperties`: `properties.ts` → `views.ts` → `tasks.ts` would otherwise close a cycle), `packages/core/src/properties.ts` (`propertyUsage`, `previewTypeChange`), `packages/core/src/testing.ts` (`propertyIdOf`), `apps/app/src/state/property-settings.ts`, `packages/ui/src/components/PropertySettings.vue`, `apps/app/src/App.vue`.

## Sync impact

Removes a race: a command now acts on the definition the person selected, whatever key it holds by then.

## Consequences

- All five commands are `palette: false`, so no palette path needs a key-to-id step.
- Tests name the property by id where a command or read takes one (`propertyIdOf(t, key)` in `packages/core/src/testing.ts`, or `propertyByKey(schema, key, { flagged: true }).id`).

## Amendment (2026-10-20, Q69; R-127)

**Accepted (by owner, 2026-10-20, in conversation)**: Q69 of `docs/reviews/2026-10-20-decisions.md`, option 1.

Decision 2 named `task.setProperty` among the places "where a key is what the person types". In the panes and the pickers nobody types a key: the value is set on a property the person picked, and holding its key across the queue let a rename or a key two properties share ([DATA-39]) move the write or lose it (R-127). So:

5. **A value is set on a task's property by the property's id** wherever the property was picked: `task.setProperty { id, value | toggle }` (`id` alone opens its values), the picker (`P` opens with `propertyForP(schema).id`), the panes (`PropertyField.id`), and the operations under them (`changeOption`, a value written through `setPropertyValueTx`). Keys stay only where a person or the agent types one: filters, quick entry, a row edit's typed fields, the agent's `props`, each resolved once at that edge through `propertyByKey`.
6. The guard `property-command-by-key` covers every file under `commands/` and ui's components.
