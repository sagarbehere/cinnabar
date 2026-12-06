// Setting a property's value on the selected tasks ([CMD-07], [CMD-25], [UI-61]): `P` and `.`, and a pane's field,
// all by the property's id (ADR 108, ADR 125 decision 5, ADR 138).
import { changeOption, setPropertyValue, valueProperty } from '../operations/task-lists';
import { propertyForP, type LoadedProperties } from '../property-for-p';
import { hasSelection, notEditing, ui, type Add } from './kit';
import { stepLabel } from './step-words';
import { fieldStepLabel } from './step-events';
import { undoable } from './undoable';

/** [CMD-07] `P` is offered only while a property is there for it, sets that one, and is named after it (ADR 108). */
const hasPProperty = (loaded: LoadedProperties) => propertyForP(loaded) !== undefined;
const titleForP = (loaded: LoadedProperties) => propertyForP(loaded)?.name ?? 'Set the property P sets';

export function addPropertyValueCommands(add: Add): void {
  // [CMD-07] `P` opens the values of the property it sets (ADR 108); the pick sets them on that property by its id (`task.setProperty`):
  // a `P` moved or a key renamed while the picker is open doesn't change where they go (ADR 138, ADR 125 decision 5).
  add({
    id: 'task.setPriority',
    title: titleForP,
    keys: [{ keys: 'P', when: notEditing }],
    when: hasSelection,
    needs: hasPProperty,
    lingers: true,
    run: async (ctx) => ui(ctx).openPicker('property', propertyForP(ctx.loaded)?.id),
  });
  add({
    id: 'task.setProperty',
    title: 'Set property…',
    keys: [{ keys: '.', when: notEditing }],
    when: hasSelection,
    lingers: true,
    run: async (ctx, args) => {
      // Without a value, the picker: of the property's values when it is named (a pane's field), else of properties.
      if (args === undefined || !('value' in args || 'toggle' in args)) return ui(ctx).openPicker('property', args?.id);
      const schema = await ctx.schema();
      const p = valueProperty(schema, args.id); // its name now (Q69)
      const label = await stepLabel(
        ctx,
        ctx.selection,
        fieldStepLabel(p.key, () => p.name),
      ); // ADR 229
      // [CMD-25] A multi-select option: added to all, or removed from all when every one has it.
      if ('toggle' in args)
        return undoable(ctx, label, (tx) =>
          changeOption(tx, ctx.core, schema, { ids: ctx.selection, id: args.id, toggle: args.toggle }),
        );
      await undoable(ctx, label, (tx) =>
        setPropertyValue(tx, ctx.core, schema, { ids: ctx.selection, id: args.id, value: args.value }),
      );
    },
  });
}
