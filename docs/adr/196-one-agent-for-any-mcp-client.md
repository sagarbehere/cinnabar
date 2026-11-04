# 196. One agent program for any MCP client: Hermes on the VPS, Claude Code and Claude on the Mac

- Status: proposed (2026-11-04: the direction by the owner, in conversation, "go ahead and draft the ADR"; the points marked **open** are the owner's to settle)
- Date: 2026-11-04
- Amends: ADR 010 (Hermes's replica, now one installation of several), [AGENT-01], [AGENT-06], [SYNC-13], ADR 136's Phase 6 (it may start before Phase 5's exit)

## Context

Phase 6 builds `apps/agent` for Hermes on the VPS: a headless replica of the account (its own database, syncing through the relay like any device) and an MCP server whose tools call core's operations, the ones the app's commands call ([AGENT-04]). The spec names one agent: its device label is `hermes` ([AGENT-06], [SYNC-13], `AGENT_DEVICE` in `app-info.ts`), its home is a systemd service under the user `cinnabar-agent`.

The owner asked (2026-11-04) whether the same could serve Claude Code and the Claude desktop app on the Mac. MCP is the clients' common protocol, and nothing in the tools is Hermes's own: what is Hermes's is the label, the service, and the machine. A replica needs no app running: it is a device of the account, as the phone is, and talks to the relay, not to the Mac app or a browser tab. Evolu's Node driver carries a prebuilt SQLite for macOS 13.5+ and Linux (x64, arm64), not Windows (`infra/relay/README.md`).

## Decision

1. **One program, `apps/agent`, for any MCP client on the machine it runs on**: Hermes on the VPS; Claude Code and the Claude desktop app on the Mac. The same code and tools on each; on macOS and Linux (Windows when Evolu's Node driver runs there). No client reaches it from another machine: [AGENT-01] stands (nothing exposed beyond the machine, nothing through the tunnel).
2. **Each installation is its own device, with its own label**, chosen when it is installed (e.g. "Hermes", "Claude (Mac)"): what `updated_by` and `created_by` carry ([AGENT-06]) and the task's footer shows ([UI-05]), so the owner can tell which agent changed what. `AGENT_DEVICE`'s one literal goes. **Open (a):** whether an agent's label is marked as an agent's (stored with a reserved prefix, e.g. `agent:Hermes`, which no person's device can take and the footer can show as an agent), or is a plain label like a device's.
3. **One replica per machine, however many sessions.** Each Claude Code session starts its own MCP server over stdio; two of them on one database would be two writers on one file, and a replica per session would be a new device each time, each catching up on the whole account. **Open (b):** either
   - (i) **a service per machine** (systemd on Linux, launchd on the Mac) holding the replica, always syncing, which clients reach over MCP's HTTP transport on localhost (Claude Code and the desktop app both take an HTTP server); Hermes's is the VPS's service; or
   - (ii) **stdio, one at a time:** the first session's server holds the replica; a second, while it does, gets a clear error ("another session uses the agent on this machine").

   Recommended: (i). It is the VPS's shape already, the replica is caught up when a session starts, and parallel sessions just work; its cost is one more service to install on the Mac.
4. **What each installation holds:** the recovery phrase in a file readable only by the user the agent runs as, and its database (not encrypted at rest, [SYNC-13]) in a directory only that user can read (0700). On the VPS that user is `cinnabar-agent`; on the Mac, the owner's own account. Installing an agent on a machine is the owner's decision to keep a copy of the account's data there, and its instructions say so.
5. **The installs are documented, not named:** `apps/agent`'s README gives the steps for a Linux service and a Mac one, with placeholders; the owner's own machines and labels go only in `docs/runbooks.md` (the open-source rule).
6. **Built beside the owner's week, kept apart from it** (Phase 5's exit): the agent is built and tested against throwaway accounts and the test relay, as the sync tests are; it joins the owner's real account only after the week. Phase 6's changes to code the owner's devices run (R-324's queue and repair schedule moved to core, [DATA-42]'s home time zone and its setting, B-19) are built and reviewed during the week, but deployed to the owner's devices only after it; fixes from the week go out as usual.

## Where this lives

- Spec: [AGENT-01] (every client on the machine; the transport per open (b)), [AGENT-06] (the installation's label), [SYNC-13] (the files of any installation; the VPS's user as one case), a new [AGENT-NN] for one replica per machine; [DATA-09]'s reserved labels per open (a).
- `packages/core/src/app-info.ts` (`AGENT_DEVICE` goes), `device.ts` (reserved labels), `updated-by.ts` (how an agent's label is shown).
- `apps/agent` and its README; `docs/runbooks.md` (the owner's Hermes and Mac installs).
- `docs/phases.md`: Phase 6's exit adds "Claude Code on the Mac runs the same three tools" beside Hermes's ([AGENT-09]).

## Sync impact

None new: each installation is one more device writing through core's operations, under §4's rules and their two-replica tests; the labels only name the writer.

## Consequences

- The tools, their tests and their audit log are written once; a new MCP client needs no code.
- Each installed agent is one more copy of the account's decrypted data on a machine.
- The Mac gets a background service, if open (b) is (i).
- Phase 6 starts before Phase 5's exit; the owner's devices see none of it until the week is done.

## Revisit if

Evolu's Node driver runs on Windows; a client must reach an agent from another machine; or an AI client wants the app's own windows rather than the data.
