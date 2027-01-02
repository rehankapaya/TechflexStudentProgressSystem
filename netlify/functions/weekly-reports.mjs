import { FieldValue } from 'firebase-admin/firestore'
import { authorizePulseUser, getPulseFirestore, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { readPortalStudents } from '../functions-shared/student-data.mjs'
import { createWeeklyReportsHandler } from '../functions-shared/weekly-reports-handler.mjs'

export const handler = createWeeklyReportsHandler({
  authorize: authorizePulseUser,
  getFirestore: getPulseFirestore,
  readStudents: () => readPortalStudents(getReadOnlyPortalDatabase()),
  serverTimestamp: FieldValue.serverTimestamp,
})
