export const DEFAULT_PORTAL_STAFF_NODES = Object.freeze([
  'users',
  'staff',
  'teachers',
  'instructors',
])

const NODE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function scalarText(value, maxLength = 254) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const trimmed = String(value).trim()
  if (!trimmed) return null
  return trimmed.slice(0, maxLength)
}

export function parsePortalStaffNodes(envValue) {
  if (typeof envValue !== 'string' || !envValue.trim()) {
    return [...DEFAULT_PORTAL_STAFF_NODES]
  }
  const nodes = envValue
    .split(',')
    .map((item) => item.trim())
    .filter((item) => NODE_NAME_PATTERN.test(item))
  const unique = [...new Set(nodes)]
  return unique.length > 0 ? unique : [...DEFAULT_PORTAL_STAFF_NODES]
}

export function normalizeSuggestedRole(rawRole) {
  const normalized = typeof rawRole === 'string' ? rawRole.trim().toLowerCase() : ''
  if (normalized === 'admin' || normalized === 'administrator' || normalized === 'superadmin') {
    return 'admin'
  }
  return 'instructor'
}

function extractName(record) {
  return scalarText(
    record.name
    ?? record.fullName
    ?? record.full_name
    ?? record.displayName
    ?? record.display_name
    ?? record.teacher_name
    ?? record.staff_name,
    120,
  )
}

function extractEmail(record) {
  const raw = scalarText(record.email ?? record.work_email ?? record.emailAddress, 254)
  return raw ? raw.toLowerCase() : null
}

function extractRole(record) {
  return scalarText(record.role ?? record.designation ?? record.type ?? record.position, 64)
}

function extractStatus(record) {
  if (typeof record.isActive === 'boolean') return record.isActive ? 'active' : 'inactive'
  if (typeof record.active === 'boolean') return record.active ? 'active' : 'inactive'
  return scalarText(record.status, 32)
}

/**
 * Projects an allowlisted, non-sensitive staff/user directory from one or more
 * source-portal RTDB nodes. Never exposes passwords, tokens, phone numbers,
 * CNICs, salaries, or other personal/financial fields.
 */
export function projectPortalStaff(nodesMap = {}, existingPulseUsers = []) {
  const pulseUids = new Set(
    existingPulseUsers
      .map((user) => (typeof user?.sourcePortalUid === 'string' ? user.sourcePortalUid.trim() : null))
      .filter(Boolean),
  )
  const pulseEmails = new Set(
    existingPulseUsers
      .map((user) => (typeof user?.email === 'string' ? user.email.trim().toLowerCase() : null))
      .filter(Boolean),
  )

  const seenByUid = new Map()
  const seenEmails = new Set()
  const warnings = []
  const staff = []

  for (const [nodeName, nodeValue] of Object.entries(nodesMap || {})) {
    if (nodeValue === null || nodeValue === undefined) continue
    if (!isRecord(nodeValue)) {
      warnings.push(`Source node "${nodeName}" is not an object and was skipped.`)
      continue
    }

    for (const [rawKey, record] of Object.entries(nodeValue)) {
      if (!isRecord(record)) continue
      const sourcePortalUid = scalarText(record.uid ?? rawKey, 128)
      if (!sourcePortalUid) continue

      const name = extractName(record)
      const email = extractEmail(record)
      const sourceRole = extractRole(record)
      const status = extractStatus(record)

      // Skip entries that have neither a name nor an email (likely non-user metadata).
      if (!name && !email) continue

      // Deduplicate by sourcePortalUid, or by email when both are present.
      if (seenByUid.has(sourcePortalUid)) continue
      if (email && seenEmails.has(email)) continue

      const alreadyProvisioned = pulseUids.has(sourcePortalUid)
        || (email !== null && pulseEmails.has(email))

      const entry = {
        sourcePortalUid,
        sourceNode: nodeName,
        name,
        email,
        sourceRole,
        suggestedRole: normalizeSuggestedRole(sourceRole),
        status,
        alreadyProvisioned,
      }
      seenByUid.set(sourcePortalUid, entry)
      if (email) seenEmails.add(email)
      staff.push(entry)
    }
  }

  staff.sort((left, right) => (
    Number(left.alreadyProvisioned) - Number(right.alreadyProvisioned)
    || String(left.name || left.email || '').localeCompare(String(right.name || right.email || ''))
  ))

  return { staff, warnings }
}

export async function readPortalStaff(database, envNodesValue, existingPulseUsers = []) {
  const nodes = parsePortalStaffNodes(envNodesValue)
  const nodesMap = {}
  const warnings = []

  await Promise.all(nodes.map(async (nodeName) => {
    try {
      const snapshot = await database.ref(nodeName).once('value')
      nodesMap[nodeName] = snapshot.val()
    } catch (error) {
      const code = typeof error?.code === 'string' ? error.code : 'unknown'
      warnings.push(`Unable to read source node "${nodeName}" (${code}).`)
    }
  }))

  const projected = projectPortalStaff(nodesMap, existingPulseUsers)
  return {
    staff: projected.staff,
    nodesChecked: nodes,
    warnings: [...warnings, ...projected.warnings],
  }
}
