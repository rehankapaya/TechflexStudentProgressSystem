import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createAdminUsersHandler,
  validateCreateUserPayload,
} from '../netlify/functions-shared/admin-users-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

function createFakeEnv({ failFirestoreSet = false, failAuthCode = null } = {}) {
  const authUsers = new Map()
  const deletedUids = []
  const firestoreUsers = new Map()
  let counter = 1

  const auth = {
    createUser: async ({ email, password, displayName, disabled }) => {
      if (failAuthCode) {
        throw Object.assign(new Error(failAuthCode), { code: failAuthCode })
      }
      if ([...authUsers.values()].some((user) => user.email === email)) {
        throw Object.assign(new Error('already exists'), { code: 'auth/email-already-exists' })
      }
      const uid = `uid-${counter++}`
      const record = { uid, email, password, displayName, disabled }
      authUsers.set(uid, record)
      return { uid, email, displayName }
    },
    deleteUser: async (uid) => {
      deletedUids.push(uid)
      authUsers.delete(uid)
    },
  }

  const firestore = {
    collection: (name) => {
      assert.equal(name, 'users')
      return {
        get: async () => ({
          docs: [...firestoreUsers.entries()].map(([id, data]) => ({
            id,
            data: () => data,
          })),
        }),
        doc: (id) => ({
          set: async (data) => {
            if (failFirestoreSet) throw new Error('firestore write failed')
            firestoreUsers.set(id, data)
          },
        }),
      }
    },
  }

  return { auth, authUsers, deletedUids, firestore, firestoreUsers }
}

const validPayload = {
  name: 'Usman Tariq',
  email: 'Usman@TechFlex.edu',
  password: 'StrongPassword123!',
  role: 'instructor',
  isActive: true,
  sourcePortalUid: 'portal-42',
}

test('validateCreateUserPayload enforces strict validation and normalizes email', () => {
  const parsed = validateCreateUserPayload(validPayload)
  assert.equal(parsed.email, 'usman@techflex.edu')
  assert.equal(parsed.role, 'instructor')
  assert.equal(parsed.sourcePortalUid, 'portal-42')

  assert.throws(() => validateCreateUserPayload({ ...validPayload, name: '   ' }), { statusCode: 400 })
  assert.throws(() => validateCreateUserPayload({ ...validPayload, email: 'not-an-email' }), { statusCode: 400 })
  assert.throws(() => validateCreateUserPayload({ ...validPayload, password: 'short' }), { statusCode: 400 })
  assert.throws(() => validateCreateUserPayload({ ...validPayload, role: 'superadmin' }), { statusCode: 400 })
  assert.throws(() => validateCreateUserPayload({ ...validPayload, isActive: 'yes' }), { statusCode: 400 })
})

test('rejects unauthenticated, instructor, and unsupported requests before accessing Auth or Firestore', async () => {
  let touched = false
  const handler = createAdminUsersHandler({
    authorize: async (token) => {
      if (token === 'inst') return { uid: 'inst-1', role: 'instructor' }
      throw new HttpError(401, 'Invalid token')
    },
    getAuth: () => { touched = true },
    getFirestore: () => { touched = true },
    serverTimestamp: () => '2027-01-02T15:00:00.000Z',
  })

  assert.equal((await handler({ httpMethod: 'DELETE', headers: {} })).statusCode, 405)
  assert.equal((await handler({ httpMethod: 'POST', headers: {} })).statusCode, 401)
  assert.equal((await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst' },
    queryStringParameters: {},
  })).statusCode, 403)
  assert.equal((await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst' },
    body: JSON.stringify(validPayload),
  })).statusCode, 403)
  assert.equal(touched, false)
})

test('admin creates user in Auth and Firestore without returning password and can list users', async () => {
  const env = createFakeEnv()
  const handler = createAdminUsersHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getAuth: () => env.auth,
    getFirestore: () => env.firestore,
    serverTimestamp: () => '2027-01-02T15:00:00.000Z',
    now: () => new Date('2027-01-02T15:00:00.000Z'),
  })

  const createRes = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify(validPayload),
  })
  const createBody = JSON.parse(createRes.body)

  assert.equal(createRes.statusCode, 201)
  assert.equal(createBody.user.uid, 'uid-1')
  assert.equal(createBody.user.email, 'usman@techflex.edu')
  assert.equal(createBody.user.role, 'instructor')
  assert.equal(createBody.user.createdBy, 'admin-1')
  assert.equal(createBody.user.password, undefined)
  assert.ok(!createRes.body.includes('StrongPassword123!'))

  const stored = env.firestoreUsers.get('uid-1')
  assert.equal(stored.name, 'Usman Tariq')
  assert.equal(stored.role, 'instructor')
  assert.equal(stored.isActive, true)
  assert.equal(stored.sourcePortalUid, 'portal-42')
  assert.equal(stored.password, undefined)

  // Duplicate email returns 409.
  const dupRes = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify(validPayload),
  })
  assert.equal(dupRes.statusCode, 409)

  // Admin can list users.
  const listRes = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: {},
  })
  assert.equal(listRes.statusCode, 200)
  assert.equal(JSON.parse(listRes.body).users.length, 1)
})

test('admin can fetch source portal staff with includePortalStaff=true while instructors are blocked', async () => {
  const env = createFakeEnv()
  let portalCalled = false
  const handler = createAdminUsersHandler({
    authorize: async (token) => (
      token === 'admin' ? { uid: 'admin-1', role: 'admin' } : { uid: 'inst-1', role: 'instructor' }
    ),
    getAuth: () => env.auth,
    getFirestore: () => env.firestore,
    readPortalStaff: async () => {
      portalCalled = true
      return {
        staff: [{ sourcePortalUid: 'p-1', name: 'Ali', email: 'ali@techflex.edu', alreadyProvisioned: false }],
        nodesChecked: ['users', 'staff'],
        warnings: [],
      }
    },
    serverTimestamp: () => '2027-01-02T15:00:00.000Z',
  })

  const denied = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst' },
    queryStringParameters: { includePortalStaff: 'true' },
  })
  assert.equal(denied.statusCode, 403)
  assert.equal(portalCalled, false)

  const ok = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: { includePortalStaff: 'true' },
  })
  const body = JSON.parse(ok.body)
  assert.equal(ok.statusCode, 200)
  assert.equal(body.portalStaff.length, 1)
  assert.deepEqual(body.portalNodesChecked, ['users', 'staff'])

  const badParam = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: { includePortalStaff: 'invalid' },
  })
  assert.equal(badParam.statusCode, 400)
})

test('rolls back Firebase Auth user if Firestore profile creation fails', async () => {
  const env = createFakeEnv({ failFirestoreSet: true })
  const handler = createAdminUsersHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getAuth: () => env.auth,
    getFirestore: () => env.firestore,
    serverTimestamp: () => '2027-01-02T15:00:00.000Z',
    logger: { error() {} },
  })

  const res = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify(validPayload),
  })
  assert.equal(res.statusCode, 500)
  assert.deepEqual(env.deletedUids, ['uid-1'])
  assert.equal(env.authUsers.size, 0)
})
