function isExactActive(value) {
  return typeof value === 'string' && value.trim().toLowerCase() === 'active'
}

/**
 * Builds the flat directory of all active student enrollments eligible for
 * unified progress tracking across all courses and batches.
 * Excludes inactive students and inactive / completed / dropout enrollments.
 */
export function buildActiveStudentDirectory(catalog = {}) {
  const courses = Array.isArray(catalog.courses) ? catalog.courses : []
  const batches = Array.isArray(catalog.batches) ? catalog.batches : []

  const courseKeyByName = new Map()
  for (const course of courses) {
    if (!course?.name || course.enrollmentCount === null) continue
    courseKeyByName.set(course.name, course.sourceCourseKey)
  }

  const seenPairs = new Set()
  const rows = []

  for (const batch of batches) {
    const courseName = batch?.courseName
    const timeslot = batch?.timeslot
    if (!courseName || !timeslot) continue
    const sourceCourseKey = courseKeyByName.get(courseName) || null
    const batchId = JSON.stringify([courseName, timeslot])

    for (const student of batch.students || []) {
      if (!isExactActive(student?.status)) continue
      for (const enrollment of student.enrollments || []) {
        if (!isExactActive(enrollment?.courseStatus)) continue
        const pairKey = JSON.stringify([student.sourceStudentKey, enrollment.sourceEnrollmentKey])
        if (seenPairs.has(pairKey)) continue
        seenPairs.add(pairKey)

        rows.push({
          pairKey,
          sourceStudentKey: student.sourceStudentKey,
          sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
          sourceCourseKey,
          studentId: student.studentId || '',
          name: student.name || '',
          courseName,
          timeslot,
          batchId,
        })
      }
    }
  }

  rows.sort((left, right) => (
    String(left.name || '').localeCompare(String(right.name || ''))
    || String(left.studentId || '').localeCompare(String(right.studentId || ''))
    || String(left.courseName || '').localeCompare(String(right.courseName || ''))
    || String(left.timeslot || '').localeCompare(String(right.timeslot || ''))
  ))

  return rows
}

/**
 * Filters the active student directory by optional exact course name and
 * case-insensitive partial match against student name or student ID.
 */
export function filterActiveStudentDirectory(rows = [], { course = '', search = '' } = {}) {
  const query = String(search || '').trim().toLocaleLowerCase()
  return rows.filter((row) => {
    if (course && row.courseName !== course) return false
    if (!query) return true
    return String(row.name || '').toLocaleLowerCase().includes(query)
      || String(row.studentId || '').toLocaleLowerCase().includes(query)
  })
}

export function getDirectoryCourseOptions(catalog = {}, directoryRows = []) {
  const names = new Set()
  for (const course of catalog?.courses || []) {
    if (typeof course?.name === 'string' && course.name.trim() && course.enrollmentCount !== null) {
      names.add(course.name)
    }
  }
  for (const row of directoryRows) {
    if (row.courseName) names.add(row.courseName)
  }
  return [...names].sort((left, right) => left.localeCompare(right))
}
