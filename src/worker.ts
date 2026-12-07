// The plugin's worker: collects every source, caches the result and answers the panel.
// Orca transpiles this file when it loads; a save restarts it, so the cache is memory-only and
// credentials live in orca.storage / orca.secrets.
import type { OrcaWorkerApi } from 'orca/worker'
import {
  DEFAULT_CLIENT_ID,
  beginDeviceLogin,
  clientCredentialsToken,
  pollDeviceLogin,
  refreshAccessToken,
  type GraphAuth
} from './graph-auth'
import { t, type Locale } from './i18n'
import type {
  ConfigInput,
  Dashboard,
  DashboardConfig,
  DeviceLogin,
  FeedItem,
  ItemTone,
  LoginPoll,
  SourceStatus,
  Stat
} from './protocol'
import { envValue, readLoginShellVars, type Credentials } from './runtime'
import { mailSource, teamsSource } from './sources/graph'
import { jiraSource } from './sources/jira'
import { snapshotSource } from './sources/snapshot'
import { orcaSource } from './sources/orca'
import type { Source } from './sources/types'

/** The dashboard is rebuilt at most this often unless someone presses refresh. */
const TTL_MS = 3 * 60 * 1000
const SOURCE_TIMEOUT_MS = 20_000
const MAX_ITEMS = 40

const CONFIG_KEY = 'config'
const SECRET_JIRA = 'jiraToken'
/** A pasted access token, the fallback when no refresh token is stored. */
const SECRET_GRAPH_ACCESS = 'graphToken'
/** What device-code sign-in stores: renewable, so mail and Teams survive restarts. */
const SECRET_GRAPH_REFRESH = 'graphRefreshToken'
/** App-only sign-in: the registration's client secret. */
const SECRET_GRAPH_CLIENT = 'graphClientSecret'

const SOURCES: readonly Source[] = [orcaSource, snapshotSource, jiraSource, mailSource, teamsSource]

type StoredConfig = {
  jiraBaseUrl: string
  jiraEmail: string
  graphTenant: string
  graphClientId: string
  graphUser: string
  snapshotPath: string
}

const EMPTY_CONFIG: StoredConfig = {
  jiraBaseUrl: '',
  jiraEmail: '',
  graphTenant: '',
  graphClientId: '',
  graphUser: '',
  snapshotPath: ''
}

let cached: Dashboard | null = null
/** The language `cached` was built in: switching Orca's UI language must not serve stale text. */
let cachedLocale: Locale | null = null
/** The last UI language the panel asked for; background refreshes reuse it. */
let lastLocale: Locale = 'en'
let inFlight: { locale: Locale; promise: Promise<Dashboard> } | null = null
let graphAccess: { token: string; expiresAt: number; appOnly: boolean } | null = null
let pendingLogin: { deviceCode: string; expiresAt: number; auth: GraphAuth } | null = null

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

async function loadStoredConfig(orca: OrcaWorkerApi): Promise<StoredConfig> {
  const stored = await orca.storage.get(CONFIG_KEY)
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return { ...EMPTY_CONFIG }
  const record = stored as Record<string, unknown>
  return {
    jiraBaseUrl: text(record.jiraBaseUrl) || envValue('JIRA_URL') || '',
    jiraEmail: text(record.jiraEmail) || envValue('JIRA_EMAIL') || '',
    graphTenant: text(record.graphTenant),
    graphClientId: text(record.graphClientId),
    graphUser: text(record.graphUser),
    snapshotPath: text(record.snapshotPath) || envValue('SERVICE_HEALTH_JSON') || ''
  }
}

async function readSecret(orca: OrcaWorkerApi, key: string, envName: string): Promise<string> {
  const stored = await orca.secrets.get(key)
  if (stored && stored.trim() !== '') return stored.trim()
  return envValue(envName) ?? ''
}

async function graphAuth(orca: OrcaWorkerApi): Promise<GraphAuth> {
  const config = await loadStoredConfig(orca)
  return {
    tenant: config.graphTenant || envValue('TEAMS_TENANT_ID') || 'organizations',
    clientId: config.graphClientId || DEFAULT_CLIENT_ID
  }
}

/**
 * A usable Graph access token: the in-memory one, else one redeemed from the stored refresh
 * token (and the rotated refresh token is written back), else a pasted access token.
 */
