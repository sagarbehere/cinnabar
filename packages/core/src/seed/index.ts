// The seed datasets, built through core (ADR 050): `@cinnabar/core/seed`, for development builds and
// tests only, never part of core's main export.
export { FIXTURE_TASKS, seedFixture } from './fixture';
export { LARGE_DUE_MINUTE, seedLarge } from './large';
export { hasTasks, type Seeded } from './build';
