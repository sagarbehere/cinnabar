<script setup lang="ts">
// [UI-112] Help → Removing from this Mac (ADR 211, D171): read-only; the steps come from core's MAC_REMOVAL_STEPS.
import { MAC_REMOVAL_AGAIN, MAC_REMOVAL_INTRO, MAC_REMOVAL_STEPS } from '@cinnabar/core';
import HelpPage from './HelpPage.vue';
import HelpText from './HelpText.vue';
</script>

<template>
  <HelpPage label="Removing from this Mac">
    <p class="intro"><HelpText :text="MAC_REMOVAL_INTRO" /></p>
    <ol class="steps">
      <li v-for="s in MAC_REMOVAL_STEPS" :key="s.text">
        <HelpText :text="s.text" />
        <ul v-if="s.paths" class="paths">
          <li v-for="p in s.paths" :key="p">
            <code class="help-code">{{ p }}</code>
          </li>
        </ul>
      </li>
    </ol>
    <p><HelpText :text="MAC_REMOVAL_AGAIN" /></p>
  </HelpPage>
</template>

<style scoped>
.steps {
  list-style: decimal inside;
}

.steps > li {
  margin: 0 0 8px;
}

.paths {
  margin: 4px 0 0;
  list-style: none;
}
</style>
