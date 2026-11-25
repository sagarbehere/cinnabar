// [UI-23] [UI-113] ADR 144: copying to the clipboard at the key or click that asked for it, the one way (review F4 of
// 17360f9): Settings → Sync's copies and the wake log's.
import type { JobName, SectionDeps } from '../runner';

/** Starts the copy while the key or click is being handled (a browser allows it only then, ADR 144), then says so in turn. */
export function copyNow<N extends string>(
  d: Pick<SectionDeps, 'post'> & { copy: (text: string) => Promise<void>; toast: (message: string) => void },
  text: string,
  done: string,
  name: JobName<N>,
): void {
  const copied = d.copy(text).then(
    () => null,
    (error: unknown) => ({ error }),
  );
  d.post(async () => {
    const failed = await copied;
    if (failed) throw failed.error; // reported by the queue, as any job's error
    d.toast(done);
  }, name);
}
