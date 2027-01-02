import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { DEFAULT_LINK_EXPIRY_DAYS, MAX_LINK_EXPIRY_DAYS, MIN_LINK_EXPIRY_DAYS } from './whatsapp-delivery-config.mjs'

const TOKEN_FORMAT_PATTERN = /^[A-Za-z0-9_-]{32,128}$/

/**
 * Normalizes and validates Pakistani mobile numbers into WhatsApp international format:
 * e.g. "0300-1234567" -> "923001234567".
 * Never blindly transforms invalid, landline, or non-mobile numbers.
 */
export function normalizePakistaniPhone(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return { valid: false, normalized: null, masked: null, error: 'Parent contact number is missing.' }
  }
  const rawString = String(rawValue).trim()
  if (!rawString) {
    return { valid: false, normalized: null, masked: null, error: 'Parent contact number is missing.' }
  }

  // Reject unexpected letters or symbols before stripping visual separators.
  if (!/^\+?[\d\s().-]+$/.test(rawString)) {
    return { valid: false, normalized: null, masked: null, error: 'Parent contact number contains invalid characters.' }
  }

  const hasPlus = rawString.startsWith('+')
  const digits = rawString.replace(/[\s().-]/g, '').replace(/^\+/, '')

  let normalized = null
  if (!hasPlus && /^03\d{9}$/.test(digits)) {
    normalized = `92${digits.slice(1)}`
  } else if (/^923\d{9}$/.test(digits)) {
    normalized = digits
  } else if (!hasPlus && /^00923\d{9}$/.test(digits)) {
    normalized = digits.slice(2)
  }

  if (!normalized || !/^923\d{9}$/.test(normalized)) {
    return {
      valid: false,
      normalized: null,
      masked: null,
      error: 'Enter a valid Pakistani mobile number (e.g. 0300-1234567 or +923001234567).',
    }
  }

  return {
    valid: true,
    normalized,
    masked: maskPhoneNumber(normalized),
    error: null,
  }
}

export function maskPhoneNumber(normalized) {
  if (typeof normalized !== 'string' || !/^923\d{9}$/.test(normalized)) {
    return null
  }
  const lastFour = normalized.slice(-4)
  return `+92 3** *** ${lastFour}`
}

export function buildWhatsAppMessage({
  studentName,
  studentId,
  courseName,
  weekStartDate,
  weekEndDate,
  secureReportUrl,
}) {
  const safeName = String(studentName || 'Student').trim()
  const safeId = String(studentId || 'N/A').trim()
  const safeCourse = String(courseName || 'Course').trim()
  const safeStart = String(weekStartDate || '').trim()
  const safeEnd = String(weekEndDate || '').trim()
  const lines = [
    'Assalam-o-Alaikum,',
    '',
    'Dear Parent,',
    '',
    'Please find the weekly academic progress report for your child.',
    '',
    `Student: ${safeName}`,
    `Student ID: ${safeId}`,
    `Course: ${safeCourse}`,
    `Reporting Period: ${safeStart} – ${safeEnd}`,
  ]

  if (typeof secureReportUrl === 'string' && secureReportUrl.trim()) {
    lines.push(
      '',
      'You can also view the complete progress report using the secure link below:',
      '',
      secureReportUrl.trim(),
    )
  }

  lines.push('', 'Regards,', 'TechFlex Institute')
  return lines.join('\n')
}

export function buildWhatsAppClickToChatUrl(normalizedPhone, message) {
  const checked = normalizePakistaniPhone(normalizedPhone)
  if (!checked.valid) {
    throw new Error(checked.error || 'Invalid Pakistani mobile number.')
  }
  if (typeof message !== 'string' || !message.trim()) {
    throw new Error('WhatsApp message text cannot be empty.')
  }
  return `https://wa.me/${checked.normalized}?text=${encodeURIComponent(message)}`
}

export function buildDeliveryId(reportId) {
  const digest = createHash('sha256').update(String(reportId), 'utf8').digest('hex').slice(0, 32)
  return `wdr_${digest}`
}

export function generateSecureLinkToken() {
  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = hashSecureLinkToken(rawToken)
  const linkId = `lnk_${randomBytes(12).toString('hex')}`
  return { linkId, rawToken, tokenHash }
}

