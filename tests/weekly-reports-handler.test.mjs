import test from 'node:test'
import assert from 'node:assert/strict'
import { createWeeklyReportsHandler } from '../netlify/functions-shared/weekly-reports-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

function createInMemoryFirestore(assessments, results) {
  const reports = new Map()

  const makeReportSnap = (id) => ({
    id,
    exists: reports.has(id),
    data: () => reports.get(id),
  })

  return {
    reports,
    getAll: async (...refs) => refs.map((ref) => makeReportSnap(ref.id)),
    runTransaction: async (fn) => {
      const transaction = {
        get: async (ref) => makeReportSnap(ref.id),
        create: (ref, data) => {
          if (reports.has(ref.id)) throw Object.assign(new Error('exists'), { code: 6 })
          reports.set(ref.id, structuredClone(data))
        },
        update: (ref, data) => {
          if (!reports.has(ref.id)) throw new Error('missing')
          reports.set(ref.id, { ...reports.get(ref.id), ...structuredClone(data) })
        },
      }
      return fn(transaction)
    },
    collection: (name) => ({
      doc: (id) => ({
        collection: name,
        id,
        get: async () => makeReportSnap(id),
      }),
      get: async () => {
        if (name === 'weekly_parent_reports') {
          return { docs: [...reports.keys()].map((id) => makeReportSnap(id)) }
        }
        if (name === 'assessments') {
          return { docs: assessments.map((doc) => ({ id: doc.id, data: () => doc })) }
        }
        if (name === 'student_progress_entries') {
          return { docs: [] }
        }
        return { docs: results.map((doc) => ({ id: doc.id, data: () => doc })) }
      },
      where: (field, operator, value) => ({
        get: async () => {
          if (name === 'student_progress_entries') {
            return { docs: [] }
          }
          if (name === 'weekly_parent_reports') {
            return {
              docs: [...reports.entries()]
                .filter(([, data]) => data[field] === value)
                .map(([id]) => makeReportSnap(id)),
            }
          }
          if (name === 'assessments') {
            return {
              docs: assessments
                .filter((doc) => doc[field] === value)
                .map((doc) => ({ id: doc.id, data: () => doc })),
            }
          }
          if (operator === 'in') {
            return {
              docs: results
                .filter((doc) => value.includes(doc[field]))
                .map((doc) => ({ id: doc.id, data: () => doc })),
            }
          }
          return {
            docs: results
              .filter((doc) => doc[field] === value)
              .map((doc) => ({ id: doc.id, data: () => doc })),
          }
        },
      }),
    }),
  }
}

function makeFixture() {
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
        courseName: 'Web Development',
        courseStatus: 'active',
        timeslot: 'Evening',
      }],
    },
  ]
  const assessments = [
    {
      id: 'a-1',
      title: 'Week 1 Quiz',
      sourceCourseKey: 'c-1',
      courseName: 'Web Development',
      batchId: JSON.stringify(['Web Development', 'Evening']),
      timeslot: 'Evening',
      assessmentDate: '2027-01-05',
      assessmentType: 'Quiz',
      totalMarks: 20,
      createdBy: 'inst-1',
      createdAt: '2027-01-05T10:00:00.000Z',
    },
    {
      id: 'a-2',
      title: 'Week 1 Lab',
      sourceCourseKey: 'c-1',
      courseName: 'Web Development',
      batchId: JSON.stringify(['Web Development', 'Evening']),
      timeslot: 'Evening',
      assessmentDate: '2027-01-06',
      assessmentType: 'Practical',
      totalMarks: 20,
      createdBy: 'inst-2',
      createdAt: '2027-01-06T10:00:00.000Z',
    },
  ]
  const results = [
    {
      id: 'r-1',
      assessmentId: 'a-1',
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      studentId: 'TF-01',
      obtainedMarks: 18,
      percentage: 90,
      resultStatus: 'present',
      remarks: 'Excellent participation',
    },
    {
      id: 'r-2',
      assessmentId: 'a-2',
      sourceStudentKey: 'stu-2',
      sourceEnrollmentKey: 'enr-2',
      studentId: 'TF-02',
      obtainedMarks: 14,
      percentage: 70,
      resultStatus: 'present',
      remarks: '',
    },
  ]
  const firestore = createInMemoryFirestore(assessments, results)
  return { students, firestore }
}

const batchBody = {
  action: 'generate',
  weekStartDate: '2027-01-04',
  weekEndDate: '2027-01-10',
  sourceCourseKey: 'c-1',
  courseName: 'Web Development',
  timeslot: 'Evening',
  batchId: JSON.stringify(['Web Development', 'Evening']),
  status: 'draft',
}

test('rejects unauthenticated, unauthorized, and unsupported requests', async () => {
  const { students, firestore } = makeFixture()
  const handler = createWeeklyReportsHandler({
    authorize: async () => { throw new HttpError(403, 'Unauthorized') },
    getFirestore: () => firestore,
    readStudents: async () => ({ students }),
    serverTimestamp: () => '2027-01-07T00:00:00.000Z',
  })

  assert.equal((await handler({ httpMethod: 'DELETE', headers: {} })).statusCode, 405)
  assert.equal((await handler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  assert.equal((await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer invalid' },
    queryStringParameters: {},
  })).statusCode, 403)
})

