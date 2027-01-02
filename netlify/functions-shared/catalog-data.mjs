import { isEligibleForProgressTracking, projectStudents } from './student-data.mjs'

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function addDataWarning(dataWarnings, entity, count = 1) {
  const existing = dataWarnings.find((warning) => warning.entity === entity)
  if (existing) {
    existing.count += count
  } else {
    dataWarnings.push({ entity, count })
  }
}

function statusIs(value, expected) {
  return typeof value === 'string' && value.toLowerCase() === expected
}

export function projectCoursesAndBatches(coursesNode, studentsNode) {
  const dataWarnings = []
  if (coursesNode !== null && coursesNode !== undefined && !isRecord(coursesNode)) {
    throw new TypeError('The portal courses node must be an object.')
  }

  const { students, statusWarnings, dataWarnings: studentDataWarnings } = projectStudents(studentsNode)
  dataWarnings.push(...studentDataWarnings)
  const courseRows = []
  const courseNameCounts = new Map()

  for (const [sourceCourseKey, course] of Object.entries(coursesNode || {})) {
    if (!isRecord(course)) {
      addDataWarning(dataWarnings, 'course')
      continue
    }

    if (typeof course.name !== 'string' || !course.name.trim()) {
      addDataWarning(dataWarnings, 'course name')
      continue
    }

    courseNameCounts.set(course.name, (courseNameCounts.get(course.name) || 0) + 1)
    courseRows.push({
      sourceCourseKey,
      name: course.name,
      duration: typeof course.duration === 'string' || typeof course.duration === 'number'
        ? course.duration
        : null,
    })
  }

  for (const count of courseNameCounts.values()) {
    if (count > 1) addDataWarning(dataWarnings, 'duplicate course name', count)
  }

  const enrollmentCounts = new Map()
  const batches = new Map()
  for (const student of students) {
    for (const enrollment of student.enrollments) {
      const courseName = enrollment.courseName
      if (typeof courseName !== 'string' || !courseName.trim()) {
        addDataWarning(dataWarnings, 'enrollment course name')
        continue
      }

      const stats = enrollmentCounts.get(courseName) || { total: 0, active: 0 }
      stats.total += 1
      if (isEligibleForProgressTracking(student, enrollment)) stats.active += 1
      enrollmentCounts.set(courseName, stats)

      if (!courseNameCounts.has(courseName)) addDataWarning(dataWarnings, 'unmatched enrollment course')

      const timeslot = enrollment.timeslot
      if (typeof timeslot !== 'string' || !timeslot.trim()) {
        addDataWarning(dataWarnings, 'enrollment missing timeslot')
        continue
      }

      const batchKey = JSON.stringify([courseName, timeslot])
      let batch = batches.get(batchKey)
      if (!batch) {
        batch = { courseName, timeslot, students: new Map(), enrollmentCount: 0 }
        batches.set(batchKey, batch)
      }
      batch.enrollmentCount += 1

      let batchStudent = batch.students.get(student.sourceStudentKey)
      if (!batchStudent) {
        batchStudent = {
          sourceStudentKey: student.sourceStudentKey,
          studentId: student.studentId,
          name: student.name,
          status: student.status,
          enrollments: [],
        }
        batch.students.set(student.sourceStudentKey, batchStudent)
      }
      batchStudent.enrollments.push({
        sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
        courseStatus: enrollment.courseStatus,
      })
    }
  }

  const courses = courseRows.map((course) => {
    const stats = enrollmentCounts.get(course.name)
    const unambiguous = courseNameCounts.get(course.name) === 1
    return {
      ...course,
      enrollmentCount: unambiguous ? stats?.total || 0 : null,
      activeEnrollmentCount: unambiguous ? stats?.active || 0 : null,
    }
  })

  const projectedBatches = [...batches.values()]
    .map((batch) => {
      const batchStudents = [...batch.students.values()]
      return {
        courseName: batch.courseName,
        timeslot: batch.timeslot,
        enrollmentCount: batch.enrollmentCount,
        totalStudents: batchStudents.length,
        activeStudents: batchStudents.filter((student) => statusIs(student.status, 'active')).length,
        inactiveStudents: batchStudents.filter((student) => statusIs(student.status, 'inactive')).length,
        otherStatusStudents: batchStudents.filter((student) => (
          !statusIs(student.status, 'active') && !statusIs(student.status, 'inactive')
        )).length,
        students: batchStudents,
      }
    })
    .sort((left, right) => left.courseName.localeCompare(right.courseName)
      || left.timeslot.localeCompare(right.timeslot))

  return { courses, batches: projectedBatches, statusWarnings, dataWarnings }
}

export async function readPortalCoursesAndBatches(database) {
  const [coursesSnapshot, studentsSnapshot] = await Promise.all([
    database.ref('courses').once('value'),
    database.ref('students').once('value'),
  ])
  return projectCoursesAndBatches(coursesSnapshot.val(), studentsSnapshot.val())
}
