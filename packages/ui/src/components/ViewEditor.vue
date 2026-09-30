<script setup lang="ts">
// The view editor (mock: paper-view-editor): Builder and Text tabs over one filter ([UI-20], ADR 034),
// the compiled SQL on request ([UI-41]); Layout and Display sections, drop/add rules with their check, and a live preview
// ([UI-21], [DROP-08]). It holds the draft; the app computes the preview and the rule check.
import { useKeyHint } from '../logic/key-hints';
import type { GroupBy, ViewSort } from '@cinnabar/core';
import {
  BUILTIN_FIELDS, compileFilter, findField, formatFilter, isSql, parseFilter,
  type CompileContext, type Filter, type Op, type SchemaContext,
} from '@cinnabar/filter';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import {
  fromBuilder, newCondition, opLabel, opsFor, toBuilder, type BuilderCondition, type BuilderCustom, type BuilderGroup, type BuilderModel,
} from '../logic/builder';
import {
  ruleActionLabel, ruleActionsFor, ruleFields, ruleFromRow, ruleRow, sqlText, type RuleAction, type RuleRow, type StoredRule,
} from '../logic/editor';
import Icon from './Icon.vue';

export interface ViewDraft {
  name: string;
  filter: Filter;
  sort: ViewSort;
  group_by: GroupBy;
  hierarchy_mode: 'context' | 'flat';
  chip_props: string[];
  drop_rules: StoredRule[];
  pinned: boolean;
}
export interface PreviewRow {
  id: string;
  title: string;
  depth: number;
  /** A context ancestor, shown dimmed, not a match ([UI-43]). */
  context: boolean;
  meta: string;
}
export interface RuleCheck {
  /** The inverter's changes for a new task, minus fields your rules handle. Null: none possible. */
  inferred: RuleRow[] | null;
  /** A new task already matches: nothing needs changing. */
  alreadyMatches: boolean;
  problems: string[];
}

const props = defineProps<{
  mode: 'edit' | 'new';
  initial: ViewDraft;
  ctx: SchemaContext;
  compile: CompileContext;
  preview: { count: number; rows: PreviewRow[] } | null;
  check: RuleCheck | null;
  /** Properties that can be shown as row chips. */
  chipOptions: { key: string; name: string }[];
  /** A save that was refused. */
  error?: string | null | undefined;
  initialTab?: 'builder' | 'text' | undefined;
  /** Built-in views are always in the sidebar. */
  builtin?: boolean | undefined;
  /** [UI-67] A view was clicked in the sidebar while there are unsaved changes: ask (the view's name as it was). */
  leaving?: string | null | undefined;
}>();
const emit = defineEmits<{
  /** The draft, whenever it is valid (for the preview and rule check). */
  change: [draft: ViewDraft];
  save: [draft: ViewDraft];
  cancel: [];
  /** [UI-67] Whether there are changes that weren't saved. */
  dirty: [dirty: boolean];
  /** [UI-67] The answers to "Discard your changes?". */
  stay: [];
  discard: [];
}>();

type Tab = 'builder' | 'text';
const tab = ref<Tab>(props.initialTab ?? 'builder');
/** Drafts are plain JSON; copying through JSON also unwraps reactive proxies. */
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const draft = reactive<ViewDraft>(copy(props.initial));
const builder = ref<BuilderModel>(toBuilder(draft.filter, props.ctx));
const builderError = ref<{ error: string; path: number[] } | null>(null);
const text = ref(formatFilter(draft.filter, props.ctx));
const textError = ref<string | null>(null);
/** [UI-41] Whether the Text tab shows the compiled SQL. */
const showSql = ref(false);
const rules = ref<RuleRow[]>(draft.drop_rules.map((r) => ruleRow(props.ctx, r)));

