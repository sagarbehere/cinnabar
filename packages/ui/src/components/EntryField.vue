<script setup lang="ts">
// [UI-68] [CMD-41] [CMD-43] A text field that reads quick entry as you type (ADR 039): recognised
// parts are tinted, a line under it says what Enter will create, and `/` and `#` open completion
// lists. The tints are drawn by a mirror of the text behind the input, whose own text is transparent.
import { parseQuickEntry, type PropertyDef, type QuickEntry } from '@cinnabar/core';
import { computed, nextTick, ref, watch } from 'vue';
import { completionAt, quickSummary, type Completion, type CompletionItem } from '../logic/quick-entry';

const props = defineProps<{
  modelValue: string;
  placeholder?: string | undefined;
  label: string;
  properties: readonly PropertyDef[];
  /** Existing tags, for completion. */
  tags: readonly string[];
  /** YYYY-MM-DD. */
  today: string;
  /** More ids for the input's aria-describedby (e.g. a key hint). */
  describedBy?: string | undefined;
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

/** A part kept as text, with its words: it stays kept only while they're unchanged. */
const literal = ref<{ start: number; end: number; text: string }[]>([]);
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

const parsed = computed(() => parseQuickEntry(props.modelValue, { properties: props.properties, today: props.today, literal: literal.value }));
watch(parsed, (q) => emit('parsed', q), { immediate: true });
watch(() => props.modelValue, (now, was) => {
  if (now === '') literal.value = [];
  else followEdit(was ?? '', now);
}, { flush: 'sync' });

const kept = computed(() => literal.value.map((l) => l.text));
const summary = computed(() => quickSummary(parsed.value, props.properties, props.today, kept.value));

/** The text cut into plain and tinted pieces, for the mirror. */
const pieces = computed(() => {
  const text = props.modelValue;
  const out: { text: string; tint: boolean; start: number }[] = [];
  let at = 0;
  for (const s of parsed.value.spans) {
    if (s.start > at) out.push({ text: text.slice(at, s.start), tint: false, start: at });
    out.push({ text: text.slice(s.start, s.end), tint: true, start: s.start });
    at = s.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), tint: false, start: at });
  return out;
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
  if (dismissed.value) return null;
  return completionAt(props.modelValue, caret.value, props.properties, props.tags);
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
function onKey(e: KeyboardEvent) {
  const c = completion.value;
  if (c) {
    const owned = { ArrowDown: 1, ArrowUp: -1 } as Record<string, number>;
    if (e.key in owned) {
      active.value = (active.value + (owned[e.key] as number) + c.items.length) % c.items.length;
    } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
      const item = c.items[active.value];
      if (item) choose(item);
    } else if (e.key === 'Escape') {
      dismissed.value = true;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  const el = e.target as HTMLInputElement;
  if (e.key === 'Backspace' && fresh && el.selectionStart === fresh.end && el.selectionEnd === fresh.end) {
    e.preventDefault();
    e.stopPropagation();
    keepAsText(fresh);
  }
}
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
const describedBy = computed(() => [props.describedBy, summary.value ? summaryId : undefined].filter(Boolean).join(' ') || undefined);

defineExpose({ focus: () => input.value?.focus(), parsed });
</script>

<template>
  <div class="qe">
    <div class="qe-line">
<div class="qe-box">
      <div class="qe-mirror" aria-hidden="true">
        <div ref="mirror" class="qe-mirror-text" :style="{ transform: `translateX(${-scroll}px)` }">
          <template v-for="p in pieces" :key="p.start">
            <span v-if="completion && completion.start >= p.start && completion.start < p.start + p.text.length && !p.tint" class="qe-plain">{{ p.text.slice(0, completion.start - p.start) }}<span class="qe-anchor" />{{ p.text.slice(completion.start - p.start) }}</span>
            <span v-else :class="p.tint ? 'qe-tint' : 'qe-plain'" :data-start="p.start">{{ p.text }}</span>
          </template>
          <span v-if="completion && completion.start >= modelValue.length" class="qe-anchor" />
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
        @keydown="onKey"
        @keyup="syncCaret"
        @click="onClick"
        @select="syncCaret"
        @scroll="syncCaret"
        @mousemove="hovering = tintAt($event) !== null"
        @mouseleave="hovering = false"
      />
    </div>
</div>
    <div v-if="summary" :id="summaryId" class="qe-summary">
      <template v-if="summary.title">{{ 'Creates ' }}<span class="qe-k">“{{ summary.title }}”</span></template>
      <span v-else class="qe-k">Needs a title</span>
      <template v-for="(p, i) in summary.parts" :key="i">{{ ' · ' }}<span v-if="p.label">{{ `${p.label} ` }}</span><span :class="p.kind === 'tag' ? 'qe-tag' : p.kind === 'kept' ? '' : 'qe-k'">{{ p.value }}</span></template>
    </div>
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
  align-items: center;
  min-height: var(--row-h);
}

.qe-box {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
}

.qe-mirror {
  position: absolute;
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

.qe-tint {
  color: var(--acc);
  background: var(--acc-soft);
  border-radius: var(--radius-tint);
  padding: 2px 0;
}

.qe-anchor {
  display: inline-block;
  width: 0;
}

.qe-summary {
  padding: 0 4px 6px;
  font-size: 13px;
  color: var(--mute);
  white-space: normal;
}

.qe-k {
  color: var(--ink);
}

.qe-tag {
  color: var(--acc);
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
