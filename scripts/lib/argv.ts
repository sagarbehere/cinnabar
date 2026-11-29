/** A command line's option values (R-170: one reading for every script). */

/**
 * The value after `name` on the command line (`--adr 160` → `'160'`), or undefined when `name` isn't there. With
 * `needs`, a flag given without its value (at the end, empty, or before another `--` flag) throws `needs`, the script's own
 * words; a value may start with a single `-`.
 */
export function arg(
  name: string,
  argv: readonly string[] = process.argv,
  o: { needs?: string } = {},
): string | undefined {
  const i = argv.indexOf(name);
  if (i === -1) return undefined;
  const value = argv[i + 1];
  if (o.needs !== undefined && (value === undefined || value === '' || value.startsWith('--')))
    throw new Error(o.needs);
  return value;
}

/** The command line without the flags `withValues` names and the value after each: what is left is positional. */
export function positionals(argv: readonly string[], withValues: readonly string[]): string[] {
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (withValues.includes(argv[i] as string)) i++;
    else rest.push(argv[i] as string);
  }
  return rest;
}
