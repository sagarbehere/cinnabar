<script setup lang="ts">
import { createDefaultRegistry, FILTER_HELP, FILTER_HELP_NOTES, shortcutSheet, type PropertyDef } from '@cinnabar/core';
import { asPropId, asPropKey } from '@cinnabar/filter';
import CreatingTasksHelp from '../components/CreatingTasksHelp.vue';
import FilterSyntaxHelp from '../components/FilterSyntaxHelp.vue';
import HelpScreen from '../components/HelpScreen.vue';
import RemovingHelp from '../components/RemovingHelp.vue';
import ShortcutsHelp from '../components/ShortcutsHelp.vue';
import ThemePair from './ThemePair.vue';

/** The property `P` sets, so the sheet lists `P` (ADR 108). */
const priority: PropertyDef = {
  id: asPropId('p'),
  key: asPropKey('priority'),
  name: 'Priority',
  type: 'select',
  options: [],
  default_value: null,
  show_as_chip: true,
  inherited: false,
  order_key: 'a',
};
const shortcuts = shortcutSheet(createDefaultRegistry(), 'mac', { properties: [priority], pBinding: undefined });
</script>

<template>
  <Story title="HelpScreen" group="settings">
    <Variant title="filter syntax">
      <ThemePair width="1100px" height="900px">
        <HelpScreen page="syntax" :removing-help="false"
          ><FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="keyboard shortcuts">
      <ThemePair width="1100px" height="900px">
        <HelpScreen page="keys" :removing-help="false"><ShortcutsHelp :groups="shortcuts" /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="creating tasks">
      <ThemePair width="1100px" height="1700px">
        <HelpScreen page="creating" :removing-help="false"
          ><CreatingTasksHelp today="2026-10-01" :week-start="1" time-format="24h"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-112] The Mac app's fourth page (D171). -->
    <Variant title="removing from this Mac">
      <ThemePair width="1100px" height="900px">
        <HelpScreen page="removing" removing-help><RemovingHelp /></HelpScreen>
      </ThemePair>
    </Variant>
  </Story>
</template>
