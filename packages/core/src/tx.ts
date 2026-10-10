// Records a set of writes and their inverse, then applies them in one storage transaction.
// The inverse is what undo applies ([CMD-15], [CMD-16]).
import type { MutationOp, Row, SqlValue, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';

/** Forward and inverse ops of one user action. Replaying `forward` is idempotent (inserts are upserts). */
export interface ChangeSet {
  forward: MutationOp[];
  inverse: MutationOp[];
}

export class Tx {
  private readonly forward: MutationOp[] = [];
  /** Original values of each touched row's columns, captured before the first write. */
  private readonly originals = new Map<string, { table: TableName; id: string; existed: boolean; values: Row }>();

  constructor(private readonly ctx: CoreContext) {}

  get isEmpty() {
    return this.forward.length === 0;
  }

  /** Inserts a row with a new (or given) id and returns the id. */
  insert(table: TableName, values: Row, id = this.ctx.ids()): string {
    const key = `${table}:${id}`;
    if (!this.originals.has(key)) this.originals.set(key, { table, id, existed: false, values: {} });
    this.forward.push({ type: 'upsert', table, id, values: { ...values, isDeleted: 0 } });
    return id;
  }

  /** Updates columns of an existing row. */
  async update(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, Object.keys(values));
    this.forward.push({ type: 'update', table, id, values });
  }

  /** Inserts or updates a row whose id is deterministic ([DATA-21], [DATA-25]). */
  async upsert(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, [...Object.keys(values), 'isDeleted']);
    this.forward.push({ type: 'upsert', table, id, values });
  }

  /**
   * Like `upsert`, for a row the caller has already read (`current`, or undefined when it doesn't
   * exist): its originals come from that, with no query (an import reads rows in chunks, ADR 063).
   */
  upsertKnown(table: TableName, id: string, values: Row, current: Row | undefined): void {
    this.remember(table, id, current, [...Object.keys(values), 'isDeleted']);
    this.forward.push({ type: 'upsert', table, id, values });
  }

  private async capture(table: TableName, id: string, columns: string[]) {
    if (this.originals.has(`${table}:${id}`)) return this.remember(table, id, undefined, columns);
    const [row] = await this.ctx.storage.query({ sql: `SELECT * FROM ${table} WHERE id = ?`, params: [id] });
    this.remember(table, id, row, columns);
  }

  /** Records a row's originals the first time it is touched (from `row` as read); later touches add columns. */
  private remember(table: TableName, id: string, row: Row | undefined, columns: string[]) {
    const key = `${table}:${id}`;
    let original = this.originals.get(key);
    if (!original) {
      original = { table, id, existed: row !== undefined, values: {} };
      this.originals.set(key, original);
      if (row) for (const [c, v] of Object.entries(row)) original.values[c] = v as SqlValue;
    }
    // Columns first written by this transaction on a row it created stay out of the inverse.
    if (original.existed) for (const c of columns) if (!(c in original.values)) original.values[c] = null;
  }

  private inverse(): MutationOp[] {
    return [...this.originals.values()].reverse().map((o) => {
      if (!o.existed) return { type: 'update', table: o.table, id: o.id, values: { isDeleted: 1 } };
      const values: Row = {};
      for (const op of this.forward) {
        if (op.table !== o.table || (op.type === 'insert' ? op.values.id : op.id) !== o.id) continue;
        // A row written without isDeleted (e.g. by an import) has none; "not deleted" is 0, and Evolu won't store null there.
        for (const c of Object.keys(op.values)) values[c] = o.values[c] ?? (c === 'isDeleted' ? 0 : null);
      }
      return { type: 'update', table: o.table, id: o.id, values };
    });
  }

  async commit(): Promise<ChangeSet> {
    const set: ChangeSet = { forward: [...this.forward], inverse: this.inverse() };
    if (set.forward.length) await this.ctx.storage.mutate(set.forward);
    return set;
  }
}
