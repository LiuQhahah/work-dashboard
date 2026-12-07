// Jira Cloud: the issues assigned to me and everything I touched in the last day.
// Auth is HTTP basic with an API token (https://id.atlassian.com/manage-profile/security/api-tokens).
import { t } from '../i18n'
import type { FeedItem, ItemTone } from '../protocol'
import { getJson, parseTime, readArray, readString, truncate } from '../runtime'
import { failed, makeStatus, needsConfig, type Source, type SourceResult } from './types'

const FIELDS = 'summary,status,priority,updated,project,issuetype'

const MINE_JQL = 'assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC'
const TODAY_JQL =
  '(assignee = currentUser() OR reporter = currentUser()) AND updated >= -1d ORDER BY updated DESC'

function basicAuth(user: string, token: string): string {
  const buffer = (
    globalThis as { Buffer?: { from(v: string, enc: string): { toString(enc: string): string } } }
  ).Buffer
  if (buffer) return 'Basic ' + buffer.from(`${user}:${token}`, 'utf8').toString('base64')
  return 'Basic ' + btoa(`${user}:${token}`)
}

function categoryTone(category: string): ItemTone {
  if (category === 'done') return 'success'
  if (category === 'indeterminate') return 'accent'
  return 'neutral'
}

function toItem(issue: unknown, baseUrl: string): FeedItem | null {
  const key = readString(issue, ['key'])
  if (!key) return null
  const summary = readString(issue, ['fields', 'summary']) || key
  const status = readString(issue, ['fields', 'status', 'name'])
  const category = readString(issue, ['fields', 'status', 'statusCategory', 'key'])
  const priority = readString(issue, ['fields', 'priority', 'name'])
  const project = readString(issue, ['fields', 'project', 'key'])
  const type = readString(issue, ['fields', 'issuetype', 'name'])
  const meta = [status, priority].filter(Boolean).join(' · ')
  return {
    id: `jira:${key}`,
    source: 'jira',
    title: truncate(`${key} · ${summary}`, 110),
    subtitle: [project, type].filter(Boolean).join(' / ') || undefined,
    url: baseUrl ? `${baseUrl.replace(/\/+$/, '')}/browse/${key}` : undefined,
    at: parseTime(readString(issue, ['fields', 'updated'])),
    tone: categoryTone(category),
    meta: meta || undefined
  }
}

async function search(
  baseUrl: string,
  auth: string,
  jql: string,
  maxResults: number,
  signal: AbortSignal
): Promise<unknown[]> {
  const url =
    `${baseUrl.replace(/\/+$/, '')}/rest/api/3/search/jql` +
    `?jql=${encodeURIComponent(jql)}&maxResults=${maxResults}&fields=${FIELDS}`
  const payload = await getJson(url, { authorization: auth }, signal)
  return readArray(payload, ['issues'])
}

export const jiraSource: Source = {
  id: 'jira',
  label: 'jira.label',
  async load(credentials, signal, locale): Promise<SourceResult> {
    const baseUrl = credentials.jiraBaseUrl
    const email = credentials.jiraEmail
    const token = credentials.jiraToken
    if (!baseUrl || !email || !token) {
      return needsConfig(jiraSource, locale, t(locale, 'jira.needConfig'))
    }
    const auth = basicAuth(email, token)
    try {
      const [mine, today] = await Promise.all([
        search(baseUrl, auth, MINE_JQL, 20, signal),
        search(baseUrl, auth, TODAY_JQL, 20, signal)
      ])
      const seen = new Set<string>()
      const items: FeedItem[] = []
      for (const issue of [...mine, ...today]) {
        const item = toItem(issue, baseUrl)
        if (!item || seen.has(item.id)) continue
        seen.add(item.id)
        items.push(item)
      }
      return {
        status: makeStatus(
          'jira',
          jiraSource.label,
          locale,
          'ok',
          items.length,
          t(locale, 'jira.summary', { mine: mine.length, today: today.length })
        ),
        items
      }
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 401 || status === 403) {
        return needsConfig(jiraSource, locale, t(locale, 'jira.badToken'))
      }
      return failed(jiraSource, locale, error)
    }
  }
}
