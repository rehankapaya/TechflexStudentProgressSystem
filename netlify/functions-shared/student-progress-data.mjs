import { createHash } from 'node:crypto'
import { isValidDate } from './assessment-data.mjs'
import { ASSESSMENT_TYPES } from './assessment-types.mjs'
import { isEligibleForProgressTracking } from './student-data.mjs'
import { HttpError } from './students-handler.mjs'
import {
  ACTIVITY_TYPES,
  ATTENDANCE_STATUSES,
  HOMEWORK_STATUSES,
  PARTICIPATION_LEVELS,
  UNDERSTANDING_LEVELS,
} from './student-progress-config.mjs'

export const MAX_BATCH_PROGRESS_ENTRIES = 200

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

function roundTwo(value) {
  return Number(value.toFixed(2))
}

export function buildProgressEntryId({ sourceStudentKey, sourceEnrollmentKey, progressDate }) {
  const key = JSON.stringify([sourceStudentKey, sourceEnrollmentKey, progressDate])
  const digest = createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32)
  return `spe_${digest}`
}

function normalizeLearningActivity(raw) {
  if (!isRecord(raw)) invalid('Class activity / learning topic details are required.')
  const topic = requiredText(raw.topic, 'Topic covered', 160)
  const description = optionalText(raw.description, 'Learning description', 2000)
  const objectives = optionalText(raw.objectives, 'Learning objectives', 1000)
  const understanding = raw.understanding
  if (!UNDERSTANDING_LEVELS.includes(understanding)) {
    invalid('Select a valid student understanding level.')
  }
  const remarks = optionalText(raw.remarks, 'Learning remarks', 1000)
  return { topic, description, objectives, understanding, remarks }
}

function normalizeAssessmentDetails(raw, attendanceStatus) {
  if (!isRecord(raw)) invalid('Assessment details are required.')
  const title = requiredText(raw.title, 'Assessment title', 120)
  if (!ASSESSMENT_TYPES.includes(raw.assessmentType)) {
    invalid('Select a supported assessment type.')
  }
  const totalMarks = raw.totalMarks
  if (typeof totalMarks !== 'number' || !Number.isFinite(totalMarks) || totalMarks <= 0) {
    invalid('Total marks must be greater than zero.')
  }

  let resultStatus = raw.resultStatus
  if (attendanceStatus === 'absent') {
    resultStatus = 'absent'
  } else if (!['present', 'absent'].includes(resultStatus)) {
    invalid('Assessment result status must be Present or Absent.')
  }

  let obtainedMarks = null
  let percentage = null
  if (resultStatus === 'present') {
    if (typeof raw.obtainedMarks !== 'number' || !Number.isFinite(raw.obtainedMarks)) {
      invalid('Enter obtained marks for a present assessment result.')
    }
    if (raw.obtainedMarks < 0) invalid('Obtained marks cannot be negative.')
    if (raw.obtainedMarks > totalMarks) invalid('Obtained marks cannot exceed total marks.')
    obtainedMarks = raw.obtainedMarks
    percentage = roundTwo((obtainedMarks / totalMarks) * 100)
  } else if (raw.obtainedMarks !== null && raw.obtainedMarks !== undefined) {
    invalid('Absent students cannot receive assessment marks.')
  }

  return {
    title,
    assessmentType: raw.assessmentType,
    totalMarks,
    obtainedMarks,
    percentage,
    resultStatus,
    remarks: optionalText(raw.remarks, 'Assessment remarks', 1000),
  }
}

function normalizeHomeworkDetails(raw) {
  if (!isRecord(raw)) invalid('Homework / practice details are required.')
  if (!HOMEWORK_STATUSES.includes(raw.completionStatus)) {
    invalid('Select a valid homework completion status.')
  }
  const description = raw.completionStatus === 'Not Assigned'
    ? optionalText(raw.description, 'Homework description', 1000)
    : requiredText(raw.description, 'Homework description', 1000)
  return {
    description,
    completionStatus: raw.completionStatus,
    remarks: optionalText(raw.remarks, 'Homework remarks', 1000),
  }
}

function normalizeParticipationDetails(raw) {
  if (!isRecord(raw)) invalid('Participation details are required.')
  if (!PARTICIPATION_LEVELS.includes(raw.level)) {
    invalid('Select a valid participation level.')
  }
  return {
    level: raw.level,
    engagementNotes: optionalText(raw.engagementNotes, 'Engagement notes', 1000),
    remarks: optionalText(raw.remarks, 'Participation remarks', 1000),
  }
}

function buildEligibleLookup(batch) {
  const lookup = new Map()
  for (const student of batch?.students || []) {
    const eligibleEnrollments = (student.enrollments || []).filter((enrollment) => (
      isEligibleForProgressTracking(student, enrollment)
    ))
    if (eligibleEnrollments.length === 0) continue
    lookup.set(student.sourceStudentKey, {
      student,
      enrollmentsByKey: new Map(eligibleEnrollments.map((enrollment) => [enrollment.sourceEnrollmentKey, enrollment])),
    })
  }
  return lookup
}

