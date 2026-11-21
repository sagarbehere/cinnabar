<script setup lang="ts">
import { BUSY_TEXT, importingText } from '@cinnabar/core';
import WorkingDialog from '../components/WorkingDialog.vue';

// [EXP-10] ADR 182: a modal, so each theme is its own variant (as ConfirmDialog's).
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
// The words core gives an import; the count as a 10,000-task file's.
const words = { ...importingText({ text: '' }), text: 'Importing 10000 tasks…' };
</script>

<template>
  <Story title="WorkingDialog" group="feedback">
    <Variant title="an import · light" :setup-app="() => setTheme('light')"
      ><WorkingDialog :text="words.text" :note="words.note"
    /></Variant>
    <Variant title="an import · dark" :setup-app="() => setTheme('dark')"
      ><WorkingDialog :text="words.text" :note="words.note"
    /></Variant>
    <Variant title="after 30 seconds · light" :setup-app="() => setTheme('light')"
      ><WorkingDialog :text="words.text" :note="words.note" :long="BUSY_TEXT.long"
    /></Variant>
  </Story>
</template>
