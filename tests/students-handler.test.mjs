import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudentsHandler, HttpError } from '../netlify/functions-shared/students-handler.mjs'

const validRequest = {
  httpMethod: 'GET',
  headers: { authorization: 'Bearer test-token' },
  queryStringParameters: {},
}

test('rejects missing token without calling the integration', async () => {
  let called = false
  const handler = createStudentsHandler({
    authorize: async () => { called = true },
    readStudents: async () => { called = true },
  })
  const response = await handler({ httpMethod: 'GET', headers: {} })

  assert.equal(response.statusCode, 401)
  assert.equal(called, false)
})

test('rejects non-GET methods and unsupported query parameters', async () => {
  const handler = createStudentsHandler({
    authorize: async () => {},
    readStudents: async () => ({ students: [] }),
  })

  assert.equal((await handler({ ...validRequest, httpMethod: 'POST' })).statusCode, 405)
  assert.equal((await handler({ ...validRequest, queryStringParameters: { role: 'admin' } })).statusCode, 400)
})

test('returns data only after authorization succeeds', async () => {
  const calls = []
  const handler = createStudentsHandler({
    authorize: async (token) => calls.push(`authorized:${token}`),
    readStudents: async () => {
      calls.push('read')
      return { students: [{ sourceStudentKey: 's1' }], statusWarnings: [], dataWarnings: [] }
    },
  })
  const response = await handler(validRequest)

  assert.equal(response.statusCode, 200)
  assert.deepEqual(calls, ['authorized:test-token', 'read'])
  assert.equal(response.headers['cache-control'], 'no-store')
})

test('returns explicit authorization errors and masks upstream failures', async () => {
  const loggedErrors = []
  const unauthorizedHandler = createStudentsHandler({
    authorize: async () => { throw new HttpError(403, 'An active authorized Pulse profile is required.') },
    readStudents: async () => assert.fail('Must not read portal data for unauthorized users'),
  })
  assert.equal((await unauthorizedHandler(validRequest)).statusCode, 403)

  const failingHandler = createStudentsHandler({
    authorize: async () => {},
    readStudents: async () => { throw new Error('upstream internal detail') },
    logger: { error: (...args) => loggedErrors.push(args) },
  })
  const response = await failingHandler(validRequest)
  assert.equal(response.statusCode, 500)
  assert.equal(JSON.parse(response.body).error, 'Unable to load student data. Please retry.')
  assert.equal(response.body.includes('upstream internal detail'), false)
  assert.equal(loggedErrors.length, 1)
})
