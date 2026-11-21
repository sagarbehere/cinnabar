// docs/generated/keyboard.md: the keymap, generated from the command registry ([CMD-05]).
import {
  commandTitle,
  createDefaultRegistry,
  formatKeys,
  NOTHING_LOADED,
  type AnyCommand,
  type CommandRegistry,
} from '../../packages/core/src/index';

/** A command's name without data: `P`'s reads "Set the property P sets" (ADR 108). */
const title = (c: AnyCommand) => commandTitle(c, NOTHING_LOADED);

const cell = (s: string) => s.replace(/\|/g, '\\|');

function generateKeyboardDoc(registry: CommandRegistry): string {
  const rows = registry
    .all()
    .filter((c) => c.keys?.length)
    .map((c) => {
      const mac = c.keys!.map((k) => `\`${cell(formatKeys(k.keys, 'mac'))}\``).join(' · ');
      const other = c.keys!.map((k) => `\`${cell(formatKeys(k.keys, 'other'))}\``).join(' · ');
      return `| ${cell(title(c))} | ${mac} | ${other} | \`${c.id}\` |`;
    });
  const named = (c: AnyCommand) => `\`${c.id}\` (${title(c)})`;
  const keyless = registry.all().filter((c) => !c.keys?.length);
  const paletteOnly = keyless.filter((c) => c.palette !== false).map(named);
  const byScreen = keyless.filter((c) => c.palette === false).map(named); // [CMD-31]: the screen that asks for the input runs it
  return [
    "Every command is in the ⌘K palette except those that need input it can't give ([CMD-31]), listed last. Some keys apply only when no text field is being edited",
    '(for example `Tab` indents, `N` creates a task).',
    '',
    '| Command | macOS | Linux / Windows | Id |',
    '|---|---|---|---|',
    ...rows,
    '',
    `Palette only: ${paletteOnly.join(', ') || 'none'}.`,
    '',
    `Run by the screen that asks for their input: ${byScreen.join(', ') || 'none'}.`,
    '',
  ].join('\n');
}

export const generateKeyboard = () => generateKeyboardDoc(createDefaultRegistry());
