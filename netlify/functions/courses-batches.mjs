import { authorizePulseUser, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { readPortalCoursesAndBatches } from '../functions-shared/catalog-data.mjs'
import { createCoursesBatchesHandler } from '../functions-shared/students-handler.mjs'

export const handler = createCoursesBatchesHandler({
  authorize: authorizePulseUser,
  readCoursesBatches: () => readPortalCoursesAndBatches(getReadOnlyPortalDatabase()),
})
