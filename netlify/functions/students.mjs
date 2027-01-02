import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getDatabase } from 'firebase-admin/database'
import { getFirestore } from 'firebase-admin/firestore'
import { createPulseAuthorizer } from '../functions-shared/pulse-auth.mjs'
import { readPortalStudents as readStudentsFromDatabase } from '../functions-shared/student-data.mjs'
import { createStudentsHandler } from '../functions-shared/students-handler.mjs'

const EXPECTED_PULSE_PROJECT_ID = 'student-progress-system-71bf3'
const PORTAL_PROJECT_ID = 'techflexmanagementsystem'
const PORTAL_DATABASE_URL = 'https://techflexmanagementsystem-default-rtdb.firebaseio.com/'

function readServiceAccount(variableName, expectedProjectId) {
  const value = process.env[variableName]
  if (!value) throw new Error(`${variableName} is not configured.`)

  let serviceAccount
  try {
    serviceAccount = JSON.parse(value)
  } catch {
    throw new Error(`${variableName} must contain valid service-account JSON.`)
  }

  if (serviceAccount.project_id !== expectedProjectId
    || !serviceAccount.client_email
    || !serviceAccount.private_key) {
    throw new Error(`${variableName} must be a service account for ${expectedProjectId}.`)
  }

  return serviceAccount
}

function getOrInitializeApp(name, projectId, credential, databaseURL) {
  const existingApp = getApps().find((app) => app.name === name)
  if (existingApp) return existingApp

  return initializeApp({
    credential: cert(credential),
    projectId,
    ...(databaseURL ? { databaseURL } : {}),
  }, name)
}

function getPulseApp() {
  const projectId = process.env.PULSE_FIREBASE_PROJECT_ID
  if (projectId !== EXPECTED_PULSE_PROJECT_ID) {
    throw new Error(`PULSE_FIREBASE_PROJECT_ID must be ${EXPECTED_PULSE_PROJECT_ID}.`)
  }

  const credential = readServiceAccount('PULSE_FIREBASE_SERVICE_ACCOUNT_JSON', projectId)
  return getOrInitializeApp('student-progress-system-auth', projectId, credential)
}

function getPortalApp() {
  const databaseURL = process.env.PORTAL_FIREBASE_DATABASE_URL
  if (databaseURL !== PORTAL_DATABASE_URL) {
    throw new Error('PORTAL_FIREBASE_DATABASE_URL must point to the TechFlex Management System database.')
  }

  const credential = readServiceAccount('PORTAL_FIREBASE_SERVICE_ACCOUNT_JSON', PORTAL_PROJECT_ID)
  return getOrInitializeApp('techflex-management-portal', PORTAL_PROJECT_ID, credential, databaseURL)
}

async function readPortalStudents() {
  return readStudentsFromDatabase(getDatabase(getPortalApp()))
}

const authorizePulseUser = createPulseAuthorizer({
  verifyIdToken: async (idToken) => getAuth(getPulseApp()).verifyIdToken(idToken),
  getProfile: async (uid) => {
    const snapshot = await getFirestore(getPulseApp()).collection('users').doc(uid).get()
    return snapshot.exists ? snapshot.data() : null
  },
})

export const handler = createStudentsHandler({
  authorize: authorizePulseUser,
  readStudents: readPortalStudents,
})
