// Smoke test: open a local-only replica, insert, query, reopen and query again.
import * as Evolu from "@evolu/common";
import { openReplica } from "./replica.ts";
import { createQuery } from "./schema.ts";

const evolu = await openReplica("smoke", { sync: false });
const all = createQuery((db) =>
  db.selectFrom("task").select(["id", "title", "status"]).where("isDeleted", "is not", Evolu.sqliteTrue).orderBy("createdAt"),
);

const before = await evolu.loadQuery(all);
const result = evolu.insert("task", {
  title: Evolu.NonEmptyTrimmedString1000.orThrow(`smoke ${new Date().toISOString()}`),
  status: "open",
  orderKey: "a0",
  parentId: null,
});
console.log("insert result:", JSON.stringify(result));
await new Promise((r) => setTimeout(r, 300));
const after = await evolu.loadQuery(all);
console.log(`rows before=${before.length} after=${after.length}`);
console.log("last row:", after.at(-1));
process.exit(0);