export function hashSecureLinkToken(rawToken) {
  if (typeof rawToken !== 'string' || !TOKEN_FORMAT_PATTERN.test(rawToken.trim())) {
    return null
  }
  return createHash('sha256').update(rawToken.trim(), 'utf8').digest('hex')
}

export function isValidSecureTokenFormat(rawToken) {
  return typeof rawToken === 'string' && TOKEN_FORMAT_PATTERN.test(rawToken.trim())
}

export function timingSafeHashEquals(leftHash, rightHash) {
  if (typeof leftHash !== 'string' || typeof rightHash !== 'string') return false
  const left = Buffer.from(leftHash, 'utf8')
  const right = Buffer.from(rightHash, 'utf8')
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

export function computeLinkExpiryIso(now = new Date(), expiryDays = DEFAULT_LINK_EXPIRY_DAYS) {
  const days = Number.isInteger(expiryDays)
    && expiryDays >= MIN_LINK_EXPIRY_DAYS
    && expiryDays <= MAX_LINK_EXPIRY_DAYS
    ? expiryDays
    : DEFAULT_LINK_EXPIRY_DAYS
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)
  return expiresAt.toISOString()
}

export function buildPublicReportUrl(origin, rawToken) {
  const fallbackBase = String(origin || '').trim().replace(/\/+$/, '')
  if (!fallbackBase) {
    return `/parent-report?token=${encodeURIComponent(rawToken)}`
  }
  let parsed
  try {
    parsed = new URL(fallbackBase)
  } catch {
    return `/parent-report?token=${encodeURIComponent(rawToken)}`
  }
  if (!['https:', 'http:'].includes(parsed.protocol)) {
    return `/parent-report?token=${encodeURIComponent(rawToken)}`
  }
  return `${parsed.origin}/parent-report?token=${encodeURIComponent(rawToken)}`
}

export function projectPublicParentReport(report, expiresAtIso) {
  const safeAssessments = Array.isArray(report?.assessmentSummary)
    ? report.assessmentSummary.map((item) => ({
      title: item.title ?? 'Assessment',
      assessmentType: item.assessmentType ?? null,
      assessmentDate: item.assessmentDate ?? null,
      obtainedMarks: item.resultStatus === 'absent' || !item.valid ? null : (item.obtainedMarks ?? null),
      totalMarks: item.totalMarks ?? null,
      percentage: item.resultStatus === 'absent' || !item.valid ? null : (item.percentage ?? null),
      resultStatus: item.resultStatus === 'present' || item.resultStatus === 'absent' ? item.resultStatus : null,
      valid: Boolean(item.valid),
      remarks: typeof item.remarks === 'string' ? item.remarks : '',
    }))
    : []

  const safeRemarks = Array.isArray(report?.assessmentRemarks)
    ? report.assessmentRemarks.map((item) => ({
      title: item.title ?? 'Assessment',
      assessmentDate: item.assessmentDate ?? null,
      remarks: typeof item.remarks === 'string' ? item.remarks : '',
    }))
    : []

  const perf = report?.performanceSummary || {}

  // Strictly allowlisted parent-facing fields: zero internal IDs, zero contacts, zero credentials.
  return {
    instituteName: report?.instituteName || 'TechFlex Institute',
    reportTitle: report?.reportTitle || 'Weekly Student Progress Report',
    weekStartDate: report?.weekStartDate ?? null,
    weekEndDate: report?.weekEndDate ?? null,
    studentName: report?.studentName ?? null,
    studentId: report?.studentId ?? null,
    courseName: report?.courseName ?? null,
    timeslot: report?.timeslot ?? null,
    performanceSummary: {
      totalAssessments: perf.totalAssessments ?? 0,
      presentAssessments: perf.presentAssessments ?? 0,
      absentAssessments: perf.absentAssessments ?? 0,
      averagePercentage: perf.averagePercentage ?? null,
      displayAverage: perf.displayAverage || 'Not enough assessment data',
      performanceIndicator: perf.performanceIndicator || null,
      performanceDisclaimer: perf.performanceDisclaimer || null,
    },
    assessmentSummary: safeAssessments,
    assessmentRemarks: safeRemarks,
    weeklyLearningSummary: report?.weeklyLearningSummary || null,
    instructorFeedback: typeof report?.instructorFeedback === 'string' ? report.instructorFeedback : '',
    expiresAt: expiresAtIso || null,
  }
}
