# 259. The Mac's background item is named Cinnabar Agent: the service starts from a small signed app

- Status: **accepted (by owner, 2026-12-17, in conversation: "Accept, build it")** (variant 5 of the test the owner looked at)
- Date: 2026-12-17
- Amends: ADR 250 decision 20, the Mac (what launchd runs; what the download holds and signs); [AGENT-43].

## Context

B-264 (the owner, 2026-12-15): the launchd agent runs the download's own Node, signed *Developer ID Application: Node.js Foundation*, so macOS's "App Background Activity" notice and Login Items & Extensions name Node.js, never Cinnabar; a person tidying Login Items may switch it off and stop the agent unknowingly. The backlog asked for what macOS shows to be seen before anything is built. Seen on the owner's Mac, macOS 27, 2026-12-17, with throwaway items, each a launchd agent of the person's (all removed after):

| Variant | What launchd ran | What Login Items showed |
|---|---|---|
| 1 | an executable inside a signed app (Developer ID), the plist naming the app (`AssociatedBundleIdentifiers`), the app unknown to Launch Services | the Developer ID's own name, the owner's legal name |
| 2 | the same, the app registered with Launch Services (`lsregister -f`) | the app's name |
| 3 | the app registering its own agent (`SMAppService`) | the app's name |
| 4 | the download's Node directly, the plist naming the registered app | not the app (Node's, as today) |
| 5 | a launcher inside a signed, registered app that `exec`s the download's Node at once | the app's name, the running process Node |

So the name follows the program launchd starts and the app it is in, registered; `exec`ing Node after keeps it. Variant 3 works too, but moves the agent's plist into the app and its loading into the app's code (a second way to install, beside the plan of steps); variant 5 keeps the install as it is.

## Decision

1. **The Mac's download holds `Cinnabar Agent.app`** in its program folder: `Contents/MacOS/cinnabar-agent-service`, a launcher of a few lines of C that `exec`s the program's Node (found beside the app, from its own path) on the agent's entry with the arguments it was given; `Info.plist` naming it *Cinnabar Agent* (`com.codemastery.cinnabar.agent`, `LSUIElement`, the app's icon). `agent:package` compiles it (`cc`, Xcode's command line tools, already needed to build the Mac app) and signs it with the release's Developer ID and the hardened runtime, notarized with the download's SQLite.
2. **launchd starts the launcher:** the plist's `ProgramArguments` are the launcher, `serve`, `--dir` and the folder, and it names the app in `AssociatedBundleIdentifiers`.
3. **The install registers the app with Launch Services** (`lsregister -f`) after the program is in place, and `uninstall` unregisters it before removing the program (variant 1: unregistered, macOS names the Developer ID).
4. **Nothing else changes:** the command (`~/.local/bin/cinnabar-agent`), the bridge Claude Desktop starts, and Linux run Node as today; they aren't background items.
5. **Checked by the owner at the Mac after the build:** a fresh install shows *Cinnabar Agent* in the notice and in Login Items; switched off there, the service stops and `status` says so; switched on, it runs.
   *Amended 2026-12-18 (the owner, in conversation: "Accept the update"):* the update of the owner's install from before this ADR is decision 5's check: it ran the same registration (`lsregister -f`, then `launchctl bootstrap`) a fresh install runs, on the one install that matters; a fresh install wasn't run, as it would forget the real account.

## Consequences

- The one place a person sees the agent on the Mac outside the terminal names it.
- A small piece of C in the repo, built only on the Mac, with a test that the download's app is signed, registered by the install, and starts the service.
- An install from before this change, updated, shows the new name: the plist is rewritten and loaded again by every install.
