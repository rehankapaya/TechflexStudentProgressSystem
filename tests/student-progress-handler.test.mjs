import test from 'node:test'
import assert from 'node:assert/strict'
import { createStudentProgressHandler } from '../netlify/functions-shared/student-progress-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

function createFakeStore() {
  const entries = new Map()
  const makeSnap = (id) => ({ id, exists: entries.has(id), data: () => entries.get(id) })
  return {
    entries,
    runTransaction: async (fn) => fn({
      get: async (ref) => makeSnap(ref.id),
      create: (ref, data) => entries.set(ref.id, structuredClone(data)),
      update: (ref, data) => entries.set(ref.id, { ...entries.get(ref.id), ...structuredClone(data) }),
    }),
    collection: () => ({
      doc: (id) => ({
        id,
        get: async () => makeSnap(id),
        update: async (data) => entries.set(id, { ...entries.get(id), ...structuredClone(data) }),
        delete: async () => entries.delete(id),
      }),
      get: async () => ({ docs: [...entries.keys()].map(makeSnap) }),
      where: (field, op, value) => ({
        get: async () => ({
          docs: [...entries.entries()].filter(([, d]) => d[field] === value).map(([id]) => makeSnap(id)),
        }),
      }),
    }),
  }
}

const source = {
  course: { sourceCourseKey: 'c-1', name: 'Web Dev', enrollmentCount: 2 },
  batch: {
    courseName: 'Web Dev',
    timeslot: 'Evening',
    students: [
      { sourceStudentKey: 'stu-1', studentId: 'TF-01', name: 'Ali', status: 'active', enrollments: [{ sourceEnrollmentKey: 'enr-1', courseStatus: 'active' }] },
      { sourceStudentKey: 'stu-2', studentId: 'TF-02', name: 'Sara', status: 'active', enrollments: [{ sourceEnrollmentKey: 'enr-2', courseStatus: 'active' }] },
    ],
  },
}

const postBody = {
  sourceCourseKey: 'c-1',
  courseName: 'Web Dev',
  timeslot: 'Evening',
  batchId: JSON.stringify(['Web Dev', 'Evening']),
  progressDate: '2027-01-02',
  entries: [{
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    attendanceStatus: 'present',
    activityTypes: ['learning_activity'],
    learningActivity: { topic: 'Flexbox', understanding: 'Good' },
  }],
}

test('saves unified entries, prevents duplicates, supports PATCH, and enforces instructor scope', async () => {
  const store = createFakeStore()
  const handler = createStudentProgressHandler({
    authorize: async (token) => {
      if (token === 'admin') return { uid: 'admin-1', role: 'admin' }
      if (token === 'inst1') return { uid: 'inst-1', role: 'instructor' }
      if (token === 'inst2') return { uid: 'inst-2', role: 'instructor' }
      throw new HttpError(401, 'Invalid')
    },
    getFirestore: () => store,
    getSourceBatch: async () => source,
    serverTimestamp: () => '2027-01-02T10:00:00.000Z',
    now: () => new Date('2027-01-02T10:00:00.000Z'),
  })

  // Unauthenticated & unsupported method.
  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  assert.equal((await handler({ httpMethod: 'PUT', headers: {} })).statusCode, 405)

  // Instructor 1 creates entry.
  const createRes = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst1' },
    body: JSON.stringify(postBody),
  })
  assert.equal(createRes.statusCode, 201)
  const entryId = JSON.parse(createRes.body).entries[0].progressEntryId

  // Duplicate single create returns 409.
  const dupRes = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst1' },
    body: JSON.stringify(postBody),
  })
  assert.equal(dupRes.statusCode, 409)

  // Instructor 2 can view Instructor 1's entry (shared read) but cannot edit or delete it.
  const inst2List = JSON.parse((await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst2' },
    queryStringParameters: {},
  })).body)
  assert.equal(inst2List.entries.length, 1)
  assert.equal(inst2List.scope.mode, 'shared')
  assert.equal((await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer inst2' },
    body: JSON.stringify({ progressEntryId: entryId, ...postBody.entries[0] }),
  })).statusCode, 403)

  // Instructor 1 can edit own entry; Admin can view all.
  const patchRes = await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer inst1' },
    body: JSON.stringify({
      progressEntryId: entryId,
      ...postBody.entries[0],
      teacherRemarks: 'Updated note',
    }),
  })
  assert.equal(patchRes.statusCode, 200)
  assert.equal(JSON.parse(patchRes.body).entry.teacherRemarks, 'Updated note')

  const adminList = JSON.parse((await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: {},
  })).body)
  assert.equal(adminList.entries.length, 1)

  // DELETE validation and authorization.
  assert.equal((await handler({
    httpMethod: 'DELETE',
    headers: {},
    queryStringParameters: { progressEntryId: entryId },
  })).statusCode, 401)
  assert.equal((await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer inst1' },
    queryStringParameters: {},
  })).statusCode, 400)
  assert.equal((await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer inst1' },
    queryStringParameters: { progressEntryId: entryId, extra: '1' },
  })).statusCode, 400)
  assert.equal((await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer inst1' },
    queryStringParameters: { progressEntryId: 'missing-id' },
  })).statusCode, 404)
  assert.equal((await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer inst2' },
    queryStringParameters: { progressEntryId: entryId },
  })).statusCode, 403)

  // Instructor 1 deletes own entry.
  const deleteRes = await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer inst1' },
    queryStringParameters: { progressEntryId: entryId },
  })
  assert.equal(deleteRes.statusCode, 200)
  assert.deepEqual(JSON.parse(deleteRes.body), { deleted: true, progressEntryId: entryId })
  assert.equal(store.entries.size, 0)

  // Admin can delete an entry created by an instructor.
  const secondRes = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst1' },
    body: JSON.stringify(postBody),
  })
  assert.equal(secondRes.statusCode, 201)
  const secondEntryId = JSON.parse(secondRes.body).entries[0].progressEntryId
  const adminDeleteRes = await handler({
    httpMethod: 'DELETE',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: { progressEntryId: secondEntryId },
  })
  assert.equal(adminDeleteRes.statusCode, 200)
  assert.equal(store.entries.size, 0)
})
