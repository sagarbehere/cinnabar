import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../../scripts/lib/paths';

// Review F1 of 17360f9: the shell sends Objective-C messages by name (`objc2::msg_send!`) where no objc2 crate binds the
// class (BackgroundTasks; WKWebView on iOS), so no compiler checks the selector, and a wrong one (`setTaskCompleted:`
// for BGTask's `setTaskCompletedWithSuccess:`) crashes the app at run time. Every selector the shell's sources send is
// looked for in the iOS SDK's headers. It needs Xcode's SDK, so it runs on the Mac, where iOS builds are made.

const SRC = join(REPO_ROOT, 'apps/app/src-tauri/src');
/** The frameworks the shell messages by name, and the runtime's own (`alloc`, `release`). */
const FRAMEWORKS = ['BackgroundTasks', 'Foundation', 'UIKit', 'WebKit'];

const sdk = (() => {
  try {
    return execFileSync('xcrun', ['--sdk', 'iphoneos', '--show-sdk-path'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null; // no Xcode (the Linux VPS): nothing to check against
  }
})();

/** Each `msg_send![receiver, …]` in `text`: its selector, as the parts the message names (`a:`, `b:`, or a bare `name`). */
export function selectorsIn(text: string): string[][] {
  return [...text.matchAll(/msg_send!\[([^\]]*)\]/g)].map((m) => {
    const body = (m[1] ?? '').slice((m[1] ?? '').indexOf(',') + 1);
    const parts = [...body.matchAll(/(?<![:\w])([A-Za-z_]\w*):(?!:)/g)].map((p) => `${p[1]}:`);
    return parts.length ? parts : [body.trim()];
  });
}

/** Whether `headers` declare the selector part: as a method's part, or, for a setter `setX:`, as `@property … x`. */
function declared(part: string, headers: string): boolean {
  if (new RegExp(`(?<![\\w])${part.replace(':', '\\s*:')}`).test(headers)) return true;
  const setter = /^set([A-Z]\w*):$/.exec(part)?.[1];
  if (!setter) return false;
  const property = setter[0]!.toLowerCase() + setter.slice(1);
  return new RegExp(`@property[^;]*[\\s*)^]${property}\\b`).test(headers); // `^`: a block property, `void (^name)(void)`
}

describe('Objective-C messages sent by name (review F1 of 17360f9)', () => {
  it('reads a selector’s parts, past paths and arguments', () => {
    expect(selectorsIn('msg_send![&*task, setTaskCompletedWithSuccess: Bool::new(success)]')).toEqual([['setTaskCompletedWithSuccess:']]);
    expect(selectorsIn('msg_send![s, registerForTaskWithIdentifier: &*id, usingQueue: std::ptr::null_mut::<AnyObject>(), launchHandler: &*h]')).toEqual([['registerForTaskWithIdentifier:', 'usingQueue:', 'launchHandler:']]);
    expect(selectorsIn('msg_send![class, sharedScheduler]')).toEqual([['sharedScheduler']]);
  });

  it('takes a setter as its property’s, and nothing else', () => {
    const header = '@property (nullable, strong) void (^expirationHandler)(void);\n- (void)setTaskCompletedWithSuccess:(BOOL)success;';
    expect([declared('setExpirationHandler:', header), declared('setTaskCompletedWithSuccess:', header), declared('setTaskCompleted:', header), declared('setHandler:', header)]).toEqual([true, true, false, false]);
  });

  it.skipIf(sdk === null)('every selector the shell sends is declared in the iOS SDK’s headers', () => {
    const headers = FRAMEWORKS.flatMap((f) => {
      const dir = join(sdk!, 'System/Library/Frameworks', `${f}.framework/Headers`);
      return readdirSync(dir).filter((n) => n.endsWith('.h')).map((n) => readFileSync(join(dir, n), 'utf8'));
    }).concat(readFileSync(join(sdk!, 'usr/include/objc/NSObject.h'), 'utf8')).join('\n');
    const sent = readdirSync(SRC).filter((n) => n.endsWith('.rs')).flatMap((n) => selectorsIn(readFileSync(join(SRC, n), 'utf8')));
    expect(sent.length).toBeGreaterThan(5); // the scan found the shell's messages
    const missing = sent.flat().filter((part) => !declared(part, headers));
    expect(missing).toEqual([]);
    expect(new RegExp('(?<![\\w])setTaskCompleted\\s*:').test(headers)).toBe(false); // the wrong name is caught
  });
});
