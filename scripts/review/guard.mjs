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

/** Why an edit to this file is refused, or null. */
export function fileRefusal(path) {
  return path && BASELINE.test(path) ? 'the architecture baseline changes only through npm run arch:ratchet' : null;
}
