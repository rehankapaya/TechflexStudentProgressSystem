import test from 'node:test'
import assert from 'node:assert/strict'
import { createWhatsAppDeliveryHandler } from '../netlify/functions-shared/whatsapp-delivery-handler.mjs'
import { HttpError } from '../netlify/functions-shared/students-handler.mjs'

function createFakeStore(initialReports) {
  const reports = new Map(initialReports.map((report) => [report.reportId, structuredClone(report)]))
  const deliveries = new Map()
  const links = new Map()

  const collectionMap = (name) => {
    if (name === 'weekly_parent_reports') return reports
    if (name === 'whatsapp_delivery_records') return deliveries
    if (name === 'secure_report_links') return links
    throw new Error(`Unexpected collection ${name}`)
  }

  const makeSnap = (map, id) => ({
    id,
    exists: map.has(id),
    data: () => map.get(id),
  })

  return {
    reports,
    deliveries,
    links,
    runTransaction: async (fn) => {
      const transaction = {
        get: async (ref) => makeSnap(collectionMap(ref.collection), ref.id),
        create: (ref, data) => {
          const map = collectionMap(ref.collection)
          if (map.has(ref.id)) throw Object.assign(new Error('exists'), { code: 6 })
          map.set(ref.id, structuredClone(data))
        },
        update: (ref, data) => {
          const map = collectionMap(ref.collection)
          map.set(ref.id, { ...map.get(ref.id), ...structuredClone(data) })
        },
      }
      return fn(transaction)
    },
    collection: (name) => {
      const map = collectionMap(name)
      return {
        doc: (id) => ({
          collection: name,
          id,
          get: async () => makeSnap(map, id),
        }),
        get: async () => ({ docs: [...map.keys()].map((id) => makeSnap(map, id)) }),
        where: (field, operator, value) => ({
          get: async () => ({
            docs: [...map.entries()]
              .filter(([, data]) => data[field] === value)
              .map(([id]) => makeSnap(map, id)),
          }),
        }),
      }
    },
  }
}

const approvedReport = {
  reportId: 'wpr_approved_1',
  sourceStudentKey: 'stu-1',
  sourceEnrollmentKey: 'enr-1',
  studentName: 'Aisha Khan',
  studentId: 'TF-01',
  courseName: 'Web Development',
  timeslot: 'Evening',
  batchId: JSON.stringify(['Web Development', 'Evening']),
  weekStartDate: '2027-01-04',
  weekEndDate: '2027-01-10',
  status: 'approved',
  statusHistory: [],
  createdBy: 'inst-1',
}

const draftReport = {
  ...approvedReport,
  reportId: 'wpr_draft_1',
  status: 'draft',
}

const otherInstructorReport = {
  ...approvedReport,
  reportId: 'wpr_other_1',
  sourceStudentKey: 'stu-2',
  studentName: 'Bilal Ahmed',
  studentId: 'TF-02',
  createdBy: 'inst-2',
}

const students = [
  { sourceStudentKey: 'stu-1', contact: '0300-1234567' },
  { sourceStudentKey: 'stu-2', contact: 'invalid-phone' },
]

function makeHandler(store, roleMap) {
  return createWhatsAppDeliveryHandler({
    authorize: async (token) => {
      const user = roleMap[token]
      if (!user) throw new HttpError(403, 'Unauthorized')
      return user
    },
    getFirestore: () => store,
    readStudents: async () => ({ students }),
    readStudentContact: async (key) => students.find((student) => student.sourceStudentKey === key)?.contact ?? null,
    serverTimestamp: () => '2027-01-08T10:00:00.000Z',
    now: () => new Date('2027-01-08T10:00:00.000Z'),
    fallbackOrigin: 'https://pulse.example.com',
  })
}

test('GET listing shows only approved reports, masks parent phone, and enforces instructor scope', async () => {
  const store = createFakeStore([approvedReport, draftReport, otherInstructorReport])
  const handler = makeHandler(store, {
    admin: { uid: 'admin-1', role: 'admin' },
    inst1: { uid: 'inst-1', role: 'instructor' },
  })

  const adminRes = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer admin' },
    queryStringParameters: {},
  })
  const adminBody = JSON.parse(adminRes.body)
  assert.equal(adminRes.statusCode, 200)
  assert.equal(adminBody.rows.length, 2) // excludes draft
  assert.ok(!adminRes.body.includes('0300-1234567'))
  assert.ok(!adminRes.body.includes('923001234567'))
  assert.equal(adminBody.rows[0].contact.maskedNumber, '+92 3** *** 4567')

  const instRes = await handler({
    httpMethod: 'GET',
    headers: { authorization: 'Bearer inst1' },
    queryStringParameters: {},
  })
  const instBody = JSON.parse(instRes.body)
  assert.equal(instBody.rows.length, 2) // shared view prevents duplicate WhatsApp sends
  assert.equal(instBody.scope.mode, 'shared')
})

