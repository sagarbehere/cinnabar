// What ADR 046 forbids an agent to do: skip or turn off the git hooks, or edit the architecture
// baseline by hand. Used by the Claude Code PreToolUse hook (guard-hook.mjs), for Bash and for the
// file-editing tools. Every rule reads a command line through one parser, `commands()` (R-163).
import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASELINE = /scripts\/arch\/baseline\.json/;
/** This repository's root: the hooks the guard protects are its own (B-14). */
const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

/**
 * The simple commands in a shell line, each as its words with quotes removed (a quoted `|` or `;`
 * stays inside its word; an unquoted backslash is kept). Heredoc bodies are dropped; `(` (so `$(` too) and backticks start a new command.
 */
function commands(line) {
  const text = line.replace(/<<-?\s*'?(\w+)'?[\s\S]*?\n\1\b/g, '');
  const out = [];
  let words = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) out.push(words);
    words = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
      else if (quote === '"' && ch === '\\' && /["\\$`]/.test(text[i + 1] ?? '')) word += text[++i];
      else word += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      word ??= '';
    } else if (ch === '\\') {
      word = (word ?? '') + ch + (text[i + 1] ?? ''); // kept: an unquoted `\b` is refused too (ADR 118)
      i++;
    } else if (/[;&|()`\n]/.test(ch)) endCommand();
    else if (/\s/.test(ch)) endWord();
    else word = (word ?? '') + ch;
  }
  endCommand();
  return out;
}

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
/** Words that run the command after them: `env`, `time`, a loop's `do`, `timeout <n>`, … */
const RUNNERS = new Set(['then', 'do', 'else', 'time', 'env', 'xargs', 'nice', 'exec', 'nohup', 'command', 'sudo']);
const isAssignment = (w) => /^\w+=/.test(w);

/** A command's environment assignments, and its words from the program on. */
function program(words) {
  const env = [];
  let at = 0;
  while (at < words.length) {
    if (isAssignment(words[at])) env.push(words[at++]);
    else if (RUNNERS.has(words[at])) at++;
    else if (words[at] === 'timeout') at += 2;
    else break;
  }
  return { env, words: words.slice(at) };
}

/** Every simple command in a line, a shell's `-c` body and `eval`'s words expanded in their place (R-163). */
function allCommands(line) {
  return commands(line).flatMap((raw) => {
    const { words } = program(raw);
    const name = words[0] === undefined ? '' : basename(words[0]);
    let body = null;
    if (SHELLS.has(name)) {
      const flag = words.findIndex((w, i) => i > 0 && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(w));
      if (flag > 0) body = words[flag + 1] ?? null;
    } else if (name === 'eval') body = words.slice(1).join(' ');
    return body === null ? [raw] : [raw, ...allCommands(body)];
  });
}

/** git's options before the subcommand that take their value as the next word. */
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--exec-path', '--super-prefix']);

/** A git command's parts: the directories `-C` moves to, the `-c` settings, the subcommand and its arguments. */
function gitParts(words) {
  if (words[0] === undefined || basename(words[0]) !== 'git') return null;
  const dirs = [];
  const configs = [];
  let at = 1;
  while (words[at]?.startsWith('-')) {
    const option = words[at];
    if (GIT_VALUE_OPTIONS.has(option)) {
      if (option === '-C') dirs.push(words[at + 1] ?? '');
      if (option === '-c') configs.push(words[at + 1] ?? '');
      at += 2;
    } else at += 1;
  }
  return { dirs, configs, sub: words[at] ?? '', args: words.slice(at + 1) };
}

/** The git subcommands that run hooks `--no-verify` skips. */
const HOOK_SUBCOMMANDS = new Set(['commit', 'push', 'merge', 'rebase', 'cherry-pick', 'am']);
/** `git commit`'s short options that take a value: in a cluster, what follows is the value. */
const COMMIT_VALUE_LETTERS = new Set(['m', 'F', 'C', 'c', 't']);

/** `--no-verify`, or a prefix of it git takes as it (`--no-v` and longer: git accepts a unique prefix of a long option). */
const isNoVerify = (w) => w.length >= '--no-v'.length && '--no-verify'.startsWith(w);

/** `git commit` with -n (also inside a cluster such as -anm), or any git write with `--no-verify` or a prefix of it. */
function skipsHooks(git) {
  if (!HOOK_SUBCOMMANDS.has(git.sub)) return false;
  for (let i = 0; i < git.args.length; i++) {
    const arg = git.args[i];
    if (arg === '--') break;
    if (isNoVerify(arg)) return true;
    if (git.sub !== 'commit' || !/^-[a-zA-Z]+$/.test(arg)) continue;
    for (const letter of arg.slice(1)) {
      if (letter === 'n') return true;
      if (COMMIT_VALUE_LETTERS.has(letter)) {
        if (arg.endsWith(letter)) i++; // the value is the next word
        break;
      }
    }
  }
  return false;
}

/** A path as the shell would read it, from `dir`. */
const pathFrom = (dir, path) => resolve(dir, path.replace(/^~(?=\/|$)/, homedir()));
const inside = (path, root) => path === root || path.startsWith(`${root}/`);

/** Whether a git command acts on this repository: from `dir`, moved by its `-C`s. */
const inThisRepo = (git, dir) => inside(git.dirs.reduce(pathFrom, dir), REPO);

/** `core.hooksPath` set to anything but this repository's own hooks directory, where lefthook installs. */
function setsHooksPath(git, dir) {
  const ownHooks = (value) => pathFrom(git.dirs.reduce(pathFrom, dir), value) === `${REPO}/.git/hooks`;
  for (const config of git.configs) {
    const [key, value] = config.split(/=(.*)/s);
    if (/^core\.hookspath$/i.test(key) && !ownHooks(value ?? '')) return inThisRepo(git, dir);
  }
  if (git.sub !== 'config') return false;
  const args = git.args[0] === 'set' ? git.args.slice(1) : git.args;
  const global = args.some((a) => a === '--global' || a === '--system');
  const key = args.findIndex((a) => /^core\.hookspath$/i.test(a));
  if (key < 0 || args.includes('--unset') || args.includes('--unset-all') || args.includes('--get')) return false;
  const value = args.slice(key + 1).find((a) => !a.startsWith('-'));
  if (value === undefined || ownHooks(value)) return false;
  return global || inThisRepo(git, dir);
}

/** What turns lefthook off for a command: `LEFTHOOK=0` and its spellings, `LEFTHOOK_EXCLUDE`. */
const lefthookOff = (w) => /^LEFTHOOK=(0|false|no|off)$/i.test(w) || /^LEFTHOOK_EXCLUDE=/.test(w);

/** The files a command writes or removes: redirections, and the targets of the tools that change files. */
function writtenPaths(words) {
  const paths = [];
  words.forEach((w, i) => {
    const redirect = /^\d*>>?(.*)$/.exec(w) ?? /[^>]>>?([^>]+)$/.exec(w);
    if (redirect) paths.push(redirect[1] || (words[i + 1] ?? ''));
  });
  const name = words[0] === undefined ? '' : basename(words[0]);
  const args = words.slice(1).filter((a) => !a.startsWith('-') && !a.includes('>'));
  if (['rm', 'mv', 'tee', 'truncate', 'unlink', 'rmdir', 'chmod', 'shred'].includes(name)) paths.push(...args);
  if (['cp', 'ln', 'install', 'rsync'].includes(name)) paths.push(...args.slice(-1));
  if ((name === 'sed' || name === 'perl') && words.some((w) => /^-[a-zA-Z]*i/.test(w))) paths.push(...args);
  return paths;
}

/** Interpreters' inline code: `node -e`, `python3 -c`, … */
const INLINE_CODE = { node: ['-e', '-p', '--eval', '--print'], python: ['-c'], python3: ['-c'], perl: ['-e', '-E'], ruby: ['-e'] };
const WRITES_IN_CODE = /writeFile|appendFile|createWriteStream|copyFile|rename|unlink|rmSync|\bopen\(|write_text|\.write\(/;
/** Inline code that names a file and writes something. */
function codeWrites(words, file) {
  const flags = INLINE_CODE[words[0] === undefined ? '' : basename(words[0])];
  if (!flags) return false;
  return words.some((w, i) => i > 0 && flags.includes(words[i - 1]) && file.test(w) && WRITES_IN_CODE.test(w));
}

/** Why a shell command is refused, or null when it may run. `cwd`: where the shell starts (this repository when unknown). */
export function refusal(command, cwd = REPO) {
  let dir = cwd;
  for (const raw of allCommands(command)) {
    const { env, words } = program(raw);
    const git = gitParts(words);
    if (git && skipsHooks(git)) return 'it skips the git hooks';
    if (env.some(lefthookOff) || (words[0] === 'export' && words.some(lefthookOff))) return 'it turns the git hooks off';
    if (git && setsHooksPath(git, dir)) return 'it turns the git hooks off';
    if (words.some((w) => basename(w) === 'lefthook') && words.includes('uninstall')) return 'it turns the git hooks off';
    const written = writtenPaths(words).map((p) => pathFrom(dir, p));
    if (written.some((p) => inside(p, `${REPO}/.git/hooks`)) || codeWrites(words, /\.git\/hooks/)) return 'it turns the git hooks off';
    // Checking out a side in a merge is allowed: arch:check compares the content with the committed one anyway.
    if (written.some((p) => BASELINE.test(p)) || codeWrites(words, BASELINE)) return 'it edits the architecture baseline by hand';
    if (words[0] === 'cd' && words[1] !== undefined) dir = pathFrom(dir, words[1]);
  }
  return null;
}

/** ADR 114: the tools a test or check runs with. */
const TEST_TOOLS = new Set(['npx', 'tsc', 'tsc6', 'vitest', 'playwright']);

/**
 * ADR 114: whether a shell command starts a test or check tool directly (not through `npm run`: every
 * script that starts one waits for a full run itself, ADR 085 as amended by Q61, checked by tier-lock.test.ts): as a
 * command's program, after any environment assignments and words that run a command (`then`, `do`, `else`, `time`,
 * `env`, `xargs`, `nice`, `exec`, `timeout <n>`), also inside `sh -c`; quoted text and heredocs don't count.
 */
export function startsTestTool(command) {
  return allCommands(command).some((raw) => TEST_TOOLS.has(program(raw).words[0] ?? ''));
}

/** ADR 114: why a command is refused while `run` (the full run holding the lock, or null) goes. */
export function fullRunRefusal(command, run) {
  if (!run || !startsTestTool(command)) return null;
  return `the full run of ${run.commit.slice(0, 7)} (started ${run.startedAt.slice(11, 16)}) is going, and nothing may run tests or checks beside it (ADR 065, ADR 114); only read and edit until its notification`;
}

/** Why an edit to this file is refused, or null. */
export function fileRefusal(path) {
  if (!path) return null;
  if (BASELINE.test(path)) return 'the architecture baseline changes only through npm run arch:ratchet';
  return inside(resolve(path), `${REPO}/.git/hooks`) ? 'it turns the git hooks off' : null;
}

/** grep's options whose value is the next word (a pattern, a file of patterns). */
const GREP_VALUE_OPTIONS = new Set(['-e', '-f', '--regexp', '--file']);

/**
 * ADR 118: why a search is refused: `grep -E`, `egrep` or `git grep -E` with `\b` in its pattern.
 * Extended regexes have no `\b`, so the search matches nothing and reads as "nothing there".
 */
export function searchRefusal(line) {
  for (const raw of commands(line)) {
    const words = raw.slice(raw.findIndex((w) => !isAssignment(w)));
    let args;
    if (words[0] === 'grep' || words[0] === 'egrep') args = words.slice(1);
    else {
      const git = gitParts(words);
      if (git?.sub !== 'grep') continue;
      args = git.args;
    }
    // A word after an option that takes one (`-e -E`: the pattern is "-E") is a value, not a flag.
    const flags = args.filter((a, i) => /^-[a-zA-Z]+$/.test(a) && !GREP_VALUE_OPTIONS.has(args[i - 1] ?? ''));
    const extended = words[0] === 'egrep' || args.includes('--extended-regexp') || flags.some((f) => f.includes('E'));
    const perl = args.includes('--perl-regexp') || flags.some((f) => f.includes('P'));
    if (extended && !perl && args.some((a) => a.includes('\\b'))) {
      return 'an extended regex (`grep -E`, `git grep -E`) has no `\\b`, so this search matches nothing; use `-w` for a whole word, or `-P` (ADR 118)';
    }
  }
  return null;
}