/** [UI-41] The filter as SQL, with today's values written in (read-only). */
const compiledSql = computed(() => {
  try {
    return sqlText(compileFilter(draft.filter, props.compile));
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
});
const filterText = computed(() => formatFilter(draft.filter, props.ctx));

// ---------------------------------------------------------------- the filter, from any tab

function setFilter(f: Filter) {
  draft.filter = f;
}

function onBuilderChange() {
  const r = fromBuilder(builder.value, props.ctx);
  builderError.value = r.ok ? null : { error: r.error, path: r.path };
  if (r.ok) setFilter(r.filter);
}

function onText(value: string) {
  text.value = value;
  const r = parseFilter(value, props.ctx);
  textError.value = r.ok ? null : r.error.message;
  if (r.ok) setFilter(r.filter);
}

function selectTab(next: Tab) {
  // Other tabs start from the last valid filter.
  if (next === 'builder') {
    builder.value = toBuilder(draft.filter, props.ctx);
    builderError.value = null;
  } else {
    text.value = filterText.value;
    textError.value = null;
  }
  tab.value = next;
}

// ---------------------------------------------------------------- builder rows

const FILTER_FIELDS = computed(() => [
  ...BUILTIN_FIELDS.filter((f) => !['do_time', 'parent_id', 'depth', 'created_by', 'updated_by', 'open_child_count'].includes(f.name)).map((f) => ({ name: f.name, label: fieldLabel(f.name) })),
  ...props.ctx.properties.map((p) => ({ name: p.key, label: p.name ?? p.key })), // custom properties by name; the key is stored
]);
function fieldLabel(name: string) {
  const labels: Record<string, string> = {
    title: 'Title', notes: 'Notes', status: 'Status', completed_at: 'Completed', do_date: 'Do date', due_date: 'Due date', deadline: 'Deadline',
    tags: 'Tags', created_at: 'Created', updated_at: 'Updated', child_count: 'Subtasks', parent_id: 'Parent',
  };
  return labels[name] ?? name;
}
const typeOf = (field: string) => findField(props.ctx, field)?.type ?? 'text';
const isCustomSql = (item: BuilderCustom) => isSql(item.node);
const errorAt = (path: number[]) => builderError.value && builderError.value.path.join('.') === path.join('.') ? builderError.value.error : null;

function setField(c: BuilderCondition, field: string) {
  Object.assign(c, newCondition(props.ctx, field));
  onBuilderChange();
}
function setOp(c: BuilderCondition, op: Op) {
  c.op = op;
  onBuilderChange();
}
function setValue(c: BuilderCondition, value: string) {
  c.value = value;
  onBuilderChange();
}
function addCondition(group?: BuilderGroup) {
  (group ? group.items : builder.value.items).push(newCondition(props.ctx));
  onBuilderChange();
}
function addGroup() {
  builder.value.items.push({ kind: 'group', mode: 'any', items: [newCondition(props.ctx, 'tags')] });
  onBuilderChange();
}
function removeItem(i: number, group?: BuilderGroup) {
  if (group) group.items.splice(i, 1);
  else builder.value.items.splice(i, 1);
  onBuilderChange();
}
const needsValue = (op: Op) => op !== 'is_empty' && op !== 'not_empty';
const valuePlaceholder = (c: BuilderCondition) =>
  ({ date: 'today, this_week, next 7d…', tags: 'work, vps', select: 'P2', duration: '1h', number: '0', status: 'open' } as Record<string, string>)[typeOf(c.field)] ?? 'value';

// ---------------------------------------------------------------- display

const GROUPS: { value: string; label: string }[] = [
  { value: '', label: 'None' }, { value: 'root', label: 'Top-level task' }, { value: 'do_date', label: 'Do date' },
  { value: 'due_date', label: 'Due date' }, { value: 'deadline', label: 'Deadline' },
];
const groupValue = computed(() => (draft.group_by === null ? '' : draft.group_by.by === 'root' ? 'root' : draft.group_by.field));
function setGroup(v: string) {
  draft.group_by = v === '' ? null : v === 'root' ? { by: 'root' } : { by: 'field', field: v };
}
const SORT_FIELDS = computed(() => [
  ...['do_date', 'due_date', 'deadline', 'title', 'status', 'created_at', 'updated_at', 'completed_at'].map((n) => ({ name: n, label: fieldLabel(n) })),
  ...props.ctx.properties.map((p) => ({ name: p.key, label: p.name ?? p.key })), // custom properties by name; the key is stored
]);
const sortFields = computed(() => (draft.sort.kind === 'fields' ? draft.sort.fields : []));
/** [VIEW-11] "Sort subtasks too" (on unless turned off), kept across edits to the sort fields. */
const sortsSubtasks = computed(() => draft.sort.kind !== 'fields' || draft.sort.subtasks !== false);
const keepSubtasks = () => (sortsSubtasks.value ? {} : { subtasks: false });
function addSort() {
  const used = new Set(sortFields.value.map((f) => f.field));
  const next = SORT_FIELDS.value.find((f) => !used.has(f.name));
  if (next) draft.sort = { kind: 'fields', fields: [...sortFields.value, { field: next.name, dir: 'asc' }], ...keepSubtasks() };
}
function setSort(i: number, patch: Partial<{ field: string; dir: 'asc' | 'desc' }>) {
  draft.sort = { kind: 'fields', fields: sortFields.value.map((f, j) => (j === i ? { ...f, ...patch } : f)), ...keepSubtasks() };
}
function removeSort(i: number) {
  const fields = sortFields.value.filter((_, j) => j !== i);
  draft.sort = fields.length ? { kind: 'fields', fields, ...keepSubtasks() } : { kind: 'manual' };
}
function setSortsSubtasks(on: boolean) {
  draft.sort = { kind: 'fields', fields: sortFields.value, ...(on ? {} : { subtasks: false }) };
}
function toggleChip(key: string, on: boolean) {
  draft.chip_props = on ? [...draft.chip_props, key] : draft.chip_props.filter((k) => k !== key);
}

// ---------------------------------------------------------------- drop/add rules

const RULE_FIELDS = computed(() => ruleFields(props.ctx));
const ruleType = (field: string) => RULE_FIELDS.value.find((f) => f.name === field)?.type ?? 'text';
const ruleLabel = (field: string) => RULE_FIELDS.value.find((f) => f.name === field)?.label ?? fieldLabel(field);
const parsedRules = computed(() => rules.value.map((r) => ruleFromRow(props.ctx, r)));
watch(parsedRules, (parsed) => {
  if (parsed.every((p) => p.ok)) draft.drop_rules = parsed.map((p) => (p as { ok: true; rule: StoredRule }).rule);
});
function addRule() {
  const used = new Set(rules.value.map((r) => r.field));
  const field = RULE_FIELDS.value.find((f) => !used.has(f.name))?.name ?? 'do_date';
  rules.value.push({ field, action: ruleActionsFor(ruleType(field))[0] as RuleAction, value: '' });
}
function setRuleField(r: RuleRow, field: string) {
  r.field = field;
  r.action = ruleActionsFor(ruleType(field))[0] as RuleAction;
  r.value = '';
}

// ---------------------------------------------------------------- validity and saving

const filterError = computed(() => (tab.value === 'builder' ? builderError.value?.error : textError.value) ?? null);
const ruleError = computed(() => parsedRules.value.find((p) => !p.ok) as { ok: false; error: string } | undefined);
/** [DROP-08] Rules you wrote must work; a view without rules that can't place tasks just isn't a drop target. */
const blocking = computed(() => draft.drop_rules.length > 0 && (props.check?.problems.length ?? 0) > 0);
const canSave = computed(() => draft.name.trim() !== '' && !filterError.value && !ruleError.value && !blocking.value);

const snapshot = (): ViewDraft => copy(draft);
/** [UI-67] Changed since it opened, including text or rules that don't parse yet. */
const initialJson = JSON.stringify(props.initial);
const dirty = computed(() => JSON.stringify(draft) !== initialJson || textError.value !== null || builderError.value !== null || ruleError.value !== undefined);
watch(dirty, (d) => emit('dirty', d), { immediate: true });
// "Keep editing" takes the focus when the question appears.
const stayButton = ref<HTMLButtonElement>();
watch(() => props.leaving, (l) => l != null && void nextTick(() => stayButton.value?.focus()));
watch(draft, () => {
  if (!filterError.value && !ruleError.value) emit('change', snapshot());
}, { deep: true, immediate: true });

function save() {
  if (canSave.value) emit('save', snapshot());
}
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    save();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    if (props.leaving != null) emit('stay'); // [UI-67] Esc keeps editing while the question is open
    else emit('cancel');
  }
}
const root = ref<HTMLElement>();
onMounted(async () => {
  await nextTick();
  root.value?.querySelector<HTMLElement>(tab.value === 'text' ? 'textarea' : '.name')?.focus();
});
const moreCount = computed(() => (props.preview ? Math.max(0, props.preview.count - props.preview.rows.filter((r) => !r.context).length) : 0));
const hint = useKeyHint(); // [UI-61]
</script>

