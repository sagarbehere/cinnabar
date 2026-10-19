// [UI-82] This build's facts (ADR 150), which `vite.config.ts` defines when the app is built; null on the development server.
import type { BuildFacts } from '@cinnabar/core/app-info';

declare const __APP_BUILD__: BuildFacts | null;

export const BUILD: BuildFacts | null = __APP_BUILD__;
