<script setup lang="ts">
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import WakeLog from '../components/WakeLog.vue';
import ThemePair from './ThemePair.vue';

/** [UI-113] A wake that ran through, newest first, and the request before it. */
const lines = [
  '10:42 · Told iOS the wake is done',
  '10:42 · Reminders planned',
  '10:42 · Up to date with the relay after 3.1\u00a0s',
  '10:42 · The app took the wake',
  `10:42 · iOS woke ${APP_DISPLAY_NAME} in the background`,
  '09:15 · Asked iOS for a background wake',
];
</script>

<template>
  <Story title="WakeLog" group="settings">
    <Variant title="a wake that ran">
      <ThemePair width="420px"><WakeLog :lines="lines" :detailed="false" /></ThemePair>
    </Variant>
    <Variant title="no wakes yet">
      <ThemePair width="420px"><WakeLog :lines="[]" :detailed="true" /></ThemePair>
    </Variant>
  </Story>
</template>
