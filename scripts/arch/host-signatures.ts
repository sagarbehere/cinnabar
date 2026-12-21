// The ownership signatures over what the app runs in (ADR 046): the recovery phrase's store, the page's life, the
// native shell, the platform and the text size on the page's root, the agent's proof that its settings' lock is held
// and a step's refusal told by its tag, and a task's address, each read, set or made once by its owner.
// `signatures.ts` lists these with its own.
import { TASK_PATH, TASK_SCHEME } from '../../packages/core/src/task-address';
import { TEST_FILES, TESTS_TS } from '../lib/paths';
import { CHECKER, EVERYTHING, PRODUCT, type Signature } from './scopes';

export const HOST_SIGNATURES: Signature[] = [
  // [UI-124] ADR 250 decision 18: a task's address is written and read by its owner alone; the scheme's address, or a
  // path of the task's segment (absolute, relative from a string's start, or escaped in a regex literal), written out
  // elsewhere is a second form of it. Built from the owner's constants.
  {
    id: 'task-address-literal',
    pattern: new RegExp(String.raw`${TASK_SCHEME}:\/\/|\/${TASK_PATH}\/|['"\`]${TASK_PATH}\/|\\\/${TASK_PATH}\\\/`),
    scope: PRODUCT,
    allowed: ['packages/core/src/task-address.ts'],
    owner: 'taskAddress, addressedTask, TASK_PATHS in packages/core/src/task-address.ts',
  },
  // [UI-113] [UI-124] The page's session storage has one way in, which tolerates a page that has none (a sandboxed frame).
  {
    id: 'page-session-outside-owner',
    pattern: /\bsessionStorage\b/,
    scope: PRODUCT,
    allowed: ['apps/app/src/reload.ts'],
    owner: 'pageSession in apps/app/src/reload.ts',
  },
  {
    // [SYNC-21] ADR 140: the recovery phrase is read and kept in one place, which picks the Keychain or localStorage.
    id: 'phrase-store',
    pattern: /cinnabar:owner|cinnabar:keychain|['"`](?:read|keep|forget)_phrase['"`]/,
    scope: PRODUCT,
    allowed: ['apps/app/src/account-key.ts'],
    owner: 'devicePhrases in apps/app/src/account-key.ts, used by openStorage and joinAccount',
  },
  // ADR 149: whether text is selected, which gives a copy key way to the browser's, has one owner beside `isTextField`.
  {
    id: 'text-selected-by-hand',
    pattern: /\bgetSelection\(/,
    scope: PRODUCT,
    allowed: ['packages/ui/src/logic/keymap.ts'],
    owner: 'textSelected in packages/ui/src/logic/keymap.ts',
  },
  // ADR 175 decision 1: the page's lifecycle has one owner; everything else hears its `onShown` and `onHidden`.
  {
    id: 'page-life-listener',
    pattern:
      /['"](?:visibilitychange|pagehide|pageshow|freeze|resume)['"]|\bon(?:visibilitychange|pagehide|pageshow|freeze|resume)\b|\bvisibilityState\b/,
    scope: PRODUCT,
    allowed: ['apps/app/src/page-life.ts'],
    owner: 'createPageLife in apps/app/src/page-life.ts (ADR 175): onShown, onHidden, shown',
  },
  // Every drag is a pointer drag (`useDragPointer`, owners row "Dragging"), but the chip chooser's: its few chips move into
  // another's place in one row on a drop, no placement between rows, and a finger moves them by their arrows, so the browser's own
  // drag and drop is the smaller code there. Anywhere else it would be a second drag mechanism.
  {
    id: 'html5-drag',
    pattern: /\bdraggable=|@drag(?:start|over|end)\b|@drop\b|addEventListener\(\s*['"](?:dragstart|drop)['"]/,
    scope: PRODUCT,
    allowed: ['packages/ui/src/components/ChipChooser.vue'],
    owner: 'useDragPointer in packages/ui/src/logic/drag-pointer.ts (apps/app/src/drag.ts, sidebar-drag.ts)',
  },
  // The page's reloads have one owner, which makes the update's wait for this window's writes ([UI-81]); the stuck check,
  // a join and an erase decide theirs through it.
  {
    id: 'location-reload-outside-owner',
    pattern: /\blocation\.reload\(/,
    scope: PRODUCT,
    allowed: ['apps/app/src/reload.ts'],
    owner: 'reloadPage, afterWrites in apps/app/src/reload.ts',
  },
  // The page's life tells a hide once, each showing its length (a showing's `hiddenMs`) and when it ended
  // (`hiddenAgainAt`), whether the page was shown from a moment on (`mark`, `shownThroughout`) and the whole hidden time
  // so far (`hiddenTotalMs`, the job measure's: a page loaded hidden counts from its first hide, so it can't say "shown"):
  // a listener that keeps its own time of the hide, works a length out from one, or reads the hidden time to judge a
  // showing is a second owner of it. Blind spot: a time kept or subtracted under another name.
  {
    id: 'hide-time-copy',
    pattern: /\bhiddenAt\s*(?:\?\?=|=)\s*[\w.]*[nN]ow\(\)|-\s*[\w.]*\bhiddenAt\b|\bhiddenTotalMs\(\)/,
    scope: PRODUCT,
    allowed: ['apps/app/src/page-life.ts', 'apps/app/src/job-measure.ts'],
    owner: 'createPageLife in apps/app/src/page-life.ts: a showing’s hiddenMs and hiddenAgainAt, mark/shownThroughout',
  },
  // Who acts on a hide itself (drafts kept, the log flushed, a wake asked for, the trace's list, the stuck check's mark,
  // the update check stopped); a listener that only counts hides to judge a showing asks the showing instead. Blind
  // spots: an `onHidden` taken apart from the life and called bare, and a second listener in a file already allowed.
  {
    id: 'hide-listener',
    pattern: /\.onHidden\(/,
    scope: PRODUCT,
    allowed: [
      'apps/app/src/App.vue',
      'apps/app/src/main.ts',
      'apps/app/src/resume-probe.ts',
      'apps/app/src/stuck-reload.ts',
      'packages/ui/src/logic/timing.ts',
    ],
    owner: 'a showing’s hiddenAgainAt/hiddenAgain, or mark/shownThroughout, in apps/app/src/page-life.ts',
  },
  // ADR 207 decision 2: a native shell is not one OS; what it offers comes from its own answer, through the host
  // description. `isTauri` (or Tauri's own `isTauri()`) is Evolu's SharedWorker workaround's (ADR 014), and the host's question.
  {
    id: 'is-tauri-outside-platform',
    pattern: /\bisTauri\b|__TAURI_INTERNALS__/,
    scope: ['apps/*/src/**/*.{ts,vue}'],
    allowed: ['apps/app/src/platform.ts', 'apps/app/src/host.ts'],
    owner: "resolveHost and Host in apps/app/src/host.ts (from the shell's shell_offers)",
  },
  // The label this device signs its writes with (§4 rule 9's undo reverts only rows it signed) is set by core alone:
  // `renameDevice` and `followDeviceLabel`; the app keeps only its copy for Settings.
  {
    id: 'core-device-assignment',
    pattern: /\b(?:core|ctx|context)\.device\s*=(?!=)/,
    scope: ['apps/*/src/**/*.{ts,vue}', 'packages/ui/src/**/*.{ts,vue}'],
    allowed: [],
    owner: 'renameDevice and followDeviceLabel in packages/core/src/device.ts',
  },
  // ADR 235 decision 5: the project's links are read through `projectLinks`, which trims them and refuses one that isn't
  // what it names, a key it doesn't know, or a file that isn't JSON; the file named in code elsewhere, by its name or by
  // the constant that holds it (`LINKS_FILE`, which only the reader and its module name), is a reading around those
  // checks. Blind spot: the name built from parts.
  {
    id: 'project-links-read',
    pattern: /['"`]project-links\.json['"`]|\bLINKS_FILE\b/,
    scope: ['scripts/**/*.ts', ...PRODUCT],
    allowed: ['scripts/lib/download-files.ts', 'scripts/lib/build-info.ts', ...CHECKER], // its name, and its one reader
    owner: 'LINKS_FILE in scripts/lib/download-files.ts, read by projectLinks in scripts/lib/build-info.ts',
  },
  {
    // [AGENT-31] The settings are written only with their lock held: `writeSettings` takes a `HeldSettings`, which only
    // `takeSettings` makes; a cast elsewhere is a write without the lock.
    id: 'held-settings-brand',
    pattern: /\bas\s+HeldSettings\b/,
    scope: PRODUCT,
    allowed: ['apps/agent/src/installation.ts'],
    owner: 'holdingSettings and takeSettings in apps/agent/src/installation.ts',
  },
  // A first letter capitalised is core's `sentence` (`plural.ts`), beside the other word helpers, written once.
  {
    id: 'capitalised-by-hand',
    pattern: /\.charAt\(0\)\.toUpperCase\(\)|\[0\][!?]?\.toUpperCase\(\)|\.slice\(0,\s*1\)\.toUpperCase\(\)/,
    scope: [
      'packages/*/src/**/*.{ts,vue}',
      'packages/*/*.ts',
      'apps/*/src/**/*.{ts,vue}',
      'apps/*/*.ts',
      'scripts/**/*.ts',
      TESTS_TS,
    ],
    // an Objective-C setter's name (`setFoo:`), not wording
    allowed: ['packages/core/src/plural.ts', 'tests/integration/objc-selectors.test.ts', ...CHECKER],
    includeTests: true, // a test's data capitalised by hand is the same copy (the editor's property names were)
    owner: 'sentence in packages/core/src/plural.ts',
  },
  // Since ADR 207 the native shell runs on macOS and iOS, so "the desktop app" no longer names it: "a native app"
  // where every Tauri build is meant, "the Mac app" where the rule is the Mac's alone (which the reviewer reads).
  {
    id: 'desktop-app-wording',
    readsComments: true, // wording, in comments and docs as anywhere
    pattern: /\bdesktop app\b/i,
    scope: ['packages/*/src/**/*.{ts,vue}', 'apps/*/src/**/*.{ts,vue}', 'docs/spec/*.md', 'infra/**/*.md'],
    allowed: [],
    owner: '"a native app" (host.ts\'s Host) or "the Mac app"',
  },
  // The browser's platform is read once, by platformName (userAgent, touch points); navigator.platform is deprecated, and
  // a second reading once classed the keys and the device differently.
  {
    id: 'navigator-platform',
    pattern: /\bnavigator\.platform\b/,
    scope: PRODUCT,
    allowed: [],
    owner: 'platformName and keyPlatform in packages/core/src/device.ts',
  },
  // The browser's user agent is read once, in App.vue, and handed on with the platform (`browserFacts`'s `browser`).
  {
    id: 'user-agent-read-twice',
    pattern: /\b(?:navigator|nav)\.userAgent\b/,
    scope: PRODUCT,
    allowed: ['apps/app/src/App.vue'],
    owner: 'the user agent App.vue reads once, handed on (platformName, browserFacts)',
  },
  // The one reading is App.vue's; everything else takes its answer (the key platform, the device's name, the Safari tab).
  {
    id: 'platform-read-twice',
    pattern: /\bplatformName\(/,
    scope: PRODUCT,
    allowed: ['packages/core/src/device.ts', 'apps/app/src/App.vue'],
    owner: 'the platform App.vue reads once with platformName, handed on (keyPlatform, deviceLabel, browserFacts)',
  },
  // Whether a process lives is asked one way, which never reads a broken call as "gone" (a lock or a run folder kept).
  {
    id: 'process-alive-copy',
    pattern: /\bkill\(\s*[\w.]+\s*,\s*0\s*\)/,
    scope: ['scripts/**/*.{ts,mjs}', TESTS_TS],
    allowed: ['scripts/lib/temp-dir.ts', ...CHECKER],
    includeTests: true,
    owner: 'isRunning in scripts/lib/temp-dir.ts',
  },
  // A test's diagnostic log is the one in memory (`memoryLog`: its lines as written, a failing write, a hook as each
  // lands): a fake of the whole log by hand is the sign, `logTogether` being a whole log's alone. Blind spot: a test
  // that needs no `logTogether` and fakes the rest by hand.
  {
    id: 'log-fake-by-hand',
    pattern: /\blogTogether:\s*(?:async\s*)?\(/,
    scope: [...TEST_FILES],
    allowed: [...CHECKER],
    includeTests: true,
    owner: 'memoryLog in apps/app/src/dev-wakes.ts',
  },
  {
    // [UI-94] the text size set on the root by hand, in the app, a story or a test, rather than as Settings sets it
    id: 'title-size-by-hand',
    pattern: /\.setProperty\(\s*['"`]--title-size['"`]/,
    scope: EVERYTHING,
    allowed: ['packages/ui/src/logic/text-size.ts', ...CHECKER],
    includeTests: true,
    owner: "browserTextSizeHost(document).setTextSize in packages/ui/src/logic/text-size.ts (stories: './text-size')",
  },
  {
    // [AGENT-27] A step's refusal is told by its own tag, `isRefusal`: never by a `kind` key being there, as other results
    // and inputs carry a `kind` of their own (`{ kind: 'completed' }`).
    id: 'refusal-by-key',
    pattern: /(['"])kind\1\s+in\s/,
    scope: ['packages/core/src/agent/**/*.ts', 'apps/agent/src/**/*.ts', 'tests/chaos/**/*.ts'],
    allowed: [],
    includeTests: true,
    owner: 'isRefusal in packages/core/src/agent/checks.ts',
  },
];
