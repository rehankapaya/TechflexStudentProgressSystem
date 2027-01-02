import test from 'node:test'
import assert from 'node:assert/strict'
import { createReportsHandler } from '../netlify/functions-shared/reports-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

const students = [
  {
    sourceStudentKey: 'stu-1',
    studentId: 'TF-01',
    name: 'Aisha Khan',
    contact: '+92-300-1111111',
    status: 'active',
    enrollments: [{
      sourceEnrollmentKey: 'enr-1',
      courseName: 'Web Development',
      courseStatus: 'active',
      timeslot: 'Evening',
      classType: 'Onsite',
      enrolledAt: '2026-12-01',
      duration: 6,
    }],
  },
  {
    sourceStudentKey: 'stu-2',
    studentId: 'TF-02',
    name: 'Bilal Ahmed',
    contact: '+92-300-2222222',
    status: 'active',
    enrollments: [{
      sourceEnrollmentKey: 'enr-2',
      courseName: 'Graphic Design',
      courseStatus: 'active',
      timeslot: 'Morning',
      classType: 'Online',
      enrolledAt: '2026-12-05',
      duration: 4,
    }],
  },
]

const assessmentDocs = [
  {
    id: 'a-1',
    exists: true,
    data: () => ({
      title: 'Week 1 Quiz',
      sourceCourseKey: 'c-1',
      courseName: 'Web Development',
      batchId: JSON.stringify(['Web Development', 'Evening']),
      timeslot: 'Evening',
      assessmentDate: '2027-01-05',
      assessmentType: 'Quiz',
      totalMarks: 10,
      description: '',
      createdBy: 'inst-1',
      createdAt: { toDate: () => new Date('2027-01-05T10:00:00.000Z') },
      resultCount: 1,
      privateField: 'hidden',
    }),
  },
  {
    id: 'a-2',
    exists: true,
    data: () => ({
      title: 'Design Task',
      sourceCourseKey: 'c-2',
      courseName: 'Graphic Design',
      batchId: JSON.stringify(['Graphic Design', 'Morning']),
      timeslot: 'Morning',
      assessmentDate: '2027-01-12',
      assessmentType: 'Assignment',
      totalMarks: 20,
      description: '',
      createdBy: 'inst-2',
      createdAt: { toDate: () => new Date('2027-01-12T10:00:00.000Z') },
      resultCount: 1,
    }),
  },
]

const resultDocs = [
  {
    id: 'r-1',
    data: () => ({
      assessmentId: 'a-1',
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      studentId: 'TF-01',
      obtainedMarks: 9,
      percentage: 90,
      resultStatus: 'present',
      remarks: 'Great work',
      recordedBy: 'inst-1',
    }),
  },
  {
    id: 'r-2',
    data: () => ({
      assessmentId: 'a-2',
      sourceStudentKey: 'stu-2',
      sourceEnrollmentKey: 'enr-2',
      studentId: 'TF-02',
      obtainedMarks: 16,
      percentage: 80,
      resultStatus: 'present',
      remarks: '',
      recordedBy: 'inst-2',
    }),
  },
]

function createFakeFirestore(queries) {
  const assessmentMap = new Map(assessmentDocs.map((doc) => [doc.id, doc]))
  return {
    getAll: async (...refs) => {
      queries.push(['getAll', refs.map((ref) => ref.id)])
      return refs.map((ref) => assessmentMap.get(ref.id) || { id: ref.id, exists: false })
    },
    collection: (name) => ({
      doc: (id) => ({ collection: name, id }),
      get: async () => {
        queries.push([name, 'all'])
        return { docs: name === 'assessments' ? assessmentDocs : (name === 'student_progress_entries' ? [] : resultDocs) }
      },
      where: (field, operator, value) => {
        queries.push([name, field, operator, value])
        return {
          get: async () => {
            if (name === 'student_progress_entries') return { docs: [] }
            if (name === 'assessments') {
              return { docs: assessmentDocs.filter((doc) => doc.data()[field] === value) }
            }
            if (operator === 'in') {
              return { docs: resultDocs.filter((doc) => value.includes(doc.data()[field])) }
            }
            return { docs: resultDocs.filter((doc) => doc.data()[field] === value) }
          },
        }
      },
    }),
  }
}

test('rejects unsupported methods, missing token, and unauthorized users before reading data', async () => {
  let touched = false
  const handler = createReportsHandler({
    authorize: async () => { throw new HttpError(403, 'An active authorized Pulse profile is required.') },
    getFirestore: () => { touched = true },
    readStudents: async () => { touched = true },
  })

  const wrongMethod = await handler({ httpMethod: 'POST', headers: {} })
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'GET')

  const missingToken = await handler({ httpMethod: 'GET', headers: {} })
  assert.equal(missingToken.statusCode, 401)

  const forbidden = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer bad-role' },
    queryStringParameters: {},
  })
  assert.equal(forbidden.statusCode, 403)
  assert.equal(touched, false)
})

test('admin listing reads all assessments and returns student progress without parent contact', async () => {
  const queries = []
  const handler = createReportsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => createFakeFirestore(queries),
    readStudents: async () => ({ students, statusWarnings: [], dataWarnings: [] }),
  })

  const response = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin-token' },
    queryStringParameters: {},
  })
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(body.rows.length, 2)
  assert.equal(body.rows[0].contact, undefined)
  assert.deepEqual(queries[0], ['assessments', 'all'])
  assert.deepEqual(queries[1], ['student_progress_entries', 'all'])
  assert.deepEqual(queries[2], ['assessment_results', 'assessmentId', 'in', ['a-1', 'a-2']])
})

