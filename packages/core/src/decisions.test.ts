// ADR 216 as amended: the one rule of what a decision about a task writes, case by case.
import type { Change } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { decisionChanges, requiredOf, withDecisions, type Held } from './decisions';
import { blankTaskRow } from './drop-rules';
import { builtinViewId } from './ids';
import { createTestCore } from './testing';
import { getView, seedNewAccount } from './views';

const held = (o: Partial<Held> = {}): Held => ({ inbox: false, someday: false, dated: false, ...o });
const DATE: Change = { field: 'do_date', action: 'set', value: FIXTURE_TODAY };
const TAG: Change = { field: 'tags', action: 'add', value: 'home' };
const SOMEDAY: Change = { field: 'someday', action: 'set', value: true };
const OUT_OF_INBOX: Change = { field: 'inbox', action: 'set', value: false };
const OUT_OF_SOMEDAY: Change = { field: 'someday', action: 'set', value: false };
const NO_DATE: Change = { field: 'do_date', action: 'clear' };

describe('what a decision writes (ADR 216)', () => {
  it.each([['a do date', DATE], ['a tag', TAG], ['Someday', SOMEDAY]] as const)('[DATA-63] %s takes a task in the Inbox out of it', (_, change) => {
    expect(decisionChanges(held({ inbox: true }), [change])).toEqual([OUT_OF_INBOX]);
    expect(decisionChanges(held(), [change])).toEqual([]); // not in the Inbox: nothing
  });

  it('[DATA-63] what decides nothing: a date or a tag removed, a due date, Someday off, the Inbox set', () => {
    const none: Change[] = [{ field: 'do_date', action: 'clear' }, { field: 'tags', action: 'remove', value: 'home' }, { field: 'due_date', action: 'set', value: FIXTURE_TODAY }, OUT_OF_SOMEDAY, OUT_OF_INBOX];
    for (const c of none) expect(decisionChanges(held({ inbox: true, someday: true, dated: true }), [c]), c.field).toEqual([]);
  });

  it('[DROP-05] [DATA-63] a move onto a view decides, though it changes nothing else', () => {
    expect(decisionChanges(held({ inbox: true }), [], { moved: true })).toEqual([OUT_OF_INBOX]);
  });

  it('[DATA-63] an Inbox asked for in the same action stays (ADR 216’s amendment, point 1)', () => {
    expect(decisionChanges(held({ inbox: true }), [DATE, TAG], { moved: true, asked: ['inbox'] })).toEqual([]);
  });

  it('[DATA-64] a do date alone takes Someday away; Someday alone the do date', () => {
    expect(decisionChanges(held({ someday: true }), [DATE])).toEqual([OUT_OF_SOMEDAY]);
    expect(decisionChanges(held({ dated: true }), [SOMEDAY])).toEqual([NO_DATE]);
    expect(decisionChanges(held({ someday: true, dated: true }), [DATE, SOMEDAY])).toEqual([]); // both asked for: both kept
    expect(decisionChanges(held({ someday: true }), [DATE], { asked: ['someday'] })).toEqual([]); // a view requiring Someday
    expect(decisionChanges(held({ dated: true }), [SOMEDAY], { asked: ['do_date'] })).toEqual([]);
  });

  it('[DATA-63] a default yields to the decision: All tasks’ inbox → yes on a new task with a date', () => {
    const rules: Change[] = [{ field: 'inbox', action: 'set', value: true }];
    expect(withDecisions([...rules, DATE], decisionChanges(held({ inbox: true }), [...rules, DATE]))).toEqual([DATE, OUT_OF_INBOX]);
  });

  it('[DATA-63] a view’s filter asks for what it requires: the Inbox, a view requiring it, one requiring Someday and a date; not All tasks', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const schema = await t.schema();
    const required = async (key: string) => requiredOf(schema, (await getView(t.ctx, builtinViewId(t.ctx, key))).filter, blankTaskRow(t.ctx));
    expect(await required('inbox')).toEqual(['inbox']);
    expect(await required('all')).toEqual([]);
    expect(await required('anytime')).toEqual([]);
    expect(await required('someday')).toEqual(['someday']);
    expect(await required('today')).toEqual([]); // an `any`: nothing can be inferred ([INV-14])
  });
});
