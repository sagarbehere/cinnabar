// [UI-82] This build's facts (ADR 150), which `vite.config.ts` defines when the app is built; null on the development server.
import type { BuildFacts, ProjectLinks } from '@cinnabar/core/app-info';

declare const __APP_BUILD__: BuildFacts | null;

export const BUILD: BuildFacts | null = __APP_BUILD__;

declare const __APP_LINKS__: ProjectLinks;

/** [UI-117] ADR 235 decision 5: the project's links, from the build's settings (on the development server too). */
export const LINKS: ProjectLinks = __APP_LINKS__;
