import { isValidDate } from './assessment-data.mjs'
import {
  prepareProgressEntries,
  prepareSingleProgressEntry,
  projectProgressEntry,
} from './student-progress-data.mjs'
import { HttpError } from './students-handler.mjs'
import { loadUserDisplayNames, resolveDisplayName } from './user-names.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const MAX_REQUEST_BYTES = 1024 * 1024
const ALLOWED_GET_PARAMS = new Set([
  'from',
  'to',
  'courseName',
  'batchId',
  'sourceStudentKey',
  'sourceEnrollmentKey',
  'progressDate',
])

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
    const parsed = JSON.parse(body)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'Request body must be a JSON object.')
    }
    return parsed
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'Request body must contain valid JSON.')
  }
}

function parseGetFilters(queryStringParameters = {}) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (!ALLOWED_GET_PARAMS.has(key)) {
      throw new HttpError(400, `Unsupported query parameter: ${key}.`)
    }
  }
  const norm = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)
  const from = norm(params.from)
  const to = norm(params.to)
  const progressDate = norm(params.progressDate)
  if (from && !isValidDate(from)) throw new HttpError(400, 'Enter a valid start date (YYYY-MM-DD).')
  if (to && !isValidDate(to)) throw new HttpError(400, 'Enter a valid end date (YYYY-MM-DD).')
  if (progressDate && !isValidDate(progressDate)) throw new HttpError(400, 'Enter a valid progress date (YYYY-MM-DD).')
  if (from && to && from > to) throw new HttpError(400, 'Start date cannot be after end date.')

  return {
    from,
    to,
    progressDate,
    courseName: norm(params.courseName),
    batchId: norm(params.batchId),
    sourceStudentKey: norm(params.sourceStudentKey),
    sourceEnrollmentKey: norm(params.sourceEnrollmentKey),
  }
}

async function handleGet(getFirestore, user, filters) {
  const firestore = getFirestore()
  const collection = firestore.collection('student_progress_entries')
  const [snapshot, userNames] = await Promise.all([
    collection.get(),
    loadUserDisplayNames(firestore),
  ])
  const allEntries = snapshot.docs.map((doc) => {
    const entry = projectProgressEntry(doc)
    return {
      ...entry,
      createdByName: resolveDisplayName(userNames, entry.createdBy),
      updatedByName: entry.updatedBy ? resolveDisplayName(userNames, entry.updatedBy) : null,
    }
  })

  const entries = allEntries
    .filter((entry) => {
      if (filters.progressDate && entry.progressDate !== filters.progressDate) return false
      if (filters.from && entry.progressDate < filters.from) return false
      if (filters.to && entry.progressDate > filters.to) return false
      if (filters.courseName && entry.courseName !== filters.courseName) return false
      if (filters.batchId && entry.batchId !== filters.batchId) return false
      if (filters.sourceStudentKey && entry.sourceStudentKey !== filters.sourceStudentKey) return false
      if (filters.sourceEnrollmentKey && entry.sourceEnrollmentKey !== filters.sourceEnrollmentKey) return false
      return true
    })
    .sort((left, right) => (
      String(right.progressDate || '').localeCompare(String(left.progressDate || ''))
      || String(right.updatedAt || right.createdAt || '').localeCompare(String(left.updatedAt || left.createdAt || ''))
      || String(left.studentNameSnapshot || '').localeCompare(String(right.studentNameSnapshot || ''))
    ))

  return {
    entries,
    scope: {
      role: user.role,
      mode: 'shared',
    },
  }
}

async function handlePost(getFirestore, getSourceBatch, user, payload, serverTimestamp, now) {
  const source = await getSourceBatch(payload)
  const { entries, allowUpdate } = prepareProgressEntries(payload, source, user)
  const firestore = getFirestore()
  const collection = firestore.collection('student_progress_entries')
  const nowIso = now().toISOString()

  let created = 0
  let updated = 0
  const skipped = []
  const saved = []

  for (const entry of entries) {
    const ref = collection.doc(entry.progressEntryId)
    const outcome = await firestore.runTransaction(async (transaction) => {
      const existingSnap = await transaction.get(ref)
      const timestamp = serverTimestamp()

      if (!existingSnap?.exists) {
        const record = {
          ...entry,
          createdAt: timestamp,
          updatedAt: timestamp,
        }
        transaction.create(ref, record)
        return {
          operation: 'create',
          entry: { ...record, createdAt: nowIso, updatedAt: nowIso },
        }
      }

      const existing = projectProgressEntry(existingSnap)
      if (user.role === 'instructor' && existing.createdBy !== user.uid) {
        return {
          operation: 'skip',
          reason: 'Entry for this date belongs to another instructor.',
          studentName: entry.studentNameSnapshot,
          progressEntryId: entry.progressEntryId,
        }
      }
      if (!allowUpdate) {
        return {
          operation: 'skip',
          reason: 'A progress entry already exists for this student and date. Edit the existing entry instead.',
          studentName: entry.studentNameSnapshot,
          progressEntryId: entry.progressEntryId,
        }
      }

      const updatedFields = {
        ...entry,
        createdBy: existing.createdBy,
        updatedBy: user.uid,
        updatedAt: timestamp,
      }
      transaction.update(ref, updatedFields)
      return {
        operation: 'update',
        entry: { ...existing, ...updatedFields, updatedAt: nowIso },
      }
    })

    if (outcome.operation === 'create') {
      created += 1
      saved.push(outcome.entry)
    } else if (outcome.operation === 'update') {
      updated += 1
      saved.push(outcome.entry)
    } else {
      skipped.push({
        progressEntryId: outcome.progressEntryId,
        studentName: outcome.studentName,
        reason: outcome.reason,
      })
    }
  }

  // For single-student create without allowUpdate, return 409 Conflict directly if duplicate.
  if (entries.length === 1 && created === 0 && updated === 0 && skipped.length === 1) {
    throw new HttpError(409, skipped[0].reason)
  }

  return { created, updated, skipped, entries: saved }
}

