import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../netlify/functions/reports.mjs'

test('deployed reports function rejects unauthenticated and unsupported requests', async () => {
  const unauthenticated = await handler({ httpMethod: 'GET', headers: {} })
  assert.equal(unauthenticated.statusCode, 401)

  const unsupported = await handler({ httpMethod: 'POST', headers: {} })
  assert.equal(unsupported.statusCode, 405)
  assert.equal(unsupported.headers.allow, 'GET')
})
