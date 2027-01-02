import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../netlify/functions/student-progress.mjs'

test('deployed student-progress function rejects unauthenticated and unsupported requests', async () => {
  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  assert.equal((await handler({ httpMethod: 'DELETE', headers: {} })).statusCode, 401)
  const unsupported = await handler({ httpMethod: 'PUT', headers: {} })
  assert.equal(unsupported.statusCode, 405)
  assert.equal(unsupported.headers.allow, 'GET, POST, PATCH, DELETE')
})
