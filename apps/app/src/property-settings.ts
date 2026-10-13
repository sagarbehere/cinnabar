// Settings → Properties ([PROP-03], [PROP-04]): the selected property, its usage ([PROP-11]), an open
// type-change question ([PROP-09]) and a key takeover's question ([PROP-24]), and what its fields and
// buttons run. The refresh reloads what it shows while it's open (ADR 057, R-11). The selection is the
// property's id (§4 rule 5), so a rename, here or on another device, keeps it.
import { allProperties, newPropertyNames, previewTypeChange, propertyUsage, type PropertyDef, type Schema } from '@cinnabar/core';
import type { PropertyUsageInfo, TypePreview } from '@cinnabar/ui';
import type { SectionDeps } from './runner';

interface PropertySettingsState {
  /** The selected property's id. */
  selectedProperty: string | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  keyError: string | null;
  keyConfirm: { key: string; newKey: string; text: string } | null;
}

/** What Settings → Properties reads from the store, and the entry points it runs through (ADR 053). */
interface PropertySettingsDeps extends SectionDeps {
  settings: PropertySettingsState;
  schema: () => Schema | null;
}

type PropertyEdit = { name?: string; options?: { id?: string; label: string; color?: string }[]; showAsChip?: boolean };

/** The selected property's key, if it is still there. */
export const selectedKey = (schema: Schema | null, id: string | null) => (schema && id ? allProperties(schema).find((p) => p.id === id)?.key ?? null : null);

export function propertySettings(d: PropertySettingsDeps) {
  const s = d.settings;
  const usageOf = async (schema: Schema, key: string): Promise<PropertyUsageInfo> => {
    const usage = await propertyUsage(d.core, schema, key);
    return { tasks: usage.tasks, views: usage.views.map((v) => v.name), optionCounts: usage.optionCounts };
  };

  async function select(key: string) {
    const schema = d.schema();
    const p = schema && allProperties(schema).find((x) => x.key === key);
    if (!schema || !p) return;
    Object.assign(s, { selectedProperty: p.id, preview: null, keyError: null, keyConfirm: null });
    s.usage = await usageOf(schema, key);
  }

  /** [PROP-19] [UI-74] The selected property, by id: your properties only (built-in fields aren't selectable). */
  const cursor = d.listCursor({
    items: () => {
      const schema = d.schema();
      return schema ? allProperties(schema).map((p) => p.id) : [];
    },
    selected: () => s.selectedProperty,
    choose: async (id) => {
      const key = selectedKey(d.schema(), id);
      if (key) await select(key);
      else Object.assign(s, { selectedProperty: null, usage: null, preview: null });
    },
  });

  /**
   * R-11 What the panel shows, again, as a step of the refresh (ADR 057) and when the tab opens: the
   * selected property ([UI-74]: a deleted one, here or elsewhere, gives way to the one that took its
   * place), its usage and an open type-change question.
   */
  async function reload() {
    const schema = d.schema();
    if (!schema || (await cursor.settle())) return; // a new selection loaded its own
    const key = selectedKey(schema, s.selectedProperty);
    if (!key) return;
    s.usage = await usageOf(schema, key);
    const asked = s.preview;
    if (asked) s.preview = await previewTypeChange(d.core, schema, key, asked.type as PropertyDef['type']); // none once the type is changed
  }

  const actions = {
    // A click: queued (ADR 055), so a pending command's follow-up can't override it ([CMD-47]).
    select: (key: string) => d.post(() => select(key), 'Select a property'),
    create: async () => {
      const schema = d.schema();
      if (!schema) return;
      const { key, name } = await newPropertyNames(d.core, schema); // [PROP-24] a key no view uses
      await d.runThen('property.create', { key, name, type: 'text' }, { after: () => select(key) }); // the new one
    },
    update: (key: string, edit: PropertyEdit) => d.run('property.update', { key, edit }),
    rename: (key: string, newKey: string, confirmed = false) => {
      s.keyConfirm = null;
      return d.runThen('property.rename', { key, newKey, confirmed }, { field: (problem) => (s.keyError = problem) }); // the selection is the id: it stays
    },
    cancelKeyTakeover: () => void (s.keyConfirm = null),
    previewType: async (key: string, type: string) => {
      const schema = d.schema();
      s.preview = schema ? await previewTypeChange(d.core, schema, key, type as PropertyDef['type']) : null;
    },
    changeType: (key: string, type: string, convert: boolean) => d.run('property.changeType', { key, type, convert }),
    remove: (key: string) => d.run('property.delete', { key }), // the refresh selects the next ([UI-74])
  };
  return { select, reload, move: (delta: number) => cursor.move(delta), actions };
}
