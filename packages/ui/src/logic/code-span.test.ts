import { keyTakeoverText } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { codeSpan } from './code-span';

describe('codeSpan', () => {
  it('[PROP-08] [PROP-24] the first backtick pair is code; the view names after it stay as typed, backticks and braces too', () => {
    expect(codeSpan('These views use `energy` in raw SQL and may need checking: Calm `ones`, {keys:Enter}.')).toEqual({
      before: 'These views use ',
      code: 'energy',
      after: ' in raw SQL and may need checking: Calm `ones`, {keys:Enter}.',
    });
  });

  it('[PROP-24] on core’s own sentence: the key is code, view names with a backtick or braces stay as typed', () => {
    expect(codeSpan(keyTakeoverText('estimate', ['Calm `ones`', '{keys:Enter}']))).toEqual({
      before: '2 views use ',
      code: 'estimate',
      after: ' and will start using this property: Calm `ones`, {keys:Enter}.',
    });
  });

  it('[PROP-08] a sentence with no closed pair is all plain text', () => {
    expect(codeSpan('No code here.')).toEqual({ before: 'No code here.', code: null, after: '' });
    expect(codeSpan('One ` alone.')).toEqual({ before: 'One ` alone.', code: null, after: '' });
  });
});
