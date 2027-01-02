<script setup lang="ts">
import { BUSY_TEXT } from '@cinnabar/core';
import Toast from '../components/Toast.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="Toast" group="feedback">
    <Variant title="drop with undo">
      <ThemePair width="560px" height="200px"
        ><Toast message="Do date → Sun 27 Sep · Deadline → Sun 4 Oct" :undo-version="1"
      /></ThemePair>
    </Variant>
    <Variant title="message only">
      <ThemePair width="560px" height="200px"><Toast message="Already in Today" /></ThemePair>
    </Variant>
    <Variant title="a long message, cut at eight lines">
      <ThemePair width="560px" height="300px"
        ><Toast
          :message="`Prompt → ${'Compare the 2026 and 2027 rules, list only what changes, and name your sources. '.repeat(20)}`"
          :undo-version="1"
      /></ThemePair>
    </Variant>
    <Variant title="a slow job, above a toast">
      <ThemePair width="560px" height="240px"><Toast message="Already in Today" :busy="BUSY_TEXT.working" /></ThemePair>
    </Variant>
  </Story>
</template>
