import { describe, expect, it } from 'vitest';
import { isCode, isDocs, isTestFile } from './paths';

describe('path kinds (ADR 046)', () => {
  it('product code: packages, apps, tokens, the app page and the Tauri shell', () => {
    for (const p of ['packages/core/src/tasks.ts', 'packages/ui/src/components/Toast.vue', 'packages/ui/tokens.css', 'apps/app/src/store.ts', 'apps/app/index.html', 'apps/app/src-tauri/tauri.conf.json', 'apps/app/src-tauri/src/main.rs']) {
      expect(isCode(p), p).toBe(true);
    }
  });

  it('not product code: tests, stories, scripts, docs, generated build output', () => {
    for (const p of ['packages/core/src/tasks.test.ts', 'packages/ui/src/stories/Toast.story.vue', 'scripts/verify-fast.ts', 'tests/e2e/inbox.spec.ts', 'docs/spec/ui.md', 'apps/app/src-tauri/target/debug/x']) {
      expect(isCode(p), p).toBe(false);
    }
    expect(isTestFile('tests/fixtures/dataset.ts')).toBe(true);
    expect(isDocs('docs/adr/046-x.md')).toBe(true);
  });
});
