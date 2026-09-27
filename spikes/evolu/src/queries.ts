// Shared by the Node spike (g2.ts) and the Vue app: the G2 tree query.
import * as Evolu from "@evolu/common";
import { kyselySql } from "@evolu/common";
import { createQuery } from "./schema.ts";

export const treeQuery = (rawWhere: string) =>
  createQuery((db) =>
  db
    .withRecursive("tree(id, rootId, depth, path)", (qb) =>
      qb
        .selectFrom("task")
        .select([
          "id",
          kyselySql<string>`id`.as("rootId"),
          kyselySql<number>`0`.as("depth"),
          kyselySql<string>`'/' || id`.as("path"),
        ])
        .where("parentId", "is", null)
        .where("isDeleted", "is not", Evolu.sqliteTrue)
        .unionAll(
          qb
            .selectFrom("task as c")
            .innerJoin("tree as p", "p.id", "c.parentId")
            .select([
              "c.id",
              "p.rootId",
              kyselySql<number>`p.depth + 1`.as("depth"),
              kyselySql<string>`p.path || '/' || c.id`.as("path"),
            ])
            // Cycle guard: stop if the child is already on the path, and cap depth.
            .where(kyselySql<boolean>`instr(p.path, c.id) = 0 AND p.depth < 64`)
            .where("c.isDeleted", "is not", Evolu.sqliteTrue),
        ),
    )
    .selectFrom("tree")
    .innerJoin("task", "task.id", "tree.id")
    .select(["task.id", "task.title", "task.doDate", "tree.depth", "tree.rootId"])
    .where(kyselySql<boolean>`(${kyselySql.raw(rawWhere)})`)
    .where("task.status", "=", "open")
    .orderBy("tree.path"),
);

