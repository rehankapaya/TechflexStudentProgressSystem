import { auth } from './firebase'
import { fetchPulseFunction } from './pulseFunctionClient'

export async function fetchAdminUsers() {
  const result = await fetchPulseFunction('admin-users', auth?.currentUser, 'user accounts')
  if (!Array.isArray(result.users)) {
    throw new Error('The user management service returned an invalid response.')
  }
  return result.users
}

export async function fetchAdminUsersWithPortalStaff() {
  const result = await fetchPulseFunction(
    'admin-users',
    auth?.currentUser,
    'user accounts and source portal staff',
    fetch,
    { query: { includePortalStaff: 'true' } },
  )
  if (!Array.isArray(result.users) || !Array.isArray(result.portalStaff)) {
    throw new Error('The user management service returned an invalid response.')
  }
  return {
    users: result.users,
    portalStaff: result.portalStaff,
    portalNodesChecked: Array.isArray(result.portalNodesChecked) ? result.portalNodesChecked : [],
    portalWarnings: Array.isArray(result.portalWarnings) ? result.portalWarnings : [],
  }
}

export async function createAdminUser(payload) {
  const result = await fetchPulseFunction(
    'admin-users',
    auth?.currentUser,
    'user account',
    fetch,
    { method: 'POST', body: payload },
  )
  if (!result.user || typeof result.user.uid !== 'string') {
    throw new Error('The user management service returned an invalid response.')
  }
  return result.user
}
