import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildIndividualStudentReport,
  buildStudentProgressListings,
  calculatePerformanceSummary,
  parseReportQuery,
} from '../netlify/functions-shared/report-data.mjs'
import { getPerformanceIndicator } from '../netlify/functions-shared/performance-config.mjs'

const students = [
  {
    sourceStudentKey: 'stu-1',
    studentId: 'TF-001',
    name: 'Aisha Khan',
    contact: '+92-300-0000001',
    status: 'active',
    enrollments: [
      {
        sourceEnrollmentKey: 'enr-1',
        courseName: 'Web Development',
        courseStatus: 'active',
        timeslot: '5:00 PM - 7:00 PM',
        classType: 'Onsite',
        enrolledAt: '2026-11-01',
        duration: 6,
      },
      {
        sourceEnrollmentKey: 'enr-1b',
        courseName: 'Python Basics',
        courseStatus: 'coursecomplete',
        timeslot: '7:00 PM - 9:00 PM',
        classType: 'Online',
        enrolledAt: '2026-05-01',
        duration: 3,
      },
    ],
  },
  {
    sourceStudentKey: 'stu-2',
    studentId: 'TF-002',
    name: 'Bilal Ahmed',
    contact: '+92-300-0000002',
    status: 'active',
    enrollments: [
      {
        sourceEnrollmentKey: 'enr-2',
        courseName: 'Graphic Design',
        courseStatus: 'active',
        timeslot: '3:00 PM - 5:00 PM',
        classType: 'Onsite',
        enrolledAt: '2026-12-01',
        duration: 4,
      },
    ],
  },
  {
    sourceStudentKey: 'stu-no-enr',
    studentId: 'TF-003',
    name: 'No Enrollment',
    status: 'active',
    enrollments: [],
  },
]

const assessments = [
  {
    id: 'a-1',
    title: 'HTML Quiz',
    assessmentType: 'Quiz',
    assessmentDate: '2027-01-05',
    courseName: 'Web Development',
    timeslot: '5:00 PM - 7:00 PM',
    batchId: JSON.stringify(['Web Development', '5:00 PM - 7:00 PM']),
    totalMarks: 20,
    createdBy: 'inst-1',
    createdAt: '2027-01-05T10:00:00.000Z',
  },
  {
    id: 'a-2',
    title: 'CSS Practical',
    assessmentType: 'Practical',
    assessmentDate: '2027-01-12',
    courseName: 'Web Development',
    timeslot: '5:00 PM - 7:00 PM',
    batchId: JSON.stringify(['Web Development', '5:00 PM - 7:00 PM']),
    totalMarks: 50,
    createdBy: 'inst-1',
    createdAt: '2027-01-12T10:00:00.000Z',
  },
  {
    id: 'a-3',
    title: 'JS Test',
    assessmentType: 'Test',
    assessmentDate: '2027-01-19',
    courseName: 'Web Development',
    timeslot: '5:00 PM - 7:00 PM',
    batchId: JSON.stringify(['Web Development', '5:00 PM - 7:00 PM']),
    totalMarks: 40,
    createdBy: 'inst-2',
    createdAt: '2027-01-19T10:00:00.000Z',
  },
  {
    id: 'a-4',
    title: 'Design Critique',
    assessmentType: 'Assignment',
    assessmentDate: '2027-01-15',
    courseName: 'Graphic Design',
    timeslot: '3:00 PM - 5:00 PM',
    batchId: JSON.stringify(['Graphic Design', '3:00 PM - 5:00 PM']),
    totalMarks: 25,
    createdBy: 'inst-2',
    createdAt: '2027-01-15T10:00:00.000Z',
  },
]

const results = [
  {
    id: 'r-1',
    assessmentId: 'a-1',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    studentId: 'TF-001',
    obtainedMarks: 18,
    percentage: 90,
    resultStatus: 'present',
    remarks: 'Strong fundamentals',
  },
  {
    id: 'r-2',
    assessmentId: 'a-2',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    studentId: 'TF-001',
    obtainedMarks: null,
    percentage: null,
    resultStatus: 'absent',
    remarks: 'Medical leave',
  },
  {
    id: 'r-3',
    assessmentId: 'a-3',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    studentId: 'TF-001',
    obtainedMarks: 30,
    percentage: 75,
    resultStatus: 'present',
    remarks: 'Good progress',
  },
  {
    id: 'r-4',
    assessmentId: 'a-4',
    sourceStudentKey: 'stu-2',
    sourceEnrollmentKey: 'enr-2',
    studentId: 'TF-002',
    obtainedMarks: 10,
    percentage: 40,
    resultStatus: 'present',
    remarks: 'Needs practice',
  },
]

