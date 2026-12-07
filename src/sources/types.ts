// The contract every source adapter implements. One adapter per data source, so a broken or
// unconfigured source costs one card, never the dashboard.
import { t, type Locale, type MessageKey } from '../i18n'
import type { FeedItem, SourceId, SourceState, SourceStatus } from '../protocol'
import type { Credentials } from '../runtime'

export type { Credentials }

export type SourceResult = {
  status: SourceStatus
  items: FeedItem[]
}

export type Source = {
  id: SourceId
  /** Translation key of the card title. */
  label: MessageKey
  load(credentials: Credentials, signal: AbortSignal, locale: Locale): Promise<SourceResult>
}

export function makeStatus(
  id: SourceId,
  labelKey: MessageKey,
  locale: Locale,
  state: SourceState,
  count: number,
  message?: string
): SourceStatus {
  return { id, label: t(locale, labelKey), state, count, ...(message ? { message } : {}) }
}

/** A missing credential is not an error: it is `needs-config` with the one line that fixes it. */
export function needsConfig(source: Source, locale: Locale, message: string): SourceResult {
  return {
    status: makeStatus(source.id, source.label, locale, 'needs-config', 0, message),
    items: []
  }
}

export function failed(source: Source, locale: Locale, error: unknown): SourceResult {
  const message = error instanceof Error ? error.message : String(error)
  return {
    status: makeStatus(source.id, source.label, locale, 'error', 0, message),
    items: []
  }
}
