import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeOf } from '../../scripts/lib/comments';
import { scaledTimeout } from '../../scripts/lib/load-limits';
import { iosSdkPath } from '../../scripts/lib/machine-reach';
import { REPO_ROOT } from '../../scripts/lib/paths';

// Review F1 of 17360f9: the shell sends Objective-C messages by name (`objc2::msg_send!`) where no objc2 crate binds the
// class (BackgroundTasks; WKWebView on iOS), so no compiler checks the selector, and a wrong one (`setTaskCompleted:`
// for BGTask's `setTaskCompletedWithSuccess:`) crashes the app at run time. Every selector the shell's sources send is
// looked for, whole, among the iOS SDK's declarations (comments stripped; review F3 of 0d8e080). It needs Xcode's SDK,
// so it runs on the Mac, where iOS builds are made.

const SRC = join(REPO_ROOT, 'apps/app/src-tauri/src');
/** The frameworks the shell messages by name, and the runtime's own (`alloc`, `release`). */
const FRAMEWORKS = ['BackgroundTasks', 'Foundation', 'UIKit', 'WebKit'];

const sdk = iosSdkPath(); // no Xcode (the Linux VPS): nothing to check against, and the full run's record says so

/** Each `msg_send![receiver, …]` in Rust `text`: its selector, `a:b:` or a bare `name`. */
export function selectorsIn(text: string): string[] {
  return [...text.matchAll(/msg_send!\[([^\]]*)\]/g)].map((m) => {
    const body = (m[1] ?? '').slice((m[1] ?? '').indexOf(',') + 1);
    const parts = [...body.matchAll(/(?<![:\w])([A-Za-z_]\w*):(?!:)/g)].map((p) => `${p[1]}:`);
    return parts.length ? parts.join('') : body.trim();
  });
}

/** The words of `text` outside parentheses, each with whether a `:` follows it. */
function topLevelWords(text: string): { word: string; colon: boolean }[] {
  const out: { word: string; colon: boolean }[] = [];
  let depth = 0;
  for (const m of text.matchAll(/[()]|[A-Za-z_]\w*\s*:?/g)) {
    if (m[0] === '(') depth += 1;
    else if (m[0] === ')') depth -= 1;
    else if (depth === 0) out.push({ word: m[0].replace(/\s*:?$/, ''), colon: m[0].endsWith(':') });
  }
  return out;
}

