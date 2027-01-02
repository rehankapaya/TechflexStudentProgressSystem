import { projectAssessment, projectAssessmentResult } from './assessments-handler.mjs'
import {
  buildIndividualStudentReport,
  buildStudentProgressListings,
  matchesDateRange,
  parseReportQuery,
  resolveStudentEnrollment,
} from './report-data.mjs'
import { HttpError } from './students-handler.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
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

async function fetchAssessmentsByIds(firestore, ids) {
  if (ids.length === 0) return []
  const collection = firestore.collection('assessments')
  const assessments = []

  for (let index = 0; index < ids.length; index += GET_ALL_CHUNK_SIZE) {
    const refs = ids.slice(index, index + GET_ALL_CHUNK_SIZE).map((id) => collection.doc(id))
    const snapshots = await firestore.getAll(...refs)
    for (const snapshot of snapshots) {
      if (snapshot?.exists) {
        assessments.push(projectAssessment(snapshot))
      }
    }
  }
  return assessments
}

async function handleListing(getFirestore, readStudents, user, dateRange) {
  const firestore = getFirestore()
  const assessmentCollection = firestore.collection('assessments')
  const assessmentQuery = user.role === 'admin'
    ? assessmentCollection
    : assessmentCollection.where('createdBy', '==', user.uid)

  const [source, assessmentSnapshot] = await Promise.all([
    readStudents(),
    assessmentQuery.get(),
  ])
  const assessments = assessmentSnapshot.docs.map(projectAssessment)
  const dateFilteredIds = assessments
    .filter((assessment) => matchesDateRange(assessment.assessmentDate, dateRange))
    .map((assessment) => assessment.id)
  const results = await fetchResultsForAssessmentIds(firestore, dateFilteredIds)

  return buildStudentProgressListings({
    students: source.students,
    assessments,
    results,
    dateRange,
    user,
    statusWarnings: source.statusWarnings || [],
    dataWarnings: source.dataWarnings || [],
  })
}

async function handleDetail(getFirestore, readStudents, user, query) {
  const source = await readStudents()
  const matched = resolveStudentEnrollment(
    source.students,
    query.sourceStudentKey,
    query.sourceEnrollmentKey,
  )
  if (!matched) {
    throw new HttpError(404, 'The requested student or enrollment record was not found.')
  }

  const firestore = getFirestore()
  const resultsSnapshot = await firestore.collection('assessment_results')
    .where('sourceStudentKey', '==', query.sourceStudentKey)
    .get()
  const enrollmentResults = resultsSnapshot.docs
    .map(projectAssessmentResult)
    .filter((result) => result.sourceEnrollmentKey === query.sourceEnrollmentKey)

  const uniqueAssessmentIds = [...new Set(
    enrollmentResults
      .map((result) => result.assessmentId)
      .filter((id) => typeof id === 'string' && id.trim().length > 0),
  )]
  const assessments = await fetchAssessmentsByIds(firestore, uniqueAssessmentIds)

  return buildIndividualStudentReport({
    students: source.students,
    sourceStudentKey: query.sourceStudentKey,
    sourceEnrollmentKey: query.sourceEnrollmentKey,
    assessments,
    results: enrollmentResults,
    dateRange: query.dateRange,
    user,
    statusWarnings: source.statusWarnings || [],
    dataWarnings: source.dataWarnings || [],
  })
}

export function createReportsHandler({
  authorize,
  getFirestore,
  readStudents,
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
      const query = parseReportQuery(event.queryStringParameters)
      const user = await authorize(tokenMatch[1])

      const payload = query.mode === 'detail'
        ? await handleDetail(getFirestore, readStudents, user, query)
        : await handleListing(getFirestore, readStudents, user, query.dateRange)

      return response(200, payload)
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }

      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Progress report request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to load progress report data. Please retry.' })
    }
  }
}
