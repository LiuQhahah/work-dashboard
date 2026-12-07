// The dashboard panel: one card per source, a source health table and the credential form.
// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  env,
  Grid,
  Heading,
  Input,
  List,
  ListItem,
  plugin,
  read,
  RelativeTime,
  Row,
  Separator,
  set,
  shell,
  Spinner,
  Stack,
  Tab,
  Table,
  Tabs,
  Text,
  type IconName,
  type PanelContext
} from 'orca'
import { localeFrom, t, type Locale, type MessageKey } from './i18n'
import type {
  ConfigInput,
  Dashboard,
  DashboardConfig,
  DeviceLogin,
  FeedItem,
  SourceId
} from './protocol'

const dashboard = atom<Dashboard | null>(null)
const config = atom<DashboardConfig | null>(null)
const loading = atom(false)
const saving = atom(false)
const error = atom('')
const tab = atom('overview')
const locale = atom<Locale>(localeFrom(env.locale))

const jiraBaseUrl = atom('')
const jiraEmail = atom('')
const jiraToken = atom('')
const graphToken = atom('')
const graphTenant = atom('')
const graphClientId = atom('')
const graphClientSecret = atom('')
const graphUser = atom('')
const snapshotPath = atom('')

const login = atom<DeviceLogin | null>(null)
const loginMessage = atom('')
const polling = atom(false)

let pollTimer: ReturnType<typeof setInterval> | null = null

const SOURCE_ICONS: Record<SourceId, IconName> = {
  orca: 'agent',
  snapshot: 'activity',
  jira: 'flag',
  mail: 'file-text',
  teams: 'blocks'
}

const STATE_KEYS: Record<string, MessageKey> = {
  ok: 'state.ok',
  'needs-config': 'state.needs-config',
  warning: 'state.warning',
  error: 'state.error'
}

const STATE_TONES: Record<string, 'success' | 'warning' | 'danger'> = {
  ok: 'success',
  'needs-config': 'warning',
  warning: 'warning',
  error: 'danger'
}

function lang(): Locale {
  return read(locale)
}

function stopPolling(): void {
  if (pollTimer !== null) clearInterval(pollTimer)
  pollTimer = null
  set(polling, false)
}

async function refresh(): Promise<void> {
  set(loading, true)
  set(error, '')
  try {
    set(
      dashboard,
      await plugin.request('dashboard.refresh', { locale: lang() }, { timeoutMs: 90_000 })
    )
  } catch (failure) {
    set(error, failure instanceof Error ? failure.message : String(failure))
  } finally {
    set(loading, false)
  }
}

async function loadConfig(): Promise<void> {
  const view = await plugin.request('config.get')
  set(config, view)
  set(jiraBaseUrl, view.jiraBaseUrl)
  set(jiraEmail, view.jiraEmail)
  set(graphTenant, view.graphTenant)
  set(graphClientId, view.graphClientId)
  set(graphUser, view.graphUser)
  set(snapshotPath, view.snapshotPath)
  set(jiraToken, '')
  set(graphToken, '')
  set(graphClientSecret, '')
}

async function save(): Promise<void> {
  set(saving, true)
  set(error, '')
  try {
    const payload: ConfigInput = {
      jiraBaseUrl: read(jiraBaseUrl),
      jiraEmail: read(jiraEmail),
      graphTenant: read(graphTenant) || undefined,
      graphClientId: read(graphClientId) || undefined,
      graphUser: read(graphUser) || undefined,
      snapshotPath: read(snapshotPath)
    }
    // An empty field means "unchanged", never "delete": the placeholders promise that.
    const secrets: readonly [string, 'jiraToken' | 'graphToken' | 'graphClientSecret'][] = [
      [read(jiraToken), 'jiraToken'],
      [read(graphToken), 'graphToken'],
      [read(graphClientSecret), 'graphClientSecret']
    ]
    for (const [value, field] of secrets) {
      if (value.trim() !== '') payload[field] = value
    }
    const answer = await plugin.request('config.save', payload, { timeoutMs: 90_000 })
    set(config, answer.config)
    set(dashboard, answer.dashboard)
    set(jiraToken, '')
    set(graphToken, '')
    set(graphClientSecret, '')
  } catch (failure) {
    set(error, failure instanceof Error ? failure.message : String(failure))
  } finally {
    set(saving, false)
  }
}

