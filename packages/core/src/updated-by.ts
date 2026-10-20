// [UI-05] Who changed a task last, and the detail pane's footer that says it.
import { AGENT_DEVICE, REPAIR_DEVICE } from './app-info';

/** "updated by Hermes", "fixed automatically" for a repair ([DATA-09], ADR 087), else "updated by <label>". */
export function updatedByText(label: string): string {
  if (label === REPAIR_DEVICE) return 'fixed automatically';
  return `updated by ${label === AGENT_DEVICE ? 'Hermes' : label}`;
}

/**
 * [UI-05] The detail pane's footer: "Created 27 Sep · updated by Hermes 2h ago". The dates come as
 * shown (ui's formats, read in the clock's zone); the sentence is worded here.
 */
export function taskFooterText(t: { created: string; updatedBy: string; updatedAgo: string }): string {
  return `Created ${t.created} · ${updatedByText(t.updatedBy)} ${t.updatedAgo}`;
}
