const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

export class HttpError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

function response(statusCode, body) {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  }
}

function getAuthorizationHeader(headers = {}) {
  const header = Object.entries(headers).find(([name]) => name.toLowerCase() === 'authorization')?.[1]
  return typeof header === 'string' ? header : ''
}

export function createReadOnlyPortalHandler({
  authorize,
  readData,
  errorLogMessage,
  serviceErrorMessage,
  logger = console,
}) {
  return async function handler(event) {
    if (event.httpMethod !== 'GET') {
      return {
        ...response(405, { error: 'Method not allowed.' }),
        headers: { ...JSON_HEADERS, allow: 'GET' },
      }
    }

    if (Object.keys(event.queryStringParameters || {}).length > 0) {
      return response(400, { error: 'Query parameters are not supported.' })
    }

    const authorization = getAuthorizationHeader(event.headers)
    const tokenMatch = authorization.match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      const user = await authorize(tokenMatch[1])
      return response(200, await readData(user))
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }

      const code = typeof error?.code === 'string' ? error.code : 'unknown'
      logger.error(errorLogMessage, { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: serviceErrorMessage })
    }
  }
}

export function createStudentsHandler({ authorize, readStudents, logger = console }) {
  return createReadOnlyPortalHandler({
    authorize,
    readData: readStudents,
    errorLogMessage: 'Student directory request failed.',
    serviceErrorMessage: 'Unable to load student data. Please retry.',
    logger,
  })
}

export function createCoursesBatchesHandler({ authorize, readCoursesBatches, logger = console }) {
  return createReadOnlyPortalHandler({
    authorize,
    readData: readCoursesBatches,
    errorLogMessage: 'Course and batch request failed.',
    serviceErrorMessage: 'Unable to load course and batch data. Please retry.',
    logger,
  })
}
