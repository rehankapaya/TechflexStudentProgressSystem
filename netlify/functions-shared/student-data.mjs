const KNOWN_STATUSES = new Set([
  'active',
  'inactive',
  'completed',
  'complete',
  'coursecomplete',
  'dropout',
  'dropped',
  'withdrawn',
  'cancelled',
  'canceled',
  'graduated',
  'pending',
  'paused',
  'suspended',
])

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function scalar(value) {
  return typeof value === 'string' || typeof value === 'number' ? value : null
}

function statusValue(value) {
  const result = scalar(value)
  return result === null || String(result).trim() === '' ? null : String(result).trim()
}

function recordStatus(record, field) {
  return statusValue(record[field])
}

function countUnexpectedStatus(statusWarnings, entity, status) {
  const normalized = status?.toLowerCase()
  if (normalized && KNOWN_STATUSES.has(normalized)) return

  const value = status || '(missing)'
  const existing = statusWarnings.find((warning) => warning.entity === entity && warning.value === value)
  if (existing) {
    existing.count += 1
  } else {
    statusWarnings.push({ entity, value, count: 1 })
  }
}

export function projectStudents(studentsNode) {
  const statusWarnings = []
  const dataWarnings = []
  const students = []

  if (studentsNode === null || studentsNode === undefined) {
    return { students, statusWarnings, dataWarnings }
  }
  if (!isRecord(studentsNode)) {
    throw new TypeError('The portal students node must be an object.')
  }

  for (const [sourceStudentKey, student] of Object.entries(studentsNode)) {
    if (!isRecord(student)) {
      dataWarnings.push({ entity: 'student', count: 1 })
      continue
    }

    const status = recordStatus(student, 'status')
    countUnexpectedStatus(statusWarnings, 'student', status)
    const enrollments = []
    const enrollmentNode = student.enrolled_courses

    if (enrollmentNode !== null && enrollmentNode !== undefined) {
      if (!isRecord(enrollmentNode)) {
        dataWarnings.push({ entity: 'enrollment collection', count: 1 })
      } else {
        for (const [sourceEnrollmentKey, enrollment] of Object.entries(enrollmentNode)) {
          if (!isRecord(enrollment)) {
            dataWarnings.push({ entity: 'enrollment', count: 1 })
            continue
          }

          const courseStatus = recordStatus(enrollment, 'course_status')
          countUnexpectedStatus(statusWarnings, 'enrollment', courseStatus)
          enrollments.push({
            sourceEnrollmentKey,
            courseName: scalar(enrollment.course_name),
            courseStatus,
            timeslot: scalar(enrollment.timeslot),
            classType: scalar(enrollment.class_type),
            enrolledAt: scalar(enrollment.enrolled_at ?? enrollment.enrolledAt),
            duration: scalar(enrollment.duration),
          })
        }
      }
    }

    students.push({
      sourceStudentKey,
      studentId: scalar(student.student_id),
      name: scalar(student.name),
      contact: scalar(student.parent_whatsapp ?? student.contact),
      status,
      enrollments,
    })
  }

  return { students, statusWarnings, dataWarnings }
}

export function isEligibleForProgressTracking(student, enrollment) {
  return student?.status?.toLowerCase() === 'active'
    && enrollment?.courseStatus?.toLowerCase() === 'active'
}

export async function readPortalStudents(database) {
  const snapshot = await database.ref('students').once('value')
  return projectStudents(snapshot.val())
}