async function pollLogin(): Promise<void> {
  try {
    const answer = await plugin.request('graph.pollLogin', { locale: lang() }, { timeoutMs: 40_000 })
    if (answer.status === 'pending') {
      set(loginMessage, t(lang(), 'settings.waiting'))
      return
    }
    stopPolling()
    if (answer.status === 'done') {
      set(login, null)
      set(loginMessage, '')
      if (answer.config) set(config, answer.config)
      if (answer.dashboard) set(dashboard, answer.dashboard)
      return
    }
    set(login, null)
    set(loginMessage, answer.message ?? '')
  } catch (failure) {
    stopPolling()
    set(login, null)
    set(loginMessage, failure instanceof Error ? failure.message : String(failure))
  }
}

async function beginLogin(): Promise<void> {
  set(loginMessage, '')
  set(polling, true)
  try {
    const started = await plugin.request('graph.beginLogin', { locale: lang() }, { timeoutMs: 40_000 })
    set(login, started)
    set(loginMessage, t(lang(), 'settings.waiting'))
    stopPolling()
    pollTimer = setInterval(() => void pollLogin(), Math.max(5, started.intervalSeconds) * 1000)
    ;(pollTimer as unknown as { unref?: () => void }).unref?.()
  } catch (failure) {
    set(polling, false)
    set(loginMessage, failure instanceof Error ? failure.message : String(failure))
  }
}

async function clearTokens(): Promise<void> {
  set(saving, true)
  set(error, '')
  try {
    const answer = await plugin.request(
      'config.save',
      { jiraToken: '', graphToken: '', graphClientSecret: '' },
      { timeoutMs: 90_000 }
    )
    set(config, answer.config)
    set(dashboard, answer.dashboard)
    set(jiraToken, '')
    set(graphToken, '')
    set(graphClientSecret, '')
  } catch (failure) {
    set(error, failure instanceof Error ? failure.message : String(failure))
  } finally {
    set(saving, false)
  }
}

async function disconnect(): Promise<void> {
  const answer = await plugin.request('graph.logout')
  set(config, answer.config)
  set(loginMessage, '')
}

function open(item: FeedItem): void {
  if (!item.url) return
  void shell.openExternal(item.url).catch(() => undefined)
}

/** Runs once before the first render; what it pushes to `subscriptions` ends with the panel. */
export function setup(ctx: PanelContext): void {
  set(locale, localeFrom(env.locale))
  ctx.subscriptions.push(
    plugin.on('dashboard.changed', (payload) => set(dashboard, payload.dashboard))
  )
  void plugin
    .request('dashboard.get', { locale: lang() }, { timeoutMs: 90_000 })
    .then(
      (value) => set(dashboard, value),
      (failure: unknown) =>
        set(error, failure instanceof Error ? failure.message : String(failure))
    )
  void loadConfig().catch(() => undefined)

  const timer = setInterval(() => {
    if (!read(ctx.visible)) return
    void plugin
      .request('dashboard.refresh', { locale: lang() }, { timeoutMs: 90_000 })
      .then(
        (value) => set(dashboard, value),
        () => undefined
      )
  }, 5 * 60 * 1000)
  // Under `orca plugin test` this timer would otherwise hold the Node process open.
  ;(timer as unknown as { unref?: () => void }).unref?.()
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) })
}

function ItemRow({ item, icon }: { item: FeedItem; icon: IconName }) {
  return (
    <ListItem
      title={item.title}
      description={[item.meta, item.subtitle].filter(Boolean).join(' · ')}
      icon={icon}
      onPress={item.url ? () => open(item) : undefined}
    />
  )
}

function SourceCard({ id }: { id: SourceId }) {
  const value = read(dashboard)
  const language = lang()
  if (!value) return null
  const status = value.sources.find((entry) => entry.id === id)
  if (!status) return null
  const all = value.items.filter((item) => item.source === id)
  const shown = all.slice(0, 5)
  const rest = all.slice(5, 25)
  const icon = SOURCE_ICONS[id]
  return (
    <Card title={status.label}>
      <Stack gap="sm">
        <Row gap="xs" align="center">
          <Badge tone={STATE_TONES[status.state] ?? 'neutral'}>
            {t(language, STATE_KEYS[status.state] ?? 'state.error')}
          </Badge>
          <Text size="xs" muted>
            {status.message ?? `${status.count}`}
          </Text>
        </Row>
        {shown.length === 0 ? (
          <Text size="xs" muted>
            {t(language, 'panel.empty')}
          </Text>
        ) : (
          <List label={status.label}>
            {shown.map((item) => (
              <ItemRow key={item.id} item={item} icon={icon} />
            ))}
          </List>
        )}
        {rest.length > 0 ? (
          <Collapsible title={t(language, 'panel.expand', { count: rest.length })}>
            <List label={`${status.label} +`}>
              {rest.map((item) => (
                <ItemRow key={item.id} item={item} icon={icon} />
              ))}
            </List>
          </Collapsible>
        ) : null}
      </Stack>
    </Card>
  )
}

