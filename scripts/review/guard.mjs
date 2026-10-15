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
 * ADR 114: whether a shell command starts a test or check tool directly (not through `npm run`, whose
 * scripts wait for a full run themselves, ADR 085): at a command's position (the start, after `;`, `&`,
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
