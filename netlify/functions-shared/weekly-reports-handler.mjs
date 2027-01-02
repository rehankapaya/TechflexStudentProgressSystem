import { projectAssessment, projectAssessmentResult } from './assessments-handler.mjs'
import { PERFORMANCE_DISCLAIMER, PERFORMANCE_THRESHOLDS } from './performance-config.mjs'
import { matchesDateRange } from './report-data.mjs'
import { isEligibleForProgressTracking } from './student-data.mjs'
import { projectProgressEntry } from './student-progress-data.mjs'
import { HttpError } from './students-handler.mjs'
import { loadUserDisplayNames, resolveDisplayName } from './user-names.mjs'
import {
  DEFAULT_REPORTING_CONFIG,
  getDefaultReportingPeriod,
} from './weekly-report-config.mjs'
import {
  applyReportUpdate,
  buildWeeklyReportDocument,
  evaluateExistingReportAction,
  filterAndSortWeeklyReports,
  parseWeeklyReportGeneratePayload,
  parseWeeklyReportGetQuery,
  parseWeeklyReportUpdatePayload,
  resolveBatchStudentsForReport,
} from './weekly-report-data.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const MAX_REQUEST_BYTES = 1024 * 1024
const RESULTS_IN_QUERY_LIMIT = 30
const GET_ALL_CHUNK_SIZE = 100

function response(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, ...extraHeaders },
    body: JSON.stringify(body),
  }
}

function getAuthorizationHeader(headers = {}) {
  const header = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1]
  return typeof header === 'string' ? header : ''
}

function timestampToIso(value) {
  if (typeof value === 'string') return value
  return value && typeof value.toDate === 'function' ? value.toDate().toISOString() : null
}

function parseRequestBody(event) {
  if (typeof event.body !== 'string' || event.body.length === 0) {
    throw new HttpError(400, 'Request body is required.')
  }
  const body = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body
  if (Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) {
    throw new HttpError(413, 'Request payload is too large.')
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new HttpError(400, 'Request body must contain valid JSON.')
  }
}

export function projectWeeklyReport(snapshot) {
  const value = snapshot.data()
  return {
    reportId: value.reportId || snapshot.id,
    sourceStudentKey: value.sourceStudentKey,
    sourceEnrollmentKey: value.sourceEnrollmentKey,
    studentName: value.studentName ?? null,
    studentId: value.studentId ?? null,
    courseName: value.courseName ?? null,
    sourceCourseKey: value.sourceCourseKey ?? null,
    timeslot: value.timeslot ?? null,
    batchId: value.batchId ?? null,
    weekStartDate: value.weekStartDate,
    weekEndDate: value.weekEndDate,
    instituteName: value.instituteName,
    reportTitle: value.reportTitle,
    assessmentSummary: Array.isArray(value.assessmentSummary) ? value.assessmentSummary : [],
    assessmentRemarks: Array.isArray(value.assessmentRemarks) ? value.assessmentRemarks : [],
    weeklyLearningSummary: value.weeklyLearningSummary || null,
    performanceSummary: value.performanceSummary || null,
    instructorFeedback: typeof value.instructorFeedback === 'string' ? value.instructorFeedback : '',
    status: value.status,
    statusHistory: Array.isArray(value.statusHistory) ? value.statusHistory : [],
    createdBy: value.createdBy,
    approvedBy: value.approvedBy ?? null,
    createdAt: timestampToIso(value.createdAt),
    updatedAt: timestampToIso(value.updatedAt),
    approvedAt: timestampToIso(value.approvedAt),
    dataWarnings: Array.isArray(value.dataWarnings) ? value.dataWarnings : [],
  }
}

async function fetchResultsForAssessmentIds(firestore, ids) {
  const results = []
  for (let index = 0; index < ids.length; index += RESULTS_IN_QUERY_LIMIT) {
    const chunk = ids.slice(index, index + RESULTS_IN_QUERY_LIMIT)
    const snapshot = await firestore.collection('assessment_results')
      .where('assessmentId', 'in', chunk)
      .get()
    results.push(...snapshot.docs.map(projectAssessmentResult))
  }
  return results
}