<template>
  <div ref="root" class="editor" role="form" :aria-label="mode === 'new' ? 'New view' : 'Edit view'" @keydown="onKeydown">
    <div class="main">
      <header class="top">
        <div class="glyph"><Icon name="filter" :size="20" /></div>
        <div class="heading">
          <div class="eyebrow">{{ mode === 'new' ? 'New view' : 'Edit view' }}</div>
          <input v-model="draft.name" class="name" aria-label="View name" placeholder="View name" />
        </div>
        <label class="pin">
          <span>Pin to sidebar</span>
          <input v-model="draft.pinned" type="checkbox" role="switch" class="switch" aria-label="Pin to sidebar" />
        </label>
      </header>

      <div class="tabbar">
        <div class="tabs" role="tablist" aria-label="Filter editor">
          <button
            v-for="[k, label] in ([['builder', 'Builder'], ['text', 'Text']] as const)"
            :key="k" type="button" role="tab" class="tab" :class="{ on: tab === k }" :aria-selected="tab === k" @click="selectTab(k)"
          >
            {{ label }}
          </button>
        </div>
      </div>

      <section class="card" aria-label="Filter">
        <div class="label">Filter</div>

        <template v-if="tab === 'builder'">
          <div class="line">
            Show tasks matching
            <select v-model="builder.mode" class="pill" aria-label="Match" @change="onBuilderChange"><option value="all">all</option><option value="any">any</option></select>
            of:
          </div>
          <template v-for="(item, i) in builder.items" :key="i">
            <div v-if="item.kind === 'group'" class="group">
              <div class="line">
                <select v-model="item.mode" class="pill" aria-label="Group match" @change="onBuilderChange"><option value="all">all</option><option value="any">any</option></select>
                of:
                <button type="button" class="x" aria-label="Remove group" @click="removeItem(i)"><Icon name="close" :size="14" /></button>
              </div>
              <template v-for="(c, j) in item.items" :key="j">
                <div class="cond">
                  <template v-if="c.kind === 'condition'">
                    <select :value="c.field" class="pill" aria-label="Field" @change="setField(c, ($event.target as HTMLSelectElement).value)">
                      <option v-for="f in FILTER_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
                    </select>
                    <select :value="c.op" class="pill" aria-label="Operator" @change="setOp(c, ($event.target as HTMLSelectElement).value as Op)">
                      <option v-for="op in opsFor(ctx, c.field)" :key="op" :value="op">{{ opLabel(typeOf(c.field), op) }}</option>
                    </select>
                    <input v-if="needsValue(c.op)" :value="c.value" class="pill value" aria-label="Value" :placeholder="valuePlaceholder(c)" @input="setValue(c, ($event.target as HTMLInputElement).value)" />
                    <span v-if="ctx.properties.some((p) => p.key === c.field)" class="kind">custom · {{ typeOf(c.field).replace('_', '-') }}</span>
                  </template>
                  <code v-else class="custom">{{ isCustomSql(c) ? 'custom SQL: ' : '' }}{{ c.text }}</code>
                  <button type="button" class="x" aria-label="Remove condition" @click="removeItem(j, item)"><Icon name="close" :size="14" /></button>
                </div>
                <div v-if="errorAt([i, j])" class="err" role="alert">{{ errorAt([i, j]) }}</div>
              </template>
              <button type="button" class="add" @click="addCondition(item)">+ Add condition</button>
            </div>
            <template v-else>
              <div class="cond">
                <template v-if="item.kind === 'condition'">
                  <select :value="item.field" class="pill" aria-label="Field" @change="setField(item, ($event.target as HTMLSelectElement).value)">
                    <option v-for="f in FILTER_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
                  </select>
                  <select :value="item.op" class="pill" aria-label="Operator" @change="setOp(item, ($event.target as HTMLSelectElement).value as Op)">
                    <option v-for="op in opsFor(ctx, item.field)" :key="op" :value="op">{{ opLabel(typeOf(item.field), op) }}</option>
                  </select>
                  <input v-if="needsValue(item.op)" :value="item.value" class="pill value" aria-label="Value" :placeholder="valuePlaceholder(item)" @input="setValue(item, ($event.target as HTMLInputElement).value)" />
                  <span v-if="ctx.properties.some((p) => p.key === item.field)" class="kind">custom · {{ typeOf(item.field).replace('_', '-') }}</span>
                </template>
                <code v-else class="custom">{{ isCustomSql(item) ? 'custom SQL: ' : '' }}{{ item.text }}</code>
                <button type="button" class="x" aria-label="Remove condition" @click="removeItem(i)"><Icon name="close" :size="14" /></button>
              </div>
              <div v-if="errorAt([i])" class="err" role="alert">{{ errorAt([i]) }}</div>
            </template>
          </template>
          <div class="adds">
            <button type="button" class="add" @click="addCondition()">+ Add condition</button>
            <button type="button" class="add" @click="addGroup()">+ Add group</button>
          </div>
        </template>

        <template v-else-if="tab === 'text'">
          <textarea :value="text" class="code" rows="3" aria-label="Filter text" spellcheck="false" @input="onText(($event.target as HTMLTextAreaElement).value)" />
          <div v-if="textError" class="err" role="alert">{{ textError }}</div>
          <!-- [UI-41] The compiled SQL, to read and copy from; raw SQL is written in the text as sql:"…". -->
          <button type="button" class="add show-sql" :aria-expanded="showSql ? 'true' : 'false'" @click="showSql = !showSql">{{ showSql ? 'Hide SQL' : 'Show SQL' }}</button>
          <template v-if="showSql">
            <pre class="code" aria-label="Compiled SQL">{{ compiledSql }}</pre>
            <p class="note">The filter as SQL over tasks_v, with dates filled in as of today; “today” is worked out again each time the view is shown.</p>
          </template>
        </template>
      </section>

      <section v-if="tab === 'builder'" aria-label="As text">
        <div class="label">As text</div>
        <code class="code as-text">{{ filterText || 'All tasks' }}</code>
      </section>

      <div class="columns">
        <section aria-label="Layout">
          <div class="label">Layout</div>
          <div class="field">
            <span>Show as</span>
            <div class="seg">
              <button type="button" class="on" aria-pressed="true">List</button>
              <button type="button" disabled>Board · later</button>
              <button type="button" disabled>Calendar · later</button>
            </div>
          </div>
          <label class="field">
            <span>Group by</span>
            <select :value="groupValue" class="pill" aria-label="Group by" @change="setGroup(($event.target as HTMLSelectElement).value)">
              <option v-for="g in GROUPS" :key="g.value" :value="g.value">{{ g.label }}</option>
            </select>
          </label>
          <div class="field top">
            <span>Sort</span>
            <div class="sorts">
              <span v-if="!sortFields.length" class="mute">Manual</span>
              <span v-for="(s, i) in sortFields" :key="i" class="sort">
                <select :value="s.field" class="pill" :aria-label="`Sort ${i + 1}`" @change="setSort(i, { field: ($event.target as HTMLSelectElement).value })">
                  <option v-for="f in SORT_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
                </select>
                <button type="button" class="pill" :aria-label="`Sort ${i + 1} direction`" @click="setSort(i, { dir: s.dir === 'asc' ? 'desc' : 'asc' })">{{ s.dir === 'asc' ? '↑' : '↓' }}</button>
                <button type="button" class="x" :aria-label="`Remove sort ${i + 1}`" @click="removeSort(i)"><Icon name="close" :size="12" /></button>
              </span>
              <button type="button" class="add" @click="addSort">+ Sort</button>
              <label v-if="sortFields.length" class="subtasks">
                <input type="checkbox" :checked="sortsSubtasks" @change="setSortsSubtasks(($event.target as HTMLInputElement).checked)" />
                Sort subtasks too
              </label>
            </div>
          </div>
          <label class="field">
            <span>Hierarchy</span>
            <select v-model="draft.hierarchy_mode" class="pill" aria-label="Hierarchy">
              <option value="context">Matches in context</option>
              <option value="flat">Flat list</option>
            </select>
          </label>
        </section>

        <section aria-label="Show on each row">
          <div class="label">Show on each row</div>
          <div class="chips">
            <label v-for="p in chipOptions" :key="p.key" class="check">
              <input type="checkbox" :checked="draft.chip_props.includes(p.key)" @change="toggleChip(p.key, ($event.target as HTMLInputElement).checked)" />
              {{ p.name }}
            </label>
            <span v-if="!chipOptions.length" class="mute">No properties yet.</span>
          </div>
        </section>
      </div>
    </div>

    <aside class="side">
      <section class="preview" aria-label="Live preview">
        <div class="preview-head"><span class="label">Live preview</span><span class="mute">{{ preview ? `${preview.count} tasks` : '…' }}</span></div>
        <template v-if="preview">
          <div v-for="r in preview.rows" :key="r.id" class="prow" :class="{ context: r.context }" :style="{ paddingLeft: `${r.depth * 32}px` }">
            <span class="circle" />
            <span class="ptitle">{{ r.title }}</span>
            <span class="meta">{{ r.meta }}</span>
          </div>
          <div v-if="moreCount" class="mute more">+ {{ moreCount }} more</div>
        </template>
      </section>

      <section class="rules" aria-label="Drop rules">
        <div class="label">When a task is added or dropped here</div>
        <template v-if="check">
          <div v-for="(r, i) in check.inferred ?? []" :key="`i${i}`" class="rule">
            <span class="pill static">{{ ruleLabel(r.field) }}</span>
            <span class="pill static">{{ ruleActionLabel(r.action) }}</span>
            <span v-if="r.value" class="pill static" :title="r.value">{{ r.value }}</span>
            <span class="tag">inferred</span>
          </div>
        </template>
        <div v-for="(r, i) in rules" :key="`r${i}`" class="rule">
          <select :value="r.field" class="pill" aria-label="Rule field" @change="setRuleField(r, ($event.target as HTMLSelectElement).value)">
            <option v-for="f in RULE_FIELDS" :key="f.name" :value="f.name">{{ f.label }}</option>
          </select>
          <select v-model="r.action" class="pill" aria-label="Rule action">
            <option v-for="a in ruleActionsFor(ruleType(r.field))" :key="a" :value="a">{{ ruleActionLabel(a) }}</option>
          </select>
          <input v-if="r.action !== 'clear'" v-model="r.value" class="pill value" aria-label="Rule value" placeholder="today, end_of_week…" />
          <span class="tag yours">yours</span>
          <button type="button" class="x" aria-label="Remove rule" @click="rules.splice(i, 1)"><Icon name="close" :size="14" /></button>
        </div>
        <button type="button" class="add" @click="addRule">+ Add rule</button>
        <div v-if="ruleError" class="err" role="alert">{{ ruleError.error }}</div>
        <template v-else-if="check">
          <div v-if="check.problems.length" :class="blocking ? 'err' : 'mute'" role="status">
            <template v-if="blocking">{{ check.problems[0] }}</template>
            <template v-else-if="check.inferred === null">Tasks can’t be added or dropped here (nothing can be inferred). Add a rule to make it a drop target.</template>
            <template v-else>{{ check.problems[0] }}</template>
          </div>
          <div v-else class="ok" role="status">
            <Icon name="check" :size="14" />
            {{ check.alreadyMatches ? 'A new task already matches this view.' : 'A task changed by these rules will match this view.' }}
          </div>
        </template>
      </section>

      <div v-if="error" class="err" role="alert">{{ error }}</div>
      <!-- [UI-67] A view was clicked in the sidebar: ask before dropping the changes. -->
      <div v-if="leaving != null" class="leaving" role="alertdialog" aria-label="Unsaved changes">
        <p>{{ mode === 'new' ? 'Discard this new view?' : `Discard your changes to “${leaving}”?` }}</p>
        <div class="actions">
          <button ref="stayButton" type="button" class="button" @click="emit('stay')">Keep editing</button>
          <button type="button" class="button danger" @click="emit('discard')">Discard</button>
        </div>
      </div>
      <div v-else class="actions">
        <button type="button" class="button" :title="hint('Cancel', 'keys:Escape')" @click="emit('cancel')">Cancel</button>
        <button type="button" class="button primary" :disabled="!canSave" :title="hint('Save view', 'keys:Mod+Enter')" @click="save">Save view</button>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.editor {
  display: flex;
  flex: 1;
  min-height: 0;
  height: 100%;
}

