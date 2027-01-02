import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDeliveryId,
  buildPublicReportUrl,
  buildWhatsAppClickToChatUrl,
  buildWhatsAppMessage,
  computeLinkExpiryIso,
  generateSecureLinkToken,
  hashSecureLinkToken,
  isValidSecureTokenFormat,
  normalizePakistaniPhone,
  projectPublicParentReport,
} from '../netlify/functions-shared/whatsapp-utils.mjs'
import { canTransitionDeliveryStatus } from '../netlify/functions-shared/whatsapp-delivery-config.mjs'

test('normalizes valid Pakistani mobile numbers into international format', () => {
  for (const input of [
    '03001234567',
    '0300-1234567',
    '0300 123 4567',
    '(0300) 123-4567',
    '+923001234567',
    '+92 300 1234567',
    '923001234567',
    '00923001234567',
  ]) {
    const result = normalizePakistaniPhone(input)
    assert.equal(result.valid, true, `expected valid for ${input}`)
    assert.equal(result.normalized, '923001234567')
    assert.equal(result.masked, '+92 3** *** 4567')
  }
})

test('rejects invalid, landline, empty, or malformed phone numbers', () => {
  for (const input of [
    '',
    null,
    undefined,
    '04235761234', // landline
    '0300123456', // too short
    '030012345678', // too long
    '0300abc4567', // letters
    '+14155551234', // non-Pakistani
    '+03001234567', // invalid +03 prefix
    '021-111-222-333', // landline
  ]) {
    const result = normalizePakistaniPhone(input)
    assert.equal(result.valid, false, `expected invalid for ${String(input)}`)
    assert.equal(result.normalized, null)
    assert.equal(result.masked, null)
    assert.ok(result.error)
  }
})

test('builds personalized WhatsApp message and properly encoded Click-to-Chat URL', () => {
  const message = buildWhatsAppMessage({
    studentName: 'Aisha Khan',
    studentId: 'TF-001',
    courseName: 'Web Development',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    secureReportUrl: 'https://pulse.example.com/parent-report?token=abc_123',
  })
  assert.match(message, /Assalam-o-Alaikum/)
  assert.match(message, /Student: Aisha Khan/)
  assert.match(message, /Student ID: TF-001/)
  assert.match(message, /Course: Web Development/)
  assert.match(message, /2027-01-04 – 2027-01-10/)
  assert.match(message, /https:\/\/pulse\.example\.com\/parent-report\?token=abc_123/)
  assert.match(message, /TechFlex Institute/)

  const url = buildWhatsAppClickToChatUrl('0300-1234567', message)
  assert.ok(url.startsWith('https://wa.me/923001234567?text='))
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('text'), message)

  assert.throws(() => buildWhatsAppClickToChatUrl('invalid', message))
})

test('generates cryptographically strong tokens and stores only SHA-256 hashes', () => {
  const a = generateSecureLinkToken()
  const b = generateSecureLinkToken()

  assert.notEqual(a.rawToken, b.rawToken)
  assert.notEqual(a.tokenHash, a.rawToken)
  assert.ok(isValidSecureTokenFormat(a.rawToken))
  assert.equal(hashSecureLinkToken(a.rawToken), a.tokenHash)
  assert.equal(hashSecureLinkToken('short'), null)
  assert.equal(buildDeliveryId('wpr_1'), buildDeliveryId('wpr_1'))
  assert.notEqual(buildDeliveryId('wpr_1'), buildDeliveryId('wpr_2'))

  const expiry = computeLinkExpiryIso(new Date('2027-01-01T00:00:00.000Z'), 14)
  assert.equal(expiry, '2027-01-15T00:00:00.000Z')
  assert.equal(
    buildPublicReportUrl('https://pulse.techflex.edu/some/path', a.rawToken),
    `https://pulse.techflex.edu/parent-report?token=${encodeURIComponent(a.rawToken)}`,
  )
})

test('strips internal metadata and contact numbers from public parent report projection', () => {
  const projected = projectPublicParentReport({
    reportId: 'wpr_secret',
    sourceStudentKey: 'stu-secret',
    sourceEnrollmentKey: 'enr-secret',
    createdBy: 'uid-secret',
    approvedBy: 'admin-secret',
    contact: '+923001234567',
    studentName: 'Bilal',
    studentId: 'TF-02',
    courseName: 'Python',
    timeslot: 'Evening',
    weekStartDate: '2027-01-04',
    weekEndDate: '2027-01-10',
    performanceSummary: {
      totalAssessments: 2,
      presentAssessments: 1,
      absentAssessments: 1,
      averagePercentage: 80,
      displayAverage: '80.00%',
    },
    assessmentSummary: [
      {
        assessmentId: 'a-secret',
        resultId: 'r-secret',
        title: 'Quiz 1',
        assessmentType: 'Quiz',
        assessmentDate: '2027-01-05',
        obtainedMarks: 8,
        totalMarks: 10,
        percentage: 80,
        resultStatus: 'present',
        valid: true,
        remarks: 'Good',
      },
      {
        title: 'Lab 1',
        resultStatus: 'absent',
        obtainedMarks: 99, // defensively cleared
        percentage: 99,
        valid: true,
        remarks: '',
      },
    ],
    instructorFeedback: 'Well done.',
  }, '2027-02-01T00:00:00.000Z')

  assert.equal(projected.reportId, undefined)
  assert.equal(projected.sourceStudentKey, undefined)
  assert.equal(projected.createdBy, undefined)
  assert.equal(projected.contact, undefined)
  assert.equal(projected.assessmentSummary[0].assessmentId, undefined)
  assert.equal(projected.assessmentSummary[1].obtainedMarks, null)
  assert.equal(projected.assessmentSummary[1].percentage, null)
  assert.equal(projected.expiresAt, '2027-02-01T00:00:00.000Z')
})

test('validates delivery status transition rules', () => {
  assert.equal(canTransitionDeliveryStatus('pending', 'pdf_generated'), true)
  assert.equal(canTransitionDeliveryStatus('pdf_generated', 'whatsapp_opened'), true)
  assert.equal(canTransitionDeliveryStatus('whatsapp_opened', 'manually_confirmed'), true)
  assert.equal(canTransitionDeliveryStatus('manually_confirmed', 'pending'), false)
  assert.equal(canTransitionDeliveryStatus('manually_confirmed', 'failed'), false)
  assert.equal(canTransitionDeliveryStatus('failed', 'pending'), true)
  assert.equal(canTransitionDeliveryStatus('failed', 'manually_confirmed'), false)
})
