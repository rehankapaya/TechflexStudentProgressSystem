import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchDashboardAnalytics(filters = {}) {
  const result = await fetchPulseFunction(
    'analytics',
    auth?.currentUser,
    'dashboard analytics',
    fetch,
    { query: filters },
  )
  if (!result.overview || !result.assessmentAnalytics || !result.whatsAppAnalytics) {
    throw new Error('The analytics service returned an invalid response.')
  }
  return result
}
