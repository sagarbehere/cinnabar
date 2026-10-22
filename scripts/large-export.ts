/**
 * npm run large-export -- <file>   an export of core's large dataset (10,000 tasks, up to 8 levels deep, with its properties
 * and the built-in views), to import into a device's account that holds nothing to keep and measure the app there (Q100,
 * [UI-36]'s dataset). It never touches an account; imported into one that syncs, its tasks sync everywhere.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { exportData } from '../packages/core/src/export';
import { seedLarge } from '../packages/core/src/seed';
import { createTestCore, fixedClock } from '../packages/core/src/testing';
import { seedNewAccount } from '../packages/core/src/views';

const out = process.argv[2];
if (!out) throw new Error('npm run large-export -- <file>: name the file to write');
const { ctx, storage } = createTestCore({ device: 'large-export', clock: fixedClock() });
const { deepest } = await seedLarge(storage);
await seedNewAccount(ctx);
const file = await exportData(ctx);
const path = resolve(process.cwd(), out); // the file the person named, where they named it
writeFileSync(path, JSON.stringify(file));
console.log(`large-export: ${(file.tables.task ?? []).length} tasks, ${deepest + 1} levels deep, written to ${path}`);
