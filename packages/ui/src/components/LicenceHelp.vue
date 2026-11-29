<script setup lang="ts">
// [UI-117] Help → About → Licence (ADR 235 decision 6): the licence texts bundled with the app, so they read offline:
// the AGPL, its app-store permission, and the filter language's MIT License, each under its heading. Read-only.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import HelpPage from './HelpPage.vue';

defineProps<{
  /** The texts, in order. */
  texts: readonly { title: string; text: string }[];
}>();
</script>

<template>
  <HelpPage label="License">
    <p class="intro">
      {{ APP_DISPLAY_NAME }} is licensed under the GNU AGPL 3.0 with an exception: an additional permission for app
      stores. Its filter language is under the MIT License.
    </p>
    <section v-for="t in texts" :key="t.title" class="licence">
      <h3>{{ t.title }}</h3>
      <p class="licence-text">{{ t.text }}</p>
    </section>
  </HelpPage>
</template>

<style scoped>
/* The texts as written: their line breaks and indents kept, a long line wrapped. */
.licence-text {
  margin: 0;
  color: var(--mute);
  font-size: var(--text-note);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
