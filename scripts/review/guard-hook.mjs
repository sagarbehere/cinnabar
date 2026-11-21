// Claude Code PreToolUse hook (ADR 046): reads the tool call as JSON on stdin and blocks it (exit 2,
// message on stderr) when it would skip the git hooks or edit the architecture baseline by hand, or
// start a test or check tool while a full run goes (ADR 114), or search with `\b` in an extended regex (ADR 118).
// It fails closed: any error (unreadable input, a broken guard module) blocks the call, because
// Claude Code treats any other exit code as "go ahead".

const block = (message) => {
  console.error(message);
  process.exit(2);
};
const blockRule = (why) =>
  block(
    `Blocked by ADR 046: ${why}. Fix the cause, write a reasoned exception (docs/architecture.md §7), lower the baseline with \`npm run arch:ratchet\`, or propose a rule change to the owner.`,
  );

/** ADR 114: the full run holding the lock, read by tier-lock.ts (loaded only for a command that needs it). */
async function runningFullRun() {
  const { tsImport } = await import('tsx/esm/api');
  const lock = await tsImport('../test-impact/tier-lock.ts', import.meta.url);
  return lock.runningFullRun();
}

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', async () => {
  try {
    const { fileRefusal, fullRunRefusal, refusal, searchRefusal, startsTestTool } = await import('./guard.mjs');
    const call = JSON.parse(input);
    const command = call.tool_name === 'Bash' ? (call.tool_input?.command ?? '') : null;
    const why =
      command !== null
        ? refusal(command, call.cwd)
        : fileRefusal(call.tool_input?.file_path ?? call.tool_input?.notebook_path);
    if (why) blockRule(why);
    const search = command !== null ? searchRefusal(command) : null;
    if (search) block(`Blocked: ${search}.`);
    const during = command !== null && startsTestTool(command) ? fullRunRefusal(command, await runningFullRun()) : null;
    if (during) block(`Blocked: ${during}.`);
  } catch (e) {
    blockRule(
      `the guard hook failed (${e instanceof Error ? e.message : String(e)}), so the call is refused until it is fixed`,
    );
  }
});
