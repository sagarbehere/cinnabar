// [UI-05] Who changed a task last, as the detail pane's footer says it.
import { AGENT_DEVICE, REPAIR_DEVICE } from './app-info';

/** "updated by Hermes", "fixed automatically" for a repair ([DATA-09], ADR 087), else "updated by <label>". */
export function updatedByText(label: string): string {
  if (label === REPAIR_DEVICE) return 'fixed automatically';
  return `updated by ${label === AGENT_DEVICE ? 'Hermes' : label}`;
}
