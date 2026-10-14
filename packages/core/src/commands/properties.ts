// Settings → Properties' commands ([PROP-01]–[PROP-24]): create, edit, rename (ADR 069 asks first when views still use the new key), change type, delete ("Set with P" is a synced setting: `commands/settings.ts`).
import {
  changePropertyType, createProperty, deleteProperty, renamePropertyKey, updateProperty, type NewProperty, type PropertyEdit, type RenamedKey,
} from '../operations/properties';
import { keyTakeoverText, propertyByKey } from '../properties';
import type { PropertyDef } from '../query';
import { ui, type Add } from './kit';
import { undoable } from './undoable';

export function addPropertyCommands(add: Add): void {
  add<NewProperty>({
    id: 'property.create',
    title: 'New property',
    palette: false,
    run: async (ctx, p) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'New property', async (tx) => void (await createProperty(tx, ctx.core, schema, p)));
    },
  });
  add<{ key: string; edit: PropertyEdit }>({
    id: 'property.update',
    title: 'Edit property',
    palette: false,
    run: async (ctx, { key, edit }) => {
      const schema = await ctx.schema();
      const { id } = propertyByKey(schema, key);
      await undoable(ctx, 'Edit property', (tx) => updateProperty(tx, ctx.core, schema, { id, edit }));
    },
  });
  add<{ key: string; newKey: string; confirmed?: boolean }>({
    id: 'property.rename',
    title: 'Rename property key',
    palette: false,
    run: async (ctx, { key, newKey, confirmed }) => {
      const schema = await ctx.schema();
      const { id } = propertyByKey(schema, key);
      let result = { renamed: true } as RenamedKey;
      await undoable(ctx, 'Rename key', async (tx) => void (result = await renamePropertyKey(tx, ctx.core, schema, { id, key: newKey, confirmed })));
      // [PROP-24] Core needs a yes before views start reading this property: the app asks, and the answer runs this again.
      if ('needsConfirmation' in result) return ui(ctx).confirmKeyTakeover({ key, newKey, text: keyTakeoverText(newKey, result.needsConfirmation.views) });
    },
  });
  add<{ key: string; type: PropertyDef['type']; convert?: boolean }>({
    id: 'property.changeType',
    title: 'Change property type',
    palette: false,
    run: async (ctx, { key, type, convert }) => {
      const schema = await ctx.schema();
      const { id } = propertyByKey(schema, key);
      await undoable(ctx, 'Change type', async (tx) => void (await changePropertyType(tx, ctx.core, schema, { id, type, convert })));
    },
  });
  add<{ key: string }>({
    id: 'property.delete',
    danger: true,
    title: 'Delete property',
    palette: false,
    run: async (ctx, { key }) => {
      const schema = await ctx.schema();
      const { id } = propertyByKey(schema, key);
      await undoable(ctx, 'Delete property', (tx) => deleteProperty(tx, ctx.core, schema, { id }));
    },
  });
}
