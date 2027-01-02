import { FieldValue } from 'firebase-admin/firestore'
import { createAdminUsersHandler } from '../functions-shared/admin-users-handler.mjs'
import { authorizePulseUser, getPulseAuth, getPulseFirestore } from '../functions-shared/portal-access.mjs'

export const handler = createAdminUsersHandler({
  authorize: authorizePulseUser,
  getAuth: getPulseAuth,
  getFirestore: getPulseFirestore,
  serverTimestamp: FieldValue.serverTimestamp,
})