.main {
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding: 40px 48px;
}

.side {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 440px;
  flex-shrink: 0;
  overflow: auto;
  padding: 40px 28px 24px;
  border-left: 1px solid var(--line);
  background: var(--pane);
}

.top {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 24px;
}

.glyph {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  color: var(--ok);
}

.heading {
  flex: 1;
  min-width: 0;
}

.eyebrow,
.label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.label {
  margin-bottom: 12px;
}

.name {
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 34px;
  font-weight: 500;
  outline: none;
}

.pin {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--mute);
  font-size: 14px;
}

.switch {
  appearance: none;
  position: relative;
  width: 40px;
  height: 22px;
  margin: 0;
  border-radius: 11px;
  background: var(--line);
  cursor: pointer;
}

.switch::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--bg);
  transition: left 0.12s;
}

.switch:checked {
  background: var(--acc);
}

.switch:checked::after {
  left: 21px;
}

.tabbar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.tabs,
.seg {
  display: flex;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--chip);
}

.tab,
.seg button {
  height: 28px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--radius-control);
  background: none;
  color: var(--mute);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}

.tab.on,
.seg .on {
  background: var(--bg);
  color: var(--ink);
  font-weight: 600;
}

.seg button {
  white-space: nowrap;
}

.seg button:disabled {
  cursor: default;
}

