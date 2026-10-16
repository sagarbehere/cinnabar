# 125. Property commands are addressed by id

- Status: **accepted (by owner, 2026-10-16, in conversation)**: the owner's answer to Q37 in `docs/reviews/2026-10-16-decisions.md` (option 1, the recommendation). Built 2026-10-16 (R-113).
- Date: 2026-10-16
- Amends: ADR 077 unit e3 (the property operations took ids; the commands in front of them still took keys)

## Context

Settings → Properties selects a property by its id (§4 rule 5), but every action it ran passed the property's key: `property.update`, `property.rename`, `property.changeType`, `property.delete`, `property.setP`, and the core reads behind the panel (`propertyUsage`, `previewTypeChange`). Core looked the id up from the key when the command ran. A key is a value sync can change ([PROP-06]) or, until the repair runs, give to two live properties ([DATA-39]), so a Delete pressed for one property, queued while a sync gave its old key to another, deleted the other; a rename that arrived first made the command fail with "There's no property". The 2026-10-16 review (R-113) found it; the owner chose option 1 of Q37.

## Decision

1. **Every command that acts on one property definition takes its `id`:** `property.update { id, edit }`, `property.rename { id, newKey, confirmed? }`, `property.changeType { id, type, convert? }`, `property.delete { id }`, `property.setP { id, on }`. So do the reads behind the panel: `propertyUsage(ctx, schema, id)` and `previewTypeChange(ctx, schema, id, type)`. The key-takeover question names the property by id too (`{ id, newKey, text }`).
2. **Keys stay where a key is what the person types:** filters, quick entry, `task.setProperty`, the agent's `props`. Where a key that names no property is an error, it is resolved through one `propertyByKey(schema, key, { flagged })`, which makes each caller say whether a flagged property ([PROP-22]) counts (`setPropertyTx`, `changeOption`); lookups where a missing key is expected and handled (the view editor, quick entry, row edits, the seed, the pickers) keep their own `find`.
4. **A guard:** the signature `property-command-by-key` refuses a `key: string` argument in the property commands' files.
3. **The panel emits ids,** and holds its selection by id, as it already did.

## Where this lives

`packages/core/src/commands/properties.ts`, `commands/settings.ts` (`property.setP`), `packages/core/src/query.ts` (`propertyByKey`, `propertyById`, beside `allProperties`: `properties.ts` → `views.ts` → `tasks.ts` would otherwise close a cycle), `packages/core/src/properties.ts` (`propertyUsage`, `previewTypeChange`), `packages/core/src/testing.ts` (`propertyIdOf`), `apps/app/src/state/property-settings.ts`, `packages/ui/src/components/PropertySettings.vue`, `apps/app/src/App.vue`.

## Sync impact

Removes a race: a command now acts on the definition the person selected, whatever key it holds by then.

## Consequences

- All five commands are `palette: false`, so no palette path needs a key-to-id step.
- Tests name the property by id where a command or read takes one (`propertyIdOf(t, key)` in `packages/core/src/testing.ts`, or `propertyByKey(schema, key, { flagged: true }).id`).
