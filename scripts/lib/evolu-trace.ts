// [UI-113] ADR 224's amendment of 2026-11-23: the iOS build's measure of Evolu's database queue, inserted into Evolu's
// files as that build bundles them (the page's bundle and the workers'), never into `node_modules` and never in another build.
// Each insertion goes at a line of Evolu's that must occur exactly once in its file: the build fails, and the test before it,
// if an upgrade of Evolu moves one, so the measure never goes missing silently. What is logged is read by storage's
// `request-trace.ts`, under its names. It goes with *Diagnostics* at the launch (ADR 224 decision 1).
import type { Plugin } from 'vite';
import { TRACE_NAMES } from '../../packages/storage/src/evolu/request-trace';

/** One insertion: the line of Evolu's it goes at, and the text that replaces that line. */
interface Insertion {
  at: string;
  with: string;
}

/** The global the database worker's file operations are counted on, shared by the code inserted in its modules. */
const FILES = 'globalThis[Symbol.for("cinnabar.fileTrace")]';

/**
 * The database worker's file operations, counted from its start: each sync access handle's read, write, flush, truncate,
 * getSize and close timed, the count, total and slowest kept until a request ends and takes them; the file pool's retries
 * of its opening kept until then too.
 */
const FILE_COUNTER = `
{
  let ops = { n: 0, ms: 0, slowest: null };
  let retries = [];
  ${FILES} = {
    reset: () => void (ops = { n: 0, ms: 0, slowest: null }),
    retry: (delayMs) => void retries.push(delayMs),
    take: () => {
      const taken = { fileOps: ops.n, fileMs: Math.round(ops.ms), slowest: ops.slowest, retries };
      ops = { n: 0, ms: 0, slowest: null };
      retries = [];
      return taken;
    },
  };
  const handle = globalThis.FileSystemSyncAccessHandle?.prototype;
  for (const op of ["read", "write", "flush", "truncate", "getSize", "close"]) {
    const original = handle?.[op];
    if (typeof original !== "function") continue;
    handle[op] = function (...args) {
      const started = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        const ms = performance.now() - started;
        ops.n++;
        ops.ms += ms;
        if (!ops.slowest || ms > ops.slowest.ms) ops.slowest = { op, ms: Math.round(ms) };
      }
    };
  }
}
`;

/** The insertions, by the end of each file's path in `node_modules`. */
export const EVOLU_TRACE: Record<string, Insertion[]> = {
  // The coordinating worker's queue: when each request was queued, sent to the database worker, and answered.
  '@evolu/common/dist/src/local-first/Shared.js': [
    {
      at: '            queue.push(entry);',
      with: '            entry.cinnabarQueuedAt ??= Date.now();\n            queue.push(entry);',
    },
    {
      at: '            dbWorker.activeDispatch = { entry, attemptId };',
      with: `            dbWorker.activeDispatch = { entry, attemptId };
            console.debug("${TRACE_NAMES.sent}", { attempt: attemptId, kind: entry.type === "Read" || entry.type === "Write" ? entry.type + "/" + entry.request?.message?.type : entry.type, queuedAt: entry.cinnabarQueuedAt, sentAt: Date.now() });`,
    },
    {
      at: '                        const head = queue.shift();',
      with: `                        console.debug("${TRACE_NAMES.answered}", { attempt: message.attemptId, answeredAt: Date.now() });
                        const head = queue.shift();`,
    },
  ],
  // The database worker: when it started and ended each request, and the file operations it made meanwhile.
  '@evolu/common/dist/src/local-first/Db.js': [
    {
      at: '                        const postQueuedResponse = (response) => {',
      with: `                        const cinnabarStartedAt = Date.now();
                        ${FILES}?.reset();
                        const postQueuedResponse = (response) => {
                            deps.console.debug("${TRACE_NAMES.ran}", { attempt: attemptId, startedAt: cinnabarStartedAt, endedAt: Date.now(), ...${FILES}?.take() });`,
    },
  ],
  '@evolu/web/dist/src/local-first/Db.worker.js': [
    { at: 'installPolyfills();', with: `installPolyfills();\n${FILE_COUNTER}` },
  ],
  // The file pool's retries of its opening, each with its delay.
  '@evolu/sqlite-wasm/dist/src/SahPool.js': [
    {
      at: '            await run.ok(sleep(retryDelay));',
      with: `            ${FILES}?.retry(retryDelay);\n            await run.ok(sleep(retryDelay));`,
    },
  ],
};

/** The file's insertions, by its module id (a path, perhaps with a query); none for any other module. */
export function insertionsFor(id: string): Insertion[] | undefined {
  const path = id.split('?')[0]!.replaceAll('\\', '/');
  const file = Object.keys(EVOLU_TRACE).find((end) => path.endsWith(`/node_modules/${end}`));
  return file === undefined ? undefined : EVOLU_TRACE[file];
}

/** The file with its insertions made; throws naming the line when one doesn't occur exactly once. */
export function insertTrace(code: string, insertions: readonly Insertion[], file: string): string {
  let out = code;
  for (const i of insertions) {
    const count = out.split(i.at).length - 1;
    if (count !== 1) throw new Error(`evolu-trace: ${file} has ${count} of the line it measures at: ${i.at.trim()}`);
    out = out.replace(i.at, () => i.with);
  }
  return out;
}

/** The plugin: the insertions made as the build bundles Evolu's files. Only the iOS build adds it (`vite.config.ts`). */
export const evoluTrace = (): Plugin => ({
  name: 'evolu-trace',
  apply: 'build',
  transform(code, id) {
    const insertions = insertionsFor(id);
    return insertions ? { code: insertTrace(code, insertions, id), map: null } : null;
  },
});
