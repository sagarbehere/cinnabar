<script setup lang="ts">
// [UI-68] [CMD-41] [CMD-43] A text field that reads quick entry as you type (ADR 039): recognised
// parts are tinted, a line under it says what Enter will create, and `/` and `#` open completion
// lists. The tints are drawn by a mirror of the text behind the input, whose own text is transparent.
// [UI-70] [CMD-44] Editing a task in its row (ADR 040): the saved title stays text, and the task's own
// fields are tints after the text, reached with ArrowRight and removed with Backspace or Delete.
// [UI-68] B-111: a new task's text wraps (a textarea, its mirror wrapping alike), growing to four lines, then scrolling;
// the row editor's stays one line, its tints after it.
import { COMPLETION_KEYS, ESCAPE, FIELD_TINT_KEYS, KEEP_TEXT_KEYS, keyName, parseQuickEntry, TO_FIELDS_KEYS, previewRowEdit, type PropertyDef, type QuickEntry } from '@cinnabar/core';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import { clearOf, completionAt, followKept, quickSummary, rowEditOf, rowEditTitle, type CompletionList, type CompletionRow, type KeptPart, type OwnTint, type RowOwn } from '../logic/quick-entry';
import { bindKeys, chooseKeys, everyKey, firstOf, useFieldKeys } from '../logic/keymap';
import { followShown, shownFrom, useShownPadding } from '../logic/keyboard-inset';
import { LIST_MAX_HEIGHT, listPlacement } from '../logic/list-placement';
import { oneLine } from '../logic/one-line';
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
  /**
   * [UI-25] OQ-26 (a): the phone's quick-add sheet. A tap in the text only places the caret, a recognised part
   * included; each part has its own *Keep as text* under the summary line instead.
   */
  touch?: boolean | undefined;
}>();
const emit = defineEmits<{
  'update:modelValue': [text: string];
  /** The text as read, after every change. */
  parsed: [q: QuickEntry];
}>();

const input = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
const mirror = ref<HTMLElement | null>(null);
const scroll = ref(0);
const scrollTop = ref(0);
const caret = ref(0);
const uid = useId(); // one per field: the ids of its list, items, summary and own fields

// ---------------------------------------------------------------- parts kept as text ([CMD-41])

/** The parts kept as text ([CMD-41], `KeptPart`). */
const literal = ref<KeptPart[]>([]);
if (props.saved) {
  for (const m of props.saved.matchAll(/\S+/g)) literal.value.push({ start: m.index, end: m.index + m[0].length, text: m[0], saved: true });
}

const parsed = computed(() => parseQuickEntry(props.modelValue, { properties: props.properties, today: props.today, weekStart: props.weekStart, literal: literal.value }));
watch(parsed, (q) => emit('parsed', q), { immediate: true });
watch(() => props.modelValue, (now, was) => {
  literal.value = now === '' ? [] : followKept(literal.value, was ?? '', now);
}, { flush: 'sync' });

const kept = computed(() => literal.value.filter((l) => !l.saved).map((l) => l.text));

// ---------------------------------------------------------------- the task's own fields ([UI-70])

const editing = props.saved !== undefined;
/** [UI-68] B-111: a new task's text wraps; the row editor's stays one line, its own fields after it. */
const wraps = !editing;
/** The own fields not removed yet. A refresh doesn't change them ([UI-53]). */
const ownLeft = ref<OwnTint[]>([...(props.own?.tints ?? [])]);
/** The highlighted tint (→ from the end of the text), or -1: the caret is in the text. */
const ownAt = ref(-1);
/** [CMD-44] What Enter will save, by core's rule, and which tints a typed value replaces. */
const preview = computed(() => previewRowEdit({ own: props.own?.values ?? { tags: [], props: {} }, inherited: props.own?.inherited ?? {} }, { values: parsed.value.values, clear: clearOf(props.own?.tints ?? [], ownLeft.value) }, props.properties));
/**
 * [CMD-44] What Enter saves from the row editor (`rowEditOf`), worked out once: the summary line says "changed"
 * exactly when it is a save, and TaskRow's Enter reads it (R-70). Null outside the row editor.
 */
