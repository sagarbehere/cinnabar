import { createDefaultRegistry, formatKeys } from '@cinnabar/core';
import { defineSetupVue3 } from '@histoire/plugin-vue';
import { DANGER_OF, KEY_OF } from '../logic/key-hints';
import '../styles/app.css';

// [UI-61] Controls show their command's key from the registry, as in the app (macOS keys).
const registry = createDefaultRegistry();
const keyOf = (id: string) => {
  const keys = id.startsWith('keys:') ? id.slice(5) : registry.get(id)?.keys?.[0]?.keys;
  return keys ? formatKeys(keys, 'mac') : undefined;
};

export const setupVue3 = defineSetupVue3(({ app }) => {
  app.provide(KEY_OF, keyOf);
  app.provide(DANGER_OF, (id: string) => registry.get(id)?.danger === true);
});
