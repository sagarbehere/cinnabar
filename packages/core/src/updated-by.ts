// [UI-05] Who changed a task last, and the detail pane's footer that says it.
import { REPAIR_DEVICE } from './app-info';
import { agentName } from './device';
import { oneLineName } from './one-line';

/**
 * "fixed automatically" for a repair ([DATA-09], ADR 087); "updated by agent Hermes" for an agent's label, marked as an
 * agent's ([AGENT-06]), "updated by an agent" when it names none; else "updated by <label>".
 */
export function updatedByText(stored: string): string {
  const label = oneLineName(stored); // [DATA-68] as an older version may have stored it
  if (label === REPAIR_DEVICE) return 'fixed automatically';
  const agent = agentName(label);
  if (agent === null) return `updated by ${label}`;
  return agent === '' ? 'updated by an agent' : `updated by agent ${agent}`;
}

/**
 * [UI-05] The detail pane's footer: "Created 27 Sep · updated by agent Hermes 2h ago". The dates come as
 * shown (ui's formats, read in the clock's zone); the sentence is worded here.
 */
export function taskFooterText(t: { created: string; updatedBy: string; updatedAgo: string }): string {
  return `Created ${t.created} · ${updatedByText(t.updatedBy)} ${t.updatedAgo}`;
}
