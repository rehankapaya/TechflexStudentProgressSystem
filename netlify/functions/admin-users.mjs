import { FieldValue } from 'firebase-admin/firestore'
import { createAdminUsersHandler } from '../functions-shared/admin-users-handler.mjs'
import {
  authorizePulseUser,
  getPulseAuth,
  getPulseFirestore,
  getReadOnlyPortalDatabase,
} from '../functions-shared/portal-access.mjs'
import { readPortalStaff } from '../functions-shared/portal-staff-data.mjs'

export const handler = createAdminUsersHandler({
  authorize: authorizePulseUser,
  getAuth: getPulseAuth,
  getFirestore: getPulseFirestore,
  readPortalStaff: (existingPulseUsers) => readPortalStaff(
    getReadOnlyPortalDatabase(),
    process.env.PORTAL_STAFF_NODES,
    existingPulseUsers,
  ),
  serverTimestamp: FieldValue.serverTimestamp,
})
