<script setup lang="ts">
// [UI-60] Help text with `code` in backticks and, outside code, keys in braces in the registry's
// notation ({keys:Enter}), shown as this platform shows them ([CMD-07], ADR 102 decision 5).
import { computed } from 'vue';
import { useHelpKeys } from '../logic/key-hints';

const props = defineProps<{ text: string }>();
const keyText = useHelpKeys(); // the help content's `{keys:…}`: data, its examples checked by a test (ADR 165); shown after a touch too ([UI-86])
const parts = computed(() =>
  props.text.split('`').flatMap((t, i): { t: string; kind: 'text' | 'code' | 'key' }[] => {
    if (i % 2 === 1) return [{ t, kind: 'code' }];
    return t
      .split(/\{keys:([^}]+)\}/)
      .map((u, j) => (j % 2 === 1 ? { t: keyText(u), kind: 'key' } : { t: u, kind: 'text' }));
  }),
);
</script>

<template>
  <span
    ><template v-for="(p, i) in parts" :key="i"
      ><code v-if="p.kind === 'code'" class="help-code">{{ p.t }}</code
      ><kbd v-else-if="p.kind === 'key'">{{ p.t }}</kbd
      ><template v-else>{{ p.t }}</template></template
    ></span
  >
</template>
