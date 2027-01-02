import { authorizePulseUser, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { readPortalStudents } from '../functions-shared/student-data.mjs'
import { createStudentsHandler } from '../functions-shared/students-handler.mjs'

export const handler = createStudentsHandler({
  authorize: authorizePulseUser,
  readStudents: () => readPortalStudents(getReadOnlyPortalDatabase()),
})
