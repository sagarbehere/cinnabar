// What every core operation runs against: storage, this device's label, a clock and settings.
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';

interface Logger {
  warn: (message: string, data?: unknown) => void;
}

export interface CoreContext {
  storage: StorageAdapter;
  /** Device label written to created_by / updated_by, e.g. `Mac`, `hermes` ([DATA-09]); this device's comes from `deviceLabel` (ADR 091). */
  device: string;
  clock: Clock;
  logger: Logger;
  /** New row and option ids: the storage's own, or a fixed sequence for the seed datasets (ADR 050). */
  ids: () => string;
}

// core has no DOM or Node types; reach the host's console without them.
const hostConsole = (globalThis as { console?: { warn: (...args: unknown[]) => void } }).console;
const defaultLogger: Logger = { warn: (message, data) => hostConsole?.warn(message, data ?? '') };

export interface CoreOptions {
  storage: StorageAdapter;
  device: string;
  /** [DATA-03] Required, with no default to the host's zone (ADR 128): the agent's is the home time zone's, a device's its own. */
  clock: Clock;
  logger?: Logger;
  ids?: () => string;
}

export const createContext = (o: CoreOptions): CoreContext => ({
  storage: o.storage,
  device: o.device,
  clock: o.clock,
  logger: o.logger ?? defaultLogger,
  ids: o.ids ?? (() => o.storage.createId()),
});

/** A domain rule was violated; the message is meant for the user. */
export class CoreError extends Error {
  override name = 'CoreError';
}
