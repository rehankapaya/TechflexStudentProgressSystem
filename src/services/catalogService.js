import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchCoursesAndBatches() {
  const result = await fetchPulseFunction(
    'courses-batches',
    auth?.currentUser,
    'course and batch data',
  )

  if (!Array.isArray(result.courses)
    || !Array.isArray(result.batches)
    || !Array.isArray(result.statusWarnings)
    || !Array.isArray(result.dataWarnings)) {
    throw new Error('The course and batch service returned an invalid response.')
  }

  return result
}
