<script setup lang="ts">
import { createDefaultRegistry, FILTER_HELP, FILTER_HELP_NOTES, shortcutSheet, type PropertyDef } from '@cinnabar/core';
import { asPropId, asPropKey } from '@cinnabar/filter';
import CreatingTasksHelp from '../components/CreatingTasksHelp.vue';
import FilterSyntaxHelp from '../components/FilterSyntaxHelp.vue';
import HelpScreen from '../components/HelpScreen.vue';
import AboutHelp from '../components/AboutHelp.vue';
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
/** [UI-87] The phone's arrangement: its sizes, and Help one screen at a time. */
const phone = () => document.documentElement.setAttribute('data-arrangement', 'phone');
const shortcuts = shortcutSheet(createDefaultRegistry(), 'mac', { properties: [priority], pBinding: undefined });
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
        <HelpScreen page="creating"
          ><CreatingTasksHelp today="2026-10-01" :week-start="1" time-format="24h"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-117] About, last everywhere: the version, and placeholders for the licence and the source. -->
    <Variant title="about">
      <ThemePair width="1100px" height="700px">
        <HelpScreen page="about"><AboutHelp version="Version 0.1.0 · Build 2277 (5bc09a5)" /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-87] on the phone, as Settings there: its list of pages, then a page over it -->
    <Variant title="the phone: its pages, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="420px">
        <HelpScreen page="syntax" phone-screen="pages" :shortcuts="false" diagnostics />
      </ThemePair>
    </Variant>
    <Variant title="the phone: a page, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="700px">
        <HelpScreen page="about" phone-screen="page" :shortcuts="false"
          ><AboutHelp version="Version 0.1.0 · Build 2277 (5bc09a5)"
        /></HelpScreen>
      </ThemePair>
    </Variant>
  </Story>
</template>
