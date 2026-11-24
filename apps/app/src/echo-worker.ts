// [UI-113] ADR 224 decision 1: a worker that only answers, so the trace times WebKit's hops apart from Evolu's: a message
// to it, one through a port given to it, and one answered after a `setTimeout(0)` of its own; each answer says when it
// had the message, by the wall clock the page also reads. ADR 224's amendment: two such workers can be joined by a port
// passed between them, the first asking the second through it (Evolu's route from its coordinator to its database worker),
// the answer saying when the second had it; the port made by the page, or, as Evolu's coordinator makes it, by the first
// worker (`makeLink`, decision 3), which then passes on the hide's write too.
import { answerAsk, type TraceAsk } from '@cinnabar/storage/evolu/trace-parts';

interface Ask extends TraceAsk {
  /** Asked of the second worker through the port between them, and answered when it answers. */
  via?: 'pair';
}
type Setup =
  | { port: MessagePort }
  | { pair: MessagePort }
  | { pairOf: MessagePort }
  /** Make the port to the second worker here, and send its other end to the page, to pass on (`{ link }`). */
  | { makeLink: true }
  /** The hide's write, passed on to the second worker, which only receives it. */
  | { written: Uint8Array };

// arch-exception(clock-now): a probe of WebKit's hops; its instant must be the raw wall clock the page reads, in a worker
const wallClock = () => Date.now();

/** The port to the second worker, and the asks waiting for its answer. */
let pair: MessagePort | null = null;
const throughPair = new Map<number, (answer: unknown) => void>();

const usePair = (port: MessagePort) => {
  pair = port;
  pair.onmessage = (a: MessageEvent<{ id: number }>) => {
    throughPair.get(a.data.id)?.(a.data);
    throughPair.delete(a.data.id);
  };
};
/** As the second worker: answers what comes through the port, and only receives a write. */
const answerOn = (port: MessagePort) => {
  port.onmessage = (a: MessageEvent<Ask | { written: Uint8Array }>) => {
    if (!('written' in a.data)) answerAsk((r) => port.postMessage(r), a.data, wallClock);
  };
};

self.onmessage = (e: MessageEvent<Ask | Setup>) => {
  const m = e.data;
  if ('port' in m) answerOn(m.port);
  else if ('pair' in m) usePair(m.pair);
  else if ('pairOf' in m) answerOn(m.pairOf);
  else if ('makeLink' in m) {
    const link = new MessageChannel();
    usePair(link.port1);
    self.postMessage({ link: link.port2 }, { transfer: [link.port2] });
  } else if ('written' in m) pair?.postMessage(m);
  else if (m.via === 'pair' && pair) {
    throughPair.set(m.id, (r) => self.postMessage(r));
    pair.postMessage({ id: m.id, timer: m.timer });
  } else answerAsk((r) => self.postMessage(r), m, wallClock);
};
