<script setup lang="ts">
// [UI-68] [CMD-41] [CMD-43] A text field that reads quick entry as you type (ADR 039): recognised
// parts are tinted, a line under it says what Enter will create, and `/` and `#` open completion
// lists. The tints are drawn by a mirror of the text behind the input, whose own text is transparent.
// [UI-70] [CMD-44] Editing a task in its row (ADR 040): the saved title stays text, and the task's own
// fields are tints after the text, reached with ArrowRight and removed with Backspace or Delete.
import { COMPLETION_KEYS, ESCAPE, FIELD_TINT_KEYS, KEEP_TEXT_KEYS, keyName, parseQuickEntry, TO_FIELDS_KEYS, previewRowEdit, type PropertyDef, type QuickEntry } from '@cinnabar/core';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { clearOf, completionAt, quickSummary, type Completion, type CompletionItem, type OwnTint, type RowOwn } from '../logic/quick-entry';
import { bindKeys, chooseKeys, everyKey, firstOf, useFieldKeys } from '../logic/keymap';
import QuickEntrySummary from './QuickEntrySummary.vue';
import QuickEntryText from './QuickEntryText.vue';

const props = defineProps<{
  modelValue: string;
  placeholder?: string | undefined;
  label: string;
  properties: readonly PropertyDef[];
  /** Existing tags, for completion. */
  tags: readonly string[];
  /** YYYY-MM-DD. */
  today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday: where "next week" starts. */
  weekStart: number;
  /** More ids for the input's aria-describedby (e.g. a key hint). */
  describedBy?: string | undefined;
  /** [CMD-44] Editing a task: its saved title, which is never read for fields while its words are unchanged. */
  saved?: string | undefined;
  /** [UI-70] Editing a task: its own values, and their tints shown after the text (read once, when the field opens). */
  own?: RowOwn | undefined;
}>();
const emit = defineEmits<{
  'update:modelValue': [text: string];
  /** The text as read, after every change. */
  parsed: [q: QuickEntry];
}>();

const input = ref<HTMLInputElement | null>(null);
const mirror = ref<HTMLElement | null>(null);
const scroll = ref(0);
const caret = ref(0);
const uid = `qe-${Math.random().toString(36).slice(2, 8)}`;

// ---------------------------------------------------------------- parts kept as text ([CMD-41])

/**
 * A part kept as text, with its words: it stays kept only while they're unchanged. `saved`: a word
 * of the saved title ([CMD-44]), not something the user chose to keep.
 */
const literal = ref<{ start: number; end: number; text: string; saved?: boolean }[]>([]);
if (props.saved) {
  for (const m of props.saved.matchAll(/\S+/g)) literal.value.push({ start: m.index, end: m.index + m[0].length, text: m[0], saved: true });
}
/** Moves the kept parts along with an edit; drops those whose words changed. */
function followEdit(before: string, after: string) {
  let p = 0;
  while (p < before.length && p < after.length && before[p] === after[p]) p++;
  let s = 0;
  while (s < before.length - p && s < after.length - p && before[before.length - 1 - s] === after[after.length - 1 - s]) s++;
  const delta = after.length - before.length;
  const word = (i: number) => /\S/.test(after[i] ?? '');
  literal.value = literal.value
    .map((l) => (l.start >= before.length - s ? { ...l, start: l.start + delta, end: l.end + delta } : l))
    .filter((l) => after.slice(l.start, l.end) === l.text && !word(l.start - 1) && !word(l.end));
}

const parsed = computed(() => parseQuickEntry(props.modelValue, { properties: props.properties, today: props.today, weekStart: props.weekStart, literal: literal.value }));
watch(parsed, (q) => emit('parsed', q), { immediate: true });
watch(() => props.modelValue, (now, was) => {
  if (now === '') literal.value = [];
  else followEdit(was ?? '', now);
}, { flush: 'sync' });

const kept = computed(() => literal.value.filter((l) => !l.saved).map((l) => l.text));

// ---------------------------------------------------------------- the task's own fields ([UI-70])

