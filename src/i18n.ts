// Every user-visible string lives here, in English and Chinese. The panel picks the language from
// Orca's UI locale and sends it with each request, so the worker's status lines match the panel.
export type Locale = 'en' | 'zh'

type Entry = readonly [en: string, zh: string]

const MESSAGES = {
  // Panel chrome
  'panel.title': ['Work Dashboard', '工作台'],
  'panel.updated': ['Updated', '更新于'],
  'panel.loading': ['Loading', '正在加载'],
  'panel.refresh': ['Refresh', '刷新'],
  'panel.refreshing': ['Refreshing', '刷新中'],
  'panel.refreshFailed': ['Refresh failed', '刷新失败'],
  'panel.firstLoad': [
    'The first collection reads Jira, Graph and Orca on this machine; it takes a few seconds',
    '第一次收集要读取 Jira、Graph 和 Orca 本机状态，大约十几秒'
  ],
  'panel.tabsLabel': ['Dashboard view', '工作台视图'],
  'panel.tab.overview': ['Overview', '总览'],
  'panel.tab.sources': ['Sources', '来源'],
  'panel.tab.settings': ['Settings', '设置'],
  'panel.empty': ['Nothing yet', '暂无内容'],
  'panel.noData': ['No data yet', '还没有数据'],
  'panel.expand': ['Show the other {count}', '展开其余 {count} 条'],
  'panel.footer': [
    'Cards group by source; a row opens the original in your browser. Refreshes every 5 minutes.',
    '卡片按来源聚合，点条目会在浏览器打开原文；每 5 分钟自动刷新一次。'
  ],
  'panel.collecting': ['Collecting every source', '正在收集各个来源'],

  // Source states
  'state.ok': ['OK', '正常'],
  'state.needs-config': ['Needs setup', '待配置'],
  'state.warning': ['Warning', '告警'],
  'state.error': ['Error', '出错'],

  // Source table
  'sources.tableLabel': ['Source health', '来源状态'],
  'sources.column.source': ['Source', '来源'],
  'sources.column.state': ['State', '状态'],
  'sources.column.count': ['Items', '条数'],
  'sources.column.message': ['Detail', '说明'],

  // Settings
  'settings.secrets.title': ['Credentials stay on this machine', '凭证只存在本机'],
  'settings.secrets.body': [
    'Tokens go into Orca’s encrypted secrets file. You can also use the environment variables JIRA_API_TOKEN and MSGRAPH_ACCESS_TOKEN.',
    '令牌写进 Orca 的加密 secrets 文件；也可以改用环境变量 JIRA_API_TOKEN / MSGRAPH_ACCESS_TOKEN。'
  ],
  'settings.jira': ['Jira', 'Jira'],
  'settings.jiraSite': ['Site URL', '站点地址'],
  'settings.jiraEmail': ['Login email', '登录邮箱'],
  'settings.jiraToken': ['API token', 'API token'],
  'settings.tokenSet': ['Set — leave empty to keep it', '已设置，留空表示不修改'],
  'settings.microsoft': ['Microsoft 365 (mail + Teams)', 'Microsoft 365（邮件 + Teams）'],
  'settings.connect': ['Connect Microsoft 365', '连接 Microsoft 365'],
  'settings.connectedApp': ['Connected (app credentials)', '已连接（应用凭证）'],
  'settings.connectedUser': ['Connected (your account)', '已连接（个人授权）'],
  'settings.disconnect': ['Disconnect', '断开'],
  'settings.msHint': [
    'Sign in once in the browser; the plugin keeps a refresh token and renews it for you',
    '用浏览器登录一次，插件保存 refresh token，之后自动续期'
  ],
  'settings.msAppHint': [
    'Acts on {user}; needs the Mail.Read and Chat.Read.All application permissions',
    '作用于 {user}；需要管理员授予 Mail.Read、Chat.Read.All 应用权限'
  ],
  'settings.loginTitle': ['Finish signing in', '在浏览器里完成登录'],
  'settings.loginBody': ['Open {url} and enter this code:', '打开 {url}，输入下面的代码：'],
  'settings.openBrowser': ['Open in browser', '在浏览器打开'],
  'settings.doneSigningIn': ['I finished signing in', '我已完成授权'],
  'settings.waiting': ['Waiting for approval…', '等待授权…'],
  'settings.waitingHint': [
    'The card fills in as soon as you approve; tokens renew on their own',
    '授权完成后会自动连上，刷新 token 也会自动续期'
  ],
  'settings.accessToken': ['Or paste a Graph access token (valid one hour)', '或直接粘贴 Graph access token（一小时有效）'],
  'settings.appOnly': ['App credentials (app-only)', '应用凭证（app-only）'],
  'settings.appOnlyDesc': ['Tenant ID, Application ID and secret from your admin', '管理员给的 Tenant ID、Application ID 和 Secret'],
  'settings.tenant': ['Tenant ID', 'Tenant ID'],
  'settings.appId': ['Application ID', 'Application ID'],
  'settings.secret': ['Client secret', 'Secret'],
  'settings.upn': ['Mailbox / UPN', '作用的邮箱 / UPN'],
  'settings.appHint': [
    'app-only only uses application permissions: an admin must grant Mail.Read and Chat.Read.All and consent.',
    'app-only 只认「应用权限」，需要管理员在 API 权限里授予 Mail.Read、Chat.Read.All 并同意。'
  ],
  'settings.save': ['Save and refresh', '保存并刷新'],
  'settings.saving': ['Saving…', '保存中…'],
  'settings.reset': ['Reset form', '重置表单'],
  'settings.clearTokens': ['Clear saved tokens', '清除已保存的令牌'],
  'settings.clearTokensHint': [
    'Removes the stored Jira token, Graph token and client secret. The form above is unaffected.',
    '清掉已保存的 Jira token、Graph token 和客户端密钥，不影响上面填的内容。'
  ],
  'login.startFirst': ['Click “Connect Microsoft 365” first', '请先点「连接 Microsoft 365」'],
  'login.expired': ['The sign-in code expired; start again', '设备码已过期，请重新开始连接'],
  'login.declined': ['Authorization was declined', '授权被拒绝'],
  'login.invalid': ['The code is no longer valid; start again', '授权码已失效，请重新开始连接'],
  'login.failed': ['Sign-in failed: {reason}', '登录失败：{reason}'],
  'settings.snapshot': ['Local snapshot', '本地快照'],
  'settings.snapshotPath': ['JSON file path', 'JSON 文件路径'],
  'settings.snapshotHint': [
    'Point it at a file your own check writes: { status, generated_at, summary, items[] }.',
    '指向你自己的巡检脚本写出的 JSON：{ status, generated_at, summary, items[] }。'
  ],

  // Orca card
  'orca.label': ['Orca activity', 'Orca 活动'],
  'orca.busy': ['{count} agent(s) running or waiting on you', '{count} 个 agent 正在运行或等你处理'],
  'orca.idle': ['No agents running right now', '当前没有进行中的 agent'],
  'orca.automation': ['Automation · {status}', '定时任务 · {status}'],
  'orca.run.running': ['running', '运行中'],
  'orca.run.queued': ['queued', '排队中'],
  'orca.run.succeeded': ['succeeded', '成功'],
  'orca.run.completed': ['completed', '完成'],
  'orca.run.failed': ['failed', '失败'],
  'orca.run.dispatch_failed': ['dispatch failed', '派发失败'],
  'orca.run.skipped_precheck': ['skipped', '已跳过'],
  'orca.run.cancelled': ['cancelled', '已取消'],
  'orca.run.none': ['no runs', '没有运行记录'],
  'orca.state.working': ['working', '运行中'],
  'orca.state.blocked': ['needs approval', '等待授权'],
  'orca.state.waiting': ['waiting for input', '等待输入'],
  'orca.state.done': ['done', '已完成'],

  // Jira card
  'jira.label': ['Jira', 'Jira'],
  'jira.summary': [
    '{mine} open assigned to me · {today} changed in the last 24h',
    '{mine} 个未完成指派给我 · 过去 24h 有 {today} 个变动'
  ],
  'jira.needConfig': ['Set the Jira site, email and API token in Settings', '在「设置」里填 Jira 站点、邮箱和 API token'],
  'jira.badToken': ['Jira rejected the token; generate a new API token and paste it in Settings', 'Jira 令牌被拒绝，重新生成 API token 后粘贴到设置里'],

  // Mail card
  'mail.label': ['Mail', '邮件'],
  'mail.summary': ['{count} unread (of the last 25)', '{count} 封未读（最近 25 封里）'],
  'mail.empty': ['No unread mail', '收件箱没有未读'],
  'mail.needConfig': ['Click “Connect Microsoft 365” in Settings', '在「设置」里点「连接 Microsoft 365」'],
  'mail.expired': ['The Microsoft 365 sign-in expired; reconnect in Settings', 'Microsoft 365 授权已失效，到「设置」里重新连接'],
  'mail.forbiddenApp': [
    'App credentials lack the Mail.Read application permission (admin consent needed)',
    '应用凭证缺少 Mail.Read 应用权限（需要管理员授予 admin consent）'
  ],
  'mail.high': ['High priority', '高优先级'],
  'mail.unread': ['Unread', '未读'],

  // Teams card
  'teams.label': ['Teams', 'Teams'],
  'teams.summary': ['{count} chat(s) active in the last 14 days', '最近 14 天有 {count} 个会话有动静'],
  'teams.empty': ['No chat activity in 14 days', '最近 14 天没有新消息'],
  'teams.needConfig': ['Teams shares the Microsoft 365 connection with mail', 'Teams 和邮件共用同一个 Microsoft 365 连接'],
  'teams.forbiddenApp': [
    'App credentials lack the Chat.Read.All application permission (admin consent needed)',
    '应用凭证缺少 Chat.Read.All 应用权限（需要管理员授予 admin consent）'
  ],
  'teams.forbiddenUser': ['This connection lacks Chat.Read; connect again', '这个连接缺少 Chat.Read 权限，重新连接一次'],
  'teams.oneOnOne': ['1:1 chat', '一对一聊天'],
  'teams.group': ['Group chat', '群聊'],

  // Snapshot card
  'snapshot.label': ['Service Health', '服务健康'],
  'snapshot.needPath': ['Set the JSON path of your own check in Settings', '在「设置」里填你自己的巡检 JSON 路径'],
  'snapshot.missing': ['No snapshot yet at {path}', '还没有巡检结果：{path}'],
  'snapshot.hint': ['Run your check script, then refresh', '先运行你的巡检脚本，再刷新'],
  'snapshot.noStatus': ['Unknown', '未知'],
  'snapshot.status.OK': ['OK', '正常'],
  'snapshot.status.WARN': ['Warning', '有告警'],
  'snapshot.status.CRITICAL': ['Critical', '严重'],
  'snapshot.status.CREDENTIALS_EXPIRED': ['Credentials expired', '凭证过期'],
  'snapshot.summary': ['{enabled} enabled · {sent} sent', '{enabled} 家启用 · {sent} 封已发送'],
  'snapshot.expired': ['Refresh the credentials, then run the check again', '刷新凭证后重跑巡检'],
  'snapshot.cron': ['cron {time} · {companies} companies', 'cron {time} · {companies} 家'],
  'snapshot.cronDetail': ['{runs} run(s) in 24h · {failed} failed', '过去 24h 共 {runs} 次 · {failed} 失败'],
  'snapshot.cronMeta': ['Last cron run', '最近一次 cron'],
  'snapshot.worker': ['worker · {scope} users', 'worker · {scope} 个用户'],
  'snapshot.workerDetail': ['sent {sent} / failed {failed} · errors {errors}', '发送 {sent} / 失败 {failed} · error {errors}'],
  'snapshot.workerMeta': ['Last 24h', '过去 24h'],
  'snapshot.next': ['Next reminder {date} · {name}', '下次提醒 {date} · {name}'],
  'snapshot.nextDetail': ['in {days} days', '{days} 天后'],
  'snapshot.nextMeta': ['From start date + interval', '按开启日+周期推算'],
  'snapshot.alarms': ['{count} alarm(s) not OK', '{count} 个告警不是 OK'],
  'snapshot.alarmsMeta': ['CloudWatch alarms', 'CloudWatch 告警'],
  'snapshot.needsAttention': ['Needs attention', '需要关注'],
  'snapshot.expiredMessage': [
    'Credentials expired: refresh them, then run the check again',
    '凭证过期：刷新凭证后重跑巡检'
  ],
  'snapshot.warnMessage': ['{count} item(s) need attention · {enabled} enabled', '{count} 项需要关注 · {enabled} 家启用'],
  'snapshot.okMessage': ['{enabled} enabled · cron {runs} · sent {sent}', '{enabled} 家启用 · cron {runs} 次 · 发送 {sent}']
} as const satisfies Record<string, Entry>

export type MessageKey = keyof typeof MESSAGES

/** Fills `{name}` placeholders; unknown keys fall back to the key itself. */
export function t(
  locale: Locale,
  key: MessageKey,
  params?: Readonly<Record<string, string | number>>
): string {
  const entry = MESSAGES[key] as Entry | undefined
  const template = entry ? entry[locale === 'zh' ? 1 : 0] : key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name]
    return value === undefined ? match : String(value)
  })
}

/** Orca reports a BCP-47 locale; anything starting with `zh` reads as Chinese. */
export function localeFrom(value: string | undefined): Locale {
  return value && value.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}
