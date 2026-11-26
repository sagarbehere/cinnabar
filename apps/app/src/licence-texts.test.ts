import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { licenceTexts } from './licence-texts';

const ROOT = join(import.meta.dirname, '../../..');

describe('the licence texts (ADR 235 decision 6)', () => {
  it('[UI-117] the AGPL, its app-store permission and the filter language’s MIT License, each the repository’s file whole', async () => {
    const texts = await licenceTexts();
    expect(texts.map((t) => t.text)).toEqual(
      ['LICENSE', 'LICENSE-APP-STORE-EXCEPTION.md', 'packages/filter/LICENSE'].map((f) =>
        readFileSync(join(ROOT, f), 'utf8'),
      ),
    );
    expect(texts[0]?.text).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
  });
});
