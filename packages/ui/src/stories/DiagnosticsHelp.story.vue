<script setup lang="ts">
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import DiagnosticsHelp from '../components/DiagnosticsHelp.vue';
import HelpScreen from '../components/HelpScreen.vue';
import ThemePair from './ThemePair.vue';
import { offeredHelpPages } from '../logic/screens';

/** The pages each Help screen offers, as the store works them out ([UI-86]). */
const PAGES = {
  desktopDiag: offeredHelpPages({ phone: false, diagnostics: true }),
};

/** [UI-116] A wake that ran through, newest first, the request before it, and the summary of the wakes. */
const log = {
  summary: [
    'Background wakes on build 2240 (since 25 Nov 09:15): 14. Up to date: 12 (median 0.7\u00a0s, slowest 4.2\u00a0s). Not up to date: 2 (iOS ended 1, the app ended 1; the page stopped in 1). The app loaded first: 3, up to date in 2.',
  ],
  lines: [
    '10:42 · Wake (refresh; the app already loaded): up to date after 0.7\u00a0s, reminders planned, done at 1.1\u00a0s',
    '10:42 · Told iOS the wake is done',
    '10:42 · Reminders planned',
    '10:42 · Up to date with the relay after 0.7\u00a0s',
    '10:42 · The app took the wake after 0.0\u00a0s; it was already loaded',
    `10:42 · iOS woke ${APP_DISPLAY_NAME} in the background (refresh; 29.8\u00a0s to run)`,
    '09:15 · Asked iOS for a background wake (refresh)',
    `09:15 · ${APP_DISPLAY_NAME} build 2240 started`,
  ],
};
</script>

<template>
  <Story title="DiagnosticsHelp" group="settings">
    <Variant title="a wake that ran">
      <ThemePair width="420px"><DiagnosticsHelp :log="log" :detailed="false" /></ThemePair>
    </Variant>
    <Variant title="nothing logged yet">
      <ThemePair width="420px"><DiagnosticsHelp :log="{ summary: [], lines: [] }" :detailed="true" /></ThemePair>
    </Variant>
    <!-- The iPad's Help screen, on its last page. -->
    <Variant title="on the Help screen">
      <ThemePair width="1100px" height="900px">
        <HelpScreen :pages="PAGES.desktopDiag" page="diagnostics"
          ><DiagnosticsHelp :log="log" :detailed="false"
        /></HelpScreen>
      </ThemePair>
    </Variant>
  </Story>
</template>
