import { RelayUrlFromString } from '@evolu/common';
import { describe, expect, it } from 'vitest';
import { relayProblem } from '../../packages/core/src/relay';

// [SYNC-19] B-100's review F1: core's reader takes only a relay the sync engine takes (Evolu's `RelayUrlFromString`, which
// `evoluTransport` calls), or the app threw at start-up on one it had stored. One list through both rules.
const ADDRESSES = [
  'wss://sync.example.com',
  'wss://sync.example.com/',
  'wss://sync.example.com:8443/relay',
  ' wss://sync.example.com ',
  'ws://localhost:4000',
  'ws://127.0.0.1:4000',
  `wss://${'a'.repeat(63)}.example.com`,
  `wss://${'a'.repeat(64)}.example.com`,
  'wss://sync.example.com.',
  'wss://a..example.com',
  'wss://.example.com',
  'wss://sync.example.com:0',
  'ws://localhost:0',
  'wss://sync.example.com:65535',
  'wss://sync.example.com/a|b',
  'wss://sync.example.com/[x]',
  'wss://sync.example.com/%zz',
  'wss://sync.example.com/a%2',
  'wss://sync.example.com/relay%20one',
  'wss://sync.example.com/a b',
  'wss://sync.example.com/ü',
  'wss://bücher.example',
  'wss://sync_relay.example.com',
  'wss://sync.example.com?ownerId=x',
  'wss://sync.example.com/#top',
  'wss://me@sync.example.com',
  'ws://[::1]:4000',
  'wss://[::1]:4000',
  'https://sync.example.com',
];

describe('a relay the app takes, the sync engine takes ([SYNC-19])', () => {
  it("[SYNC-19] every address core's rule takes, Evolu's takes too", () => {
    const taken = ADDRESSES.filter((a) => relayProblem(a) === null);
    expect(taken.filter((a) => !RelayUrlFromString.fromUnknown(a.trim()).ok)).toEqual([]);
    expect(taken.length).toBeGreaterThan(8); // the list holds addresses both take, not only refusals
  });
});