async function handlePatch(getFirestore, getSourceBatch, user, payload, serverTimestamp, now) {
  const progressEntryId = typeof payload.progressEntryId === 'string' ? payload.progressEntryId.trim() : ''
  if (!progressEntryId) {
    throw new HttpError(400, 'Progress entry ID is required.')
  }

  const firestore = getFirestore()
  const ref = firestore.collection('student_progress_entries').doc(progressEntryId)
  const existingSnap = await ref.get()
  if (!existingSnap?.exists) {
    throw new HttpError(404, 'Progress entry not found.')
  }
  const existing = projectProgressEntry(existingSnap)
  if (user.role === 'instructor' && existing.createdBy !== user.uid) {
    throw new HttpError(403, 'You do not have permission to edit this progress entry.')
  }

  const source = await getSourceBatch({
    sourceCourseKey: existing.sourceCourseKey,
    courseName: existing.courseName,
    timeslot: existing.timeslot,
  })
  const prepared = prepareSingleProgressEntry(
    {
      ...payload,
      sourceStudentKey: existing.sourceStudentKey,
      sourceEnrollmentKey: existing.sourceEnrollmentKey,
    },
    {
      progressDate: existing.progressDate,
      sourceCourseKey: existing.sourceCourseKey,
      courseName: existing.courseName,
      timeslot: existing.timeslot,
      batchId: existing.batchId,
    },
    source,
    user,
  )

  const nowIso = now().toISOString()
  const updatedRecord = {
    ...prepared,
    createdBy: existing.createdBy,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  }
  await ref.update(updatedRecord)
  return {
    entry: {
      ...existing,
      ...updatedRecord,
      updatedAt: nowIso,
    },
  }
}

async function handleDelete(getFirestore, user, queryStringParameters = {}) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (key !== 'progressEntryId') {
      throw new HttpError(400, `Unsupported query parameter: ${key}.`)
    }
  }
  const progressEntryId = typeof params.progressEntryId === 'string' ? params.progressEntryId.trim() : ''
  if (!progressEntryId) {
    throw new HttpError(400, 'Progress entry ID is required.')
  }

  const firestore = getFirestore()
  const ref = firestore.collection('student_progress_entries').doc(progressEntryId)
  const existingSnap = await ref.get()
  if (!existingSnap?.exists) {
    throw new HttpError(404, 'Progress entry not found.')
  }
  const existing = projectProgressEntry(existingSnap)
  if (user.role === 'instructor' && existing.createdBy !== user.uid) {
    throw new HttpError(403, 'You do not have permission to delete this progress entry.')
  }

  await ref.delete()
  return { deleted: true, progressEntryId }
}

export function createStudentProgressHandler({
  authorize,
  getFirestore,
  getSourceBatch,
  serverTimestamp,
  now = () => new Date(),
  logger = console,
}) {
  return async function handler(event) {
    if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(event.httpMethod)) {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET, POST, PATCH, DELETE' })
    }

    const tokenMatch = getAuthorizationHeader(event.headers).match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      const user = await authorize(tokenMatch[1])
      if (event.httpMethod === 'GET') {
        const filters = parseGetFilters(event.queryStringParameters)
        return response(200, await handleGet(getFirestore, user, filters))
      }

      if (event.httpMethod === 'DELETE') {
        const result = await handleDelete(getFirestore, user, event.queryStringParameters)
        return response(200, result)
      }

      if (Object.keys(event.queryStringParameters || {}).length > 0) {
        throw new HttpError(400, 'Query parameters are not supported for write requests.')
      }
      const payload = parseRequestBody(event)

      if (event.httpMethod === 'POST') {
        const result = await handlePost(getFirestore, getSourceBatch, user, payload, serverTimestamp, now)
        return response(201, result)
      }

      const result = await handlePatch(getFirestore, getSourceBatch, user, payload, serverTimestamp, now)
      return response(200, result)
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Student progress request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to save or load student progress data. Please retry.' })
    }
  }
}
