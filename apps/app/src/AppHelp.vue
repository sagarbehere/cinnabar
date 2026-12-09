<script setup lang="ts">
// Help ([UI-60]), wired to the store: the page shown, each page's content, and About's build, links and licence
// ([UI-117]).
import { APP_VERSION, versionText } from '@cinnabar/core/app-info';
import {
  AboutHelp,
  CreatingTasksHelp,
  DiagnosticsHelp,
  FilterSyntaxHelp,
  HelpScreen,
  LicenceHelp,
  OpenSourceHelp,
  ShortcutsHelp,
} from '@cinnabar/ui';
import { aboutRows, HELP_SUBPAGES } from '@cinnabar/ui/logic';
import { FILTER_HELP, FILTER_HELP_NOTES } from '@cinnabar/core';
import { BUILD, LINKS } from './build-info';
import type { AppStore } from './store';

defineProps<{ store: AppStore }>();
/** [UI-117] The app's icon in Help → About: the web app's (`WEB_ICONS`, in `public/`), served beside the page. */
const APP_ICON = `${import.meta.env.BASE_URL}icons/192x192.png`;
</script>

<template>
  <HelpScreen
    :page="store.state.helpPage"
    :pages="store.helpPages.value"
    :phone-screen="store.state.phone ? store.state.helpPhoneScreen : null"
    :subpage="store.state.helpSubpage && HELP_SUBPAGES[store.state.helpSubpage].title"
    @page="(k) => store.openHelp(k)"
    v-slot="{ page }"
  >
    <CreatingTasksHelp
      v-if="page === 'creating'"
      :today="store.state.today"
      :week-start="store.weekStart.value"
      :time-format="store.timeFormat.value"
    />
    <FilterSyntaxHelp v-else-if="page === 'syntax'" :sections="FILTER_HELP" :notes="FILTER_HELP_NOTES" />
    <DiagnosticsHelp
      v-else-if="page === 'diagnostics' && store.diagnostics.value"
      :log="store.diagnostics.value"
      :detailed="store.state.detailedTiming"
      @copy="store.copyWakeLog()"
    /><!-- [UI-116] its tab only where the log is written -->
    <ShortcutsHelp v-else-if="page === 'keys'" :groups="store.shortcutGroups.value" />
    <LicenceHelp
      v-else-if="page === 'about' && store.state.helpSubpage === 'licence'"
      :texts="store.state.licenceTexts ?? []"
    /><!-- [UI-117] under About -->
    <OpenSourceHelp
      v-else-if="page === 'about' && store.state.helpSubpage === 'openSource' && store.state.openSource"
      :list="store.state.openSource"
    /><!-- [UI-117] under About -->
    <AboutHelp
      v-else-if="page === 'about'"
      :version="versionText(APP_VERSION, BUILD)"
      :icon="APP_ICON"
      :rows="aboutRows(LINKS)"
    />
  </HelpScreen>
</template>
