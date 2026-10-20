/** A command line's option values (R-170: one reading for every script). */

/** The value after `name` on the command line (`--adr 160` → `'160'`), or undefined when `name` isn't there. */
export function arg(name: string, argv: readonly string[] = process.argv): string | undefined {
  const i = argv.indexOf(name);
  return i === -1 ? undefined : argv[i + 1];
}
