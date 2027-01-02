import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildProgressEntryId,
  prepareProgressEntries,
} from '../netlify/functions-shared/student-progress-data.mjs'

const user = { uid: 'inst-1', role: 'instructor' }
const source = {
  course: { sourceCourseKey: 'c-1', name: 'Office Automation', enrollmentCount: 2 },
  batch: {
    courseName: 'Office Automation',
    timeslot: '5:00 PM - 7:00 PM',
    students: [
      {
        sourceStudentKey: 'stu-1',
        studentId: 'TF-01',
        name: 'Huzaifa Adeel',
        status: 'active',
        enrollments: [{ sourceEnrollmentKey: 'enr-1', courseStatus: 'active' }],
      },
      {
        sourceStudentKey: 'stu-2',
        studentId: 'TF-02',
        name: 'Sara Khan',
        status: 'active',
        enrollments: [{ sourceEnrollmentKey: 'enr-2', courseStatus: 'active' }],
      },
      {
        sourceStudentKey: 'stu-inactive',
        studentId: 'TF-03',
        name: 'Former Student',
        status: 'inactive',
        enrollments: [{ sourceEnrollmentKey: 'enr-3', courseStatus: 'active' }],
      },
    ],
  },
}

const basePayload = {
  sourceCourseKey: 'c-1',
  courseName: 'Office Automation',
  timeslot: '5:00 PM - 7:00 PM',
  batchId: JSON.stringify(['Office Automation', '5:00 PM - 7:00 PM']),
  progressDate: '2027-01-02',
}

test('prepares a unified multi-activity entry (learning + assessment + homework + participation)', () => {
  const { entries } = prepareProgressEntries({
    ...basePayload,
    entries: [{
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      attendanceStatus: 'present',
      activityTypes: ['learning_activity', 'assessment', 'homework', 'participation'],
      learningActivity: {
        topic: 'Excel VLOOKUP',
        description: 'Lookup formulas and practical examples',
        objectives: 'Use exact match VLOOKUP',
        understanding: 'Excellent',
        remarks: 'Quick learner',
      },
      assessmentDetails: {
        title: 'Excel VLOOKUP Practical',
        assessmentType: 'Practical',
        totalMarks: 20,
        obtainedMarks: 17,
        resultStatus: 'present',
        remarks: 'Accurate formulas',
      },
      homeworkDetails: {
        description: 'Complete VLOOKUP exercises',
        completionStatus: 'Completed',
        remarks: '',
      },
      participationDetails: {
        level: 'Excellent',
        engagementNotes: 'Helped peers debug formulas',
        remarks: '',
      },
      teacherRemarks: 'Great session',
    }],
  }, source, user)

  assert.equal(entries.length, 1)
  const entry = entries[0]
  assert.equal(entry.attendanceStatus, 'present')
  assert.deepEqual(entry.activityTypes, ['learning_activity', 'assessment', 'homework', 'participation'])
  assert.equal(entry.learningActivity.topic, 'Excel VLOOKUP')
  assert.equal(entry.assessmentDetails.percentage, 85)
  assert.equal(entry.homeworkDetails.completionStatus, 'Completed')
  assert.equal(entry.participationDetails.level, 'Excellent')
  assert.equal(entry.progressEntryId, buildProgressEntryId({
    sourceStudentKey: 'stu-1',
    sourceEnrollmentKey: 'enr-1',
    progressDate: '2027-01-02',
  }))
})

test('supports learning-only, assessment-only, attendance-only, and absent assessment without zero marks', () => {
  const learningOnly = prepareProgressEntries({
    ...basePayload,
    entries: [{
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      attendanceStatus: 'late',
      activityTypes: ['learning_activity'],
      learningActivity: { topic: 'Pivot Tables', understanding: 'Good' },
    }],
  }, source, user).entries[0]
  assert.equal(learningOnly.attendanceStatus, 'late')
  assert.equal(learningOnly.assessmentDetails, null)

  const absentAssessment = prepareProgressEntries({
    ...basePayload,
    entries: [{
      sourceStudentKey: 'stu-2',
      sourceEnrollmentKey: 'enr-2',
      attendanceStatus: 'absent',
      activityTypes: ['assessment'],
      assessmentDetails: {
        title: 'Quiz 1',
        assessmentType: 'Quiz',
        totalMarks: 10,
        obtainedMarks: null,
        resultStatus: 'present', // auto-forced to absent because attendance is absent
      },
    }],
  }, source, user).entries[0]
  assert.equal(absentAssessment.assessmentDetails.resultStatus, 'absent')
  assert.equal(absentAssessment.assessmentDetails.obtainedMarks, null)
  assert.equal(absentAssessment.assessmentDetails.percentage, null)
})

test('validates batch entries, rejects invalid marks, duplicates, and ineligible students', () => {
  assert.throws(() => prepareProgressEntries({
    ...basePayload,
    entries: [{
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      attendanceStatus: 'present',
      activityTypes: ['assessment'],
      assessmentDetails: { title: 'Quiz', assessmentType: 'Quiz', totalMarks: 10, obtainedMarks: 15, resultStatus: 'present' },
    }],
  }, source, user), { statusCode: 400 })

  assert.throws(() => prepareProgressEntries({
    ...basePayload,
    entries: [{
      sourceStudentKey: 'stu-1',
      sourceEnrollmentKey: 'enr-1',
      attendanceStatus: 'absent',
      activityTypes: ['assessment'],
      assessmentDetails: { title: 'Quiz', assessmentType: 'Quiz', totalMarks: 10, obtainedMarks: 0, resultStatus: 'absent' },
    }],
  }, source, user), { statusCode: 400 })

  assert.throws(() => prepareProgressEntries({
    ...basePayload,
    entries: [
      { sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', attendanceStatus: 'present', activityTypes: [] },
      { sourceStudentKey: 'stu-1', sourceEnrollmentKey: 'enr-1', attendanceStatus: 'present', activityTypes: [] },
    ],
  }, source, user), { statusCode: 400 })

  assert.throws(() => prepareProgressEntries({
    ...basePayload,
    entries: [{ sourceStudentKey: 'stu-inactive', sourceEnrollmentKey: 'enr-3', attendanceStatus: 'present', activityTypes: [] }],
  }, source, user), { statusCode: 409 })
})
