<script setup lang="ts">
import { QUESTION_KEYS, SYNC_DIALOG_KEYS } from '@cinnabar/core';
import ExportFirstButton from '../components/ExportFirstButton.vue';
import ThemePair from './ThemePair.vue';

// [UI-23] [UI-93] *Export first*, as the erase's question and Join and replace each offer it, with that dialog's key (R-254).
</script>

<template>
  <Story title="ExportFirstButton" group="controls">
    <Variant title="in the erase's question and in Join and replace">
      <ThemePair>
        <div style="display: flex; gap: 12px">
          <ExportFirstButton :keys="QUESTION_KEYS.exportFirst" />
          <ExportFirstButton :keys="SYNC_DIALOG_KEYS.exportFirst" />
        </div>
      </ThemePair>
    </Variant>
  </Story>
</template>
