// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
import type { Locale } from './i18n'

export type { Locale }

export type SourceId = 'orca' | 'snapshot' | 'jira' | 'mail' | 'teams'

/** `needs-config` means the source is fine but has no credentials yet. */
export type SourceState = 'ok' | 'needs-config' | 'warning' | 'error'

export type ItemTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

/** One row the dashboard shows. `at` is epoch milliseconds; rows sort newest first. */
export type FeedItem = {
  id: string
  source: SourceId
  title: string
  subtitle?: string
  url?: string
  at?: number
  tone?: ItemTone
  meta?: string
}

export type SourceStatus = {
  id: SourceId
  label: string
  state: SourceState
  count: number
  message?: string
}

export type Stat = { label: string; value: string; tone?: ItemTone }

export type Dashboard = {
  generatedAt: number
  sources: SourceStatus[]
  items: FeedItem[]
  stats: Stat[]
}

/** What the panel may see: whether each credential exists, never the credential itself. */
export type DashboardConfig = {
  jiraBaseUrl: string
  jiraEmail: string
  jiraTokenSet: boolean
  graphTokenSet: boolean
  /** True when a renewable refresh token is stored, not just a pasted access token. */
  graphConnected: boolean
  /** `app` = client credentials, `user` = delegated sign-in, `none` = not connected. */
  graphMode: 'app' | 'user' | 'none'
  /** The mailbox/UPN app-only calls act on. */
  graphUser: string
  /** JSON file the Service Health card reads; empty hides the card. */
  snapshotPath: string
  /** Not secret: shown back in the form. */
  graphTenant: string
  graphClientId: string
}

/** What the panel shows while someone approves the device-code sign-in. */
export type DeviceLogin = {
  userCode: string
  verificationUri: string
  expiresAt: number
  intervalSeconds: number
  message: string
}

export type LoginPoll = {
  status: 'pending' | 'error' | 'done'
  message?: string
  config?: DashboardConfig
  dashboard?: Dashboard
}

export type ConfigInput = {
  jiraBaseUrl?: string
  jiraEmail?: string
  jiraToken?: string
  graphToken?: string
  graphTenant?: string
  graphClientId?: string
  snapshotPath?: string
  graphClientSecret?: string
  graphUser?: string
}

declare module 'orca' {
  interface PluginRequests {
    /** The current dashboard in the given UI language; refreshes past its TTL. */
    'dashboard.get': { input: { locale: Locale }; output: Dashboard }
    /** Re-collects every source now. */
    'dashboard.refresh': { input: { locale: Locale }; output: Dashboard }
    /** Credentials and accounts, with secrets reduced to booleans. */
    'config.get': { output: DashboardConfig }
    /** Stores credentials (empty string clears one) and refreshes the dashboard. */
    'config.save': { input: ConfigInput; output: { config: DashboardConfig; dashboard: Dashboard } }
    /**
     * One-off import of the credentials this machine's login shell already exports
     * (JIRA_URL, JIRA_EMAIL, JIRA_API_TOKEN, MSGRAPH_ACCESS_TOKEN).
     * Only those names are read; nothing else from the shell is touched.
     */
    'config.importFromShell': {
      output: { config: DashboardConfig; imported: string[]; dashboard: Dashboard }
    }
    /** Starts Microsoft sign-in: shows a code the person types at the verification URL. */
    'graph.beginLogin': { input: { locale: Locale }; output: DeviceLogin }
    /** One poll of that sign-in; `done` stores a refresh token so mail and Teams stay connected. */
    'graph.pollLogin': { input: { locale: Locale }; output: LoginPoll }
    /** Forgets the stored Microsoft refresh token. */
    'graph.logout': { output: { config: DashboardConfig } }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel after a refresh, scheduled or manual. */
    'dashboard.changed': { dashboard: Dashboard }
  }
}
