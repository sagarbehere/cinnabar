/** The web app's development server for the recording: started on a port of its own, and stopped with all it started. */
import { askPage } from '../lib/ask-page';
import { spawn } from 'node:child_process';
import { REPO_ROOT } from '../lib/paths';

/** The recording's port: not 1420, so a development server already running there is left alone. */
const VIDEO_PORT = 1460;

export interface DevServer extends AsyncDisposable {
  url: string;
}

/** Starts `npm run dev` on `port` in its own process group and resolves once it answers. */
export async function startDevServer(port: number = VIDEO_PORT): Promise<DevServer> {
  // a server already answering there (one a failed take left running) would be taken for this one, and outlive it
  const before = await askPage(`http://localhost:${port}`);
  if ('status' in before)
    throw new Error(`something already answers on port ${port}: stop it first (lsof -i :${port})`);
  const child = spawn('npm', ['run', 'dev', '-w', '@cinnabar/app', '--', '--port', String(port), '--strictPort'], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (d: Buffer) => (errors += d.toString()));
  // 'close', not 'exit': by then its stderr is read whole, so a server that stopped says all of why
  let closed = false;
  const ended = new Promise<void>((r) =>
    child.once('close', () => {
      closed = true;
      r();
    }),
  );
  const stop = async () => {
    if (closed || child.pid === undefined) return;
    process.kill(-child.pid, 'SIGTERM'); // the group: npm, vite and esbuild
    await ended;
  };
  const url = `http://localhost:${port}`;
  const deadline = Date.now() + 60_000;
  for (;;) {
    if (closed) throw new Error(`the development server stopped:\n${errors}`);
    const answer = await askPage(url);
    const answered = 'status' in answer && answer.status === 200; // not yet up: asked again
    if (answered) break;
    if (Date.now() > deadline) {
      await stop();
      throw new Error(`the development server didn't answer on ${url} within 60 s:\n${errors}`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return { url, [Symbol.asyncDispose]: stop };
}