async function fetchExistingReportsByIds(firestore, ids) {
  const existing = new Map()
  if (ids.length === 0) return existing
  const collection = firestore.collection('weekly_parent_reports')
  for (let index = 0; index < ids.length; index += GET_ALL_CHUNK_SIZE) {
    const refs = ids.slice(index, index + GET_ALL_CHUNK_SIZE).map((id) => collection.doc(id))
    const snapshots = await firestore.getAll(...refs)
    for (const snapshot of snapshots) {
      if (snapshot?.exists) {
        existing.set(snapshot.id, projectWeeklyReport(snapshot))
      }
    }
  }
  return existing
}

function buildFilterOptions(reports) {
  const courses = [...new Set(reports.map((report) => report.courseName).filter((value) => typeof value === 'string' && value.trim()))]
    .sort((left, right) => left.localeCompare(right))
  const batchMap = new Map()
  for (const report of reports) {
    if (!report.batchId || batchMap.has(report.batchId)) continue
    batchMap.set(report.batchId, {
      batchId: report.batchId,
      courseName: report.courseName,
      timeslot: report.timeslot,
    })
  }
  const batches = [...batchMap.values()].sort((left, right) => (
    String(left.courseName || '').localeCompare(String(right.courseName || ''))
    || String(left.timeslot || '').localeCompare(String(right.timeslot || ''))
  ))
  const weeks = [...new Set(reports.map((report) => (
    report.weekStartDate && report.weekEndDate ? `${report.weekStartDate}|${report.weekEndDate}` : null
  )).filter(Boolean))]
    .sort((left, right) => right.localeCompare(left))
    .map((key) => {
      const [weekStartDate, weekEndDate] = key.split('|')
      return { weekStartDate, weekEndDate }
    })
  return { courses, batches, weeks }
}

async function handleGet(getFirestore, user, query, reportingConfig, now) {
  const firestore = getFirestore()
  const collection = firestore.collection('weekly_parent_reports')

  if (query.mode === 'detail') {
    const [snapshot, userNames] = await Promise.all([
      collection.doc(query.reportId).get(),
      loadUserDisplayNames(firestore),
    ])
    if (!snapshot?.exists) {
      throw new HttpError(404, 'Weekly parent report not found.')
    }
    const rawReport = projectWeeklyReport(snapshot)
    const report = {
      ...rawReport,
      createdByName: resolveDisplayName(userNames, rawReport.createdBy),
      approvedByName: rawReport.approvedBy ? resolveDisplayName(userNames, rawReport.approvedBy) : null,
    }
    return {
      report,
      performanceThresholds: PERFORMANCE_THRESHOLDS,
      performanceDisclaimer: PERFORMANCE_DISCLAIMER,
    }
  }

  const [snapshot, userNames] = await Promise.all([
    collection.get(),
    loadUserDisplayNames(firestore),
  ])
  const allReports = snapshot.docs.map((doc) => {
    const rawReport = projectWeeklyReport(doc)
    return {
      ...rawReport,
      createdByName: resolveDisplayName(userNames, rawReport.createdBy),
      approvedByName: rawReport.approvedBy ? resolveDisplayName(userNames, rawReport.approvedBy) : null,
    }
  })
  const reports = filterAndSortWeeklyReports(allReports, query.filters, user, { sharedView: true })

  return {
    reports,
    filterOptions: buildFilterOptions(allReports),
    scope: {
      role: user.role,
      mode: 'shared',
    },
    defaultPeriod: getDefaultReportingPeriod(now(), reportingConfig),
    reportingConfig,
    performanceThresholds: PERFORMANCE_THRESHOLDS,
    performanceDisclaimer: PERFORMANCE_DISCLAIMER,
  }
}

