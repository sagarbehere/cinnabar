# 010. Hermes runs as a full replica on the VPS

- Status: accepted (by owner, 2026-09-27); amended by ADR 196 (one agent program for any MCP client, each installation its own device); amended by ADR 250 (each connection a token with its own name, preset and ceiling)
- Date: 2026-09-27

Seeded from IMPLEMENTATION_BRIEF §2; accepted by the owner on 2026-09-27.

## Context

The Hermes AI agent must fully manage tasks through an MCP server: read, CRUD, run views, create views.

## Decision

Hermes runs as a full replica on the VPS with its own device identity. It holds the owner's keys.

## Consequences

Full read/write without an app backend. The VPS holds the owner's mnemonic, so it is stored in a file readable only by a dedicated system user, and decrypted data is never logged.

## Revisit if

—
