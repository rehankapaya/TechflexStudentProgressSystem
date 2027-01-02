import { HttpError } from './students-handler.mjs'
import { loadUserDisplayNames, resolveDisplayName } from './user-names.mjs'
import { projectWeeklyReport } from './weekly-reports-handler.mjs'
import {
  canTransitionDeliveryStatus,
  DEFAULT_LINK_EXPIRY_DAYS,
  DELIVERY_STATUSES,
  MAX_LINK_EXPIRY_DAYS,
  MIN_LINK_EXPIRY_DAYS,
} from './whatsapp-delivery-config.mjs'
import {
  buildDeliveryId,
  buildPublicReportUrl,
  buildWhatsAppClickToChatUrl,
  buildWhatsAppMessage,
  computeLinkExpiryIso,
  generateSecureLinkToken,
  normalizePakistaniPhone,
} from './whatsapp-utils.mjs'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}
const MAX_REQUEST_BYTES = 128 * 1024
const ALLOWED_ACTIONS = new Set([
  'create_link',
  'revoke_link',
  'mark_pdf_generated',
  'prepare_whatsapp',
  'mark_opened',
  'confirm_sent',
  'mark_failed',
  'retry',
])
const ALLOWED_GET_PARAMS = new Set([
  'weekStartDate',
  'weekEndDate',
  'courseName',
  'batchId',
  'deliveryStatus',
])

function response(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { ...JSON_HEADERS, ...extraHeaders },
    body: JSON.stringify(body),
  }
}

function getHeader(headers = {}, targetName) {
  const lowered = targetName.toLowerCase()
  const value = Object.entries(headers).find(([name]) => name.toLowerCase() === lowered)?.[1]
  return typeof value === 'string' ? value : ''
}

function timestampToIso(value) {
  if (typeof value === 'string') return value
  return value && typeof value.toDate === 'function' ? value.toDate().toISOString() : null
}

function parseRequestBody(event) {
  if (typeof event.body !== 'string' || event.body.length === 0) {
    throw new HttpError(400, 'Request body is required.')
  }
  const body = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body
  if (Buffer.byteLength(body, 'utf8') > MAX_REQUEST_BYTES) {
    throw new HttpError(413, 'Request payload is too large.')
  }
  try {
    const parsed = JSON.parse(body)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new HttpError(400, 'Request body must be a JSON object.')
    }
    return parsed
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(400, 'Request body must contain valid JSON.')
  }
}

function projectDeliveryRecord(snapshot) {
  const value = snapshot.data()
  return {
    deliveryId: value.deliveryId || snapshot.id,
    reportId: value.reportId,
    sourceStudentKey: value.sourceStudentKey,
    sourceEnrollmentKey: value.sourceEnrollmentKey,
    studentName: value.studentName ?? null,
    studentId: value.studentId ?? null,
    courseName: value.courseName ?? null,
    timeslot: value.timeslot ?? null,
    batchId: value.batchId ?? null,
    weekStartDate: value.weekStartDate,
    weekEndDate: value.weekEndDate,
    recipientNumberMasked: value.recipientNumberMasked ?? null,
    status: value.status,
    secureLinkId: value.secureLinkId ?? null,
    secureLinkExpiresAt: timestampToIso(value.secureLinkExpiresAt),
    pdfGeneratedAt: timestampToIso(value.pdfGeneratedAt),
    whatsappOpenedAt: timestampToIso(value.whatsappOpenedAt),
    manuallyConfirmedAt: timestampToIso(value.manuallyConfirmedAt),
    confirmedBy: value.confirmedBy ?? null,
    failureReason: value.failureReason ?? null,
    attemptCount: typeof value.attemptCount === 'number' ? value.attemptCount : 1,
    createdBy: value.createdBy,
    createdAt: timestampToIso(value.createdAt),
    updatedAt: timestampToIso(value.updatedAt),
    statusHistory: Array.isArray(value.statusHistory) ? value.statusHistory : [],
  }
}

