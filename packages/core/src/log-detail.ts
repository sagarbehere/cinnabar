// [UI-113] ADR 232 decision 7: no user text in the diagnostic log. A line's detail is a `LogDetail`, which only core's
// line-makers make (`wake-log.ts`, `trace-lines.ts`), from times, counts, fixed words, command ids, kinds and a
// failure's type (`FailureKind`), so an app module can't write free text into the log, as `Changed<T>` is made only by
// its two diffs. This module isn't among core's exports: nothing outside core can import `logDetail`. The
// makers' few string inputs are the code's own words: a job's name and what it waited on are typed `CodeWords` where
// the app names them (the serial queue's `JobName`, the measure's `timed`), so a title can't be passed; Evolu's events are
// its own names.
import type { WakeStep } from './wake-steps';

/** Whether text's type has a free `string` in it anywhere: `string`, `Edit ${string}`, `${string} edited`. */
type HasStringHole<S extends string> = string extends S
  ? true
  : S extends `${infer H}${infer R}`
    ? string extends H
      ? true
      : HasStringHole<R>
    : false;

/**
 * Text the code writes itself: string literals, templates over literal unions and numbers (a count); never one with a
 * free `string` in it (a title, a view's name, a key typed), alone or in a template: `post(job, title)` and
 * `post(job, `Edit ${title}`)` don't compile.
 */
export type CodeWords<N extends string> = true extends HasStringHole<N> ? never : N;

declare const LOG_DETAIL: unique symbol;

/** A diagnostic line's detail, as the shell keeps it; made by core's line-makers alone. */
export type LogDetail = string & { readonly [LOG_DETAIL]: true };

/** The one way a line-maker brands what it made. */
export const logDetail = (words: string): LogDetail => words as LogDetail;

declare const LOG_LINE: unique symbol;

/**
 * [UI-113] A whole diagnostic line: its step and its detail, paired by core (`logLines`, the held lines), so a detail is
 * never written under another step's name; the shell keeps the two as it always has.
 */
export type LogLine = { readonly step: WakeStep; readonly detail?: LogDetail } & { readonly [LOG_LINE]: true };

/** The one way core pairs a step with its detail. */
export const logLine = (step: WakeStep, detail?: LogDetail): LogLine =>
  (detail === undefined ? { step } : { step, detail }) as LogLine;
