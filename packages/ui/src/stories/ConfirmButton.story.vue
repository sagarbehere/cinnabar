<script setup lang="ts">
import { onMounted, ref } from 'vue';
import ConfirmButton from '../components/ConfirmButton.vue';
import ThemePair from './ThemePair.vue';

// [UI-58] [UI-65] ADR 104: the two-step button, before and after its first click; a command that
// deletes looks so (`view.delete`), another doesn't (`view.reset`). The armed ones are clicked once on mounting.
const armed = ref<HTMLElement>();
onMounted(() => armed.value?.querySelectorAll('button').forEach((b) => b.click()));
</script>

<template>
  <Story title="ConfirmButton" group="controls">
    <Variant title="before the first click">
      <ThemePair>
        <div style="display: flex; gap: 12px">
          <ConfirmButton command="view.reset" label="Reset…" armed-label="Reset Today" subject="v" view="v" />
          <ConfirmButton command="view.delete" label="Delete…" armed-label="Delete Today" subject="v" view="v" />
        </div>
      </ThemePair>
    </Variant>
    <Variant title="armed">
      <div ref="armed">
        <ThemePair>
          <div style="display: flex; gap: 12px">
            <ConfirmButton command="view.reset" label="Reset…" armed-label="Reset Today" subject="v" view="v" />
            <ConfirmButton command="view.delete" label="Delete…" armed-label="Delete Today" subject="v" view="v" />
          </div>
        </ThemePair>
      </div>
    </Variant>
  </Story>
</template>
