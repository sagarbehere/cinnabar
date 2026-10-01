// Claude Code PreToolUse hook (ADR 046): reads the tool call as JSON on stdin and blocks it (exit 2,
// message on stderr) when it would skip the git hooks or edit the architecture baseline by hand.
// It fails closed: any error (unreadable input, a broken guard module) blocks the call, because
// Claude Code treats any other exit code as "go ahead".

const block = (why) => {
  console.error(`Blocked by ADR 046: ${why}. Fix the cause, write a reasoned exception (docs/architecture.md §7), lower the baseline with \`npm run arch:ratchet\`, or propose a rule change to the owner.`);
  process.exit(2);
};

let input = '';
process.stdin.on('data', (chunk) => (input += chunk));
process.stdin.on('end', async () => {
  try {
    const { fileRefusal, refusal } = await import('./guard.mjs');
    const call = JSON.parse(input);
    const why = call.tool_name === 'Bash' ? refusal(call.tool_input?.command ?? '') : fileRefusal(call.tool_input?.file_path ?? call.tool_input?.notebook_path);
    if (why) block(why);
  } catch (e) {
    block(`the guard hook failed (${e instanceof Error ? e.message : String(e)}), so the call is refused until it is fixed`);
  }
});
