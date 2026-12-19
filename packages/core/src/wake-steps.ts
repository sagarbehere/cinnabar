// [UI-108] [UI-113] The diagnostic log's steps, apart from the lines' words (`wake-log.ts`), so the line's own types
// (`log-detail.ts`, `repeat-hold.ts`) name them without importing what reads the lines.
/**
 * The steps of a wake: the shell's (`asked`, `refused`, `woken`, `done`, `expired`, `ended`, `failed`, `unreached`) or the page's (the rest).
 * The shell writes its own as literals; `tests/integration/wake-log-shell.test.ts` holds them to this list.
 */
export const WAKE_STEPS = [
  'asked',
  'refused',
  'woken',
  'heard',
  'sync',
  'synced',
  'unsynced',
  'local',
  'planned',
  'done',
  'expired',
  'ended',
  'failed',
  'unreached',
  'busy',
  'plan',
  'shown',
  'trace',
  'started',
  'joined',
  'paused',
  'unanswered',
  'stuck',
  'guarded',
  'error',
  'repaired',
  'connection',
  'startTimes',
  'account',
  'update',
  'click',
  'link',
  'reloaded',
  'permission',
  'terminated',
] as const;
export type WakeStep = (typeof WAKE_STEPS)[number];
