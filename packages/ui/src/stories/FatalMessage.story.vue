<script setup lang="ts">
import { ERASE_HELD, FATAL_TEXT } from '@cinnabar/core';
import FatalMessage from '../components/FatalMessage.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="FatalMessage" group="feedback">
    <!-- [UI-73] [CMD-53] An erase that deleted nothing: the reason, and Reload (ADR 176, D60). -->
    <Variant title="an erase that deleted nothing">
      <ThemePair width="600px"
        ><FatalMessage :text="FATAL_TEXT['erase-failed']" :reason="ERASE_HELD" reload
      /></ThemePair>
    </Variant>
    <Variant title="another window erasing">
      <ThemePair width="600px"><FatalMessage :text="FATAL_TEXT['erasing-elsewhere']" /></ThemePair>
    </Variant>
    <Variant title="an erase that couldn't keep its new account">
      <ThemePair width="600px"
        ><FatalMessage
          :text="FATAL_TEXT['erase-unfinished']"
          reason="The Keychain didn’t keep the recovery phrase."
          reload
      /></ThemePair>
    </Variant>
  </Story>
</template>
