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

export function createStudentsHandler({ authorize, readStudents, logger = console }) {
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
      await authorize(tokenMatch[1])
      return response(200, await readStudents())
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }

      logger.error('Student directory request failed.', error)
      return response(500, { error: 'Unable to load student data. Please retry.' })
    }
  }
}
