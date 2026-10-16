// Settings → Properties ([PROP-03], [PROP-04]): the selected property, its usage ([PROP-11]), an open
// type-change question ([PROP-09]) and a key takeover's question ([PROP-24]), and what its fields and
// buttons run. The refresh reloads what it shows while it's open (ADR 057, R-11). The selection is the
// property's id (§4 rule 5), so a rename, here or on another device, keeps it.
import { allProperties, newPropertyNames, previewTypeChange, propertyUsage, type PropertyDef, type Schema } from '@cinnabar/core';
import type { PropertyUsageInfo, TypePreview } from '@cinnabar/ui/logic';
import type { SectionDeps } from '../runner';

interface PropertySettingsState {
  /** The selected property's id. */
  selectedProperty: string | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  keyError: string | null;
  keyConfirm: { id: string; newKey: string; text: string } | null;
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
  const usageOf = async (schema: Schema, id: string): Promise<PropertyUsageInfo> => {
    const usage = await propertyUsage(d.core, schema, id);
    return { tasks: usage.tasks, views: usage.views.map((v) => v.name), optionCounts: usage.optionCounts };
  };

  /** Selects a property by id (ADR 125: the panel names properties by id). */
  async function select(id: string) {
    const schema = d.schema();
    const p = schema && allProperties(schema).find((x) => x.id === id);
    if (!schema || !p) return;
    Object.assign(s, { selectedProperty: p.id, preview: null, keyError: null, keyConfirm: null });
    s.usage = await usageOf(schema, id);
  }

  /** [PROP-19] [UI-74] The selected property, by id: your properties only (built-in fields aren't selectable). */
  const cursor = d.listCursor({
    items: () => {
      const schema = d.schema();
      return schema ? allProperties(schema).map((p) => p.id) : [];
    },
    selected: () => s.selectedProperty,
    choose: async (id) => {
      if (id && selectedKey(d.schema(), id)) await select(id);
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
    const id = s.selectedProperty;
    if (!id || !selectedKey(schema, id)) return;
    s.usage = await usageOf(schema, id);
    const asked = s.preview;
    if (asked) s.preview = await previewTypeChange(d.core, schema, id, asked.type as PropertyDef['type']); // none once the type is changed
  }

  const actions = {
    // A click: queued (ADR 055), so a pending command's follow-up can't override it ([CMD-47]).
    select: (id: string) => d.post(() => select(id), 'Select a property'),
    create: async () => {
      const schema = d.schema();
      if (!schema) return;
      const { key, name } = await newPropertyNames(d.core, schema); // [PROP-24] a key no view uses
      const made = () => d.schema() && allProperties(d.schema()!).find((p) => p.key === key)?.id; // the new one, by the key just given
      await d.runThen('property.create', { key, name, type: 'text' }, { after: async () => { const id = made(); if (id) await select(id); } });
    },
    // ADR 125: each acts on the property by its id, whatever key it holds by the time the command runs.
    update: (id: string, edit: PropertyEdit) => d.run('property.update', { id, edit }),
    rename: (id: string, newKey: string, confirmed = false) => {
      s.keyConfirm = null;
      return d.runThen('property.rename', { id, newKey, confirmed }, { field: (problem) => (s.keyError = problem) });
    },
    cancelKeyTakeover: () => void (s.keyConfirm = null),
    previewType: async (id: string, type: string) => {
      const schema = d.schema();
      s.preview = schema ? await previewTypeChange(d.core, schema, id, type as PropertyDef['type']) : null;
    },
    changeType: (id: string, type: string, convert: boolean) => d.run('property.changeType', { id, type, convert }),
    setP: (id: string, on: boolean) => d.run('property.setP', { id, on }), // [PROP-23]
  };
  return { select, reload, move: (delta: number) => cursor.move(delta), actions };
}
