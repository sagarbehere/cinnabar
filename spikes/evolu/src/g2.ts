// G2: a Kysely query with a recursive CTE and a raw read-only WHERE fragment runs
// through Evolu's query API and re-runs live on change.
import * as Evolu from "@evolu/common";
import { openReplica } from "./replica.ts";
import { treeQuery as makeTreeQuery } from "./queries.ts";
import { TaskId } from "./schema.ts";

const evolu = await openReplica(`g2-${Date.now()}`, { sync: false });
const title = (t: string) => Evolu.NonEmptyTrimmedString1000.orThrow(t);
const today = "2026-09-27";

const add = (t: string, parentId: TaskId | null, doDate: string | null = null) =>
  evolu.insert("task", { title: title(t), status: "open", orderKey: "a0", parentId, doDate }).id as TaskId;

const root = add("Todo app", null);
const spike = add("Evolu spike", root, today);
add("Raw SQL WHERE through Kysely", spike, today);
const ios = add("iOS persistence test", spike);
add("Force-quit and reopen", ios, "2026-09-26");
add("Renew car insurance", null, "2026-09-29");

// The escape hatch: a user-written WHERE fragment over the projection (validated read-only upstream).
const rawWhere = "depth >= 1 AND (doDate IS NULL OR doDate <= '2026-09-27')";

const treeQuery = makeTreeQuery(rawWhere);

const show = (label: string, rows: ReadonlyArray<{ title: string | null; depth: number; doDate: string | null }>) =>
  console.log(`${label}\n${rows.map((r) => `  ${"  ".repeat(r.depth)}${r.title} (depth ${r.depth}, do ${r.doDate ?? "-"})`).join("\n")}`);

const first = await evolu.loadQuery(treeQuery);
show("initial:", first);

let fired = 0;
const unsubscribe = evolu.subscribeQuery(treeQuery)(() => {
  fired++;
  show(`live update #${fired}:`, evolu.getQueryRows(treeQuery));
});

// A change deep in the tree must re-run the query.
add("Simulate storage pressure", ios);
await new Promise((r) => setTimeout(r, 400));
// A change that removes a row from the result must re-run it too.
evolu.update("task", { id: spike, status: "done" });
await new Promise((r) => setTimeout(r, 400));

unsubscribe();
console.log(fired >= 2 ? "G2 PASS: recursive CTE + raw WHERE ran and re-ran live" : `G2 FAIL: subscription fired ${fired} times`);
process.exit(fired >= 2 ? 0 : 1);
