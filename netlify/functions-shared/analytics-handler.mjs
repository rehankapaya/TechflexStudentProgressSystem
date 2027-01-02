import { buildAnalyticsPayload, parseAnalyticsQuery } from './analytics-data.mjs'
import { projectAssessment, projectAssessmentResult } from './assessments-handler.mjs'
import { mergeAssessmentsAndResults } from './progress-aggregation.mjs'
import { projectProgressEntry } from './student-progress-data.mjs'
import { HttpError } from './students-handler.mjs'
import { projectWeeklyReport } from './weekly-reports-handler.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const RESULTS_IN_QUERY_LIMIT = 30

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

function projectDeliverySummary(snapshot) {
  const value = snapshot.data()
  return {
    deliveryId: value.deliveryId || snapshot.id,
    reportId: value.reportId,
    studentName: value.studentName ?? null,
    weekStartDate: value.weekStartDate,
    status: value.status,
    createdBy: value.createdBy,
    manuallyConfirmedAt: timestampToIso(value.manuallyConfirmedAt),
    updatedAt: timestampToIso(value.updatedAt),
  }
}

function projectInstructorSummary(snapshot) {
  const value = snapshot.data()
  return {
    uid: snapshot.id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim() : 'Pulse user',
    role: value.role || 'instructor',
    // Strictly omit email, sourcePortalUid, and personal fields.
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

export function createAnalyticsHandler({
  authorize,
  getFirestore,
  readCatalog,
  logger = console,
}) {
  return async function handler(event) {
    if (event.httpMethod !== 'GET') {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET' })
    }

    const tokenMatch = getAuthorizationHeader(event.headers).match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      const user = await authorize(tokenMatch[1])
      const filters = parseAnalyticsQuery(event.queryStringParameters, user)
      const firestore = getFirestore()
      const isAdmin = user.role === 'admin'

      const assessmentQuery = isAdmin
        ? firestore.collection('assessments')
        : firestore.collection('assessments').where('createdBy', '==', user.uid)
      const unifiedQuery = isAdmin
        ? firestore.collection('student_progress_entries')
        : firestore.collection('student_progress_entries').where('createdBy', '==', user.uid)
      const reportQuery = isAdmin
        ? firestore.collection('weekly_parent_reports')
        : firestore.collection('weekly_parent_reports').where('createdBy', '==', user.uid)
      const deliveryQuery = isAdmin
        ? firestore.collection('whatsapp_delivery_records')
        : firestore.collection('whatsapp_delivery_records').where('createdBy', '==', user.uid)

      const reads = [
        readCatalog(),
        assessmentQuery.get(),
        unifiedQuery.get(),
        reportQuery.get(),
        deliveryQuery.get(),
      ]
      if (isAdmin) {
        reads.push(firestore.collection('users').get())
      }

      const [catalog, assessmentSnap, unifiedSnap, reportSnap, deliverySnap, usersSnap] = await Promise.all(reads)
      const legacyAssessments = assessmentSnap.docs.map(projectAssessment)
      const unifiedEntries = (unifiedSnap?.docs || []).map(projectProgressEntry)
      const reports = reportSnap.docs.map(projectWeeklyReport)
      const deliveries = deliverySnap.docs.map(projectDeliverySummary)
      const instructors = isAdmin && usersSnap ? usersSnap.docs.map(projectInstructorSummary) : []

      // Only query assessment_results for assessments inside the active filter window.
      const filteredIds = legacyAssessments
        .filter((assessment) => {
          if (filters.instructorUid && assessment.createdBy !== filters.instructorUid) return false
          if (filters.courseName && assessment.courseName !== filters.courseName) return false
          if (filters.batchId && assessment.batchId !== filters.batchId) return false
          if (filters.assessmentType && assessment.assessmentType !== filters.assessmentType) return false
          if (filters.from && assessment.assessmentDate < filters.from) return false
          if (filters.to && assessment.assessmentDate > filters.to) return false
          if (filters.parsedWeek) {
            if (assessment.assessmentDate < filters.parsedWeek.weekStartDate
              || assessment.assessmentDate > filters.parsedWeek.weekEndDate) return false
          }
          return true
        })
        .map((assessment) => assessment.id)

      const legacyResults = await fetchResultsForAssessmentIds(firestore, filteredIds)
      const merged = mergeAssessmentsAndResults({
        legacyAssessments,
        legacyResults,
        unifiedEntries,
      })

      // Rebuild minimal student list from catalog batches + portal students.
      const studentMap = new Map()
      for (const batch of catalog.batches || []) {
        for (const student of batch.students || []) {
          const existing = studentMap.get(student.sourceStudentKey) || {
            sourceStudentKey: student.sourceStudentKey,
            studentId: student.studentId,
            name: student.name,
            status: student.status,
            enrollments: [],
          }
          for (const enrollment of student.enrollments || []) {
            if (!existing.enrollments.some((item) => item.sourceEnrollmentKey === enrollment.sourceEnrollmentKey)) {
              existing.enrollments.push({
                sourceEnrollmentKey: enrollment.sourceEnrollmentKey,
                courseName: batch.courseName,
                timeslot: batch.timeslot,
                courseStatus: enrollment.courseStatus,
              })
            }
          }
          studentMap.set(student.sourceStudentKey, existing)
        }
      }

      const payload = buildAnalyticsPayload({
        courses: catalog.courses || [],
        batches: catalog.batches || [],
        students: Array.isArray(catalog.students) ? catalog.students : [...studentMap.values()],
        assessments: merged.assessments,
        results: merged.results,
        unifiedEntries,
        reports,
        deliveries,
        instructors,
        filters,
        user,
      })

      return response(200, payload)
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Analytics request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to load dashboard analytics. Please retry.' })
    }
  }
}
