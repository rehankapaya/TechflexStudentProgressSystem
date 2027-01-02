import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchStudents() {
  const result = await fetchPulseFunction('students', auth?.currentUser, 'student data')

  if (!Array.isArray(result.students)
    || !Array.isArray(result.statusWarnings)
    || !Array.isArray(result.dataWarnings)) {
    throw new Error('The student service returned an invalid response.')
  }

  return result
}
