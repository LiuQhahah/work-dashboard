# Work Dashboard

An [Orca](https://www.onorca.dev) plugin: one sidebar panel that collects Jira, mail, Teams, a
health snapshot from your own check script, and Orca's own agents and automations. `README.md`
covers install, configuration and the snapshot format.

## Layout

```
orca-plugin.json      manifest: id, capabilities, the panel contribution
src/panel.tsx         the components panel (TSX, compiled by Orca on load)
src/worker.ts         the trusted worker: collection, cache, credentials
src/sources/*.ts      one adapter per data source
src/i18n.ts           every user-visible string, English and Chinese
src/protocol.ts       the panel <-> worker contract
```

## Checks

There is no build step. Run these before calling a change done:

```sh
orca plugin validate .   # manifest and file layout
orca plugin test .       # worker + panel + adapter tests
orca plugin check .      # renders the panel against the real worker
```

`orca plugin shot <plugin-key>` renders the loaded panel to a PNG.

## Agent skills

### Issue tracker

Issues live as markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage roles, each label string equal to its name. See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
