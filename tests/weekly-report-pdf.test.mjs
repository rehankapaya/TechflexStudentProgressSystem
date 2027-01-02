import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildWeeklyReportPdfDocument,
  buildWeeklyReportPdfFilename,
} from '../src/utils/weeklyReportPdf.js'

const sampleReport = {
  reportId: 'wpr_must_not_appear_123456',
  sourceStudentKey: 'stu_secret_key_xyz',
  sourceEnrollmentKey: 'enr_secret_key_xyz',
  instituteName: 'TechFlex Institute',
  reportTitle: 'Weekly Student Progress Report',
  studentName: 'Aisha Khan',
  studentId: 'TF-001',
  courseName: 'Web Development',
  timeslot: '5:00 PM - 7:00 PM',
  weekStartDate: '2027-01-04',
  weekEndDate: '2027-01-10',
  performanceSummary: {
    totalAssessments: 2,
    presentAssessments: 1,
    absentAssessments: 1,
    averagePercentage: 85,
    displayAverage: '85.00%',
    performanceIndicator: { label: 'Excellent', description: 'Average is 85% or higher.' },
    performanceDisclaimer: 'Informational only; not an official grade.',
  },
  assessmentSummary: [
    {
      title: 'HTML Quiz',
      assessmentType: 'Quiz',
      assessmentDate: '2027-01-05',
      obtainedMarks: 17,
      totalMarks: 20,
      percentage: 85,
      resultStatus: 'present',
      valid: true,
      remarks: 'Strong work',
    },
    {
      title: 'CSS Lab',
      assessmentType: 'Practical',
      assessmentDate: '2027-01-07',
      obtainedMarks: null,
      totalMarks: 25,
      percentage: null,
      resultStatus: 'absent',
      valid: true,
      remarks: 'Absent',
    },
  ],
  instructorFeedback: 'Consistent participation throughout the week.',
}

test('builds sanitized PDF filename from student ID and reporting week', () => {
  assert.equal(
    buildWeeklyReportPdfFilename(sampleReport),
    'TechFlex-Weekly-Report-TF-001-2027-01-04-to-2027-01-10.pdf',
  )
  assert.equal(
    buildWeeklyReportPdfFilename({ studentName: 'Ali / Test', weekStartDate: '2027-01-04', weekEndDate: '2027-01-10' }),
    'TechFlex-Weekly-Report-Ali-Test-2027-01-04-to-2027-01-10.pdf',
  )
})

test('generates single-page and multi-page PDF documents without exposing internal IDs', () => {
  const singleDoc = buildWeeklyReportPdfDocument(sampleReport)
  assert.equal(singleDoc.getNumberOfPages(), 1)
  const rawPdf = singleDoc.output('datauristring')
  assert.ok(rawPdf.startsWith('data:application/pdf;'))
  const textPayload = singleDoc.output()
  assert.ok(textPayload.includes('Aisha Khan'))
  assert.ok(!textPayload.includes('wpr_must_not_appear_123456'))
  assert.ok(!textPayload.includes('stu_secret_key_xyz'))

  // Many assessments trigger pagination cleanly.
  const manyAssessments = Array.from({ length: 40 }, (_, index) => ({
    title: `Weekly Assessment #${index + 1} Covering Detailed Frontend Layout Topics`,
    assessmentType: 'Assignment',
    assessmentDate: '2027-01-05',
    obtainedMarks: 18,
    totalMarks: 20,
    percentage: 90,
    resultStatus: 'present',
    valid: true,
    remarks: 'Good effort and clean structure across the submitted work.',
  }))
  const multiDoc = buildWeeklyReportPdfDocument({ ...sampleReport, assessmentSummary: manyAssessments })
  assert.ok(multiDoc.getNumberOfPages() >= 2)
})
