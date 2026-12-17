<script setup lang="ts">
// [UI-120] ADR 255 decision 6: a setting kept on this device only, its row's label with the "This device" pill; the
// label is one of core's list (`SETTINGS_KEPT_HERE`), so a pill is drawn only on a row the list names.
import type { KeptHereLabel } from '@cinnabar/core';
import ThisDevice from './ThisDevice.vue';

defineProps<{ label: KeptHereLabel }>();
</script>

<template>
  <span class="device-label">{{ label }} <ThisDevice /></span>
</template>
