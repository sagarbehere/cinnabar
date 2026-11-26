<script setup lang="ts">
// [UI-117] Help → About: the app's name and version, and its licence and source as placeholders until the page is
// written in full before the launch. Read-only.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import HelpPage from './HelpPage.vue';

defineProps<{
  /** Which build this is, as core words it ([UI-82]): its version, build number and hash. */
  version: string;
}>();
</script>

<template>
  <HelpPage label="About">
    <p class="intro app-name">{{ APP_DISPLAY_NAME }}</p>
    <p class="version-line">{{ version }}</p>
    <div class="row"><span>Licence</span><span class="value mute">To come</span></div>
    <div class="row"><span>Source code</span><span class="value mute">To come</span></div>
  </HelpPage>
</template>

<style scoped>
.app-name {
  font-weight: 600;
}

.version-line {
  margin: 0 0 6px;
  color: var(--mute);
}
</style>
