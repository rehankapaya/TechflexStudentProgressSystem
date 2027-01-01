import test from 'node:test'
import assert from 'node:assert/strict'
import { createPulseAuthorizer } from '../netlify/functions-shared/pulse-auth.mjs'

test('authorizes active admins and instructors from their verified Firestore profiles', async () => {
  for (const role of ['admin', 'instructor']) {
    const calls = []
    const authorize = createPulseAuthorizer({
      verifyIdToken: async (token) => {
        calls.push(`verified:${token}`)
        return { uid: 'pulse-user' }
      },
      getProfile: async (uid) => {
        calls.push(`profile:${uid}`)
        return { isActive: true, role }
      },
    })

    await authorize('valid-token')
    assert.deepEqual(calls, ['verified:valid-token', 'profile:pulse-user'])
  }
})

test('rejects invalid tokens, inactive users, missing profiles, and unsupported roles', async () => {
  const invalidToken = createPulseAuthorizer({
    verifyIdToken: async () => { throw new Error('bad signature') },
    getProfile: async () => assert.fail('Must not read a profile for an invalid token'),
  })
  await assert.rejects(invalidToken('bad-token'), { statusCode: 401 })

  for (const profile of [
    null,
    { isActive: false, role: 'admin' },
    { isActive: true, role: 'learner' },
  ]) {
    const authorize = createPulseAuthorizer({
      verifyIdToken: async () => ({ uid: 'pulse-user' }),
      getProfile: async () => profile,
    })
    await assert.rejects(authorize('valid-token'), { statusCode: 403 })
  }
})
