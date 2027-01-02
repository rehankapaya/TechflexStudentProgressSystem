import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchPulseFunction } from '../src/services/pulseFunctionClient.js'

test('refreshes the Pulse ID token and sends it as a bearer token', async () => {
  const calls = []
  const result = await fetchPulseFunction(
    'courses-batches',
    { getIdToken: async (forceRefresh) => {
      calls.push(`token:${forceRefresh}`)
      return 'fresh-token'
    } },
    'course and batch data',
    async (url, options) => {
      calls.push({ url, options })
      return { ok: true, json: async () => ({ courses: [], batches: [] }) }
    },
  )

  assert.deepEqual(result, { courses: [], batches: [] })
  assert.equal(calls[0], 'token:true')
  assert.equal(calls[1].url, '/.netlify/functions/courses-batches')
  assert.equal(calls[1].options.headers.Authorization, 'Bearer fresh-token')
})

test('supports authenticated JSON writes for Netlify functions', async () => {
  let request
  await fetchPulseFunction(
    'assessments',
    { getIdToken: async () => 'fresh-token' },
    'assessment data',
    async (url, options) => {
      request = { url, options }
      return { ok: true, json: async () => ({ assessmentId: 'a1' }) }
    },
    { method: 'POST', body: { title: 'Quiz' } },
  )

  assert.equal(request.url, '/.netlify/functions/assessments')
  assert.equal(request.options.method, 'POST')
  assert.equal(request.options.headers.Authorization, 'Bearer fresh-token')
  assert.equal(request.options.headers['content-type'], 'application/json')
  assert.deepEqual(JSON.parse(request.options.body), { title: 'Quiz' })
})

test('surfaces safe API and malformed-response errors', async () => {
  await assert.rejects(
    fetchPulseFunction('courses-batches', null, 'course and batch data', async () => assert.fail('No request without a user')),
    /Sign in to TechFlex Pulse/,
  )
  await assert.rejects(
    fetchPulseFunction('courses-batches', { getIdToken: async () => 'token' }, 'course and batch data', async () => ({
      ok: false,
      json: async () => ({ error: 'Authorization required.' }),
    })),
    /Authorization required/,
  )
  await assert.rejects(
    fetchPulseFunction('courses-batches', { getIdToken: async () => 'token' }, 'course and batch data', async () => ({
      ok: true,
      json: async () => { throw new Error('not JSON') },
    })),
    /invalid response/,
  )
})