function projectSecureLinkMeta(snapshot) {
  const value = snapshot.data()
  return {
    linkId: value.linkId || snapshot.id,
    reportId: value.reportId,
    expiresAt: timestampToIso(value.expiresAt),
    revoked: value.revoked === true,
    revokedAt: timestampToIso(value.revokedAt),
    revokedBy: value.revokedBy ?? null,
    createdAt: timestampToIso(value.createdAt),
    // Never include tokenHash or raw tokens in API responses.
  }
}

function resolveRequestOrigin(headers = {}, fallbackUrl = '') {
  const origin = getHeader(headers, 'origin')
  if (origin) {
    try {
      const parsed = new URL(origin)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin
    } catch {
      // fall through
    }
  }
  const trimmedFallback = String(fallbackUrl || '').trim()
  if (trimmedFallback) {
    try {
      const parsed = new URL(trimmedFallback)
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin
    } catch {
      // fall through
    }
  }
  return ''
}

function parseGetFilters(queryStringParameters = {}) {
  const params = queryStringParameters || {}
  for (const key of Object.keys(params)) {
    if (!ALLOWED_GET_PARAMS.has(key)) {
      throw new HttpError(400, `Unsupported query parameter: ${key}.`)
    }
  }
  const deliveryStatus = typeof params.deliveryStatus === 'string' && params.deliveryStatus.trim()
    ? params.deliveryStatus.trim()
    : null
  if (deliveryStatus && !DELIVERY_STATUSES.includes(deliveryStatus)) {
    throw new HttpError(400, 'Unsupported delivery status filter.')
  }
  return {
    weekStartDate: params.weekStartDate?.trim() || null,
    weekEndDate: params.weekEndDate?.trim() || null,
    courseName: params.courseName?.trim() || null,
    batchId: params.batchId?.trim() || null,
    deliveryStatus,
  }
}

function parseExpiryDays(value) {
  if (value === undefined || value === null) return DEFAULT_LINK_EXPIRY_DAYS
  if (!Number.isInteger(value) || value < MIN_LINK_EXPIRY_DAYS || value > MAX_LINK_EXPIRY_DAYS) {
    throw new HttpError(400, `Link expiry must be between ${MIN_LINK_EXPIRY_DAYS} and ${MAX_LINK_EXPIRY_DAYS} days.`)
  }
  return value
}

function contactValidationSummary(rawContact) {
  const checked = normalizePakistaniPhone(rawContact)
  return {
    hasContact: rawContact !== null && rawContact !== undefined && String(rawContact).trim().length > 0,
    isValid: checked.valid,
    maskedNumber: checked.masked,
    error: checked.error,
  }
}

async function fetchAuthorizedApprovedReport(firestore, reportId) {
  const snapshot = await firestore.collection('weekly_parent_reports').doc(reportId).get()
  if (!snapshot?.exists) {
    throw new HttpError(404, 'Weekly parent report not found.')
  }
  const report = projectWeeklyReport(snapshot)
  if (!['approved', 'sent'].includes(report.status)) {
    throw new HttpError(409, 'Only approved weekly parent reports can be prepared for WhatsApp delivery.')
  }
  return report
}

function initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso) {
  return {
    deliveryId,
    reportId: report.reportId,
    sourceStudentKey: report.sourceStudentKey,
    sourceEnrollmentKey: report.sourceEnrollmentKey,
    studentName: report.studentName,
    studentId: report.studentId,
    courseName: report.courseName,
    timeslot: report.timeslot,
    batchId: report.batchId,
    weekStartDate: report.weekStartDate,
    weekEndDate: report.weekEndDate,
    recipientNumberMasked: null,
    status: 'pending',
    secureLinkId: null,
    secureLinkExpiresAt: null,
    pdfGeneratedAt: null,
    whatsappOpenedAt: null,
    manuallyConfirmedAt: null,
    confirmedBy: null,
    failureReason: null,
    attemptCount: 1,
    createdBy: report.createdBy,
    createdAt: timestamp,
    updatedAt: timestamp,
    statusHistory: [{
      status: 'pending',
      changedBy: user.uid,
      changedAt: nowIso,
      note: 'Delivery workflow initialized.',
    }],
  }
}

