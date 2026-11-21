import { createDefaultRegistry, NOTHING_LOADED } from '@cinnabar/core';
import { defineSetupVue3 } from '@histoire/plugin-vue';
import { DANGER_OF, helpKeysFor, KEY_GLYPHS, KEY_NOTATION, KEY_OF, keyOfFor, TITLE_OF } from '../logic/key-hints';
import '../styles/app.css';
import './sandbox.css';

// [UI-61] Controls show their command's key from the registry, as in the app (macOS keys).
const registry = createDefaultRegistry();
const keyOf = keyOfFor(
  (id) => registry.keyOf(id, 'mac'),
  'mac',
  () => true,
); // the desktop's, with its keys ([UI-86])

export const setupVue3 = defineSetupVue3(({ app }) => {
  app.provide(KEY_OF, keyOf);
  app.provide(KEY_NOTATION, helpKeysFor('mac'));
  app.provide(KEY_GLYPHS, () => true);
  app.provide(DANGER_OF, (id: string) => registry.dangerOf(id));
  app.provide(TITLE_OF, (id: string) => registry.titleOf(id, NOTHING_LOADED));
});