test('parseReportQuery validates modes, dates, paired keys, and unknown params', () => {
  assert.deepEqual(parseReportQuery({}), {
    mode: 'listing',
    sourceStudentKey: null,
    sourceEnrollmentKey: null,
    dateRange: { from: null, to: null },
  })
  assert.deepEqual(parseReportQuery({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    from: '2027-01-01',
    to: '2027-01-31',
  }), {
    mode: 'detail',
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    dateRange: { from: '2027-01-01', to: '2027-01-31' },
  })
  assert.throws(() => parseReportQuery({ sourceStudentKey: 'stu-1' }), { statusCode: 400 })
  assert.throws(() => parseReportQuery({ from: '2027-02-30' }), { statusCode: 400 })
  assert.throws(() => parseReportQuery({ from: '2027-02-01', to: '2027-01-01' }), { statusCode: 400 })
  assert.throws(() => parseReportQuery({ unexpected: 'value' }), { statusCode: 400 })
})

test('admin report excludes absent assessments from average and omits parent contact', () => {
  const report = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    assessments,
    results,
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(report.student.contact, undefined)
  assert.equal(report.student.studentId, 'TF-001')
  assert.equal(report.student.enrollment.courseName, 'Web Development')
  assert.deepEqual(report.performance, {
    totalAssessments: 3,
    presentAssessments: 2,
    absentAssessments: 1,
    invalidAssessments: 0,
    averagePercentage: 82.5,
    highestPercentage: 90,
    lowestPercentage: 75,
    totalMarksObtained: 48,
    totalPossibleMarks: 60,
    latestAssessment: {
      assessmentId: 'a-3',
      title: 'JS Test',
      assessmentType: 'Test',
      assessmentDate: '2027-01-19',
      resultStatus: 'present',
      obtainedMarks: 30,
      totalMarks: 40,
      percentage: 75,
      valid: true,
    },
    performanceIndicator: getPerformanceIndicator(82.5),
  })
  assert.deepEqual(report.assessmentHistory.map((item) => item.assessmentId), ['a-3', 'a-2', 'a-1'])
  assert.equal(report.assessmentHistory[1].resultStatus, 'absent')
  assert.equal(report.assessmentHistory[1].obtainedMarks, null)
  assert.equal(report.assessmentHistory[1].percentage, null)
})

test('matches results strictly by both student and enrollment key', () => {
  const report = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1b',
    assessments,
    results,
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(report.assessmentHistory.length, 0)
  assert.equal(report.performance.totalAssessments, 0)
  assert.equal(report.performance.averagePercentage, null)
  assert.equal(report.performance.totalMarksObtained, null)
  assert.equal(report.performance.totalPossibleMarks, null)
  assert.equal(report.performance.performanceIndicator.key, 'no-data')
})

test('applies date filters accurately on listing and individual reports', () => {
  const report = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    assessments,
    results,
    dateRange: { from: '2027-01-10', to: '2027-01-15' },
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(report.performance.totalAssessments, 1)
  assert.equal(report.performance.presentAssessments, 0)
  assert.equal(report.performance.absentAssessments, 1)
  assert.equal(report.performance.averagePercentage, null)
  assert.equal(report.assessmentHistory[0].title, 'CSS Practical')

  const listing = buildStudentProgressListings({
    students,
    assessments,
    results,
    dateRange: { from: '2027-01-10', to: '2027-01-15' },
    user: { uid: 'admin-1', role: 'admin' },
  })
  assert.equal(listing.summary.totalAssessments, 2)
  const aishaWeb = listing.rows.find((row) => row.sourceEnrollmentKey === 'enr-1')
  assert.equal(aishaWeb.totalAssessments, 1)
  assert.equal(aishaWeb.averagePercentage, null)
  assert.equal(aishaWeb.latestAssessment.resultStatus, 'absent')
})

