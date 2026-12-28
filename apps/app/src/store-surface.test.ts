// The store's surface offers the app only what the app reads: a member no product file reads goes under `testing`, so a
// new component can't bind a test's path by mistake, as a row's unguarded `select` would go round the click guard ([CMD-33]).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeOf } from '../../../scripts/lib/comments';
import { isTestCode, REPO_ROOT } from '../../../scripts/lib/paths';
import { inboxWith } from './state/testing';

/** Whether `code` binds `s` to the store, as App.vue and list-drag.ts do: elsewhere an `s` is some other value. */
const storeAsS = (code: string): boolean => /\bs: AppStore\b|\bconst s = store(?:\(\)|\.value)/.test(code);

/** Whether `code` reads the store's member `key`, in every form the app reaches its store by (`store-testing-in-product`'s). */
const readsMember = (code: string, key: string): boolean =>
  new RegExp(String.raw`\b(?:store${storeAsS(code) ? '|s' : ''})(?:\(\))?[!?]?(?:\.value)?[!?]?\.${key}\b`).test(code);

/** The app's product files (no test code), comments left out, by their path from the repository's root. */
function productCode(): { file: string; code: string }[] {
  const dir = join(REPO_ROOT, 'apps/app/src');
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((f) => `apps/app/src/${f}`)
    .filter((file) => /\.(ts|vue)$/.test(file) && !isTestCode(file))
    .map((file) => ({ file, code: codeOf(file, readFileSync(join(REPO_ROOT, file), 'utf8')) }));
}

describe('the store’s surface', () => {
  it('a member is read in each form the app reaches its store by; a like name elsewhere is no read', () => {
    for (const code of [
      'store.listRows',
      'store!.listRows',
      'store.value.listRows',
      'store.value?.listRows',
      'store()?.listRows',
      'const s = store();\ns.listRows',
      'const s = store.value;\ns?.listRows',
      'function followPage(s: AppStore) {\n  s.listRows',
    ])
      expect(readsMember(code, 'listRows'), code).toBe(true);
    for (const code of [
      'd.listRows',
      'stores.listRows',
      'store.listRowsShown',
      'store.state.listRows',
      'const s = state;\ns.listRows', // an `s` that isn't the store
    ])
      expect(readsMember(code, 'listRows'), code).toBe(false);
  });

  it('[CMD-33] every member but `testing` has a reader in the app’s product code', async () => {
    const { store } = await inboxWith([]);
    const files = productCode();
    expect(files.some((f) => f.file === 'apps/app/src/AppListScreen.vue')).toBe(true); // the files are found
    const unread = Object.keys(store).filter(
      (key) => key !== 'testing' && !files.some((f) => readsMember(f.code, key)),
    );
    expect(unread).toEqual([]);
  });
});
