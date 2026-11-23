// [UI-113] ADR 224 decision 1: a worker that only answers, so the trace times WebKit's hops apart from Evolu's: a message
// to it, one through a port given to it, and one answered after a `setTimeout(0)` of its own; each answer says when it
// had the message, by the wall clock the page also reads.
interface Ask {
  id: number;
  timer?: boolean;
}

const answer = (reply: (m: unknown) => void, ask: Ask) => {
  // arch-exception(clock-now): a probe of WebKit's hops; its instant must be the raw wall clock the page reads, in a worker
  const had = Date.now();
  if (ask.timer) setTimeout(() => reply({ id: ask.id, had }), 0);
  else reply({ id: ask.id, had });
};

self.onmessage = (e: MessageEvent<Ask | { port: MessagePort }>) => {
  if ('port' in e.data) {
    const { port } = e.data;
    port.onmessage = (m: MessageEvent<Ask>) => answer((r) => port.postMessage(r), m.data);
    return;
  }
  answer((r) => self.postMessage(r), e.data);
};
