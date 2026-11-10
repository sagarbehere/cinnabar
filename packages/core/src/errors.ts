// The error a person reads: a domain rule was violated (its own file so `tx.ts` imports no context, D131).

/** A domain rule was violated; the message is meant for the user. */
export class CoreError extends Error {
  override name = 'CoreError';
}
