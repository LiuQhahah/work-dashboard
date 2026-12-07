// Service Health: one card for whatever check you already run, read from a JSON snapshot file.
// This source only reads that file — it never calls AWS, an API or a credential store itself.
//
// Two shapes are accepted, so a check script can start small and grow:
//
//   { "status": "OK", "generated_at": "...", "summary": "6 services enabled",
//     "items": [ { "title": "...", "detail": "...", "tone": "success" } ] }
//
//   the older monitor shape with `enabled_count`, `cron`, `worker`, `orgs`, `alarms`, `findings`
import { t, type Locale } from '../i18n'
import type { FeedItem, ItemTone, SourceState } from '../protocol'
import { readJsonFile, readNumber, readString, truncate } from '../runtime'
import { failed, makeStatus, needsConfig, type Source, type SourceResult } from './types'

type Plain = Record<string, unknown>

function record(value: unknown): Plain {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Plain)
    : {}
}

function list(value: unknown, path: readonly string[]): unknown[] {
  let cursor: unknown = value
  for (const key of path) cursor = record(cursor)[key]
  return Array.isArray(cursor) ? cursor : []
}

function num(value: unknown, path: readonly string[]): number {
  return readNumber(value, path) ?? 0
}

function str(value: unknown, path: readonly string[]): string {
  return readString(value, path)
}

const STATUS_TONES: Record<string, ItemTone> = {
  OK: 'success',
  WARN: 'warning',
  WARNING: 'warning',
  CRITICAL: 'danger',
  ERROR: 'danger',
  CREDENTIALS_EXPIRED: 'warning'
}

/** Snapshots are hand-written by other scripts, so `ok` and `Ok` must mean the same thing. */
function normalizeStatus(value: string): string {
  return value.trim().toUpperCase()
}

const ITEM_TONES: Record<string, ItemTone> = {
  success: 'success',
  ok: 'success',
  neutral: 'neutral',
  info: 'neutral',
  warning: 'warning',
  warn: 'warning',
  danger: 'danger',
  error: 'danger',
  critical: 'danger'
}

function stateFor(status: string): SourceState {
  const normalized = normalizeStatus(status)
  if (normalized === 'CREDENTIALS_EXPIRED') return 'needs-config'
  if (normalized === 'OK') return 'ok'
  if (normalized === 'WARN' || normalized === 'WARNING') return 'warning'
  return 'error'
}

function statusLabel(locale: Locale, status: string): string {
  const known = ['OK', 'WARN', 'WARNING', 'CRITICAL', 'CREDENTIALS_EXPIRED'] as const
  const normalized = normalizeStatus(status)
  const match = known.find((entry) => entry === normalized)
  return match ? t(locale, `snapshot.status.${match}`) : status || t(locale, 'snapshot.noStatus')
}

/** The generic shape: a status plus rows someone else already described. */
function genericItems(data: Plain, locale: Locale, generatedAt: number | undefined): FeedItem[] {
  const entries = list(data, ['items'])
  const items: FeedItem[] = []
  for (const [index, entry] of entries.entries()) {
    const title = str(entry, ['title'])
    if (!title) continue
    items.push({
      id: `snapshot:item:${index}`,
      source: 'snapshot',
      title: truncate(title, 120),
      subtitle: str(entry, ['detail']) || undefined,
      at: generatedAt,
      tone: ITEM_TONES[str(entry, ['tone']).toLowerCase()] ?? 'neutral',
      meta: str(entry, ['meta']) || undefined
    })
    if (items.length >= 8) break
  }
  return items
}