.mute,
.note {
  font-size: 13px;
  color: var(--mute);
}

.card {
  margin-bottom: 20px;
  padding: 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--bg);
}

.line,
.cond,
.rule {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 14px;
}

.group {
  margin: 4px 0 12px;
  padding: 14px;
  border-radius: var(--radius-row);
  background: var(--chip);
}

.pill:focus {
  outline: 2px solid var(--acc);
  outline-offset: -2px; /* inside the border, so it never runs into the control next to it */
}

.pill {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--ink);
  font: inherit;
  font-size: 14px;
}

.pill.value {
  width: 160px;
}

.rule {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr) auto auto;
}

.rule .pill {
  padding: 0 6px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}

.rule .tag {
  grid-column: 4;
}

.rule .x {
  grid-column: 5;
}

.pill.static {
  display: block;
  line-height: 30px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.kind,
.tag {
  font-size: 12px;
  color: var(--mute);
}

.tag {
  margin-left: auto;
}

.tag.yours {
  color: var(--acc);
}

.custom {
  padding: 6px 10px;
  border-radius: var(--radius-control);
  background: var(--chip);
  font-family: var(--font-mono);
  font-size: 13px;
}

.x {
  display: flex;
  margin-left: auto;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--mute);
  cursor: pointer;
}

.rule .x {
  margin-left: 0;
}