const editing = props.saved !== undefined;
/** The own fields not removed yet. A refresh doesn't change them ([UI-53]). */
const ownLeft = ref<OwnTint[]>([...(props.own?.tints ?? [])]);
/** The highlighted tint (→ from the end of the text), or -1: the caret is in the text. */
const ownAt = ref(-1);
const removedAny = computed(() => ownLeft.value.length < (props.own?.tints.length ?? 0));
/** [CMD-44] What Enter will save, by core's rule, and which tints a typed value replaces. */
const preview = computed(() => previewRowEdit({ own: props.own?.values ?? { tags: [], props: {} }, inherited: props.own?.inherited ?? {} }, { values: parsed.value.values, clear: clearOf(props.own?.tints ?? [], ownLeft.value) }, props.properties));
const superseded = computed(() => new Set(ownLeft.value.filter((t) => preview.value.replaced.has(t.field)).map((t) => t.id)));
function removeOwn(i: number) {
  ownLeft.value = ownLeft.value.filter((_, k) => k !== i);
  if (ownAt.value >= 0) ownAt.value = ownLeft.value.length ? Math.min(i, ownLeft.value.length - 1) : -1;
}
function caretToEnd() {
  const n = props.modelValue.length;
  input.value?.focus();
  input.value?.setSelectionRange(n, n);
  syncCaret();
}
/** [UI-70] Clicking a tint: it goes, and `/<field> ` at the end of the text opens that field's list. */
function editOwn(i: number) {
  const t = ownLeft.value[i];
  if (!t) return;
  removeOwn(i);
  ownAt.value = -1;
  const text = props.modelValue;
  dismissed.value = false;
  emit('update:modelValue', `${text}${text === '' || text.endsWith(' ') ? '' : ' '}/${t.name} `);
  void nextTick(caretToEnd);
}
/** A click on the line's empty space puts the caret at the end of the text. */
function onLinePointer(e: PointerEvent) {
  if (e.target !== e.currentTarget) return;
  e.preventDefault();
  ownAt.value = -1;
  caretToEnd();
}
/** The editable text's width, so the tints follow it ([UI-70]). */
const textWidth = ref<number | null>(null);
function measure() {
  if (editing) textWidth.value = mirror.value ? mirror.value.scrollWidth + 2 : null;
}
onMounted(measure);
watch(() => props.modelValue, () => void nextTick(measure));

const summary = computed(() => {
  if (!editing) return quickSummary(parsed.value, props.properties, props.today, kept.value);
  const q = parsed.value;
  const title = props.modelValue === props.saved ? props.saved : q.title;
  const changed = removedAny.value || q.spans.some((x) => x.counts) || kept.value.length > 0 || title.trim() === '';
  return quickSummary({ ...q, title, values: preview.value.values }, props.properties, props.today, kept.value, changed);
});
const ownAnnouncement = computed(() => {
  const t = ownLeft.value[ownAt.value];
  return t ? `${t.label}: Backspace removes it` : '';
});

/** [CMD-41] A part recognised by the last edit, while the caret is still at its end. */
let fresh: { start: number; end: number } | null = null;
watch(parsed, (q, was) => {
  const old = new Set((was?.spans ?? []).filter((s) => s.counts).map((s) => `${s.start}:${s.end}`));
  fresh = q.spans.find((s) => s.counts && !old.has(`${s.start}:${s.end}`)) ?? null;
});
function keepAsText(span: { start: number; end: number }) {
  literal.value = [...literal.value, { start: span.start, end: span.end, text: props.modelValue.slice(span.start, span.end) }];
  fresh = null;
}

// ---------------------------------------------------------------- completion ([CMD-43])

const dismissed = ref(false);
const active = ref(0);
const completion = computed<Completion | null>(() => {
  if (dismissed.value || ownAt.value >= 0) return null;
  return completionAt(props.modelValue, caret.value, props.properties, props.tags, { today: props.today, weekStart: props.weekStart });
});
watch(() => completion.value?.items.map((i) => i.id).join('|'), () => (active.value = 0));
watch(active, async (i) => {
  await nextTick();
  document.getElementById(`${uid}-item-${i}`)?.scrollIntoView({ block: 'nearest' });
});
const listEl = ref<HTMLElement | null>(null);
const listPos = ref({ left: 0, top: 0, maxHeight: 360 });
/** Under the word being completed; above the row when there's more room there. */
watch([completion, scroll], async () => {
  if (!completion.value) return;
  await nextTick();
  const anchor = mirror.value?.querySelector<HTMLElement>('.qe-anchor');
  const box = input.value?.getBoundingClientRect();
  if (!anchor || !box) return;
  const left = Math.max(8, Math.min(anchor.getBoundingClientRect().left, window.innerWidth - 330));
  const below = window.innerHeight - box.bottom - 12;
  const above = box.top - 12;
  const height = Math.min(listEl.value?.scrollHeight ?? 360, 360);
  if (height <= below || below >= above) listPos.value = { left, top: box.bottom + 4, maxHeight: Math.min(360, below) };
  else listPos.value = { left, top: box.top - 4 - Math.min(height, above), maxHeight: Math.min(360, above) };
}, { flush: 'post' });

function choose(item: CompletionItem) {
  const c = completion.value;
  if (!c) return;
  const text = props.modelValue;
  const next = text.slice(0, c.start) + item.insert + text.slice(c.end).replace(/^ /, '');
  const at = c.start + item.insert.length;
  emit('update:modelValue', next);
  void nextTick(() => {
    input.value?.setSelectionRange(at, at);
    syncCaret();
  });
}

