// Records a set of writes and what they changed, then applies them in one storage transaction.
// Undo and redo work out their writes from that record when they run (`undo-rows.ts`; [CMD-15],
// [CMD-16], ADR 080).
import type { MutationOp, Row, SqlValue, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';

/** One row a command touched: whether it created it, what it left there, and what was there before. */
export interface RowChange {
  table: TableName;
  id: string;
  created: boolean;
  /** Each column the command wrote, as it left it. */
  after: Row;
  /** The row as it was before the command, every column (empty for a row it created). */
  original: Row;
}

/** What one user action did. Replaying `forward` is idempotent (inserts are upserts). */
export interface ChangeSet {
  forward: MutationOp[];
  /** The rows touched, in the order first touched. */
  rows: RowChange[];
}

export class Tx {
  private readonly forward: MutationOp[] = [];
  /** Original values of each touched row's columns, captured before the first write. */
  private readonly originals = new Map<string, { table: TableName; id: string; existed: boolean; values: Row }>();
  /** Each written row's values so far, by table and id: what the rows will hold once this applies. */
  private readonly pending = new Map<TableName, Map<string, Row>>();

  constructor(private readonly ctx: CoreContext) {}

  /**
   * The rows of `table` this transaction has written so far, with the values written and whether it
   * created them: what a read planning the next write must lay over the stored rows (ADR 081).
   */
  written(table: TableName): ReadonlyMap<string, { values: Row; created: boolean }> {
    const out = new Map<string, { values: Row; created: boolean }>();
    for (const [id, values] of this.pending.get(table) ?? []) out.set(id, { values, created: this.originals.get(`${table}:${id}`)?.existed === false });
    return out;
  }

  private write(op: MutationOp & { id: string }) {
    this.forward.push(op);
    let rows = this.pending.get(op.table);
    if (!rows) this.pending.set(op.table, (rows = new Map()));
    rows.set(op.id, { ...rows.get(op.id), ...op.values });
  }

  get isEmpty() {
    return this.forward.length === 0;
  }

  /** Inserts a row with a new (or given) id and returns the id. */
  insert(table: TableName, values: Row, id = this.ctx.ids()): string {
    const key = `${table}:${id}`;
    if (!this.originals.has(key)) this.originals.set(key, { table, id, existed: false, values: {} });
    this.write({ type: 'upsert', table, id, values: { ...values, isDeleted: 0 } });
    return id;
  }

  /** Updates columns of an existing row. */
  async update(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, Object.keys(values));
    this.write({ type: 'update', table, id, values });
  }

  /** Inserts or updates a row whose id is deterministic ([DATA-21], [DATA-25]). */
  async upsert(table: TableName, id: string, values: Row): Promise<void> {
    await this.capture(table, id, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values });
  }

  /**
   * Like `upsert`, for a row the caller has already read (`current`, or undefined when it doesn't
   * exist): its originals come from that, with no query (an import reads rows in chunks, ADR 063).
   */
  upsertKnown(table: TableName, id: string, values: Row, current: Row | undefined): void {
    this.remember(table, id, current, [...Object.keys(values), 'isDeleted']);
    this.write({ type: 'upsert', table, id, values });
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
    // A written column the stored row doesn't have yet held nothing before.
    if (original.existed) for (const c of columns) if (!(c in original.values)) original.values[c] = null;
  }

  private rows(): RowChange[] {
    return [...this.originals.values()].map((o) => ({
      table: o.table, id: o.id, created: !o.existed, after: { ...this.pending.get(o.table)?.get(o.id) }, original: o.values,
    }));
  }

  async commit(): Promise<ChangeSet> {
    const set: ChangeSet = { forward: [...this.forward], rows: this.rows() };
    if (set.forward.length) await this.ctx.storage.mutate(set.forward);
    return set;
  }
}