async function handleGenerateOrPreview(getFirestore, readStudents, user, request, serverTimestamp, now) {
  const source = await readStudents()
  const eligibleStudents = (source.students || []).map((student) => ({
    ...student,
    enrollments: Array.isArray(student.enrollments)
      ? student.enrollments.filter((enrollment) => isEligibleForProgressTracking(student, enrollment))
      : [],
  })).filter((student) => student.enrollments.length > 0)

  const firestore = getFirestore()
  const [assessmentSnapshot, unifiedSnapshot] = await Promise.all([
    firestore.collection('assessments').get(),
    firestore.collection('student_progress_entries').get(),
  ])
  const allAssessments = assessmentSnapshot.docs.map(projectAssessment)
  const unifiedEntries = (unifiedSnapshot?.docs || []).map(projectProgressEntry)

  // Combine all instructors' assessments and unified entries in the period so reports are complete.
  const batchAssessmentIds = allAssessments
    .filter((assessment) => (
      assessment.courseName === request.courseName
      && assessment.timeslot === request.timeslot
      && matchesDateRange(assessment.assessmentDate, {
        from: request.weekStartDate,
        to: request.weekEndDate,
      })
    ))
    .map((assessment) => assessment.id)
  const results = await fetchResultsForAssessmentIds(firestore, batchAssessmentIds)
  const periodAssessments = allAssessments.filter((assessment) => (
    matchesDateRange(assessment.assessmentDate, {
      from: request.weekStartDate,
      to: request.weekEndDate,
    })
  ))

  const targets = resolveBatchStudentsForReport(eligibleStudents, request, user, results, allAssessments, unifiedEntries, { sharedView: true })
  if (targets.length === 0) {
    if (request.sourceStudentKey && request.sourceEnrollmentKey && user.role === 'instructor') {
      throw new HttpError(403, 'You do not have permission to generate a weekly report for this student.')
    }
    return {
      action: request.action,
      weekStartDate: request.weekStartDate,
      weekEndDate: request.weekEndDate,
      previews: [],
      created: 0,
      updated: 0,
      skipped: [],
      reports: [],
    }
  }

  const candidateDocs = targets.map(({ student, enrollment }) => {
    const pairKey = JSON.stringify([student.sourceStudentKey, enrollment.sourceEnrollmentKey])
    const feedback = request.feedbackByKey && Object.hasOwn(request.feedbackByKey, pairKey)
      ? request.feedbackByKey[pairKey]
      : (request.instructorFeedback ?? '')
    return buildWeeklyReportDocument({
      student,
      enrollment,
      sourceCourseKey: request.sourceCourseKey,
      weekStartDate: request.weekStartDate,
      weekEndDate: request.weekEndDate,
      assessments: periodAssessments,
      results,
      unifiedEntries,
      instructorFeedback: feedback,
      status: request.status,
      user,
      sharedView: true,
    })
  })

  const existingMap = await fetchExistingReportsByIds(
    firestore,
    candidateDocs.map((doc) => doc.reportId),
  )

  if (request.action === 'preview') {
    const previews = candidateDocs.map((doc) => {
      const existing = existingMap.get(doc.reportId) || null
      const actionCheck = evaluateExistingReportAction(existing, user, request.overwriteDrafts)
      return {
        ...doc,
        instructorFeedback: doc.instructorFeedback || existing?.instructorFeedback || '',
        existingReportId: existing?.reportId || null,
        existingStatus: existing?.status || null,
        canSave: actionCheck.allowed,
        plannedOperation: actionCheck.operation,
        skipReason: actionCheck.reason,
      }
    })
    return {
      action: 'preview',
      weekStartDate: request.weekStartDate,
      weekEndDate: request.weekEndDate,
      previews,
    }
  }

  let created = 0
  let updated = 0
  const skipped = []
  const savedReports = []
  const collection = firestore.collection('weekly_parent_reports')
  const nowIso = now().toISOString()

  for (const doc of candidateDocs) {
    const ref = collection.doc(doc.reportId)
    const outcome = await firestore.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref)
      const existing = snapshot?.exists ? projectWeeklyReport(snapshot) : null
      const decision = evaluateExistingReportAction(existing, user, request.overwriteDrafts)
      if (!decision.allowed) {
        return { operation: 'skip', reason: decision.reason, reportId: doc.reportId, studentName: doc.studentName }
      }

      const timestamp = serverTimestamp()
      if (decision.operation === 'create') {
        const record = {
          ...doc,
          statusHistory: [{
            status: doc.status,
            changedBy: user.uid,
            changedAt: nowIso,
            note: `Report created with status ${doc.status}.`,
          }],
          createdBy: user.uid,
          approvedBy: null,
          createdAt: timestamp,
          updatedAt: timestamp,
          approvedAt: null,
        }
        transaction.create(ref, record)
        return {
          operation: 'create',
          report: {
            ...record,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        }
      }

      const pairKey = JSON.stringify([doc.sourceStudentKey, doc.sourceEnrollmentKey])
      const explicitFeedback = request.feedbackByKey && Object.hasOwn(request.feedbackByKey, pairKey)
        ? request.feedbackByKey[pairKey]
        : request.instructorFeedback
      const nextFeedback = explicitFeedback !== undefined
        ? explicitFeedback
        : existing.instructorFeedback || ''
      const nextHistory = [
        ...(Array.isArray(existing.statusHistory) ? existing.statusHistory : []),
        {
          status: doc.status,
          changedBy: user.uid,
          changedAt: nowIso,
          note: `Report regenerated as ${doc.status}.`,
        },
      ]
      const updatedFields = {
        ...doc,
        instructorFeedback: nextFeedback,
        statusHistory: nextHistory,
        updatedAt: timestamp,
      }
      transaction.update(ref, updatedFields)
      return {
        operation: 'update',
        report: {
          ...existing,
          ...updatedFields,
          updatedAt: nowIso,
        },
      }
    })

    if (outcome.operation === 'create') {
      created += 1
      savedReports.push(outcome.report)
    } else if (outcome.operation === 'update') {
      updated += 1
      savedReports.push(outcome.report)
    } else {
      skipped.push({
        reportId: outcome.reportId,
        studentName: outcome.studentName,
        reason: outcome.reason,
      })
    }
  }

  return {
    action: 'generate',
    weekStartDate: request.weekStartDate,
    weekEndDate: request.weekEndDate,
    created,
    updated,
    skipped,
    reports: savedReports,
  }
}

