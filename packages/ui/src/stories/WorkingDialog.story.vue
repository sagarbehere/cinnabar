<script setup lang="ts">
import { BUSY_TEXT } from '@cinnabar/core';
import WorkingDialog from '../components/WorkingDialog.vue';

// [EXP-10] ADR 182: a modal, so each theme is its own variant (as ConfirmDialog's).
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="WorkingDialog" group="feedback">
    <Variant title="an import · light" :setup-app="() => setTheme('light')"><WorkingDialog text="Importing 10000 tasks…" /></Variant>
    <Variant title="an import · dark" :setup-app="() => setTheme('dark')"><WorkingDialog text="Importing 10000 tasks…" /></Variant>
    <Variant title="after 30 seconds · light" :setup-app="() => setTheme('light')"><WorkingDialog text="Importing 10000 tasks…" :long="BUSY_TEXT.long" /></Variant>
  </Story>
</template>
