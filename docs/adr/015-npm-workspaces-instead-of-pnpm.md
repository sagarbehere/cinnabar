# 015. npm workspaces instead of pnpm

- Status: accepted (by owner, 2026-09-27)
- Date: 2026-09-27

## Context

The brief (§3, §16, §20) specified a pnpm monorepo. The owner asked to use npm instead. ADR 014 is reserved for the Evolu spike results.

## Decision

- Use **npm workspaces** for the monorepo.
- Pin **Node 24.21.0** (latest LTS, "Krypton") via `.nvmrc`, `.node-version`, `engines` in the root `package.json`, and `engine-strict=true` in `.npmrc`.
- Use **npm 11.19.0**, the version bundled with Node 24. npm 12 exists, but we stay on the major bundled with the LTS.
- Every `pnpm <x>` in the brief becomes `npm run <x>`; per package: `npm run <x> -w @cinnabar/<pkg>`.

## Consequences

- We lose pnpm's strict `node_modules` layout, which blocks phantom (undeclared) dependencies. Mitigation: dependency-cruiser rules and eslint `import/no-extraneous-dependencies` per package.
- No `workspace:` protocol; internal dependencies are declared as `"*"`.
- `save-exact=true` in `.npmrc` keeps versions pinned.

## Revisit if

npm workspaces cause install, hoisting or performance problems that pnpm would avoid.
