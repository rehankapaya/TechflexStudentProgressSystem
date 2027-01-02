/**
 * Loads non-sensitive display names (`uid -> name`) for attribution badges
 * ("Logged by", "Confirmed by"). Never exposes emails, phones, or credentials.
 */
export async function loadUserDisplayNames(firestore) {
  const names = new Map()
  try {
    const collection = firestore?.collection?.('users')
    if (!collection || typeof collection.get !== 'function') return names
    const snapshot = await collection.get()
    for (const doc of snapshot?.docs || []) {
      const data = typeof doc?.data === 'function' ? (doc.data() || {}) : {}
      const rawName = typeof data.name === 'string' && data.name.trim()
        ? data.name.trim()
        : (typeof data.displayName === 'string' && data.displayName.trim() ? data.displayName.trim() : '')
      if (rawName) {
        names.set(doc.id, rawName)
      }
    }
  } catch {
    // Non-fatal fallback: callers display generic role label if lookup is unavailable.
  }
  return names
}

export function resolveDisplayName(names, uid, fallback = 'Instructor') {
  if (!uid || typeof uid !== 'string') return ''
  return names?.get?.(uid) || fallback
}
