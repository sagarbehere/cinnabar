// Repairs after any change, made here or synced (ADR 057; docs/architecture.md §4 rule 3): the one
// place that writes without a user action. Each part checks first and writes only what needs repair,
// deterministically, so every device computes the same result. Never called from a refresh.
import { REPAIR_DEVICE } from './app-info';
import type { CoreContext } from './context';
import { cycleRepairText, repairCycles, type CycleRepair } from './cycles';
import { keyRepairText, repairDuplicateKeys, type KeyRepair } from './repairs/keys';
import { repairLifecycleMixes } from './repairs/lifecycle-mixes';
import { repairOldTypeValues, type OldTypeRepair } from './repairs/old-type-values';
import { repairOptionLists } from './repairs/option-lists';
import { orphanRepairText, repairOrphans, type OrphanRepair } from './repairs/orphans';
import { retireOldBuiltinViews, seedNewAccount } from './views';

export interface MaintenanceReport {
  /** [VIEW-02] Built-in views this version lists as retired, now plain views. */
  retiredViews: number;
  /** [TREE-09] Parent cycles broken. */
  cycles: CycleRepair[];
  /** [DATA-39] Property keys several live properties shared. */
  keys: KeyRepair[];
  /** [TREE-18] Live tasks moved to the Trash with their deleted parents. */
  orphans: OrphanRepair[];
  /** [DATA-37] Task rows whose lifecycle columns disagreed, settled as they read (no toast). */
  lifecycleMixes: string[];
  /** [DATA-40] Multi-select values moved from a JSON list to rows (no toast). */
  optionLists: string[];
  /** [DATA-41] Values of a property's old type, converted or set aside (no toast). */
  oldTypeValues: OldTypeRepair[];
}

/** Passes after which a repair is taken to be undoing another's work: the pass stops and logs it (ADR 087). */
export const MAX_REPAIR_PASSES = 5;

const NOTHING: MaintenanceReport = { retiredViews: 0, cycles: [], keys: [], orphans: [], lifecycleMixes: [], optionLists: [], oldTypeValues: [] };
const wrote = (r: MaintenanceReport) => r.retiredViews > 0 || [r.cycles, r.keys, r.orphans, r.lifecycleMixes, r.optionLists, r.oldTypeValues].some((list) => list.length > 0);

/**
 * [DATA-09] The context every repair writes through: signed `repair`, so every device writes the same
 * value and no repair can sign with this device by mistake (ADR 087, N2).
 */
export const repairContext = (ctx: CoreContext): CoreContext => ({ ...ctx, device: REPAIR_DEVICE });

/** One pass of every repair, in order. */
async function everyRepair(ctx: CoreContext): Promise<MaintenanceReport> {
  return {
    retiredViews: await retireOldBuiltinViews(ctx),
    cycles: await repairCycles(ctx),
    keys: await repairDuplicateKeys(ctx),
    orphans: await repairOrphans(ctx),
    lifecycleMixes: await repairLifecycleMixes(ctx),
    optionLists: await repairOptionLists(ctx),
    oldTypeValues: await repairOldTypeValues(ctx),
  };
}

/**
 * Runs `pass` until it writes nothing, at most `MAX_REPAIR_PASSES` times, and adds up what it did. A
 * repair's writes can give another work to do, so one pass may not be enough;
 * every repair shrinks what is left, so the cap is reached only by a bug, which is logged (ADR 087).
 */
export async function repeatPasses(ctx: CoreContext, pass: (ctx: CoreContext) => Promise<MaintenanceReport>): Promise<MaintenanceReport> {
  let total = NOTHING;
  for (let n = 0; n < MAX_REPAIR_PASSES; n++) {
    const r = await pass(ctx);
    if (!wrote(r)) return total;
    total = {
      retiredViews: total.retiredViews + r.retiredViews,
      cycles: [...total.cycles, ...r.cycles],
      keys: [...total.keys, ...r.keys],
      orphans: [...total.orphans, ...r.orphans],
      lifecycleMixes: [...total.lifecycleMixes, ...r.lifecycleMixes],
      optionLists: [...total.optionLists, ...r.optionLists],
      oldTypeValues: [...total.oldTypeValues, ...r.oldTypeValues],
    };
  }
  ctx.logger.warn(`Repairs still writing after ${MAX_REPAIR_PASSES} passes: one may be undoing another's work.`, total);
  return total;
}

/** Runs every repair, signed `repair`, until there is nothing left to repair; on clean data it writes nothing. */
export async function maintenance(ctx: CoreContext): Promise<MaintenanceReport> {
  return repeatPasses(repairContext(ctx), everyRepair);
}

/** What the device that made the repairs tells the person: one sentence per kind, or null (ADR 086, ADR 087). */
export function repairToast(report: MaintenanceReport): string | null {
  const sentences = [
    report.cycles.length ? cycleRepairText(report.cycles) : null,
    report.keys.length ? keyRepairText(report.keys) : null,
    report.orphans.length ? orphanRepairText(report.orphans) : null,
  ].filter((t) => t !== null);
  return sentences.length ? sentences.join(' ') : null;
}

/**
 * [VIEW-02] What a device does when it opens an account: a new one gets its built-in views, once
 * (ADR 083); then the repairs, as after any change (ADR 057). An account opened or restored is
 * never seeded, so a device that hasn't synced yet writes nothing over the account's own rows.
 */
export async function startAccount(ctx: CoreContext, o: { created: boolean }): Promise<MaintenanceReport> {
  if (o.created) await seedNewAccount(ctx);
  return maintenance(ctx);
}
