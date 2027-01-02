import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../netlify/functions/analytics.mjs'

test('deployed analytics function rejects unauthenticated and unsupported requests', async () => {
  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  const unsupported = await handler({ httpMethod: 'POST', headers: {} })
  assert.equal(unsupported.statusCode, 405)
  assert.equal(unsupported.headers.allow, 'GET')
})
