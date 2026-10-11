<script setup lang="ts">
// [UI-71] Help → Creating tasks (ADR 041): read-only; the content comes from core's CREATING_HELP_*.
// The example at the top is read live by quick entry, as the entry row would read it.
import {
  CREATING_HELP_EDITING, CREATING_HELP_ENTRY, CREATING_HELP_VIEW, CREATING_HELP_EXAMPLE, CREATING_HELP_INTRO, CREATING_HELP_VALUES, parseQuickEntry, type HelpSection,
} from '@cinnabar/core';
import { computed } from 'vue';
import { quickSummary } from '../logic/quick-entry';
import HelpPage from './HelpPage.vue';
import HelpText from './HelpText.vue';

const props = defineProps<{ /** YYYY-MM-DD, for the example's dates. */ today: string; /** [DATA-27] 1 = Monday … 7 = Sunday. */ weekStart: number }>();

const example = computed(() => {
  const q = parseQuickEntry(CREATING_HELP_EXAMPLE, { properties: [], today: props.today, weekStart: props.weekStart });
  const pieces: { text: string; tint: boolean }[] = [];
  let at = 0;
  for (const s of q.spans) {
    if (s.start > at) pieces.push({ text: CREATING_HELP_EXAMPLE.slice(at, s.start), tint: false });
    pieces.push({ text: CREATING_HELP_EXAMPLE.slice(s.start, s.end), tint: true });
    at = s.end;
  }
  if (at < CREATING_HELP_EXAMPLE.length) pieces.push({ text: CREATING_HELP_EXAMPLE.slice(at), tint: false });
  const sum = quickSummary(q, [], props.today, []);
  const line = sum ? [`Creates “${sum.title}”`, ...sum.parts.map((p) => (p.label ? `${p.label} ${p.value}` : p.value))].join(' · ') : '';
  return { pieces, line };
});
const sections: HelpSection[] = [CREATING_HELP_ENTRY, CREATING_HELP_VIEW];
</script>

<template>
  <HelpPage label="Creating tasks">
    <p class="intro">{{ CREATING_HELP_INTRO }}</p>
    <div class="demo" aria-label="Example entry"><template v-for="(p, i) in example.pieces" :key="i"><span v-if="p.tint" class="tint">{{ p.text }}</span><template v-else>{{ p.text }}</template></template></div>
    <p class="demo-summary">{{ example.line }}</p>

    <section v-for="s in sections" :key="s.heading">
      <h3>{{ s.heading }}</h3>
      <div v-for="(r, i) in s.rows" :key="i" class="row" :class="{ prose: r.codes.length === 0 }">
        <span v-if="r.codes.length" class="codes"><template v-for="(c, j) in r.codes" :key="c"><template v-if="j"> · </template><code class="help-code">{{ c }}</code></template></span>
        <span class="meaning"><HelpText :text="r.meaning" /></span>
      </div>
    </section>

    <section>
      <h3>Values</h3>
      <div class="vrow vhead" aria-hidden="true"><span>Kind</span><span>Works</span><span>Doesn’t (yet)</span></div>
      <div v-for="v in CREATING_HELP_VALUES" :key="v.kind" class="vrow">
        <span class="kind">{{ v.label }}</span>
        <span><HelpText :text="v.works" /></span>
        <span class="no"><HelpText :text="v.doesnt" /></span>
      </div>
    </section>

    <section>
      <h3>{{ CREATING_HELP_EDITING.heading }}</h3>
      <div v-for="(r, i) in CREATING_HELP_EDITING.rows" :key="i" class="row prose"><span><HelpText :text="r.meaning" /></span></div>
    </section>
  </HelpPage>
</template>

<style scoped>
.demo {
  margin: 10px 0 4px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--pane);
  font-size: 15px;
}

.tint {
  color: var(--acc);
  background: var(--acc-soft);
  border-radius: var(--radius-tint);
  padding: 1px 0;
}

.demo-summary {
  margin: 0 0 4px 2px;
  font-size: 13px;
  color: var(--mute);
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
  gap: 14px;
  padding: 7px 0;
  border-bottom: 1px solid var(--line);
}

.vhead {
  padding: 4px 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: var(--mute);
}

.kind {
  font-weight: 600;
}

.no {
  color: var(--mute);
}

@container help (width < 480px) {
  .vrow {
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
  }

  .vhead {
    display: none;
  }
}
</style>
