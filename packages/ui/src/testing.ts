// Test support for ui's tests and stories (not exported from index.ts; test code, ADR 123).
import { dayStartIn } from '@cinnabar/core';
import type { CompileContext } from '@cinnabar/filter';
import { FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';

/** A view editor's compile context: Priority (P1–P3) and Estimate, on the fixture's day, in UTC (R-100: one for the tests and the story). */
export const EDITOR_CONTEXT: CompileContext = {
  properties: [
    { id: 'p', key: 'priority', type: 'select', options: ['P1', 'P2', 'P3'].map((l) => ({ id: fixtureOptionId(l), label: l })) },
    { id: 'e', key: 'estimate', type: 'duration' },
  ],
  today: FIXTURE_TODAY,
  weekStart: 1,
  dayStart: (d) => dayStartIn(d, 'UTC'),
};
