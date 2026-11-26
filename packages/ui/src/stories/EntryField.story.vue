<script setup lang="ts">
// [UI-68] Quick entry in the entry row: tints, the summary line, a part kept as text.
import { DEFAULT_WORKDAYS, type PropertyDef } from '@cinnabar/core';
import { asPropId, asPropKey } from '@cinnabar/filter';
import EntryField from '../components/EntryField.vue';
import ThemePair from './ThemePair.vue';

const prop = (key: string, name: string, type: PropertyDef['type'], options: string[] = []): PropertyDef => ({
  id: asPropId(key),
  key: asPropKey(key),
  name,
  type,
  options: options.map((label) => ({ id: `${key}-${label}`, label })),
  default_value: null,
  show_as_chip: true,
  inherited: false,
  order_key: key,
});
const properties = [
  prop('a-priority', 'Priority', 'select', ['P1', 'P2', 'P3', 'P4']),
  prop('b-estimate', 'Estimate', 'duration'),
];
const today = '2026-09-30';
</script>

<template>
  <Story title="EntryField" group="list">
    <Variant title="fields recognised">
      <ThemePair width="760px"
        ><EntryField
          model-value="Call mum about the insurance #calls tomorrow due fri"
          label="New task title"
          :properties="properties"
          :tags="['calls']"
          :today="today"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
      /></ThemePair>
    </Variant>
    <Variant title="dictated">
      <ThemePair width="760px"
        ><EntryField
          model-value="Fix the gutter estimate 1 hour priority P1 tag home deadline October 15."
          label="New task title"
          :properties="properties"
          :tags="[]"
          :today="today"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
      /></ThemePair>
    </Variant>
    <Variant title="needs a title">
      <ThemePair width="760px"
        ><EntryField
          model-value="#calls tomorrow"
          label="New task title"
          :properties="properties"
          :tags="['calls']"
          :today="today"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
      /></ThemePair>
    </Variant>
    <Variant title="plain title">
      <ThemePair width="760px"
        ><EntryField
          model-value="Buy milk"
          label="New task title"
          :properties="properties"
          :tags="[]"
          :today="today"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
      /></ThemePair>
    </Variant>
    <!-- [UI-25] OQ-26 (a): the quick-add sheet's field, each recognised part with its own Keep as text -->
    <Variant title="on touch, 390px wide">
      <ThemePair width="390px"
        ><EntryField
          model-value="Call mum tomorrow #calls"
          label="New task title"
          :properties="properties"
          :tags="['calls']"
          :today="today"
          :week-start="1"
          :workdays="DEFAULT_WORKDAYS"
          time-format="24h"
          finger
      /></ThemePair>
    </Variant>
  </Story>
</template>
