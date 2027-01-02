import test from 'node:test'
import assert from 'node:assert/strict'
import { isEligibleForProgressTracking, projectStudents, readPortalStudents } from '../netlify/functions-shared/student-data.mjs'

test('projects only approved student and enrollment fields while preserving source keys', () => {
  const result = projectStudents({
    studentKey: {
      student_id: 'ST-01',
      name: 'Asha Example',
      parent_whatsapp: '+15551234567',
      status: 'active',
      fees: 999,
      enrolled_courses: {
        enrollmentKey: {
          course_name: 'Web Development',
          course_status: 'active',
          timeslot: 'Saturday AM',
          class_type: 'In person',
          enrolled_at: '2026-01-02',
          duration: '12 weeks',
          fees: 100,
        },
      },
    },
  })

  assert.deepEqual(result.students, [{
    sourceStudentKey: 'studentKey',
    studentId: 'ST-01',
    name: 'Asha Example',
    contact: '+15551234567',
    status: 'active',
    enrollments: [{
      sourceEnrollmentKey: 'enrollmentKey',
      courseName: 'Web Development',
      courseStatus: 'active',
      timeslot: 'Saturday AM',
      classType: 'In person',
      enrolledAt: '2026-01-02',
      duration: '12 weeks',
    }],
  }])
})

test('maps the live portal contact field and recognizes coursecomplete status', () => {
  const result = projectStudents({
    sourceStudent: {
      student_id: 'ST-02',
      contact: '+15551234567',
      status: 'inactive',
      enrolled_courses: {
        sourceEnrollment: { course_status: 'coursecomplete' },
      },
    },
  })

  assert.equal(result.students[0].contact, '+15551234567')
  assert.deepEqual(result.statusWarnings, [])
})

test('retains multiple and historical enrollments, and only marks active pairs eligible', () => {
  const { students } = projectStudents({
    s1: {
      status: 'active',
      enrolled_courses: {
        active: { course_status: 'Active' },
        completed: { course_status: 'completed' },
        dropout: { course_status: 'dropout' },
      },
    },
    s2: {
      status: 'completed',
      enrolled_courses: { activeCourse: { course_status: 'active' } },
    },
  })
  const allEnrollments = students.flatMap((student) => student.enrollments
    .map((enrollment) => ({ student, enrollment })))

  assert.equal(allEnrollments.length, 4)
  assert.deepEqual(allEnrollments.map(({ student, enrollment }) => (
    isEligibleForProgressTracking(student, enrollment)
  )), [true, false, false, false])
})

test('reports unexpected statuses and missing fields', () => {
  const result = projectStudents({
    s1: { status: 'in progress', enrolled_courses: { e1: { course_status: 'ongoing' } } },
    s2: { enrolled_courses: { e2: { course_status: 'active' } } },
  })

  assert.deepEqual(result.statusWarnings, [
    { entity: 'student', value: 'in progress', count: 1 },
    { entity: 'enrollment', value: 'ongoing', count: 1 },
    { entity: 'student', value: '(missing)', count: 1 },
  ])
})

test('handles no data and rejects malformed root data', () => {
  assert.deepEqual(projectStudents(null), { students: [], statusWarnings: [], dataWarnings: [] })
  assert.throws(() => projectStudents('unexpected'), /must be an object/)
})

test('reads only the portal students node and performs no RTDB writes', async () => {
  const operations = []
  const result = await readPortalStudents({
    ref: (path) => {
      operations.push(`ref:${path}`)
      return {
        once: async (eventType) => {
          operations.push(`once:${eventType}`)
          return { val: () => null }
        },
      }
    },
  })

  assert.deepEqual(operations, ['ref:students', 'once:value'])
  assert.deepEqual(result, { students: [], statusWarnings: [], dataWarnings: [] })
})
