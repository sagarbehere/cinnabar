// What ADR 046 forbids an agent to do: skip or turn off the git hooks, or edit the architecture
// baseline by hand. Used by the Claude Code PreToolUse hook (guard-hook.mjs), for Bash and for the
// file-editing tools. Every rule reads a command line through one parser, `commands()`, walked with nested scripts and
// the directory each command runs in (`walk`, R-163).
import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASELINE = /scripts\/arch\/baseline\.json/;
/** This repository's root: the hooks the guard protects are its own (B-14). */
const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');

/**
 * The simple commands in a shell line, each as its words with quotes removed, a substitution's source text kept in its word (a quoted `|` or `;`
 * stays inside its word; an unquoted backslash is kept). Heredoc bodies are dropped. A `(` starts a subshell's commands; a
 * substitution, `$(` or a backtick, quoted or not, is parsed as commands of its own, and the command it sits in goes on after
 * it with its words and quotes as they were, as the shell runs it (R-222, review F1 of ec01753). Each carries `scope`, the
 * subshells and substitutions it is inside (`'1/3'`), and `piped`, whether a `|` feeds it.
 */
function commands(line) {
  const text = line.replace(/<<-?\s*'?(\w+)'?[\s\S]*?\n\1\b/g, '');
  const out = [];
  let words = [];
  let word = null;
  let quote = null;
  const scopes = [];
  let opened = 0;
  let piped = false;
  /** The open subshells and substitutions, innermost last: what closes each, and for a substitution the command it interrupts. */
  const nest = [];
  const endWord = () => {
    if (word !== null) words.push(word);
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (words.length) out.push(Object.assign(words, { scope: scopes.join('/'), piped }));
    words = [];
  };
  const enter = (close, interrupted) => {
    nest.push({ close, interrupted });
    scopes.push(++opened);
  };
  /** A substitution opening at `from` (its `$` or backtick): its text goes back into the word it sits in when it closes. */
  const substitution = (close, from) => {
    enter(close, { words, word, quote, piped, from });
    words = [];
    word = null;
    quote = null;
    piped = false;
  };
  /** Closes the innermost subshell or substitution at `to` (its closing character); a substitution's command goes on (review F1 of ec1b951). */
  const leave = (to) => {
    endCommand();
    const closed = nest.pop();
    scopes.pop();
    if (!closed?.interrupted) return;
    ({ words, word, quote, piped } = closed.interrupted);
    word = (word ?? '') + text.slice(closed.interrupted.from, to + 1); // `cd $(pwd)` stays a cd to somewhere, `sh -c "…"` keeps its whole body
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? '';
    if (quote) {
      if (ch === quote) quote = null;
      else if (quote === '"' && ch === '\\' && /["\\$`]/.test(next)) word += text[++i];
      else if (quote === '"' && ch === '$' && next === '(') {
        substitution(')', i);
        i++;
      } else if (quote === '"' && ch === '`') substitution('`', i);
      else word += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      word ??= '';
    } else if (ch === '\\') {
      word = (word ?? '') + ch + next; // kept: an unquoted `\b` is refused too (ADR 118)
      i++;
    } else if (ch === '$' && next === '(') {
      substitution(')', i);
      i++;
    } else if (ch === '`') {
      if (nest.at(-1)?.close === '`') leave(i);
      else substitution('`', i);
    } else if (ch === ')') {
      if (nest.length) leave(i);
      else endCommand();
    } else if (ch === '(') {
      endCommand();
      enter(')', null);
    } else if (/[;&|\n]/.test(ch)) {
      endCommand();
      piped = ch === '|' && next !== '|' && text[i - 1] !== '|';
    } else if (/\s/.test(ch)) endWord();
    else word = (word ?? '') + ch;
  }
  endCommand();
  return out;
}

const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
/** Words that run the command after them (`env`, `time`, a loop's `do`, `timeout <n>`, …), and their options that take a value. */
const RUNNERS = {
  then: [],
  do: [],
  else: [],
  if: [],
  elif: [],
  while: [],
  until: [],
  '!': [],
  '{': [],
  nohup: [],
  command: [],
  caffeinate: ['-t', '-w'],
  stdbuf: ['-i', '-o', '-e'],
  ionice: ['-c', '-n', '-p'],
  unbuffer: [],
  exec: ['-a'],
  time: ['-o', '-f'],
  nice: ['-n', '--adjustment'],
  env: ['-u', '--unset', '-C', '--chdir', '-S', '--split-string'],
  sudo: ['-u', '-g', '-C', '-h', '-p', '-U'],
  xargs: ['-I', '-n', '-P', '-L', '-s', '-d', '-E', '-a'],
  timeout: ['-s', '--signal', '-k', '--kill-after'],
};
const isAssignment = (w) => /^\w+=/.test(w);
/** A program's name as the shell finds it: `\git` and `/usr/bin/git` are git. */
const programName = (word) => (word === undefined ? '' : basename(word.replace(/^\\/, '')));

/** A command's environment assignments, and its words from the program on (past runners and their options). */
function program(words) {
  const env = [];
  let at = 0;
  while (at < words.length) {
    const runner = Object.hasOwn(RUNNERS, words[at]) ? words[at] : null;
    if (isAssignment(words[at])) env.push(words[at++]);
    else if (runner) {
      at++;
      while (words[at]?.startsWith('-')) at += RUNNERS[runner].includes(words[at]) ? 2 : 1;
      if (runner === 'timeout') at++; // the duration
    } else break;
  }
  return { env, words: words.slice(at) };
}

/** What a shell runs as a script: its `-c` body, a here-string, or what `echo`/`printf` pipes into it; `eval`'s words. */
function scriptOf(words, raw, before) {
  const name = programName(words[0]);
  if (name === 'eval') return words.slice(1).join(' ');
  if (!SHELLS.has(name)) return null;
  const flag = words.findIndex((w, i) => i > 0 && /^-[a-zA-Z]*c[a-zA-Z]*$/.test(w));
  if (flag > 0) return words[flag + 1] ?? null;
  const here = words.indexOf('<<<');
  if (here > 0) return words[here + 1] ?? null;
  const feeder = before && program(before).words;
  if (raw.piped && feeder && ['echo', 'printf'].includes(programName(feeder[0])))
    return feeder
      .slice(1)
      .filter((w) => !/^-[a-zA-Z]+$/.test(w))
      .join(' ');
  return null;
}

/**
 * Calls `visit(raw, dir)` for every simple command in a line, a nested script's commands in its place (R-163),
 * with the directory each runs in: a `cd` holds until its subshell or nested script ends. Returns the first non-null answer.
 */
function walk(line, cwd, visit) {
  const dirs = new Map([['', cwd]]);
  /** A subshell starts in the directory of the one around it, as that one was when it opened. */
  const dirOf = (scope) => {
    if (!dirs.has(scope)) dirs.set(scope, dirOf(scope.includes('/') ? scope.slice(0, scope.lastIndexOf('/')) : ''));
    return dirs.get(scope);
  };
  let before = null;
  for (const raw of commands(line)) {
    const dir = dirOf(raw.scope);
    const found = visit(raw, dir);
    if (found !== null) return found;
    const { words } = program(raw);
    const script = scriptOf(words, raw, before);
    const nested = script === null ? null : walk(script, dir, visit);
    if (nested !== null) return nested;
    if (words[0] === 'cd') dirs.set(raw.scope, words[1] === undefined ? homedir() : pathFrom(dir, words[1]));
    before = raw;
  }
  return null;
}

/** git's options before the subcommand that take their value as the next word. */
const GIT_VALUE_OPTIONS = new Set([
  '-C',
  '-c',
  '--git-dir',
  '--work-tree',
  '--namespace',
  '--config-env',
  '--exec-path',
  '--super-prefix',
]);

/** A git command's parts: the directories `-C` moves to, the `-c` settings, the subcommand and its arguments. */
function gitParts(words) {
  if (programName(words[0]) !== 'git') return null;
  const dirs = [];
  const configs = [];
  let gitDir = null;
  let at = 1;
  while (words[at]?.startsWith('-')) {
    const [option, joined] = words[at].split(/=(.*)/s);
    const value = joined ?? (GIT_VALUE_OPTIONS.has(option) ? (words[at + 1] ?? '') : null);
    if (option === '-C') dirs.push(value);
    // `--config-env=<key>=<variable>`: the value is the variable's, unknown here.
    if (option === '-c' || option === '--config-env')
      configs.push(option === '-c' ? value : `${value.split('=')[0]}=?`);
    if (option === '--git-dir') gitDir = value; // `--work-tree` names the files, not the repository whose config is set
    at += joined === undefined && GIT_VALUE_OPTIONS.has(option) ? 2 : 1;
  }
  return { dirs, configs, gitDir, sub: words[at] ?? '', args: words.slice(at + 1) };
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
    for (let k = 1; k < arg.length; k++) {
      if (arg[k] === 'n') return true;
      if (COMMIT_VALUE_LETTERS.has(arg[k])) {
        if (k === arg.length - 1) i++; // the value is the next word; else the rest of the cluster is
        break;
      }
    }
  }
  return false;
}

/** A path as the shell would read it, from `dir`. */
const pathFrom = (dir, path) => resolve(dir, path.replace(/^~(?=\/|$)/, homedir()));
const inside = (path, root) => path === root || path.startsWith(`${root}/`);

/** Whether a git command acts on this repository: from `dir`, moved by its `-C`s, or named by `--git-dir`/`GIT_DIR`. */
function inThisRepo(git, dir, env) {
  const from = git.dirs.reduce(pathFrom, dir);
  const gitDir = git.gitDir ?? env.find((w) => w.startsWith('GIT_DIR='))?.slice('GIT_DIR='.length);
  return inside(gitDir === undefined ? from : pathFrom(from, gitDir), REPO);
}

/** `core.hooksPath` set to anything but this repository's own hooks directory, where lefthook installs. */
function setsHooksPath(git, dir, env) {
  const ownHooks = (value) => pathFrom(git.dirs.reduce(pathFrom, dir), value) === `${REPO}/.git/hooks`;
  for (const config of git.configs) {
    const [key, value] = config.split(/=(.*)/s);
    if (/^core\.hookspath$/i.test(key) && !ownHooks(value ?? '')) return inThisRepo(git, dir, env);
  }
  if (git.sub !== 'config') return false;
  const args = git.args[0] === 'set' ? git.args.slice(1) : git.args;
  const global = args.some((a) => a === '--global' || a === '--system');
  const key = args.findIndex((a) => /^core\.hookspath$/i.test(a));
  if (key < 0 || args.includes('--unset') || args.includes('--unset-all') || args.includes('--get')) return false;
  const value = args.slice(key + 1).find((a) => !a.startsWith('-'));
  if (value === undefined || ownHooks(value)) return false;
  return global || inThisRepo(git, dir, env);
}

/** An assignment that turns the hooks off: `LEFTHOOK=0` and its spellings, `LEFTHOOK_EXCLUDE`, a hooks path by git's environment. */
const hooksOffByEnv = (w) =>
  /^LEFTHOOK=(0|false|no|off)$/i.test(w) ||
  /^LEFTHOOK_EXCLUDE=/.test(w) ||
  /^GIT_CONFIG_KEY_\d+=core\.hookspath$/i.test(w) ||
  /^GIT_CONFIG_PARAMETERS=.*core\.hookspath/i.test(w);

/** The files a command writes or removes: redirections, and the targets of the tools that change files. */
function writtenPaths(words) {
  const paths = [];
  words.forEach((w, i) => {
    const redirect = /^\d*>>?(.*)$/.exec(w) ?? /[^>]>>?([^>]+)$/.exec(w);
    if (redirect) paths.push(redirect[1] || (words[i + 1] ?? ''));
  });
  const name = programName(words[0]);
  const args = words.slice(1).filter((a) => !a.startsWith('-') && !a.includes('>'));
  if (['rm', 'mv', 'tee', 'truncate', 'unlink', 'rmdir', 'chmod', 'shred'].includes(name)) paths.push(...args);
  if (['cp', 'ln', 'install', 'rsync'].includes(name)) {
    const target = words.findIndex((w) => w === '-t' || w === '--target-directory');
    paths.push(...(target > 0 ? [words[target + 1] ?? ''] : args.slice(-1)));
  }
  // `find` that deletes or runs a command on what it finds: what it starts from.
  if (name === 'find' && words.some((w) => w === '-delete' || w === '-exec' || w === '-execdir')) {
    const from = words.slice(1).filter((w) => !['-H', '-L', '-P'].includes(w));
    paths.push(
      ...from.slice(
        0,
        Math.max(
          0,
          from.findIndex((w) => w.startsWith('-')),
        ),
      ),
    );
  }
  if ((name === 'sed' || name === 'perl') && words.some((w) => /^-[a-zA-Z]*i/.test(w))) paths.push(...args);
  if (name === 'dd') paths.push(...words.filter((w) => w.startsWith('of=')).map((w) => w.slice('of='.length)));
  return paths;
}

/** Interpreters' inline code: `node -e`, `python3 -c`, … */
const INLINE_CODE = {
  node: ['-e', '-p', '--eval', '--print'],
  python: ['-c'],
  python3: ['-c'],
  perl: ['-e', '-E'],
  ruby: ['-e'],
};
/**
 * A write in inline code: Node's, Python's and Ruby's file writes, an `open` for writing, builtin or a path's (R-336: a bare `open(` or `.write(`
 * refused reading the baseline, `json.load(open(…))`, `process.stdout.write(…)`).
 */
const WRITES_IN_CODE =
  /writeFile|writeSync|appendFile|createWriteStream|copyFile|rename|unlink|rmSync|\bopen\([^)]*,\s*(?:mode\s*=\s*)?['"][^'"]*[wax+]|\.open\(\s*(?:mode\s*=\s*)?['"][^'"]*[wax+]|write_text|write_bytes|\b(?:File|IO)\.(?:write|binwrite)\b/;
/**
 * Inline code that names a file and writes something: after its flag (`-e code`) or joined to it (`--eval=code`). Code the
 * shell can't see (a heredoc, a script file) and a checkout of the file from another commit are `arch:check`'s to refuse:
 * it compares the baseline with the committed one (`scripts/arch/check.ts`), so this hook is a first catch, not the guard.
 */
function codeWrites(words, file) {
  const flags = INLINE_CODE[programName(words[0])];
  if (!flags) return false;
  const joined = flags.filter((f) => f.startsWith('--')).map((f) => `${f}=`);
  const code = words.flatMap((w, i) => {
    if (i > 0 && flags.includes(words[i - 1])) return [w];
    const flag = joined.find((f) => w.startsWith(f));
    return flag ? [w.slice(flag.length)] : [];
  });
  return code.some((c) => file.test(c) && WRITES_IN_CODE.test(c));
}

/** Why one simple command, run in `dir`, is refused, or null. */
function commandRefusal(raw, dir) {
  const { env, words } = program(raw);
  const git = gitParts(words);
  if (git && skipsHooks(git)) return 'it skips the git hooks';
  if (env.some(hooksOffByEnv) || (words[0] === 'export' && words.some(hooksOffByEnv)))
    return 'it turns the git hooks off';
  if (git && setsHooksPath(git, dir, env)) return 'it turns the git hooks off';
  if (words.some((w) => programName(w) === 'lefthook') && words.includes('uninstall'))
    return 'it turns the git hooks off';
  const written = writtenPaths(words).map((p) => pathFrom(dir, p));
  if (written.some((p) => inside(p, `${REPO}/.git/hooks`)) || codeWrites(words, /\.git\/hooks/))
    return 'it turns the git hooks off';
  // Checking out a side in a merge is allowed: arch:check compares the content with the committed one anyway.
  if (written.some((p) => BASELINE.test(p)) || codeWrites(words, BASELINE))
    return 'it edits the architecture baseline by hand';
  return null;
}

/** Why a shell command is refused, or null when it may run. `cwd`: where the shell starts (this repository when unknown). */
export const refusal = (command, cwd = REPO) => walk(command, cwd, commandRefusal);

/** ADR 114: the tools a test or check runs with. */
const TEST_TOOLS = new Set(['npx', 'tsc', 'tsc6', 'vitest', 'playwright']);

/**
 * ADR 114: whether a shell command starts a test or check tool directly (not through `npm run`: every
 * script that starts one waits for a full run itself, ADR 085 as amended by Q61, checked by tier-lock.test.ts): as a
 * command's program, after any environment assignments and words that run a command (`then`, `do`, `else`, `time`,
 * `env`, `xargs`, `nice`, `exec`, `timeout <n>`), also inside `sh -c`; quoted text and heredocs don't count.
 */
export function startsTestTool(command) {
  return walk(command, REPO, (raw) => (TEST_TOOLS.has(programName(program(raw).words[0])) ? true : null)) === true;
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
  return walk(line, REPO, (raw) => {
    const { words } = program(raw);
    let args;
    if (programName(words[0]) === 'grep' || programName(words[0]) === 'egrep') args = words.slice(1);
    else {
      const git = gitParts(words);
      if (git?.sub !== 'grep') return null;
      args = git.args;
    }
    // A word after an option that takes one (`-e -E`: the pattern is "-E") is a value, not a flag.
    const flags = args.filter((a, i) => /^-[a-zA-Z]+$/.test(a) && !GREP_VALUE_OPTIONS.has(args[i - 1] ?? ''));
    const extended =
      programName(words[0]) === 'egrep' || args.includes('--extended-regexp') || flags.some((f) => f.includes('E'));
    const perl = args.includes('--perl-regexp') || flags.some((f) => f.includes('P'));
    if (extended && !perl && args.some((a) => a.includes('\\b'))) {
      return 'an extended regex (`grep -E`, `git grep -E`) has no `\\b`, so this search matches nothing; use `-w` for a whole word, or `-P` (ADR 118)';
    }
    return null;
  });
}
