import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchWhatsAppDashboard(filters = {}) {
  const result = await fetchPulseFunction(
    'whatsapp-delivery',
    auth?.currentUser,
    'WhatsApp delivery dashboard',
    fetch,
    { query: filters },
  )
  if (!Array.isArray(result.rows) || !result.summary || !result.filterOptions) {
    throw new Error('The WhatsApp delivery service returned an invalid response.')
  }
  return result
}

export async function runWhatsAppDeliveryAction(payload) {
  return fetchPulseFunction(
    'whatsapp-delivery',
    auth?.currentUser,
    'WhatsApp delivery action',
    fetch,
    { method: 'POST', body: payload },
  )
}

export async function fetchPublicParentReport(token, request = fetch) {
  const params = new URLSearchParams({ token: String(token || '') })
  const response = await request(`/.netlify/functions/public-report?${params.toString()}`, {
    method: 'GET',
    credentials: 'omit',
  })
  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('Unable to read the report response. Please retry.')
  }
  if (!response.ok) {
    const error = new Error(result?.error || 'This report link is invalid or expired.')
    error.statusCode = response.status
    throw error
  }
  if (!result?.report) {
    throw new Error('Unable to load report details.')
  }
  return result.report
}
