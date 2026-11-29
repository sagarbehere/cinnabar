<script setup lang="ts">
// [UI-117] Help → About → All open-source licences (ADR 235 decision 8): what the app contains, made when it was built:
// each distinct licence text once, under the packages that ship it (name, version, licence, copyright lines); then the
// packages that ship no licence file, by name and licence. Read-only.
import type { OpenSourceList } from '@cinnabar/core/app-info';
import HelpPage from './HelpPage.vue';
import { openSourceCount } from '../logic/about';

defineProps<{ list: OpenSourceList }>();
</script>

<template>
  <HelpPage label="All open-source licenses">
    <p class="intro open-count">{{ openSourceCount(list) }}</p>
    <section v-for="(group, i) in list.groups" :key="i" class="open-group">
      <ul class="open-packages">
        <li v-for="p in group.packages" :key="`${p.name}@${p.version}`">
          <span class="open-name">{{ p.name }} {{ p.version }}</span> <span class="open-licence">{{ p.licence }}</span>
          <span v-for="line in p.copyright" :key="line" class="open-copyright">{{ line }}</span>
        </li>
      </ul>
      <p class="open-text">{{ group.text }}</p>
    </section>
    <section v-if="list.unfiled.length > 0" class="open-group">
      <h3>Without a license file</h3>
      <ul class="open-packages">
        <li v-for="p in list.unfiled" :key="`${p.name}@${p.version}`">
          <span class="open-name">{{ p.name }} {{ p.version }}</span> <span class="open-licence">{{ p.licence }}</span>
        </li>
      </ul>
    </section>
  </HelpPage>
</template>

<style scoped>
.open-group {
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--line);
}

.open-packages {
  margin: 0;
  list-style: none;
  padding: 0;
}

.open-packages li {
  margin: 0 0 var(--space-2);
}

.open-name {
  font-weight: var(--weight-strong);
}

.open-licence,
.open-copyright,
.open-count {
  color: var(--mute);
}

.open-copyright {
  display: block;
  font-size: var(--text-note);
}

/* The text as written: its line breaks and indents kept, a long line wrapped. */
.open-text {
  margin: var(--space-2) 0 0;
  color: var(--mute);
  font-size: var(--text-note);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
