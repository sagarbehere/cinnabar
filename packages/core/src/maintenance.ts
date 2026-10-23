// Repairs after any change, made here or synced (ADR 057; docs/architecture.md §4 rule 3): the one
// place that writes without a user action. Each part checks first and writes only what needs repair,
// deterministically, so every device computes the same result. Never called from a refresh.
import { REPAIR_DEVICE } from './app-info';
import type { CoreContext } from './context';
import { cycleRepairText, repairCycles } from './cycles';
import { keyRepairText, repairDuplicateKeys } from './repairs/keys';
import { repairLifecycleMixes } from './repairs/lifecycle-mixes';
import { repairOldTypeValues } from './repairs/old-type-values';
import { orphanRepairText, repairOrphans } from './repairs/orphans';
import { repairStatuses } from './repairs/statuses';
import { seedNewAccount } from './views';

/**
 * Every repair, in the order a pass runs them: the one list the report's shape, the empty report, a
 * pass and the sum of passes are worked out from (R-87).
 */
const REPAIRS = {
  /** [TREE-09] Parent cycles broken. */
  cycles: repairCycles,
  /** [DATA-39] Property keys several live properties shared. */
  keys: repairDuplicateKeys,
  /** [DATA-37] Task rows whose lifecycle columns disagreed, settled as they read (no toast); a row in the Trash without a time gets one before an orphan repair copies it ([TREE-18]). */
  lifecycleMixes: repairLifecycleMixes,
  /** [TREE-18] Live tasks moved to the Trash with their deleted parents. */
  orphans: repairOrphans,
  /** [DATA-41] Values of a property's old type, converted or set aside (no toast). */
  oldTypeValues: repairOldTypeValues,
  /** [DATA-06] Task rows with a status neither open nor done, written open as they read (no toast, ADR 113). */
  statuses: repairStatuses,
} satisfies Record<string, (ctx: CoreContext) => Promise<readonly unknown[]>>;

type RepairKind = keyof typeof REPAIRS;

/** What each repair did, by kind (`REPAIRS`). */
export type MaintenanceReport = { [K in RepairKind]: Awaited<ReturnType<(typeof REPAIRS)[K]>> };

/** The kinds in the order a pass runs them (an object's own keys keep the order they were written in). */
const KINDS = Object.keys(REPAIRS) as RepairKind[];

/** A report from one list per kind, in `KINDS`' order (a mapped type the checker can't build in a loop). */
const reportOf = (lists: readonly (readonly unknown[])[]): MaintenanceReport => Object.fromEntries(KINDS.map((k, i) => [k, lists[i]])) as MaintenanceReport;

/** A report of nothing repaired. */
export const NO_REPAIRS: MaintenanceReport = reportOf(KINDS.map(() => []));

const wrote = (r: MaintenanceReport) => KINDS.some((k) => r[k].length > 0);

/** Passes after which a repair is taken to be undoing another's work: the pass stops and logs it (ADR 087). */
export const MAX_REPAIR_PASSES = 5;

/**
 * [DATA-09] The context every repair writes through: signed `repair`, so every device writes the same
 * value and no repair can sign with this device by mistake (ADR 087, N2).
 */
const repairContext = (ctx: CoreContext): CoreContext => ({ ...ctx, device: REPAIR_DEVICE });

/** One pass of every repair, in order. */
async function everyRepair(ctx: CoreContext): Promise<MaintenanceReport> {
  const lists: (readonly unknown[])[] = [];
  for (const kind of KINDS) lists.push(await REPAIRS[kind](ctx));
  return reportOf(lists);
}

/**
 * Runs `pass` until it writes nothing, at most `MAX_REPAIR_PASSES` times, and adds up what it did. A
 * repair's writes can give another work to do, so one pass may not be enough;
 * every repair shrinks what is left, so the cap is reached only by a bug, which is logged (ADR 087).
 */
export async function repeatPasses(ctx: CoreContext, pass: (ctx: CoreContext) => Promise<MaintenanceReport>): Promise<MaintenanceReport> {
  let total = NO_REPAIRS;
  for (let n = 0; n < MAX_REPAIR_PASSES; n++) {
    const r = await pass(ctx);
    if (!wrote(r)) return total;
    const sum = total;
    total = reportOf(KINDS.map((k) => [...sum[k], ...r[k]]));
  }
  ctx.logger.warn(`Repairs still writing after ${MAX_REPAIR_PASSES} passes: one may be undoing another's work.`, total);
  return total;
}

/** Runs every repair, signed `repair`, until there is nothing left to repair; on clean data it writes nothing. */
export async function maintenance(ctx: CoreContext): Promise<MaintenanceReport> {
  return repeatPasses(repairContext(ctx), everyRepair);
}

/** [TREE-09] ADR 169: the cycle repairs a toast names: a move in the Trash isn't one the person sees. */
const shownCycles = (report: MaintenanceReport) => report.cycles.filter((r) => !r.inTrash);

/** What the device that made the repairs tells the person: one sentence per kind, or null (ADR 086, ADR 087). */
export function repairToast(report: MaintenanceReport): string | null {
  const sentences = [
    shownCycles(report).length ? cycleRepairText(shownCycles(report)) : null,
    report.keys.length ? keyRepairText(report.keys) : null,
    report.orphans.length ? orphanRepairText(report.orphans) : null,
  ].filter((t) => t !== null);
  return sentences.length ? sentences.join(' ') : null;
}

/**
 * [VIEW-02] What a device does when it opens an account: a new one gets its built-in views, once
 * (ADR 083); then the repairs, as after any change (ADR 057). An account opened or restored is
 * never seeded, so a device that hasn't synced yet writes nothing over the account's own rows. The app runs the two in
 * two jobs, the list shown between them (ADR 181: `seedNewAccount` in its start, `maintenance` in the job after).
 */
export async function startAccount(ctx: CoreContext, o: { created: boolean }): Promise<MaintenanceReport> {
  if (o.created) await seedNewAccount(ctx);
  return maintenance(ctx);
}
