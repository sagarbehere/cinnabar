// [UI-68] R-468: answers to questions asked one after another, where only the latest question's answer counts: an answer to
// an older one, arriving late, is dropped (a counter, §3).

/** Asks `ask`, and gives its answer to `take` only if no later question was asked meanwhile. */
export function latestAnswer<T>() {
  let asked = 0;
  return async (ask: () => Promise<T>, take: (answer: T) => void): Promise<void> => {
    const mine = ++asked;
    const answer = await ask();
    if (mine === asked) take(answer);
  };
}
