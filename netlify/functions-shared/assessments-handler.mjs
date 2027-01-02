import { createHash } from 'node:crypto'
import { HttpError } from './students-handler.mjs'
import { prepareAssessment } from './assessment-data.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const RESULTS_QUERY_LIMIT = 30
const MAX_REQUEST_BYTES = 1024 * 1024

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
  return value && typeof value.toDate === 'function' ? value.toDate().toISOString() : null
}

export function projectAssessment(snapshot) {
  const value = snapshot.data()
  return {
    id: snapshot.id,
    title: value.title,
    sourceCourseKey: value.sourceCourseKey,
    courseName: value.courseName,
    batchId: value.batchId,
    timeslot: value.timeslot,
    assessmentDate: value.assessmentDate,
    assessmentType: value.assessmentType,
    totalMarks: value.totalMarks,
    description: value.description,
    createdBy: value.createdBy,
    createdAt: timestampToIso(value.createdAt),
    resultCount: value.resultCount,
  }
}

export function projectAssessmentResult(snapshot) {
  const value = snapshot.data()
  return {
    id: snapshot.id,
    assessmentId: value.assessmentId,
    sourceStudentKey: value.sourceStudentKey,
    sourceEnrollmentKey: value.sourceEnrollmentKey,
    studentId: value.studentId,
    obtainedMarks: value.obtainedMarks,
    percentage: value.percentage,
    resultStatus: value.resultStatus,
    remarks: value.remarks,
  }
}

async function listAssessments(firestore, user) {
  const assessmentCollection = firestore.collection('assessments')
  const assessmentQuery = user.role === 'admin'
    ? assessmentCollection
    : assessmentCollection.where('createdBy', '==', user.uid)
  const assessmentSnapshot = await assessmentQuery.get()
  const assessments = assessmentSnapshot.docs.map(projectAssessment)
  const ids = assessmentSnapshot.docs.map((document) => document.id)
  const results = []

  for (let index = 0; index < ids.length; index += RESULTS_QUERY_LIMIT) {
    const snapshot = await firestore.collection('assessment_results')
      .where('assessmentId', 'in', ids.slice(index, index + RESULTS_QUERY_LIMIT))
      .get()
    results.push(...snapshot.docs.map(projectAssessmentResult))
  }

  const assessmentDates = new Map(assessments.map((assessment) => [assessment.id, assessment.assessmentDate]))
  results.sort((left, right) => (
    (assessmentDates.get(right.assessmentId) || '').localeCompare(assessmentDates.get(left.assessmentId) || '')
    || String(left.studentId || '').localeCompare(String(right.studentId || ''))
  ))
  assessments.sort((left, right) => (
    String(right.assessmentDate || '').localeCompare(String(left.assessmentDate || ''))
  ))

  return { assessments, results }
}

function parseRequestBody(event) {
  if (typeof event.body !== 'string' || event.body.length === 0) {
    throw new HttpError(400, 'Assessment request body is required.')
  }
  const body = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body
  if (Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) {
    throw new HttpError(413, 'Assessment request is too large.')
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new HttpError(400, 'Assessment request must contain valid JSON.')
  }
}

function resultDocumentId(assessmentId, sourceStudentKey) {
  const studentKeyHash = createHash('sha256').update(sourceStudentKey, 'utf8').digest('hex')
  return `${assessmentId}_${studentKeyHash}`
}

function isAlreadyExists(error) {
  return error?.code === 6 || error?.code === 'already-exists'
}

export function createAssessmentsHandler({
  authorize,
  getFirestore,
  getSourceBatch,
  serverTimestamp,
  logger = console,
}) {
  return async function handler(event) {
    if (!['GET', 'POST'].includes(event.httpMethod)) {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET, POST' })
    }
    if (Object.keys(event.queryStringParameters || {}).length > 0) {
      return response(400, { error: 'Query parameters are not supported.' })
    }

    const tokenMatch = getAuthorizationHeader(event.headers).match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) return response(401, { error: 'A valid Pulse sign-in is required.' })

    try {
      const user = await authorize(tokenMatch[1])
      const firestore = getFirestore()

      if (event.httpMethod === 'GET') {
        return response(200, await listAssessments(firestore, user))
      }

      const payload = parseRequestBody(event)
      const source = await getSourceBatch(payload)
      const prepared = prepareAssessment(payload, source, user)

      const assessmentRef = firestore.collection('assessments').doc()
      const writeBatch = firestore.batch()
      const createdAt = serverTimestamp()
      writeBatch.create(assessmentRef, { ...prepared.assessment, createdAt })

      for (const result of prepared.results) {
        const resultRef = firestore.collection('assessment_results')
          .doc(resultDocumentId(assessmentRef.id, result.sourceStudentKey))
        writeBatch.create(resultRef, {
          ...result,
          assessmentId: assessmentRef.id,
          recordedBy: user.uid,
          createdAt,
        })
      }

      await writeBatch.commit()
      return response(201, {
        assessmentId: assessmentRef.id,
        resultCount: prepared.results.length,
      })
    } catch (error) {
      if (error instanceof HttpError) return response(error.statusCode, { error: error.message })

      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Assessment request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      if (isAlreadyExists(error)) {
        return response(409, { error: 'A result already exists for one of these students in this assessment.' })
      }
      return response(500, { error: 'Unable to save or load assessment data. Please retry.' })
    }
  }
}