async function graphToken(orca: OrcaWorkerApi): Promise<{ token: string; appOnly: boolean }> {
  if (graphAccess && graphAccess.expiresAt - 60_000 > Date.now()) {
    return { token: graphAccess.token, appOnly: graphAccess.appOnly }
  }
  // A delegated refresh token wins: it reads the person's own mail and chats. The client secret
  // is the fallback, and only works for the application permissions the app actually holds.
  const refresh = await orca.secrets.get(SECRET_GRAPH_REFRESH)
  if (refresh) {
    try {
      const tokens = await refreshAccessToken(await graphAuth(orca), refresh)
      graphAccess = { token: tokens.accessToken, expiresAt: tokens.expiresAt, appOnly: false }
      if (tokens.refreshToken && tokens.refreshToken !== refresh) {
        await orca.secrets.set(SECRET_GRAPH_REFRESH, tokens.refreshToken)
      }
      return { token: tokens.accessToken, appOnly: false }
    } catch (error) {
      graphAccess = null
      orca.log(`graph refresh failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  const clientSecret = await orca.secrets.get(SECRET_GRAPH_CLIENT)
  if (clientSecret) {
    try {
      const tokens = await clientCredentialsToken(await graphAuth(orca), clientSecret)
      graphAccess = { token: tokens.accessToken, expiresAt: tokens.expiresAt, appOnly: true }
      return { token: tokens.accessToken, appOnly: true }
    } catch (error) {
      graphAccess = null
      orca.log(`graph app token failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return { token: await readSecret(orca, SECRET_GRAPH_ACCESS, 'MSGRAPH_ACCESS_TOKEN'), appOnly: false }
}

async function loadCredentials(orca: OrcaWorkerApi): Promise<Credentials> {
  const config = await loadStoredConfig(orca)
  const graph = await graphToken(orca)
  return {
    jiraBaseUrl: config.jiraBaseUrl,
    jiraEmail: config.jiraEmail,
    jiraToken: await readSecret(orca, SECRET_JIRA, 'JIRA_API_TOKEN'),
    graphToken: graph.token,
    // Only app-only calls address a mailbox by UPN; delegated ones use `/me`.
    graphUser: graph.appOnly ? config.graphUser || config.jiraEmail : '',
    snapshotPath: config.snapshotPath,
  }
}

function toneForState(status: SourceStatus): ItemTone {
  if (status.state === 'ok') return status.count > 0 ? 'accent' : 'neutral'
  if (status.state === 'needs-config') return 'warning'
  if (status.state === 'warning') return 'warning'
  return 'danger'
}

function buildStats(sources: readonly SourceStatus[]): Stat[] {
  return sources.map((status) => ({
    label: status.label,
    value: status.state === 'ok' ? String(status.count) : '—',
    tone: toneForState(status)
  }))
}

function sortItems(items: FeedItem[]): FeedItem[] {
  return [...items]
    .sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
    .slice(0, MAX_ITEMS)
}

const NO_CREDENTIALS: Credentials = {
  jiraBaseUrl: '',
  jiraEmail: '',
  jiraToken: '',
  graphToken: '',
  graphUser: '',
  snapshotPath: ''
}

async function collect(orca: OrcaWorkerApi, locale: Locale): Promise<Dashboard> {
  // A credential store that refuses to answer costs the cards that need it, not the dashboard.
  let credentials: Credentials = NO_CREDENTIALS
  try {
    credentials = await loadCredentials(orca)
  } catch (error) {
    orca.log(`credentials unavailable: ${error instanceof Error ? error.message : String(error)}`)
  }
  const results = await Promise.all(
    SOURCES.map(async (source) => {
      const signal = AbortSignal.timeout(SOURCE_TIMEOUT_MS)
      const deadline = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('source timed out')), {
          once: true
        })
      })
      const work = source.load(credentials, signal, locale)
      // A source that loses the race must not surface as an unhandled rejection.
      work.catch(() => undefined)
      try {
        return await Promise.race([work, deadline])
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          status: { id: source.id, label: source.label, state: 'error' as const, count: 0, message },
          items: [] as FeedItem[]
        }
      }
    })
  )
  const sources = results.map((result) => result.status)
  const items = sortItems(results.flatMap((result) => result.items))
  // Round-trip through JSON so optional fields stay absent instead of `undefined`: the host
  // validates every answer as a JSON value.
  const dashboard = JSON.parse(
    JSON.stringify({ generatedAt: Date.now(), sources, items, stats: buildStats(sources) })
  ) as Dashboard
  cached = dashboard
  cachedLocale = locale
  return dashboard
}