// ---------------------------------------------------------------- events

function syncCaret() {
  const el = input.value;
  if (!el) return;
  caret.value = el.selectionStart === el.selectionEnd ? (el.selectionStart ?? 0) : -1;
  scroll.value = el.scrollLeft;
}
function onInput(e: Event) {
  dismissed.value = false;
  emit('update:modelValue', (e.target as HTMLInputElement).value);
  void nextTick(syncCaret);
}
/** [UI-70] While a tint is highlighted (`FIELD_TINT_KEYS`): Right and Left move, Backspace or Delete remove it. */
const tintKeys = bindKeys(FIELD_TINT_KEYS, {
  next: () => () => (ownAt.value = Math.min(ownAt.value + 1, ownLeft.value.length - 1)),
  previous: () => () => {
    ownAt.value -= 1;
    if (ownAt.value < 0) caretToEnd();
  },
  remove: () => () => removeOwn(ownAt.value),
});
/**
 * [UI-70] Any other key with a tint highlighted closes it: Enter, Esc and Tab go on to save, cancel or leave as usual (not
 * to a completion list at the end of the text); the rest go back to the end of the text and on to it.
 */
const closeTint = everyKey((keys) => {
  const name = keyName(keys);
  ownAt.value = -1;
  if (name === 'Enter' || name === ESCAPE || name === 'Tab') dismissed.value = true;
  else caretToEnd();
  const then = fieldKeys(keys); // the same press, now in the text: a completion list there takes it
  return then ? then() : false;
});
/** The caret at the end of the text, with the task's own fields after it. */
const beforeTints = () => {
  const el = input.value;
  return ownLeft.value.length > 0 && el?.selectionStart === props.modelValue.length && el.selectionEnd === props.modelValue.length;
};
/** [UI-70] Past the end of the text: the tints (even with a completion list open). */
const toFieldKeys = bindKeys(TO_FIELDS_KEYS, {
  reach: () => (beforeTints() ? () => (ownAt.value = 0) : undefined),
  removeFirst: () => (beforeTints() ? () => removeOwn(0) : undefined),
});
/** [CMD-43] The completion list's keys, while it is open. */
const take = () => () => {
  const item = completion.value?.items[active.value];
  if (item) choose(item);
};
const moveActive = (by: number) => {
  const n = completion.value?.items.length ?? 1;
  active.value = (active.value + by + n) % n;
};
const completionKeys = bindKeys(COMPLETION_KEYS, {
  next: () => () => moveActive(1),
  previous: () => () => moveActive(-1),
  take,
  takeTab: take,
  close: () => () => (dismissed.value = true),
});
/** [CMD-41] Backspace right after a part was read keeps it as text. */
const keepTextKeys = bindKeys(KEEP_TEXT_KEYS, {
  keep: () => {
    const f = fresh;
    const el = input.value;
    return f && el?.selectionStart === f.end && el.selectionEnd === f.end ? () => keepAsText(f) : undefined;
  },
});
const onTint = firstOf(tintKeys, closeTint);
const inListText = firstOf(toFieldKeys, completionKeys);
const inText = firstOf(toFieldKeys, keepTextKeys);
/** [CMD-41] [CMD-43] [UI-70] The field's own keys (ADR 102): the tints, the completion list, Backspace right after a part was read. */
const fieldKeys = chooseKeys(() => (ownAt.value >= 0 ? onTint : completion.value ? inListText : inText));
useFieldKeys('entry-field', () => input.value, fieldKeys);
/** [CMD-41] The tinted part under the pointer, if any. */
function tintAt(e: MouseEvent) {
  const els = mirror.value?.querySelectorAll<HTMLElement>('.qe-tint') ?? [];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const start = Number(el.dataset.start);
      return parsed.value.spans.find((s) => s.start === start && s.counts) ?? null;
    }
  }
  return null;
}
const hovering = ref(false);
function onClick(e: MouseEvent) {
  syncCaret();
  const span = tintAt(e);
  if (span) keepAsText(span);
}

const summaryId = `${uid}-summary`;
const ownId = `${uid}-own`;
const describedBy = computed(() => [props.describedBy, summary.value ? summaryId : undefined, editing && ownLeft.value.length ? ownId : undefined].filter(Boolean).join(' ') || undefined);

defineExpose({ focus: () => input.value?.focus(), select: () => (input.value?.focus(), input.value?.select(), syncCaret()), parsed, ownLeft });
</script>

<template>
  <div class="qe">
    <div class="qe-line" @pointerdown="onLinePointer">