async function createAndStoreSecureLink({
  firestore,
  report,
  user,
  expiryDays,
  origin,
  serverTimestamp,
  now,
}) {
  const nowDate = now()
  const nowIso = nowDate.toISOString()
  const expiresAtIso = computeLinkExpiryIso(nowDate, expiryDays)
  const { linkId, rawToken, tokenHash } = generateSecureLinkToken()

  // Revoke any existing active links for this report before issuing a new one.
  const priorLinksSnapshot = await firestore.collection('secure_report_links')
    .where('reportId', '==', report.reportId)
    .get()
  const linksCollection = firestore.collection('secure_report_links')
  const deliveryId = buildDeliveryId(report.reportId)
  const deliveryRef = firestore.collection('whatsapp_delivery_records').doc(deliveryId)

  const delivery = await firestore.runTransaction(async (transaction) => {
    const existingDeliverySnap = await transaction.get(deliveryRef)
    const timestamp = serverTimestamp()

    for (const linkDoc of priorLinksSnapshot.docs) {
      const data = linkDoc.data()
      if (!data?.revoked) {
        transaction.update(linksCollection.doc(linkDoc.id), {
          revoked: true,
          revokedAt: timestamp,
          revokedBy: user.uid,
        })
      }
    }

    transaction.create(linksCollection.doc(linkId), {
      linkId,
      tokenHash,
      reportId: report.reportId,
      createdBy: user.uid,
      createdAt: timestamp,
      expiresAt: expiresAtIso,
      revoked: false,
      revokedAt: null,
      revokedBy: null,
      lastAccessedAt: null,
    })

    if (!existingDeliverySnap?.exists) {
      const record = {
        ...initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso),
        secureLinkId: linkId,
        secureLinkExpiresAt: expiresAtIso,
      }
      transaction.create(deliveryRef, record)
      return { ...record, createdAt: nowIso, updatedAt: nowIso }
    }

    const existing = projectDeliveryRecord(existingDeliverySnap)
    const nextHistory = [
      ...existing.statusHistory,
      {
        status: existing.status,
        changedBy: user.uid,
        changedAt: nowIso,
        note: 'Secure parent report link generated (previous active link revoked).',
      },
    ]
    transaction.update(deliveryRef, {
      secureLinkId: linkId,
      secureLinkExpiresAt: expiresAtIso,
      statusHistory: nextHistory,
      updatedAt: timestamp,
    })
    return {
      ...existing,
      secureLinkId: linkId,
      secureLinkExpiresAt: expiresAtIso,
      statusHistory: nextHistory,
      updatedAt: nowIso,
    }
  })

  return {
    linkId,
    shareUrl: buildPublicReportUrl(origin, rawToken),
    expiresAt: expiresAtIso,
    delivery,
  }
}

