// The test relay admits only the tests' own accounts: an owner some connection through the proxy has named. The relay
// listens on every interface (`createRelay` names no host), so anyone on the network could reach it otherwise.
import { createIdFromString } from '@evolu/common';
import { afterEach, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startTestRelay, type TestRelay } from './relay';

let relay: TestRelay | undefined;
afterEach(async () => {
  await relay?.close();
});

/** Opens a connection naming `ownerId` at `url`: true if the relay took it, false if it refused. */
const opens = (url: string, ownerId: string) =>
  new Promise<boolean>((resolve) => {
    const ws = new WebSocket(`${url}?ownerId=${ownerId}`);
    ws.once('open', () => (ws.close(), resolve(true)));
    ws.once('unexpected-response', () => resolve(false));
    ws.once('error', () => resolve(false));
  });

it('an owner no connection through the proxy has named is refused by the relay itself; once one has, it is served', async () => {
  relay = await startTestRelay();
  const owner = createIdFromString('relay-gate-test');
  expect(await opens(relay.directUrl, owner)).toBe(false); // from the network, an owner no test made
  expect(await opens(relay.url, owner)).toBe(true); // a test's account, through the proxy
  expect(relay.takeErrors()).toEqual([]);
});
