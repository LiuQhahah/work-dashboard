# Work Dashboard

An [Orca](https://www.onorca.dev) plugin: one sidebar panel that collects the things you check
every morning — Jira, mail, Teams, a health snapshot from your own check script, and what Orca's
own agents and automations are doing — into a single screen.

![Work Dashboard](docs/screenshot.png)

Everything stays on your machine. Credentials live in Orca's encrypted secrets file, and the
worker only reads the sources you configure.

## What it shows

| Card | Where it comes from | What it needs |
| --- | --- | --- |
| **Orca activity** | `orca agent list`, `orca automations list` / `runs` | Nothing — works out of the box |
| **Service Health** | a JSON file your own check script writes | the file path |
| **Jira** | `GET /rest/api/3/search/jql`, two JQL queries: open issues assigned to me, and everything I touched in the last 24h | site URL, email, API token |
| **Mail** | Graph `mailFolders/inbox/messages` (unread only) | Microsoft 365 sign-in or app credentials |
| **Teams** | Graph `chats?$expand=lastMessagePreview` (last 14 days) | the same Microsoft 365 connection |

Each source is an independent adapter: if one is broken or unconfigured it costs you that card,
never the panel. The dashboard caches for 3 minutes and refreshes every 5 minutes while visible.

The UI follows Orca's language — English or Chinese.

## Requirements

Orca 1.4.248 or newer (the panel uses the components catalog). No build step, no dependencies to
install: Orca compiles the TSX and runs the worker itself.

## Install

```sh
orca plugin install LiuQhahah/work-dashboard
```

Or load a checkout as a development folder:

```sh
git clone https://github.com/LiuQhahah/work-dashboard
cd work-dashboard
orca plugin dev load .
```

Orca asks for approval the first time, because the plugin runs a worker process.

## Configure

Open the panel and go to **Settings**.

### Jira

Site URL, your login email, and an [API token](https://id.atlassian.com/manage-profile/security/api-tokens).
Jira Cloud is supported (the `/rest/api/3/search/jql` endpoint).

### Microsoft 365 (mail + Teams)

One connection powers both cards. Two ways:

- **Sign in as yourself (recommended).** Click *Connect Microsoft 365*, open the URL, type the
  code. The plugin stores a refresh token and renews access tokens on its own.
- **App credentials (app-only).** Paste the tenant ID, application ID and client secret from your
  admin. App-only only works with *application* permissions (`Mail.Read`, `Chat.Read.All`) that an
  admin has consented to; delegated-only registrations return an empty `roles` claim and 403.

A pasted access token also works as a one-hour stopgap.

### Service Health

Point it at a JSON file your own check writes. Two shapes are accepted.

The simple one — anything can produce this:

```json
{
  "status": "OK",
  "generated_at": "2026-12-07T03:33:54Z",
  "summary": "6 services enabled",
  "items": [
    { "title": "cron ran 6 companies", "detail": "0 failed", "tone": "success" },
    { "title": "one queue is backing up", "detail": "DLQ depth 12", "tone": "warning" }
  ]
}
```

`status` is `OK`, `WARN`, `CRITICAL` or `CREDENTIALS_EXPIRED`; `tone` is `success`, `neutral`,
`warning` or `danger`. A monitor-style shape with `enabled_count`, `cron`, `worker`, `orgs`,
`alarms` and `findings` is also understood, for checks that already emit one.

Leave the path empty and the card hides itself behind a one-line setup hint.

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for the checks to run
and how to add a source. `examples/snapshot.json` is a minimal snapshot for the Service Health card.

## Design

`docs/design/work-dashboard.md` records why the plugin is shaped the way it is: the three-layer
split, one adapter per source, delegated auth before app credentials, and the decisions that were
rejected along the way.

## Development

```sh
orca plugin validate .
orca plugin test .        # worker + panel tests, no build step
orca plugin check .       # renders the panel against the real worker
orca plugin dev watch .   # load this folder, follow logs and reloads
```

Layout:

```
orca-plugin.json      manifest: id, capabilities, the panel contribution
src/panel.tsx         the components panel (TSX, compiled by Orca on load)
src/worker.ts         the trusted worker: collection, cache, credentials
src/sources/*.ts      one adapter per data source
src/i18n.ts           every user-visible string, English and Chinese
src/protocol.ts       the panel <-> worker contract
```

## Privacy

- Secrets are stored with `secrets:own` in Orca's encrypted secrets file; the panel can only see
  whether a credential is set, never its value.
- The worker talks to `graph.microsoft.com`, your Jira site, and the local `orca` CLI. It sends
  nothing anywhere else.
- The manifest declares `agent:read` and `workspace:read` so the Orca card can read agent and
  workspace status.

## License

MIT — see [LICENSE](LICENSE).

---

## 中文说明

Orca 侧边栏里的一块工作台面板：把 Jira、邮件、Teams、你自己的巡检快照，以及 Orca 自身的
agent / 定时任务聚合成一屏，按来源分卡片，点条目直接打开原文。

- 界面跟随 Orca 的语言自动切换中英文。
- 凭证存放在 Orca 的加密 secrets 文件里，面板只能看到「是否已设置」。
- 每个来源是独立适配器，坏一个只影响一张卡片。

安装：

```sh
orca plugin install LiuQhahah/work-dashboard
# 或本地开发
orca plugin dev load .
```

配置：打开面板 → **设置**。Jira 填站点/邮箱/API token；Microsoft 365 点「连接 Microsoft 365」
走设备码登录（会自动续期），或用管理员给的应用凭证；「本地快照」填你自己的巡检 JSON 路径，
留空则这张卡只显示一句配置提示。
