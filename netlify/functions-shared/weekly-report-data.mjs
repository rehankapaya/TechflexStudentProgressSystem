import { createHash } from 'node:crypto'
import { isValidDate } from './assessment-data.mjs'
import {
  getPerformanceIndicator,
  PERFORMANCE_DISCLAIMER,
  PERFORMANCE_THRESHOLDS,
} from './performance-config.mjs'
import {
  buildWeeklyLearningSummary,
  mergeAssessmentsAndResults,
} from './progress-aggregation.mjs'
import {
  calculatePerformanceSummary,
  evaluateResultEntry,
  matchesDateRange,
  resolveStudentEnrollment,
  sortHistoryNewestFirst,
} from './report-data.mjs'
import { HttpError } from './students-handler.mjs'
import {
  canEditReportStatus,
  canTransitionReportStatus,
  DEFAULT_REPORTING_CONFIG,
  diffDaysInclusive,
  GENERATABLE_REPORT_STATUSES,
  INSTITUTE_NAME,
  INSUFFICIENT_DATA_LABEL,
  isProtectedReportStatus,
  REPORT_STATUSES,
  WEEKLY_REPORT_TITLE,
} from './weekly-report-config.mjs'

const ALLOWED_GET_PARAMS = new Set([
  'reportId',
  'weekStartDate',
  'weekEndDate',
  'status',
  'courseName',
  'batchId',
])
const MAX_FEEDBACK_LENGTH = 2000
const MAX_KEY_LENGTH = 768
const MAX_REPORT_ID_LENGTH = 128

function invalid(message) {
  throw new HttpError(400, message)
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function normalizeParam(value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') invalid('Query parameter values must be strings.')
  const trimmed = value.trim()
  return trimmed.length === 0 ? null : trimmed
}

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.trim().length > maxLength) {
    invalid(`${label} is required and must be at most ${maxLength} characters.`)
  }
  return value.trim()
}

function optionalFeedback(value) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string' || value.trim().length > MAX_FEEDBACK_LENGTH) {
    invalid(`Instructor feedback must be at most ${MAX_FEEDBACK_LENGTH} characters.`)
  }
  return value.trim()
}

function buildBatchId(courseName, timeslot) {
  if (typeof courseName !== 'string' || !courseName.trim()) return null
  if (typeof timeslot !== 'string' || !timeslot.trim()) return null
  return JSON.stringify([courseName, timeslot])
}

export function buildWeeklyReportId({
  sourceStudentKey,
  sourceEnrollmentKey,
  weekStartDate,
  weekEndDate,
}) {
  const key = JSON.stringify([sourceStudentKey, sourceEnrollmentKey, weekStartDate, weekEndDate])
  const digest = createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 32)
  return `wpr_${digest}`
}

export function validatePeriod(weekStartDate, weekEndDate, config = DEFAULT_REPORTING_CONFIG) {
  if (!isValidDate(weekStartDate)) invalid('Enter a valid week start date (YYYY-MM-DD).')
  if (!isValidDate(weekEndDate)) invalid('Enter a valid week end date (YYYY-MM-DD).')
  if (weekStartDate > weekEndDate) invalid('Week start date cannot be after week end date.')
  const maxDays = config?.maxPeriodLengthDays || DEFAULT_REPORTING_CONFIG.maxPeriodLengthDays
  const days = diffDaysInclusive(weekStartDate, weekEndDate)
  if (days === null || days > maxDays) {
    invalid(`Reporting period cannot exceed ${maxDays} days.`)
  }
  return { weekStartDate, weekEndDate }
}

export function parseWeeklyReportGetQuery(queryStringParameters = {}) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (!ALLOWED_GET_PARAMS.has(key)) {
      invalid(`Unsupported query parameter: ${key}.`)
    }
  }

  const reportId = normalizeParam(params.reportId)
  if (reportId) {
    if (reportId.length > MAX_REPORT_ID_LENGTH) invalid('Report ID is invalid.')
    return { mode: 'detail', reportId }
  }

  const weekStartDate = normalizeParam(params.weekStartDate)
  const weekEndDate = normalizeParam(params.weekEndDate)
  const status = normalizeParam(params.status)
  const courseName = normalizeParam(params.courseName)
  const batchId = normalizeParam(params.batchId)

  if (weekStartDate && !isValidDate(weekStartDate)) invalid('Enter a valid week start date (YYYY-MM-DD).')
  if (weekEndDate && !isValidDate(weekEndDate)) invalid('Enter a valid week end date (YYYY-MM-DD).')
  if (weekStartDate && weekEndDate && weekStartDate > weekEndDate) {
    invalid('Week start date cannot be after week end date.')
  }
  if (status && !REPORT_STATUSES.includes(status)) invalid('Unsupported report status filter.')

  return {
    mode: 'listing',
    filters: { weekStartDate, weekEndDate, status, courseName, batchId },
  }
}

