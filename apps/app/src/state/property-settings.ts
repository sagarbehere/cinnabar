// Settings → Properties ([PROP-03], [PROP-04]): the selected property, its usage ([PROP-11]), an open
// type-change question ([PROP-09]) and a key takeover's question ([PROP-24]), and what its fields and
// buttons run. The refresh reloads what it shows while it's open (ADR 057, R-11). The selection is the
// property's id (§4 rule 5), so a rename, here or on another device, keeps it.
import {
  allProperties,
  findProperty,
  previewTypeChange,
  propertyUsage,
  type CodeSentence,
  type PropertyDef,
  type Schema,
} from '@cinnabar/core';
import { isSettingsField, type PropertyType, type PropId, type SettingsField } from '@cinnabar/filter';
import { builtinPropertyRows, type PropertyUsageInfo, type TypePreview } from '@cinnabar/ui/logic';
import type { SectionDeps } from '../runner';

interface PropertySettingsState {
  /** The selected property's id. */
  selectedProperty: PropId | null;
  /** ADR 206: the selected built-in field, by its catalogue name; never beside a selected property. */
  selectedBuiltin: SettingsField | null;
  usage: PropertyUsageInfo | null;
  preview: TypePreview | null;
  keyError: string | null;
  keyConfirm: { id: PropId; newKey: string; text: CodeSentence } | null;
}

/** What Settings → Properties reads from the store, and the entry points it runs through (ADR 053). */
interface PropertySettingsDeps extends SectionDeps {
  enqueue: (job: () => Promise<void>, name: string) => Promise<void>;
  settings: PropertySettingsState;
  schema: () => Schema | null;
  /** [UI-87] The cursor chose another property by itself: the shown one went (`settings-panel.ts`). */
  shownItemGone: () => void;
}

/** The selected property's key, if it is still there. */
export const selectedKey = (schema: Schema | null, id: PropId | null) =>
  schema && id ? (findProperty(schema, id, { flagged: true, hidden: false })?.key ?? null) : null;

/** ADR 206: a built-in field's place in the cursor's list, apart from any property's id. */
const BUILTIN_PREFIX = 'builtin:';

/** How many tasks and which views use a property, and how many tasks have each option, as the panel shows them. */
async function usageOf(d: Pick<PropertySettingsDeps, 'core'>, schema: Schema, id: PropId): Promise<PropertyUsageInfo> {
  const usage = await propertyUsage(d.core, schema, id);
  return { tasks: usage.tasks, views: usage.views.map((v) => v.name), optionCounts: usage.optionCounts };
}

/** What the panel's fields and buttons run. */
function propertyActions(
  d: PropertySettingsDeps,
  select: (id: PropId) => Promise<void>,
  selectBuiltin: (field: SettingsField) => unknown,
) {
  const s = d.settings;
  const actions = {
    // A click: queued (ADR 055), so a pending command's follow-up can't override it ([CMD-47]).
    select: (id: PropId) => d.post(() => select(id), 'Select a property'),
    selectBuiltin: (field: SettingsField) => d.post(async () => void selectBuiltin(field), 'Select a built-in field'),
    rename: (id: PropId, newKey: string, confirmed = false) => {
      s.keyConfirm = null;
      return d.runThen('property.rename', { id, newKey, confirmed }, { field: (problem) => (s.keyError = problem) });
    },
    cancelKeyTakeover: () => void (s.keyConfirm = null),
    // A read of storage: a job (ADR 127), so it reads the schema the commands before it left.
    previewType: (id: PropId, type: PropertyType) =>
      d.enqueue(async () => {
        const schema = d.schema();
        s.preview = schema ? await previewTypeChange(d.core, schema, id, type) : null;
      }, 'Preview a type change'),
  };
  return actions;
}

export function propertySettings(d: PropertySettingsDeps) {
  const s = d.settings;
  /** Selects a property by id (ADR 125: the panel names properties by id). */
  async function select(id: PropId) {
    const schema = d.schema();
    const p = schema && findProperty(schema, id, { flagged: true, hidden: false }); // Settings lists flagged ones too ([PROP-22])
    if (!schema || !p) return;
    Object.assign(s, {
      selectedProperty: p.id,
      selectedBuiltin: null,
      preview: null,
      keyError: null,
      keyConfirm: null,
    });
    s.usage = await usageOf(d, schema, id);
  }

  /** ADR 206: selects a built-in field, which opens its panel; no usage, no type question. */
  const selectBuiltin = (field: SettingsField) =>
    Object.assign(s, {
      selectedProperty: null,
      selectedBuiltin: field,
      usage: null,
      preview: null,
      keyError: null,
      keyConfirm: null,
    });

  /** [PROP-19] [UI-74] The selected row: your properties by id, then the built-in fields by name (ADR 206). */
  const cursor = d.listCursor({
    items: () => {
      const schema = d.schema();
      return schema
        ? [...allProperties(schema).map((p) => p.id), ...builtinPropertyRows().map((r) => `${BUILTIN_PREFIX}${r.id}`)]
        : [];
    },
    selected: () => s.selectedProperty ?? (s.selectedBuiltin === null ? null : `${BUILTIN_PREFIX}${s.selectedBuiltin}`),
    choose: async (id) => {
      // The cursor's ids are plain text: a built-in field's name, or resolved back to the property, not cast.
      const schema = d.schema();
      const builtin = id?.startsWith(BUILTIN_PREFIX) ? id.slice(BUILTIN_PREFIX.length) : undefined;
      if (builtin !== undefined && isSettingsField(builtin)) selectBuiltin(builtin);
      else {
        const p = schema && id !== null ? findProperty(schema, id, { flagged: true, hidden: false }) : undefined;
        if (p) await select(p.id);
        else Object.assign(s, { selectedProperty: null, selectedBuiltin: null, usage: null, preview: null });
      }
      d.shownItemGone();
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
    s.usage = await usageOf(d, schema, id);
    const asked = s.preview;
    if (asked) s.preview = await previewTypeChange(d.core, schema, id, asked.type as PropertyDef['type']); // none once the type is changed
  }

  const actions = propertyActions(d, select, selectBuiltin);
  return { select, reload, move: (delta: number) => cursor.move(delta), actions };
}
