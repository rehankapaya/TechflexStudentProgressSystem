import { createAnalyticsHandler } from '../functions-shared/analytics-handler.mjs'
import { projectCoursesAndBatches } from '../functions-shared/catalog-data.mjs'
import { authorizePulseUser, getPulseFirestore, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { projectStudents } from '../functions-shared/student-data.mjs'

async function readCatalogWithStudents() {
  const database = getReadOnlyPortalDatabase()
  const [coursesSnap, studentsSnap] = await Promise.all([
    database.ref('courses').once('value'),
    database.ref('students').once('value'),
  ])
  const coursesVal = coursesSnap.val()
  const studentsVal = studentsSnap.val()
  const { courses, batches, statusWarnings, dataWarnings } = projectCoursesAndBatches(coursesVal, studentsVal)
  const { students } = projectStudents(studentsVal)
  return { courses, batches, students, statusWarnings, dataWarnings }
}

export const handler = createAnalyticsHandler({
  authorize: authorizePulseUser,
  getFirestore: getPulseFirestore,
  readCatalog: readCatalogWithStudents,
})
