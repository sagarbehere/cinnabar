// Settings → Properties' commands ([PROP-01]–[PROP-24]): create, edit, rename (ADR 069 asks first when views still use the new key), change type, delete.
import {
  changePropertyTypeTx, deletePropertyTx, keyTakeoverText, renamePropertyKeyTx, updatePropertyTx, viewsTakingKey, type PropertyEdit,
} from '../properties';
import type { PropertyDef } from '../query';
import { createPropertyTx, type NewProperty } from '../tasks';
import { ui, type Add } from './kit';
import { undoable } from './undoable';

export function addPropertyCommands(add: Add): void {
  add<NewProperty>({
    id: 'property.create',
    title: 'New property',
    palette: false,
    run: async (ctx, p) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'New property', async (tx) => void (await createPropertyTx(tx, ctx.core, schema, p)));
    },
  });
  add<{ key: string; edit: PropertyEdit }>({
    id: 'property.update',
    title: 'Edit property',
    palette: false,
    run: async (ctx, { key, edit }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Edit property', (tx) => updatePropertyTx(tx, ctx.core, schema, key, edit));
    },
  });
  add<{ key: string; newKey: string; confirmed?: boolean }>({
    id: 'property.rename',
    title: 'Rename property key',
    palette: false,
    run: async (ctx, { key, newKey, confirmed }) => {
      // [PROP-24] Views left using the new key would start reading this property: say so first (ADR 069).
      const views = confirmed || newKey === key ? [] : await viewsTakingKey(ctx.core, newKey);
      if (views.length) return ui(ctx).confirmKeyTakeover({ key, newKey, text: keyTakeoverText(newKey, views) });
      const schema = await ctx.schema();
      await undoable(ctx, 'Rename key', (tx) => renamePropertyKeyTx(tx, ctx.core, schema, key, newKey));
    },
  });
  add<{ key: string; type: PropertyDef['type']; convert?: boolean }>({
    id: 'property.changeType',
    title: 'Change property type',
    palette: false,
    run: async (ctx, { key, type, convert }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Change type', async (tx) => void (await changePropertyTypeTx(tx, ctx.core, schema, key, type, { convert: convert ?? false })));
    },
  });
  add<{ key: string }>({
    id: 'property.delete',
    title: 'Delete property',
    palette: false,
    run: async (ctx, { key }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Delete property', (tx) => deletePropertyTx(tx, ctx.core, schema, key));
    },
  });
}