/** Every selector Objective-C `headers` declare: methods (`- (T)a:(…)x b:(…)y;`) and properties' getters and setters. */
export function declaredSelectors(headers: string): Set<string> {
  const code = codeOf('headers.h', headers); // an `@"…"` string keeps a `//` in it
  const out = new Set<string>();
  for (const m of code.matchAll(/^\s*[-+]\s*(\([^;{]*?\))([^;{]*)[;{]/gm)) {
    const words = topLevelWords(m[2] ?? '');
    const parts = words.filter((w) => w.colon).map((w) => `${w.word}:`);
    if (parts.length) out.add(parts.join(''));
    else if (words[0]) out.add(words[0].word);
  }
  for (const m of code.matchAll(/@property\s*(\([^)]*\))?([^;]*);/g)) {
    const decl = m[2] ?? '';
    const block = /\(\s*\^\s*(\w+)\s*\)/.exec(decl)?.[1];
    // the name: a block's `(^name)`, or the last word outside parentheses that isn't a macro (API_AVAILABLE(…), NS_…)
    const name =
      block ??
      topLevelWords(decl)
        .map((w) => w.word)
        .filter((w) => !/^[A-Z][A-Z0-9_]+$/.test(w))
        .at(-1);
    if (!name) continue;
    out.add(name);
    out.add(`set${name[0]!.toUpperCase()}${name.slice(1)}:`);
    // a getter or setter named in the attributes (`getter=isLowPowerModeEnabled`): the selector sent is that one
    const attributes = m[1] ?? '';
    const getter = /\bgetter\s*=\s*(\w+)/.exec(attributes)?.[1];
    const setter = /\bsetter\s*=\s*(\w+:)/.exec(attributes)?.[1];
    if (getter) out.add(getter);
    if (setter) out.add(setter);
  }
  return out;
}

describe('Objective-C messages sent by name (review F1 of 17360f9)', () => {
  it('reads a selector, whole, past paths and arguments', () => {
    expect(selectorsIn('msg_send![&*task, setTaskCompletedWithSuccess: Bool::new(success)]')).toEqual([
      'setTaskCompletedWithSuccess:',
    ]);
    expect(
      selectorsIn(
        'msg_send![s, registerForTaskWithIdentifier: &*id, usingQueue: std::ptr::null_mut::<AnyObject>(), launchHandler: &*h]',
      ),
    ).toEqual(['registerForTaskWithIdentifier:usingQueue:launchHandler:']);
    expect(selectorsIn('msg_send![class, sharedScheduler]')).toEqual(['sharedScheduler']);
  });

  it('finds methods and properties, whole, and not in comments (review F3 of 0d8e080)', () => {
    const header = [
      '// - (void)setTaskCompleted:(BOOL)success;',
      '/* - (void)commented:(id)x; */',
      '- (BOOL)registerForTaskWithIdentifier:(NSString *)identifier usingQueue:(nullable dispatch_queue_t)queue launchHandler:(void (^)(__kindof BGTask *task))launchHandler;',
      '- (void)setTaskCompletedWithSuccess:(BOOL)success;',
      '+ (BGTaskScheduler *)sharedScheduler;',
      '@property (nullable, strong) void (^expirationHandler)(void);',
      '@property (nonatomic) BOOL allowsBackForwardNavigationGestures API_AVAILABLE(ios(9.0));',
      '@property (readonly, getter=isLowPowerModeEnabled) BOOL lowPowerModeEnabled API_AVAILABLE(ios(9.0));',
    ].join('\n');
    const declared = declaredSelectors(header);
    const has = (s: string) => declared.has(s);
    expect(
      [
        'registerForTaskWithIdentifier:usingQueue:launchHandler:',
        'setTaskCompletedWithSuccess:',
        'sharedScheduler',
        'setExpirationHandler:',
        'setAllowsBackForwardNavigationGestures:',
        'isLowPowerModeEnabled', // a getter named in the attributes
      ].filter((s) => !has(s)),
    ).toEqual([]);
    // a part dropped or swapped, a name only in a comment, and the bug that started it
    expect(
      [
        'registerForTaskWithIdentifier:launchHandler:',
        'usingQueue:registerForTaskWithIdentifier:launchHandler:',
        'commented:',
        'setTaskCompleted:',
      ].filter(has),
    ).toEqual([]);
  });

  it('a `/*` or `//` inside an `@"…"` string opens no comment: the declarations after it are still read', () => {
    const header = [
      'static NSString *const glob = @"*/*";',
      '- (void)afterString:(id)x;',
      'static NSString *const url = @"https://x"; /* a real comment */',
      '- (void)afterUrl:(id)x;',
    ].join('\n');
    const declared = declaredSelectors(header);
    expect(['afterString:', 'afterUrl:'].filter((s) => !declared.has(s))).toEqual([]);
  });

  // it reads every header of the SDK's frameworks: about 1 s alone, past Vitest's 5 s on a busy machine (ADR 217)
  it.skipIf(sdk === null)(
    'every selector the shell sends is declared in the iOS SDK’s headers',
    { timeout: scaledTimeout(30_000) },
    () => {
      const headers = FRAMEWORKS.flatMap((f) => {
        const dir = join(sdk!, 'System/Library/Frameworks', `${f}.framework/Headers`);
        return readdirSync(dir)
          .filter((n) => n.endsWith('.h'))
          .map((n) => readFileSync(join(dir, n), 'utf8'));
      })
        .concat(readFileSync(join(sdk!, 'usr/include/objc/NSObject.h'), 'utf8'))
        .join('\n');
      const declared = declaredSelectors(headers);
      const sent = readdirSync(SRC)
        .filter((n) => n.endsWith('.rs'))
        .flatMap((n) => selectorsIn(readFileSync(join(SRC, n), 'utf8')));
      expect(sent.length).toBeGreaterThan(5); // the scan found the shell's messages
      expect(sent.filter((s) => !declared.has(s))).toEqual([]);
      expect(declared.has('setTaskCompleted:')).toBe(false); // the wrong name is caught
    },
  );
});
