// [AGENT-31] [AGENT-33] [AGENT-28] [AGENT-44] [AGENT-47] [AGENT-49] The command line's arguments, read without effect: each command, its words and its flags, or why
// they can't be read. `cli.ts` runs what this reads.

/** [AGENT-47] The clients `connect` sets up, each its own command: `connect claude-code`. */
const CONNECT_CLIENTS = ['claude-code', 'claude-desktop'] as const;
export type ConnectClient = (typeof CONNECT_CLIENTS)[number];

/** A command as read. */
export type Command =
  | { kind: 'join'; name: string; relay: string | undefined; phraseFromStdin: boolean }
  | { kind: 'serve' }
  | { kind: 'forget'; yes: boolean }
  | {
      kind: 'token-add';
      name: string;
      preset: string;
      ceiling: string | undefined;
      remote: boolean;
      out: string | undefined;
      keychain: boolean;
      replace: boolean;
    }
  | { kind: 'token-list' }
  | {
      kind: 'token-set';
      name: string;
      preset: string | undefined;
      ceiling: string | undefined;
      remote: boolean | undefined;
    }
  | { kind: 'token-remove'; name: string }
  | { kind: 'undo'; token: string; added: string | undefined; n: string | undefined; dryRun: boolean }
  | { kind: 'listed'; list: 'hosts' | 'origins'; value: string; listed: boolean }
  | { kind: 'status'; json: boolean }
  | { kind: 'updates'; on: boolean }
  | { kind: 'port'; value: string }
  | { kind: 'web-app'; address: string | null }
  | { kind: 'bridge'; token: string }
  | {
      kind: 'connect';
      client: ConnectClient;
      preset: string | undefined;
      name: string | undefined;
      ceiling: string | undefined;
      replace: boolean;
      dryRun: boolean;
    }
  | { kind: 'help' };

/** What the command line asked: the installation's folder, if given, and the command. */
export interface Asked {
  dir: string | undefined;
  command: Command;
}

/** A command's shape: its words after its name, the flags taking a value, and those that are only there or not. */
interface Shape {
  words: readonly string[];
  /** Words that may follow those, each in its turn: `undo [<n>]`. */
  optional?: readonly string[];
  values: readonly string[];
  switches: readonly string[];
  /** Flags that exclude each other: at most one of them. */
  either?: readonly [string, string];
  read: (words: readonly string[], flags: Flags) => Command;
}

/** The flags as given: a value flag's value, a switch as `true`. */
type Flags = Readonly<Record<string, string | true>>;

const value = (flags: Flags, name: string): string | undefined => {
  const v = flags[name];
  return typeof v === 'string' ? v : undefined;
};

/** The flag every command takes: the installation's folder. */
const DIR = 'dir';
/** [AGENT-31] The flags every command takes, as typed (the help and the README name them). */
export const GLOBAL_FLAGS: readonly string[] = [`--${DIR}`];

const SHAPES: Readonly<Record<string, Shape>> = {
  join: {
    words: [],
    values: ['name', 'relay'],
    switches: ['phrase-stdin'],
    read: (_, f) => ({
      kind: 'join',
      name: value(f, 'name') ?? '',
      relay: value(f, 'relay'),
      phraseFromStdin: f['phrase-stdin'] === true,
    }),
  },
  serve: { words: [], values: [], switches: [], read: () => ({ kind: 'serve' }) },
  forget: { words: [], values: [], switches: ['yes'], read: (_, f) => ({ kind: 'forget', yes: f['yes'] === true }) },
  'token add': {
    words: ['name'],
    values: ['preset', 'ceiling', 'out'],
    switches: ['remote', 'keychain', 'replace'],
    either: ['out', 'keychain'],
    read: ([name], f) => ({
      kind: 'token-add',
      name: name ?? '',
      preset: value(f, 'preset') ?? '',
      ceiling: value(f, 'ceiling'),
      remote: f['remote'] === true,
      out: value(f, 'out'),
      keychain: f['keychain'] === true,
      replace: f['replace'] === true,
    }),
  },
  'token list': { words: [], values: [], switches: [], read: () => ({ kind: 'token-list' }) },
  'token set': {
    words: ['name'],
    values: ['preset', 'ceiling'],
    switches: ['remote', 'local'],
    either: ['remote', 'local'],
    read: ([name], f) => ({
      kind: 'token-set',
      name: name ?? '',
      preset: value(f, 'preset'),
      ceiling: value(f, 'ceiling'),
      remote: f['remote'] === true ? true : f['local'] === true ? false : undefined,
    }),
  },
  'token remove': {
    words: ['name'],
    values: [],
    switches: [],
    read: ([name]) => ({ kind: 'token-remove', name: name ?? '' }),
  },
  undo: {
    words: [],
    optional: ['n'],
    values: ['token', 'added'],
    switches: ['dry-run'],
    read: ([n], f) => ({
      kind: 'undo',
      token: value(f, 'token') ?? '',
      added: value(f, 'added'),
      n,
      dryRun: f['dry-run'] === true,
    }),
  },
  'host add': listedShape('hosts', true),
  'host remove': listedShape('hosts', false),
  'origin add': listedShape('origins', true),
  'origin remove': listedShape('origins', false),
  status: { words: [], values: [], switches: ['json'], read: (_, f) => ({ kind: 'status', json: f['json'] === true }) },
  'updates on': { words: [], values: [], switches: [], read: () => ({ kind: 'updates', on: true }) },
  'updates off': { words: [], values: [], switches: [], read: () => ({ kind: 'updates', on: false }) },
  'port set': { words: ['port'], values: [], switches: [], read: ([v]) => ({ kind: 'port', value: v ?? '' }) },
  'web-app set': {
    words: ['address'],
    values: [],
    switches: [],
    read: ([v]) => ({ kind: 'web-app', address: v ?? '' }),
  },
  'web-app clear': { words: [], values: [], switches: [], read: () => ({ kind: 'web-app', address: null }) },
  bridge: {
    words: [],
    values: ['token'],
    switches: [],
    read: (_, f) => ({ kind: 'bridge', token: value(f, 'token') ?? '' }),
  },
  help: { words: [], values: [], switches: [], read: () => ({ kind: 'help' }) },
  ...Object.fromEntries(CONNECT_CLIENTS.map((client) => [`connect ${client}`, connectShape(client)])),
};

