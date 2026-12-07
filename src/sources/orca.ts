// Orca's own activity: what agents are doing right now and how the scheduled automations ran.
// This source needs no credentials — it reads Orca's CLI on this machine.
import { t, type Locale, type MessageKey } from '../i18n'
import type { FeedItem, ItemTone } from '../protocol'
import { execOrcaJson, readArray, readNumber, readString, truncate } from '../runtime'
import { failed, makeStatus, type Source, type SourceResult } from './types'

const AGENT_TONES: Record<string, ItemTone> = {
  working: 'accent',
  blocked: 'warning',
  waiting: 'warning',
  done: 'neutral'
}

const RUN_KEYS: Record<string, MessageKey> = {
  running: 'orca.run.running',
  queued: 'orca.run.queued',
  succeeded: 'orca.run.succeeded',
  success: 'orca.run.succeeded',
  completed: 'orca.run.completed',
  failed: 'orca.run.failed',
  error: 'orca.run.failed',
  dispatch_failed: 'orca.run.dispatch_failed',
  skipped_precheck: 'orca.run.skipped_precheck',
  cancelled: 'orca.run.cancelled'
}

const RUN_TONES: Record<string, ItemTone> = {
  running: 'accent',
  queued: 'neutral',
  succeeded: 'success',
  success: 'success',
  completed: 'success',
  failed: 'danger',
  error: 'danger',
  dispatch_failed: 'danger',
  skipped_precheck: 'warning',
  cancelled: 'neutral'
}

function agentState(locale: Locale, state: string): string {
  if (state === 'working') return t(locale, 'orca.state.working')
  if (state === 'blocked') return t(locale, 'orca.state.blocked')
  if (state === 'waiting') return t(locale, 'orca.state.waiting')
  return t(locale, 'orca.state.done')
}

function agentItems(payload: unknown, locale: Locale): FeedItem[] {
  const agents = readArray(payload, ['agents'])
  const items: FeedItem[] = []
  let doneSeen = 0
  for (const entry of agents) {
    const state = readString(entry, ['state']) || 'done'
    if (state === 'done') {
      if (doneSeen >= 2) continue
      doneSeen += 1
    }
    const agent = readString(entry, ['agent']) || 'agent'
    const title = readString(entry, ['title']) || agent
    const paneKey = readString(entry, ['paneKey'])
    items.push({
      id: `agent:${paneKey}:${title}`,
      source: 'orca',
      title: truncate(title, 90),
      subtitle: readString(entry, ['workspace']) || undefined,
      at: readNumber(entry, ['updatedAt']),
      tone: AGENT_TONES[state] ?? 'neutral',
      meta: `${agent} · ${agentState(locale, state)}`
    })
  }
  return items
}

async function automationItems(locale: Locale, signal?: AbortSignal): Promise<FeedItem[]> {
  const list = await execOrcaJson(['automations', 'list'], signal)
  const automations = readArray(list, ['automations']).slice(0, 4)
  const items: FeedItem[] = []
  for (const entry of automations) {
    const id = readString(entry, ['id'])
    if (!id) continue
    const name = readString(entry, ['name']) || 'automation'
    let latest: unknown = undefined
    try {
      // One row is all this card shows; the full history is pages of CLI calls.
      const runs = await execOrcaJson(['automations', 'runs', '--id', id, '--limit', '1'], signal)
      latest = readArray(runs, ['runs'])[0]
    } catch {
      latest = undefined
    }
    const status = readString(latest, ['status'])
    items.push({
      id: `automation:${id}`,
      source: 'orca',
      title: truncate(name, 90),
      subtitle: readString(latest, ['title']) || undefined,
      at: readNumber(latest, ['scheduledFor']),
      tone: RUN_TONES[status] ?? 'neutral',
      meta: t(locale, 'orca.automation', {
        status:
          status === ''
            ? t(locale, 'orca.run.none')
            : RUN_KEYS[status]
              ? t(locale, RUN_KEYS[status])
              : status
      })
    })
  }
  return items
}

export const orcaSource: Source = {
  id: 'orca',
  label: 'orca.label',
  async load(_credentials, signal, locale): Promise<SourceResult> {
    if (signal.aborted) throw new Error('aborted')
    let agentsPayload: unknown
    try {
      agentsPayload = await execOrcaJson(['agent', 'list'], signal)
    } catch (error) {
      return failed(orcaSource, locale, error)
    }
    const agents = agentItems(agentsPayload, locale)
    let automations: FeedItem[] = []
    try {
      automations = await automationItems(locale, signal)
    } catch {
      automations = []
    }
    const items = [...agents, ...automations]
    const busy = agents.filter((item) => item.tone === 'accent' || item.tone === 'warning').length
    return {
      status: makeStatus(
        'orca',
        orcaSource.label,
        locale,
        'ok',
        items.length,
        busy > 0 ? t(locale, 'orca.busy', { count: busy }) : t(locale, 'orca.idle')
      ),
      items
    }
  }
}
