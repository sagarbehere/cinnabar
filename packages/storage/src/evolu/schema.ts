// The Evolu schema, derived from the shared physical schema, plus the local-only `_ui` table.
import * as Evolu from '@evolu/common';
import type { TableName } from '../adapter';
import { SCHEMA, type ColumnType } from '../schema';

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

/**
 * Synced tables mirror SCHEMA. Tables whose names start with `_` never sync ([DATA-13]); `_ui`
 * holds local UI state as JSON by key.
 */
export const EVOLU_SCHEMA = {
  ...(Object.fromEntries(Object.entries(SCHEMA).map(([name, cols]) => [name, table(name, cols)])) as Record<
    TableName,
    ReturnType<typeof table>
  >),
  _ui: { id: Evolu.id('Ui'), value: Evolu.nullOr(Evolu.String) },
};

export type EvoluSchema = typeof EVOLU_SCHEMA;
