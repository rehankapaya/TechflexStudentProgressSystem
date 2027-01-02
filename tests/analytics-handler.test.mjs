import test from 'node:test'
import assert from 'node:assert/strict'
import { createAnalyticsHandler } from '../netlify/functions-shared/analytics-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

function createFakeFirestore() {
  const collections = {
    assessments: [{
      id: 'a-1',
      data: () => ({
        title: 'Quiz 1',
        courseName: 'Web Development',
        timeslot: 'Evening',
        batchId: JSON.stringify(['Web Development', 'Evening']),
        assessmentType: 'Quiz',
        assessmentDate: '2027-01-05',
        totalMarks: 10,
        resultCount: 1,
        createdBy: 'inst-1',
        createdAt: '2027-01-05T10:00:00.000Z',
      }),
    }],
    assessment_results: [{
      id: 'r-1',
      data: () => ({
        assessmentId: 'a-1',
        sourceStudentKey: 'stu-1',
        sourceEnrollmentKey: 'enr-1',
        studentId: 'TF-01',
        obtainedMarks: 9,
        resultStatus: 'present',
      }),
    }],
    weekly_parent_reports: [],
    whatsapp_delivery_records: [],
    users: [{
      id: 'inst-1',
      data: () => ({ name: 'Instructor One', email: 'secret@example.com', role: 'instructor' }),
    }],
  }
  const touchedCollections = []
  return {
    touchedCollections,
    collection: (name) => ({
      get: async () => {
        touchedCollections.push(name)
        return { docs: collections[name] || [] }
      },
      where: (field, operator, value) => ({
        get: async () => {
          touchedCollections.push(name)
          const docs = (collections[name] || []).filter((doc) => (
            operator === 'in' ? value.includes(doc.data()[field]) : doc.data()[field] === value
          ))
          return { docs }
        },
      }),
    }),
  }
}

test('rejects unauthorized requests and non-GET methods before reading data', async () => {
  let touched = false
  const handler = createAnalyticsHandler({
    authorize: async () => { throw new HttpError(403, 'Unauthorized') },
    getFirestore: () => { touched = true },
    readCatalog: async () => { touched = true },
  })
  assert.equal((await handler({ httpMethod: 'POST', headers: {} })).statusCode, 405)
  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  assert.equal((await handler({ httpMethod: 'GET', headers: { authorization: 'Bearer bad' } })).statusCode, 403)
  assert.equal(touched, false)
})

test('instructor request never reads users collection and admin response omits user email', async () => {
  const instStore = createFakeFirestore()
  const instHandler = createAnalyticsHandler({
    authorize: async () => ({ uid: 'inst-1', role: 'instructor' }),
    getFirestore: () => instStore,
    readCatalog: async () => ({
      courses: [{ sourceCourseKey: 'c-1', name: 'Web Development' }],
      batches: [{ courseName: 'Web Development', timeslot: 'Evening', students: [] }],
      students: [],
    }),
  })
  const instRes = await instHandler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst' },
    queryStringParameters: {},
  })
  assert.equal(instRes.statusCode, 200)
  assert.ok(!instStore.touchedCollections.includes('users'))

  const adminStore = createFakeFirestore()
  const adminHandler = createAnalyticsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => adminStore,
    readCatalog: async () => ({
      courses: [{ sourceCourseKey: 'c-1', name: 'Web Development' }],
      batches: [{ courseName: 'Web Development', timeslot: 'Evening', students: [] }],
      students: [],
    }),
  })
  const adminRes = await adminHandler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: {},
  })
  assert.equal(adminRes.statusCode, 200)
  assert.ok(!adminRes.body.includes('secret@example.com'))
})
