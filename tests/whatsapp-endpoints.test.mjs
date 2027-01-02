import test from 'node:test'
import assert from 'node:assert/strict'
import { handler as whatsappHandler } from '../netlify/functions/whatsapp-delivery.mjs'
import { handler as publicReportHandler } from '../netlify/functions/public-report.mjs'

test('deployed WhatsApp and public report functions reject invalid requests cleanly', async () => {
  assert.equal((await whatsappHandler({ httpMethod: 'GET', headers: {} })).statusCode, 401)
  const unsupportedWa = await whatsappHandler({ httpMethod: 'DELETE', headers: {} })
  assert.equal(unsupportedWa.statusCode, 405)
  assert.equal(unsupportedWa.headers.allow, 'GET, POST')

  assert.equal((await publicReportHandler({ httpMethod: 'POST', queryStringParameters: {} })).statusCode, 405)
  assert.equal((await publicReportHandler({ httpMethod: 'GET', queryStringParameters: {} })).statusCode, 400)
})
