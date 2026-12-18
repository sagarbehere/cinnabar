<script setup lang="ts">
import { completeSubtasksQuestion, discardChangesQuestion, eraseQuestion, type SubtasksQuestion } from '@cinnabar/core';
import ConfirmDialog, { type ConfirmChoice } from '../components/ConfirmDialog.vue';

// [TREE-11] The dialog is a modal, so each theme is its own variant. Its words are core's, as the app's are.
const one = completeSubtasksQuestion({
  tasks: [{ id: 'a', title: 'Plan trip', kind: 'task' }],
  openSubtasks: ['b', 'c', 'd', 'e'],
});
const several = completeSubtasksQuestion({
  tasks: ['a', 'b', 'c'].map((id) => ({ id, title: id, kind: 'task' as const })),
  openSubtasks: ['d', 'e', 'f', 'g', 'h', 'i', 'j'],
});
const answers = (q: SubtasksQuestion): ConfirmChoice[] => [
  { value: 'only-this', label: q.only, key: 'O' },
  { value: 'all', label: q.all, default: true },
];
// [UI-67] The view editor's question (ADR 105): no default answer, so "Keep editing" (its cancel) has the focus.
const discard = discardChangesQuestion('This week');
const discardChoices: ConfirmChoice[] = [{ value: 'discard', label: discard.discard, danger: true }];
// [UI-93] Erasing this device's data while it syncs (ADR 176): two paragraphs under the question, Export first on the left.
const erase = eraseQuestion(true);
const eraseChoices: ConfirmChoice[] = [{ value: 'erase', label: erase.erase, danger: true }];
const setTheme = (theme: string) => document.documentElement.setAttribute('data-theme', theme);
</script>

<template>
  <Story title="ConfirmDialog" group="pickers">
    <Variant title="one task · light" :setup-app="() => setTheme('light')"
      ><ConfirmDialog :title="one.title" :message="one.message" :choices="answers(one)"
    /></Variant>
    <Variant title="one task · dark" :setup-app="() => setTheme('dark')"
      ><ConfirmDialog :title="one.title" :message="one.message" :choices="answers(one)"
    /></Variant>
    <Variant title="several · light" :setup-app="() => setTheme('light')"
      ><ConfirmDialog :title="several.title" :message="several.message" :choices="answers(several)"
    /></Variant>
    <Variant title="the view editor's question · light" :setup-app="() => setTheme('light')"
      ><ConfirmDialog
        :title="discard.title"
        :message="discard.message"
        :cancel-label="discard.stay"
        :choices="discardChoices"
    /></Variant>
    <Variant title="the view editor's question · dark" :setup-app="() => setTheme('dark')"
      ><ConfirmDialog
        :title="discard.title"
        :message="discard.message"
        :cancel-label="discard.stay"
        :choices="discardChoices"
    /></Variant>
    <Variant title="erasing this device's data · light" :setup-app="() => setTheme('light')"
      ><ConfirmDialog
        :title="erase.message"
        :message="erase.message"
        :detail="erase.detail"
        :choices="eraseChoices"
        export-first
    /></Variant>
    <Variant title="erasing this device's data · dark" :setup-app="() => setTheme('dark')"
      ><ConfirmDialog
        :title="erase.message"
        :message="erase.message"
        :detail="erase.detail"
        :choices="eraseChoices"
        export-first
    /></Variant>
  </Story>
</template>