export function prepareSingleProgressEntry(item, context, source, user) {
  if (!isRecord(item)) invalid('Progress entry is invalid.')
  const { progressDate, sourceCourseKey, courseName, timeslot, batchId } = context
  const eligibleLookup = buildEligibleLookup(source.batch)

  const sourceStudentKey = requiredText(item.sourceStudentKey, 'Student reference', 768)
  const sourceEnrollmentKey = requiredText(item.sourceEnrollmentKey, 'Enrollment reference', 768)
  const eligible = eligibleLookup.get(sourceStudentKey)
  if (!eligible || !eligible.enrollmentsByKey.has(sourceEnrollmentKey)) {
    throw new HttpError(409, 'Selected student or enrollment is not active in the chosen batch.')
  }

  const attendanceStatus = item.attendanceStatus
  if (!ATTENDANCE_STATUSES.includes(attendanceStatus)) {
    invalid('Attendance status must be Present, Absent, or Late.')
  }

  const rawTypes = Array.isArray(item.activityTypes) ? item.activityTypes : []
  const activityTypes = [...new Set(rawTypes.filter((type) => ACTIVITY_TYPES.includes(type)))]
  if (rawTypes.length !== activityTypes.length && rawTypes.some((type) => !ACTIVITY_TYPES.includes(type))) {
    invalid('Select only supported activity types.')
  }

  const learningActivity = activityTypes.includes('learning_activity')
    ? normalizeLearningActivity(item.learningActivity)
    : null
  const assessmentDetails = activityTypes.includes('assessment')
    ? normalizeAssessmentDetails(item.assessmentDetails, attendanceStatus)
    : null
  const homeworkDetails = activityTypes.includes('homework')
    ? normalizeHomeworkDetails(item.homeworkDetails)
    : null
  const participationDetails = activityTypes.includes('participation')
    ? normalizeParticipationDetails(item.participationDetails)
    : null
  const teacherRemarks = optionalText(item.teacherRemarks, 'Teacher remarks', 1500)

  const progressEntryId = buildProgressEntryId({
    sourceStudentKey,
    sourceEnrollmentKey,
    progressDate,
  })

  return {
    progressEntryId,
    sourceStudentKey,
    sourceEnrollmentKey,
    studentNameSnapshot: eligible.student.name || null,
    studentIdSnapshot: eligible.student.studentId || null,
    sourceCourseKey,
    courseName,
    batchId,
    timeslot,
    progressDate,
    attendanceStatus,
    activityTypes,
    learningActivity,
    assessmentDetails,
    homeworkDetails,
    participationDetails,
    teacherRemarks,
    createdBy: user.uid,
    updatedBy: user.uid,
  }
}

export function prepareProgressEntries(payload, source, user) {
  if (!isRecord(payload)
    || !isRecord(source)
    || !isRecord(source.course)
    || !isRecord(source.batch)
    || !Array.isArray(source.batch.students)) {
    invalid('Progress request or source batch is invalid.')
  }
  if (!user || typeof user.uid !== 'string' || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }

  const progressDate = requiredText(payload.progressDate, 'Progress date', 10)
  if (!isValidDate(progressDate)) invalid('Enter a valid progress date (YYYY-MM-DD).')

  const sourceCourseKey = requiredText(payload.sourceCourseKey, 'Course', 256)
  const courseName = requiredText(payload.courseName, 'Course name', 200)
  const timeslot = requiredText(payload.timeslot, 'Batch / timeslot', 200)
  const batchId = requiredText(payload.batchId, 'Batch', 512)

  if (source.course.sourceCourseKey !== sourceCourseKey
    || source.course.name !== courseName
    || source.batch.courseName !== courseName
    || source.batch.timeslot !== timeslot
    || JSON.stringify([courseName, timeslot]) !== batchId) {
    throw new HttpError(409, 'The selected course or batch no longer matches the source records. Refresh and retry.')
  }

  if (!Array.isArray(payload.entries) || payload.entries.length === 0) {
    invalid('Select at least one student to record progress.')
  }
  if (payload.entries.length > MAX_BATCH_PROGRESS_ENTRIES) {
    invalid(`You can save at most ${MAX_BATCH_PROGRESS_ENTRIES} student entries at once.`)
  }

  const context = { progressDate, sourceCourseKey, courseName, timeslot, batchId }
  const seenIds = new Set()
  const entries = payload.entries.map((item) => {
    const prepared = prepareSingleProgressEntry(item, context, source, user)
    if (seenIds.has(prepared.progressEntryId)) {
      invalid('Duplicate student entries for the same date are not allowed.')
    }
    seenIds.add(prepared.progressEntryId)
    return prepared
  })

  return {
    entries,
    allowUpdate: payload.allowUpdate === true,
  }
}

export function projectProgressEntry(snapshot) {
  const value = snapshot.data()
  const toIso = (val) => (typeof val === 'string' ? val : (val && typeof val.toDate === 'function' ? val.toDate().toISOString() : null))
  return {
    progressEntryId: value.progressEntryId || snapshot.id,
    sourceStudentKey: value.sourceStudentKey,
    sourceEnrollmentKey: value.sourceEnrollmentKey,
    studentNameSnapshot: value.studentNameSnapshot ?? null,
    studentIdSnapshot: value.studentIdSnapshot ?? null,
    sourceCourseKey: value.sourceCourseKey ?? null,
    courseName: value.courseName ?? null,
    batchId: value.batchId ?? null,
    timeslot: value.timeslot ?? null,
    progressDate: value.progressDate,
    attendanceStatus: value.attendanceStatus || 'present',
    activityTypes: Array.isArray(value.activityTypes) ? value.activityTypes : [],
    learningActivity: value.learningActivity || null,
    assessmentDetails: value.assessmentDetails || null,
    homeworkDetails: value.homeworkDetails || null,
    participationDetails: value.participationDetails || null,
    teacherRemarks: typeof value.teacherRemarks === 'string' ? value.teacherRemarks : '',
    legacyAssessmentId: typeof value.legacyAssessmentId === 'string' ? value.legacyAssessmentId : null,
    createdBy: value.createdBy,
    updatedBy: value.updatedBy || value.createdBy,
    createdAt: toIso(value.createdAt),
    updatedAt: toIso(value.updatedAt),
  }
}
