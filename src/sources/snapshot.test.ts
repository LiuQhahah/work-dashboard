// The Service Health card renders whatever snapshot the user's own check writes.
import { assert, test } from 'orca/testing'
import { parseSnapshot } from './snapshot'

const generic = {
  status: 'OK',
  generated_at: '2026-12-07T03:33:54Z',
  summary: '6 services enabled',
  items: [
    { title: 'cron ran 6 companies', detail: '0 failed', tone: 'success' },
    { title: 'one queue is backing up', detail: 'DLQ depth 12', tone: 'warning' }
  ]
}

const monitor = {
  generated_at_ms: 1_796_610_142_000,
  status: 'OK',
  enabled_count: 6,
  sent: 0,
  cron: { runs: 1, last_run: { time: '2026-12-07 01:52:02Z', companies: 6, failed: 0 } },
  worker: { in_scope: 45, sent: 0, send_failed: 0, errors: 0 },
  orgs: [{ alias: 'iam company1', next_notify: '2026-12-18', days_to_next: 11 }],
  alarms: [{ name: 'passwordExpiryCronNotRunning', state: 'OK' }],
  findings: ['ℹ️ 6 companies enabled']
}

test('a generic snapshot becomes an ok card with its rows', () => {
  const result = parseSnapshot(generic, 'en')
  assert.equal(result.status.state, 'ok')
  assert.equal(result.status.label, 'Service Health')
  assert.equal(result.status.message, '6 services enabled')
  assert.equal(result.items[0].title, '6 services enabled')
  assert.ok(result.items.some((item) => item.title === 'cron ran 6 companies'))
  assert.ok(result.items.every((item) => item.source === 'snapshot'))
})

test('the monitor shape still renders cron, worker and the next reminder', () => {
  const result = parseSnapshot(monitor, 'zh')
  assert.equal(result.status.state, 'ok')
  assert.equal(result.status.label, '服务健康')
  assert.ok(result.items.some((item) => item.id === 'snapshot:cron'))
  assert.ok(result.items.some((item) => item.id === 'snapshot:worker'))
  assert.ok(result.items.some((item) => item.id === 'snapshot:next'))
})

test('a warning status turns the card into warning', () => {
  const result = parseSnapshot({ ...generic, status: 'WARN' }, 'en')
  assert.equal(result.status.state, 'warning')
  assert.ok((result.status.message ?? '').length > 0)
})

test('expired credentials are needs-config, not an error', () => {
  const result = parseSnapshot({ ...monitor, status: 'CREDENTIALS_EXPIRED' }, 'en')
  assert.equal(result.status.state, 'needs-config')
})
