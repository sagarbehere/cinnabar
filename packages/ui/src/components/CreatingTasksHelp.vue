<script setup lang="ts">
// [UI-71] Help → Creating tasks (ADR 041): read-only; the content comes from core's CREATING_HELP_*.
// The example at the top is read live by quick entry and drawn by the entry row's own components.
import {
  CREATING_HELP_EDITING,
  CREATING_HELP_ENTRY,
  CREATING_HELP_VIEW,
  CREATING_HELP_EXAMPLE,
  CREATING_HELP_INTRO,
  CREATING_HELP_VALUES,
  parseQuickEntry,
  type HelpSection,
  type TimeFormat,
} from '@cinnabar/core';
import { computed } from 'vue';
import { quickSummary } from '../logic/quick-entry';
import HelpPage from './HelpPage.vue';
import HelpText from './HelpText.vue';
import QuickEntrySummary from './QuickEntrySummary.vue';
import QuickEntryText from './QuickEntryText.vue';

const props = defineProps<{
  /** YYYY-MM-DD, for the example's dates. */ today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday. */ weekStart: number;
  /** [UI-98] */ timeFormat: TimeFormat;
}>();

// [UI-71] As a new entry row reads it: nothing kept as text yet.
const example = computed(() =>
  parseQuickEntry(CREATING_HELP_EXAMPLE, { properties: [], today: props.today, weekStart: props.weekStart }),
);
const summary = computed(() => quickSummary(example.value, [], props, []));
const sections: HelpSection[] = [CREATING_HELP_ENTRY, CREATING_HELP_VIEW];
</script>

<template>
  <HelpPage label="Creating tasks">
    <p class="intro"><HelpText :text="CREATING_HELP_INTRO" /></p>
    <div class="demo" aria-label="Example entry">
      <QuickEntryText :text="CREATING_HELP_EXAMPLE" :spans="example.spans" />
    </div>
    <QuickEntrySummary v-if="summary" :summary="summary" />

    <section v-for="s in sections" :key="s.heading">
      <h3 class="section-label">{{ s.heading }}</h3>
      <div v-for="(r, i) in s.rows" :key="i" class="row" :class="{ prose: r.codes.length === 0 }">
        <span v-if="r.codes.length" class="codes"
          ><template v-for="(c, j) in r.codes" :key="c"
            ><template v-if="j"> · </template><code class="help-code">{{ c }}</code></template
          ></span
        >
        <span class="meaning"><HelpText :text="r.meaning" /></span>
      </div>
    </section>

    <section>
      <h3 class="section-label">Values</h3>
      <div class="vrow vhead section-label" aria-hidden="true">
        <span>Kind</span><span>Works</span><span>Doesn’t (yet)</span>
      </div>
      <div v-for="v in CREATING_HELP_VALUES" :key="v.kind" class="vrow">
        <span class="kind">{{ v.label }}</span>
        <span><HelpText :text="v.works" /></span>
        <span class="no"><HelpText :text="v.doesnt" /></span>
      </div>
    </section>

    <section>
      <h3 class="section-label">{{ CREATING_HELP_EDITING.heading }}</h3>
      <div v-for="(r, i) in CREATING_HELP_EDITING.rows" :key="i" class="row prose">
        <span><HelpText :text="r.meaning" /></span>
      </div>
    </section>
  </HelpPage>
</template>

<style scoped>
.demo {
  margin: var(--space-3) 0 var(--space-1);
  padding: var(--space-2) var(--space-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  font-size: var(--text-body);
}

.row.prose {
  grid-template-columns: minmax(0, 1fr);
}

.row.prose .meaning {
  color: var(--ink);
}

/* Examples don't break across lines. */
.help :deep(.help-code) {
  white-space: nowrap;
}

.vrow {
  display: grid;
  grid-template-columns: 9.5em minmax(0, 1.3fr) minmax(0, 1fr);
  gap: var(--space-4);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--line);
}

.vhead {
  padding: var(--space-1) 0;
}

.kind {
  font-weight: var(--weight-strong);
}

.no {
  color: var(--mute);
}

@container help (width < 480px) {
  .vrow {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-half);
  }

  .vhead {
    display: none;
  }

  /* On a page as narrow as the phone's, an example in a row's list stays whole, moving to the next line, and only one
     wider than the column wraps, within its own tint, rather than run past the column. Codes inside a sentence keep
     the rule above, staying with their brackets. */
  .codes .help-code {
    display: inline-block;
    max-width: 100%;
    box-sizing: border-box;
    white-space: normal;
  }
}
</style>
