import test from 'node:test'
import assert from 'node:assert/strict'
import { projectCoursesAndBatches, readPortalCoursesAndBatches } from '../netlify/functions-shared/catalog-data.mjs'

test('projects source course fields and groups enrollment records by exact course name and timeslot', () => {
  const result = projectCoursesAndBatches({
    courseKey: { name: 'Web Development', duration: 12, base_fee: 500 },
    noEnrollments: { name: 'MS Office', duration: 2 },
  }, {
    activeStudent: {
      name: 'A Student',
      student_id: 'ST-01',
      status: 'active',
      enrolled_courses: {
        activeEnrollment: {
          course_name: 'Web Development',
          course_status: 'active',
          timeslot: 'Saturday',
        },
      },
    },
    inactiveStudent: {
      name: 'B Student',
      student_id: 'ST-02',
      status: 'inactive',
      enrolled_courses: {
        completedEnrollment: {
          course_name: 'Web Development',
          course_status: 'coursecomplete',
          timeslot: 'Saturday',
        },
        dropoutEnrollment: {
          course_name: 'Web Development',
          course_status: 'dropout',
          timeslot: 'Saturday',
        },
      },
    },
  })

  assert.deepEqual(result.courses, [
    {
      sourceCourseKey: 'courseKey',
      name: 'Web Development',
      duration: 12,
      enrollmentCount: 3,
      activeEnrollmentCount: 1,
    },
    {
      sourceCourseKey: 'noEnrollments',
      name: 'MS Office',
      duration: 2,
      enrollmentCount: 0,
      activeEnrollmentCount: 0,
    },
  ])
  assert.equal(Object.hasOwn(result.courses[0], 'base_fee'), false)
  assert.equal(result.batches.length, 1)
  assert.equal(result.batches[0].courseName, 'Web Development')
  assert.equal(result.batches[0].timeslot, 'Saturday')
  assert.equal(result.batches[0].enrollmentCount, 3)
  assert.equal(result.batches[0].totalStudents, 2)
  assert.equal(result.batches[0].activeStudents, 1)
  assert.equal(result.batches[0].inactiveStudents, 1)
  assert.deepEqual(
    result.batches[0].students.map((student) => student.sourceStudentKey),
    ['activeStudent', 'inactiveStudent'],
  )
  assert.deepEqual(
    result.batches[0].students[1].enrollments.map((enrollment) => enrollment.sourceEnrollmentKey),
    ['completedEnrollment', 'dropoutEnrollment'],
  )
  assert.deepEqual(result.statusWarnings, [])
})

test('reports enrollments that cannot form a batch and preserves their course counts', () => {
  const result = projectCoursesAndBatches({
    courseKey: { name: 'Web Development' },
  }, {
    studentKey: {
      status: 'active',
      enrolled_courses: {
        missingTimeslot: {
          course_name: 'Web Development',
          course_status: 'active',
        },
        unmatchedCourse: {
          course_name: 'Unknown source course',
          course_status: 'active',
          timeslot: 'Evening',
        },
      },
    },
  })

  assert.equal(result.courses[0].enrollmentCount, 1)
  assert.equal(result.courses[0].activeEnrollmentCount, 1)
  assert.equal(result.batches.length, 1)
  assert.equal(result.batches[0].courseName, 'Unknown source course')
  assert.deepEqual(result.dataWarnings, [
    { entity: 'enrollment missing timeslot', count: 1 },
    { entity: 'unmatched enrollment course', count: 1 },
  ])
})

test('reports missing status values and rejects malformed course roots', () => {
  const result = projectCoursesAndBatches({}, {
    studentKey: {
      enrolled_courses: {
        enrollmentKey: { course_name: 'Unlisted', course_status: 'ongoing', timeslot: 'Evening' },
      },
    },
  })

  assert.deepEqual(result.statusWarnings, [
    { entity: 'student', value: '(missing)', count: 1 },
    { entity: 'enrollment', value: 'ongoing', count: 1 },
  ])
  assert.throws(() => projectCoursesAndBatches([], {}), /courses node must be an object/)
})

test('does not claim reliable course counts when master names are duplicated', () => {
  const result = projectCoursesAndBatches({
    firstCourse: { name: 'Web Development' },
    secondCourse: { name: 'Web Development' },
  }, {
    studentKey: {
      status: 'active',
      enrolled_courses: {
        enrollmentKey: { course_name: 'Web Development', course_status: 'active', timeslot: 'Evening' },
      },
    },
  })

  assert.deepEqual(result.courses.map((course) => course.enrollmentCount), [null, null])
  assert.deepEqual(result.dataWarnings, [{ entity: 'duplicate course name', count: 2 }])
})

test('reads only course and student nodes without performing writes', async () => {
  const operations = []
  const result = await readPortalCoursesAndBatches({
    ref: (path) => {
      operations.push(`ref:${path}`)
      return {
        once: async (eventType) => {
          operations.push(`once:${path}:${eventType}`)
          return { val: () => path === 'courses' ? {} : null }
        },
      }
    },
  })

  assert.deepEqual(operations, [
    'ref:courses',
    'once:courses:value',
    'ref:students',
    'once:students:value',
  ])
  assert.deepEqual(result.courses, [])
  assert.deepEqual(result.batches, [])
})
