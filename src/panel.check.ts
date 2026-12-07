// `orca plugin check` renders the panel once per scenario, each with the worker on a fresh host.
// No tokens are seeded on purpose: a placeholder token would make check hit the real APIs.
import { defineCheck } from 'orca/testing'

export default defineCheck({
  empty: {},
  'form-filled': {
    storage: {
      config: {
        jiraBaseUrl: 'https://example.atlassian.net',
        jiraEmail: 'me@example.com'
      }
    }
  }
})
