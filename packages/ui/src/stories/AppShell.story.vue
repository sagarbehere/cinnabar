<script setup lang="ts">
import AppShell from '../components/AppShell.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="AppShell" group="layout">
    <Variant title="three panes">
      <ThemePair width="720px" height="240px">
        <AppShell>
          <template #sidebar
            ><div style="width: 160px; background: var(--side); border-right: 1px solid var(--line)"
          /></template>
          <div style="padding: 16px">Main list</div>
          <template #detail
            ><div style="width: 200px; background: var(--pane); border-left: 1px solid var(--line)"
          /></template>
        </AppShell>
      </ThemePair>
    </Variant>
  </Story>
</template>
