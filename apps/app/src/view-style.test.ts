import { describe, expect, it } from 'vitest';
import { BUILTIN_VIEWS } from '@cinnabar/core';
import { BUILTIN_STYLE } from './view-style';

describe('a view’s look', () => {
  it('[VIEW-01] each built-in view has a style', () => {
    for (const seed of BUILTIN_VIEWS) expect(BUILTIN_STYLE[seed.key]).toBeDefined();
  });
});
