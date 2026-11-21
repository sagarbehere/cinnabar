<script setup lang="ts">
import { clearedStorageText } from '@cinnabar/core';
import ClearedStorage from '../components/ClearedStorage.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="ClearedStorage" group="feedback">
    <!-- [UI-111] ADR 211: the web view's data cleared, the account syncing: it can come back (D170). -->
    <Variant title="an account that syncs">
      <ThemePair width="600px"
        ><ClearedStorage :text="clearedStorageText('iOS', { relay: 'wss://sync.example.com' })" reopens
      /></ThemePair>
    </Variant>
    <Variant title="a device that wasn't syncing">
      <ThemePair width="600px"
        ><ClearedStorage :text="clearedStorageText('macOS', { relay: null })" :reopens="false"
      /></ThemePair>
    </Variant>
  </Story>
</template>
