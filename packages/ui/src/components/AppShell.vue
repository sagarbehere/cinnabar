<script setup lang="ts">
// Desktop layout: sidebar | main list | detail pane (ADR 009). [UI-83] [UI-84] ADR 172: on the phone (`phoneTop`), the
// screens stack, each full screen: only the top one shows, the others stay drawn below it, so a list keeps its place.
defineProps<{ phoneTop?: 'views' | 'main' | 'detail' | null }>();
</script>

<template>
  <div class="shell" :class="{ phone: !!phoneTop }">
    <div v-show="!phoneTop || phoneTop === 'views'" class="part sidebar-part"><slot name="sidebar" /></div>
    <main v-show="!phoneTop || phoneTop === 'main'" class="main"><slot /></main>
    <div v-show="!phoneTop || phoneTop === 'detail'" class="part detail-part"><slot name="detail" /></div>
  </div>
</template>

<style scoped>
.shell {
  display: flex;
  height: 100%;
  background: var(--bg);
  color: var(--ink);
  overflow: hidden;
  container: shell / inline-size;
}

/* [UI-05] D90 (the iPad check's W1, W3; the owner, 2026-11-01): too narrow for the sidebar, a pane and a list 444px wide
   (`--sidebar-w`, `--pane-w` and 444px: a container query can't read a variable), the sidebar gives way while a pane is open, or a
   screen that draws two columns of its own (`data-wide`: Settings' list and panel). */
@container shell (width < 1100px) {
  .shell:not(.phone):has(> .detail-part > *) > .sidebar-part,
  .shell:not(.phone):has(> .main [data-wide]) > .sidebar-part {
    display: none;
  }
}

.part {
  display: contents; /* the desktop's sidebar and pane are the shell's own columns */
}

.main {
  position: relative; /* [UI-96] an iPad's floating + stands in it */
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* The phone: the part on top takes the whole screen. */
.phone > .part {
  display: flex;
  flex: 1;
  min-width: 0;
}

.phone > .part > :deep(*) {
  flex: 1;
  width: auto;
  max-width: none;
}
</style>
