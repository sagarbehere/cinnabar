// Settings → Properties' commands ([PROP-01]–[PROP-24]): create, edit, rename (ADR 069 asks first when views still use the new key), change type, delete ("Set with P" is a synced setting: `commands/settings.ts`).
import {
  changePropertyType,
  createProperty,
  deleteProperty,
  renamePropertyKey,
  updateProperty,
  type RenamedKey,
} from '../operations/properties';
import { keyTakeoverText, newPropertyNames } from '../properties';
import type { PropId } from '@cinnabar/filter';
import { ui, type Add } from './kit';
import { undoable } from './undoable';
import { EDIT_PROPERTY_LABEL } from './step-events';

export function addPropertyCommands(add: Add): void {
  addCreateAndEditCommands(add);
  addKeyTypeAndDeleteCommands(add);
}

/** A new property, and an edit of one's definition. */
function addCreateAndEditCommands(add: Add): void {
  // ADR 127: without a key, the command picks the next free one ([PROP-24]) in its transaction, so two quick
  // "New property" clicks make two properties with two keys; the new one's id comes back as an event.
  add({
    id: 'property.create',
    title: 'New property',
    palette: false,
    run: async (ctx, p) => {
      const schema = await ctx.schema();
      let id!: PropId; // assigned by createProperty, inside the transaction
      await undoable(ctx, 'New property', async (tx) => {
        const names =
          p.key === undefined ? await newPropertyNames(ctx.core, schema) : { key: p.key, name: p.name ?? p.key };
        id = await createProperty(tx, ctx.core, schema, { ...p, ...names });
      });
      ctx.notify({ type: 'property-created', id });
    },
  });
  // ADR 125: a command on one definition takes its id; a key can change, or be shared until the repair runs.
  add({
    id: 'property.update',
    title: 'Edit property',
    palette: false,
    run: async (ctx, { id, edit }) => {
      const schema = await ctx.schema();
      await undoable(ctx, EDIT_PROPERTY_LABEL, (tx) => updateProperty(tx, ctx.core, schema, { id, edit }));
    },
  });
}

/** [PROP-24] A property's key renamed, its type changed, or the property deleted. */
function addKeyTypeAndDeleteCommands(add: Add): void {
  add({
    id: 'property.rename',
    title: 'Rename property key',
    palette: false,
    run: async (ctx, { id, newKey, confirmed }) => {
      const schema = await ctx.schema();
      let result = { renamed: true } as RenamedKey;
      await undoable(
        ctx,
        'Rename key',
        async (tx) => void (result = await renamePropertyKey(tx, ctx.core, schema, { id, key: newKey, confirmed })),
      );
      // [PROP-24] Core needs a yes before views start reading this property: the app asks, and the answer runs this again.
      if ('needsConfirmation' in result)
        return ui(ctx).confirmKeyTakeover({
          id,
          newKey,
          text: keyTakeoverText(newKey, result.needsConfirmation.views),
        });
    },
  });
  add({
    id: 'property.changeType',
    title: 'Change property type',
    palette: false,
    run: async (ctx, { id, type, convert }) => {
      const schema = await ctx.schema();
      await undoable(
        ctx,
        'Change type',
        async (tx) => void (await changePropertyType(tx, ctx.core, schema, { id, type, convert })),
      );
    },
  });
  add({
    id: 'property.delete',
    danger: true,
    title: 'Delete property',
    palette: false,
    run: async (ctx, { id }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Delete property', (tx) => deleteProperty(tx, ctx.core, schema, { id }));
    },
  });
}
