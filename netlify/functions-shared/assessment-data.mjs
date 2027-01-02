import { HttpError } from './students-handler.mjs'
import { isEligibleForProgressTracking } from './student-data.mjs'
import { ASSESSMENT_TYPES } from './assessment-types.mjs'

export const MAX_ASSESSMENT_RESULTS = 499

function invalid(message) {
  throw new HttpError(400, message)
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > maxLength) {
    invalid(`${label} is required and must be at most ${maxLength} characters.`)
  }
  return value.trim()
}

function optionalText(value, label, maxLength) {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    invalid(`${label} must be at most ${maxLength} characters.`)
  }
  return value.trim()
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function eligibleEnrollmentsByStudent(batch) {
  const eligibleStudents = new Map()
  for (const student of batch.students) {
    const enrollments = student.enrollments.filter((enrollment) => (
      isEligibleForProgressTracking(student, enrollment)
    ))
    if (enrollments.length === 0) continue

    eligibleStudents.set(student.sourceStudentKey, {
      student,
      sourceEnrollmentKeys: new Set(enrollments.map((enrollment) => enrollment.sourceEnrollmentKey)),
    })
  }
  return eligibleStudents
}

export function prepareAssessment(payload, source, user) {
  if (!isRecord(payload)
    || !isRecord(source)
    || !isRecord(source.course)
    || !isRecord(source.batch)
    || !Array.isArray(source.batch.students)) {
    invalid('Assessment details or source batch are invalid.')
  }
  if (!user || typeof user.uid !== 'string' || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }

  const title = requiredText(payload.title, 'Assessment title', 120)
  if (!ASSESSMENT_TYPES.includes(payload.assessmentType)) invalid('Select a supported assessment type.')
  if (!isValidDate(payload.assessmentDate)) invalid('Enter a valid assessment date.')
  if (typeof payload.totalMarks !== 'number' || !Number.isFinite(payload.totalMarks) || payload.totalMarks <= 0) {
    invalid('Total marks must be greater than zero.')
  }

  const description = optionalText(payload.description, 'Description', 2000)
  const sourceCourseKey = requiredText(payload.sourceCourseKey, 'Course', 256)
  const courseName = requiredText(payload.courseName, 'Course name', 200)
  const timeslot = requiredText(payload.timeslot, 'Timeslot', 200)
  const batchId = requiredText(payload.batchId, 'Batch', 512)

  if (source.course.sourceCourseKey !== sourceCourseKey
    || source.course.name !== courseName
    || typeof source.course.enrollmentCount !== 'number'
    || source.batch.courseName !== courseName
    || source.batch.timeslot !== timeslot
    || JSON.stringify([courseName, timeslot]) !== batchId) {
    throw new HttpError(409, 'The selected course or batch no longer matches the source records. Refresh and retry.')
  }

  const eligibleStudents = eligibleEnrollmentsByStudent(source.batch)
  if (eligibleStudents.size === 0) {
    throw new HttpError(409, 'This batch has no active eligible students for progress tracking.')
  }
  if (!Array.isArray(payload.results) || payload.results.length > MAX_ASSESSMENT_RESULTS) {
    invalid(`Assessment must include no more than ${MAX_ASSESSMENT_RESULTS} student results.`)
  }
  if (payload.results.length !== eligibleStudents.size) {
    invalid('Submit one result for every eligible student in the selected batch.')
  }

  const seenStudents = new Set()
  const results = payload.results.map((result) => {
    if (!isRecord(result)) invalid('A student result is invalid.')
    const sourceStudentKey = requiredText(result.sourceStudentKey, 'Student source key', 768)
    const sourceEnrollmentKey = requiredText(result.sourceEnrollmentKey, 'Enrollment source key', 768)
    if (seenStudents.has(sourceStudentKey)) invalid('Duplicate student results are not allowed.')
    seenStudents.add(sourceStudentKey)

    const eligible = eligibleStudents.get(sourceStudentKey)
    if (!eligible || !eligible.sourceEnrollmentKeys.has(sourceEnrollmentKey)) {
      throw new HttpError(409, 'A submitted student or enrollment is not active in the selected source batch.')
    }

    const resultStatus = result.resultStatus
    if (!['present', 'absent'].includes(resultStatus)) invalid('Result status must be Present or Absent.')
    let obtainedMarks = null
    let percentage = null
    if (resultStatus === 'present') {
      if (typeof result.obtainedMarks !== 'number' || !Number.isFinite(result.obtainedMarks)) {
        invalid('Enter obtained marks for each present student.')
      }
      if (result.obtainedMarks < 0) invalid('Obtained marks cannot be negative.')
      if (result.obtainedMarks > payload.totalMarks) invalid('Obtained marks cannot exceed total marks.')
      obtainedMarks = result.obtainedMarks
      percentage = Number(((obtainedMarks / payload.totalMarks) * 100).toFixed(2))
    } else if (result.obtainedMarks !== null) {
      invalid('Absent students cannot receive marks.')
    }

    return {
      sourceStudentKey,
      sourceEnrollmentKey,
      studentId: eligible.student.studentId,
      obtainedMarks,
      percentage,
      resultStatus,
      remarks: optionalText(result.remarks, 'Instructor remarks', 1000),
    }
  })

  if (seenStudents.size !== eligibleStudents.size
    || [...eligibleStudents.keys()].some((sourceStudentKey) => !seenStudents.has(sourceStudentKey))) {
    invalid('Submit one result for every eligible student in the selected batch.')
  }

  return {
    assessment: {
      title,
      sourceCourseKey,
      courseName,
      batchId,
      timeslot,
      assessmentDate: payload.assessmentDate,
      assessmentType: payload.assessmentType,
      totalMarks: payload.totalMarks,
      description,
      createdBy: user.uid,
      resultCount: results.length,
    },
    results,
  }
}
