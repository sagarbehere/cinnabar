<script setup lang="ts">
import { joinText } from '@cinnabar/core';
import AddDeviceDialog from '../components/AddDeviceDialog.vue';

// [UI-80] Add a device (ADR 146): a modal, so each theme is its own variant. A made-up phrase: the code is real.
const phrase =
  'orbit velvet harbor lumber pilot crisp sudden maple gentle drift oyster canvas frozen ladder quarter neutral bamboo tunnel vivid early honey salmon random pledge';
const relay = 'wss://sync.example.com';
const text = joinText(phrase, relay);
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="AddDeviceDialog" group="pickers">
    <Variant title="the warning · light" :setup-app="() => setTheme('light')"
      ><AddDeviceDialog page="warning" :text="text" :phrase="phrase" :relay="relay"
    /></Variant>
    <Variant title="the code · light" :setup-app="() => setTheme('light')"
      ><AddDeviceDialog page="code" :text="text" :phrase="phrase" :relay="relay"
    /></Variant>
    <Variant title="the code · dark" :setup-app="() => setTheme('dark')"
      ><AddDeviceDialog page="code" :text="text" :phrase="phrase" :relay="relay"
    /></Variant>
    <Variant title="the words · light" :setup-app="() => setTheme('light')"
      ><AddDeviceDialog page="words" :text="text" :phrase="phrase" :relay="relay"
    /></Variant>
  </Story>
</template>
