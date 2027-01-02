import {
  hashSecureLinkToken,
  isValidSecureTokenFormat,
  projectPublicParentReport,
  timingSafeHashEquals,
} from './whatsapp-utils.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
}
const DEFAULT_RATE_LIMIT_MAX = 60
const DEFAULT_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000

function response(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, ...extraHeaders },
    body: JSON.stringify(body),
  }
}

function getClientIp(headers = {}) {
  const nfIp = Object.entries(headers).find(([name]) => name.toLowerCase() === 'x-nf-client-connection-ip')?.[1]
  if (typeof nfIp === 'string' && nfIp.trim()) return nfIp.trim()
  const forwarded = Object.entries(headers).find(([name]) => name.toLowerCase() === 'x-forwarded-for')?.[1]
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim()
  }
  return 'unknown'
}

export function createRateLimiter({
  maxRequests = DEFAULT_RATE_LIMIT_MAX,
  windowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
} = {}) {
  const buckets = new Map()
  return function checkRateLimit(key, nowMs = Date.now()) {
    const existing = buckets.get(key)
    if (!existing || nowMs >= existing.resetAt) {
      buckets.set(key, { count: 1, resetAt: nowMs + windowMs })
      // Prune stale entries occasionally so memory stays bounded.
      if (buckets.size > 1000) {
        for (const [entryKey, entry] of buckets.entries()) {
          if (nowMs >= entry.resetAt) buckets.delete(entryKey)
        }
      }
      return { allowed: true, retryAfterSeconds: 0 }
    }
    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      }
    }
    existing.count += 1
    return { allowed: true, retryAfterSeconds: 0 }
  }
}

export function createPublicReportHandler({
  getFirestore,
  now = () => new Date(),
  rateLimiter = createRateLimiter(),
  logger = console,
}) {
  return async function handler(event) {
    if (event.httpMethod !== 'GET') {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET' })
    }

    const params = event.queryStringParameters || {}
    const paramKeys = Object.keys(params)
    if (paramKeys.length !== 1 || paramKeys[0] !== 'token') {
      return response(400, { error: 'A valid report access token is required.' })
    }

    const rate = rateLimiter(getClientIp(event.headers), now().getTime())
    if (!rate.allowed) {
      return response(
        429,
        { error: 'Too many requests. Please wait a few minutes before retrying.' },
        { 'retry-after': String(rate.retryAfterSeconds) },
      )
    }

    const rawToken = typeof params.token === 'string' ? params.token.trim() : ''
    if (!isValidSecureTokenFormat(rawToken)) {
      return response(404, { error: 'This report link is invalid or unavailable.' })
    }

    try {
      const tokenHash = hashSecureLinkToken(rawToken)
      const firestore = getFirestore()
      const linkSnapshot = await firestore.collection('secure_report_links')
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get()

      if (linkSnapshot.empty) {
        return response(404, { error: 'This report link is invalid or unavailable.' })
      }

      const linkDoc = linkSnapshot.docs[0]
      const link = linkDoc.data()
      if (!timingSafeHashEquals(tokenHash, link.tokenHash)) {
        return response(404, { error: 'This report link is invalid or unavailable.' })
      }

      if (link.revoked === true) {
        return response(410, { error: 'This report link has been revoked by TechFlex Institute.' })
      }

      const expiresAtIso = typeof link.expiresAt === 'string'
        ? link.expiresAt
        : (link.expiresAt && typeof link.expiresAt.toDate === 'function' ? link.expiresAt.toDate().toISOString() : null)
      if (!expiresAtIso || Date.parse(expiresAtIso) <= now().getTime()) {
        return response(410, { error: 'This report link has expired. Please contact TechFlex Institute for a new link.' })
      }

      const reportSnapshot = await firestore.collection('weekly_parent_reports').doc(link.reportId).get()
      if (!reportSnapshot?.exists) {
        return response(404, { error: 'This report is no longer available.' })
      }

      const report = reportSnapshot.data()
      if (!['approved', 'sent'].includes(report.status)) {
        return response(410, { error: 'This report is not currently available for viewing.' })
      }

      return response(200, {
        report: projectPublicParentReport(report, expiresAtIso),
      })
    } catch (error) {
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('Public parent report request failed.', { code })
      return response(500, { error: 'Unable to load this report right now. Please try again shortly.' })
    }
  }
}