<div class="qe-box" :style="editing && textWidth !== null ? { flex: '0 1 auto', width: `${textWidth}px` } : undefined">
      <div class="qe-mirror" aria-hidden="true">
        <div ref="mirror" class="qe-mirror-text" :style="{ transform: `translateX(${-scroll}px)` }">
          <QuickEntryText :text="modelValue" :spans="parsed.spans" :anchor="completion?.start ?? null" />
        </div>
      </div>
      <input
        ref="input"
        class="qe-input entry-input"
        :value="modelValue"
        :placeholder="placeholder"
        :aria-label="label"
        :aria-describedby="describedBy"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="completion ? 'true' : 'false'"
        :aria-controls="completion ? `${uid}-list` : undefined"
        :aria-activedescendant="completion ? `${uid}-item-${active}` : undefined"
        :title="hovering ? 'Click to keep as text' : undefined"
        spellcheck="false"
        @input="onInput"
        @keyup="syncCaret"
        @click="onClick"
        @select="syncCaret"
        @scroll="syncCaret"
        @mousemove="hovering = tintAt($event) !== null"
        @mouseleave="hovering = false"
        @blur="ownAt = -1"
      />
    </div>
      <!-- [UI-70] The task's own fields. Pressing on one doesn't take the focus from the text. -->
      <span v-if="ownLeft.length" class="qe-own" aria-hidden="true" @pointerdown.prevent>
        <span
          v-for="(t, i) in ownLeft"
          :key="t.id"
          class="qe-tint qe-own-tint"
          :class="{ on: i === ownAt, gone: superseded.has(t.id) }"
          title="Click to change"
          @click="editOwn(i)"
        >{{ t.label }}</span>
      </span>
      <span v-if="editing" :id="ownId" class="qe-live">{{ ownLeft.length ? `Fields: ${ownLeft.map((t) => t.label).join(', ')}. Right arrow at the end reaches them.` : '' }}</span>
      <span v-if="editing" class="qe-live" aria-live="polite">{{ ownAnnouncement }}</span>
</div>
    <QuickEntrySummary v-if="summary" :id="summaryId" :summary="summary" :editing="editing" />
    <Teleport to="body">
      <div
        v-if="completion"
        :id="`${uid}-list`"
        class="qe-list"
        role="listbox"
        :aria-label="label"
        ref="listEl"
        :style="{ left: `${listPos.left}px`, top: `${listPos.top}px`, maxHeight: `${listPos.maxHeight}px` }"
        @pointerdown.prevent
      >
        <template v-for="(item, i) in completion.items" :key="item.id">
          <div v-if="item.group" class="qe-group" role="presentation">{{ item.group }}</div>
          <div
            :id="`${uid}-item-${i}`"
            class="qe-item"
            :class="{ on: i === active }"
            role="option"
            :aria-selected="i === active"
            @mousemove="active = i"
            @click="choose(item)"
          >
            {{ item.label }}<span v-if="item.hint" class="qe-hint">{{ item.hint }}</span>
          </div>
        </template>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.qe {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.qe-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  min-height: var(--row-h);
}

.qe-box {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

/* Above the input, so a selection's highlight (drawn by the input) doesn't hide the text. */
.qe-mirror {
  position: absolute;
  z-index: 1;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.qe-mirror-text,
.qe-input {
  padding: 2px 4px;
  font: inherit;
  font-size: 15px;
  white-space: pre;
}

.qe-mirror-text {
  display: inline-block;
  color: var(--ink);
}

.qe-input {
  position: relative;
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: none;
  color: transparent;
  caret-color: var(--ink);
  -webkit-user-select: text;
  user-select: text;
}

.qe-input::placeholder {
  color: var(--mute);
}

.qe-input::selection {
  color: transparent;
  background: var(--row-sel);
}

/* The own fields are tints (`.qe-tint`, from QuickEntryText). Each wraps on its own, so they flow after the text and continue on the next line. */
.qe-own {
  display: contents;
}

.qe-own-tint {
  margin: 2px 0 2px 6px;
  padding: 2px 4px;
  font-size: 15px;
  white-space: nowrap;
  cursor: pointer;
}

.qe-own-tint.on {
  outline: 2px solid var(--acc);
  outline-offset: 0;
}

.qe-own-tint.gone {
  text-decoration: line-through;
  opacity: 0.6;
}

.qe-live {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}

</style>

<style>
/* [CMD-43] The completion list. Not scoped: it is teleported to <body>. */
.qe-list {
  position: fixed;
  min-width: 220px;
  max-width: 320px;
  overflow-y: auto;
  padding: 4px;
  background: var(--pane);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  box-shadow: 0 8px 24px var(--line);
  font-family: var(--font-body);
  font-size: 14px;
  z-index: 50;
}

.qe-item {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 10px;
  border-radius: var(--radius-control);
  cursor: default;
}

.qe-item.on {
  background: var(--row-sel);
}

.qe-hint {
  color: var(--mute);
  font-size: 12.5px;
}

.qe-group {
  padding: 8px 10px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}
</style>
