<script setup lang="ts">
// [UI-102] The repeat builder (ADR 204 decision 14, Q2's labelled form): a phrase line, then one row per part of a
// phrase in its order, the picker's line and the warnings under them, Back and Repeat. A dialog over the list, a sheet
// on the phone ([UI-88]). Each row of choices or days is one Tab stop, Reka's toggle group moving within it by the
// arrows (`REPEAT_BUILDER_KEYS`); what the controls make is the store's, through core's model.
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  ToggleGroupItem,
  ToggleGroupRoot,
} from 'reka-ui';
import {
  NTH_CHOICES,
  REPEAT_BUILDER_KEYS,
  REPEAT_MAX,
  type AnchorChoice,
  type RepeatControls,
  type RepeatWarning,
  weekRows,
} from '@cinnabar/core';
import { MONTH_NAMES } from '@cinnabar/filter';
import { computed, ref } from 'vue';
import { useKeyText, withKey } from '../logic/key-hints';
import { bindKeys, enterRunsDefault, useKeymap } from '../logic/keymap';
import { focusSheetInstead } from '../logic/open-focus';
import DatePicker from './DatePicker.vue';

const props = defineProps<{
  title: string;
  controls: RepeatControls;
  text: string;
  anchors: readonly AnchorChoice[];
  /** [DATA-27] 1 = Monday: the week's days start here. */
  weekStart: number;
  today: string;
  /** Why the controls make no rule (no day picked), if they don't. */
  problem: string | null;
  /** The picker's line for the phrase ([UI-102]); muted when it can't be set. */
  preview: { reads: boolean; lines: readonly string[] } | null;
  warnings: readonly RepeatWarning[];
  /** Whether *Repeat* can run. */
  ready: boolean;
  /** [UI-102] D150: the main pointer is a finger, so the form, not the phrase line, takes the focus. */
  finger: boolean;
}>();
const emit = defineEmits<{ controls: [controls: RepeatControls]; text: [text: string]; submit: []; back: [] }>();

const set = (part: Partial<RepeatControls>) => emit('controls', { ...props.controls, ...part });
/** A single choice's toggle group may be pressed off; a choice stays chosen. */
const choose =
  <K extends keyof RepeatControls>(key: K) =>
  (v: unknown) => {
    if (typeof v === 'string' && v !== '') set({ [key]: v } as Partial<RepeatControls>);
  };
const number = (e: Event) => Number((e.target as HTMLInputElement | HTMLSelectElement).value);

/** The week's days from the week start (core's order): their codes and names. */
const week = computed(() => weekRows(props.weekStart));
const FREQS = [
  ['daily', 'day'],
  ['weekly', 'week'],
  ['monthly', 'month'],
  ['yearly', 'year'],
] as const;
const MONTH_DAYS = [...Array.from({ length: 31 }, (_, i) => String(i + 1)), '-1'];
const ENDS = [
  ['never', 'never'],
  ['count', 'after'],
  ['until', 'on'],
] as const;
const anchorValue = (a: AnchorChoice['anchor']) => a ?? 'own';

const content = ref<{ $el: HTMLElement }>();
const repeatButton = ref<HTMLButtonElement>();
useKeymap({
  layer: 'dialog',
  modal: true,
  inFields: true,
  // Enter is Repeat, but on another button (Back, a fix) that button's own
  run: bindKeys(REPEAT_BUILDER_KEYS, {
    repeat: () => (enterRunsDefault(content.value?.$el, repeatButton.value) ? () => emit('submit') : undefined),
    back: () => () => emit('back'),
  }),
});
/** [UI-102] D150: under a finger the dialog itself takes the focus, so no text field raises the phone's keyboard over the controls until the line is tapped; with keys, reka's first field, the phrase line. */
function startFocus(e: Event) {
  if (props.finger) focusSheetInstead(e, content.value?.$el);
}
const keyText = useKeyText();
const enter = computed(() => keyText(REPEAT_BUILDER_KEYS.repeat));
const escape = computed(() => keyText(REPEAT_BUILDER_KEYS.back));
</script>

