# Work Dashboard — design

Status: implemented, pre-release. This document records why the plugin is shaped the way it is,
so a reviewer can judge the code against intent rather than against taste.

## Problem

An engineer's morning starts in five places: Jira for assigned work, mail for anything that
arrived overnight, Teams for the conversations that matter, an internal check script for the
service they own, and the agent sessions Orca is running for them. Each has its own tab and its
own notification model. The cost is not the reading, it is the re-orientation: five context
switches before any work starts.

## Users

One person, on their own machine, who already uses Orca for their agent work. They are technical,
they own the credentials, and they do not want a hosted service in the middle.

## Goals

- One panel that answers "what changed since I last looked" across those five sources.
- Each source is optional. A missing credential costs one card, never the panel.
- Nothing leaves the machine except the calls to the services the user already uses.
- The panel reads in the user's language (English or Chinese).

## Non-goals

- Writing anything back. No transitions, no sending mail, no replying in Teams.
- Notifications, history, or analytics. It is a snapshot, not a feed reader.
- Multi-user or team deployment. Credentials are per-machine by design.
- Server-side anything. There is no backend.

## Architecture

```
panel.tsx  ──plugin.request──▶  worker.ts  ──▶  sources/*.ts  ──▶  Jira / Graph / orca CLI / file
   ▲                                │
   └──────── dashboard.changed ─────┘
```

Three layers, each with one job:

| Layer | File | Responsibility |
| --- | --- | --- |
| Panel | `src/panel.tsx` | render, tabs, credential form, locale detection |
| Worker | `src/worker.ts` | collect, cache, credential resolution, sign-in |
| Adapters | `src/sources/*.ts` | one external source each, returning `SourceResult` |

`src/protocol.ts` is the only contract between the first two. `src/i18n.ts` holds every
user-visible string. `src/runtime.ts` holds the Node access (CLI spawn, HTTP, file read) so the
adapters stay declarative.

### Data flow

1. The panel asks `dashboard.get` with its locale.
2. The worker resolves credentials (storage → secrets → environment) inside a guard, then runs
   every adapter in parallel, racing each against a 20s deadline.
3. Each adapter returns `{ status, items }`. A throw becomes an `error` status for that source
   alone.
4. Items are sorted newest-first and capped at 40; the panel renders the newest 25. The whole
   payload round-trips through JSON so optional fields stay absent instead of `undefined` (the
   host validates answers as JSON).
5. The result is cached for 3 minutes, keyed by locale, and posted to every open panel.

### Decisions

**Components panel plus a trusted worker.** The panel alone cannot spawn `orca` or hold tokens;
the worker alone cannot draw. The worker is `trusted-worker` execution, which the user approves
once, and it keeps every secret out of the renderer.

**One adapter per source.** The alternative — one collector function with branches — makes a
single broken credential fail the whole refresh. Per-adapter isolation is what lets the dashboard
degrade card by card.

**A local JSON snapshot instead of a bespoke integration.** The fifth card is whatever check the
user already runs, read from a file. Two shapes are accepted: a generic
`{ status, summary, items[] }` anyone can emit, and the monitor shape the original check already
produced. This is the difference between "supports your service" and "supports one service".

**Delegated auth first, app credentials second.** App-only tokens carry `roles`, not `scp`; a
registration with only delegated permissions returns an empty `roles` claim and 403s. So the
worker prefers a refresh token, falls back to client credentials, and only then to a pasted
one-hour token. The refresh token is rotated on every use.

**Locale travels with the request.** Status lines are generated in the worker, so the worker has
to know the language. Sending it per request beats storing it: the worker never holds a stale
language, and a request always gets its own. The panel reads Orca's locale when it mounts, so a
language switch lands the next time the panel is opened.

**Cache keyed by locale.** A cache that ignores locale serves stale text for up to three minutes
after a language switch. Both the finished dashboard and the in-flight collection carry the
language that produced them, so a request in the other language starts its own run.

**Fail fast on a dead source.** X was removed rather than kept as a broken card: the signed-in
CLI route needs `x.com`, which a corporate gateway can block, and the official API needs a key
plus a monthly quota. A card that always errors is worse than no card.

### Risks

- **Host API drift.** The manifest requires Orca `>=1.4.248`; the panel uses `Box`, which is
  catalog 4. A host below that renders nothing useful, and nothing checks `ui.has` at runtime.
- **Credential lifetime.** A delegated refresh token dies on password change or a new conditional
  access policy. The card says so and points at Settings; it cannot renew itself.
- **CLI dependency.** The Orca card shells out to `orca agent list` and `orca automations list`.
  If the binary is missing, that card reports it and the rest still works.
- **Endpoint drift.** Jira uses `/rest/api/3/search/jql` (the old `/search` endpoint is gone on
  Cloud). A Jira Server instance would need a different path.

## Verification

- `orca plugin validate .` — manifest and layout.
- `orca plugin test .` — worker, panel, the Jira/Graph/snapshot adapters, and both languages.
- `orca plugin check .` — renders the panel against the real worker.
- `orca plugin shot` — a PNG of the loaded panel, with its runtime errors listed.
- A live run against real Jira, Graph and Orca state before release.

## Release decisions

- **Where it lives.** GitHub public repo, tags `v0.1.x`, topic `orca-plugin`.
- **Screenshot.** Shipped, rendered from a synthetic dashboard so no real ticket, subject or chat
  reaches the repository. The fixture is not part of the plugin.
- **CI.** None. `orca plugin validate` and `orca plugin test` both need the Orca app, which is a
  desktop install; a workflow that fakes them would assert nothing. `CONTRIBUTING.md` asks
  contributors to run all three locally instead.
- **Maintenance.** Issues and pull requests are accepted; `CONTRIBUTING.md` lists the checks and
  the steps to add a source.
