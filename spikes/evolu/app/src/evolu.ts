import * as Evolu from "@evolu/common";
import { createEvolu } from "@evolu/common/local-first";
import { createEvoluDeps, createRun } from "@evolu/web";
import { APP_NAME, Schema } from "../../src/schema.ts";
import { log } from "./log.ts";

declare const __SPIKE_MNEMONIC__: string;

const appOwner = Evolu.createAppOwner(Evolu.mnemonicToOwnerSecret(Evolu.Mnemonic.orThrow(__SPIKE_MNEMONIC__)));
const relay =
  new URLSearchParams(location.search).get("relay") ?? (import.meta.env.VITE_RELAY as string | undefined) ?? "ws://localhost:4000";

const run = createRun(
  createEvoluDeps({
    onStorageUnavailable: () => log("STORAGE UNAVAILABLE: database kept in memory"),
    onSharedWorkerUnsupported: () => log("SharedWorker unsupported: one-tab polyfill in use"),
  }),
);

run.deps.evoluError.subscribe(() => log("evoluError", run.deps.evoluError.get()));
run.deps.syncState.subscribe(() => log("syncState", run.deps.syncState.get()));

export const syncState = run.deps.syncState;

export const evolu = await run.ok(
  createEvolu(Schema, { appName: APP_NAME, appOwner, transports: [{ type: "WebSocket", url: relay }] }),
);
log("evolu created; relay", relay);