<template>
  <DialogRoot :open="true">
    <DialogPortal>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        ref="content"
        class="rb-dialog modal-dialog"
        tabindex="-1"
        @escape-key-down.prevent
        @interact-outside.prevent
        @open-auto-focus="startFocus"
      >
        <DialogTitle class="modal-title">{{ title }}</DialogTitle>
        <DialogDescription class="visually-hidden">Type a repeat, or set each part of it.</DialogDescription>

        <input
          class="rb-phrase form-control"
          aria-label="Repeat"
          :value="text"
          @input="emit('text', ($event.target as HTMLInputElement).value)"
        />

        <div class="rb-form">
          <span class="rb-label">Every</span>
          <div class="rb-row wrap-row">
            <input
              class="rb-number form-control"
              type="number"
              inputmode="numeric"
              min="1"
              :max="REPEAT_MAX"
              aria-label="Every"
              :value="controls.interval"
              @input="set({ interval: number($event) })"
            />
            <ToggleGroupRoot
              type="single"
              class="segmented"
              aria-label="Every"
              :model-value="controls.freq"
              @update:model-value="choose('freq')($event)"
            >
              <ToggleGroupItem
                v-for="[value, label] in FREQS"
                :key="value"
                :value="value"
                :class="{ on: controls.freq === value }"
                >{{ label }}</ToggleGroupItem
              >
            </ToggleGroupRoot>
          </div>

          <template v-if="controls.freq === 'weekly'">
            <span class="rb-label">On</span>
            <ToggleGroupRoot
              type="multiple"
              class="wrap-row"
              aria-label="On"
              :model-value="[...controls.weekDays]"
              @update:model-value="
                set({ weekDays: week.map((d) => d.code).filter((c) => ($event as string[]).includes(c)) })
              "
            >
              <ToggleGroupItem
                v-for="d in week"
                :key="d.code"
                :value="d.code"
                class="day-toggle"
                :aria-label="d.name"
                >{{ d.name.charAt(0) }}</ToggleGroupItem
              >
            </ToggleGroupRoot>
          </template>
          <template v-else-if="controls.freq === 'monthly'">
            <span class="rb-label">On</span>
            <div class="rb-col">
              <ToggleGroupRoot
                type="single"
                class="segmented"
                aria-label="On"
                :model-value="controls.monthBy"
                @update:model-value="choose('monthBy')($event)"
              >
                <ToggleGroupItem value="days" :class="{ on: controls.monthBy === 'days' }"
                  >day of the month</ToggleGroupItem
                >
                <ToggleGroupItem value="weekday" :class="{ on: controls.monthBy === 'weekday' }"
                  >weekday</ToggleGroupItem
                >
                <ToggleGroupItem value="workday" :class="{ on: controls.monthBy === 'workday' }"
                  >workday</ToggleGroupItem
                >
              </ToggleGroupRoot>
              <ToggleGroupRoot
                v-if="controls.monthBy === 'days'"
                type="multiple"
                class="wrap-row rb-month"
                aria-label="Days of the month"
                :model-value="controls.monthDays.map(String)"
                @update:model-value="set({ monthDays: ($event as string[]).map(Number) })"
              >
                <ToggleGroupItem
                  v-for="d in MONTH_DAYS"
                  :key="d"
                  :value="d"
                  class="day-toggle"
                  :class="{ 'rb-last': d === '-1' }"
                  >{{ d === '-1' ? 'Last day' : d }}</ToggleGroupItem
                >
              </ToggleGroupRoot>
              <div v-else class="rb-row wrap-row">
                <select
                  class="form-control"
                  aria-label="Which"
                  :value="controls.nth"
                  @change="set({ nth: number($event) as RepeatControls['nth'] })"
                >
                  <option v-for="{ n, label } in NTH_CHOICES" :key="n" :value="n">{{ label }}</option>
                </select>
                <!-- ADR 210: a numbered workday counts the Workdays ([DATA-62]) -->
                <select
                  v-if="controls.monthBy === 'weekday'"
                  class="form-control"
                  aria-label="Weekday"
                  :value="controls.weekday"
                  @change="set({ weekday: ($event.target as HTMLSelectElement).value as RepeatControls['weekday'] })"
                >
                  <option v-for="d in week" :key="d.code" :value="d.code">{{ d.name }}</option>
                </select>
                <span v-else>workday</span>
              </div>
            </div>
          </template>
          <template v-else-if="controls.freq === 'yearly'">
            <span class="rb-label">On</span>
            <div class="rb-col">
              <ToggleGroupRoot
                type="single"
                class="segmented"
                aria-label="On"
                :model-value="controls.yearBy"
                @update:model-value="choose('yearBy')($event)"
              >
                <ToggleGroupItem value="date" :class="{ on: controls.yearBy === 'date' }">date</ToggleGroupItem>
                <ToggleGroupItem value="weekday" :class="{ on: controls.yearBy === 'weekday' }"
                  >weekday</ToggleGroupItem
                >
              </ToggleGroupRoot>
              <div class="rb-row wrap-row">
                <select
                  v-if="controls.yearBy === 'date'"
                  class="form-control"
                  aria-label="Day"
                  :value="controls.day"
                  @change="set({ day: number($event) })"
                >
                  <option v-for="n in 31" :key="n" :value="n">{{ n }}</option>
                </select>
                <template v-else>
                  <select
                    class="form-control"
                    aria-label="Which"
                    :value="controls.nth"
                    @change="set({ nth: number($event) as RepeatControls['nth'] })"
                  >
                    <option v-for="{ n, label } in NTH_CHOICES" :key="n" :value="n">{{ label }}</option>
                  </select>
                  <select
                    class="form-control"
                    aria-label="Weekday"
                    :value="controls.weekday"
                    @change="set({ weekday: ($event.target as HTMLSelectElement).value as RepeatControls['weekday'] })"
                  >
                    <option v-for="d in week" :key="d.code" :value="d.code">{{ d.name }}</option>
                  </select>
                  <span>of</span>
                </template>
                <select
                  class="form-control"
                  aria-label="Month"
                  :value="controls.month"
                  @change="set({ month: number($event) })"
                >
                  <option v-for="(name, i) in MONTH_NAMES" :key="name" :value="i + 1">{{ name }}</option>
                </select>
              </div>
            </div>
          </template>

          <span class="rb-label">Counted</span>
          <ToggleGroupRoot
            type="single"
            class="segmented"
            aria-label="Counted"
            :model-value="controls.from"
            @update:model-value="choose('from')($event)"
          >
            <ToggleGroupItem value="schedule" :class="{ on: controls.from === 'schedule' }"
              >on schedule</ToggleGroupItem
            >
            <ToggleGroupItem value="completion" :class="{ on: controls.from === 'completion' }"
              >after done</ToggleGroupItem
            >
          </ToggleGroupRoot>

          <template v-if="anchors.length">
            <span class="rb-label">Repeats</span>
            <ToggleGroupRoot
              type="single"
              class="segmented"
              aria-label="Repeats"
              :model-value="anchorValue(anchors.find((a) => a.on)?.anchor ?? null)"
              @update:model-value="
                (v) => v && set({ anchor: anchors.find((a) => anchorValue(a.anchor) === v)?.anchor ?? null })
              "
            >
              <ToggleGroupItem
                v-for="a in anchors"
                :key="anchorValue(a.anchor)"
                :value="anchorValue(a.anchor)"
                :class="{ on: a.on }"
                >{{ a.label }}</ToggleGroupItem
              >
            </ToggleGroupRoot>
          </template>

          <span class="rb-label">Ends</span>
          <div class="rb-col">
            <div class="rb-row wrap-row">
              <ToggleGroupRoot
                type="single"
                class="segmented"
                aria-label="Ends"
                :model-value="controls.end"
                @update:model-value="choose('end')($event)"
              >
                <ToggleGroupItem
                  v-for="[value, label] in ENDS"
                  :key="value"
                  :value="value"
                  :class="{ on: controls.end === value }"
                  >{{ label }}</ToggleGroupItem
                >
              </ToggleGroupRoot>
              <template v-if="controls.end === 'count'">
                <input
                  class="rb-number form-control"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  :max="REPEAT_MAX"
                  aria-label="Times"
                  :value="controls.count"
                  @input="set({ count: number($event) })"
                />
                <span>times</span>
              </template>
            </div>
            <DatePicker
              v-if="controls.end === 'until'"
              layer="dialog"
              :value="controls.until"
              :today="today"
              :week-start="weekStart"
              @pick="(until: string) => set({ until })"
            />
          </div>
        </div>

        <div
          v-if="problem || preview"
          class="rb-preview"
          :class="{ muted: problem || !preview?.reads }"
          role="status"
          aria-label="What it reads as"
        >
          <template v-if="problem">{{ problem }}</template>
          <div v-for="line in problem ? [] : preview?.lines" v-else :key="line">{{ line }}</div>
        </div>
        <div v-for="w in warnings" :key="w.text" class="rb-warning">
          <span>{{ w.text }}</span>
          <button v-if="w.fix" type="button" class="text-button" @click="emit('controls', w.fix.controls)">
            {{ w.fix.label }}
          </button>
        </div>

        <div class="modal-actions">
          <button
            type="button"
            class="button dialog-button modal-actions-left"
            :title="withKey('Back', escape)"
            @click="emit('back')"
          >
            Back
          </button>
          <button
            ref="repeatButton"
            type="button"
            class="button dialog-button button-primary"
            :disabled="!ready"
            :title="withKey('Repeat', enter)"
            @click="emit('submit')"
          >
            Repeat <kbd v-if="enter">{{ enter }}</kbd>
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.rb-dialog {
  --dialog-top: 8vh;

  overflow-y: auto;
}

.rb-phrase {
  width: 100%;
}

.rb-form {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-3) var(--space-4);
  align-items: center;
  margin-top: var(--space-4);
}

.rb-form > .segmented {
  justify-self: start; /* as wide as its choices, as Every's and Ends' are */
}

.rb-label {
  color: var(--mute);
  font-size: var(--text-control-small);
}

.rb-row {
  align-items: center;
}

.rb-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.rb-form .segmented > button {
  min-width: var(--press-min); /* [UI-32] "on", a finger's press however small the text */
  padding: 0 var(--space-2); /* Every's number and units on one line in the dialog's width */
}

.rb-number {
  width: var(--number-box-w);
}

.rb-month {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.rb-last {
  grid-column: span 2;
}

.rb-preview {
  margin-top: var(--space-4);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
  background: var(--acc-soft);
  color: var(--acc);
  font-size: var(--text-note);
}

.rb-preview.muted {
  background: none;
  color: var(--mute);
}

.rb-warning {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin-top: var(--space-2);
  color: var(--mute);
  font-size: var(--text-note);
}
</style>
