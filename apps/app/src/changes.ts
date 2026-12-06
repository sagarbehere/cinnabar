// When the list refreshes (ADR 057): core's change tracker (`change-tracker.ts`, ADR 250 decision 16), its job for a
// change from elsewhere run as one whose loads move rows the person didn't ask to move.
import { trackChanges as coreTrackChanges, type ChangeTracker } from '@cinnabar/core';
import type { Runner } from './runner';

export type { ChangeTracker };

export function trackChanges(o: {
  post: Runner['post'];
  refresh: () => Promise<void>;
  maintenance: () => Promise<unknown>;
  /** [CMD-33] ADR 242: runs a job whose loads move rows the person didn't ask to move (`loading.ts`). */
  unasked: (cause: 'elsewhere', job: () => Promise<void>) => Promise<void>;
}): ChangeTracker {
  return coreTrackChanges({ ...o, wrap: (job) => o.unasked('elsewhere', job) });
}