async function handleGet(getFirestore, readStudents, user, filters) {
  const firestore = getFirestore()
  const reportCollection = firestore.collection('weekly_parent_reports')
  const deliveryCollection = firestore.collection('whatsapp_delivery_records')
  const linkCollection = firestore.collection('secure_report_links')

  const [source, reportsSnap, deliveriesSnap, linksSnap, userNames] = await Promise.all([
    readStudents(),
    reportCollection.get(),
    deliveryCollection.get(),
    linkCollection.get(),
    loadUserDisplayNames(firestore),
  ])

  const contactByStudentKey = new Map(
    (source.students || []).map((student) => [student.sourceStudentKey, student.contact]),
  )
  const deliveriesByReportId = new Map(
    deliveriesSnap.docs.map((doc) => {
      const record = projectDeliveryRecord(doc)
      const lastOpenedEvent = [...(record.statusHistory || [])]
        .reverse()
        .find((item) => item?.status === 'whatsapp_opened')
      return [record.reportId, {
        ...record,
        confirmedByName: record.confirmedBy ? resolveDisplayName(userNames, record.confirmedBy) : null,
        lastOpenedByName: lastOpenedEvent?.changedBy ? resolveDisplayName(userNames, lastOpenedEvent.changedBy) : null,
        statusHistory: (record.statusHistory || []).map((item) => ({
          ...item,
          changedByName: item?.changedBy ? resolveDisplayName(userNames, item.changedBy) : null,
        })),
      }]
    }),
  )
  const activeLinkByReportId = new Map()
  for (const doc of linksSnap.docs) {
    const link = projectSecureLinkMeta(doc)
    if (!link.revoked) {
      const existing = activeLinkByReportId.get(link.reportId)
      if (!existing || String(link.createdAt || '') > String(existing.createdAt || '')) {
        activeLinkByReportId.set(link.reportId, link)
      }
    }
  }

  const allApprovedReports = reportsSnap.docs
    .map((doc) => {
      const report = projectWeeklyReport(doc)
      return {
        ...report,
        createdByName: resolveDisplayName(userNames, report.createdBy),
      }
    })
    .filter((report) => ['approved', 'sent'].includes(report.status))

  const rows = allApprovedReports.map((report) => {
    const delivery = deliveriesByReportId.get(report.reportId) || null
    const activeLink = activeLinkByReportId.get(report.reportId) || null
    const contactStatus = contactValidationSummary(contactByStudentKey.get(report.sourceStudentKey))
    return {
      reportId: report.reportId,
      report,
      deliveryId: delivery?.deliveryId || buildDeliveryId(report.reportId),
      deliveryStatus: delivery?.status || 'pending',
      delivery,
      activeLink,
      contact: contactStatus,
    }
  }).sort((left, right) => (
    String(right.report.weekStartDate || '').localeCompare(String(left.report.weekStartDate || ''))
    || String(left.report.studentName || '').localeCompare(String(right.report.studentName || ''))
  ))

  const filtered = rows.filter((row) => {
    if (filters.weekStartDate && row.report.weekStartDate < filters.weekStartDate) return false
    if (filters.weekEndDate && row.report.weekEndDate > filters.weekEndDate) return false
    if (filters.courseName && row.report.courseName !== filters.courseName) return false
    if (filters.batchId && row.report.batchId !== filters.batchId) return false
    if (filters.deliveryStatus && row.deliveryStatus !== filters.deliveryStatus) return false
    return true
  })

  const courses = [...new Set(rows.map((row) => row.report.courseName).filter((value) => typeof value === 'string' && value.trim()))]
    .sort((left, right) => left.localeCompare(right))
  const batchMap = new Map()
  for (const row of rows) {
    if (!row.report.batchId || batchMap.has(row.report.batchId)) continue
    batchMap.set(row.report.batchId, {
      batchId: row.report.batchId,
      courseName: row.report.courseName,
      timeslot: row.report.timeslot,
    })
  }
  const batches = [...batchMap.values()].sort((left, right) => (
    String(left.courseName || '').localeCompare(String(right.courseName || ''))
    || String(left.timeslot || '').localeCompare(String(right.timeslot || ''))
  ))
  const weeks = [...new Set(rows.map((row) => `${row.report.weekStartDate}|${row.report.weekEndDate}`))]
    .sort((left, right) => right.localeCompare(left))
    .map((key) => {
      const [weekStartDate, weekEndDate] = key.split('|')
      return { weekStartDate, weekEndDate }
    })

  const summary = {
    total: rows.length,
    pending: rows.filter((row) => row.deliveryStatus === 'pending').length,
    pdfGenerated: rows.filter((row) => row.deliveryStatus === 'pdf_generated').length,
    whatsappOpened: rows.filter((row) => row.deliveryStatus === 'whatsapp_opened').length,
    manuallyConfirmed: rows.filter((row) => row.deliveryStatus === 'manually_confirmed').length,
    failed: rows.filter((row) => row.deliveryStatus === 'failed').length,
    invalidContacts: rows.filter((row) => !row.contact.isValid).length,
  }

  return {
    rows: filtered,
    summary,
    filterOptions: { courses, batches, weeks },
    scope: {
      role: user.role,
      mode: 'shared',
    },
    defaultLinkExpiryDays: DEFAULT_LINK_EXPIRY_DAYS,
  }
}

