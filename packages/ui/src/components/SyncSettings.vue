<script setup lang="ts">
// [UI-23] [UI-77] Settings → Sync: while this device syncs, the switch ([UI-78]), its status, its relay and the owner id,
// adding a device and removing sync; otherwise, setting it up.
import { OWNER_ID_NOTE, SYNC_SETTINGS_KEYS, type SyncShown } from '@cinnabar/core';
import { computed } from 'vue';
import { useKeyText, withKey } from '../logic/key-hints';
import CommandButton from './CommandButton.vue';
import CommandSwitch from './CommandSwitch.vue';
import ThisDevice from './ThisDevice.vue';
import KeptHereLabel from './KeptHereLabel.vue';
import { THIS_DEVICE_DESCRIPTION } from '../logic/this-device';
import SettingsBox from './SettingsBox.vue';
import SyncDot from './SyncDot.vue';

defineProps<{
  /** [SYNC-19] This device's relay; null, local-only. */
  relay?: string | null | undefined;
  /** While it syncs: its status, as core words it ([UI-76]), and this account's id, the relay's owner id. */
  sync?: SyncShown | undefined;
  accountId?: string | undefined;
  /** [UI-78] Sync is paused on this device. */
  paused?: boolean | undefined;
}>();
const emit = defineEmits<{
  /** *Copy* beside the owner id. */
  'copy-owner-id': [];
}>();

const keyText = useKeyText();
/** [UI-61] [UI-77] *Copy*'s tooltip, with its key. */
const copyTitle = computed(() => withKey('Copy owner id', keyText(SYNC_SETTINGS_KEYS.copyOwnerId))); // [UI-86] follows the glyphs
</script>

<template>
  <div class="panel">
    <template v-if="relay">
      <ThisDevice sentence />
      <div class="row">
        <KeptHereLabel label="Sync" />
        <CommandSwitch
          :checked="!paused"
          label="Sync"
          :aria-description="THIS_DEVICE_DESCRIPTION"
          on="sync.resume"
          off="sync.pause"
        />
      </div>
      <div class="row">
        <span>Status</span>
        <span class="value"><SyncDot v-if="sync" :tone="sync.tone" />{{ sync?.words }}</span>
      </div>
      <p v-if="sync?.upToDate || sync?.hint" class="note">{{ [sync.upToDate, sync.hint].filter(Boolean).join(' ') }}</p>
      <div class="row">
        <KeptHereLabel label="Relay" /><code class="relay">{{ relay }}</code>
      </div>
      <p class="note">This device syncs through it.</p>
      <div class="row">
        <span>Owner id</span>
        <span class="value"
          ><code class="relay">{{ accountId }}</code
          ><button type="button" class="button" :title="copyTitle" @click="emit('copy-owner-id')">Copy</button></span
        >
      </div>
      <p class="note">{{ OWNER_ID_NOTE }}</p>
      <div class="boxes">
        <SettingsBox title="Add a device">
          <p>Shows a code your other device scans to join this account.</p>
          <template #action
            ><CommandButton v-slot="{ label }" command="sync.addDevice" class="button">{{
              label
            }}</CommandButton></template
          >
        </SettingsBox>
        <SettingsBox title="Remove sync from this device">
          <p>Forgets the relay. This device keeps its data; to sync again, set up sync.</p>
          <template #action><CommandButton command="sync.remove" class="button">Remove sync…</CommandButton></template>
        </SettingsBox>
      </div>
    </template>
    <template v-else>
      <div class="row">
        <span>Sync is off</span>
        <CommandButton v-slot="{ label }" command="sync.setUp" class="button">{{ label }}</CommandButton>
      </div>
      <p class="note">
        This device keeps its data to itself. Sync this account to your other devices, or join an account you use on
        another device.
      </p>
    </template>
  </div>
</template>

<style scoped src="./settings-rows.css"></style>
<style scoped>
.relay {
  font-family: var(--font-mono);
  font-size: var(--text-note);
}
</style>