async function handlePatch(getFirestore, user, update, serverTimestamp, now) {
  const firestore = getFirestore()
  const ref = firestore.collection('weekly_parent_reports').doc(update.reportId)
  const nowIso = now().toISOString()

  const report = await firestore.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref)
    if (!snapshot?.exists) {
      throw new HttpError(404, 'Weekly parent report not found.')
    }
    const existing = projectWeeklyReport(snapshot)
    const applied = applyReportUpdate(existing, update, user, nowIso)
    const timestamp = serverTimestamp()
    const fields = {
      status: applied.status,
      instructorFeedback: applied.instructorFeedback,
      statusHistory: applied.statusHistory,
      updatedAt: timestamp,
    }
    if (applied.approved) {
      fields.approvedBy = user.uid
      fields.approvedAt = timestamp
    }
    transaction.update(ref, fields)

    return {
      ...existing,
      status: applied.status,
      instructorFeedback: applied.instructorFeedback,
      statusHistory: applied.statusHistory,
      updatedAt: nowIso,
      approvedBy: applied.approved ? user.uid : existing.approvedBy,
      approvedAt: applied.approved ? nowIso : existing.approvedAt,
    }
  })

  return { report }
}

export function createWeeklyReportsHandler({
  authorize,
  getFirestore,
  readStudents,
  serverTimestamp,
  reportingConfig = DEFAULT_REPORTING_CONFIG,
  now = () => new Date(),
  logger = console,
}) {
  return async function handler(event) {
    if (!['GET', 'POST', 'PATCH'].includes(event.httpMethod)) {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET, POST, PATCH' })
    }

    const tokenMatch = getAuthorizationHeader(event.headers).match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      let result
      if (event.httpMethod === 'GET') {
        const query = parseWeeklyReportGetQuery(event.queryStringParameters)
        const user = await authorize(tokenMatch[1])
        result = await handleGet(getFirestore, user, query, reportingConfig, now)
        return response(200, result)
      }

      if (event.httpMethod === 'POST') {
        if (Object.keys(event.queryStringParameters || {}).length > 0) {
          throw new HttpError(400, 'Query parameters are not supported for POST requests.')
        }
        const request = parseWeeklyReportGeneratePayload(parseRequestBody(event), reportingConfig)
        const user = await authorize(tokenMatch[1])
        result = await handleGenerateOrPreview(getFirestore, readStudents, user, request, serverTimestamp, now)
        return response(request.action === 'preview' ? 200 : 201, result)
      }

      if (Object.keys(event.queryStringParameters || {}).length > 0) {
        throw new HttpError(400, 'Query parameters are not supported for PATCH requests.')
      }
      const update = parseWeeklyReportUpdatePayload(parseRequestBody(event))
      const user = await authorize(tokenMatch[1])
      result = await handlePatch(getFirestore, user, update, serverTimestamp, now)
      return response(200, result)
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Weekly parent report request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to process weekly parent report request. Please retry.' })
    }
  }
}
