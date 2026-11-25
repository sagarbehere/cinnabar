<script setup lang="ts">
// [UI-106] [UI-107] Settings → Notifications: the switch in a native app, its words naming its OS; the browser's words
// instead; this device's *Morning summary* switch in a native app (ADR 225), the morning summary's time everywhere; and on iOS the log of background wakes ([UI-113]).
import { NOTIFY_WORDS, WAKE_WORDS, type NotifyState, type notifyWords, type TimeFormat } from '@cinnabar/core';
import { quarterHourChoices } from '../logic/format';
import { useCommand } from '../logic/key-hints';
import CommandButton from './CommandButton.vue';
import CommandSwitch from './CommandSwitch.vue';
import WakeLog from './WakeLog.vue';

defineProps<{
  /** This device's notifications: the switch, what the OS says, its words naming that OS, whether the plan is full; null in a browser. */
  notify: {
    state: NotifyState;
    switchOn: boolean;
    full: boolean;
    /** [UI-106] ADR 225: this device's *Morning summary* switch. */
    morning: boolean;
    words: ReturnType<typeof notifyWords>;
  } | null;
  /** The morning summary's time, `HH:MM`, on every device. */
  morningTime: string;
  timeFormat: TimeFormat;
  /** [UI-113] The wake log's lines, newest first, on iOS; null elsewhere. */
  wakes?: readonly string[] | null | undefined;
  /** [UI-113] ADR 232 decision 5: this device's *Detailed timing* switch. */
  detailed?: boolean;
}>();
const emit = defineEmits<{ 'copy-wakes': []; 'clear-wakes': [] }>();
// ADR 164: the select runs its command with what was chosen.
const { run } = useCommand();
</script>

<template>
  <div class="panel">
    <template v-if="notify">
      <div class="row">
        <span>Notify on this device</span>
        <CommandSwitch
          :checked="notify.switchOn"
          label="Notify on this device"
          on="settings.notifyOn"
          off="settings.notifyOff"
        />
      </div>
      <p v-if="notify.state === 'refused'" class="note error" role="status">
        {{ notify.words.refused }}
        <CommandButton v-slot="{ label }" command="settings.notifySettings" class="button">{{ label }}</CommandButton>
      </p>
      <p class="note">{{ notify.words.line }}</p>
    </template>
    <p v-else class="note">{{ NOTIFY_WORDS.browser }}</p>
    <div v-if="notify" class="row">
      <span>Morning summary</span>
      <CommandSwitch
        :checked="notify.morning"
        label="Morning summary"
        on="settings.morningSummaryOn"
        off="settings.morningSummaryOff"
      />
    </div>
    <label class="row">
      <span>Morning summary at</span>
      <select
        class="form-control"
        :value="morningTime"
        aria-label="Morning summary at"
        @change="run('settings.setMorningTime', { args: { time: ($event.target as HTMLSelectElement).value } })"
      >
        <option v-for="t in quarterHourChoices(morningTime, timeFormat)" :key="t.value" :value="t.value">
          {{ t.label }}
        </option>
      </select>
    </label>
    <p class="note">On every device.</p>
    <p v-if="notify?.state === 'on' && notify.full" class="note">{{ NOTIFY_WORDS.full }}</p>
    <template v-if="wakes">
      <p class="note">{{ WAKE_WORDS.line }}</p>
      <WakeLog :lines="wakes" :detailed="detailed ?? false" @copy="emit('copy-wakes')" @clear="emit('clear-wakes')" />
    </template>
  </div>
</template>

<style scoped src="./settings-rows.css"></style>
