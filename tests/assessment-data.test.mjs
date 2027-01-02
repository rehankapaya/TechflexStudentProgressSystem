import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareAssessment } from '../netlify/functions-shared/assessment-data.mjs'

const user = { uid: 'instructor-uid', role: 'instructor' }
const source = {
  course: { sourceCourseKey: 'course-source-key', name: 'Web Development', enrollmentCount: 2 },
  batch: {
    courseName: 'Web Development',
    timeslot: '5:00 PM - 7:00 PM',
    students: [
      {
        sourceStudentKey: 'student-1',
        studentId: 'ST-01',
        status: 'active',
        enrollments: [{ sourceEnrollmentKey: 'enrollment-1', courseStatus: 'active' }],
      },
      {
        sourceStudentKey: 'student-2',
        studentId: 'ST-02',
        status: 'active',
        enrollments: [{ sourceEnrollmentKey: 'enrollment-2', courseStatus: 'active' }],
      },
      {
        sourceStudentKey: 'inactive-student',
        studentId: 'ST-03',
        status: 'inactive',
        enrollments: [{ sourceEnrollmentKey: 'enrollment-3', courseStatus: 'active' }],
      },
      {
        sourceStudentKey: 'completed-enrollment',
        studentId: 'ST-04',
        status: 'active',
        enrollments: [{ sourceEnrollmentKey: 'enrollment-4', courseStatus: 'coursecomplete' }],
      },
    ],
  },
}
const validPayload = {
  title: 'Week 1 quiz',
  sourceCourseKey: 'course-source-key',
  courseName: 'Web Development',
  batchId: JSON.stringify(['Web Development', '5:00 PM - 7:00 PM']),
  timeslot: '5:00 PM - 7:00 PM',
  assessmentDate: '2027-01-02',
  assessmentType: 'Quiz',
  totalMarks: 10,
  description: 'Introductory questions',
  results: [
    {
      sourceStudentKey: 'student-1',
      sourceEnrollmentKey: 'enrollment-1',
      resultStatus: 'present',
      obtainedMarks: 8,
      remarks: 'Good work',
    },
    {
      sourceStudentKey: 'student-2',
      sourceEnrollmentKey: 'enrollment-2',
      resultStatus: 'absent',
      obtainedMarks: null,
      remarks: '',
    },
  ],
}

test('prepares assessment and results from active source batch records', () => {
  const prepared = prepareAssessment(validPayload, source, user)

  assert.deepEqual(prepared.assessment, {
    title: 'Week 1 quiz',
    sourceCourseKey: 'course-source-key',
    courseName: 'Web Development',
    batchId: JSON.stringify(['Web Development', '5:00 PM - 7:00 PM']),
    timeslot: '5:00 PM - 7:00 PM',
    assessmentDate: '2027-01-02',
    assessmentType: 'Quiz',
    totalMarks: 10,
    description: 'Introductory questions',
    createdBy: 'instructor-uid',
    resultCount: 2,
  })
  assert.deepEqual(prepared.results, [
    {
      sourceStudentKey: 'student-1',
      sourceEnrollmentKey: 'enrollment-1',
      studentId: 'ST-01',
      obtainedMarks: 8,
      percentage: 80,
      resultStatus: 'present',
      remarks: 'Good work',
    },
    {
      sourceStudentKey: 'student-2',
      sourceEnrollmentKey: 'enrollment-2',
      studentId: 'ST-02',
      obtainedMarks: null,
      percentage: null,
      resultStatus: 'absent',
      remarks: '',
    },
  ])
})

test('rejects invalid marks, absent marks, and duplicate or missing student results', () => {
  const withResults = (results) => ({ ...validPayload, results })
  const present = validPayload.results[0]
  const absent = validPayload.results[1]

  assert.throws(() => prepareAssessment(withResults([{ ...present, obtainedMarks: -1 }, absent]), source, user), {
    message: 'Obtained marks cannot be negative.',
  })
  assert.throws(() => prepareAssessment(withResults([{ ...present, obtainedMarks: 11 }, absent]), source, user), {
    message: 'Obtained marks cannot exceed total marks.',
  })
  assert.throws(() => prepareAssessment(withResults([present, { ...absent, obtainedMarks: 0 }]), source, user), {
    message: 'Absent students cannot receive marks.',
  })
  assert.throws(() => prepareAssessment(withResults([present, { ...present }]), source, user), {
    message: 'Duplicate student results are not allowed.',
  })
  assert.throws(() => prepareAssessment(withResults([present]), source, user), {
    message: 'Submit one result for every eligible student in the selected batch.',
  })
})

test('validates assessment metadata and rejects stale or ineligible source references', () => {
  assert.throws(() => prepareAssessment({ ...validPayload, assessmentType: 'Exam' }, source, user), {
    message: 'Select a supported assessment type.',
  })
  assert.throws(() => prepareAssessment({ ...validPayload, assessmentDate: '2027-02-30' }, source, user), {
    message: 'Enter a valid assessment date.',
  })
  assert.throws(() => prepareAssessment({ ...validPayload, totalMarks: 0 }, source, user), {
    message: 'Total marks must be greater than zero.',
  })
  assert.throws(() => prepareAssessment({
    ...validPayload,
    batchId: 'stale-batch',
  }, source, user), {
    statusCode: 409,
  })
  assert.throws(() => prepareAssessment({
    ...validPayload,
    results: [
      { ...validPayload.results[0], sourceEnrollmentKey: 'inactive-enrollment' },
      validPayload.results[1],
    ],
  }, source, user), {
    statusCode: 409,
  })
  assert.throws(() => prepareAssessment(validPayload, source, { uid: 'no-role', role: 'viewer' }), {
    statusCode: 403,
  })
})
