# 027. The MCP server and the agent's system user are named after the app

- Status: accepted; its last point superseded by ADR 029 (the permanent identifiers are renamed)
- Date: 2026-09-28

## Context

`product.md` kept every permanent identifier neutral, so that renaming the app would never touch them: MCP server `todos` ([AGENT-02]) and the agent's system user `todos-agent` ([SYNC-13], ADR 014). When the app was named Cinnabar (2026-09-28), the owner decided these two should carry the name. Neither is used yet: the agent is Phase 4 work, so today they exist only as constants in `app-info.ts`.

## Decision

- MCP server name: **`cinnabar`** ([AGENT-02]); the agent's tools appear as `cinnabar.<tool>`.
- Agent system user on the VPS: **`cinnabar-agent`** ([SYNC-13]); ADR 014's `todos-agent` means this user.
- Both stay in `app-info.ts` as `MCP_SERVER_NAME` and `AGENT_SYSTEM_USER`, separate from `APP_DISPLAY_NAME`.
- The other permanent identifiers stay as they are: bundle id `com.codemastery.todos`, storage name `todos`, export format `codemastery-todos-export`.

## Consequences

- Hermes and the VPS say what they belong to.
- These two names now follow the app's name; if the app is ever renamed again, renaming them means reconfiguring Hermes's MCP client and moving the system user's files. After Phase 4 ships, they should be treated as permanent like the rest.

## Revisit if

The app is renamed again before the agent ships (Phase 6, ADR 136).
