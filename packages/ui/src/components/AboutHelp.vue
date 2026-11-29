<script setup lang="ts">
// [UI-117] Help → About (ADR 235 decision 4, the owner's layout B): the app's icon and name, its version and build
// under them; then a list whose rows open their page or link, each a command (its title the row's label); then what the
// app is built with, and the full list of what it contains (decision 8). Read-only.
import { APP_DISPLAY_NAME } from '@cinnabar/core/app-info';
import CommandButton from './CommandButton.vue';
import HelpPage from './HelpPage.vue';
import { builtWithText, type AboutRow } from '../logic/about';

defineProps<{
  /** Which build this is, as core words it ([UI-82]): its version, build number and hash. */
  version: string;
  /** The app's icon, a square the page rounds. */
  icon: string;
  /** The list's rows (`aboutRows`): the links the build has. */
  rows: readonly AboutRow[];
}>();
</script>

<template>
  <HelpPage label="About">
    <div class="about-head">
      <img class="about-icon" :src="icon" alt="" />
      <p class="about-name">{{ APP_DISPLAY_NAME }}</p>
      <p class="about-version">{{ version }}</p>
    </div>
    <nav class="about-list" aria-label="About links">
      <CommandButton
        v-for="row in rows"
        :key="row.command"
        v-slot="{ label }"
        :command="row.command"
        class="about-row list-item"
      >
        <!-- the space between label and value, written out: a screen reader reads "Source code github.com/…" -->
        <span class="about-label">{{ label }}</span
        >{{ ' '
        }}<span class="about-value"
          ><template v-for="(part, i) in row.value.split('/')" :key="i"
            ><template v-if="i > 0">/<wbr /></template>{{ part }}</template
          ></span
        >
      </CommandButton>
    </nav>
    <h3 class="about-section section-label">Built with</h3>
    <p class="about-built">{{ builtWithText() }}</p>
    <nav class="about-list about-all" aria-label="Open-source licenses">
      <CommandButton v-slot="{ label }" command="help.openSource" class="about-row list-item">
        <span class="about-label">{{ label }}</span>
      </CommandButton>
    </nav>
  </HelpPage>
</template>

<style scoped>
.about-head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2) 0 var(--space-5);
  text-align: center;
}

.about-icon {
  width: var(--app-icon);
  height: var(--app-icon);
  border: 1px solid var(--line); /* its square's edge, on a page of the icon's own colour */
  border-radius: var(--radius-app-icon);
}

.about-name {
  margin: var(--space-2) 0 0;
  font-family: var(--font-display);
  font-size: var(--text-pane-title);
}

.about-version {
  margin: 0;
  color: var(--mute);
}

.about-list {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line);
}

.about-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--row-h);
  padding: 0 var(--space-1);
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

/* The chevron drawn, not written, with no words for a screen reader, as Help's list of pages draws it. */
.about-row::after {
  content: '›' / '';
  color: var(--mute);
}

.about-label {
  flex: 1 0 auto;
  white-space: nowrap; /* "Source code" on one line, beside a long address that wraps instead */
}

.about-value {
  min-width: 0;
  color: var(--mute);
  text-align: right;
  overflow-wrap: anywhere; /* a long one breaks after a slash (`<wbr>`), mid-word only if it must */
}

.about-section {
  margin: var(--space-6) 0 var(--space-2);
}

.about-built {
  margin: 0;
  color: var(--mute);
}

.about-all {
  margin-top: var(--space-4);
}
</style>