const rowEdit = computed(() => (props.saved === undefined ? null : rowEditOf({
  saved: props.saved, draft: props.modelValue,
  parsed: { title: parsed.value.title, values: parsed.value.values, typed: parsed.value.spans.some((x) => x.counts) },
  clear: clearOf(props.own?.tints ?? [], ownLeft.value),
})));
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
async function editOwn(i: number) {
  const t = ownLeft.value[i];
  if (!t) return;
  removeOwn(i);
  ownAt.value = -1;
  const text = props.modelValue;
  dismissed.value = false;
  emit('update:modelValue', `${text}${text === '' || text.endsWith(' ') ? '' : ' '}/${t.name} `);
  await nextTick();
  caretToEnd();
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
/** [UI-68] B-111: the wrapping field as tall as its text, up to its four lines (its CSS `max-height`), then scrolling. */
function grow() {
  const el = input.value;
  if (!wraps || !el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
  scrollTop.value = el.scrollTop; // a shorter field may have scrolled; the caret is the person's to move, never read here
}
/**
 * The field's width changed (a phone turned, a pane opened, a layout that came late): its text wraps anew. Only the width
 * is followed, so the height `grow` sets doesn't call it again; and whenever fonts finish loading, which may wrap differently
 * (review F2 of 733c9e6).
 */
let width = -1;
const widthWatch = new ResizeObserver(([entry]) => {
  const w = entry?.contentRect.width ?? -1;
  if (w === width) return;
  width = w;
  grow();
});
onMounted(() => {
  measure();
  grow();
  if (!wraps || !input.value) return;
  widthWatch.observe(input.value);
  document.fonts.addEventListener('loadingdone', grow);
});
onBeforeUnmount(() => {
  widthWatch.disconnect();
  document.fonts.removeEventListener('loadingdone', grow);
});
watch(() => props.modelValue, () => (measure(), grow()), { flush: 'post' }); // after the text is drawn

const summary = computed(() => {
  if (props.saved === undefined) return quickSummary(parsed.value, props.properties, props.today, kept.value);
  const q = parsed.value;
  const title = rowEditTitle({ saved: props.saved, draft: props.modelValue, parsed: q });
  return quickSummary({ ...q, title, values: preview.value.values }, props.properties, props.today, kept.value, rowEdit.value !== null);
});
const ownAnnouncement = computed(() => {
  const t = ownLeft.value[ownAt.value];
  return t ? `${t.label}: ${FIELD_TINT_KEYS.remove.keys.join(' or ')} removes it` : ''; // spoken: the declared keys' names (ADR 165)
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
/** [UI-25] *Keep as text* pressed: the focus goes back to the text, so the keyboard stays up. */
function keepTapped(span: { start: number; end: number }) {
  keepAsText(span);
  input.value?.focus();
}
/** [UI-25] On touch, the parts read now, each with its own *Keep as text*. */
const keepable = computed(() => (props.touch ? parsed.value.spans.filter((s) => s.counts).map((s) => ({ ...s, text: props.modelValue.slice(s.start, s.end) })) : []));

// ---------------------------------------------------------------- completion ([CMD-43])

const dismissed = ref(false);
const active = ref(0);
const completion = computed<CompletionList | null>(() => {
  if (dismissed.value || ownAt.value >= 0) return null;
  return completionAt(props.modelValue, caret.value, props.properties, props.tags, { today: props.today, weekStart: props.weekStart });
});
/**
 * The active item kept in sight as a key moves it or the list changes; never as the pointer moves it, under the pointer
 * already (B-89's class). Revealed on the key path, not by `chosenByPointer` as the task list and the Trash do: every
 * change of the active item is this field's own, so the paths that reveal are known here (R-346).
 */
const reveals = ref(0);
watch(reveals, async () => {
  await nextTick();
  document.getElementById(`${uid}-item-${active.value}`)?.scrollIntoView({ block: 'nearest' });
});
watch(() => completion.value?.items.map((i) => i.id).join('|'), () => {
  active.value = 0;
  reveals.value++;
});
const listEl = ref<HTMLElement | null>(null);
const listPos = ref({ left: 0, top: 0, maxHeight: LIST_MAX_HEIGHT });
/**
 * R-275: while the list is open, the visual viewport moving (the keyboard opening or closing, iOS scrolling to the field)
 * places it again, and so does anything around the field scrolling (the phone's sheet, taller than its room), but the list's own.
 */
const viewportMoved = ref(0);
const shown = useShownPadding(); // [UI-88] R-303: the placed popovers' reading of what is shown, below the top inset
watch(() => completion.value !== null, (open, _, onCleanup) => {
  if (!open) return;
  const ignore = (target: EventTarget | null) => !!listEl.value?.contains(target as Node); // the list's own scroll
  onCleanup(followShown(window.visualViewport, () => viewportMoved.value++, { win: window, ignore }));
}, { immediate: true });
/** Under the word being completed; above the row when there's more room there (`listPlacement`). */
watch([completion, scroll, viewportMoved, shown], async () => {
  if (!completion.value) return;
  await nextTick();
  const anchor = mirror.value?.querySelector<HTMLElement>('.qe-anchor')?.getBoundingClientRect();
  const el = input.value;
  const field = el?.getBoundingClientRect();
  if (!anchor || !el || !field) return;
  listPos.value = listPlacement({
    anchorLeft: anchor.left,
    row: wraps ? wordLine(anchor, field, parseFloat(getComputedStyle(el).paddingTop)) : field,
    viewport: shownFrom(shown(), document.documentElement), // B-71: above the on-screen keyboard, below the top inset
    contentHeight: listEl.value?.scrollHeight,
  });
}, { flush: 'post' });

/**
 * B-111: in wrapped text, the word's own line (the anchor is a line tall) with the field's padding where it meets the
 * field's edge, so on one line it is the field, as before, and the list never covers the text.
 */
function wordLine(anchor: DOMRect, field: DOMRect, pad: number) {
  return { top: Math.max(field.top, anchor.top - pad), bottom: Math.min(field.bottom, anchor.bottom + pad) };
}

async function choose(item: CompletionRow) {
  const c = completion.value;
  if (!c) return;
  const text = props.modelValue;
  const next = text.slice(0, c.start) + item.insert + text.slice(c.end).replace(/^ /, '');
  const at = c.start + item.insert.length;
  emit('update:modelValue', next);
  await nextTick();
  input.value?.focus(); // a tap may have taken it
  input.value?.setSelectionRange(at, at);
  syncCaret();
}

// ---------------------------------------------------------------- events

function syncCaret() {
  const el = input.value;
  if (!el) return;
  caret.value = el.selectionStart === el.selectionEnd ? (el.selectionStart ?? 0) : -1;
  scroll.value = el.scrollLeft;
  scrollTop.value = el.scrollTop;
}
async function onInput(e: Event) {
  dismissed.value = false;
  const el = e.target as HTMLInputElement | HTMLTextAreaElement;
  const flat = oneLine(el.value, el.selectionStart ?? el.value.length); // B-111: a title is one line
  if (flat.text !== el.value) {
    el.value = flat.text;
    el.setSelectionRange(flat.caret, flat.caret);
  }
  emit('update:modelValue', flat.text);
  await nextTick();
  syncCaret();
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
  return item ? choose(item) : undefined; // the dispatcher reports a failure after the press (R-121)
};
const moveActive = (by: number) => {
  const n = completion.value?.items.length ?? 1;
  active.value = (active.value + by + n) % n;
  reveals.value++;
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
  const span = props.touch ? null : tintAt(e); // [UI-25] on touch, a tap places the caret alone
  if (span) keepAsText(span);
}

const summaryId = `${uid}-summary`;
const ownId = `${uid}-own`;
const describedBy = computed(() => [props.describedBy, summary.value ? summaryId : undefined, editing && ownLeft.value.length ? ownId : undefined].filter(Boolean).join(' ') || undefined);

defineExpose({ focus: () => input.value?.focus(), select: () => (input.value?.focus(), input.value?.select(), syncCaret()), parsed, rowEdit });
</script>

<template>
  <div class="qe">
    <div class="qe-line" @pointerdown="onLinePointer">
<div class="qe-box" :class="{ wraps }" :style="editing && textWidth !== null ? { flex: '0 1 auto', width: `${textWidth}px` } : undefined">
      <div class="qe-mirror" aria-hidden="true">
        <div ref="mirror" class="qe-mirror-text" :style="{ transform: `translate(${-scroll}px, ${-scrollTop}px)` }">
          <QuickEntryText :text="modelValue" :spans="parsed.spans" :anchor="completion?.start ?? null" />
        </div>
      </div>
      <component
        :is="wraps ? 'textarea' : 'input'"
        ref="input"
        class="qe-input entry-input"
        :rows="wraps ? 1 : undefined"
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
        @mousemove="hovering = !touch && tintAt($event) !== null"
        @mouseleave="hovering = false"
        @blur="ownAt = -1"
      />
    </div>
      <!-- [UI-70] The task's own fields. Pressing on one doesn't take the focus from the text: a mouse's press is held
           back, not a finger's, whose tap a held-back press would cancel in WebKit (review F1 of 6f2a6ff). -->
      <span v-if="ownLeft.length" class="qe-own" aria-hidden="true" @mousedown.prevent>
        <span
          v-for="(t, i) in ownLeft"
          :key="t.id"
          class="qe-tint qe-own-tint"
          :class="{ on: i === ownAt, gone: superseded.has(t.id) }"
          title="Click to change"
          @click="editOwn(i)"
        >{{ t.label }}</span>
      </span>
      <span v-if="editing" :id="ownId" class="visually-hidden">{{ ownLeft.length ? `Fields: ${ownLeft.map((t) => t.label).join(', ')}. Right arrow at the end reaches them.` : '' }}</span>
      <span v-if="editing" class="visually-hidden" aria-live="polite">{{ ownAnnouncement }}</span>
</div>
    <QuickEntrySummary v-if="summary" :id="summaryId" :summary="summary" :editing="editing" />
    <div v-if="keepable.length" class="qe-keep">
      <button v-for="s in keepable" :key="s.start" type="button" class="button button-small" @click="keepTapped(s)">Keep “{{ s.text }}” as text</button>
    </div>
    <Teleport to="body">
      <div
        v-if="completion"
        :id="`${uid}-list`"
        class="qe-list popover"
        role="listbox"
        :aria-label="label"
        ref="listEl"
        :style="{ left: `${listPos.left}px`, top: `${listPos.top}px`, maxHeight: `${listPos.maxHeight}px` }"
        @mousedown.prevent
      >
        <template v-for="(item, i) in completion.items" :key="item.id">
          <div v-if="item.group" class="qe-group section-label" role="presentation">{{ item.group }}</div>
          <div
            :id="`${uid}-item-${i}`"
            class="qe-item list-item"
            :class="{ on: i === active }"
            role="option"
            :aria-selected="i === active"
            @mousemove="active = i"
            @click="choose(item)"
          >
            {{ item.label }}<span v-if="item.hint" class="list-hint">{{ item.hint }}</span>
          </div>
        </template>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.qe-keep {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 4px 6px;
}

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
  z-index: var(--layer-over);
  inset: 0;
  display: flex; /* its text centred as the input's is, whatever the input's height */
  align-items: center;
  overflow: hidden;
  pointer-events: none;
}

.qe-mirror-text,
.qe-input {
  padding: 2px 4px;
  font: inherit;
  font-size: var(--text-field);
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
  min-height: var(--press-min); /* [UI-32] a finger's press under one (R-267) */
  border: 0;
  outline: none;
  background: none;
  color: transparent;
  caret-color: var(--ink);
  -webkit-user-select: text;
  user-select: text;
}

/* [UI-68] B-111: a new task's text wraps, the field and its mirror alike: the same width, line height and breaks, the
   text at the top, its padding centring one line in a finger's press; four lines, then the field scrolls (no bar, which
   would narrow the field and not its mirror). */
.wraps .qe-mirror {
  align-items: flex-start;
}

.wraps .qe-mirror-text,
.wraps .qe-input {
  display: block;
  width: 100%;
  box-sizing: border-box;
  padding-block: var(--entry-pad-y);
  line-height: var(--entry-line);
  white-space: pre-wrap;
  overflow-wrap: break-word;
}

.wraps .qe-input {
  min-height: 0;
  max-height: var(--entry-max-h);
  overflow-y: auto;
  resize: none;
  scrollbar-width: none;
}

.wraps .qe-input::-webkit-scrollbar {
  display: none; /* older WebKit, without `scrollbar-width` (review F3 of 733c9e6) */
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
  font-size: var(--text-body);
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

</style>

<style>
/* [CMD-43] The completion list. Not scoped: it is teleported to <body>. */
.qe-list.popover { /* both classes: it outranks `.popover`'s layer by its selector, not by load order */
  position: fixed;
  z-index: var(--layer-dialog-popover); /* [UI-25] over the quick-add sheet, its field's own (review F1 of 6f2a6ff) */
  pointer-events: auto; /* a modal dialog sets none on the body, where the list is */
  min-width: var(--completion-min-width);
  max-width: var(--completion-max-width);
  overflow-y: auto;
  font-size: var(--text-ui);
}

.qe-item {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 10px;
  cursor: default;
}

.qe-group {
  padding: 8px 10px 4px;
}
</style>
