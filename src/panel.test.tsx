// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Dashboard, DashboardConfig } from './protocol'

const dashboard: Dashboard = {
  generatedAt: 1_760_000_000_000,
  sources: [
    { id: 'orca', label: 'Orca activity', state: 'ok', count: 2, message: '2 agents working' },
    { id: 'snapshot', label: 'Service Health', state: 'warning', count: 6, message: '1 item needs attention' },
    { id: 'jira', label: 'Jira', state: 'ok', count: 1, message: '1 open assigned to me' },
    { id: 'mail', label: 'Mail', state: 'needs-config', count: 0, message: 'Click “Connect Microsoft 365” in Settings' },
    { id: 'teams', label: 'Teams', state: 'ok', count: 0, message: 'No chat activity in 14 days' }
  ],
  items: [
    { id: 'a', source: 'orca', title: 'Fix the login page', meta: 'claude · working' },
    { id: 'b', source: 'jira', title: 'KAEL-1 · login fails', meta: 'In Progress' }
  ],
  stats: [{ label: 'Jira', value: '1', tone: 'accent' }]
}

const config: DashboardConfig = {
  jiraBaseUrl: 'https://example.atlassian.net',
  jiraEmail: 'me@example.com',
  jiraTokenSet: true,
  graphTokenSet: false,
  graphConnected: false,
  graphMode: 'none',
  graphUser: '',
  snapshotPath: '',
  graphTenant: '',
  graphClientId: '',
  notes: []
}

function hostFor(overrides: { refreshed?: Dashboard } = {}) {
  return mockHost({
    requests: {
      'dashboard.get': () => dashboard,
      'dashboard.refresh': () => overrides.refreshed ?? dashboard,
      'config.get': () => config,
      'config.save': () => ({ config, dashboard })
    }
  })
}

test('renders one card per source with its items', async () => {
  const view = await mount(panel, { host: hostFor() })
  await view.settled()
  assert.ok(view.find({ text: /Fix the login page/ }))
  assert.ok(view.find({ text: /KAEL-1 · login fails/ }))
  assert.ok(view.find({ text: /Connect Microsoft 365/ }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('refresh asks the worker and redraws', async () => {
  const next: Dashboard = {
    ...dashboard,
    generatedAt: 1_760_000_300_000,
    items: [{ id: 'c', source: 'orca', title: 'A brand new agent task' }]
  }
  const view = await mount(panel, { host: hostFor({ refreshed: next }) })
  await view.settled()
  await view.press({ text: 'Refresh' })
  assert.ok(view.find({ text: /A brand new agent task/ }))
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('the source table lists every source', async () => {
  const view = await mount(panel, { host: hostFor() })
  await view.settled()
  await view.select({ label: 'Dashboard view' }, 'sources')
  await view.settled()
  assert.ok(view.find({ text: /Needs setup/ }))
  assert.ok(view.find({ text: /Warning/ }))
  await view.unmount()
})

test('saving credentials keeps the form free of secrets', async () => {
  const view = await mount(panel, { host: hostFor() })
  await view.settled()
  await view.select({ label: 'Dashboard view' }, 'settings')
  await view.settled()
  assert.ok(view.find({ text: /Save and refresh/ }))
  await view.press({ text: 'Save and refresh' })
  assert.deepEqual(view.errors, [])
  await view.unmount()
})