function Overview() {
  const value = read(dashboard)
  const busy = read(loading)
  const language = lang()
  if (!value) {
    return (
      <Stack gap="sm" align="center">
        <Spinner label={t(language, 'panel.collecting')} />
        <Text size="xs" muted>
          {t(language, 'panel.firstLoad')}
        </Text>
      </Stack>
    )
  }
  return (
    <Stack gap="md">
      <Row gap="xs" wrap align="center">
        {value.stats.map((stat) => (
          <Badge key={stat.label} tone={stat.tone ?? 'neutral'}>
            {stat.label} {stat.value}
          </Badge>
        ))}
        {busy ? <Spinner label={t(language, 'panel.refreshing')} labelHidden /> : null}
      </Row>
      <Grid minItemWidth="lg" gap="md">
        <SourceCard id="orca" />
        <SourceCard id="snapshot" />
        <SourceCard id="jira" />
        <SourceCard id="mail" />
        <SourceCard id="teams" />
      </Grid>
    </Stack>
  )
}

function Sources() {
  const value = read(dashboard)
  const language = lang()
  if (!value) return <Text muted>{t(language, 'panel.noData')}</Text>
  return (
    <Table
      label={t(language, 'sources.tableLabel')}
      columns={[
        { key: 'source', label: t(language, 'sources.column.source'), width: 'sm' },
        { key: 'state', label: t(language, 'sources.column.state'), width: 'sm' },
        { key: 'count', label: t(language, 'sources.column.count'), align: 'end', width: 'xs' },
        { key: 'message', label: t(language, 'sources.column.message') }
      ]}
      rows={value.sources.map((status) => ({
        key: status.id,
        cells: {
          source: status.label,
          state: t(language, STATE_KEYS[status.state] ?? 'state.error'),
          count: status.count,
          message: status.message ?? ''
        }
      }))}
    />
  )
}

