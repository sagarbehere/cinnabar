// Sample data for stories.
import type { Chip } from '../logic/format';

export const chips = {
  spike: [
    { kind: 'open', text: '4', tone: 'plain', label: '4 open subtasks, at all levels' },
    { kind: 'prop', text: 'P1', tone: 'plain' },
    { kind: 'deadline', text: 'Sat 3 Oct', tone: 'red' },
  ],
  sql: [
    { kind: 'tag', text: '#sync', tone: 'accent' },
    { kind: 'prop', text: 'P1', tone: 'plain' },
    { kind: 'prop', text: '1h', tone: 'plain' },
  ],
  invoice: [
    { kind: 'overdue', text: 'Overdue', tone: 'red' },
    { kind: 'prop', text: 'P1', tone: 'plain' },
    { kind: 'due', text: 'Due Wed', tone: 'plain' },
  ],
} satisfies Record<string, Chip[]>;