async function handleAction({
  getFirestore,
  readStudentContact,
  user,
  payload,
  origin,
  serverTimestamp,
  now,
}) {
  const action = payload.action
  if (!ALLOWED_ACTIONS.has(action)) {
    throw new HttpError(400, 'Unsupported delivery action.')
  }
  if (typeof payload.reportId !== 'string' || !payload.reportId.trim()) {
    throw new HttpError(400, 'Report ID is required.')
  }
  const reportId = payload.reportId.trim()
  const firestore = getFirestore()
  const report = await fetchAuthorizedApprovedReport(firestore, reportId, user)
  const deliveryId = buildDeliveryId(report.reportId)
  const deliveryRef = firestore.collection('whatsapp_delivery_records').doc(deliveryId)
  const nowIso = now().toISOString()

  if (action === 'revoke_link') {
    if (user.role !== 'admin') {
      throw new HttpError(403, 'Only administrators can revoke secure parent report links.')
    }
    const linkId = typeof payload.linkId === 'string' && payload.linkId.trim() ? payload.linkId.trim() : null
    if (!linkId) {
      throw new HttpError(400, 'Secure link ID is required to revoke.')
    }
    const linkRef = firestore.collection('secure_report_links').doc(linkId)
    await firestore.runTransaction(async (transaction) => {
      const linkSnap = await transaction.get(linkRef)
      if (!linkSnap?.exists) {
        throw new HttpError(404, 'Secure report link not found.')
      }
      const linkData = linkSnap.data()
      if (linkData.reportId !== report.reportId) {
        throw new HttpError(403, 'The specified link does not belong to this report.')
      }
      const timestamp = serverTimestamp()
      transaction.update(linkRef, {
        revoked: true,
        revokedAt: timestamp,
        revokedBy: user.uid,
      })
      const deliverySnap = await transaction.get(deliveryRef)
      if (deliverySnap?.exists) {
        const existing = projectDeliveryRecord(deliverySnap)
        transaction.update(deliveryRef, {
          secureLinkId: existing.secureLinkId === linkId ? null : existing.secureLinkId,
          secureLinkExpiresAt: existing.secureLinkId === linkId ? null : existing.secureLinkExpiresAt,
          statusHistory: [
            ...existing.statusHistory,
            {
              status: existing.status,
              changedBy: user.uid,
              changedAt: nowIso,
              note: 'Secure parent report link revoked by admin.',
            },
          ],
          updatedAt: timestamp,
        })
      }
    })
    return { revoked: true, linkId }
  }

  if (action === 'create_link') {
    const expiryDays = parseExpiryDays(payload.expiryDays)
    return createAndStoreSecureLink({
      firestore,
      report,
      user,
      expiryDays,
      origin,
      serverTimestamp,
      now,
    })
  }

  if (action === 'prepare_whatsapp') {
    const rawContact = await readStudentContact(report.sourceStudentKey)
    const phone = normalizePakistaniPhone(rawContact)
    if (!phone.valid) {
      throw new HttpError(400, phone.error)
    }

    let shareUrl = typeof payload.shareUrl === 'string' && payload.shareUrl.trim() ? payload.shareUrl.trim() : ''
    let linkId = null
    let expiresAt = null
    if (!shareUrl && payload.generateLink !== false) {
      const expiryDays = parseExpiryDays(payload.expiryDays)
      const created = await createAndStoreSecureLink({
        firestore,
        report,
        user,
        expiryDays,
        origin,
        serverTimestamp,
        now,
      })
      shareUrl = created.shareUrl
      linkId = created.linkId
      expiresAt = created.expiresAt
    }

    const message = buildWhatsAppMessage({
      studentName: report.studentName,
      studentId: report.studentId,
      courseName: report.courseName,
      weekStartDate: report.weekStartDate,
      weekEndDate: report.weekEndDate,
      secureReportUrl: shareUrl,
    })
    const whatsappUrl = buildWhatsAppClickToChatUrl(phone.normalized, message)

    const delivery = await firestore.runTransaction(async (transaction) => {
      const snap = await transaction.get(deliveryRef)
      const timestamp = serverTimestamp()
      if (!snap?.exists) {
        const record = {
          ...initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso),
          recipientNumberMasked: phone.masked,
          secureLinkId: linkId,
          secureLinkExpiresAt: expiresAt,
        }
        transaction.create(deliveryRef, record)
        return { ...record, createdAt: nowIso, updatedAt: nowIso }
      }
      const existing = projectDeliveryRecord(snap)
      const updates = {
        recipientNumberMasked: phone.masked,
        updatedAt: timestamp,
      }
      if (linkId) {
        updates.secureLinkId = linkId
        updates.secureLinkExpiresAt = expiresAt
      }
      transaction.update(deliveryRef, updates)
      return { ...existing, ...updates, updatedAt: nowIso }
    })

    return {
      whatsappUrl,
      message,
      maskedNumber: phone.masked,
      shareUrl: shareUrl || null,
      expiresAt,
      delivery,
    }
  }

  if (action === 'mark_pdf_generated') {
    const delivery = await firestore.runTransaction(async (transaction) => {
      const snap = await transaction.get(deliveryRef)
      const timestamp = serverTimestamp()
      if (!snap?.exists) {
        const record = {
          ...initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso),
          status: 'pdf_generated',
          pdfGeneratedAt: timestamp,
          statusHistory: [{
            status: 'pdf_generated',
            changedBy: user.uid,
            changedAt: nowIso,
            note: 'PDF generated and downloaded.',
          }],
        }
        transaction.create(deliveryRef, record)
        return { ...record, createdAt: nowIso, updatedAt: nowIso, pdfGeneratedAt: nowIso }
      }

      const existing = projectDeliveryRecord(snap)
      const nextStatus = existing.status === 'pending' ? 'pdf_generated' : existing.status
      const nextHistory = [
        ...existing.statusHistory,
        {
          status: nextStatus,
          changedBy: user.uid,
          changedAt: nowIso,
          note: 'PDF generated and downloaded.',
        },
      ]
      transaction.update(deliveryRef, {
        status: nextStatus,
        pdfGeneratedAt: timestamp,
        statusHistory: nextHistory,
        updatedAt: timestamp,
      })
      return { ...existing, status: nextStatus, pdfGeneratedAt: nowIso, statusHistory: nextHistory, updatedAt: nowIso }
    })
    return { delivery }
  }

  if (action === 'mark_opened') {
    const delivery = await firestore.runTransaction(async (transaction) => {
      const snap = await transaction.get(deliveryRef)
      const timestamp = serverTimestamp()
      if (!snap?.exists) {
        const record = {
          ...initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso),
          status: 'whatsapp_opened',
          whatsappOpenedAt: timestamp,
          statusHistory: [{
            status: 'whatsapp_opened',
            changedBy: user.uid,
            changedAt: nowIso,
            note: 'WhatsApp click-to-chat link opened (not yet confirmed sent).',
          }],
        }
        transaction.create(deliveryRef, record)
        return { ...record, createdAt: nowIso, updatedAt: nowIso, whatsappOpenedAt: nowIso }
      }
      const existing = projectDeliveryRecord(snap)
      if (!canTransitionDeliveryStatus(existing.status, 'whatsapp_opened')) {
        throw new HttpError(409, `Cannot mark WhatsApp opened from status "${existing.status}".`)
      }
      const nextHistory = [
        ...existing.statusHistory,
        {
          status: 'whatsapp_opened',
          changedBy: user.uid,
          changedAt: nowIso,
          note: 'WhatsApp click-to-chat link opened (not yet confirmed sent).',
        },
      ]
      transaction.update(deliveryRef, {
        status: 'whatsapp_opened',
        whatsappOpenedAt: timestamp,
        statusHistory: nextHistory,
        updatedAt: timestamp,
      })
      return {
        ...existing,
        status: 'whatsapp_opened',
        whatsappOpenedAt: nowIso,
        statusHistory: nextHistory,
        updatedAt: nowIso,
      }
    })
    return { delivery }
  }

  if (action === 'confirm_sent') {
    const reportRef = firestore.collection('weekly_parent_reports').doc(report.reportId)
    const outcome = await firestore.runTransaction(async (transaction) => {
      const [deliverySnap, reportSnap] = await Promise.all([
        transaction.get(deliveryRef),
        transaction.get(reportRef),
      ])
      if (!reportSnap?.exists) {
        throw new HttpError(404, 'Weekly parent report not found.')
      }
      const currentReport = projectWeeklyReport(reportSnap)
      if (!['approved', 'sent'].includes(currentReport.status)) {
        throw new HttpError(409, 'Only approved reports can be manually confirmed as sent.')
      }
      const timestamp = serverTimestamp()

      let nextDelivery
      if (!deliverySnap?.exists) {
        const record = {
          ...initialDeliveryRecord(currentReport, deliveryId, user, timestamp, nowIso),
          status: 'manually_confirmed',
          manuallyConfirmedAt: timestamp,
          confirmedBy: user.uid,
          statusHistory: [{
            status: 'manually_confirmed',
            changedBy: user.uid,
            changedAt: nowIso,
            note: 'Manually confirmed as sent in WhatsApp (not API-verified).',
          }],
        }
        transaction.create(deliveryRef, record)
        nextDelivery = {
          ...record,
          createdAt: nowIso,
          updatedAt: nowIso,
          manuallyConfirmedAt: nowIso,
        }
      } else {
        const existing = projectDeliveryRecord(deliverySnap)
        if (existing.status === 'manually_confirmed') {
          throw new HttpError(409, 'This report has already been manually confirmed as sent.')
        }
        if (!canTransitionDeliveryStatus(existing.status, 'manually_confirmed')) {
          throw new HttpError(409, `Cannot confirm sending from status "${existing.status}".`)
        }
        const nextHistory = [
          ...existing.statusHistory,
          {
            status: 'manually_confirmed',
            changedBy: user.uid,
            changedAt: nowIso,
            note: 'Manually confirmed as sent in WhatsApp (not API-verified).',
          },
        ]
        transaction.update(deliveryRef, {
          status: 'manually_confirmed',
          manuallyConfirmedAt: timestamp,
          confirmedBy: user.uid,
          failureReason: null,
          statusHistory: nextHistory,
          updatedAt: timestamp,
        })
        nextDelivery = {
          ...existing,
          status: 'manually_confirmed',
          manuallyConfirmedAt: nowIso,
          confirmedBy: user.uid,
          failureReason: null,
          statusHistory: nextHistory,
          updatedAt: nowIso,
        }
      }

      if (currentReport.status === 'approved') {
        transaction.update(reportRef, {
          status: 'sent',
          statusHistory: [
            ...currentReport.statusHistory,
            {
              status: 'sent',
              changedBy: user.uid,
              changedAt: nowIso,
              note: 'Manually confirmed sent via WhatsApp Click-to-Chat (not API-verified).',
            },
          ],
          updatedAt: timestamp,
        })
      }

      return nextDelivery
    })
    return { delivery: outcome }
  }

  if (action === 'mark_failed') {
    const failureReason = typeof payload.failureReason === 'string' && payload.failureReason.trim()
      ? payload.failureReason.trim().slice(0, 500)
      : 'Manual WhatsApp delivery could not be completed.'
    const delivery = await firestore.runTransaction(async (transaction) => {
      const snap = await transaction.get(deliveryRef)
      const timestamp = serverTimestamp()
      if (!snap?.exists) {
        const record = {
          ...initialDeliveryRecord(report, deliveryId, user, timestamp, nowIso),
          status: 'failed',
          failureReason,
          statusHistory: [{
            status: 'failed',
            changedBy: user.uid,
            changedAt: nowIso,
            note: failureReason,
          }],
        }
        transaction.create(deliveryRef, record)
        return { ...record, createdAt: nowIso, updatedAt: nowIso }
      }
      const existing = projectDeliveryRecord(snap)
      if (!canTransitionDeliveryStatus(existing.status, 'failed')) {
        throw new HttpError(409, `Cannot mark delivery failed from status "${existing.status}".`)
      }
      const nextHistory = [
        ...existing.statusHistory,
        {
          status: 'failed',
          changedBy: user.uid,
          changedAt: nowIso,
          note: failureReason,
        },
      ]
      transaction.update(deliveryRef, {
        status: 'failed',
        failureReason,
        statusHistory: nextHistory,
        updatedAt: timestamp,
      })
      return { ...existing, status: 'failed', failureReason, statusHistory: nextHistory, updatedAt: nowIso }
    })
    return { delivery }
  }

  // action === 'retry'
  const delivery = await firestore.runTransaction(async (transaction) => {
    const snap = await transaction.get(deliveryRef)
    if (!snap?.exists) {
      throw new HttpError(404, 'No failed delivery record exists to retry.')
    }
    const existing = projectDeliveryRecord(snap)
    if (existing.status !== 'failed') {
      throw new HttpError(409, 'Only failed delivery records can be retried.')
    }
    const timestamp = serverTimestamp()
    const nextAttempt = existing.attemptCount + 1
    const nextHistory = [
      ...existing.statusHistory,
      {
        status: 'pending',
        changedBy: user.uid,
        changedAt: nowIso,
        note: `Retry initiated (attempt ${nextAttempt}).`,
      },
    ]
    transaction.update(deliveryRef, {
      status: 'pending',
      failureReason: null,
      attemptCount: nextAttempt,
      statusHistory: nextHistory,
      updatedAt: timestamp,
    })
    return {
      ...existing,
      status: 'pending',
      failureReason: null,
      attemptCount: nextAttempt,
      statusHistory: nextHistory,
      updatedAt: nowIso,
    }
  })
  return { delivery }
}