test('restricts instructor listing and individual reports to owned assessments', () => {
  const listing = buildStudentProgressListings({
    students,
    assessments,
    results,
    user: { uid: 'inst-1', role: 'instructor' },
  })

  assert.equal(listing.scope.mode, 'owned-assessments')
  assert.equal(listing.rows.length, 1)
  assert.equal(listing.rows[0].sourceStudentKey, 'stu-1')
  assert.equal(listing.rows[0].totalAssessments, 2)
  assert.equal(listing.rows[0].averagePercentage, 90)
  assert.deepEqual(listing.filterOptions.courses, ['Web Development'])

  const allowedReport = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    assessments,
    results,
    user: { uid: 'inst-1', role: 'instructor' },
  })
  assert.deepEqual(allowedReport.assessmentHistory.map((entry) => entry.assessmentId), ['a-2', 'a-1'])
  assert.equal(allowedReport.performance.averagePercentage, 90)

  const emptyDateScoped = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    assessments,
    results,
    dateRange: { from: '2027-02-01', to: '2027-02-28' },
    user: { uid: 'inst-1', role: 'instructor' },
  })
  assert.equal(emptyDateScoped.assessmentHistory.length, 0)

  assert.throws(() => buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-2',
    sourceEnrollmentKey: 'enr-2',
    assessments,
    results,
    user: { uid: 'inst-1', role: 'instructor' },
  }), { statusCode: 403 })
})

test('admin listing includes all enrolled students and flags missing enrollments', () => {
  const listing = buildStudentProgressListings({
    students,
    assessments,
    results,
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(listing.scope.mode, 'all')
  assert.equal(listing.rows.length, 3)
  assert.equal(listing.summary.totalStudents, 2)
  assert.equal(listing.summary.totalEnrollments, 3)
  assert.equal(listing.summary.studentsWithAssessments, 2)
  assert.equal(listing.summary.totalAssessments, 4)
  assert.ok(listing.dataWarnings.some((warning) => warning.entity === 'student without enrollment' && warning.count === 1))
})

test('handles invalid marks, absent marks, and missing assessments without corrupting averages', () => {
  const report = buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    assessments: [
      ...assessments.slice(0, 1),
      { ...assessments[1], totalMarks: 0 },
    ],
    results: [
      { id: 'good', assessmentId: 'a-1', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 15, resultStatus: 'present', remarks: '' },
      { id: 'bad-total', assessmentId: 'a-2', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 5, resultStatus: 'present', remarks: '' },
      { id: 'missing-assessment', assessmentId: 'deleted-a', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 10, resultStatus: 'present', remarks: '' },
      { id: 'bad-absent', assessmentId: 'a-1', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 3, resultStatus: 'absent', remarks: '' },
    ],
    user: { uid: 'admin-1', role: 'admin' },
  })

  assert.equal(report.performance.averagePercentage, 75)
  assert.equal(report.performance.invalidAssessments, 1)
  assert.equal(report.performance.totalMarksObtained, 15)
  assert.equal(report.performance.totalPossibleMarks, 20)
  const absentRow = report.assessmentHistory.find((entry) => entry.resultId === 'bad-absent')
  assert.equal(absentRow.obtainedMarks, null)
  assert.equal(absentRow.percentage, null)
  assert.ok(report.dataWarnings.some((warning) => warning.entity === 'invalid assessment total marks'))
  assert.ok(report.dataWarnings.some((warning) => warning.entity === 'result referencing missing assessment'))
  assert.ok(report.dataWarnings.some((warning) => warning.entity === 'absent result with marks'))
})

test('rejects missing student or enrollment references with 404', () => {
  assert.throws(() => buildIndividualStudentReport({
    students,
    sourceStudentKey: 'does-not-exist',
    sourceEnrollmentKey: 'enr-1',
    assessments,
    results,
    user: { uid: 'admin-1', role: 'admin' },
  }), { statusCode: 404 })

  assert.throws(() => buildIndividualStudentReport({
    students,
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'wrong-enrollment',
    assessments,
    results,
    user: { uid: 'admin-1', role: 'admin' },
  }), { statusCode: 404 })
})

test('supports configurable performance thresholds and zero-present summaries', () => {
  const customThresholds = { excellent: 90, good: 75, satisfactory: 60 }
  assert.equal(getPerformanceIndicator(88, customThresholds).label, 'Good')
  assert.equal(getPerformanceIndicator(90, customThresholds).label, 'Excellent')
  assert.equal(getPerformanceIndicator(55, customThresholds).label, 'Needs Improvement')
  assert.equal(getPerformanceIndicator(null, customThresholds).label, 'No data')

  const emptySummary = calculatePerformanceSummary([])
  assert.equal(emptySummary.totalAssessments, 0)
  assert.equal(emptySummary.averagePercentage, null)
  assert.equal(emptySummary.latestAssessment, null)
})
