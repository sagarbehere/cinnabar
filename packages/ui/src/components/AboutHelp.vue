<script setup lang="ts">
// [UI-117] Help → About: the app's name and version, and its licence and source as placeholders until the page is
// written in full before the launch. Read-only.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import HelpPage from './HelpPage.vue';

defineProps<{
  /** The build's version, as Settings → General shows it ([UI-82]). */
  version: string;
}>();
</script>

<template>
  <HelpPage label="About">
    <p class="intro app-name">{{ APP_DISPLAY_NAME }}</p>
    <div class="row">
      <span>Version</span><span class="value">{{ version }}</span>
    </div>
    <div class="row"><span>Licence</span><span class="value mute">To come</span></div>
    <div class="row"><span>Source code</span><span class="value mute">To come</span></div>
  </HelpPage>
</template>

<style scoped>
.app-name {
  font-weight: 600;
}
</style>
