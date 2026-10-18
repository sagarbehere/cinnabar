<script setup lang="ts">
import ViewNotice from '../components/ViewNotice.vue';
import ThemePair from './ThemePair.vue';

// [VIEW-17] The notice above the list of a view whose task is done, in the Trash or deleted forever.
const unpin = { id: 'view.unpin', label: 'Unpin from sidebar' } as const;
const del = { id: 'view.delete', label: 'Delete view' } as const;
</script>

<template>
  <Story title="ViewNotice" group="list">
    <Variant title="done"><ThemePair width="640px"><ViewNotice message="“Plan trip” is done." icon="check" :actions="[unpin, del]" /></ThemePair></Variant>
    <Variant title="in the Trash"><ThemePair width="640px"><ViewNotice message="“Plan trip” is in the Trash." icon="trash" :actions="[{ id: 'view.restoreTask' as const, label: 'Restore task' }, unpin, del]" /></ThemePair></Variant>
    <Variant title="deleted forever"><ThemePair width="640px"><ViewNotice message="The task this view showed was deleted forever." icon="blocked" :actions="[del]" /></ThemePair></Variant>
  </Story>
</template>
