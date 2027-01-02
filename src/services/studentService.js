import { auth, isFirebaseConfigured } from './firebase'

export async function fetchStudents() {
  if (!isFirebaseConfigured || !auth?.currentUser) {
    throw new Error('Sign in to TechFlex Pulse before loading students.')
  }

  const idToken = await auth.currentUser.getIdToken(true)
  const response = await fetch('/.netlify/functions/students', {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
    credentials: 'same-origin',
  })

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The student service returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(result.error || 'Unable to load student data. Please retry.')
  }

  if (!Array.isArray(result.students)
    || !Array.isArray(result.statusWarnings)
    || !Array.isArray(result.dataWarnings)) {
    throw new Error('The student service returned an invalid response.')
  }

  return result
}
