import { HttpError } from './students-handler.mjs'

const AUTHORIZED_ROLES = new Set(['admin', 'instructor'])
const TOKEN_REJECTION_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
])

export function createPulseAuthorizer({ getAuthClient, getProfile, logger = console }) {
  return async function authorizePulseUser(idToken) {
    const authClient = await getAuthClient()
    let decodedToken
    try {
      decodedToken = await authClient.verifyIdToken(idToken)
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : 'unknown'
      if (TOKEN_REJECTION_CODES.has(code)) {
        logger.warn('Pulse Firebase ID token was rejected.', { code })
        throw new HttpError(401, 'The Pulse sign-in is invalid or expired.')
      }

      logger.error('Pulse Firebase token verification service failed.', { code })
      throw new HttpError(503, 'Pulse authentication is temporarily unavailable. Contact an administrator.')
    }

    if (!decodedToken?.uid) {
      throw new HttpError(401, 'The Pulse sign-in is invalid or expired.')
    }

    const profile = await getProfile(decodedToken.uid)
    if (!profile || profile.isActive !== true || !AUTHORIZED_ROLES.has(profile.role)) {
      throw new HttpError(403, 'An active authorized Pulse profile is required.')
    }

    return { uid: decodedToken.uid, role: profile.role }
  }
}
