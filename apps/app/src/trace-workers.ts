// [UI-113] ADR 224's amendment and its decision 3: the trace's test workers, beside Evolu's, each timed by a message and a
// timer as the page is shown again: one made for each trace, one made at the start (as old as Evolu's workers), two made
// at the start joined by a port passed between them, and the database worker's parts, each a worker made at the start and
// written to as the page is hidden (storage's three, and Evolu's route rebuilt by two echo workers).
import type { DatabasePart, TraceHop } from '@cinnabar/core';
import { PART_WRITE_BYTES, type PartReply, type TraceAnswer } from '@cinnabar/storage/evolu/trace-parts';
import type { StoredPart } from '@cinnabar/storage/adapter';
import { tracePartWorker } from '@cinnabar/storage/evolu/web';

const echoScript = () => new Worker(new URL('./echo-worker.ts', import.meta.url), { type: 'module' });
type Answered = (e: MessageEvent<TraceAnswer>) => void;

/** A worker that only answers (`echo-worker.ts`), with a port given to it. */
function echoWorker(answered: Answered) {
  const worker = echoScript();
  const channel = new MessageChannel();
  worker.postMessage({ port: channel.port2 }, [channel.port2]);
  worker.onmessage = answered;
  channel.port1.onmessage = answered;
  return { worker, port: channel.port1 };
}
type Echo = { worker: Worker; port?: MessagePort };

/** Why a part couldn't be set up, or a write failed, as its worker answers. */
export type PartFailed = (part: DatabasePart, step: 'setup' | 'write', reason: string) => void;

/**
 * Decision 3: the database worker's parts, each a worker made at the start: storage's three (SQLite over its own files,
 * the files alone, SQLite in memory), and two echo workers joined by a port the first makes and the page passes on, as
 * Evolu's coordinator makes its database worker's.
 */
function partWorkers(answered: Answered, failed: PartFailed) {
  const stored = (part: StoredPart): Echo => {
    const worker = tracePartWorker(part);
    worker.onmessage = (e: MessageEvent<PartReply>) =>
      'failed' in e.data ? failed(part, e.data.failed, e.data.reason) : answered(e as MessageEvent<TraceAnswer>);
    return { worker };
  };
  const passed = (): Echo => {
    const [front, back] = [echoScript(), echoScript()];
    front.onmessage = (e: MessageEvent<TraceAnswer | { link: MessagePort }>) => {
      if ('link' in e.data) back.postMessage({ pairOf: e.data.link }, [e.data.link]);
      else answered(e as MessageEvent<TraceAnswer>);
    };
    front.postMessage({ makeLink: true });
    return { worker: front };
  };
  return {
    sqliteFile: () => stored('sqliteFile'),
    filePool: () => stored('filePool'),
    sqliteMemory: () => stored('sqliteMemory'),
    passedPort: passed,
  };
}

/**
 * The asks of the trace's workers, each answered by its id. A worker that can't be made (`made`) fails its first hop,
 * reported once, and never answers after (`broken`); nothing else is sent to it (`isUnmade`); never the app's failure.
 */
function asks() {
  let next = 0;
  const waiting = new Map<number, (had: number) => void>();
  const unmade = new Set<() => Echo>();
  const broken = new Set<() => Echo>();
  return {
    answered: ((e) => {
      waiting.get(e.data.id)?.(e.data.had);
      waiting.delete(e.data.id);
    }) satisfies Answered,
    made: (make: () => Echo): (() => Echo) => {
      try {
        const echo = make();
        return () => echo;
      } catch (e) {
        const failed = () => {
          throw e;
        };
        unmade.add(failed);
        return failed;
      }
    },
    isUnmade: (target: () => Echo) => unmade.has(target),
    ask:
      <E extends Echo>(target: () => E, post: (e: E, m: unknown) => void, m: Record<string, unknown> = {}) =>
      () =>
        new Promise<number | undefined>((resolve) => {
          if (broken.has(target)) return; // counted as never answered
          const id = ++next;
          try {
            post(target(), { ...m, id });
          } catch (e) {
            broken.add(target);
            throw e; // the hop's failure, reported once
          }
          waiting.set(id, resolve);
        }),
  };
}

export type EchoHop = Exclude<TraceHop, 'database' | 'pageTimer' | 'pagePort'>;

/**
 * The test workers' hops: one made for each trace (its message, a port given to it, its timer); one made at the start (its
 * message, its timer); two made at the start, the first asking the second through a port passed between them; and the
 * database worker's parts, each its message and its timer, written to by `written` as the page is hidden.
 */
export function echoHops(failed: PartFailed): {
  hops: Record<EchoHop, () => Promise<number | undefined>>;
  renew: () => void;
  written: () => void;
} {
  const { answered, made, isUnmade, ask } = asks();
  const aged = made(() => echoWorker(answered));
  const paired = made(() => {
    const first = echoWorker(answered);
    const second = echoScript();
    const link = new MessageChannel();
    first.worker.postMessage({ pair: link.port1 }, [link.port1]);
    second.postMessage({ pairOf: link.port2 }, [link.port2]);
    return first;
  });
  const making = partWorkers(answered, failed);
  const [sqliteFile, filePool, sqliteMemory, passedPort] = [
    made(making.sqliteFile),
    made(making.filePool),
    made(making.sqliteMemory),
    made(making.passedPort),
  ];
  let fresh: ReturnType<typeof echoWorker> | null = null;
  const freshOne = () => (fresh ??= echoWorker(answered));
  const message = (e: Echo, m: unknown) => e.worker.postMessage(m);
  const [timer, pair] = [{ timer: true }, { via: 'pair' }];
  return {
    hops: {
      worker: ask(freshOne, message),
      workerPort: ask(freshOne, (e, m) => e.port.postMessage(m)),
      workerTimer: ask(freshOne, message, timer),
      agedWorker: ask(aged, message),
      agedWorkerTimer: ask(aged, message, timer),
      pairPort: ask(paired, message, pair),
      sqliteFile: ask(sqliteFile, message),
      sqliteFileTimer: ask(sqliteFile, message, timer),
      filePool: ask(filePool, message),
      filePoolTimer: ask(filePool, message, timer),
      sqliteMemory: ask(sqliteMemory, message),
      sqliteMemoryTimer: ask(sqliteMemory, message, timer),
      passedPort: ask(passedPort, message, pair),
      passedPortTimer: ask(passedPort, message, { ...pair, ...timer }),
    },
    renew: () => {
      fresh?.worker.terminate();
      fresh = null;
    },
    written: () => {
      for (const part of [sqliteFile, filePool, sqliteMemory])
        if (!isUnmade(part)) part().worker.postMessage({ written: true });
      if (!isUnmade(passedPort)) passedPort().worker.postMessage({ written: new Uint8Array(PART_WRITE_BYTES) });
    },
  };
}