.add {
  padding: 0;
  border: 0;
  background: none;
  color: var(--acc);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.adds {
  display: flex;
  gap: 24px;
  margin-top: 6px;
}

.err {
  margin: -4px 0 10px;
  font-size: 13px;
  color: var(--red);
}

.ok {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--ok);
}

.code {
  display: block;
  box-sizing: border-box;
  width: 100%;
  margin: 0 0 8px;
  padding: 12px 16px;
  border: 1px solid var(--line);
  border-radius: var(--radius-row);
  background: var(--chip);
  color: var(--ink);
  font-family: var(--font-mono);
  font-size: 14px;
  white-space: pre-wrap;
  word-break: break-word;
  resize: vertical;
}

.as-text {
  margin-bottom: 24px;
}

.columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 32px;
}

.field {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 44px;
  font-size: 14px;
}

.field > span:first-child {
  width: 130px;
  flex-shrink: 0;
  color: var(--mute);
}

/* A field whose control wraps onto more lines (Sort): the label sits beside the first line. */
.field.top {
  align-items: flex-start;
  padding-top: 6px;
}

.field.top > span:first-child {
  line-height: 32px;
}

.subtasks {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--mute);
}

.sorts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sort {
  display: flex;
  align-items: center;
  gap: 6px;
}

.chips {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.check input {
  accent-color: var(--acc);
}

.preview {
  flex: 1;
}

.preview-head {
  display: flex;
  justify-content: space-between;
}

.prow {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}

.prow.context {
  color: var(--mute);
}

.circle {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border: 1.5px solid var(--mute);
  border-radius: 50%;
}

.ptitle {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  font-size: 12px;
  color: var(--mute);
}

.more {
  margin-top: 10px;
}

.rules {
  padding: 16px 14px;
  border-radius: var(--radius-row);
  background: var(--chip);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.button {
  height: 40px;
  padding: 0 20px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--bg);
  color: var(--ink);
  font: inherit;
  font-size: 15px;
  cursor: pointer;
}

.button.primary {
  border-color: var(--acc);
  background: var(--acc);
  color: var(--bg);
  font-weight: 600;
}

.button:disabled {
  opacity: 0.5;
  cursor: default;
}

.button.danger {
  border-color: var(--red);
  background: var(--red);
  color: var(--bg);
  font-weight: 600;
}

.leaving {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--red);
  border-radius: 10px;
  background: var(--pane);
}

.leaving p {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
</style>
