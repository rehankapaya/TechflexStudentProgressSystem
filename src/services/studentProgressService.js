import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchStudentProgressEntries(filters = {}) {
  const result = await fetchPulseFunction(
    'student-progress',
    auth?.currentUser,
    'student progress entries',
    fetch,
    { query: filters },
  )
  if (!Array.isArray(result.entries)) {
    throw new Error('The student progress service returned an invalid response.')
  }
  return result
}

export async function saveStudentProgressEntries(payload) {
  return fetchPulseFunction(
    'student-progress',
    auth?.currentUser,
    'student progress entries',
    fetch,
    { method: 'POST', body: payload },
  )
}

export async function updateStudentProgressEntry(payload) {
  const result = await fetchPulseFunction(
    'student-progress',
    auth?.currentUser,
    'student progress entry',
    fetch,
    { method: 'PATCH', body: payload },
  )
  if (!result.entry) {
    throw new Error('The student progress service returned an invalid response.')
  }
  return result.entry
}

export async function deleteStudentProgressEntry(progressEntryId) {
  return fetchPulseFunction(
    'student-progress',
    auth?.currentUser,
    'student progress entry',
    fetch,
    { method: 'DELETE', query: { progressEntryId } },
  )
}
