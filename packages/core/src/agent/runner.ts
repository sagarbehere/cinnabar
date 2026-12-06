// ADR 250 decisions 14 and 16: the agent's runner. The agent is a device of its own, on its own replica, so it runs as an
// app does: one serial queue for everything that reads or changes the account ([CMD-47]), and after each change it hears,
// its own or sync's, the repairs in a job of their own ([SYNC-03]), with core's queue and change tracker. While the
// account holds data from a newer version, it repairs nothing (decision 11 a).
import { REPAIR_DEVICE } from '../app-info';
import { createSerialQueue } from '../serial-queue';
import type { CoreContext, CoreOptions } from '../context';
import { createContext } from '../wiring';
import { trackChanges } from '../change-tracker';
import { maintenance, NO_REPAIRS, type MaintenanceReport } from '../maintenance';
import { accountIsNewer } from './gate';

/** [AGENT-20] The repairs, unless the account holds newer data, which no repair of this version may rewrite (decision 11 a). */
async function agentRepairs(ctx: CoreContext): Promise<MaintenanceReport> {
  return (await accountIsNewer(ctx)).length ? NO_REPAIRS : maintenance(ctx);
}

export interface AgentRunner {
  /** [AGENT-20] Hears every change from here on, and queues the start's repairs (ADR 181); the service calls it once. */
  start: () => void;
  /** Resolves once every job queued so far, and those they posted, has settled. */
  settled: () => Promise<void>;
}

/**
 * [AGENT-20] The agent's runner over `o.storage`: its queue, with failed jobs reported through the logger by their code
 * words, and its change tracker. Its own context writes only repairs, which sign `repair` (`maintenance`).
 */
export function createAgentRunner(o: Omit<CoreOptions, 'device' | 'ids'>): AgentRunner {
  const base = createContext({ ...o, device: REPAIR_DEVICE });
  const queue = createSerialQueue({
    // code words only: an error's message may hold task text, which the agent never logs ([SYNC-09])
    report: (error, job) =>
      base.logger.warn(`The agent’s job “${job}” failed.`, {
        error: error instanceof Error ? error.name : typeof error,
      }),
  });
  const tracker = trackChanges({
    post: queue.post,
    refresh: async () => {}, // the agent shows nothing: a change is only repaired after
    maintenance: () => agentRepairs(base),
  });
  return {
    start: () => tracker.start((listener) => o.storage.onChange(listener)),
    settled: queue.settled,
  };
}
