<script setup lang="ts">
import { createDefaultRegistry, FILTER_HELP, FILTER_HELP_NOTES, shortcutSheet, type PropertyDef } from '@cinnabar/core';
import { asPropId, asPropKey } from '@cinnabar/filter';
import CreatingTasksHelp from '../components/CreatingTasksHelp.vue';
import FilterSyntaxHelp from '../components/FilterSyntaxHelp.vue';
import HelpScreen from '../components/HelpScreen.vue';
import AboutHelp from '../components/AboutHelp.vue';
import LicenceHelp from '../components/LicenceHelp.vue';
import OpenSourceHelp from '../components/OpenSourceHelp.vue';
import { aboutRows } from '../logic/about';
import ShortcutsHelp from '../components/ShortcutsHelp.vue';
import ThemePair from './ThemePair.vue';
import { offeredHelpPages } from '../logic/screens';

/** The pages each Help screen offers, as the store works them out ([UI-86]). */
const PAGES = {
  desktop: offeredHelpPages({ phone: false, diagnostics: false }),
  phone: offeredHelpPages({ phone: true, diagnostics: false }),
  phoneDiag: offeredHelpPages({ phone: true, diagnostics: true }),
};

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
/** [UI-117] A fork's links, as its `project-links.json` gives them (ADR 235 decision 5); the app's icon from its public files. */
const rows = aboutRows({
  source: 'https://github.com/example/todo',
  website: 'https://example.org',
  support: 'help@example.org',
});
const icon = 'icons/192x192.png';
/** [UI-117] The licence page's shape, with the texts cut short. */
const licences = [
  {
    title: 'GNU Affero General Public License 3.0',
    text: '                    GNU AFFERO GENERAL PUBLIC LICENSE\n                       Version 3, 19 November 2007\n\n Copyright (C) 2007 Free Software Foundation, Inc. <https://fsf.org/>\n Everyone is permitted to copy and distribute verbatim copies\n of this license document, but changing it is not allowed.',
  },
  {
    title: 'The filter language: MIT License',
    text: 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software…',
  },
];
/** [UI-117] All open-source licences' shape: two texts, a package under each, one without a licence file. */
const openSource = {
  groups: [
    {
      text: 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy…',
      packages: [
        { name: 'vue', version: '3.5.43', licence: 'MIT', copyright: ['Copyright (c) 2018-present, Yuxi (Evan) You'] },
        { name: 'reka-ui', version: '2.10.5', licence: 'MIT', copyright: [] },
      ],
    },
    {
      text: 'Apache License\nVersion 2.0, January 2004\n…',
      packages: [{ name: 'tauri', version: '2.12.0', licence: 'Apache-2.0 OR MIT', copyright: [] }],
    },
  ],
  unfiled: [{ name: 'objc2', version: '0.6.3', licence: 'MIT', copyright: [] }],
};
const shortcuts = shortcutSheet(createDefaultRegistry(), 'mac', { properties: [priority], pBinding: undefined });
</script>

<template>
  <Story title="HelpScreen" group="settings">
    <Variant title="filter syntax">
      <ThemePair width="1100px" height="900px">
        <HelpScreen :pages="PAGES.desktop" page="syntax"
          ><FilterSyntaxHelp :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="keyboard shortcuts">
      <ThemePair width="1100px" height="900px">
        <HelpScreen :pages="PAGES.desktop" page="keys"><ShortcutsHelp :groups="shortcuts" /></HelpScreen>
      </ThemePair>
    </Variant>
    <Variant title="creating tasks">
      <ThemePair width="1100px" height="1700px">
        <HelpScreen :pages="PAGES.desktop" page="creating"
          ><CreatingTasksHelp today="2026-10-01" :week-start="1" time-format="24h"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-117] About, last everywhere (layout B): the icon, the name and the build; the links' list; Built with. -->
    <Variant title="about">
      <ThemePair width="1100px" height="700px">
        <HelpScreen :pages="PAGES.desktop" page="about"
          ><AboutHelp version="Version 0.1.0 · Build 2277 (5bc09a5)" :icon="icon" :rows="rows"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-87] on the phone, as Settings there: its list of pages, then a page over it -->
    <Variant title="the phone: its pages, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="420px">
        <HelpScreen :pages="PAGES.phoneDiag" page="syntax" phone-screen="pages" />
      </ThemePair>
    </Variant>
    <Variant title="the phone: a page, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="700px">
        <HelpScreen :pages="PAGES.phone" page="about" phone-screen="page"
          ><AboutHelp version="Version 0.1.0 · Build 2277 (5bc09a5)" :icon="icon" :rows="rows"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-117] About's Licence over About: "‹" going back to it -->
    <Variant title="the phone: the licence, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="520px">
        <HelpScreen :pages="PAGES.phone" page="about" phone-screen="subpage" subpage="License"
          ><LicenceHelp :texts="licences"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-117] All open-source licences over About -->
    <Variant title="the phone: all open-source licences, 390px wide" :setup-app="phone">
      <ThemePair width="390px" height="640px">
        <HelpScreen :pages="PAGES.phone" page="about" phone-screen="subpage" subpage="All open-source licenses"
          ><OpenSourceHelp :list="openSource"
        /></HelpScreen>
      </ThemePair>
    </Variant>
    <!-- [UI-117] About's Licence on the desktop: headed in the page under Help's title, About's tab still marked -->
    <Variant title="the licence under About">
      <ThemePair width="1100px" height="520px">
        <HelpScreen :pages="PAGES.desktop" page="about" subpage="License"><LicenceHelp :texts="licences" /></HelpScreen>
      </ThemePair>
    </Variant>
  </Story>
</template>
