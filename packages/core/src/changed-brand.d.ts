// The brand of `Changed<T>` (`changed.ts`), declared here, where no build or test runner transpiles it: a class whose only
// member is a private field, which some test runners' TypeScript transforms can't parse in a `.ts` source.

/**
 * The brand. A private name makes it nominal (a plain object never has it), and a spread drops it, so a
 * changed patch with more fields spread over or under it is a plain patch again.
 */
export declare class ChangedBrand {
  // eslint-disable-next-line no-unused-private-class-members -- a brand only types read, never code
  #changed: true;
}
