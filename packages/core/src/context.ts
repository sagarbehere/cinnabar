// What every core operation runs against: storage, this device's label, a clock and settings.
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { systemClock, type Clock } from './clock';

export interface Logger {
  warn(message: string, data?: unknown): void;
}

export interface CoreContext {
  storage: StorageAdapter;
  /** Device label written to created_by / updated_by, e.g. `mac-studio`, `hermes` ([DATA-09]). */
  device: string;
  clock: Clock;
  /** 1 = Monday … 7 = Sunday ([FILT-02]). */
  weekStart: number;
  logger: Logger;
  /** New row and option ids: the storage's own, or a fixed sequence for the seed datasets (ADR 050). */
  ids: () => string;
}

// core has no DOM or Node types; reach the host's console without them.
const hostConsole = (globalThis as { console?: { warn(...args: unknown[]): void } }).console;
const defaultLogger: Logger = { warn: (message, data) => hostConsole?.warn(message, data ?? '') };

export interface CoreOptions {
  storage: StorageAdapter;
  device: string;
  clock?: Clock;
  weekStart?: number;
  logger?: Logger;
  ids?: () => string;
}

export const createContext = (o: CoreOptions): CoreContext => ({
  storage: o.storage,
  device: o.device,
  clock: o.clock ?? systemClock,
  weekStart: o.weekStart ?? 1,
  logger: o.logger ?? defaultLogger,
  ids: o.ids ?? (() => o.storage.createId()),
});

/** A domain rule was violated; the message is meant for the user. */
export class CoreError extends Error {
  override name = 'CoreError';
}
