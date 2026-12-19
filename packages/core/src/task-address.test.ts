// [UI-124] A task's address (ADR 250 decision 18): the app's and the web app's forms, written and read back.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addressedTask, taskAddress, taskAddressPattern, TASK_PATHS, TASK_SCHEME } from './task-address';

describe('[UI-124] a task’s address', () => {
  it('[UI-124] the app’s form, and the web app’s at an origin', () => {
    expect(taskAddress('a1b2')).toBe('cinnabar://task/a1b2');
    expect(taskAddress('a1b2', 'https://tasks.example.com')).toBe('https://tasks.example.com/task/a1b2');
    expect(TASK_SCHEME).toBe('cinnabar');
    expect(TASK_PATHS).toBe('/task/*');
  });

  it('[AGENT-49] [UI-124] its form shown with `<id>` in the id’s place, either form', () => {
    expect(taskAddressPattern('https://tasks.example.com')).toBe('https://tasks.example.com/task/<id>');
    expect(taskAddressPattern()).toBe('cinnabar://task/<id>');
  });

  it('[UI-124] read back from either form: the scheme and its path in any case, a trailing slash, a query or a fragment ignored', () => {
    for (const url of [
      'cinnabar://task/a1b2',
      'CINNABAR://Task/a1b2',
      'cinnabar://task/a1b2/',
      'cinnabar://task/a1b2?from=notes',
      'cinnabar://task/a1b2#details',
      ' cinnabar://task/a1b2 ',
      'https://tasks.example.com/task/a1b2',
      'http://localhost:1420/task/a1b2/',
      'https://tasks.example.com/task/a1b2?utm=x#y',
    ])
      expect(addressedTask(url), url).toBe('a1b2');
  });

  it('[UI-124] anything else names no task: another scheme or path, no id, more segments, an id that doesn’t decode or is too long', () => {
    for (const url of [
      '',
      'cinnabar://',
      'cinnabar://task/',
      'cinnabar://task//',
      'cinnabar://view/a1b2',
      'cinnabar://task/a1b2/subtasks',
      'cinnabar:task/a1b2',
      'other://task/a1b2',
      'file:///task/a1b2',
      'https://tasks.example.com/',
      'https://tasks.example.com/tasks/a1b2',
      'https://tasks.example.com/app/task/a1b2',
      'cinnabar://task/%',
      'cinnabar://task/%E0%A4%A',
      `cinnabar://task/${'x'.repeat(65)}`,
    ])
      expect(addressedTask(url), url).toBeNull();
    expect(addressedTask(`cinnabar://task/${'x'.repeat(64)}`)).toBe('x'.repeat(64));
  });

  it('[UI-124] any id reads back whole from its address, in either form (encoded where it has to be)', () => {
    const origin = fc.webAuthority().map((a) => `https://${a}`);
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 64, unit: 'grapheme' }), fc.option(origin), (id, o) => {
        fc.pre(id.length <= 64);
        expect(addressedTask(taskAddress(id, o ?? undefined))).toBe(id);
      }),
    );
    expect(taskAddress('a/b c', 'https://x.example')).toBe('https://x.example/task/a%2Fb%20c');
  });
});