async function refresh(orca: OrcaWorkerApi, locale: Locale): Promise<Dashboard> {
  if (inFlight && inFlight.locale === locale) return inFlight.promise
  const promise = collect(orca, locale)
    .then((dashboard) => {
      orca.panels.post('dashboard.changed', { dashboard })
      return dashboard
    })
    .finally(() => {
      inFlight = null
    })
  inFlight = { locale, promise }
  return promise
}

async function current(orca: OrcaWorkerApi, locale: Locale): Promise<Dashboard> {
  if (cached && cachedLocale === locale && Date.now() - cached.generatedAt < TTL_MS) return cached
  return refresh(orca, locale)
}

async function configView(orca: OrcaWorkerApi): Promise<DashboardConfig> {
  const config = await loadStoredConfig(orca)
  const [jiraToken, graphAccessToken, graphRefresh, graphClientSecret] = await Promise.all([
    readSecret(orca, SECRET_JIRA, 'JIRA_API_TOKEN'),
    readSecret(orca, SECRET_GRAPH_ACCESS, 'MSGRAPH_ACCESS_TOKEN'),
    orca.secrets.get(SECRET_GRAPH_REFRESH),
    orca.secrets.get(SECRET_GRAPH_CLIENT)
  ])
  const hasRefresh = Boolean(graphRefresh && graphRefresh.trim() !== '')
  const hasClient = Boolean(graphClientSecret && graphClientSecret.trim() !== '')
  const graphConnected = hasRefresh || hasClient
  return {
    jiraBaseUrl: config.jiraBaseUrl,
    jiraEmail: config.jiraEmail,
    jiraTokenSet: jiraToken !== '',
    graphTokenSet: graphConnected || graphAccessToken !== '',
    graphConnected,
    graphMode: hasRefresh ? 'user' : hasClient ? 'app' : 'none',
    // Only app-only calls address a mailbox; delegated ones read `/me`.
    graphUser: hasRefresh ? '' : config.graphUser || config.jiraEmail,
    snapshotPath: config.snapshotPath,
    graphTenant: config.graphTenant || envValue('TEAMS_TENANT_ID') || '',
    graphClientId: config.graphClientId
  }
}

async function saveConfig(orca: OrcaWorkerApi, input: ConfigInput): Promise<void> {
  const currentConfig = await loadStoredConfig(orca)
  const next: StoredConfig = {
    jiraBaseUrl: input.jiraBaseUrl ?? currentConfig.jiraBaseUrl,
    jiraEmail: input.jiraEmail ?? currentConfig.jiraEmail,
    graphTenant: input.graphTenant ?? currentConfig.graphTenant,
    graphClientId: input.graphClientId ?? currentConfig.graphClientId,
    graphUser: input.graphUser ?? currentConfig.graphUser,
    snapshotPath: input.snapshotPath ?? currentConfig.snapshotPath
  }
  await orca.storage.set(CONFIG_KEY, next)
  const secrets: readonly [string | undefined, string][] = [
    [input.jiraToken, SECRET_JIRA],
    [input.graphToken, SECRET_GRAPH_ACCESS],
    [input.graphClientSecret, SECRET_GRAPH_CLIENT]
  ]
  for (const [value, key] of secrets) {
    if (value === undefined) continue
    const trimmed = value.trim()
    if (trimmed === '') await orca.secrets.delete(key)
    else await orca.secrets.set(key, trimmed)
  }
  if (input.graphToken !== undefined || input.graphClientSecret !== undefined) graphAccess = null
}

/** The only shell variables the import reads, and where each one lands. */
const SHELL_PLAIN: readonly (readonly [string, keyof StoredConfig])[] = [
  ['JIRA_URL', 'jiraBaseUrl'],
  ['JIRA_EMAIL', 'jiraEmail'],
]

const SHELL_SECRETS: readonly (readonly [string, string])[] = [
  ['JIRA_API_TOKEN', SECRET_JIRA],
  ['MSGRAPH_ACCESS_TOKEN', SECRET_GRAPH_ACCESS],
]

