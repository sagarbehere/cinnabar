// What ADR 046 forbids an agent to do: skip or turn off the git hooks, or edit the architecture
// baseline by hand. Used by the Claude Code PreToolUse hook (guard-hook.mjs), for Bash and for the
// file-editing tools.

const BASELINE = /scripts\/arch\/baseline\.json/;

/** Quoted text (a commit message) and heredoc bodies aren't flags. */
function unquoted(command) {
  return command
    .replace(/<<-?\s*'?(\w+)'?[\s\S]*?\n\1\b/g, '')
    .replace(/'[^']*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

/** `git commit` with -n (also inside a cluster such as -anm), or any git write with --no-verify. */
function skipsHooks(c) {
  for (const part of c.split(/&&|\|\||;|\|/)) {
    const sub = /\bgit(?:\s+-[Cc]\s+\S+|\s+--[\w-]+=\S+)*\s+([\w-]+)/.exec(part)?.[1];
    const commit = sub === 'commit' && /(^|\s)-[a-zA-Z]*n[a-zA-Z]*(\s|$)/.test(part.slice(part.indexOf('commit')));
    const noVerify = ['commit', 'push', 'merge', 'rebase', 'cherry-pick', 'am'].includes(sub) && /(^|\s)--no-verify\b/.test(part);
    if (commit || noVerify) return true;
  }
  return false;
}

/** Why a shell command is refused, or null when it may run. */
export function refusal(command) {
  const c = unquoted(command);
  if (skipsHooks(c)) return 'it skips the git hooks';
  if (/\bLEFTHOOK=(0|false|no|off)\b|\bLEFTHOOK_EXCLUDE=|\bcore\.hooksPath\s+[^\s&|;]|\bcore\.hooksPath=/i.test(c)) return 'it turns the git hooks off';
  // Checking out a side in a merge is allowed: arch:check compares the content with the committed one anyway.
  const writesBaseline = />>?\s*\S*baseline\.json\b|\b(sed\s+-i|tee|mv|truncate|rm)\b[^|;&]*baseline\.json|\bcp\b[^|;&]*\s\S*baseline\.json\s*($|[|;&])/;
  if (BASELINE.test(c) && writesBaseline.test(c)) return 'it edits the architecture baseline by hand';
  return null;
}

/**
 * ADR 114: whether a shell command starts a test or check tool directly (not through `npm run`: every
 * script that starts one waits for a full run itself, ADR 085 as amended by Q61, checked by tier-lock.test.ts): at a command's position (the start, after `;`, `&`,
 * `|`, `(` or a newline), after any environment assignments and words that run a command (`then`, `do`,
 * `else`, `time`, `env`, `xargs`, `nice`, `exec`, `timeout <n>`); quoted text and heredocs don't count.
 */
export function startsTestTool(command) {
  return /(?:^|[;&|(\n])\s*(?:(?:then|do|else|time|env|xargs|nice|exec|\w+=\S*)\s+|timeout\s+\S+\s+)*(?:npx|tsc|tsc6|vitest|playwright)(?=\s|$)/.test(unquoted(command));
}

/** ADR 114: why a command is refused while `run` (the full run holding the lock, or null) goes. */
export function fullRunRefusal(command, run) {
  if (!run || !startsTestTool(command)) return null;
  return `the full run of ${run.commit.slice(0, 7)} (started ${run.startedAt.slice(11, 16)}) is going, and nothing may run tests or checks beside it (ADR 065, ADR 114); only read and edit until its notification`;
}

/** Why an edit to this file is refused, or null. */
export function fileRefusal(path) {
  return path && BASELINE.test(path) ? 'the architecture baseline changes only through npm run arch:ratchet' : null;
}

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

/** git's options before the subcommand that take their value as the next word. */
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--config-env', '--exec-path', '--super-prefix']);
/** grep's options whose value is the next word (a pattern, a file of patterns). */
const GREP_VALUE_OPTIONS = new Set(['-e', '-f', '--regexp', '--file']);

/**
 * ADR 118: why a search is refused: `grep -E`, `egrep` or `git grep -E` with `\b` in its pattern.
 * Extended regexes have no `\b`, so the search matches nothing and reads as "nothing there".
 */
export function searchRefusal(line) {
  for (const raw of commands(line)) {
    const words = raw.slice(raw.findIndex((w) => !/^\w+=/.test(w)));
    let args;
    if (words[0] === 'grep' || words[0] === 'egrep') args = words.slice(1);
    else if (words[0] === 'git') {
      let at = 1;
      while (words[at]?.startsWith('-')) at += GIT_VALUE_OPTIONS.has(words[at]) ? 2 : 1;
      if (words[at] !== 'grep') continue;
      args = words.slice(at + 1);
    } else continue;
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
