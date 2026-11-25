// [UI-113] ADR 232 decision 7: no user text in the diagnostic log. A line's detail is a `LogDetail`, which only core's
// line-makers make (`wake-log.ts`, `trace-lines.ts`), from times, counts, fixed words, command ids, kinds and a
// failure's type (`FailureKind`), so an app module can't write free text into the log, as `Changed<T>` is made only by
// its two diffs. This module isn't among core's exports: nothing outside core can import `logDetail`. The
// makers' few string inputs are the code's own words: a job's name and what it waited on are typed `CodeWords` where
// the app names them (the runner's `JobName`, the measure's `timed`), so a title can't be passed; Evolu's events are
// its own names.

/**
 * Text the code writes itself: a string literal's type, or a template over literal unions, never a free `string`
 * (a title, a view's name), which can't reach the log through it: `post(job, title)` doesn't compile.
 */
export type CodeWords<N extends string> = string extends N ? never : N;

declare const LOG_DETAIL: unique symbol;

/** A diagnostic line's detail, as the shell keeps it; made by core's line-makers alone. */
export type LogDetail = string & { readonly [LOG_DETAIL]: true };

/** The one way a line-maker brands what it made. */
export const logDetail = (words: string): LogDetail => words as LogDetail;
