// `cinnabar-agent`: the command line's entry point. It only wires: the arguments read (`args.ts`), the folder chosen
// (`folder.ts`), and each command run (`commands.ts`, `serve.ts`) on the process's terminal and clock.
import { systemClock } from '@cinnabar/core';
import { homedir } from 'node:os';
import { parseArgs } from './args';
import { runCommand } from './commands';
import { agentFolder } from './folder';
import { installationFiles } from './installation';
import { createAgentLog } from './log';
import { startAgent } from './serve';
import { processTerminal } from './terminal';

/** How long `join` waits to catch up before it leaves the rest to the service. */
const JOIN_WAIT_MS = 60_000;

const fail = (message: string, code: number) => {
  process.stderr.write(`cinnabar-agent: ${message}\n`);
  process.exitCode = code;
};

const asked = parseArgs(process.argv.slice(2));
if ('problem' in asked) fail(asked.problem, 2);
else {
  const dir = agentFolder(asked.dir, { platform: process.platform, home: homedir(), env: process.env });
  const { command } = asked;
  try {
    if (command.kind === 'serve') {
      const agent = await startAgent(dir, { clock: systemClock });
      processTerminal.out(`Serving at http://127.0.0.1:${agent.port}/mcp`);
      let stopping = false;
      const stop = () => {
        if (stopping) process.exit(1); // a second signal: at once (its lock is taken over at the next start)
        stopping = true;
        agent.stop().then(
          () => process.exit(0),
          (e: unknown) => fail(e instanceof Error ? e.message : String(e), 1),
        );
      };
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
    } else {
      const logger = createAgentLog(installationFiles(dir).log);
      const uid = process.getuid?.();
      if (uid === undefined) throw new Error('cinnabar-agent runs on Linux and macOS.'); // ADR 250 decision 20
      await runCommand(command, {
        dir,
        uid,
        clock: systemClock,
        terminal: processTerminal,
        logger,
        joinWaitMs: JOIN_WAIT_MS,
      });
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error), 1);
  }
}
