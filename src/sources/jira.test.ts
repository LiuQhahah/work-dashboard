// The Jira adapter against a fixture response: the JQL endpoint, the item shape and the
// token-rejected path.
import { assert, test } from 'orca/testing'
import { jiraSource } from './jira'
import type { Credentials } from './types'

const credentials: Credentials = {
  jiraBaseUrl: 'https://example.atlassian.net',
  jiraEmail: 'me@example.com',
  jiraToken: 'token',
  graphToken: '',
  graphUser: '',
  snapshotPath: ''
}

type FetchHandler = (url: string) => Response

function stubFetch(handler: FetchHandler): () => void {
  const original = (globalThis as { fetch: unknown }).fetch
  ;(globalThis as { fetch: unknown }).fetch = async (input: unknown) => handler(String(input))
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

const issue = {
  key: 'IAM-6672',
  fields: {
    summary: 'Password update configuration',
    status: { name: 'Development', statusCategory: { key: 'indeterminate' } },
    priority: { name: 'P3' },
    updated: '2026-12-07T01:00:00.000+0000',
    project: { key: 'IAM' },
    issuetype: { name: 'Task' }
  }
}

test('maps issues to rows and asks the jql endpoint', async () => {
  const urls: string[] = []
  const restore = stubFetch((url) => {
    urls.push(url)
    return json({ issues: [issue] })
  })
  try {
    const result = await jiraSource.load(credentials, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.state, 'ok')
    assert.equal(result.items.length, 1)
    assert.equal(result.items[0].title, 'IAM-6672 · Password update configuration')
    assert.equal(result.items[0].meta, 'Development · P3')
    assert.equal(result.items[0].url, 'https://example.atlassian.net/browse/IAM-6672')
    assert.ok(urls.every((url) => url.includes('/rest/api/3/search/jql')))
  } finally {
    restore()
  }
})

test('a rejected token is needs-config, not an error', async () => {
  const restore = stubFetch(() => json({ errorMessages: ['Unauthorized'] }, 401))
  try {
    const result = await jiraSource.load(credentials, AbortSignal.timeout(5000), 'en')
    assert.equal(result.status.state, 'needs-config')
    assert.ok((result.status.message ?? '').toLowerCase().includes('token'))
  } finally {
    restore()
  }
})

test('without credentials it says what to fill in', async () => {
  const result = await jiraSource.load(
    { ...credentials, jiraToken: '' },
    AbortSignal.timeout(5000),
    'zh'
  )
  assert.equal(result.status.state, 'needs-config')
  assert.ok((result.status.message ?? '').includes('Jira'))
})
