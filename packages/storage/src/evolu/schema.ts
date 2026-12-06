// The Evolu schema, derived from the shared physical schema and its local-only tables.
import * as Evolu from '@evolu/common';
import type { LocalTableName, TableName } from '../adapter';
import { LOCAL_SCHEMA, SCHEMA, type ColumnType } from '../schema';

const COLUMN: Record<ColumnType, Evolu.AnyType> = {
  text: Evolu.nullOr(Evolu.String),
  json: Evolu.nullOr(Evolu.String),
  integer: Evolu.nullOr(Evolu.Int),
  real: Evolu.nullOr(Evolu.FiniteNumber),
  boolean: Evolu.nullOr(Evolu.SqliteBoolean),
};

const table = (name: string, columns: Readonly<Record<string, ColumnType>>) => ({
  // Evolu wants a literal table name for the id brand; the tables are generated from SCHEMA.
  id: Evolu.id(name as 'Row'),
  ...Object.fromEntries(Object.entries(columns).map(([c, t]) => [c, COLUMN[t]])),
});

/** The local tables but `_ui`, whose shape (and id brand) predates `LOCAL_SCHEMA`. */
const agentTables = Object.fromEntries(
  Object.entries(LOCAL_SCHEMA)
    .filter(([name]) => name !== '_ui')
    .map(([name, cols]) => [name, table(name, cols)]),
) as Record<Exclude<LocalTableName, '_ui'>, ReturnType<typeof table>>;

/**
 * Synced tables mirror SCHEMA. Tables whose names start with `_` never sync ([DATA-13]): `LOCAL_SCHEMA`'s; `_ui`
 * holds local UI state as JSON by key.
 */
export const EVOLU_SCHEMA = {
  ...(Object.fromEntries(Object.entries(SCHEMA).map(([name, cols]) => [name, table(name, cols)])) as Record<
    TableName,
    ReturnType<typeof table>
  >),
  _ui: { id: Evolu.id('Ui'), value: Evolu.nullOr(Evolu.String) },
  ...agentTables,
};

export type EvoluSchema = typeof EVOLU_SCHEMA;

/**
 * Tests: the Evolu schema of a newer version, which knows `extra` too (columns of a table, or tables of their own):
 * a replica opened with it plays a newer device (ADR 250 decision 11).
 */
export function newerEvoluSchema(extra: Readonly<Record<string, Readonly<Record<string, ColumnType>>>>) {
  const tables: Record<string, Readonly<Record<string, ColumnType>>> = { ...SCHEMA };
  for (const [name, cols] of Object.entries(extra)) tables[name] = { ...tables[name], ...cols };
  return {
    ...EVOLU_SCHEMA,
    ...Object.fromEntries(Object.entries(tables).map(([name, cols]) => [name, table(name, cols)])),
  };
}
