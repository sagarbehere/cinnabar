import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { askPage } from './ask-page';

/** A short time to ask within, so a test of giving up doesn't wait the real one. */
const ASK_MS = 100;

let server: Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

/** A local server answering each request by `answer`, and its address. */
const serving = async (answer: (path: string, respond: (status: number, body: string) => void) => void) => {
  server = createServer((req, res) => answer(req.url ?? '/', (status, body) => res.writeHead(status).end(body)));
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

describe('a script asks a web address one way', () => {
  it('gives the status and the text, an error status too', async () => {
    const at = await serving((path, respond) =>
      path === '/v' ? respond(200, '{"version":"0.2.0"}') : respond(404, 'no'),
    );
    expect(await askPage(`${at}/v`)).toEqual({ status: 200, body: '{"version":"0.2.0"}' });
    expect(await askPage(`${at}/w`)).toEqual({ status: 404, body: 'no' });
  });

  it('reads the body as asked: bytes for a download', async () => {
    const at = await serving((_, respond) => respond(200, 'abc'));
    const read = async (r: Response) => new Uint8Array(await r.arrayBuffer());
    expect(await askPage(`${at}/`, { read })).toEqual({ status: 200, body: new Uint8Array([97, 98, 99]) });
  });

  it('says why there was no answer by its kind and code, never a bare "fetch failed"', async () => {
    const at = await serving((_, respond) => respond(200, ''));
    await new Promise<void>((r) => server!.close(() => r()));
    server = undefined;
    const answer = await askPage(`${at}/`);
    expect(answer).toEqual({ error: expect.stringContaining('ECONNREFUSED') });
  });

  it('gives up after its time when no answer comes', async () => {
    const at = await serving(() => undefined); // never answers
    expect(await askPage(`${at}/`, { timeoutMs: ASK_MS })).toEqual({ error: expect.stringContaining('TimeoutError') });
  });

  it('gives up after its time when the body stalls after its head', async () => {
    server = createServer((_, res) => {
      res.writeHead(200, { 'content-length': '10' });
      res.write('abc'); // then nothing more: the rest never comes
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    expect(await askPage(`${at}/`, { timeoutMs: ASK_MS })).toEqual({ error: expect.stringContaining('TimeoutError') });
  });
});
