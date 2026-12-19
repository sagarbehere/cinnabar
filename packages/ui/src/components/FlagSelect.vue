<script setup lang="ts">
// [UI-44] [UI-51] ADR 151: a flag's menu, in the detail pane and the pane for several tasks: Yes, No, or following the
// parent (`follow`, core's words), as `PaneSelect` draws it.
import type { FlagField } from '@cinnabar/filter';
import { computed } from 'vue';
import PaneSelect from './PaneSelect.vue';

const props = defineProps<{ field: FlagField; own: boolean | null; follow: string; mixed?: boolean | undefined }>();
const emit = defineEmits<{ set: [value: boolean | null] }>();

const VALUES = { yes: true, no: false, inherit: null } as const;
type Choice = keyof typeof VALUES;
const choices = computed(() => [
  { value: 'yes' as const, label: 'Yes' },
  { value: 'no' as const, label: 'No' },
  { value: 'inherit' as const, label: props.follow },
]);
const current = computed((): Choice => (props.own === null ? 'inherit' : props.own ? 'yes' : 'no'));
</script>

<template>
  <PaneSelect
    :field="field"
    :choices="choices"
    :value="current"
    :mixed="mixed"
    @set="(c: Choice) => emit('set', VALUES[c])"
  />
</template>
