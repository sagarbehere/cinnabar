<script setup lang="ts">
import ViewNotice from '../components/ViewNotice.vue';
import ThemePair from './ThemePair.vue';

// [VIEW-17] The notice above the list of a view whose task is done, in the Trash or deleted forever.
const unpin = 'view.unpin' as const;
const del = 'view.delete' as const;
</script>

<template>
  <Story title="ViewNotice" group="list">
    <Variant title="done"
      ><ThemePair width="640px"
        ><ViewNotice message="“Plan trip” is done." icon="check" :actions="[unpin, del]" /></ThemePair
    ></Variant>
    <Variant title="in the Trash"
      ><ThemePair width="640px"
        ><ViewNotice
          message="“Plan trip” is in the Trash."
          icon="trash"
          :actions="['view.restoreTask' as const, unpin, del]" /></ThemePair
    ></Variant>
    <Variant title="deleted forever"
      ><ThemePair width="640px"
        ><ViewNotice
          message="The task this view showed was deleted forever."
          icon="blocked"
          :actions="[del]" /></ThemePair
    ></Variant>
  </Story>
</template>
