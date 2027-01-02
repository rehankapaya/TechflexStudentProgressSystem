import test from 'node:test'
import assert from 'node:assert/strict'
import { createAssessmentsHandler } from '../netlify/functions-shared/assessments-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

const event = {
  httpMethod: 'POST',
  headers: { authorization: 'Bearer pulse-token' },
  queryStringParameters: {},
  body: JSON.stringify({
    title: 'Batch quiz',
    sourceCourseKey: 'course-key',
    courseName: 'Web Development',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    timeslot: 'Evening',
    assessmentDate: '2027-01-02',
    assessmentType: 'Quiz',
    totalMarks: 10,
    results: [
      {
        sourceStudentKey: 'student-1',
        sourceEnrollmentKey: 'enrollment-1',
        resultStatus: 'present',
        obtainedMarks: 7,
        remarks: '',
      },
    ],
  }),
}

function createFakeFirestore() {
  const writes = []
  const refs = []
  return {
    writes,
    refs,
    collection: (name) => ({
      doc: (id) => {
        const ref = { collection: name, id: id || 'assessment-generated-id' }
        refs.push(ref)
        return ref
      },
    }),
    batch: () => ({
      create: (ref, data) => writes.push({ ref, data }),
      commit: async () => {},
    }),
  }
}

const source = {
  course: { sourceCourseKey: 'course-key', name: 'Web Development', enrollmentCount: 1 },
  batch: {
    courseName: 'Web Development',
    timeslot: 'Evening',
    students: [{
      sourceStudentKey: 'student-1',
      studentId: 'ST-01',
      status: 'active',
      enrollments: [{ sourceEnrollmentKey: 'enrollment-1', courseStatus: 'active' }],
    }],
  },
}

test('creates an assessment and all result documents in one authorized batch', async () => {
  const firestore = createFakeFirestore()
  const calls = []
  const handler = createAssessmentsHandler({
    authorize: async (token) => {
      calls.push(`authorized:${token}`)
      return { uid: 'instructor-uid', role: 'instructor' }
    },
    getFirestore: () => firestore,
    getSourceBatch: async () => {
      calls.push('read-source')
      return source
    },
    serverTimestamp: () => 'server-timestamp',
  })

  const response = await handler(event)
  const body = JSON.parse(response.body)
  assert.equal(response.statusCode, 201)
  assert.deepEqual(body, { assessmentId: 'assessment-generated-id', resultCount: 1 })
  assert.deepEqual(calls, ['authorized:pulse-token', 'read-source'])
  assert.equal(firestore.writes.length, 2)
  assert.equal(firestore.writes[0].ref.collection, 'assessments')
  assert.equal(firestore.writes[0].data.createdBy, 'instructor-uid')
  assert.equal(firestore.writes[0].data.createdAt, 'server-timestamp')
  assert.equal(firestore.writes[1].ref.collection, 'assessment_results')
  assert.equal(firestore.writes[1].data.assessmentId, 'assessment-generated-id')
  assert.equal(firestore.writes[1].data.sourceEnrollmentKey, 'enrollment-1')
  assert.equal(firestore.writes[1].data.percentage, 70)
})

test('does not access either source when the caller is unauthorized', async () => {
  let touched = false
  const handler = createAssessmentsHandler({
    authorize: async () => { throw new HttpError(403, 'An active authorized Pulse profile is required.') },
    getFirestore: () => { touched = true },
    getSourceBatch: async () => { touched = true },
    serverTimestamp: () => 'server-timestamp',
  })

  const response = await handler(event)
  assert.equal(response.statusCode, 403)
  assert.equal(touched, false)
})

test('prevents duplicate assessment-result documents from being overwritten', async () => {
  const firestore = createFakeFirestore()
  firestore.batch = () => ({
    create: (ref, data) => firestore.writes.push({ ref, data }),
    commit: async () => { throw Object.assign(new Error('already exists'), { code: 6 }) },
  })
  const handler = createAssessmentsHandler({
    authorize: async () => ({ uid: 'instructor-uid', role: 'instructor' }),
    getFirestore: () => firestore,
    getSourceBatch: async () => source,
    serverTimestamp: () => 'server-timestamp',
    logger: { error() {} },
  })

  const response = await handler(event)
  assert.equal(response.statusCode, 409)
  assert.equal(JSON.parse(response.body).error, 'A result already exists for one of these students in this assessment.')
})

test('rejects missing authorization and unsupported methods before reading Firestore', async () => {
  let touched = false
  const handler = createAssessmentsHandler({
    authorize: async () => { touched = true },
    getFirestore: () => { touched = true },
    getSourceBatch: async () => { touched = true },
    serverTimestamp: () => 'server-timestamp',
  })

  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  assert.equal((await handler({ ...event, httpMethod: 'DELETE' })).statusCode, 405)
  assert.equal(touched, false)
})

test('lists only instructor-owned assessments and their results', async () => {
  const queries = []
  const assessmentDocument = {
    id: 'assessment-1',
    data: () => ({
      title: 'Quiz',
      sourceCourseKey: 'course-key',
      courseName: 'Web Development',
      batchId: 'batch-key',
      timeslot: 'Evening',
      assessmentDate: '2027-01-02',
      assessmentType: 'Quiz',
      totalMarks: 10,
      description: '',
      createdBy: 'instructor-uid',
      createdAt: { toDate: () => new Date('2027-01-02T10:00:00.000Z') },
      resultCount: 1,
      extraPrivateField: 'must not be returned',
    }),
  }
  const resultDocument = {
    id: 'assessment-1_student',
    data: () => ({
      assessmentId: 'assessment-1',
      sourceStudentKey: 'student-1',
      sourceEnrollmentKey: 'enrollment-1',
      studentId: 'ST-01',
      obtainedMarks: 8,
      percentage: 80,
      resultStatus: 'present',
      remarks: '',
      recordedBy: 'instructor-uid',
    }),
  }
  const firestore = {
    collection: (name) => ({
      where: (field, operator, value) => {
        queries.push([name, field, operator, value])
        return {
          get: async () => ({
            docs: name === 'assessments' ? [assessmentDocument] : [resultDocument],
          }),
        }
      },
    }),
  }
  const handler = createAssessmentsHandler({
    authorize: async () => ({ uid: 'instructor-uid', role: 'instructor' }),
    getFirestore: () => firestore,
    getSourceBatch: async () => assert.fail('GET must not read portal source'),
    serverTimestamp: () => 'server-timestamp',
  })

  const response = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer pulse-token' },
    queryStringParameters: {},
  })
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.deepEqual(queries, [
    ['assessments', 'createdBy', '==', 'instructor-uid'],
    ['assessment_results', 'assessmentId', 'in', ['assessment-1']],
  ])
  assert.equal(body.assessments.length, 1)
  assert.equal(body.results.length, 1)
  assert.equal(body.assessments[0].extraPrivateField, undefined)
})
