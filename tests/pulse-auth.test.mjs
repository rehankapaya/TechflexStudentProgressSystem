import test from 'node:test'
import assert from 'node:assert/strict'
import { createPulseAuthorizer } from '../netlify/functions-shared/pulse-auth.mjs'

test('authorizes active admins and instructors from their verified Firestore profiles', async () => {
  for (const role of ['admin', 'instructor']) {
    const calls = []
    const authorize = createPulseAuthorizer({
      getAuthClient: () => ({
        verifyIdToken: async (token) => {
          calls.push(`verified:${token}`)
          return { uid: 'pulse-user' }
        },
      }),
      getProfile: async (uid) => {
        calls.push(`profile:${uid}`)
        return { isActive: true, role }
      },
    })

    assert.deepEqual(await authorize('valid-token'), { uid: 'pulse-user', role })
    assert.deepEqual(calls, ['verified:valid-token', 'profile:pulse-user'])
  }
})

test('rejects invalid tokens, inactive users, missing profiles, and unsupported roles', async () => {
  const loggedWarnings = []
  const invalidToken = createPulseAuthorizer({
    getAuthClient: () => ({
      verifyIdToken: async () => { throw Object.assign(new Error('token expired'), { code: 'auth/id-token-expired' }) },
    }),
    getProfile: async () => assert.fail('Must not read a profile for an invalid token'),
    logger: { warn: (...args) => loggedWarnings.push(args) },
  })
  await assert.rejects(invalidToken('bad-token'), { statusCode: 401 })
  assert.deepEqual(loggedWarnings, [[
    'Pulse Firebase ID token was rejected.',
    { code: 'auth/id-token-expired' },
  ]])

  for (const profile of [
    null,
    { isActive: false, role: 'admin' },
    { isActive: true, role: 'learner' },
  ]) {
    const authorize = createPulseAuthorizer({
      getAuthClient: () => ({ verifyIdToken: async () => ({ uid: 'pulse-user' }) }),
      getProfile: async () => profile,
    })
    await assert.rejects(authorize('valid-token'), { statusCode: 403 })
  }
})

test('does not classify Pulse Admin SDK configuration errors as invalid tokens', async () => {
  const authorize = createPulseAuthorizer({
    getAuthClient: () => {
      throw Object.assign(new Error('Pulse project configuration is invalid.'), {
        code: 'PULSE_FIREBASE_PROJECT_ID_MISMATCH',
      })
    },
    getProfile: async () => assert.fail('Must not read a profile before token verification'),
  })

  await assert.rejects(authorize('valid-token'), { code: 'PULSE_FIREBASE_PROJECT_ID_MISMATCH' })
})

test('reports verification service failures separately from rejected tokens', async () => {
  const loggedErrors = []
  const authorize = createPulseAuthorizer({
    getAuthClient: () => ({
      verifyIdToken: async () => {
        throw Object.assign(new Error('service unavailable'), { code: 'app/network-error' })
      },
    }),
    getProfile: async () => assert.fail('Must not read a profile before token verification'),
    logger: { error: (...args) => loggedErrors.push(args) },
  })

  await assert.rejects(authorize('valid-token'), {
    statusCode: 503,
    message: 'Pulse authentication is temporarily unavailable. Contact an administrator.',
  })
  assert.deepEqual(loggedErrors, [[
    'Pulse Firebase token verification service failed.',
    { code: 'app/network-error' },
  ]])
})