async function importFromShell(orca: OrcaWorkerApi): Promise<{
  config: DashboardConfig
  imported: string[]
  dashboard: Dashboard
}> {
  const names = [...SHELL_PLAIN.map(([name]) => name), ...SHELL_SECRETS.map(([name]) => name)]
  const values = await readLoginShellVars(names)
  const imported: string[] = []
  const next: StoredConfig = { ...(await loadStoredConfig(orca)) }
  for (const [name, field] of SHELL_PLAIN) {
    const value = values[name]
    if (!value) continue
    next[field] = value
    imported.push(name)
  }
  await orca.storage.set(CONFIG_KEY, next)
  for (const [name, key] of SHELL_SECRETS) {
    const value = values[name]
    if (!value) continue
    await orca.secrets.set(key, value)
    imported.push(name)
  }
  graphAccess = null
  const dashboard = await refresh(orca, lastLocale)
  return { config: await configView(orca), imported, dashboard }
}

async function beginLogin(orca: OrcaWorkerApi, _locale: Locale): Promise<DeviceLogin> {
  const auth = await graphAuth(orca)
  const login = await beginDeviceLogin(auth)
  pendingLogin = { deviceCode: login.deviceCode, expiresAt: login.expiresAt, auth }
  return {
    userCode: login.userCode,
    verificationUri: login.verificationUri,
    expiresAt: login.expiresAt,
    intervalSeconds: login.intervalSeconds,
    message: login.message
  }
}

const LOGIN_ERROR_KEYS = {
  expired: 'login.expired',
  declined: 'login.declined',
  invalid: 'login.invalid'
} as const

async function pollLogin(orca: OrcaWorkerApi, locale: Locale): Promise<LoginPoll> {
  if (!pendingLogin) return { status: 'error', message: t(locale, 'login.startFirst') }
  if (pendingLogin.expiresAt < Date.now()) {
    pendingLogin = null
    return { status: 'error', message: t(locale, 'login.expired') }
  }
  const outcome = await pollDeviceLogin(pendingLogin.auth, pendingLogin.deviceCode)
  if (outcome.status === 'pending') return { status: 'pending', message: t(locale, 'settings.waiting') }
  if (outcome.status === 'error') {
    pendingLogin = null
    const key = LOGIN_ERROR_KEYS[outcome.code as keyof typeof LOGIN_ERROR_KEYS]
    return {
      status: 'error',
      message: key ? t(locale, key) : t(locale, 'login.failed', { reason: outcome.detail })
    }
  }
  await orca.secrets.set(SECRET_GRAPH_REFRESH, outcome.tokens.refreshToken)
  graphAccess = { token: outcome.tokens.accessToken, expiresAt: outcome.tokens.expiresAt, appOnly: false }
  pendingLogin = null
  const dashboard = await refresh(orca, lastLocale)
  return { status: 'done', message: '已连接', config: await configView(orca), dashboard }
}

async function logout(orca: OrcaWorkerApi): Promise<{ config: DashboardConfig }> {
  await orca.secrets.delete(SECRET_GRAPH_REFRESH)
  await orca.secrets.delete(SECRET_GRAPH_ACCESS)
  await orca.secrets.delete(SECRET_GRAPH_CLIENT)
  graphAccess = null
  pendingLogin = null
  cached = null
  return { config: await configView(orca) }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('dashboard.get', ({ locale }) => {
    lastLocale = locale
    return current(orca, locale)
  })
  orca.panels.handle('dashboard.refresh', ({ locale }) => {
    lastLocale = locale
    return refresh(orca, locale)
  })
  orca.panels.handle('config.get', () => configView(orca))
  orca.panels.handle('config.save', async (input) => {
    await saveConfig(orca, input)
    const dashboard = await refresh(orca, lastLocale)
    return { config: await configView(orca), dashboard }
  })
  orca.panels.handle('config.importFromShell', () => importFromShell(orca))
  orca.panels.handle('graph.beginLogin', ({ locale }) => beginLogin(orca, locale))
  orca.panels.handle('graph.pollLogin', ({ locale }) => pollLogin(orca, locale))
  orca.panels.handle('graph.logout', () => logout(orca))
  orca.log('work-dashboard worker started')
}