/** The monitor shape this card originally rendered: cron, worker census, reminders, alarms. */
function monitorItems(data: Plain, locale: Locale, generatedAt: number | undefined): FeedItem[] {
  const status = str(data, ['status']) || 'UNKNOWN'
  const expired = status === 'CREDENTIALS_EXPIRED'
  const enabled = num(data, ['enabled_count'])
  const sent = num(data, ['sent'])
  const cronRuns = num(data, ['cron', 'runs'])
  const lastCron = record(record(data.cron).last_run)
  const cronTime = str(lastCron, ['time'])
  const worker = record(data.worker)
  const items: FeedItem[] = []

  if (!expired && cronTime !== '') {
    items.push({
      id: 'snapshot:cron',
      source: 'snapshot',
      title: t(locale, 'snapshot.cron', { time: cronTime, companies: num(lastCron, ['companies']) }),
      subtitle: t(locale, 'snapshot.cronDetail', {
        runs: cronRuns,
        failed: num(lastCron, ['failed'])
      }),
      at: generatedAt,
      tone: num(lastCron, ['failed']) > 0 ? 'danger' : 'success',
      meta: t(locale, 'snapshot.cronMeta')
    })
  }

  if (!expired) {
    items.push({
      id: 'snapshot:worker',
      source: 'snapshot',
      title: t(locale, 'snapshot.worker', { scope: num(worker, ['in_scope']) }),
      subtitle: t(locale, 'snapshot.workerDetail', {
        sent: num(worker, ['sent']),
        failed: num(worker, ['send_failed']),
        errors: num(worker, ['errors'])
      }),
      at: generatedAt,
      tone:
        num(worker, ['send_failed']) > 0 || num(worker, ['errors']) > 0 ? 'danger' : 'neutral',
      meta: t(locale, 'snapshot.workerMeta')
    })
  }

  const upcoming = list(data, ['orgs'])
    .map((entry) => ({
      alias: str(entry, ['alias']),
      next: str(entry, ['next_notify']),
      days: readNumber(entry, ['days_to_next'])
    }))
    .filter((entry) => entry.next !== '' && typeof entry.days === 'number')
    .sort((left, right) => (left.days ?? 0) - (right.days ?? 0))
  if (!expired && upcoming.length > 0) {
    const first = upcoming[0]
    items.push({
      id: 'snapshot:next',
      source: 'snapshot',
      title: t(locale, 'snapshot.next', { date: first.next, name: first.alias }),
      subtitle: t(locale, 'snapshot.nextDetail', { days: first.days ?? 0 }),
      at: generatedAt,
      tone: (first.days ?? 0) <= 7 ? 'warning' : 'neutral',
      meta: t(locale, 'snapshot.nextMeta')
    })
  }

  const badAlarms = list(data, ['alarms']).filter((entry) => str(entry, ['state']) !== 'OK')
  if (badAlarms.length > 0) {
    items.push({
      id: 'snapshot:alarms',
      source: 'snapshot',
      title: t(locale, 'snapshot.alarms', { count: badAlarms.length }),
      subtitle: badAlarms.map((entry) => str(entry, ['name'])).join(', '),
      at: generatedAt,
      tone: 'danger',
      meta: t(locale, 'snapshot.alarmsMeta')
    })
  }

  const findings = list(data, ['findings']).filter((entry): entry is string => typeof entry === 'string')
  for (const [index, finding] of findings.entries()) {
    if (!/^[⚠🚨]/.test(finding)) continue
    items.push({
      id: `snapshot:finding:${index}`,
      source: 'snapshot',
      title: truncate(finding.replace(/^[⚠🚨]\s*/, ''), 120),
      at: generatedAt,
      tone: finding.startsWith('🚨') ? 'danger' : 'warning',
      meta: t(locale, 'snapshot.needsAttention')
    })
    if (items.length >= 8) break
  }

  // The status row comes first so the card always leads with the headline.
  const headline: FeedItem = {
    id: 'snapshot:status',
    source: 'snapshot',
    title: str(data, ['summary']) || statusLabel(locale, status),
    subtitle: expired
      ? t(locale, 'snapshot.expired')
      : t(locale, 'snapshot.summary', { enabled, sent }),
    at: generatedAt,
    tone: STATUS_TONES[status] ?? 'neutral',
    meta: statusLabel(locale, status)
  }
  return [headline, ...items]
}

/** Turns one snapshot into the card's status and rows. Exported so tests need no file on disk. */
export function parseSnapshot(snapshot: unknown, locale: Locale = 'en'): SourceResult {
  const data = record(snapshot)
  const status = normalizeStatus(str(data, ['status']) || 'UNKNOWN')
  const generatedAt =
    num(data, ['generated_at_ms']) || Date.parse(str(data, ['generated_at'])) || undefined
  const hasGenericRows = list(data, ['items']).some((entry) => str(entry, ['title']) !== '')
  const items = hasGenericRows
    ? [
        {
          id: 'snapshot:status',
          source: 'snapshot' as const,
          title: str(data, ['summary']) || statusLabel(locale, status),
          at: generatedAt,
          tone: STATUS_TONES[status] ?? 'neutral',
          meta: statusLabel(locale, status)
        },
        ...genericItems(data, locale, generatedAt)
      ]
    : monitorItems(data, locale, generatedAt)

  const state = stateFor(status)
  const attention = list(data, ['findings']).filter((entry) => /^[⚠🚨]/.test(String(entry))).length
  // The headline carries the status tone too; counting it would double every warning.
  const warningRows = items.filter(
    (item) => item.tone === 'warning' && item.id !== 'snapshot:status'
  ).length
  const message =
    state === 'needs-config'
      ? t(locale, 'snapshot.expiredMessage')
      : state === 'warning'
        ? t(locale, 'snapshot.warnMessage', {
            count: attention || warningRows,
            enabled: num(data, ['enabled_count'])
          })
        : state === 'ok'
          ? str(data, ['summary']) ||
            t(locale, 'snapshot.okMessage', {
              enabled: num(data, ['enabled_count']),
              runs: num(data, ['cron', 'runs']),
              sent: num(data, ['sent'])
            })
          : str(data, ['summary']) || status
  const count = num(data, ['enabled_count']) || Math.max(0, items.length - 1)
  return { status: makeStatus('snapshot', 'snapshot.label', locale, state, count, message), items }
}

export const snapshotSource: Source = {
  id: 'snapshot',
  label: 'snapshot.label',
  async load(credentials, signal, locale): Promise<SourceResult> {
    if (signal.aborted) throw new Error('aborted')
    const path = credentials.snapshotPath.trim()
    if (path === '') return needsConfig(snapshotSource, locale, t(locale, 'snapshot.needPath'))
    let snapshot: unknown
    try {
      snapshot = await readJsonFile(path)
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOENT') {
        return needsConfig(
          snapshotSource,
          locale,
          `${t(locale, 'snapshot.missing', { path })} · ${t(locale, 'snapshot.hint')}`
        )
      }
      return failed(snapshotSource, locale, error)
    }
    return parseSnapshot(snapshot, locale)
  }
}
