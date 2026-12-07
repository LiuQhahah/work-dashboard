# Contributing

Issues and pull requests are welcome. This is a personal project, so replies may take a few days.

## Before you open an issue

- Check that the plugin is the cause: run `orca plugin validate .` and `orca plugin test .` from
  your checkout. If the tests fail, say which one and paste the output.
- Include your Orca version (`orca --version`) and your OS. The panel needs Orca 1.4.248 or newer.
- For a rendering problem, a screenshot helps more than a description. Redact ticket titles,
  subjects and anything else from your own accounts.

## Before you open a pull request

```sh
orca plugin validate .
orca plugin test .
orca plugin check .
```

All three must pass. `orca plugin test .` covers the worker, the panel and each adapter; a change
that adds a source needs a fixture test for it, the way `src/sources/graph.test.ts` does.

Keep a change to one concern. If a pull request adds a card and also refactors the worker, it will
be asked to split.

## Where things live

| Path | What it is |
| --- | --- |
| `orca-plugin.json` | the manifest: id, capabilities, the panel contribution |
| `src/panel.tsx` | the panel; Orca compiles the TSX on load, so there is no build step |
| `src/worker.ts` | collection, cache, credentials, sign-in |
| `src/sources/*.ts` | one adapter per data source |
| `src/i18n.ts` | every user-visible string, English and Chinese |
| `src/protocol.ts` | the panel ↔ worker contract |
| `docs/design/work-dashboard.md` | why it is shaped this way |

## Adding a source

1. Add the id to `SourceId` in `src/protocol.ts`.
2. Write `src/sources/<name>.ts` exporting a `Source`: a `label` key from `src/i18n.ts` and a
   `load(credentials, signal, locale)` that returns `{ status, items }`.
3. Register it in `SOURCES` in `src/worker.ts`.
4. Add its card to `Overview` in `src/panel.tsx`.
5. Add the strings to `src/i18n.ts` — both languages.
6. Add a fixture test next to it.
