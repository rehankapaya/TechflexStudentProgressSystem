import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchAssessmentDashboard() {
  const result = await fetchPulseFunction('assessments', auth?.currentUser, 'assessment data')
  if (!Array.isArray(result.assessments) || !Array.isArray(result.results)) {
    throw new Error('The assessment service returned an invalid response.')
  }
  return result
}

export async function saveAssessment(payload) {
  const result = await fetchPulseFunction(
    'assessments',
    auth?.currentUser,
    'assessment data',
    fetch,
    { method: 'POST', body: payload },
  )
  if (typeof result.assessmentId !== 'string' || typeof result.resultCount !== 'number') {
    throw new Error('The assessment service returned an invalid response.')
  }
  return result
}