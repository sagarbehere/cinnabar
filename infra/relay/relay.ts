#!/usr/bin/env node
// The Cinnabar sync relay (ADR 135): Evolu's relay entry point (apps/relay at @evolu/nodejs@4.3.4, MIT,
// github.com/evoluhq/evolu) with our owner gate. Wiring only: the settings and the gate are settings.ts, tested.
// Run by `cinnabar-relay.service` from its state directory, where the relay keeps its SQLite database.
// A client connects to ws(s)://host?ownerId=<id> (`createOwnerWebSocketTransport`; Evolu's own entry point's comment
// says a path, which is out of date): 400 without an id, 401 for an owner not listed, before anything is read, each a
// complete response that passes through the tunnel as sent (`refusals.ts`, B-15).
import { createConsole, createConsoleFormatter, Port } from '@evolu/common';
import { installPolyfills } from '@evolu/common/polyfills';
import { createRelay, createRelayDeps, runMain } from '@evolu/nodejs';
import { gateEveryServer } from './refusals.ts';
import { relayGate, relaySettings, upgradeCheck } from './settings.ts';

installPolyfills();

const settings = relaySettings(process.env);
gateEveryServer(upgradeCheck(settings)); // B-15: refusals answered whole, before Evolu's handler (refusals.ts)
const deps = { ...createRelayDeps(), console: createConsole({ formatter: createConsoleFormatter()({ timestampFormat: 'relative' }) }) };
deps.console.info(`cinnabar-relay: ${settings.owners.size} owner(s) admitted, at most ${settings.maxOwnerBytes} bytes each, port ${settings.port}`);

await runMain(deps)((run) => run(createRelay({ port: Port.orThrow(settings.port), ...relayGate(settings) })));
