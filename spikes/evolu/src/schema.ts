// Spike schema: a cut-down task table plus both custom-property layouts for G6.
import * as Evolu from "@evolu/common";

export const TaskId = Evolu.id("Task");
export type TaskId = typeof TaskId.Output;
export const TaskPropId = Evolu.id("TaskProp");

export const Schema = {
  task: {
    id: TaskId,
    parentId: Evolu.nullOr(TaskId),
    orderKey: Evolu.String,
    title: Evolu.NonEmptyTrimmedString1000,
    status: Evolu.String, // open | done | cancelled
    doDate: Evolu.nullOr(Evolu.String), // YYYY-MM-DD
    // G6 option A: all custom properties in one JSON column.
    props: Evolu.nullOr(Evolu.String),
  },
  // G6 option B: one row per (task, property key).
  taskProp: {
    id: TaskPropId,
    taskId: TaskId,
    key: Evolu.String,
    value: Evolu.nullOr(Evolu.String), // JSON-encoded value
  },
};

export const APP_NAME = Evolu.AppName.orThrow("todos");
export const createQuery = Evolu.createQueryBuilder(Schema);
