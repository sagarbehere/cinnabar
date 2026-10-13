// Settings → Properties ([PROP-03], [PROP-04]): the selected property, its usage ([PROP-11]), an open
// type-change question ([PROP-09]) and a key takeover's question ([PROP-24]), and what its fields and
// buttons run. The refresh reloads what it shows while it's open (ADR 057, R-11).
import { allProperties, newPropertyNames, previewTypeChange, propertyUsage, type CoreContext, type PropertyDef, type Schema } from '@cinnabar/core';
import type { PropertyUsageInfo, TypePreview } from '@cinnabar/ui';
import type { CommandJob } from './runner';

interface PropertySettingsState {
  selectedKey: string | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  keyError: string | null;
  keyConfirm: { key: string; newKey: string; text: string } | null;
}

/** What Settings → Properties reads from the store, and the entry points it runs through (ADR 053). */
interface PropertySettingsDeps {
  core: CoreContext;
  settings: PropertySettingsState;
  schema: () => Schema | null;
  run: (id: string, args?: unknown) => Promise<void>;
  runThen: (id: string, args: unknown, o: Omit<CommandJob, 'run' | 'problem'>) => Promise<void>;
}

type PropertyEdit = { name?: string; options?: { id?: string; label: string; color?: string }[]; showAsChip?: boolean };

export function propertySettings(d: PropertySettingsDeps) {
  const s = d.settings;
  const usageOf = async (schema: Schema, key: string): Promise<PropertyUsageInfo> => {
    const usage = await propertyUsage(d.core, schema, key);
    return { tasks: usage.tasks, views: usage.views.map((v) => v.name), optionCounts: usage.optionCounts };
  };

  async function select(key: string) {
    const schema = d.schema();
    if (!schema || !allProperties(schema).some((x) => x.key === key)) return;
    Object.assign(s, { selectedKey: key, preview: null, keyError: null, keyConfirm: null });
    s.usage = await usageOf(schema, key);
  }

  /** Selects a property after a change (its key may have changed), else the first. */
  async function afterChange(key: string | null) {
    const schema = d.schema();
    const all = schema ? allProperties(schema) : [];
    const next = key && all.some((p) => p.key === key) ? key : (all[0]?.key ?? null);
    s.selectedKey = null;
    if (next) await select(next);
  }

  /**
   * R-11 What the panel shows, again, as a step of the refresh (ADR 057): the selected property's usage
   * and an open type-change question. A key that's gone was renamed or deleted: a command here selects
   * what comes next in its `after`.
   */
  async function reload() {
    const schema = d.schema();
    const key = s.selectedKey;
    if (!schema || !key || !allProperties(schema).some((p) => p.key === key)) return;
    s.usage = await usageOf(schema, key);
    const asked = s.preview;
    if (asked) s.preview = await previewTypeChange(d.core, schema, key, asked.type as PropertyDef['type']); // none once the type is changed
  }

  const actions = {
    create: async () => {
      const schema = d.schema();
      if (!schema) return;
      const { key, name } = await newPropertyNames(d.core, schema); // [PROP-24] a key no view uses
      await d.runThen('property.create', { key, name, type: 'text' }, { after: () => afterChange(key) });
    },
    update: (key: string, edit: PropertyEdit) => d.run('property.update', { key, edit }),
    rename: (key: string, newKey: string, confirmed = false) => {
      s.keyConfirm = null;
      return d.runThen('property.rename', { key, newKey, confirmed }, {
        field: (problem) => (s.keyError = problem), after: () => (s.keyConfirm ? undefined : afterChange(newKey)), // [PROP-24] asked first: nothing changed yet
      });
    },
    cancelKeyTakeover: () => void (s.keyConfirm = null),
    previewType: async (key: string, type: string) => {
      const schema = d.schema();
      s.preview = schema ? await previewTypeChange(d.core, schema, key, type as PropertyDef['type']) : null;
    },
    changeType: (key: string, type: string, convert: boolean) => d.run('property.changeType', { key, type, convert }),
    remove: (key: string) => d.runThen('property.delete', { key }, { after: () => afterChange(null) }),
  };
  return { select, afterChange, reload, actions };
}