export function parseWeeklyReportGeneratePayload(payload, config = DEFAULT_REPORTING_CONFIG) {
  if (!isRecord(payload)) invalid('Weekly report request body must be an object.')
  const action = payload.action
  if (!['preview', 'generate'].includes(action)) {
    invalid('Action must be preview or generate.')
  }

  const { weekStartDate, weekEndDate } = validatePeriod(payload.weekStartDate, payload.weekEndDate, config)
  const courseName = requiredText(payload.courseName, 'Course name', 200)
  const timeslot = requiredText(payload.timeslot, 'Batch / timeslot', 200)
  const batchId = requiredText(payload.batchId, 'Batch ID', 512)
  if (JSON.stringify([courseName, timeslot]) !== batchId) {
    invalid('Batch identifier does not match the selected course and timeslot.')
  }

  const sourceCourseKey = normalizeParam(payload.sourceCourseKey)
  if (sourceCourseKey && sourceCourseKey.length > 256) invalid('Course reference is invalid.')

  const sourceStudentKey = normalizeParam(payload.sourceStudentKey)
  const sourceEnrollmentKey = normalizeParam(payload.sourceEnrollmentKey)
  if ((sourceStudentKey && !sourceEnrollmentKey) || (!sourceStudentKey && sourceEnrollmentKey)) {
    invalid('Both student and enrollment references are required when targeting one student.')
  }
  if (sourceStudentKey && sourceStudentKey.length > MAX_KEY_LENGTH) invalid('Student reference is invalid.')
  if (sourceEnrollmentKey && sourceEnrollmentKey.length > MAX_KEY_LENGTH) invalid('Enrollment reference is invalid.')

  const targetStatus = payload.status === undefined ? 'generated' : payload.status
  if (!GENERATABLE_REPORT_STATUSES.includes(targetStatus)) {
    invalid('New or regenerated weekly reports can only be saved as draft or generated.')
  }

  const overwriteDrafts = payload.overwriteDrafts === true
  const instructorFeedback = payload.instructorFeedback !== undefined
    ? optionalFeedback(payload.instructorFeedback)
    : undefined

  let feedbackByKey = null
  if (payload.feedbackByKey !== undefined) {
    if (!isRecord(payload.feedbackByKey)) invalid('feedbackByKey must be an object.')
    feedbackByKey = {}
    for (const [key, value] of Object.entries(payload.feedbackByKey)) {
      if (key.length > MAX_KEY_LENGTH * 2) invalid('Feedback entry key is invalid.')
      feedbackByKey[key] = optionalFeedback(value)
    }
  }

  return {
    action,
    weekStartDate,
    weekEndDate,
    sourceCourseKey,
    courseName,
    timeslot,
    batchId,
    sourceStudentKey,
    sourceEnrollmentKey,
    status: targetStatus,
    overwriteDrafts,
    instructorFeedback,
    feedbackByKey,
  }
}

export function parseWeeklyReportUpdatePayload(payload) {
  if (!isRecord(payload)) invalid('Report update body must be an object.')
  const reportId = requiredText(payload.reportId, 'Report ID', MAX_REPORT_ID_LENGTH)
  const hasStatus = payload.status !== undefined
  const hasFeedback = payload.instructorFeedback !== undefined
  if (!hasStatus && !hasFeedback) {
    invalid('Provide instructor feedback or a status update.')
  }

  let status
  if (hasStatus) {
    if (typeof payload.status !== 'string' || !REPORT_STATUSES.includes(payload.status)) {
      invalid('Select a valid report status.')
    }
    if (payload.status === 'sent') {
      throw new HttpError(403, 'The Sent status is reserved for Phase 2.6 WhatsApp delivery and cannot be set manually.')
    }
    status = payload.status
  }

  const instructorFeedback = hasFeedback ? optionalFeedback(payload.instructorFeedback) : undefined
  const note = payload.note !== undefined ? requiredText(payload.note, 'Status note', 240) : null

  return { reportId, status, instructorFeedback, note }
}

