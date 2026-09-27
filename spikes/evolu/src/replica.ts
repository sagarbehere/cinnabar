// Opens a headless replica in its own directory, sharing one owner (mnemonic) across replicas.
import * as Evolu from "@evolu/common";
import { createEvolu } from "@evolu/common/local-first";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createNodeEvoluDeps } from "./node-deps.ts";
import { APP_NAME, Schema } from "./schema.ts";

const DATA = resolve(import.meta.dirname, "../data");
const MNEMONIC_FILE = join(DATA, "owner.mnemonic");

export const loadOwner = (): Evolu.AppOwner => {
  mkdirSync(DATA, { recursive: true });
  if (!existsSync(MNEMONIC_FILE)) {
    const owner = Evolu.createAppOwner(Evolu.createOwnerSecret({ randomBytes: Evolu.createRandomBytes() }));
    writeFileSync(MNEMONIC_FILE, owner.mnemonic ?? "", { mode: 0o600 });
  }
  const mnemonic = Evolu.Mnemonic.orThrow(readFileSync(MNEMONIC_FILE, "utf8").trim());
  return Evolu.createAppOwner(Evolu.mnemonicToOwnerSecret(mnemonic));
};

export const RELAY_URL = process.env.RELAY_URL ?? "ws://localhost:4000";

export const openReplica = async (name: string, opts: { sync: boolean }) => {
  const dir = join(DATA, name);
  mkdirSync(dir, { recursive: true });
  process.chdir(dir); // better-sqlite3 driver writes `${name}.db` relative to cwd
  const run = Evolu.createRun(createNodeEvoluDeps());
  return run.ok(
    createEvolu(Schema, {
      appName: APP_NAME,
      appOwner: loadOwner(),
      // Always explicit: omitting transports would sync to Evolu's public relay.
      transports: opts.sync ? [{ type: "WebSocket", url: RELAY_URL }] : [],
    }),
  );
};