test('generates, prevents duplicates, regenerates drafts, and protects approved reports', async () => {
  const { students, firestore } = makeFixture()
  const handler = createWeeklyReportsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => firestore,
    readStudents: async () => ({ students }),
    serverTimestamp: () => '2027-01-07T00:00:00.000Z',
    now: () => new Date('2027-01-07T00:00:00.000Z'),
  })

  // First generate creates 2 draft reports.
  const first = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ ...batchBody, instructorFeedback: 'Great week!' }),
  })
  const firstBody = JSON.parse(first.body)
  assert.equal(first.statusCode, 201)
  assert.equal(firstBody.created, 2)
  assert.equal(firstBody.reports[0].contact, undefined)

  // Duplicate generate without overwriteDrafts skips both.
  const duplicate = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify(batchBody),
  })
  const dupBody = JSON.parse(duplicate.body)
  assert.equal(dupBody.created, 0)
  assert.equal(dupBody.updated, 0)
  assert.equal(dupBody.skipped.length, 2)

  // Approve first report.
  const firstReportId = firstBody.reports[0].reportId
  const approved = await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ reportId: firstReportId, status: 'approved' }),
  })
  assert.equal(approved.statusCode, 200)
  assert.equal(JSON.parse(approved.body).report.status, 'approved')

  // Regenerating drafts updates only the draft report and skips the approved report.
  const regen = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ ...batchBody, overwriteDrafts: true, status: 'generated' }),
  })
  const regenBody = JSON.parse(regen.body)
  assert.equal(regenBody.updated, 1)
  assert.equal(regenBody.skipped.length, 1)
  assert.equal(regenBody.skipped[0].reportId, firstReportId)
  // Preserves previous feedback when regenerating without explicit override.
  assert.equal(regenBody.reports[0].instructorFeedback, 'Great week!')

  // Editing an approved report directly fails with 409.
  const editApproved = await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ reportId: firstReportId, instructorFeedback: 'Modified' }),
  })
  assert.equal(editApproved.statusCode, 409)

  // Manual transition to 'sent' is forbidden.
  const draftReportId = firstBody.reports[1].reportId
  const markSent = await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ reportId: draftReportId, status: 'sent' }),
  })
  assert.equal(markSent.statusCode, 403)
})

test('preserves historical snapshot after source student name changes', async () => {
  const { students, firestore } = makeFixture()
  let liveName = 'Aisha Khan'
  const handler = createWeeklyReportsHandler({
    authorize: async () => ({ uid: 'admin-1', role: 'admin' }),
    getFirestore: () => firestore,
    readStudents: async () => ({
      students: [{ ...students[0], name: liveName }],
    }),
    serverTimestamp: () => '2027-01-07T00:00:00.000Z',
    now: () => new Date('2027-01-07T00:00:00.000Z'),
  })

  const created = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify(batchBody),
  })
  const reportId = JSON.parse(created.body).reports[0].reportId

  // Change live student name afterwards.
  liveName = 'Aisha Siddiqui'
  const fetched = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: { reportId },
  })
  assert.equal(fetched.statusCode, 200)
  assert.equal(JSON.parse(fetched.body).report.studentName, 'Aisha Khan')
})

test('enforces instructor scope on generate, preview, read, and update', async () => {
  const { students, firestore } = makeFixture()
  const handler = createWeeklyReportsHandler({
    authorize: async (token) => (
      token === 'inst-1' ? { uid: 'inst-1', role: 'instructor' } : { uid: 'inst-2', role: 'instructor' }
    ),
    getFirestore: () => firestore,
    readStudents: async () => ({ students }),
    serverTimestamp: () => '2027-01-07T00:00:00.000Z',
    now: () => new Date('2027-01-07T00:00:00.000Z'),
  })

  // inst-1 can only generate for stu-1 (has inst-1's assessment).
  const inst1Gen = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst-1' },
    body: JSON.stringify(batchBody),
  })
  const inst1Body = JSON.parse(inst1Gen.body)
  assert.equal(inst1Body.created, 1)
  assert.equal(inst1Body.reports[0].sourceStudentKey, 'stu-1')
  const inst1ReportId = inst1Body.reports[0].reportId

  // inst-1 targeting stu-2 directly is denied with 403.
  const deniedTarget = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst-1' },
    body: JSON.stringify({
      ...batchBody,
      sourceStudentKey: 'stu-2',
      sourceEnrollmentKey: 'enr-2',
    }),
  })
  assert.equal(deniedTarget.statusCode, 403)

  // inst-2 cannot read or edit inst-1's report.
  assert.equal((await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst-2' },
    queryStringParameters: { reportId: inst1ReportId },
  })).statusCode, 403)
  assert.equal((await handler({
    httpMethod: 'PATCH',
    headers: { authorization: 'Bearer inst-2' },
    body: JSON.stringify({ reportId: inst1ReportId, instructorFeedback: 'Hijack' }),
  })).statusCode, 403)

  // inst-2 listing does not include inst-1's report.
  const inst2List = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst-2' },
    queryStringParameters: {},
  })
  assert.equal(JSON.parse(inst2List.body).reports.length, 0)
})
