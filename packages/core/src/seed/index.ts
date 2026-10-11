// The seed datasets, built through core (ADR 050): `@cinnabar/core/seed`, for development builds and
// tests only, never part of core's main export.
export { FIXTURE_TASKS, seedFixture } from './fixture';
export { seedLarge, type LargeOptions } from './large';
export { hasTasks, type Seeded, type SeedTask } from './build';
