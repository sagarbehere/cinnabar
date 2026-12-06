// Storage: the adapter interface and the physical schema (the tasks_v projection is core's, ADR 059).
// The Node-only SQLite adapter is at `@cinnabar/storage/sqlite`.
// Named, not `export *`: only what other workspaces import (ADR 117); knip counts an export nothing uses.
export type { Row, StorageAdapter } from './adapter';
export { LOCAL_SCHEMA, SCHEMA } from './schema';
