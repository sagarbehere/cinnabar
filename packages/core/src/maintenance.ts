// Repairs after any change, made here or synced (ADR 057; docs/architecture.md §4 rule 3): the one
// place that writes without a user action. Each part checks first and writes only what needs repair,
// deterministically, so every device computes the same result. Never called from a refresh.
import type { CoreContext } from './context';
import { repairCycles, type CycleRepair } from './cycles';
import { retireOldBuiltinViews } from './views';

export interface MaintenanceReport {
  /** [VIEW-02] Built-in views this version no longer has, now plain views. */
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