export function createWhatsAppDeliveryHandler({
  authorize,
  getFirestore,
  readStudents,
  readStudentContact,
  serverTimestamp,
  now = () => new Date(),
  fallbackOrigin = '',
  logger = console,
}) {
  return async function handler(event) {
    if (!['GET', 'POST'].includes(event.httpMethod)) {
      return response(405, { error: 'Method not allowed.' }, { allow: 'GET, POST' })
    }

    const tokenMatch = getHeader(event.headers, 'authorization').match(/^Bearer\s+(\S+)$/i)
    if (!tokenMatch) {
      return response(401, { error: 'A valid Pulse sign-in is required.' })
    }

    try {
      if (event.httpMethod === 'GET') {
        const filters = parseGetFilters(event.queryStringParameters)
        const user = await authorize(tokenMatch[1])
        return response(200, await handleGet(getFirestore, readStudents, user, filters))
      }

      if (Object.keys(event.queryStringParameters || {}).length > 0) {
        throw new HttpError(400, 'Query parameters are not supported for POST requests.')
      }
      const payload = parseRequestBody(event)
      const user = await authorize(tokenMatch[1])
      const origin = resolveRequestOrigin(event.headers, fallbackOrigin)
      const result = await handleAction({
        getFirestore,
        readStudentContact,
        user,
        payload,
        origin,
        serverTimestamp,
        now,
      })
      return response(200, result)
    } catch (error) {
      if (error instanceof HttpError) {
        return response(error.statusCode, { error: error.message })
      }
      const code = typeof error?.code === 'string' || typeof error?.code === 'number'
        ? String(error.code)
        : 'unknown'
      logger.error('WhatsApp delivery request failed.', { code })
      if (code.startsWith('PULSE_')) {
        return response(503, { error: 'Pulse authentication service is not configured correctly. Contact an administrator.' })
      }
      return response(500, { error: 'Unable to process WhatsApp delivery request. Please retry.' })
    }
  }
}
