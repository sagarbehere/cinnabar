# Phase 8's spike (ADR 250 decision 26 and its amendment), 2026-12-06

Run on the owner's Mac (macOS, Apple Silicon, Node 24.21.0) and the VPS (Ubuntu 24.04, x86-64, Node 24.21.0), in throwaway folders outside the repository, before any of Phase 8's core work. Nothing here touched an account, the relay or the tunnel. What still needs the owner is listed at the end.

## 1. A native Windows agent: an Evolu driver over `node:sqlite`

**The question** (the amendment): Evolu's Node driver, `@evolu/nodejs`, ships its own SQLite addon for macOS and Linux only. Could a driver over Node's built-in `node:sqlite`, which runs on Windows, replace it there?

**What the addon holds** (read from Evolu's own source, `packages/sqlite-core`, MIT): unmodified SQLite; an encryption codec, which the agent doesn't need (its database is plain, as the relay's is: [SYNC-13]); XChaCha20-Poly1305 for sync messages, which `@evolu/common` already has in JavaScript; and **five SQL functions sync can't work without**, `evolu_skiplist_insert`, `_size`, `_fingerprints`, `_lower_bound`, `_timestamp_at` (810 lines of C), over the `evolu_timestamp` table. They replaced recursive SQL Evolu ran before; their format is fully specified in `evolu_skiplist.h`, and Evolu keeps a recorded fixture of what they must leave and answer (`test/skiplist-fixture.json`). Its README says: "Nothing has run on Windows yet."

**What was tried:**
- `node:sqlite` in Node 24.21 loads with no experimental warning, bundles SQLite 3.53.4, and has what a driver needs: custom functions, `serialize` (Evolu's export), `loadExtension`.
- A custom function can run statements, writes included, on its own connection inside the caller's transaction, as Evolu's C functions do. Checked on both machines.
- **The five functions written in JavaScript from the header's description alone** (simply: each insert recomputes the owner's nodes, so it is slow by design), replayed against Evolu's fixture: 219 inserts across 4 owners. **Every stored row (192, each node's fingerprint, count and level) and every answer (sizes, each timestamp by index, lower bounds, fingerprint ranges) matches, byte for byte, on the Mac and the VPS.** The format is reproducible outside Evolu's C.

**Answer: yes, a `node:sqlite` driver could give a native Windows agent.** What it would take:
1. The five functions ported efficiently (walking levels as the C does; the spike's version rewrites every node on each insert), tested against Evolu's fixture.
2. The driver: Evolu's `NativeSqlite` contract over `node:sqlite` (open a file, one connection per file, prepare and run, rows, export, delete the files, random bytes, XChaCha20-Poly1305 from `@evolu/common`).
3. A run on Windows itself: a GitHub Windows runner (ADR 246 removed the workflows, so a manual one would need the owner's yes) or the owner's Windows machine.

About 2–3 units. **The risks:** a second implementation of Evolu's sync storage to keep in step: Evolu promises a published function never changes meaning (a change gets a new name), so a new Evolu could fail loudly with "no such function" until ported, never silently differ; the fixture test would run on every Evolu upgrade. And JavaScript functions on a large account's first sync, to measure at 10,000 tasks before shipping.

**The cheaper path first:** ask Evolu whether Windows builds of `@evolu/nodejs` are planned (an issue on their repository; outward-facing, the owner's call). If they are, the agent needs no driver of its own.

**Recommendation:** keep the amendment's order: macOS and Linux, Windows through WSL. Ask Evolu about Windows builds now. Propose the `node:sqlite` driver as a unit after the rollout only if Windows users without WSL matter by then, or Evolu says no.

## 2. The service: the MCP SDK's version 2, tokens, Host and Origin (decisions 1, 6, 21)

A spike server on `@modelcontextprotocol/server` 2.4.0 (the SDK's v2, the 2026-07-28 revision), plain `node:http` on 127.0.0.1, one server object per request (`createMcpHandler`), each token's own tool list:
- **Both revisions served:** a 2026-07-28 client (pinned) and a 2025-11-25 one (the client SDK's default) list tools and call them.
- **A token sees only its preset's tools:** a Look token lists `get_context` alone, and its call to `create_task` is refused ("not found"); a Capture token sees both. The token's name reaches the handler (`agent:<name>`).
- **Refusals:** no token or an unknown one, 401; a `Host` that isn't localhost or listed, 421; an `Origin` that isn't listed, 403; a listed public host with a token not marked remote, 403.
- Same results on the Mac and the VPS.

## 3. Evolu's local table in the same commit as a synced change (decision 15)

Read in Evolu 8.27's source: mutations made in one tick are batched (`createMicrotaskBatch`) and applied in one SQLite transaction (`handleMutation`), local-only tables (names starting with `_`) among them. Core's adapter issues a step's writes in one tick (`mutate`), so the undo list's row can join the step's commit. Unit 4 holds it with a test (a write failed partway leaves both or neither).

## 4. The clients (decisions 8, 21, 22), from their documentation

- **Claude Code:** takes the service over HTTP with a fixed header, the token read at connect time by `headersHelper` (a command printing the headers; run on each connection) or `${VAR}` in `.mcp.json` (decision 22 holds). It supports elicitation, form and URL, on 2026-07-28 connections and on servers in the person's own configuration (v2.1.287 and later), so the ceiling's question (decision 8) works there.
- **The Claude desktop app:** its configuration file takes stdio commands only, as documented; its connectors are reached from Anthropic's cloud, so a localhost URL can't be one. **So decision 22's stdio bridge is needed** (or a desktop extension, `.mcpb`): a small bridge shipped with the agent, its token in the Keychain.
- **claude.ai's custom connectors:** a fixed credential is supported as a request header ("Claude sends the value exactly as you enter it"; header names from an approved list, `authorization` among them), on a public URL, port 443 only: decision 21's tunnel shape works. **Not stated:** whether a connector added on claude.ai works in the iPhone app, and whether claude.ai answers elicitation. Until it does, the ceiling refuses there, as decision 8 says.
- **What `Host` and `Origin` the connectors send:** not documented; seen only by a real connector through the tunnel (below).

## 5. Asking the person past the ceiling, with the real clients (decision 8)

A spike tool, `change_many(n)`, asked the person past 100 ("Claude wants to change 240 tasks; its ceiling is 100 an hour. Allow this once?") in the way each protocol revision has: **2026-07-28**, the tool returns *input required*, and the client asks and retries the same call with the answer (`inputRequired`, `acceptedContent`); **2025-11-25**, the tool pushes the question during the call (`elicitInput`).
- **Claude Code** (2.1.337, the owner's Mac): 2026-07-28; the question appeared, *allow* went through, *decline* (and an unticked box) refused. It sends no `Origin`, and `Host: 127.0.0.1:<port>`.
- **Hermes** (`hermes-agent` at f7e2898, the VPS, Python `mcp` 2.3.0): it opens with the 2025 handshake by default, and **can't answer the 2026-07-28 *input required*** (its client never retries with the answer; not in Hermes's main either, 2026-12-06). With the 2025 handshake it answers a pushed question on its own question card, in the owner's chat surface, **never shown to the model** (its reply said it saw no question), so the model can't answer for the person, as decision 8 needs. Both answers arrived (allow, then not).
- **What the service must do for that:** the SDK serves a 2025-era client **statelessly by default** (one server per request), which forgets the client's capabilities, so a pushed question fails ("Client does not support form elicitation"). **A 2025-era client needs a session of its own** (the SDK's `WebStandardStreamableHTTPServerTransport` with a session id, routed by `isLegacyRequest`), bound to the token that opened it (another token's request on it is refused). With it, both revisions asked, on the Mac and with Hermes. A modern-only service (`legacy: 'reject'`) moves Hermes to 2026-07-28, where it can't be asked: so the service keeps the 2025 route, with sessions, until Hermes handles *input required*.
- **A client that declares no elicitation** gets a refusal it can read ("Cannot request input … the request's client capabilities do not declare the required capability"): decision 8's "a client that can't ask is refused" comes free.

## 6. claude.ai's connector through a tunnel, on the web and the iPhone (decisions 8, 21)

A spike server on the VPS behind a temporary Cloudflare quick tunnel (`cloudflared tunnel --url`, as `dev`, no account; not the relay's tunnel), its public name listed, a token marked remote; removed afterwards.
- **Adding it:** claude.ai's *Add custom connector* probed the URL without a token (401s) and offered *Sign-in method: API key (Detected)*, sent as `Authorization: Bearer <key>`. The key is the token; nothing else is needed.
- **What arrives:** `Host` is the public name, **no `Origin`**, `User-Agent: Claude-User`, from Anthropic's cloud. Decision 21's checks pass it as designed: a listed host, a token marked remote; the same request with a token not marked remote is refused (403).
- **Asking past the ceiling:** claude.ai answers 2026-07-28's *input required* with its own card ("Cinnabar Spike requests your input … Don't enter passwords or verification codes here", *Decline* or *Submit*). *Allow* went through; the model saw no question. **A decline arrives as `action: decline` with no content:** the service must take it as a refusal, never ask again (the spike's first version, reading only accepted answers, asked again on every decline).
- **The iPhone:** the connector added on the web appears in the Claude app on the iPhone; there too the question appeared and a decline was refused. Its requests are the same (`Claude-User`, from Anthropic's cloud, no `Origin`): a connector is the account's, in every Claude app.

## 7. The Mac's launchd agent (decision 20)

A throwaway user agent (`~/Library/LaunchAgents/app.cinnabar.agent-spike.plist`: `RunAtLoad`, `KeepAlive`, `ThrottleInterval` 5 s, logs to files) running a localhost Node server: `launchctl bootstrap gui/<uid>` started it at once; killed with `kill -9`, launchd started it again within 5 s; `launchctl bootout` and deleting the file removed it. No `sudo` at any step. The spike ran Homebrew's Node; the install copies its own pinned Node (decision 20), so an upgrade can't break it.

## 8. Still to do

1. **Evolu about Windows** (section 1): Evolu's own issue, evoluhq/evolu#759 ("Support Windows in @evolu/nodejs", opened by its maintainer 2026-10-27), scopes the C addon's Windows work and welcomes pull requests. The owner commented there 2026-12-06 (https://github.com/evoluhq/evolu/issues/759#issuecomment-7453692008), offering the `node:sqlite` driver as a one-time effort and asking whether the route is sound and whether it belongs in `@evolu/nodejs` or a separate package of his. Waiting on the answer.
