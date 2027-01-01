import test from 'node:test'
import assert from 'node:assert/strict'
import { handler } from '../netlify/functions/students.mjs'

test('deployed function handler enforces GET and Pulse bearer token presence', async () => {
  const methodResponse = await handler({ httpMethod: 'POST', headers: {} })
  assert.equal(methodResponse.statusCode, 405)
  assert.equal(methodResponse.headers.allow, 'GET')

  const authResponse = await handler({ httpMethod: 'GET', headers: {} })
  assert.equal(authResponse.statusCode, 401)
})
