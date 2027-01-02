import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../netlify/functions/courses-batches.mjs'

test('deployed Courses and Batches function requires a GET and Pulse bearer token', async () => {
  const methodResponse = await handler({ httpMethod: 'POST', headers: {} })
  assert.equal(methodResponse.statusCode, 405)
  assert.equal(methodResponse.headers.allow, 'GET')

  const authResponse = await handler({ httpMethod: 'GET', headers: {} })
  assert.equal(authResponse.statusCode, 401)
})
