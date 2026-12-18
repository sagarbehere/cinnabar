// `cinnabar-agent`: the command line's entry point. It only wires: the arguments read (`args.ts`), the folder chosen
// (`folder.ts`), and each command run (`commands.ts`, `serve.ts`, `bridge.ts`, `connect-run.ts`) on the process's
// terminal and clock.
import { systemClock } from '@cinnabar/core';
import { AGENT_COMMAND } from '@cinnabar/core/app-info';
import { homedir } from 'node:os';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { parseArgs } from './args';
import { AGENT_LINKS } from './build';
import { bridgeKeychain, bridgeTarget, startBridge } from './bridge';
import { keychainOf, runSecurity } from './keychain';
import { NAME_TAKEN_EXIT, NameTaken, runCommand, type CommandContext } from './commands';
import { connectHere } from './connect-run';
import { agentFolder } from './folder';
import { installationFiles } from './installation';
import { macService } from './install/macos';
import { LINUX_SERVICE } from './install/linux';
import { createAgentLog } from './log';
import { mcpAddress } from './settings';
import { faultText, startAgent } from './serve';
import { endWhenReaderCloses, processTerminal } from './terminal';

/** How long `join` waits to catch up before it leaves the rest to the service. */
const JOIN_WAIT_MS = 60_000;

const fail = (message: string, code: number) => {
  process.stderr.write(`${AGENT_COMMAND}: ${message}\n`);
  process.exitCode = code;
};

// [AGENT-32] Everything the agent writes is its user's alone, whatever the shell's umask: the files Evolu makes too
process.umask(0o077);

/** [AGENT-44] The installation's Keychain: the Mac's; on Linux `--keychain`, `bridge` and the secrets' removal have none. */
const keychainHere = (dir: string) => (process.platform === 'darwin' ? keychainOf(dir, runSecurity) : null);

/** What a command of the installation at `dir` runs with, on this process's terminal and clock. */
function contextOf(dir: string, uid: number): CommandContext {
  return {
    dir,
    uid,
    clock: systemClock,
    terminal: processTerminal,
    logger: createAgentLog(installationFiles(dir).log),
    joinWaitMs: JOIN_WAIT_MS,
    links: AGENT_LINKS,
    keychain: keychainHere(dir),
    restart: (process.platform === 'darwin' ? macService(uid, homedir()) : LINUX_SERVICE).restart,
  };
}

const asked = parseArgs(process.argv.slice(2));
if ('problem' in asked) fail(asked.problem, 2);
else {
  const folder = () => agentFolder(asked.dir, { platform: process.platform, home: homedir(), env: process.env });
  const { command } = asked;
  // [AGENT-31] A reader that closes early (`| head -1`) ends a command quietly with a broken pipe's exit code, not
  // Node's stack trace. Not the service: its output is the journal or launchd's log, and a write that fails there must
  // still fail it, so the system starts it again (systemd's `Restart=on-failure`)
  if (command.kind !== 'serve')
    for (const stream of [process.stdout, process.stderr]) endWhenReaderCloses(stream, (code) => process.exit(code));
  try {
    const uid = process.getuid?.();
    if (uid === undefined) throw new Error(`${AGENT_COMMAND} runs on Linux and macOS.`); // ADR 250 decision 20
    if (command.kind === 'connect') {
      // [AGENT-47] as the person, on no folder of theirs: on Linux the agent's half is reached through the installed command
      const context = () => contextOf(folder(), uid);
      await connectHere(command, { uid, dirGiven: asked.dir !== undefined, terminal: processTerminal, context });
    } else if (command.kind === 'bridge') {
      const dir = folder();
      const bridging = bridgeKeychain(command.token, keychainHere(dir));
      if ('problem' in bridging) throw new Error(bridging.problem);
      const target = () => bridgeTarget(dir, command.token, bridging); // read again after a failure ([AGENT-44])
      const note = (line: string) => void process.stderr.write(`${line}\n`);
      const bridge = await startBridge({ app: new StdioServerTransport(), target, note });
      await bridge.closed; // the app closed its side
      process.exit(0);
    } else if (command.kind === 'serve') {
      const agent = await startAgent(folder(), { clock: systemClock, uid });
      processTerminal.out(`Serving at ${mcpAddress(agent.port)}`);
      let stopping = false;
      const stop = () => {
        if (stopping) process.exit(1); // a second signal: at once (the system lets go of its lock as the process ends)
        stopping = true;
        agent.stop().then(
          () => process.exit(0),
          (e: unknown) => fail(faultText('stop', e), 1),
        );
      };
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
    } else {
      await runCommand(command, contextOf(folder(), uid));
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error), error instanceof NameTaken ? NAME_TAKEN_EXIT : 1);
  }
}
