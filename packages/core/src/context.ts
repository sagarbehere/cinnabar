// What every core operation runs against: storage, this device's label, a clock and settings.
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import type { StepContext } from './tx';

export { CoreError } from './errors';

interface Logger {
  warn: (message: string, data?: unknown) => void;
}

/** What every operation runs against: a step's context (storage, device, clock, ids, the writer of completions) and a logger. Made by `createContext` (`wiring.ts`). */
export interface CoreContext extends StepContext {
  logger: Logger;
}

// core has no DOM or Node types; reach the host's console without them.
const hostConsole = (globalThis as { console?: { warn: (...args: unknown[]) => void } }).console;
/** The logger a context has when none is given. */
export const defaultLogger: Logger = { warn: (message, data) => hostConsole?.warn(message, data ?? '') };

export interface CoreOptions {
  storage: StorageAdapter;
  /** Device label written to created_by / updated_by, e.g. `Mac`, `agent:Hermes` ([DATA-09], [AGENT-06]); this device's comes from `deviceLabel` (ADR 091). */
  device: string;
  /** [DATA-03] Required, with no default to the host's zone (ADR 128): the agent's is the home time zone's, a device's its own. */
  clock: Clock;
  logger?: Logger;
  /** New row and option ids: the storage's own, or a fixed sequence for the seed datasets (ADR 050). */
  ids?: () => string;
}
