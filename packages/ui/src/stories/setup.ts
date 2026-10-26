import { createDefaultRegistry, formatKeys, NOTHING_LOADED } from '@cinnabar/core';
import { defineSetupVue3 } from '@histoire/plugin-vue';
import { DANGER_OF, KEY_NOTATION, KEY_OF, keyOfFor, TITLE_OF } from '../logic/key-hints';
import '../styles/app.css';

// [UI-61] Controls show their command's key from the registry, as in the app (macOS keys).
const registry = createDefaultRegistry();
const keyOf = keyOfFor((id) => registry.keyOf(id, 'mac'), 'mac', () => true); // the desktop's, with its keys ([UI-86])

export const setupVue3 = defineSetupVue3(({ app }) => {
  app.provide(KEY_OF, keyOf);
  app.provide(KEY_NOTATION, (keys: string) => formatKeys(keys, 'mac'));
  app.provide(DANGER_OF, (id: string) => registry.dangerOf(id));
  app.provide(TITLE_OF, (id: string) => registry.titleOf(id, NOTHING_LOADED));
});
