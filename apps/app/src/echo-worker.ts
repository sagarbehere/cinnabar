// [UI-113] ADR 224 decision 1: a worker that only answers, so the trace times WebKit's hops apart from Evolu's: a message
// to it, one through a port given to it, and one answered after a `setTimeout(0)` of its own; each answer says when it
// had the message, by the wall clock the page also reads. ADR 224's amendment: two such workers can be joined by a port
// passed between them, the first asking the second through it (Evolu's route from its coordinator to its database worker),
// the answer saying when the second had it.
interface Ask {
  id: number;
  timer?: boolean;
  /** Asked of the second worker through the port between them, and answered when it answers. */
  via?: 'pair';
}
type Setup = { port: MessagePort } | { pair: MessagePort } | { pairOf: MessagePort };

// arch-exception(clock-now): a probe of WebKit's hops; its instant must be the raw wall clock the page reads, in a worker
const wallClock = () => Date.now();

const answer = (reply: (m: unknown) => void, ask: Ask) => {
  const had = wallClock();
  if (ask.timer) setTimeout(() => reply({ id: ask.id, had }), 0);
  else reply({ id: ask.id, had });
};

/** The port to the second worker, and the asks waiting for its answer. */
let pair: MessagePort | null = null;
const throughPair = new Map<number, (answer: unknown) => void>();

self.onmessage = (e: MessageEvent<Ask | Setup>) => {
  const m = e.data;
  if ('port' in m) {
    m.port.onmessage = (a: MessageEvent<Ask>) => answer((r) => m.port.postMessage(r), a.data);
  } else if ('pair' in m) {
    pair = m.pair;
    pair.onmessage = (a: MessageEvent<{ id: number }>) => {
      throughPair.get(a.data.id)?.(a.data);
      throughPair.delete(a.data.id);
    };
  } else if ('pairOf' in m) {
    m.pairOf.onmessage = (a: MessageEvent<Ask>) => answer((r) => m.pairOf.postMessage(r), a.data);
  } else if (m.via === 'pair' && pair) {
    throughPair.set(m.id, (r) => self.postMessage(r));
    pair.postMessage({ id: m.id });
  } else answer((r) => self.postMessage(r), m);
};
