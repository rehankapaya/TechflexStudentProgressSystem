import test from 'node:test'
import assert from 'node:assert/strict'
import { createCoursesBatchesHandler, createStudentsHandler, HttpError } from '../netlify/functions-shared/students-handler.mjs'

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

test('reports Pulse configuration faults as service errors with safe diagnostic codes', async () => {
  const loggedErrors = []
  const handler = createStudentsHandler({
    authorize: async () => {
      throw Object.assign(new Error('private configuration details'), {
        code: 'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON_PROJECT_MISMATCH',
      })
    },
    readStudents: async () => assert.fail('Must not read portal data when Pulse auth is misconfigured'),
    logger: { error: (...args) => loggedErrors.push(args) },
  })
  const response = await handler(validRequest)

  assert.equal(response.statusCode, 503)
  assert.equal(JSON.parse(response.body).error, 'Pulse authentication service is not configured correctly. Contact an administrator.')
  assert.equal(response.body.includes('private configuration details'), false)
  assert.deepEqual(loggedErrors, [[
    'Student directory request failed.',
    { code: 'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON_PROJECT_MISMATCH' },
  ]])
})

test('returns a safe service error for token-verification infrastructure failures', async () => {
  const handler = createStudentsHandler({
    authorize: async () => {
      throw new HttpError(503, 'Pulse authentication is temporarily unavailable. Contact an administrator.')
    },
    readStudents: async () => assert.fail('Must not read portal data when token verification fails'),
  })
  const response = await handler(validRequest)

  assert.equal(response.statusCode, 503)
  assert.deepEqual(JSON.parse(response.body), {
    error: 'Pulse authentication is temporarily unavailable. Contact an administrator.',
  })
})

test('course and batch data uses the same authorization gate and safe error responses', async () => {
  const calls = []
  const handler = createCoursesBatchesHandler({
    authorize: async (token) => calls.push(`authorized:${token}`),
    readCoursesBatches: async () => {
      calls.push('read')
      return { courses: [], batches: [], statusWarnings: [], dataWarnings: [] }
    },
  })
  const response = await handler(validRequest)

  assert.equal(response.statusCode, 200)
  assert.deepEqual(calls, ['authorized:test-token', 'read'])

  const deniedHandler = createCoursesBatchesHandler({
    authorize: async () => { throw new HttpError(403, 'An active authorized Pulse profile is required.') },
    readCoursesBatches: async () => assert.fail('Must not read portal data for unauthorized users'),
  })
  assert.equal((await deniedHandler(validRequest)).statusCode, 403)
})