function Settings() {
  const view = read(config)
  const busy = read(saving)
  const language = lang()
  const loginAtom = read(login)
  const loginText = read(loginMessage)
  const busyPoll = read(polling)
  return (
    <Stack gap="md">
      <Callout tone="neutral" title={t(language, 'settings.secrets.title')}>
        {t(language, 'settings.secrets.body')}
      </Callout>

      <Text weight="semibold">{t(language, 'settings.jira')}</Text>
      <Input
        label={t(language, 'settings.jiraSite')}
        placeholder="https://your-site.atlassian.net"
        value={read(jiraBaseUrl)}
        onChange={(next) => set(jiraBaseUrl, next)}
      />
      <Input
        label={t(language, 'settings.jiraEmail')}
        placeholder="you@company.com"
        value={read(jiraEmail)}
        onChange={(next) => set(jiraEmail, next)}
      />
      <Input
        label={t(language, 'settings.jiraToken')}
        type="password"
        placeholder={
          view?.jiraTokenSet ? t(language, 'settings.tokenSet') : t(language, 'settings.jiraToken')
        }
        value={read(jiraToken)}
        onChange={(next) => set(jiraToken, next)}
      />

      <Separator />
      <Text weight="semibold">{t(language, 'settings.microsoft')}</Text>
      {loginAtom ? (
        <Card title={t(language, 'settings.loginTitle')}>
          <Stack gap="sm">
            <Text size="sm">
              {t(language, 'settings.loginBody', { url: loginAtom.verificationUri })}
            </Text>
            <Heading level={3}>{loginAtom.userCode}</Heading>
            <Row gap="xs" wrap>
              <Button
                variant="solid"
                icon="open-external"
                onPress={() =>
                  void shell.openExternal(loginAtom.verificationUri).catch(() => undefined)
                }
              >
                {t(language, 'settings.openBrowser')}
              </Button>
              <Button variant="ghost" onPress={() => void pollLogin()} disabled={busyPoll}>
                {t(language, 'settings.doneSigningIn')}
              </Button>
            </Row>
            <Text size="xs" muted>
              {loginText || t(language, 'settings.waitingHint')}
            </Text>
          </Stack>
        </Card>
      ) : view?.graphConnected ? (
        <Row gap="xs" align="center" wrap>
          <Badge tone="success">
            {t(
              language,
              view.graphMode === 'app' ? 'settings.connectedApp' : 'settings.connectedUser'
            )}
          </Badge>
          <Text size="xs" muted>
            {view.graphMode === 'app'
              ? t(language, 'settings.msAppHint', { user: view.graphUser })
              : t(language, 'settings.msHint')}
          </Text>
          <Button variant="ghost" onPress={() => void disconnect()}>
            {t(language, 'settings.disconnect')}
          </Button>
        </Row>
      ) : (
        <Stack gap="xs">
          <Button variant="solid" icon="plug" onPress={() => void beginLogin()} disabled={busyPoll}>
            {t(language, 'settings.connect')}
          </Button>
          <Text size="xs" muted>
            {loginText || t(language, 'settings.msHint')}
          </Text>
        </Stack>
      )}
      <Input
        label={t(language, 'settings.accessToken')}
        type="password"
        placeholder={view?.graphTokenSet ? t(language, 'settings.tokenSet') : ''}
        value={read(graphToken)}
        onChange={(next) => set(graphToken, next)}
      />
      <Collapsible
        title={t(language, 'settings.appOnly')}
        description={t(language, 'settings.appOnlyDesc')}
      >
        <Stack gap="sm">
          <Input
            label={t(language, 'settings.tenant')}
            placeholder="00000000-0000-0000-0000-000000000000"
            value={read(graphTenant)}
            onChange={(next) => set(graphTenant, next)}
          />
          <Input
            label={t(language, 'settings.appId')}
            placeholder="00000000-0000-0000-0000-000000000000"
            value={read(graphClientId)}
            onChange={(next) => set(graphClientId, next)}
          />
          <Input
            label={t(language, 'settings.secret')}
            type="password"
            placeholder={view?.graphMode === 'app' ? t(language, 'settings.tokenSet') : ''}
            value={read(graphClientSecret)}
            onChange={(next) => set(graphClientSecret, next)}
          />
          <Input
            label={t(language, 'settings.upn')}
            placeholder="you@company.com"
            value={read(graphUser)}
            onChange={(next) => set(graphUser, next)}
          />
          <Text size="xs" muted>
            {t(language, 'settings.appHint')}
          </Text>
        </Stack>
      </Collapsible>

      <Separator />
      <Text weight="semibold">{t(language, 'settings.snapshot')}</Text>
      <Input
        label={t(language, 'settings.snapshotPath')}
        placeholder="/path/to/latest.json"
        value={read(snapshotPath)}
        onChange={(next) => set(snapshotPath, next)}
      />
      <Text size="xs" muted>
        {t(language, 'settings.snapshotHint')}
      </Text>

      <Row gap="xs">
        <Button variant="solid" onPress={save} disabled={busy}>
          {busy ? t(language, 'settings.saving') : t(language, 'settings.save')}
        </Button>
        <Button variant="ghost" onPress={() => void loadConfig()}>
          {t(language, 'settings.reset')}
        </Button>
        <Button variant="ghost" tone="danger" onPress={() => void clearTokens()} disabled={busy}>
          {t(language, 'settings.clearTokens')}
        </Button>
      </Row>
    </Stack>
  )
}

export default function Panel() {
  const value = read(dashboard)
  const failure = read(error)
  const busy = read(loading)
  const current = read(tab)
  const language = lang()
  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Stack gap="none">
          <Heading level={2}>{t(language, 'panel.title')}</Heading>
          <Text size="xs" muted>
            {value ? (
              <>
                {t(language, 'panel.updated')}{' '}
                <RelativeTime at={value.generatedAt} format="short" />
              </>
            ) : (
              t(language, 'panel.loading')
            )}
          </Text>
        </Stack>
        <Row gap="xs">
          <Button variant="ghost" icon="refresh" onPress={() => void refresh()} disabled={busy}>
            {t(language, 'panel.refresh')}
          </Button>
        </Row>
      </Row>

      {failure ? (
        <Callout tone="danger" title={t(language, 'panel.refreshFailed')}>
          {failure}
        </Callout>
      ) : null}

      <Tabs
        label={t(language, 'panel.tabsLabel')}
        value={current}
        onChange={(next) => set(tab, next)}
      >
        <Tab value="overview" label={t(language, 'panel.tab.overview')} icon="layers">
          <Overview />
        </Tab>
        <Tab value="sources" label={t(language, 'panel.tab.sources')} icon="plug">
          <Sources />
        </Tab>
        <Tab value="settings" label={t(language, 'panel.tab.settings')} icon="settings">
          <Settings />
        </Tab>
      </Tabs>

      <Box paddingY="xs">
        <Text size="xs" muted>
          {t(language, 'panel.footer')}
        </Text>
      </Box>
    </Stack>
  )
}
