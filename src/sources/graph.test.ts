// The Graph adapters against fixture responses: the unread filter, the status mapping and the
// Teams recency rule are the parts that broke before, so they are asserted here.
import { assert, test } from 'orca/testing'
import { mailSource, teamsSource } from './graph'
import type { Credentials } from './types'

const credentials: Credentials = {
  jiraBaseUrl: '',
  jiraEmail: '',
  jiraToken: '',
  graphToken: 'test-token',
  graphUser: '',
  snapshotPath: ''
}

type FetchHandler = (url: string) => Response

function stubFetch(handler: FetchHandler): () => void {
  const original = (globalThis as { fetch: unknown }).fetch
  ;(globalThis as { fetch: unknown }).fetch = async (input: unknown) =>
    handler(String(input))
  return () => {
    ;(globalThis as { fetch: unknown }).fetch = original
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const DAY = 24 * 60 * 60 * 1000

test('mail lists only unread messages and reports the real unread count', async () => {
  const now = new Date().toISOString()
  const restore = stubFetch(() =>
    json({
      value: [
        {
          id: '1',
          subject: 'Unread one',
          isRead: false,
          receivedDateTime: now,
          from: { emailAddress: { name: 'Alice' } }
        },
        {
          id: '2',
          subject: 'Read one',
          isRead: true,
          receivedDateTime: now,
          from: { emailAddress: { name: 'Bob' } }
        }
      ]
    })
  )
  try {
    const result = await mailSource.load(credentials, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.state, 'ok')
    assert.equal(result.status.count, 1)
    assert.equal(result.items.length, 1)
    assert.equal(result.items[0].title, 'Unread one')
    assert.ok((result.status.message ?? '').includes('1 unread'))
  } finally {
    restore()
  }
})

test('an expired Graph token asks for a reconnect, not for admin consent', async () => {
  const restore = stubFetch(() => json({ error: { code: 'InvalidAuthenticationToken' } }, 401))
  try {
    const result = await mailSource.load(credentials, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.state, 'needs-config')
    assert.ok((result.status.message ?? '').includes('expired'))
    assert.ok(!(result.status.message ?? '').includes('permission'))
  } finally {
    restore()
  }
})

test('a 403 asks for the application permission', async () => {
  const restore = stubFetch(() => json({ error: { code: 'ErrorAccessDenied' } }, 403))
  try {
    const appOnly = { ...credentials, graphUser: 'me@example.com' }
    const result = await mailSource.load(appOnly, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.state, 'needs-config')
    assert.ok((result.status.message ?? '').includes('Mail.Read'))
  } finally {
    restore()
  }
})

test('teams keeps recent chats with a preview and drops the rest', async () => {
  const now = Date.now()
  const restore = stubFetch(() =>
    json({
      value: [
        {
          id: 'recent',
          topic: 'Release train',
          chatType: 'group',
          lastMessagePreview: {
            createdDateTime: new Date(now - DAY).toISOString(),
            body: { content: '<p>ship it</p>' },
            from: { user: { displayName: 'Dana' } }
          }
        },
        {
          id: 'stale',
          topic: 'Old news',
          chatType: 'group',
          lastMessagePreview: {
            createdDateTime: new Date(now - 40 * DAY).toISOString(),
            body: { content: 'ancient' }
          }
        },
        { id: 'nopreview', topic: 'Silent', chatType: 'group' }
      ]
    })
  )
  try {
    const result = await teamsSource.load(credentials, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.count, 1)
    assert.equal(result.items[0].title, 'Release train')
    assert.equal(result.items[0].subtitle, 'ship it')
    assert.equal(result.items[0].meta, 'Dana')
  } finally {
    restore()
  }
})
