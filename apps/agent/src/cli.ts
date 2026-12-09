// `cinnabar-agent`: the command line's entry point. It only wires: the arguments read (`args.ts`), the folder chosen
// (`folder.ts`), and each command run (`commands.ts`, `serve.ts`, `bridge.ts`) on the process's terminal and clock.
import { systemClock } from '@cinnabar/core';
import { AGENT_COMMAND, AGENT_SYSTEM_USER } from '@cinnabar/core/app-info';
import { homedir } from 'node:os';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { parseArgs } from './args';
import { AGENT_LINKS } from './build';
import { bridgeKeychain, bridgeTarget, startBridge } from './bridge';
import { keychainOf, runSecurity } from './keychain';
import { runCommand } from './commands';
import { agentFolder } from './folder';
import { installationFiles } from './installation';
import { macPaths } from './install/macos';
import { createAgentLog } from './log';
import { faultText, startAgent } from './serve';
import { processTerminal } from './terminal';

/** How long `join` waits to catch up before it leaves the rest to the service. */
const JOIN_WAIT_MS = 60_000;

const fail = (message: string, code: number) => {
  process.stderr.write(`${AGENT_COMMAND}: ${message}\n`);
  process.exitCode = code;
};

// [AGENT-32] Everything the agent writes is its user's alone, whatever the shell's umask: the files Evolu makes too
process.umask(0o077);

const asked = parseArgs(process.argv.slice(2));
if ('problem' in asked) fail(asked.problem, 2);
else {
  const dir = agentFolder(asked.dir, { platform: process.platform, home: homedir(), env: process.env });
  const { command } = asked;
  try {
    const uid = process.getuid?.();
    if (uid === undefined) throw new Error(`${AGENT_COMMAND} runs on Linux and macOS.`); // ADR 250 decision 20
    // [AGENT-44] the Keychain is the Mac's: on Linux `--keychain`, `bridge` and the secrets' removal have none
    const keychain = process.platform === 'darwin' ? keychainOf(dir, runSecurity) : null;
    if (command.kind === 'bridge') {
      const bridging = bridgeKeychain(command.token, keychain);
      if ('problem' in bridging) throw new Error(bridging.problem);
      const target = () => bridgeTarget(dir, command.token, bridging); // read again after a failure ([AGENT-44])
      const note = (line: string) => void process.stderr.write(`${line}\n`);
      const bridge = await startBridge({ app: new StdioServerTransport(), target, note });
      await bridge.closed; // the app closed its side
      process.exit(0);
    } else if (command.kind === 'serve') {
      const agent = await startAgent(dir, { clock: systemClock, uid });
      processTerminal.out(`Serving at http://127.0.0.1:${agent.port}/mcp`);
      let stopping = false;
      const stop = () => {
        if (stopping) process.exit(1); // a second signal: at once (its lock is taken over at the next start)
        stopping = true;
        agent.stop().then(
          () => process.exit(0),
          (e: unknown) => fail(faultText('stop', e), 1),
        );
      };
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
    } else {
      const logger = createAgentLog(installationFiles(dir).log);
      await runCommand(command, {
        dir,
        uid,
        clock: systemClock,
        terminal: processTerminal,
        logger,
        joinWaitMs: JOIN_WAIT_MS,
        links: AGENT_LINKS,
        keychain,
        restart:
          process.platform === 'darwin'
            ? `launchctl kickstart -k gui/${uid}/${macPaths(homedir()).label}`
            : `sudo systemctl restart ${AGENT_SYSTEM_USER}`,
      });
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error), 1);
  }
}
