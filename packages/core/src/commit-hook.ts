// ADR 250 decisions 14 and 15 (Amendment 2 item 2): what a step's commit may carry beyond its own writes. The agent's
// runner adds its undo list's row, the ceiling's count and the retry answer to the step's commit, built from the change
// set, or refuses the step (the version gate's values, the ceiling) before anything is written.
import type { LocalMutation } from '@cinnabar/storage/adapter';

/** `T` with every member, at every depth, readonly: what a hook reads but can't change. */
export type DeepReadonly<T> = T extends readonly (infer U)[]
  ? readonly DeepReadonly<U>[]
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

/**
 * Given what a step is about to commit, the local rows to commit with it in the same transaction ([SYNC-02]); or a
 * throw, which refuses the step: nothing of it is written and the error is the caller's. It runs once the step's writes
 * are final (after the completions' and decisions' writers), and only local rows can join them, so it can't add a synced
 * write past `Tx`'s rules. What it reads is the commit's own data, kept from change by its readonly type alone. It
 * never waits on a person: holding the queue would widen the gap between the step's reads and its commit (a ceiling's
 * "allow once" is a refusal, then a fresh step).
 */
export type CommitWith<S> = (seen: DeepReadonly<S>) => Promise<readonly LocalMutation[]> | readonly LocalMutation[];
