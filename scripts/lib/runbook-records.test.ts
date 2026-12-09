import { describe, expect, it } from 'vitest';
import { AGENT_RELEASE, APP_RELEASE } from './release-mac';
import {
  checkedLine,
  dataCheckProblem,
  everyAppOn,
  formsCheckedThrough,
  markLine,
  markProblem,
} from './runbook-records';

describe('the data checks the person records (ADR 219 decision 10, ADR 253)', () => {
  it('decision 10: the data check is recorded for exactly this version in the runbooks', () => {
    const runbooks = [
      '## Mac releases',
      '- Mac 0.9.0: data check passed 2026-11-29, from the locally signed build',
      '- Mac 0.9.10: data check passed 2026-12-20',
    ].join('\n');
    expect(
      ['0.9.0', '0.9.10', '0.9.1', '0.9'].map((v) => dataCheckProblem(runbooks, v, APP_RELEASE, null) === null),
    ).toEqual([true, true, false, false]);
    expect(dataCheckProblem(runbooks, '0.9.1', APP_RELEASE, null)).toContain(
      'add "- Mac 0.9.1: data check passed <date>, …" under "Mac releases"',
    );
  });

  it('ADR 254: the Mac’s check names the build it checked, so files built again from a later commit need their own', () => {
    const runbooks = '- Mac 0.12.0 (build 2900): data check passed 2026-12-20, from 0.11.0';
    expect(dataCheckProblem(runbooks, '0.12.0', APP_RELEASE, 2900)).toBeNull();
    expect(dataCheckProblem(runbooks, '0.12.0', APP_RELEASE, 2905)).toContain(
      'add "- Mac 0.12.0 (build 2905): data check passed <date>, …"',
    );
  });

  it('an agent release is published only with its own data check recorded', () => {
    expect(
      dataCheckProblem('- Agent 0.1.0: data check passed 2026-12-20, the Mac', '0.1.0', AGENT_RELEASE, null),
    ).toBeNull();
    expect(dataCheckProblem('- Mac 0.1.0: data check passed', '0.1.0', AGENT_RELEASE, null)).toContain(
      'Agent releases',
    );
  });
});

describe('ADR 254 decision 2: the mark of the version every native app is on', () => {
  const line = (version: string, build: number | string) =>
    markLine(version, build, '2026-12-11, the App Store’s live');

  it('none written: no mark', () => {
    expect(everyAppOn('## Every app on\n\n(none yet)')).toBeNull();
  });

  it('the highest version, whatever the order of the lines, with its build', () => {
    const runbooks = [line('0.11.0', 2758), line('0.12.0', 2900), line('0.11.1', 2800)].join('\n');
    expect(everyAppOn(runbooks)).toEqual({ version: '0.12.0', build: 2900 });
  });

  it('passes over a line in its form whose version isn’t one, and words elsewhere that only mention it', () => {
    const runbooks = [
      line('0.11.0', 2758),
      line('0.12', 2900),
      line('v0.13.0', 3000),
      '- Every native app on 0.14.0, written without its build',
      'A note: once every native app on 0.15.0 (build 3100): is live, …',
    ].join('\n');
    expect(everyAppOn(runbooks)).toEqual({ version: '0.11.0', build: 2758 });
  });

  it('decision 1: the Mac publishes only the version the mark names, from the App Store build’s commit', () => {
    const mark = { version: '0.12.0', build: 2900 };
    expect(markProblem(mark, '0.12.0', 2900)).toBeNull();
    expect(markProblem(null, '0.12.0', 2900)).toContain('No native app version is marked yet');
    expect(markProblem({ version: '0.11.0', build: 2758 }, '0.12.0', 2900)).toContain(
      "0.12.0 isn't on every native app yet (the mark is 0.11.0)",
    );
    expect(markProblem(mark, '0.12.0', 2905)).toContain("build 2900, but the Mac's files were built from build 2905");
  });

  it('a mark newer than the release (a typo in the line) is refused, saying where to look', () => {
    expect(markProblem({ version: '1.12.0', build: 2900 }, '0.12.0', 2900)).toContain(
      "The mark names 1.12.0, newer than this release's 0.12.0",
    );
  });

  it('a refusal shows the line to write, in the form the reader reads', () => {
    expect(markProblem(null, '0.12.0', 2900)).toContain(
      '"- Every native app on <version> (build <its build>): <date>, …" under "Every app on"',
    );
  });
});

describe('ADR 254 decision 3: the commits whose stored forms the person checked', () => {
  it('reads back the lines it writes, in order; a line without a commit or a reason is passed over', () => {
    const runbooks = [
      checkedLine('abc1234', 'the view reader only reads'),
      '- Stored forms checked through HEAD: words',
      '- Stored forms checked through def5678: ',
      checkedLine('0123456789abcdef0123456789abcdef01234567', 'a new setting, read by 0.11.0'),
    ].join('\n');
    expect(formsCheckedThrough(runbooks)).toEqual(['abc1234', '0123456789abcdef0123456789abcdef01234567']);
  });
});
