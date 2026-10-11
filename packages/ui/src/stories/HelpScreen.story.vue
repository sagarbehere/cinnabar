<script setup lang="ts">
import { createDefaultRegistry, FILTER_HELP, FILTER_HELP_NOTES, shortcutSheet } from '@cinnabar/core';
import CreatingTasksHelp from '../components/CreatingTasksHelp.vue';
import FilterSyntaxHelp from '../components/FilterSyntaxHelp.vue';
import HelpScreen from '../components/HelpScreen.vue';
import ShortcutsHelp from '../components/ShortcutsHelp.vue';
import ThemePair from './ThemePair.vue';

const shortcuts = shortcutSheet(createDefaultRegistry(), 'mac');
</script>

<template>
  <Story title="HelpScreen" group="settings">
    <Variant title="filter syntax">
      <ThemePair width="1100px" height="900px">
        <HelpScreen page="syntax"><FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="keyboard shortcuts">
      <ThemePair width="1100px" height="900px">
        <HelpScreen page="keys"><ShortcutsHelp :groups="shortcuts" /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="creating tasks">
      <ThemePair width="1100px" height="1700px">
        <HelpScreen page="creating"><CreatingTasksHelp today="2026-10-01" :week-start="1" /></HelpScreen>
      </ThemePair>
    </Variant>
  </Story>
</template>
