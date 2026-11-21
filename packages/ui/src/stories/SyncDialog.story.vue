<script setup lang="ts">
import SyncDialog from '../components/SyncDialog.vue';

// [UI-23] The sync dialog (ADR 139, layout A): a modal, so each theme is its own variant.
const phrase =
  'orbit velvet harbor lumber pilot crisp sudden maple gentle drift oyster canvas frozen ladder quarter neutral bamboo tunnel vivid early honey salmon random pledge';
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="SyncDialog" group="pickers">
    <Variant title="the two ways · light" :setup-app="() => setTheme('light')"
      ><SyncDialog page="choose" :phrase="phrase" :tasks="0" :error="null"
    /></Variant>
    <Variant title="the two ways · dark" :setup-app="() => setTheme('dark')"
      ><SyncDialog page="choose" :phrase="phrase" :tasks="0" :error="null"
    /></Variant>
    <Variant title="the relay, refused · light" :setup-app="() => setTheme('light')"
      ><SyncDialog
        page="relay"
        :phrase="phrase"
        :tasks="0"
        error="A relay is an address such as wss://sync.example.com."
    /></Variant>
    <Variant title="the phrase · light" :setup-app="() => setTheme('light')"
      ><SyncDialog page="phrase" :phrase="phrase" :tasks="0" :error="null"
    /></Variant>
    <Variant title="the phrase · dark" :setup-app="() => setTheme('dark')"
      ><SyncDialog page="phrase" :phrase="phrase" :tasks="0" :error="null"
    /></Variant>
    <Variant title="joining, on a device with tasks · light" :setup-app="() => setTheme('light')"
      ><SyncDialog page="join" :phrase="phrase" :tasks="12" :error="null"
    /></Variant>
    <Variant title="joining, on a device with tasks · dark" :setup-app="() => setTheme('dark')"
      ><SyncDialog page="join" :phrase="phrase" :tasks="12" :error="null"
    /></Variant>
    <Variant title="joining, on an empty device · light" :setup-app="() => setTheme('light')"
      ><SyncDialog page="join" :phrase="phrase" :tasks="0" error="This device already uses that account."
    /></Variant>
  </Story>
</template>
