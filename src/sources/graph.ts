// Microsoft 365 through Graph: unread mail in the inbox and the latest Teams chats.
// Both use one delegated Graph token, so a single sign-in in Settings lights up two cards.
import { t } from '../i18n'
import type { FeedItem } from '../protocol'
import { getJson, parseTime, readArray, readBoolean, readString, stripHtml, truncate } from '../runtime'
import {
  failed,
  makeStatus,
  needsConfig,
  type Credentials,
  type Source,
  type SourceResult
} from './types'

const GRAPH = 'https://graph.microsoft.com/v1.0'

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` }
}

/** App-only tokens act on a mailbox by UPN; delegated ones on `/me`. */
function mailbox(credentials: Credentials): string {
  return credentials.graphUser
    ? `${GRAPH}/users/${encodeURIComponent(credentials.graphUser)}`
    : `${GRAPH}/me`
}

export const mailSource: Source = {
  id: 'mail',
  label: 'mail.label',
  async load(credentials, signal, locale): Promise<SourceResult> {
    if (!credentials.graphToken) {
      return needsConfig(mailSource, locale, t(locale, 'mail.needConfig'))
    }
    try {
      const payload = await getJson(
        `${mailbox(credentials)}/mailFolders/inbox/messages` +
          '?$top=25&$select=id,subject,from,receivedDateTime,webLink,importance,isRead' +
          '&$orderby=receivedDateTime%20desc',
        bearer(credentials.graphToken),
        signal
      )
      const messages = readArray(payload, ['value'])
      const unread = messages.filter((message) => readBoolean(message, ['isRead']) === false)
      const items: FeedItem[] = unread.slice(0, 12).map((message, index) => {
        const id = readString(message, ['id']) || `mail-${index}`
        const importance = readString(message, ['importance'])
        return {
          id: `mail:${id}`,
          source: 'mail',
          title: truncate(readString(message, ['subject']) || '(no subject)', 100),
          subtitle: readString(message, ['from', 'emailAddress', 'name']) || undefined,
          url: readString(message, ['webLink']) || undefined,
          at: parseTime(readString(message, ['receivedDateTime'])),
          tone: importance === 'high' ? 'warning' : 'neutral',
          meta: importance === 'high' ? t(locale, 'mail.high') : t(locale, 'mail.unread')
        }
      })
      return {
        status: makeStatus(
          'mail',
          mailSource.label,
          locale,
          'ok',
          items.length,
          items.length > 0
            ? t(locale, 'mail.summary', { count: unread.length })
            : t(locale, 'mail.empty')
        ),
        items
      }
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 401) return needsConfig(mailSource, locale, t(locale, 'mail.expired'))
      if (status === 403) {
        return needsConfig(
          mailSource,
          locale,
          t(locale, credentials.graphUser ? 'mail.forbiddenApp' : 'mail.expired')
        )
      }
      return failed(mailSource, locale, error)
    }
  }
}

export const teamsSource: Source = {
  id: 'teams',
  label: 'teams.label',
  async load(credentials, signal, locale): Promise<SourceResult> {
    if (!credentials.graphToken) {
      return needsConfig(teamsSource, locale, t(locale, 'teams.needConfig'))
    }
    try {
      const payload = await getJson(
        `${mailbox(credentials)}/chats?$top=15&$expand=lastMessagePreview` +
          '&$select=id,topic,chatType,lastUpdatedDateTime',
        bearer(credentials.graphToken),
        signal
      )
      const chats = readArray(payload, ['value'])
      const items: FeedItem[] = []
      for (const chat of chats) {
        const id = readString(chat, ['id'])
        if (!id) continue
        const chatType = readString(chat, ['chatType'])
        const preview = ['lastMessagePreview']
        const at = parseTime(readString(chat, [...preview, 'createdDateTime']))
        // No preview means nothing to show, and a stale chat is noise on a daily dashboard.
        if (at === undefined) continue
        if (Date.now() - at > 14 * 24 * 60 * 60 * 1000) continue
        const topic = readString(chat, ['topic'])
        const fallback =
          chatType === 'oneOnOne' ? t(locale, 'teams.oneOnOne') : t(locale, 'teams.group')
        const body = stripHtml(readString(chat, [...preview, 'body', 'content']))
        const sender =
          readString(chat, [...preview, 'from', 'user', 'displayName']) ||
          readString(chat, [...preview, 'from', 'application', 'displayName'])
        items.push({
          id: `teams:${id}`,
          source: 'teams',
          title: truncate(topic || fallback, 90),
          subtitle: body ? truncate(body, 110) : undefined,
          url: `https://teams.microsoft.com/l/chat/${encodeURIComponent(id)}/0`,
          at,
          tone: 'neutral',
          meta: sender || fallback
        })
      }
      items.sort((left, right) => (right.at ?? 0) - (left.at ?? 0))
      const recent = items.slice(0, 10)
      return {
        status: makeStatus(
          'teams',
          teamsSource.label,
          locale,
          'ok',
          recent.length,
          recent.length > 0
            ? t(locale, 'teams.summary', { count: recent.length })
            : t(locale, 'teams.empty')
        ),
        items: recent
      }
    } catch (error) {
      const status = (error as { status?: number }).status
      if (status === 401) return needsConfig(teamsSource, locale, t(locale, 'teams.forbiddenUser'))
      if (status === 403) {
        return needsConfig(
          teamsSource,
          locale,
          t(locale, credentials.graphUser ? 'teams.forbiddenApp' : 'teams.forbiddenUser')
        )
      }
      return failed(teamsSource, locale, error)
    }
  }
}
