<script setup lang="ts">
import SidebarLink from '../components/SidebarLink.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="SidebarLink" group="navigation">
    <Variant title="active"
      ><ThemePair width="248px"
        ><SidebarLink name="Today" icon="star" tone="star" :filled="true" :count="11" :active="true" /></ThemePair
    ></Variant>
    <Variant title="inactive"
      ><ThemePair width="248px"
        ><SidebarLink name="Inbox" icon="inbox" tone="acc" :count="3" :active="false" /></ThemePair
    ></Variant>
    <Variant title="task done (VIEW-17)"
      ><ThemePair width="248px"
        ><SidebarLink
          name="Plan trip"
          icon="project"
          :active="false"
          :finished="{ state: 'done', text: '“Plan trip” is done' }" /></ThemePair
    ></Variant>
    <Variant title="task in the Trash (VIEW-17)"
      ><ThemePair width="248px"
        ><SidebarLink
          name="Plan trip"
          icon="project"
          :active="false"
          :finished="{ state: 'trash', text: '“Plan trip” is in the Trash' }" /></ThemePair
    ></Variant>
  </Story>
</template>
