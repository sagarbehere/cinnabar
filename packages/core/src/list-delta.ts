// [AGENT-16] A change to a list (a task's tags, a multi-select's options) as a delta: what to add and what to remove,
// never a whole list, which would undo a change another device made meanwhile (§4 rule 2). Its shape, its check and the
// words of its refusal, which the operations (`listDelta`) and the agent's tool schemas both use.
/** [AGENT-16] A change to a list as a delta: what to add and what to remove, applied together (§4 rule 2). */
export interface ListDelta {
  add?: readonly string[] | undefined;
  remove?: readonly string[] | undefined;
}

/** [AGENT-16] Why a whole list is refused, naming the delta form. */
export const wholeListText = (what: string): string =>
  `Change ${what} with { add, remove }: a whole list would undo a change another device made meanwhile.`;
