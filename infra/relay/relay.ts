#!/usr/bin/env node
// The Cinnabar relay on the VPS (ADR 135): Evolu's relay entry point (apps/relay at @evolu/nodejs@4.1.0, MIT,
// github.com/evoluhq/evolu) with our owner allowlist and quota. Wiring only: the rule is settings.ts. Run by
// `cinnabar-relay.service` from its state directory, where the relay keeps its SQLite database.
import { createConsole, createConsoleFormatter, Port } from '@evolu/common';
import { installPolyfills } from '@evolu/common/polyfills';
import { createRelay, createRelayDeps, runMain } from '@evolu/nodejs';
import { relaySettings } from './settings.ts';

installPolyfills();

const settings = relaySettings(process.env);
const deps = { ...createRelayDeps(), console: createConsole({ formatter: createConsoleFormatter()({ timestampFormat: 'relative' }) }) };
deps.console.info(`cinnabar-relay: ${settings.owners.size} owner(s) admitted, at most ${settings.maxOwnerBytes} bytes each`);

await runMain(deps)((run) =>
  run(
    createRelay({
      port: Port.orThrow(Number(process.env.CINNABAR_RELAY_PORT ?? 4000)),
      // A client connects to ws(s)://host?ownerId=<id> (`createOwnerWebSocketTransport`; Evolu's own entry point's
      // comment says a path, which is out of date). The relay answers 400 without an id, 401 for an owner not listed,
      // before it reads or writes anything.
      isOwnerAllowed: (ownerId) => settings.owners.has(ownerId),
      isOwnerWithinQuota: (_ownerId, requiredBytes) => requiredBytes <= settings.maxOwnerBytes,
    }),
  ),
);
