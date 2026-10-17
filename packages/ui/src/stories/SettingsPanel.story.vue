<script setup lang="ts">
import SettingsPanel from '../components/SettingsPanel.vue';
import ThemePair from './ThemePair.vue';
</script>

<template>
  <Story title="SettingsPanel" group="settings">
    <Variant title="eyebrow, title and a section">
      <ThemePair width="700px">
        <div style="display: flex">
          <SettingsPanel label="View" eyebrow="Your view">
            <h2 class="title panel-title">Deep work</h2>
            <p>Shows the tasks tagged #focus that are open.</p>
          </SettingsPanel>
        </div>
      </ThemePair>
    </Variant>
  </Story>
</template>
