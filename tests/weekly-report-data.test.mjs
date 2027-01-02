import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canEditReportStatus,
  canTransitionReportStatus,
  computeReportingPeriod,
  INSUFFICIENT_DATA_LABEL,
} from '../netlify/functions-shared/weekly-report-config.mjs'
import {
  applyReportUpdate,
  buildWeeklyReportDocument,
  buildWeeklyReportId,
  evaluateExistingReportAction,
  parseWeeklyReportGeneratePayload,
  parseWeeklyReportGetQuery,
  parseWeeklyReportUpdatePayload,
  resolveBatchStudentsForReport,
  validatePeriod,
} from '../netlify/functions-shared/weekly-report-data.mjs'

const student = {
  sourceStudentKey: 'stu-1',
  studentId: 'TF-101',
  name: 'Sara Ali',
  contact: '+92-300-9999999',
  status: 'active',
  enrollments: [
    {
      sourceEnrollmentKey: 'enr-web',
      courseName: 'Web Development',
      courseStatus: 'active',
      timeslot: 'Evening',
    },
    {
      sourceEnrollmentKey: 'enr-py',
      courseName: 'Python',
      courseStatus: 'active',
      timeslot: 'Morning',
    },
  ],
}

const assessments = [
  {
    id: 'a-in-1',
    title: 'Quiz 1',
    assessmentType: 'Quiz',
    assessmentDate: '2027-01-04',
    courseName: 'Web Development',
    timeslot: 'Evening',
    totalMarks: 20,
    createdBy: 'inst-1',
    createdAt: '2027-01-04T10:00:00.000Z',
  },
  {
    id: 'a-in-2',
    title: 'Lab 1',
    assessmentType: 'Practical',
    assessmentDate: '2027-01-06',
    courseName: 'Web Development',
    timeslot: 'Evening',
    totalMarks: 50,
    createdBy: 'inst-1',
    createdAt: '2027-01-06T10:00:00.000Z',
  },
  {
    id: 'a-outside',
    title: 'Old Quiz',
    assessmentType: 'Quiz',
    assessmentDate: '2026-12-20',
    courseName: 'Web Development',
    timeslot: 'Evening',
    totalMarks: 10,
    createdBy: 'inst-1',
    createdAt: '2026-12-20T10:00:00.000Z',
  },
  {
    id: 'a-other-inst',
    title: 'Test 1',
    assessmentType: 'Test',
    assessmentDate: '2027-01-05',
    courseName: 'Web Development',
    timeslot: 'Evening',
    totalMarks: 40,
    createdBy: 'inst-2',
    createdAt: '2027-01-05T10:00:00.000Z',
  },
]

const results = [
  {
    id: 'r-1',
    assessmentId: 'a-in-1',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    obtainedMarks: 17,
    resultStatus: 'present',
    remarks: 'Great focus',
  },
  {
    id: 'r-2',
    assessmentId: 'a-in-2',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    obtainedMarks: null,
    resultStatus: 'absent',
    remarks: 'Family event',
  },
  {
    id: 'r-3',
    assessmentId: 'a-outside',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    obtainedMarks: 2,
    resultStatus: 'present',
    remarks: '',
  },
  {
    id: 'r-4',
    assessmentId: 'a-other-inst',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    obtainedMarks: 20,
    resultStatus: 'present',
    remarks: 'Needs revision',
  },
  {
    id: 'r-wrong-enr',
    assessmentId: 'a-in-1',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-py',
    obtainedMarks: 5,
    resultStatus: 'present',
    remarks: '',
  },
]

