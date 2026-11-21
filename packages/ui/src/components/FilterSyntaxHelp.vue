<script setup lang="ts">
// [UI-60] Help → Filter syntax: read-only; the rows come from core's FILTER_HELP.
import type { HelpSection } from '@cinnabar/core';
import HelpPage from './HelpPage.vue';
import HelpText from './HelpText.vue';

defineProps<{ sections: readonly HelpSection[]; notes: readonly string[] }>();
</script>

<template>
  <HelpPage label="Filter syntax">
    <section v-for="s in sections" :key="s.heading">
      <h3 class="section-label">{{ s.heading }}</h3>
      <p v-if="s.intro" class="intro"><HelpText :text="s.intro" /></p>
      <div v-for="r in s.rows" :key="r.codes.join()" class="row">
        <span class="codes"
          ><template v-for="(c, i) in r.codes" :key="c"
            ><template v-if="i"> · </template><code class="help-code">{{ c }}</code></template
          ></span
        >
        <span class="meaning"><HelpText :text="r.meaning" /></span>
      </div>
    </section>
    <section>
      <h3 class="section-label">Good to know</h3>
      <ul>
        <li v-for="n in notes" :key="n"><HelpText :text="n" /></li>
      </ul>
    </section>
  </HelpPage>
</template>
