// docs/generated/keyboard.md: the keymap, generated from the command registry ([CMD-05]).
import { commandTitle, createDefaultRegistry, formatKeys, NOTHING_LOADED, type AnyCommand, type CommandRegistry } from '../../packages/core/src/index';

/** A command's name without data: `P`'s reads "Set the property P sets" (ADR 108). */
const title = (c: AnyCommand) => commandTitle(c, NOTHING_LOADED);

const cell = (s: string) => s.replace(/\|/g, '\\|');

export function generateKeyboardDoc(registry: CommandRegistry): string {
  const rows = registry
    .all()
    .filter((c) => c.keys?.length)
    .map((c) => {
      const mac = c.keys!.map((k) => `\`${cell(formatKeys(k.keys, 'mac'))}\``).join(' · ');
      const other = c.keys!.map((k) => `\`${cell(formatKeys(k.keys, 'other'))}\``).join(' · ');
      return `| ${cell(title(c))} | ${mac} | ${other} | \`${c.id}\` |`;
    });
  const unbound = registry
    .all()
    .filter((c) => !c.keys?.length)
    .map((c) => `\`${c.id}\` (${title(c)})`);
  return [
    'Every command is also in the ⌘K palette. Some keys apply only when no text field is being edited',
    '(for example `Tab` indents, `N` creates a task).',
    '',
    '| Command | macOS | Linux / Windows | Id |',
    '|---|---|---|---|',
    ...rows,
    '',
    `Palette only: ${unbound.join(', ') || 'none'}.`,
    '',
  ].join('\n');
}

export const generateKeyboard = () => generateKeyboardDoc(createDefaultRegistry());