test('computes configurable reporting periods without hardcoded weekdays', () => {
  // 2027-01-06 is Wednesday.
  const mondayStart = computeReportingPeriod('2027-01-06', { weekStartDay: 1, periodLengthDays: 7 })
  assert.deepEqual(mondayStart, { weekStartDate: '2027-01-04', weekEndDate: '2027-01-10' })

  const sundayStart = computeReportingPeriod('2027-01-06', { weekStartDay: 0, periodLengthDays: 7 })
  assert.deepEqual(sundayStart, { weekStartDate: '2027-01-03', weekEndDate: '2027-01-09' })

  const saturdayFiveDay = computeReportingPeriod('2027-01-06', { weekStartDay: 6, periodLengthDays: 5 })
  assert.deepEqual(saturdayFiveDay, { weekStartDate: '2027-01-02', weekEndDate: '2027-01-06' })

  assert.throws(() => validatePeriod('2027-01-10', '2027-01-04'), { statusCode: 400 })
  assert.throws(() => validatePeriod('2027-01-01', '2027-03-01'), { statusCode: 400 })
})

test('builds weekly report document filtering by date, enrollment, and excluding absent from average', () => {
  const adminDoc = buildWeeklyReportDocument({
    student,
    enrollment: student.enrollments[0],
    sourceCourseKey: 'c-1',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    assessments,
    results,
    instructorFeedback: '  Keep up the consistent effort.  ',
    status: 'draft',
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(adminDoc.contact, undefined)
  assert.equal(adminDoc.instituteName, 'TechFlex Institute')
  assert.equal(adminDoc.studentName, 'Sara Ali')
  assert.equal(adminDoc.studentId, 'TF-101')
  assert.equal(adminDoc.instructorFeedback, 'Keep up the consistent effort.')
  assert.equal(adminDoc.assessmentSummary.length, 3) // excludes a-outside & r-wrong-enr
  assert.equal(adminDoc.performanceSummary.totalAssessments, 3)
  assert.equal(adminDoc.performanceSummary.presentAssessments, 2)
  assert.equal(adminDoc.performanceSummary.absentAssessments, 1)
  // Mean of 85% (17/20) and 50% (20/40) = 67.5%
  assert.equal(adminDoc.performanceSummary.averagePercentage, 67.5)
  assert.equal(adminDoc.performanceSummary.displayAverage, '67.50%')
  assert.equal(adminDoc.performanceSummary.performanceIndicator.label, 'Satisfactory')
  const absentItem = adminDoc.assessmentSummary.find((item) => item.assessmentId === 'a-in-2')
  assert.equal(absentItem.obtainedMarks, null)
  assert.equal(absentItem.percentage, null)
  assert.equal(adminDoc.assessmentRemarks.length, 3)
})

test('displays insufficient data label when no valid present assessments exist', () => {
  const doc = buildWeeklyReportDocument({
    student,
    enrollment: student.enrollments[0],
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    assessments: [
      assessments[1], // absent only
      { ...assessments[0], totalMarks: 0 }, // invalid total marks
    ],
    results: [
      results[1], // absent
      { id: 'r-bad', assessmentId: 'a-in-1', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-web', obtainedMarks: 5, resultStatus: 'present' },
    ],
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(doc.performanceSummary.averagePercentage, null)
  assert.equal(doc.performanceSummary.displayAverage, INSUFFICIENT_DATA_LABEL)
  assert.equal(doc.performanceSummary.performanceIndicator.key, 'no-data')
  assert.equal(doc.performanceSummary.invalidAssessments, 1)
  assert.ok(doc.dataWarnings.some((warning) => warning.entity === 'invalid assessment total marks'))
})

test('builds deterministic report IDs to prevent duplicates per student, enrollment, and week', () => {
  const idA = buildWeeklyReportId({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
  })
  const idB = buildWeeklyReportId({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
  })
  const idDifferentEnrollment = buildWeeklyReportId({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-py',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
  })
  const idDifferentWeek = buildWeeklyReportId({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-web',
    weekStartDate: '2027-01-11',
    weekEndDate: '2027-01-17',
  })

  assert.equal(idA, idB)
  assert.notEqual(idA, idDifferentEnrollment)
  assert.notEqual(idA, idDifferentWeek)
})

test('enforces draft regeneration, approved/sent protection, and status transition rules', () => {
  const admin = { uid: 'admin-1', role: 'admin' }
  const inst1 = { uid: 'inst-1', role: 'instructor' }
  const inst2 = { uid: 'inst-2', role: 'instructor' }

  assert.equal(evaluateExistingReportAction(null, inst1, false).operation, 'create')
  assert.equal(evaluateExistingReportAction({ status: 'draft', createdBy: 'inst-1' }, inst1, false).operation, 'skip')
  assert.equal(evaluateExistingReportAction({ status: 'draft', createdBy: 'inst-1' }, inst1, true).operation, 'update')
  assert.equal(evaluateExistingReportAction({ status: 'generated', createdBy: 'inst-1' }, inst1, true).operation, 'update')
  assert.equal(evaluateExistingReportAction({ status: 'approved', createdBy: 'inst-1' }, admin, true).allowed, false)
  assert.equal(evaluateExistingReportAction({ status: 'sent', createdBy: 'inst-1' }, admin, true).allowed, false)
  assert.equal(evaluateExistingReportAction({ status: 'draft', createdBy: 'inst-1' }, inst2, true).allowed, false)

  assert.equal(canEditReportStatus('draft'), true)
  assert.equal(canEditReportStatus('generated'), true)
  assert.equal(canEditReportStatus('approved'), false)
  assert.equal(canEditReportStatus('sent'), false)

  assert.equal(canTransitionReportStatus('draft', 'generated'), true)
  assert.equal(canTransitionReportStatus('generated', 'approved'), true)
  assert.equal(canTransitionReportStatus('draft', 'sent'), false)
  assert.equal(canTransitionReportStatus('approved', 'draft'), false)
  assert.equal(canTransitionReportStatus('approved', 'sent'), false)
  assert.equal(canTransitionReportStatus('sent', 'approved'), false)

  const approved = applyReportUpdate(
    { status: 'generated', createdBy: 'inst-1', instructorFeedback: '', statusHistory: [] },
    { reportId: 'wpr_1', status: 'approved', instructorFeedback: 'Well done!' },
    inst1,
    '2027-01-08T12:00:00.000Z',
  )
  assert.equal(approved.status, 'approved')
  assert.equal(approved.approved, true)
  assert.equal(approved.instructorFeedback, 'Well done!')
  assert.equal(approved.statusHistory.length, 1)

  assert.throws(() => applyReportUpdate(
    { status: 'approved', createdBy: 'inst-1', statusHistory: [] },
    { reportId: 'wpr_1', instructorFeedback: 'Trying to edit' },
    admin,
    '2027-01-09T12:00:00.000Z',
  ), { statusCode: 409 })
})

test('validates API query and payload schemas strictly', () => {
  assert.throws(() => parseWeeklyReportGetQuery({ unknown: '1' }), { statusCode: 400 })
  assert.throws(() => parseWeeklyReportGetQuery({ status: 'invalid' }), { statusCode: 400 })
  assert.throws(() => parseWeeklyReportUpdatePayload({ reportId: 'wpr_1', status: 'sent' }), { statusCode: 403 })
  assert.throws(() => parseWeeklyReportGeneratePayload({
    action: 'generate',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    courseName: 'Web Development',
    timeslot: 'Evening',
    batchId: JSON.stringify(['Web Development', 'Evening']),
    status: 'approved',
  }), { statusCode: 400 })
})

test('scopes batch student resolution strictly for instructors', () => {
  const req = { courseName: 'Web Development', timeslot: 'Evening' }
  const targetsInst1 = resolveBatchStudentsForReport([student], req, { uid: 'inst-1', role: 'instructor' }, results, assessments)
  assert.equal(targetsInst1.length, 1)

  const targetsInst3 = resolveBatchStudentsForReport([student], req, { uid: 'inst-3', role: 'instructor' }, results, assessments)
  assert.equal(targetsInst3.length, 0)

  const targetsAdmin = resolveBatchStudentsForReport([student], req, { uid: 'admin-1', role: 'admin' }, results, assessments)
  assert.equal(targetsAdmin.length, 1)
})
