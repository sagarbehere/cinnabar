// [AGENT-37] The service's HTTP server closing: a 2025-era client's connection, idle once its session's standing
// stream has ended, closes at once rather than after Node's keep-alive; an answer still being sent arrives whole.
import { Agent, createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { closingOf } from './service';

/** Node's keep-alive, which a close must not wait out (ms). */
const NODE_KEEP_ALIVE_MS = 5_000;
/** An answer large enough to be still on its way when it has been ended: megabytes past any socket's buffer. */
const LARGE = 32 * 1024 * 1024;

/** A server answering each request with `answer`, on a port of its own; its address. */
async function serving(answer: (req: IncomingMessage, res: ServerResponse) => void) {
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => answer(req, res));
  });
  const close = closingOf(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { close, port: (server.address() as { port: number }).port };
}

/** A request on a kept-alive connection; resolves with its answer's length, read `lateMs` late. */
function asked(port: number, agent: Agent, lateMs = 0): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ port, method: 'POST', agent }, (res) => {
      let got = 0;
      res.on('data', (c: Buffer) => void (got += c.length));
      res.on('end', () => resolve(got));
      res.on('error', reject);
      if (lateMs) {
        res.pause();
        setTimeout(() => res.resume(), lateMs);
      }
    });
    req.on('error', reject);
    req.end('{}');
  });
}

describe('[AGENT-37] the service closing', () => {
  it('[AGENT-37] a stream its sessions end leaves a connection closed at once, not after the keep-alive', async () => {
    let stream: ServerResponse | undefined;
    const { close, port } = await serving((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.flushHeaders();
      stream = res;
    });
    const agent = new Agent({ keepAlive: true });
    const answered = asked(port, agent);
    await expect.poll(() => stream).toBeDefined();
    const started = Date.now();
    // as a session's transport ends its stream: a moment after it reports itself closed
    await close(async () => void setTimeout(() => stream!.end(), 20));
    await answered;
    expect(Date.now() - started).toBeLessThan(NODE_KEEP_ALIVE_MS / 2);
    agent.destroy();
  });

  it('[AGENT-37] an answer still being sent when the service closes arrives whole', async () => {
    let ended: (() => void) | undefined;
    const done = new Promise<void>((resolve) => (ended = resolve));
    const { close, port } = await serving((_req, res) => {
      res.writeHead(200, { 'content-length': LARGE });
      res.end(Buffer.alloc(LARGE, 97));
      ended!();
    });
    const agent = new Agent({ keepAlive: true });
    const answered = asked(port, agent, 300); // its client reads late, so the answer is still on its way at the close
    await done;
    await close(async () => {});
    expect(await answered).toBe(LARGE);
    agent.destroy();
  });
});
