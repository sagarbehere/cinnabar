<script setup lang="ts">
import SettingsBox from '../components/SettingsBox.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="SettingsBox" group="settings">
    <Variant title="a box with its action">
      <ThemePair width="560px">
        <SettingsBox title="Delete view">
          <p>Deletes the view, not its tasks. Can be undone.</p>
          <template #action><button type="button">Delete…</button></template>
        </SettingsBox>
      </ThemePair>
    </Variant>
  </Story>
</template>
