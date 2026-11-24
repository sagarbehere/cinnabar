// [UI-113] ADR 224's amendment, decision 3: a worker that rebuilds one part of Evolu's database worker, made at the start
// as that worker is, so the trace can tell which part stalls with it after an unlock: SQLite (Evolu's build, loaded as its
// database worker loads it) over a file pool of its own, the file pool alone (files held open through sync access handles,
// as the pool holds them, no SQLite), or SQLite in memory. Each writes a page at each hide (`trace-parts.ts`).
import { createRandomBytes, type Result } from '@evolu/common';
import {
  createSqliteDatabase,
  OpfsName,
  type OpfsRoot,
  openSahPool,
  type SqliteDatabase,
  SqliteVfsPath,
  type SqliteWasm,
} from '@evolu/sqlite-wasm';
import { createRun, createWorkerDeps, loadSqliteWasm } from '@evolu/web';
import type { StoredPart } from '../adapter';
import { type PartMessage, partWorker, type PartStore } from './trace-parts';

const run = createRun({ ...createWorkerDeps(), randomBytes: createRandomBytes() });

// The package is typed with the DOM's library, which leaves out the sync access handle (a dedicated worker's alone); this
// file runs in such a worker, where `navigator.storage` is the root Evolu's pool types describe, as its database worker passes it.
const opfsRoot = navigator.storage as unknown as OpfsRoot;

/**
 * The parts' directories in the origin's private file system, named without Evolu's leading dot (`.<name>`), so the
 * cleared-storage check (`hasDatabaseFiles`) never takes them for a database.
 */
const SQLITE_DIRECTORY = 'cinnabar-trace-sqlite';
const FILES_DIRECTORY = 'cinnabar-trace-files';
/** As many files as SQLite's pool holds open by default. */
const POOL_FILES = 6;

/** A result's value; its error thrown, to be answered as the part's failure. */
function value<T, E>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  const type = typeof r.error === 'object' && r.error && 'type' in r.error ? String(r.error.type) : String(r.error);
  throw new Error(type, { cause: r.error });
}

const loadSqlite = async (): Promise<SqliteWasm> => value(await run(loadSqliteWasm));

/** A table of one row, its page written again at each hide. */
function overSqlite(db: SqliteDatabase): PartStore {
  value(db.exec('create table if not exists part (id integer primary key, bytes blob)'));
  return { write: (bytes) => void value(db.run('insert or replace into part values (1, ?)', [bytes])) };
}

async function heldFiles(): Promise<PartStore> {
  const root = await opfsRoot.getDirectory();
  const directory = await root.getDirectoryHandle(FILES_DIRECTORY, { create: true });
  const handles = await Promise.all(
    Array.from({ length: POOL_FILES }, async (_, i) =>
      (await directory.getFileHandle(`file-${i}`, { create: true })).createSyncAccessHandle(),
    ),
  );
  let next = 0;
  return {
    write: (bytes) => {
      const handle = handles[next++ % handles.length]!;
      handle.write(bytes, { at: 0 });
      handle.flush();
    },
  };
}

async function open(part: StoredPart): Promise<PartStore> {
  if (part === 'filePool') return heldFiles();
  const sqliteWasm = await loadSqlite();
  const database = createSqliteDatabase({ sqliteWasm });
  if (part === 'sqliteMemory') return overSqlite(value(database({ type: 'Memory' })));
  const pool = value(
    await run(openSahPool({ directory: [OpfsName.orThrow(SQLITE_DIRECTORY)] }), {
      ...run.deps,
      sqliteWasm,
      opfsRoot,
    }),
  );
  return overSqlite(value(database({ type: 'File', vfs: pool, path: SqliteVfsPath.orThrow('/part.db') })));
}

// arch-exception(clock-now): a probe of WebKit's hops; its instant must be the raw wall clock the page reads, in a worker
const wallClock = () => Date.now();

const handle = partWorker({ open, now: wallClock, reply: (r) => self.postMessage(r) });
self.onmessage = (e: MessageEvent<PartMessage>) => handle(e.data);