export function buildWeeklyReportDocument({
  student,
  enrollment,
  sourceCourseKey = null,
  weekStartDate,
  weekEndDate,
  assessments = [],
  results = [],
  unifiedEntries = [],
  instructorFeedback = '',
  status = 'generated',
  user,
  sharedView = false,
  thresholds = PERFORMANCE_THRESHOLDS,
  dataWarnings = [],
}) {
  if (!user || !['admin', 'instructor'].includes(user.role)) {
    throw new HttpError(403, 'An active authorized Pulse profile is required.')
  }
  if (!GENERATABLE_REPORT_STATUSES.includes(status)) {
    invalid('Reports can only be generated as draft or generated.')
  }

  const canViewAll = user.role === 'admin' || sharedView
  const combinedWarnings = [...dataWarnings]
  const studentUnifiedEntries = unifiedEntries.filter((entry) => (
    entry?.sourceStudentKey === student.sourceStudentKey
    && entry?.sourceEnrollmentKey === enrollment.sourceEnrollmentKey
    && (canViewAll || entry.createdBy === user.uid)
    && matchesDateRange(entry.progressDate, { from: weekStartDate, to: weekEndDate })
  ))
  const merged = mergeAssessmentsAndResults({
    legacyAssessments: assessments,
    legacyResults: results,
    unifiedEntries: studentUnifiedEntries,
  })
  const assessmentsById = new Map(
    merged.assessments
      .filter((assessment) => assessment && typeof assessment.id === 'string')
      .map((assessment) => [assessment.id, assessment]),
  )

  const matchingResults = merged.results.filter((result) => (
    result?.sourceStudentKey === student.sourceStudentKey
    && result?.sourceEnrollmentKey === enrollment.sourceEnrollmentKey
  ))

  const scopedRows = []
  for (const result of matchingResults) {
    const assessment = assessmentsById.get(result?.assessmentId)
    if (!assessment) continue
    if (!canViewAll && assessment.createdBy !== user.uid) continue
    if (!matchesDateRange(assessment.assessmentDate, { from: weekStartDate, to: weekEndDate })) continue
    scopedRows.push(evaluateResultEntry(result, assessment, combinedWarnings))
  }

  const assessmentSummary = sortHistoryNewestFirst(scopedRows)
  const rawSummary = calculatePerformanceSummary(assessmentSummary, thresholds)
  const weeklyLearningSummary = buildWeeklyLearningSummary(studentUnifiedEntries, assessmentSummary)
  const indicator = getPerformanceIndicator(rawSummary.averagePercentage, thresholds)
  const displayAverage = rawSummary.averagePercentage !== null
    ? `${rawSummary.averagePercentage.toFixed(2)}%`
    : INSUFFICIENT_DATA_LABEL

  const assessmentRemarks = assessmentSummary
    .filter((entry) => typeof entry.remarks === 'string' && entry.remarks.trim().length > 0)
    .map((entry) => ({
      assessmentId: entry.assessmentId,
      title: entry.title,
      assessmentDate: entry.assessmentDate,
      remarks: entry.remarks.trim(),
    }))

  const reportId = buildWeeklyReportId({
    sourceStudentKey: student.sourceStudentKey,
    sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
    weekStartDate,
    weekEndDate,
  })

  return {
    reportId,
    sourceStudentKey: student.sourceStudentKey,
    sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
    studentName: student.name || null,
    studentId: student.studentId || null,
    courseName: enrollment.courseName || null,
    sourceCourseKey: sourceCourseKey || null,
    timeslot: enrollment.timeslot || null,
    batchId: buildBatchId(enrollment.courseName, enrollment.timeslot),
    weekStartDate,
    weekEndDate,
    instituteName: INSTITUTE_NAME,
    reportTitle: WEEKLY_REPORT_TITLE,
    assessmentSummary,
    assessmentRemarks,
    weeklyLearningSummary,
    performanceSummary: {
      totalAssessments: rawSummary.totalAssessments,
      presentAssessments: rawSummary.presentAssessments,
      absentAssessments: rawSummary.absentAssessments,
      invalidAssessments: rawSummary.invalidAssessments,
      averagePercentage: rawSummary.averagePercentage,
      totalMarksObtained: rawSummary.totalMarksObtained,
      totalPossibleMarks: rawSummary.totalPossibleMarks,
      displayAverage,
      performanceIndicator: indicator,
      performanceDisclaimer: PERFORMANCE_DISCLAIMER,
    },
    instructorFeedback: optionalFeedback(instructorFeedback),
    status,
    dataWarnings: combinedWarnings,
  }
}

