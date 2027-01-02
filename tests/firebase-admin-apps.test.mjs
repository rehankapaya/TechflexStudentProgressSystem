import test from 'node:test'
import assert from 'node:assert/strict'
import { createFirebaseAdminApps } from '../netlify/functions-shared/firebase-admin-apps.mjs'

test('initializes Pulse and portal apps with one service-account credential', () => {
  const serviceAccount = {
    project_id: 'student-progress-system-71bf3',
    client_email: 'pulse-admin@example.test',
    private_key: 'test-only',
  }
  const credential = { credential: 'shared-test-credential' }
  const initializedApps = []
  let credentialCreations = 0

  const adminApps = createFirebaseAdminApps({
    serviceAccount,
    createCredential: (account) => {
      credentialCreations += 1
      assert.equal(account, serviceAccount)
      return credential
    },
    getApps: () => initializedApps,
    initializeApp: (options, name) => {
      const app = { name, options }
      initializedApps.push(app)
      return app
    },
  })

  const pulseApp = adminApps.getPulseApp()
  const portalApp = adminApps.getPortalApp()

  assert.equal(pulseApp.name, 'student-progress-system-auth')
  assert.equal(pulseApp.options.projectId, 'student-progress-system-71bf3')
  assert.equal(Object.hasOwn(pulseApp.options, 'databaseURL'), false)

  assert.equal(portalApp.name, 'techflex-management-portal')
  assert.equal(portalApp.options.projectId, 'techflexmanagementsystem')
  assert.equal(portalApp.options.databaseURL, 'https://techflexmanagementsystem-default-rtdb.firebaseio.com/')
  assert.equal(portalApp.options.credential, credential)
  assert.equal(pulseApp.options.credential, credential)
  assert.equal(credentialCreations, 1)

  assert.equal(adminApps.getPulseApp(), pulseApp)
  assert.equal(adminApps.getPortalApp(), portalApp)
  assert.equal(initializedApps.length, 2)
})
