import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicReportHandler, createRateLimiter } from '../netlify/functions-shared/public-report-handler.mjs'
import { generateSecureLinkToken } from '../netlify/functions-shared/whatsapp-utils.mjs'

function createFakePublicFirestore(links, reports) {
  return {
    collection: (name) => ({
      doc: (id) => ({
        get: async () => ({
          id,
          exists: reports.has(id),
          data: () => reports.get(id),
        }),
      }),
      where: (field, operator, value) => ({
        limit: () => ({
          get: async () => {
            const matched = [...links.values()].filter((link) => link[field] === value)
            return {
              empty: matched.length === 0,
              docs: matched.slice(0, 1).map((doc) => ({ id: doc.linkId, data: () => doc })),
            }
          },
        }),
      }),
    }),
  }
}

test('serves allowlisted approved report for valid token without internal fields', async () => {
  const { linkId, rawToken, tokenHash } = generateSecureLinkToken()
  const links = new Map([[linkId, {
    linkId,
    tokenHash,
    reportId: 'wpr_1',
    revoked: false,
    expiresAt: '2027-02-01T00:00:00.000Z',
  }]])
  const reports = new Map([['wpr_1', {
    reportId: 'wpr_1',
    sourceStudentKey: 'stu-secret',
    createdBy: 'uid-secret',
    contact: '+923001234567',
    status: 'approved',
    studentName: 'Aisha Khan',
    studentId: 'TF-01',
    courseName: 'Web Development',
    timeslot: 'Evening',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    performanceSummary: { totalAssessments: 1, presentAssessments: 1, absentAssessments: 0, averagePercentage: 90, displayAverage: '90.00%' },
    assessmentSummary: [],
    instructorFeedback: 'Keep going!',
  }]])

  const handler = createPublicReportHandler({
    getFirestore: () => createFakePublicFirestore(links, reports),
    now: () => new Date('2027-01-10T00:00:00.000Z'),
  })

  const res = await handler({
    httpMethod: 'GET',
    headers: { 'x-nf-client-connection-ip': '1.2.3.4' },
    queryStringParameters: { token: rawToken },
  })
  const body = JSON.parse(res.body)
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['referrer-policy'], 'no-referrer')
  assert.equal(body.report.studentName, 'Aisha Khan')
  assert.equal(body.report.reportId, undefined)
  assert.equal(body.report.sourceStudentKey, undefined)
  assert.equal(body.report.contact, undefined)
  assert.equal(body.report.createdBy, undefined)
})

test('rejects expired, revoked, unknown, malformed, draft, and rate-limited requests', async () => {
  const valid = generateSecureLinkToken()
  const revoked = generateSecureLinkToken()
  const expired = generateSecureLinkToken()
  const draftLink = generateSecureLinkToken()

  const links = new Map([
    [valid.linkId, { linkId: valid.linkId, tokenHash: valid.tokenHash, reportId: 'wpr_ok', revoked: false, expiresAt: '2027-02-01T00:00:00.000Z' }],
    [revoked.linkId, { linkId: revoked.linkId, tokenHash: revoked.tokenHash, reportId: 'wpr_ok', revoked: true, expiresAt: '2027-02-01T00:00:00.000Z' }],
    [expired.linkId, { linkId: expired.linkId, tokenHash: expired.tokenHash, reportId: 'wpr_ok', revoked: false, expiresAt: '2027-01-01T00:00:00.000Z' }],
    [draftLink.linkId, { linkId: draftLink.linkId, tokenHash: draftLink.tokenHash, reportId: 'wpr_draft', revoked: false, expiresAt: '2027-02-01T00:00:00.000Z' }],
  ])
  const reports = new Map([
    ['wpr_ok', { status: 'approved', studentName: 'Aisha' }],
    ['wpr_draft', { status: 'draft', studentName: 'Hidden' }],
  ])

  const handler = createPublicReportHandler({
    getFirestore: () => createFakePublicFirestore(links, reports),
    now: () => new Date('2027-01-10T00:00:00.000Z'),
  })

  assert.equal((await handler({ httpMethod: 'POST', queryStringParameters: { token: valid.rawToken } })).statusCode, 405)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: {} })).statusCode, 400)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { token: 'too-short' } })).statusCode, 404)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { token: generateSecureLinkToken().rawToken } })).statusCode, 404)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { token: revoked.rawToken } })).statusCode, 410)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { token: expired.rawToken } })).statusCode, 410)
  assert.equal((await handler({ httpMethod: 'GET', queryStringParameters: { token: draftLink.rawToken } })).statusCode, 410)

  const strictHandler = createPublicReportHandler({
    getFirestore: () => createFakePublicFirestore(links, reports),
    now: () => new Date('2027-01-10T00:00:00.000Z'),
    rateLimiter: createRateLimiter({ maxRequests: 1, windowMs: 60000 }),
  })
  assert.equal((await strictHandler({ httpMethod: 'GET', headers: { 'x-nf-client-connection-ip': '9.9.9.9' }, queryStringParameters: { token: valid.rawToken } })).statusCode, 200)
  assert.equal((await strictHandler({ httpMethod: 'GET', headers: { 'x-nf-client-connection-ip': '9.9.9.9' }, queryStringParameters: { token: valid.rawToken } })).statusCode, 429)
})