export function resolveBatchStudentsForReport(students, request, user, results = [], assessments = [], unifiedEntries = [], options = {}) {
  const sharedView = options?.sharedView === true
  const matchedCourseAndTimeslot = []
  for (const student of students) {
    if (!Array.isArray(student?.enrollments)) continue
    for (const enrollment of student.enrollments) {
      if (enrollment.courseName !== request.courseName || enrollment.timeslot !== request.timeslot) continue
      if (request.sourceStudentKey && student.sourceStudentKey !== request.sourceStudentKey) continue
      if (request.sourceEnrollmentKey && enrollment.sourceEnrollmentKey !== request.sourceEnrollmentKey) continue
      matchedCourseAndTimeslot.push({ student, enrollment })
    }
  }

  if (request.sourceStudentKey && request.sourceEnrollmentKey) {
    const exact = resolveStudentEnrollment(students, request.sourceStudentKey, request.sourceEnrollmentKey)
    if (!exact) {
      throw new HttpError(404, 'The requested student or enrollment record was not found.')
    }
    if (exact.enrollment.courseName !== request.courseName || exact.enrollment.timeslot !== request.timeslot) {
      throw new HttpError(409, 'The selected student enrollment no longer matches this course and batch.')
    }
  }

  if (user.role === 'instructor' && !sharedView) {
    const ownedAssessmentIds = new Set(
      assessments.filter((assessment) => assessment?.createdBy === user.uid).map((assessment) => assessment.id),
    )
    const allowedPairs = new Set(
      results
        .filter((result) => ownedAssessmentIds.has(result?.assessmentId))
        .map((result) => JSON.stringify([result.sourceStudentKey, result.sourceEnrollmentKey])),
    )
    for (const entry of unifiedEntries) {
      if (entry?.createdBy === user.uid) {
        allowedPairs.add(JSON.stringify([entry.sourceStudentKey, entry.sourceEnrollmentKey]))
      }
    }
    return matchedCourseAndTimeslot.filter(({ student, enrollment }) => (
      allowedPairs.has(JSON.stringify([student.sourceStudentKey, enrollment.sourceEnrollmentKey]))
    ))
  }

  return matchedCourseAndTimeslot
}

export function evaluateExistingReportAction(existing, user, overwriteDrafts) {
  if (!existing) return { allowed: true, operation: 'create', reason: null }
  if (user.role === 'instructor' && existing.createdBy !== user.uid) {
    return { allowed: false, operation: 'skip', reason: 'Outside your instructor scope.' }
  }
  if (isProtectedReportStatus(existing.status)) {
    return {
      allowed: false,
      operation: 'skip',
      reason: `Report is already ${existing.status} and cannot be overwritten.`,
    }
  }
  if (!overwriteDrafts) {
    return {
      allowed: false,
      operation: 'skip',
      reason: 'A report already exists for this student, enrollment, and reporting week.',
    }
  }
  return { allowed: true, operation: 'update', reason: null }
}

export function applyReportUpdate(existing, update, user, changedAtIso) {
  if (user.role === 'instructor' && existing.createdBy !== user.uid) {
    throw new HttpError(403, 'You do not have permission to modify this weekly report.')
  }
  if (!canEditReportStatus(existing.status)) {
    throw new HttpError(409, `Reports with status "${existing.status}" are locked and cannot be edited.`)
  }

  const nextStatus = update.status !== undefined ? update.status : existing.status
  if (!canTransitionReportStatus(existing.status, nextStatus)) {
    throw new HttpError(400, `Cannot change report status from "${existing.status}" to "${nextStatus}".`)
  }

  const nextFeedback = update.instructorFeedback !== undefined
    ? update.instructorFeedback
    : existing.instructorFeedback || ''
  const history = Array.isArray(existing.statusHistory) ? [...existing.statusHistory] : []
  const statusChanged = nextStatus !== existing.status
  if (statusChanged) {
    history.push({
      status: nextStatus,
      changedBy: user.uid,
      changedAt: changedAtIso,
      note: update.note || (nextStatus === 'approved' ? 'Report approved.' : `Status updated to ${nextStatus}.`),
    })
  } else if (update.instructorFeedback !== undefined) {
    history.push({
      status: nextStatus,
      changedBy: user.uid,
      changedAt: changedAtIso,
      note: 'Instructor feedback updated.',
    })
  }

  return {
    status: nextStatus,
    instructorFeedback: nextFeedback,
    statusHistory: history,
    approved: nextStatus === 'approved' && existing.status !== 'approved',
  }
}

export function filterAndSortWeeklyReports(reports, filters = {}, user, options = {}) {
  const sharedView = options?.sharedView === true
  const permitted = user.role === 'admin' || sharedView
    ? reports
    : reports.filter((report) => report?.createdBy === user.uid)

  const filtered = permitted.filter((report) => {
    if (filters.weekStartDate && report.weekStartDate < filters.weekStartDate) return false
    if (filters.weekEndDate && report.weekEndDate > filters.weekEndDate) return false
    if (filters.status && report.status !== filters.status) return false
    if (filters.courseName && report.courseName !== filters.courseName) return false
    if (filters.batchId && report.batchId !== filters.batchId) return false
    return true
  })

  return filtered.sort((left, right) => (
    String(right.weekStartDate || '').localeCompare(String(left.weekStartDate || ''))
    || String(right.updatedAt || '').localeCompare(String(left.updatedAt || ''))
    || String(left.studentName || '').localeCompare(String(right.studentName || ''))
  ))
}
