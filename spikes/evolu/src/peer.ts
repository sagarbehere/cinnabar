// One replica process. Usage: node src/peer.ts <name> <online|offline> <command> [args]
//   seed <title>                  insert a task, print its id
//   set-json <taskId> <key> <v>   read-modify-write props JSON (G6 option A)
//   set-row <taskId> <key> <v>    upsert task_prop row with a deterministic id (G6 option B)
//   show <taskId> [expectKeys]    wait for sync, print both layouts as JSON
import * as Evolu from "@evolu/common";
import { openReplica } from "./replica.ts";
import { createQuery, type TaskId } from "./schema.ts";

const [name, mode, cmd, ...args] = process.argv.slice(2);
if (!name || !mode || !cmd) throw new Error("usage: peer.ts <name> <online|offline> <command> [args]");
const evolu = await openReplica(name, { sync: mode === "online" });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const taskQuery = (id: string) =>
  createQuery((db) => db.selectFrom("task").select(["id", "title", "props"]).where("id", "=", id as TaskId));
const propRows = (id: string) =>
  createQuery((db) =>
    db.selectFrom("taskProp").select(["key", "value"]).where("taskId", "=", id as TaskId).orderBy("key"),
  );

const waitFor = async <T>(load: () => Promise<T>, ok: (v: T) => boolean, ms = 10_000): Promise<T> => {
  const end = Date.now() + ms;
  let v = await load();
  while (!ok(v) && Date.now() < end) {
    await sleep(200);
    v = await load();
  }
  return v;
};

switch (cmd) {
  case "seed": {
    const { id } = evolu.insert("task", {
      title: Evolu.NonEmptyTrimmedString1000.orThrow(args[0] ?? "task"),
      status: "open",
      orderKey: "a0",
      parentId: null,
      props: "{}",
    });
    console.log(id);
    break;
  }
  case "set-json": {
    const [id, key, value] = args as [string, string, string];
    const [row] = await waitFor(() => evolu.loadQuery(taskQuery(id)), (r) => r.length > 0);
    if (!row) throw new Error(`${name}: task ${id} not found`);
    const props = { ...(JSON.parse(row.props ?? "{}") as object), [key]: value };
    evolu.update("task", { id: id as TaskId, props: JSON.stringify(props) });
    break;
  }
  case "set-row": {
    const [id, key, value] = args as [string, string, string];
    evolu.upsert("taskProp", {
      id: Evolu.createIdFromString<"TaskProp">(`${id}:${key}`),
      taskId: id as TaskId,
      key,
      value: JSON.stringify(value),
    });
    break;
  }
  case "show": {
    const [id, expect = ""] = args as [string, string?];
    const keys = expect.split(",").filter(Boolean);
    const rows = await waitFor(() => evolu.loadQuery(propRows(id)), (r) => keys.every((k) => r.some((p) => p.key === k)));
    const [task] = await evolu.loadQuery(taskQuery(id));
    await sleep(1500); // let any in-flight JSON-column change land too
    const [taskFinal] = await evolu.loadQuery(taskQuery(id));
    console.log(JSON.stringify({ replica: name, json: JSON.parse(taskFinal?.props ?? task?.props ?? "null"), rows: Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value ?? "null")])) }));
    break;
  }
  case "ping": {
    // G5: node → app → node. Expects an app replica answering with pong:<n>:<platform>.
    const [platform = "tauri"] = args;
    const n = Date.now().toString(36);
    const titles = createQuery((db) => db.selectFrom("task").select(["title"]));
    const start = Date.now();
    evolu.insert("task", { title: Evolu.NonEmptyTrimmedString1000.orThrow(`ping:${n}`), status: "open", orderKey: "a0", parentId: null });
    const rows = await waitFor(() => evolu.loadQuery(titles), (r) => r.some((t) => t.title === `pong:${n}:${platform}`), 30_000);
    const hellos = rows.filter((r) => r.title?.startsWith(`hello from ${platform}`)).length;
    const ok = rows.some((t) => t.title === `pong:${n}:${platform}`);
    console.log(ok ? `G5 round trip OK in ${Date.now() - start} ms (ping:${n}); ${hellos} hello(s) from ${platform} seen` : `G5 round trip FAILED: no pong:${n}:${platform} within 30 s; ${hellos} hello(s) seen`);
    break;
  }
  default:
    throw new Error(`unknown command ${cmd}`);
}
await sleep(mode === "online" ? 2500 : 300); // give sync time to push local changes
process.exit(0);
