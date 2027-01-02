import { authorizePulseUser, getPulseFirestore, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { createReportsHandler } from '../functions-shared/reports-handler.mjs'
import { readPortalStudents } from '../functions-shared/student-data.mjs'

export const handler = createReportsHandler({
  authorize: authorizePulseUser,
  getFirestore: getPulseFirestore,
  readStudents: () => readPortalStudents(getReadOnlyPortalDatabase()),
})
