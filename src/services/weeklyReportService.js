import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchWeeklyReports(filters = {}) {
  const result = await fetchPulseFunction(
    'weekly-reports',
    auth?.currentUser,
    'weekly parent reports',
    fetch,
    { query: filters },
  )
  if (!Array.isArray(result.reports) || !result.filterOptions) {
    throw new Error('The weekly reports service returned an invalid response.')
  }
  return result
}

export async function fetchWeeklyReportById(reportId) {
  if (!reportId) {
    throw new Error('A report ID is required.')
  }
  const result = await fetchPulseFunction(
    'weekly-reports',
    auth?.currentUser,
    'weekly parent report',
    fetch,
    { query: { reportId } },
  )
  if (!result.report) {
    throw new Error('The weekly reports service returned an invalid response.')
  }
  return result
}

export async function previewWeeklyReports(payload) {
  const result = await fetchPulseFunction(
    'weekly-reports',
    auth?.currentUser,
    'weekly parent report previews',
    fetch,
    { method: 'POST', body: { ...payload, action: 'preview' } },
  )
  if (!Array.isArray(result.previews)) {
    throw new Error('The weekly reports service returned an invalid response.')
  }
  return result
}

export async function generateWeeklyReports(payload) {
  const result = await fetchPulseFunction(
    'weekly-reports',
    auth?.currentUser,
    'weekly parent reports',
    fetch,
    { method: 'POST', body: { ...payload, action: 'generate' } },
  )
  if (typeof result.created !== 'number'
    || typeof result.updated !== 'number'
    || !Array.isArray(result.skipped)) {
    throw new Error('The weekly reports service returned an invalid response.')
  }
  return result
}

export async function updateWeeklyReport(payload) {
  const result = await fetchPulseFunction(
    'weekly-reports',
    auth?.currentUser,
    'weekly parent report',
    fetch,
    { method: 'PATCH', body: payload },
  )
  if (!result.report) {
    throw new Error('The weekly reports service returned an invalid response.')
  }
  return result
}
