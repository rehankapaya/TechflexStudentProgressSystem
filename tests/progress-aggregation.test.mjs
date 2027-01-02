import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildUnifiedTimeline,
  buildWeeklyLearningSummary,
  mergeAssessmentsAndResults,
} from '../netlify/functions-shared/progress-aggregation.mjs'

test('merges legacy and unified assessments without double-counting linked legacy IDs', () => {
  const legacyAssessments = [
    { id: 'leg-1', title: 'Legacy Quiz 1', assessmentDate: '2027-01-01', totalMarks: 10, createdBy: 'inst-1' },
    { id: 'leg-migrated', title: 'Migrated Quiz', assessmentDate: '2027-01-02', totalMarks: 20, createdBy: 'inst-1' },
  ]
  const legacyResults = [
    { id: 'lr-1', assessmentId: 'leg-1', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 8, resultStatus: 'present' },
    { id: 'lr-mig', assessmentId: 'leg-migrated', sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', obtainedMarks: 15, resultStatus: 'present' },
  ]
  const unifiedEntries = [
    {
      progressEntryId: 'spe_1',
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      studentIdSnapshot: 'TF-01',
      progressDate: '2027-01-02',
      legacyAssessmentId: 'leg-migrated',
      attendanceStatus: 'present',
      activityTypes: ['learning_activity', 'assessment'],
      learningActivity: { topic: 'Excel VLOOKUP', understanding: 'Excellent' },
      assessmentDetails: {
        title: 'Migrated Quiz',
        assessmentType: 'Quiz',
        totalMarks: 20,
        obtainedMarks: 15,
        percentage: 75,
        resultStatus: 'present',
        remarks: '',
      },
      createdBy: 'inst-1',
    },
    {
      progressEntryId: 'spe_2',
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      progressDate: '2027-01-03',
      attendanceStatus: 'present',
      activityTypes: ['learning_activity'],
      learningActivity: { topic: 'Charts', understanding: 'Good' },
      assessmentDetails: null,
      createdBy: 'inst-1',
    },
  ]

  const merged = mergeAssessmentsAndResults({ legacyAssessments, legacyResults, unifiedEntries })
  assert.equal(merged.assessments.length, 2) // leg-1 + unified spe_1 (leg-migrated deduped!)
  assert.equal(merged.results.length, 2)
  assert.ok(merged.assessments.some((item) => item.source === 'legacy' && item.id === 'leg-1'))
  assert.ok(merged.assessments.some((item) => item.source === 'unified' && item.id === 'unified_spe_1'))
})

test('builds weekly learning summary and unified timeline without treating observations as marks', () => {
  const entries = [
    {
      progressEntryId: 'spe_1',
      progressDate: '2027-01-02',
      attendanceStatus: 'present',
      activityTypes: ['learning_activity', 'homework', 'participation'],
      learningActivity: { topic: 'Excel VLOOKUP', understanding: 'Excellent', description: 'Lookup examples' },
      homeworkDetails: { description: 'VLOOKUP sheet', completionStatus: 'Completed' },
      participationDetails: { level: 'Excellent', engagementNotes: 'Active' },
      assessmentDetails: null,
      teacherRemarks: '',
    },
    {
      progressEntryId: 'spe_2',
      progressDate: '2027-01-04',
      attendanceStatus: 'late',
      activityTypes: ['learning_activity', 'homework', 'participation'],
      learningActivity: { topic: 'Pivot Tables', understanding: 'Needs Support' },
      homeworkDetails: { description: 'Pivot exercise', completionStatus: 'Not Completed' },
      participationDetails: { level: 'Needs Improvement' },
      assessmentDetails: null,
      teacherRemarks: 'Practice more',
    },
  ]
  const assessmentHistory = [
    { assessmentId: 'leg-1', title: 'Basic Quiz', assessmentDate: '2027-01-01', totalMarks: 10, obtainedMarks: 9, percentage: 90, resultStatus: 'present', valid: true },
  ]

  const summary = buildWeeklyLearningSummary(entries, assessmentHistory)
  assert.equal(summary.classesRecorded, 2)
  assert.deepEqual(summary.attendanceSummary, { present: 1, absent: 0, late: 1 })
  assert.equal(summary.topicsCovered.length, 2)
  assert.equal(summary.homeworkSummary.completed, 1)
  assert.equal(summary.homeworkSummary.notCompleted, 1)
  assert.equal(summary.participationSummary.excellent, 1)
  assert.equal(summary.participationSummary.needsImprovement, 1)
  assert.ok(summary.strengths.some((s) => s.includes('90.00%')))
  assert.ok(summary.areasForImprovement.some((s) => s.includes('Pivot Tables')))

  const timeline = buildUnifiedTimeline({ entries, assessmentHistory })
  assert.equal(timeline.length, 3)
  assert.equal(timeline[0].date, '2027-01-04')
  assert.equal(timeline[2].source, 'legacy')
})
