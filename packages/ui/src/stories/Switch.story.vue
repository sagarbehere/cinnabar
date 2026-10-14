<script setup lang="ts">
import Switch from '../components/Switch.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Switch" group="controls">
    <Variant title="off and on">
      <ThemePair>
        <div style="display: flex; gap: 12px">
          <Switch :checked="false" label="Pin to sidebar" />
          <Switch :checked="true" label="Pin to sidebar" />
        </div>
      </ThemePair>
    </Variant>
  </Story>
</template>
