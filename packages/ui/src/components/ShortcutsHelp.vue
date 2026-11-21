<script setup lang="ts">
// [UI-60] Help → Keyboard shortcuts: read-only; built from the command registry.
import type { ShortcutGroup } from '@cinnabar/core';
import HelpPage from './HelpPage.vue';

defineProps<{ groups: readonly ShortcutGroup[] }>();
</script>

<template>
  <HelpPage label="Keyboard shortcuts">
    <section v-for="g in groups" :key="g.heading">
      <h3 class="section-label">{{ g.heading }}</h3>
      <div v-for="r in g.rows" :key="r.label" class="row">
        <span class="label">{{ r.label }}</span>
        <span class="keys"
          ><template v-for="(k, i) in r.keys" :key="k"
            ><template v-if="i"> or </template><kbd>{{ k }}</kbd></template
          ></span
        >
      </div>
    </section>
  </HelpPage>
</template>
