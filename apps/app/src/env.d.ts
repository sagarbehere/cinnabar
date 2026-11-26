/// <reference types="vite/client" />
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, unknown>;
  export default component;
}

/** [UI-117] *All open-source licences*, made when the app is built (`vite.config.ts`, `scripts/lib/licences.ts`). */
declare module 'virtual:open-source-licences' {
  import type { OpenSourceList } from '@cinnabar/core/app-info';
  const list: OpenSourceList;
  export default list;
}