test('full manual WhatsApp delivery lifecycle, link hashing, revocation, retry, and report sent sync', async () => {
  const store = createFakeStore([approvedReport, draftReport])
  const handler = makeHandler(store, {
    admin: { uid: 'admin-1', role: 'admin' },
    inst1: { uid: 'inst-1', role: 'instructor' },
  })
  const post = (token, body) => handler({
    httpMethod: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  })

  // Draft reports cannot enter WhatsApp delivery.
  assert.equal((await post('admin', { action: 'create_link', reportId: 'wpr_draft_1' })).statusCode, 409)

  // Generate PDF status.
  const pdfRes = await post('inst1', { action: 'mark_pdf_generated', reportId: 'wpr_approved_1' })
  assert.equal(JSON.parse(pdfRes.body).delivery.status, 'pdf_generated')

  // Prepare WhatsApp message + generate secure link (raw token never stored).
  const prepRes = await post('inst1', { action: 'prepare_whatsapp', reportId: 'wpr_approved_1' })
  const prepBody = JSON.parse(prepRes.body)
  assert.equal(prepRes.statusCode, 200)
  assert.ok(prepBody.whatsappUrl.startsWith('https://wa.me/923001234567?text='))
  assert.equal(store.links.size, 1)
  const storedLink = [...store.links.values()][0]
  assert.ok(storedLink.tokenHash)
  const rawToken = new URL(prepBody.shareUrl).searchParams.get('token')
  assert.notEqual(storedLink.tokenHash, rawToken)
  assert.ok(!JSON.stringify(storedLink).includes(rawToken))

  // Only admin can revoke a secure link.
  assert.equal((await post('inst1', {
    action: 'revoke_link',
    reportId: 'wpr_approved_1',
    linkId: storedLink.linkId,
  })).statusCode, 403)
  assert.equal((await post('admin', {
    action: 'revoke_link',
    reportId: 'wpr_approved_1',
    linkId: storedLink.linkId,
  })).statusCode, 200)
  assert.equal(store.links.get(storedLink.linkId).revoked, true)

  // Mark opened -> mark failed -> retry -> confirm sent.
  assert.equal(JSON.parse((await post('inst1', { action: 'mark_opened', reportId: 'wpr_approved_1' })).body).delivery.status, 'whatsapp_opened')
  assert.equal(JSON.parse((await post('inst1', { action: 'mark_failed', reportId: 'wpr_approved_1', failureReason: 'No WhatsApp' })).body).delivery.status, 'failed')
  const retryBody = JSON.parse((await post('inst1', { action: 'retry', reportId: 'wpr_approved_1' })).body)
  assert.equal(retryBody.delivery.status, 'pending')
  assert.equal(retryBody.delivery.attemptCount, 2)

  // Confirm manually sent updates both delivery record AND report status to 'sent'.
  const confirmRes = await post('inst1', { action: 'confirm_sent', reportId: 'wpr_approved_1' })
  assert.equal(confirmRes.statusCode, 200)
  assert.equal(JSON.parse(confirmRes.body).delivery.status, 'manually_confirmed')
  assert.equal(store.reports.get('wpr_approved_1').status, 'sent')

  // Duplicate confirmation prevented.
  assert.equal((await post('inst1', { action: 'confirm_sent', reportId: 'wpr_approved_1' })).statusCode, 409)
})

test('allows shared access to approved reports while rejecting invalid phone numbers', async () => {
  const store = createFakeStore([otherInstructorReport])
  const handler = makeHandler(store, {
    admin: { uid: 'admin-1', role: 'admin' },
    inst1: { uid: 'inst-1', role: 'instructor' },
  })

  const instInvalidPhone = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer inst1' },
    body: JSON.stringify({ action: 'prepare_whatsapp', reportId: 'wpr_other_1' }),
  })
  assert.equal(instInvalidPhone.statusCode, 400)

  const invalidPhone = await handler({
    httpMethod: 'POST',
    headers: { authorization: 'Bearer admin' },
    body: JSON.stringify({ action: 'prepare_whatsapp', reportId: 'wpr_other_1' }),
  })
  assert.equal(invalidPhone.statusCode, 400)
})
