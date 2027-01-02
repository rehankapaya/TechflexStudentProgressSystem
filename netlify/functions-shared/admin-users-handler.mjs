import { HttpError } from './students-handler.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const MAX_REQUEST_BYTES = 32 * 1024
const ALLOWED_ROLES = new Set(['admin', 'instructor'])
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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

export function validateCreateUserPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'User details are required.')
  }

  const name = typeof payload.name === 'string' ? payload.name.trim() : ''
  if (!name || name.length > 120) {
    throw new HttpError(400, 'Full name is required and must be at most 120 characters.')
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new HttpError(400, 'Enter a valid email address.')
  }

  const password = typeof payload.password === 'string' ? payload.password : ''
  if (password.length < 8 || password.length > 128) {
    throw new HttpError(400, 'Password must be between 8 and 128 characters.')
  }

  const role = typeof payload.role === 'string' ? payload.role.trim().toLowerCase() : ''
  if (!ALLOWED_ROLES.has(role)) {
    throw new HttpError(400, 'Role must be either "admin" or "instructor".')
  }

  const isActive = payload.isActive === undefined ? true : payload.isActive
  if (typeof isActive !== 'boolean') {
    throw new HttpError(400, 'Active status must be a boolean.')
  }

  let sourcePortalUid = null
  if (payload.sourcePortalUid !== undefined && payload.sourcePortalUid !== null && payload.sourcePortalUid !== '') {
    if (typeof payload.sourcePortalUid !== 'string' || payload.sourcePortalUid.trim().length > 128) {
      throw new HttpError(400, 'Source portal UID must be at most 128 characters.')
    }
    sourcePortalUid = payload.sourcePortalUid.trim()
  }

  return { name, email, password, role, isActive, sourcePortalUid }
}

function projectUserProfile(snapshot) {
  const value = snapshot.data()
  return {
    uid: snapshot.id,
    name: typeof value.name === 'string' ? value.name : '—',
    email: typeof value.email === 'string' ? value.email : '—',
    role: ALLOWED_ROLES.has(value.role) ? value.role : 'unknown',
    isActive: value.isActive === true,
    sourcePortalUid: typeof value.sourcePortalUid === 'string' ? value.sourcePortalUid : null,
    createdBy: typeof value.createdBy === 'string' ? value.createdBy : null,
    createdAt: timestampToIso(value.createdAt),
  }
}

function requireAdmin(user) {
  if (!user || user.role !== 'admin') {
    throw new HttpError(403, 'Only administrators can manage Pulse user accounts.')
  }
}

export function createAdminUsersHandler({
  authorize,
  getAuth,
  getFirestore,
  readPortalStaff,
  serverTimestamp,
  now = () => new Date(),
  logger = console,
}) {
  return async function handler(event) {
    if (!['GET', 'POST'].includes(event.httpMethod)) {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET, POST' })
    }

    const queryParams = event.queryStringParameters || {}
    const queryKeys = Object.keys(queryParams)
    const isPortalStaffGet = event.httpMethod === 'GET'
      && queryKeys.length === 1
      && queryKeys[0] === 'includePortalStaff'
      && queryParams.includePortalStaff === 'true'
    if (queryKeys.length > 0 && !isPortalStaffGet) {
      return response(400, { error: 'Unsupported query parameter.' })
    }

    const tokenMatch = getAuthorizationHeader(event.headers).match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      const caller = await authorize(tokenMatch[1])
      requireAdmin(caller)

      const firestore = getFirestore()

      if (event.httpMethod === 'GET') {
        const snapshot = await firestore.collection('users').get()
        const users = snapshot.docs
          .map(projectUserProfile)
          .sort((left, right) => (
            String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
            || String(left.name || '').localeCompare(String(right.name || ''))
          ))

        if (!isPortalStaffGet) {
          return response(200, { users })
        }

        let portalStaff = []
        let portalNodesChecked = []
        let portalWarnings = []
        if (typeof readPortalStaff === 'function') {
          try {
            const portalResult = await readPortalStaff(users)
            portalStaff = Array.isArray(portalResult?.staff) ? portalResult.staff : []
            portalNodesChecked = Array.isArray(portalResult?.nodesChecked) ? portalResult.nodesChecked : []
            portalWarnings = Array.isArray(portalResult?.warnings) ? portalResult.warnings : []
          } catch (portalError) {
            const code = typeof portalError?.code === 'string' ? portalError.code : 'unknown'
            logger.error('Source portal staff read failed.', { code })
            portalWarnings = ['Unable to fetch staff/users from the source portal right now. You can still enter user details manually.']
          }
        }

        return response(200, {
          users,
          portalStaff,
          portalNodesChecked,
          portalWarnings,
        })
      }

      const input = validateCreateUserPayload(parseRequestBody(event))
      const auth = getAuth()

      let createdAuthUser
      try {
        createdAuthUser = await auth.createUser({
          email: input.email,
          password: input.password,
          displayName: input.name,
          disabled: !input.isActive,
        })
      } catch (error) {
        const code = typeof error?.code === 'string' ? error.code : 'unknown'
        if (code === 'auth/email-already-exists') {
          throw new HttpError(409, 'An account with this email address already exists.')
        }
        if (code === 'auth/invalid-email') {
          throw new HttpError(400, 'Enter a valid email address.')
        }
        if (code === 'auth/invalid-password') {
          throw new HttpError(400, 'Password does not meet Firebase security requirements.')
        }
        if (code === 'auth/insufficient-permission' || code.startsWith('auth/')) {
          logger.error('Firebase Auth user creation failed.', { code })
          throw new HttpError(503, 'Unable to create Firebase Auth account. Check service-account permissions.')
        }
        throw error
      }

      const profileData = {
        name: input.name,
        email: input.email,
        role: input.role,
        isActive: input.isActive,
        createdBy: caller.uid,
        createdAt: serverTimestamp(),
      }
      if (input.sourcePortalUid) {
        profileData.sourcePortalUid = input.sourcePortalUid
      }

      try {
        await firestore.collection('users').doc(createdAuthUser.uid).set(profileData)
      } catch (error) {
        // Roll back the Auth account so we don't leave an orphan without a Firestore profile.
        try {
          await auth.deleteUser(createdAuthUser.uid)
        } catch (rollbackError) {
          logger.error('Failed to roll back Auth user after Firestore write error.', {
            code: typeof rollbackError?.code === 'string' ? rollbackError.code : 'unknown',
          })
        }
        throw error
      }

      return response(201, {
        user: {
          uid: createdAuthUser.uid,
          name: input.name,
          email: input.email,
          role: input.role,
          isActive: input.isActive,
          sourcePortalUid: input.sourcePortalUid,
          createdBy: caller.uid,
          createdAt: now().toISOString(),
        },
      })
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Admin user management request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to process user management request. Please retry.' })
    }
  }
}
