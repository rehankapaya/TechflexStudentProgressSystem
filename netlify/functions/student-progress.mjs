import { FieldValue } from 'firebase-admin/firestore'
import { readPortalCoursesAndBatches } from '../functions-shared/catalog-data.mjs'
import { authorizePulseUser, getPulseFirestore, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { createStudentProgressHandler } from '../functions-shared/student-progress-handler.mjs'
import { HttpError } from '../functions-shared/students-handler.mjs'

async function getSourceBatch(payload) {
  const catalog = await readPortalCoursesAndBatches(getReadOnlyPortalDatabase())
  const course = catalog.courses.find((candidate) => (
    candidate.sourceCourseKey === payload?.sourceCourseKey
    && candidate.name === payload?.courseName
  ))
  if (!course) throw new HttpError(409, 'The selected source course is no longer available. Refresh and retry.')
  if (course.enrollmentCount === null) {
    throw new HttpError(409, 'The selected course name is ambiguous in the source catalog. Contact an administrator.')
  }

  const batch = catalog.batches.find((candidate) => (
    candidate.courseName === course.name && candidate.timeslot === payload?.timeslot
  ))
  if (!batch) throw new HttpError(409, 'The selected source batch is no longer available. Refresh and retry.')
  return { course, batch }
}

export const handler = createStudentProgressHandler({
  authorize: authorizePulseUser,
  getFirestore: getPulseFirestore,
  getSourceBatch,
  serverTimestamp: FieldValue.serverTimestamp,
})
