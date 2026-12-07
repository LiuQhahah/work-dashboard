// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('reports every source, configured or not', async () => {
  const host = mockHost({ storage: {}, secrets: {} })
  const worker = await mountWorker(main, { host })
  const dashboard = await worker.request('dashboard.refresh', { locale: 'en' })
  assert.equal(dashboard.sources.length, 5)
  assert.deepEqual(
    dashboard.sources.map((source) => source.id),
    ['orca', 'snapshot', 'jira', 'mail', 'teams']
  )
  assert.equal(dashboard.stats.length, 5)
  await worker.deactivate()
})

test('answers in the language the panel asked for', async () => {
  const host = mockHost({ storage: {}, secrets: {} })
  const worker = await mountWorker(main, { host })
  const english = await worker.request('dashboard.refresh', { locale: 'en' })
  const chinese = await worker.request('dashboard.refresh', { locale: 'zh' })
  assert.equal(english.sources.find((s) => s.id === 'jira')?.label, 'Jira')
  assert.equal(chinese.sources.find((s) => s.id === 'mail')?.label, '邮件')
  await worker.deactivate()
})

test('the cache follows the language of the request', async () => {
  const host = mockHost({ storage: {}, secrets: {} })
  const worker = await mountWorker(main, { host })
  const english = await worker.request('dashboard.get', { locale: 'en' })
  const chinese = await worker.request('dashboard.get', { locale: 'zh' })
  assert.equal(english.sources[0].label, 'Orca activity')
  assert.equal(chinese.sources[0].label, 'Orca 活动')
  await worker.deactivate()
})

test('stores credentials in secrets and never returns them', async () => {
  const host = mockHost({ storage: {}, secrets: {} })
  const worker = await mountWorker(main, { host })

  const before = await worker.request('config.get')
  assert.equal(before.jiraTokenSet, false)

  // Port 9 refuses at once, so the Jira card fails fast instead of waiting on the network.
  const saved = await worker.request('config.save', {
    jiraBaseUrl: 'http://127.0.0.1:9',
    jiraEmail: 'me@example.com',
    jiraToken: 'secret-token'
  })
  assert.equal(saved.config.jiraTokenSet, true)
  assert.equal(saved.config.jiraEmail, 'me@example.com')
  assert.equal(saved.dashboard.sources.length, 5)
  assert.ok(!JSON.stringify(saved.config).includes('secret-token'))

  const jira = saved.dashboard.sources.find((source) => source.id === 'jira')
  assert.equal(jira?.state, 'error')

  // An empty string clears a stored secret.
  const cleared = await worker.request('config.save', { jiraToken: '' })
  assert.equal(cleared.config.jiraTokenSet, false)
  await worker.deactivate()
})

test('an unconfigured source explains what to do', async () => {
  const host = mockHost({ storage: {}, secrets: {} })
  const worker = await mountWorker(main, { host })
  const dashboard = await worker.request('dashboard.refresh', { locale: 'en' })
  const mail = dashboard.sources.find((source) => source.id === 'mail')
  assert.equal(mail?.state, 'needs-config')
  assert.ok((mail?.message ?? '').includes('Microsoft 365'))
  const snapshot = dashboard.sources.find((source) => source.id === 'snapshot')
  assert.equal(snapshot?.state, 'needs-config')
  assert.ok((snapshot?.message ?? '').includes('JSON path'))
  await worker.deactivate()
})
