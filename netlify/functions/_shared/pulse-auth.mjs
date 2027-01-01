import { HttpError } from './students-handler.mjs'

const AUTHORIZED_ROLES = new Set(['admin', 'instructor'])

export function createPulseAuthorizer({ verifyIdToken, getProfile }) {
  return async function authorizePulseUser(idToken) {
    let decodedToken
    try {
      decodedToken = await verifyIdToken(idToken)
    } catch {
      throw new HttpError(401, 'The Pulse sign-in is invalid or expired.')
    }

    if (!decodedToken?.uid) {
      throw new HttpError(401, 'The Pulse sign-in is invalid or expired.')
    }

    const profile = await getProfile(decodedToken.uid)
    if (!profile || profile.isActive !== true || !AUTHORIZED_ROLES.has(profile.role)) {
      throw new HttpError(403, 'An active authorized Pulse profile is required.')
    }
  }
}
