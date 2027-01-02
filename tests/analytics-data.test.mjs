import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAnalyticsPayload,
  computeStudentTrend,
  parseAnalyticsQuery,
} from '../netlify/functions-shared/analytics-data.mjs'

const courses = [
  { sourceCourseKey: 'c-1', name: 'Web Development' },
  { sourceCourseKey: 'c-2', name: 'Graphic Design' },
]
const batches = [
  { courseName: 'Web Development', timeslot: 'Evening', students: [] },
  { courseName: 'Graphic Design', timeslot: 'Morning', students: [] },
]
const students = [
  {
    sourceStudentKey: 'stu-1',
    studentId: 'TF-01',
    name: 'Aisha Khan',
    status: 'active',
    enrollments: [
      { sourceEnrollmentKey: 'enr-1', courseName: 'Web Development', timeslot: 'Evening', courseStatus: 'active' },
      { sourceEnrollmentKey: 'enr-1b', courseName: 'Graphic Design', timeslot: 'Morning', courseStatus: 'active' },
    ],
  },
  {
    sourceStudentKey: 'stu-2',
    studentId: 'TF-02',
    name: 'Bilal Ahmed',
    status: 'active',
    enrollments: [
      { sourceEnrollmentKey: 'enr-2', courseName: 'Graphic Design', timeslot: 'Morning', courseStatus: 'active' },
    ],
  },
  {
    sourceStudentKey: 'stu-inactive',
    studentId: 'TF-03',
    name: 'Former Student',
    status: 'inactive',
    enrollments: [
      { sourceEnrollmentKey: 'enr-3', courseName: 'Web Development', timeslot: 'Evening', courseStatus: 'active' },
    ],
  },
]
const assessments = [
  {
    id: 'a-1',
    title: 'Quiz 1',
    assessmentType: 'Quiz',
    assessmentDate: '2027-01-05',
    courseName: 'Web Development',
    timeslot: 'Evening',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    totalMarks: 20,
    resultCount: 1,
    createdBy: 'inst-1',
    createdAt: '2027-01-05T10:00:00.000Z',
  },
  {
    id: 'a-2',
    title: 'Lab 1',
    assessmentType: 'Practical',
    assessmentDate: '2027-01-09',
    courseName: 'Web Development',
    timeslot: 'Evening',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    totalMarks: 20,
    resultCount: 1,
    createdBy: 'inst-1',
    createdAt: '2027-01-09T10:00:00.000Z',
  },
  {
    id: 'a-3',
    title: 'Design Critique',
    assessmentType: 'Assignment',
    assessmentDate: '2027-01-07',
    courseName: 'Graphic Design',
    timeslot: 'Morning',
    batchId: JSON.stringify(['Graphic Design', 'Morning']),
    totalMarks: 25,
    resultCount: 1,
    createdBy: 'inst-2',
    createdAt: '2027-01-07T10:00:00.000Z',
  },
]
const results = [
  { id: 'r-1', assessmentId: 'a-1', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', studentId: 'TF-01', obtainedMarks: 16, resultStatus: 'present' }, // 80%
  { id: 'r-2', assessmentId: 'a-2', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', studentId: 'TF-01', obtainedMarks: 18, resultStatus: 'present' }, // 90%
  { id: 'r-3', assessmentId: 'a-3', sourceStudentKey: 'stu-2', sourceEnrollmentKey: 'enr-2', studentId: 'TF-02', obtainedMarks: 10, resultStatus: 'present' }, // 40%
]
const reports = [
  {
    reportId: 'wpr-1',
    sourceStudentKey: 'stu-1',
    studentName: 'Aisha Khan',
    courseName: 'Web Development',
    timeslot: 'Evening',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    status: 'sent',
    createdBy: 'inst-1',
    updatedAt: '2027-01-10T10:00:00.000Z',
  },
  {
    reportId: 'wpr-2',
    sourceStudentKey: 'stu-2',
    studentName: 'Bilal Ahmed',
    courseName: 'Graphic Design',
    timeslot: 'Morning',
    batchId: JSON.stringify(['Graphic Design', 'Morning']),
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    status: 'approved',
    createdBy: 'inst-2',
    updatedAt: '2027-01-10T11:00:00.000Z',
  },
  {
    reportId: 'wpr-3',
    sourceStudentKey: 'stu-1',
    studentName: 'Aisha Khan',
    courseName: 'Web Development',
    timeslot: 'Evening',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    weekStartDate: '2027-01-11',
    weekEndDate: '2027-01-17',
    status: 'draft',
    createdBy: 'inst-1',
    updatedAt: '2027-01-12T10:00:00.000Z',
  },
]
const deliveries = [
  { deliveryId: 'wdr-1', reportId: 'wpr-1', studentName: 'Aisha Khan', weekStartDate: '2027-01-04', status: 'manually_confirmed', createdBy: 'inst-1', updatedAt: '2027-01-10T12:00:00.000Z' },
  { deliveryId: 'wdr-2', reportId: 'wpr-2', studentName: 'Bilal Ahmed', weekStartDate: '2027-01-04', status: 'whatsapp_opened', createdBy: 'inst-2', updatedAt: '2027-01-10T12:30:00.000Z' },
]
const instructors = [
  { uid: 'inst-1', name: 'Instructor One', role: 'instructor' },
  { uid: 'inst-2', name: 'Instructor Two', role: 'instructor' },
]

test('parseAnalyticsQuery validates filters and blocks instructor cross-user query', () => {
  const admin = { uid: 'admin-1', role: 'admin' }
  const inst = { uid: 'inst-1', role: 'instructor' }

  assert.throws(() => parseAnalyticsQuery({ bad: '1' }, admin), { statusCode: 400 })
  assert.throws(() => parseAnalyticsQuery({ from: '2027-02-01', to: '2027-01-01' }, admin), { statusCode: 400 })
  assert.throws(() => parseAnalyticsQuery({ assessmentType: 'Unknown' }, admin), { statusCode: 400 })
  assert.throws(() => parseAnalyticsQuery({ reportingWeek: 'bad' }, admin), { statusCode: 400 })
  assert.throws(() => parseAnalyticsQuery({ instructorUid: 'inst-2' }, inst), { statusCode: 403 })
  assert.equal(parseAnalyticsQuery({ instructorUid: 'inst-2' }, admin).instructorUid, 'inst-2')
})

test('computes accurate institute-wide admin analytics distinguishing students and enrollments', () => {
  const payload = buildAnalyticsPayload({
    courses,
    batches,
    students,
    assessments,
    results,
    reports,
    deliveries,
    instructors,
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(payload.scope.mode, 'institute-wide')
  assert.equal(payload.overview.activeStudents, 2) // excludes inactive
  assert.equal(payload.overview.activeEnrollments, 3) // stu-1 has 2 active enrollments + stu-2 has 1
  assert.equal(payload.overview.totalCourses, 2)
  assert.equal(payload.overview.totalBatches, 2)
  assert.equal(payload.overview.totalAssessments, 3)
  assert.equal(payload.overview.totalWeeklyReports, 3)
  assert.equal(payload.overview.approvedReports, 2)
  assert.equal(payload.overview.manuallyConfirmedReports, 1)
  assert.equal(payload.overview.pendingWhatsAppConfirmations, 1)
  assert.equal(payload.whatsAppAnalytics.manualConfirmationRate, 50)

  assert.equal(payload.studentPerformance.strongPerformers.length, 1)
  assert.equal(payload.studentPerformance.strongPerformers[0].averagePercentage, 85)
  assert.equal(payload.studentPerformance.strongPerformers[0].trend, 'improving')
  assert.equal(payload.studentPerformance.needsImprovement.length, 1)
  assert.equal(payload.studentPerformance.needsImprovement[0].studentId, 'TF-02')

  assert.equal(payload.instructorAnalytics.length, 2)
  const inst1 = payload.instructorAnalytics.find((item) => item.uid === 'inst-1')
  assert.equal(inst1.assessmentsCreated, 2)
  assert.equal(inst1.studentsAssessed, 1)
  assert.equal(inst1.reportsGenerated, 2)
  assert.equal(inst1.manuallyConfirmed, 1)
})

test('scopes instructor analytics strictly and hides instructor-wide table', () => {
  const payload = buildAnalyticsPayload({
    courses,
    batches,
    students,
    assessments,
    results,
    reports,
    deliveries,
    instructors,
    user: { uid: 'inst-1', role: 'instructor' },
  })

  assert.equal(payload.scope.mode, 'instructor-scoped')
  assert.equal(payload.overview.activeStudents, 1)
  assert.equal(payload.overview.totalAssessments, 2)
  assert.equal(payload.overview.totalWeeklyReports, 2)
  assert.equal(payload.instructorAnalytics, null)
  assert.deepEqual(payload.filterOptions.instructors, [])
})

test('computes student improvement and decline trends accurately', () => {
  assert.equal(computeStudentTrend([80]), 'insufficient')
  assert.equal(computeStudentTrend([60, 72]), 'improving')
  assert.equal(computeStudentTrend([85, 70]), 'declining')
  assert.equal(computeStudentTrend([75, 77]), 'steady')
})