/** [AGENT-47] `connect <client>`: the token's preset, name and ceiling, and whether to replace or only list. */
function connectShape(client: ConnectClient): Shape {
  return {
    words: [],
    values: ['preset', 'name', 'ceiling'],
    switches: ['replace', 'dry-run'],
    read: (_, f) => ({
      kind: 'connect',
      client,
      preset: value(f, 'preset'),
      name: value(f, 'name'),
      ceiling: value(f, 'ceiling'),
      replace: f['replace'] === true,
      dryRun: f['dry-run'] === true,
    }),
  };
}

function listedShape(list: 'hosts' | 'origins', listed: boolean): Shape {
  return {
    words: [list === 'hosts' ? 'host' : 'origin'],
    values: [],
    switches: [],
    read: ([v]) => ({ kind: 'listed', list, value: v ?? '', listed }),
  };
}

/** [AGENT-31] Each command as the help lists it, from its shape: `token add <name> [--preset <preset>] [--remote]`. */
export const COMMAND_USAGE: readonly string[] = Object.entries(SHAPES).map(([name, shape]) =>
  [
    name,
    ...shape.words.map((w) => `<${w}>`),
    ...(shape.optional ?? []).map((w) => `[<${w}>]`),
    ...shape.values.map((v) => `[--${v} <${v}>]`),
    ...shape.switches.map((v) => `[--${v}]`),
  ].join(' '),
);

/** The arguments as words and flags, a flag's value taken from after it when the command its words name takes one. */
function wordsAndFlags(
  argv: readonly string[],
): { words: string[]; flags: Record<string, string | true> } | { problem: string } {
  const flags: Record<string, string | true> = {};
  const words: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (!arg.startsWith('--')) {
      words.push(arg);
      continue;
    }
    const [name, inline] = splitFlag(arg.slice(2));
    if (name in flags) return { problem: `--${name} is given twice.` };
    if (inline !== undefined || !takesValue(name, words)) {
      flags[name] = inline ?? true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) return { problem: `--${name} needs a value.` };
    flags[name] = next;
    i++;
  }
  return { words, flags };
}

/** Why the command named can't take these flags or words, or null. */
function shapeProblem(named: { name: string; shape: Shape; rest: readonly string[] }, flags: Flags): string | null {
  const { name, shape, rest } = named;
  for (const flag of Object.keys(flags)) {
    const isValue = shape.values.includes(flag);
    if (!isValue && !shape.switches.includes(flag)) return `${name} takes no --${flag}.`;
    if (isValue !== (typeof flags[flag] === 'string'))
      return isValue ? `--${flag} needs a value.` : `--${flag} takes no value.`;
  }
  if (shape.either && shape.either.every((s) => s in flags))
    return `Give --${shape.either[0]} or --${shape.either[1]}, not both.`;
  const optional = shape.optional ?? [];
  if (rest.length >= shape.words.length && rest.length <= shape.words.length + optional.length) return null;
  const words = [...shape.words.map((w) => `<${w}>`), ...optional.map((w) => `[<${w}>]`)];
  return words.length ? `${name} takes ${words.join(' ')}.` : `${name} takes no other words.`;
}

/**
 * The command line's arguments (after the program's name) as a command, or why they can't be: `--dir <folder>` anywhere,
 * the command's name (one word, or two: `token add`), its words, its flags (`--flag value`, `--flag=value`, `--switch`).
 * A flag the command doesn't take, one given twice, a missing value or word, or a word too many is refused.
 */
export function parseArgs(argv: readonly string[]): Asked | { problem: string } {
  const read = wordsAndFlags(argv);
  if ('problem' in read) return read;
  const { words, flags } = read;
  const dir = flags[DIR];
  delete flags[DIR];
  if (dir === true) return { problem: `--${DIR} needs a value.` };
  const named = commandOf(words);
  if (!named)
    return {
      problem: words.length ? `There’s no command “${words.join(' ')}”: try help.` : 'Give a command: try help.',
    };
  const problem = shapeProblem(named, flags);
  return problem ? { problem } : { dir, command: named.shape.read(named.rest, flags) };
}

/** `name=value`, or the name alone. */
function splitFlag(text: string): [string, string | undefined] {
  const at = text.indexOf('=');
  return at < 0 ? [text, undefined] : [text.slice(0, at), text.slice(at + 1)];
}

/** Whether `--name` takes the next argument as its value, for the command its words so far name (`--dir` for any). */
function takesValue(name: string, words: readonly string[]): boolean {
  if (name === DIR) return true;
  const named = commandOf(words);
  return named ? named.shape.values.includes(name) : false;
}

/** The command `words` start with (two words before one), and the words after its name. */
function commandOf(words: readonly string[]): { name: string; shape: Shape; rest: string[] } | null {
  for (const n of [2, 1]) {
    const name = words.slice(0, n).join(' ');
    const shape = words.length >= n ? SHAPES[name] : undefined;
    if (shape) return { name, shape, rest: words.slice(n) };
  }
  return null;
}
