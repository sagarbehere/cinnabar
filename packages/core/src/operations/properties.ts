// Domain operations on properties, addressed by id (ADR 077). Each runs inside the caller's
// transaction, so a command stays one undo step.
import { CoreError, type CoreContext } from '../context';
import { renamePropertyKeyTx, viewsTakingKey } from '../properties';
import { allProperties, type Schema } from '../query';
import type { Tx } from '../tx';

export type RenamedKey =
  | { renamed: true }
  /** Nothing was written: views use the new key and would start reading this property ([PROP-24]). */
  | { needsConfirmation: { views: string[] } };

/**
 * Renames a property's key, rewriting the views that use it ([PROP-05]–[PROP-07]). When views
 * already use the new key, they would start reading this property: unless `confirmed`, nothing is
 * written and the result names them, so the app asks and the agent can say so ([PROP-24], ADR 069).
 */
export async function renamePropertyKey(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: string; key: string; confirmed?: boolean | undefined }): Promise<RenamedKey> {
  const p = allProperties(schema).find((x) => x.id === input.id); // [PROP-22] a flagged key is renamed to fix it
  if (!p) throw new CoreError('That property doesn’t exist.');
  const views = input.confirmed === true || input.key === p.key ? [] : await viewsTakingKey(ctx, input.key);
  if (views.length) return { needsConfirmation: { views } };
  await renamePropertyKeyTx(tx, ctx, schema, p.key, input.key);
  return { renamed: true };
}
