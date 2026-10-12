// Repairs after any change, made here or synced (ADR 057; docs/architecture.md §4 rule 3): the one
// place that writes without a user action. Each part checks first and writes only what needs repair,
// deterministically, so every device computes the same result. Never called from a refresh.
import type { CoreContext } from './context';
import { cycleRepairText, repairCycles, type CycleRepair } from './cycles';
import { retireOldBuiltinViews, seedNewAccount } from './views';

export interface MaintenanceReport {
  /** [VIEW-02] Built-in views this version lists as retired, now plain views. */
  retiredViews: number;
  /** [TREE-09] Parent cycles broken. */
  cycles: CycleRepair[];
}

/** Runs every repair; on clean data it writes nothing. */
export async function maintenance(ctx: CoreContext): Promise<MaintenanceReport> {
  const retiredViews = await retireOldBuiltinViews(ctx);
  const cycles = await repairCycles(ctx);
  return { retiredViews, cycles };
}

/** What the device that made a pass's repairs tells the person, or null ([TREE-09], ADR 086). */
export function repairToast(report: MaintenanceReport): string | null {
  return report.cycles.length ? cycleRepairText(report.cycles) : null;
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