test('instructor individual report reads shared combined data across instructors', async () => {
  const queries = []
  const handler = createReportsHandler({
    authorize: async () => ({ uid: 'inst-1', role: 'instructor' }),
    getFirestore: () => createFakeFirestore(queries),
    readStudents: async () => ({ students, statusWarnings: [], dataWarnings: [] }),
  })

  const allowed = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst-token' },
    queryStringParameters: { sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1' },
  })
  const allowedBody = JSON.parse(allowed.body)
  assert.equal(allowed.statusCode, 200)
  assert.equal(allowedBody.performance.averagePercentage, 90)
  assert.equal(allowedBody.student.contact, undefined)
  assert.equal(allowedBody.scope.mode, 'shared')
  assert.deepEqual(queries, [
    ['assessment_results', 'sourceStudentKey', '==', 'stu-1'],
    ['student_progress_entries', 'sourceStudentKey', '==', 'stu-1'],
    ['getAll', ['a-1']],
  ])

  const otherStudent = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst-token' },
    queryStringParameters: { sourceStudentKey: 'stu-2', sourceEnrollmentKey: 'enr-2' },
  })
  assert.equal(otherStudent.statusCode, 200)
  assert.equal(JSON.parse(otherStudent.body).performance.averagePercentage, 80)
})

test('returns 404 before querying Firestore when student or enrollment is missing', async () => {
  let firestoreCalled = false
  const handler = createReportsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => {
      firestoreCalled = true
      return createFakeFirestore([])
    },
    readStudents: async () => ({ students, statusWarnings: [], dataWarnings: [] }),
  })

  const response = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin-token' },
    queryStringParameters: { sourceStudentKey: 'missing', sourceEnrollmentKey: 'enr-1' },
  })
  assert.equal(response.statusCode, 404)
  assert.equal(firestoreCalled, false)
})

test('returns 400 on invalid query parameters before reading data', async () => {
  let touched = false
  const handler = createReportsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => { touched = true },
    readStudents: async () => { touched = true },
  })

  const response = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin-token' },
    queryStringParameters: { from: '2027-02-01', to: '2027-01-01' },
  })
  assert.equal(response.statusCode, 400)
  assert.equal(touched, false)
})

test('instructor listing includes students with non-assessment unified progress entries while enforcing scope', async () => {
  const unifiedDocs = [
    {
      id: 'u-1',
      exists: true,
      data: () => ({
        progressEntryId: 'u-1',
        sourceStudentKey: 'stu-1',
        sourceEnrollmentKey: 'enr-1',
        sourceCourseKey: 'c-1',
        courseName: 'Web Development',
        timeslot: 'Evening',
        batchId: JSON.stringify(['Web Development', 'Evening']),
        progressDate: '2026-12-30',
        attendanceStatus: 'present',
        activityTypes: ['learning_activity'],
        learningActivity: { topic: 'Selection Tool', understanding: 'Good' },
        assessmentDetails: null,
        createdBy: 'inst-uzan',
      }),
    },
  ]

  const fakeDb = {
    getAll: async () => [],
    collection: (name) => ({
      doc: (id) => ({ collection: name, id }),
      get: async () => ({ docs: name === 'student_progress_entries' ? unifiedDocs : [] }),
      where: (field, operator, value) => ({
        get: async () => {
          if (name === 'student_progress_entries') {
            return { docs: unifiedDocs.filter((doc) => doc.data()[field] === value) }
          }
          return { docs: [] }
        },
      }),
    }),
  }

  const uzanHandler = createReportsHandler({
    authorize: async () => ({ uid: 'inst-uzan', role: 'instructor' }),
    getFirestore: () => fakeDb,
    readStudents: async () => ({ students, statusWarnings: [], dataWarnings: [] }),
  })
  const otherHandler = createReportsHandler({
    authorize: async () => ({ uid: 'inst-other', role: 'instructor' }),
    getFirestore: () => fakeDb,
    readStudents: async () => ({ students, statusWarnings: [], dataWarnings: [] }),
  })

  const uzanRes = await uzanHandler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer uzan' },
    queryStringParameters: { from: '2026-12-28', to: '2027-01-01' },
  })
  const uzanBody = JSON.parse(uzanRes.body)
  assert.equal(uzanRes.statusCode, 200)
  assert.equal(uzanBody.scope.mode, 'shared')
  assert.equal(uzanBody.rows.length, 2)
  const stu1Row = uzanBody.rows.find((row) => row.sourceStudentKey === 'stu-1')
  assert.equal(stu1Row.totalAssessments, 0)
  assert.equal(stu1Row.progressEntriesCount, 1)
  assert.equal(stu1Row.averagePercentage, null)

  const otherRes = await otherHandler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer other' },
    queryStringParameters: { from: '2026-12-28', to: '2027-01-01' },
  })
  const otherBody = JSON.parse(otherRes.body)
  assert.equal(otherRes.statusCode, 200)
  assert.equal(otherBody.scope.mode, 'shared')
  const matched = otherBody.rows.find((row) => row.sourceStudentKey === 'stu-1')
  assert.equal(matched.progressEntriesCount, 1)
})
