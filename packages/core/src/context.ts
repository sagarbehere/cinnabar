// What every core operation runs against: storage, this device's label, a clock and settings.
import type { IsoDate } from '@cinnabar/filter';
import type { StorageAdapter } from '@cinnabar/storage/adapter';

export interface Clock {
  /** Current instant, ISO 8601 UTC. */
  now(): string;
  /** Today in the device's local timezone ([DATA-03]). */
  today(): IsoDate;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const localIsoDate = (d: Date): IsoDate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const systemClock: Clock = {
  now: () => new Date().toISOString(),
  today: () => localIsoDate(new Date()),
};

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
