<script setup lang="ts">
import { UPDATE_READY } from '@cinnabar/core';
import UpdateBanner from '../components/UpdateBanner.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="UpdateBanner" group="feedback">
    <!-- [UI-81] A new version waits (ADR 147 decision 6). -->
    <Variant title="a new version waits">
      <ThemePair width="1100px" height="64px"><UpdateBanner :text="UPDATE_READY" /></ThemePair>
    </Variant>
  </Story>
</template>
