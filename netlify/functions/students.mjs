import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getDatabase } from 'firebase-admin/database'
import { getFirestore } from 'firebase-admin/firestore'
import { createFirebaseAdminApps, PORTAL_DATABASE_URL, PULSE_PROJECT_ID } from '../functions-shared/firebase-admin-apps.mjs'
import { createPulseAuthorizer } from '../functions-shared/pulse-auth.mjs'
import { readPortalStudents as readStudentsFromDatabase } from '../functions-shared/student-data.mjs'
import { createStudentsHandler } from '../functions-shared/students-handler.mjs'

let firebaseAdminApps

function getFirebaseAdminApps() {
  if (firebaseAdminApps) return firebaseAdminApps

  const projectId = process.env.PULSE_FIREBASE_PROJECT_ID
  if (projectId !== PULSE_PROJECT_ID) {
    throw configurationError(
      'PULSE_FIREBASE_PROJECT_ID_MISMATCH',
      `PULSE_FIREBASE_PROJECT_ID must be ${PULSE_PROJECT_ID}.`,
    )
  }

  const value = process.env.PULSE_FIREBASE_SERVICE_ACCOUNT_JSON
  if (!value) {
    throw configurationError(
      'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON_MISSING',
      'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON is not configured.',
    )
  }

  let serviceAccount
  try {
    serviceAccount = JSON.parse(value)
  } catch {
    throw configurationError(
      'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON_INVALID_JSON',
      'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.',
    )
  }

  if (serviceAccount.project_id !== PULSE_PROJECT_ID
    || !serviceAccount.client_email
    || !serviceAccount.private_key) {
    throw configurationError(
      'PULSE_FIREBASE_SERVICE_ACCOUNT_JSON_PROJECT_MISMATCH',
      `PULSE_FIREBASE_SERVICE_ACCOUNT_JSON must be a service account for ${PULSE_PROJECT_ID}.`,
    )
  }

  firebaseAdminApps = createFirebaseAdminApps({
    serviceAccount,
    createCredential: cert,
    getApps,
    initializeApp,
  })
  return firebaseAdminApps
}

function configurationError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function getPulseApp() {
  return getFirebaseAdminApps().getPulseApp()
}

function getPortalApp() {
  const databaseURL = process.env.PORTAL_FIREBASE_DATABASE_URL
  if (databaseURL !== PORTAL_DATABASE_URL) {
    throw new Error('PORTAL_FIREBASE_DATABASE_URL must point to the TechFlex Management System database.')
  }

  return getFirebaseAdminApps().getPortalApp()
}

async function readPortalStudents() {
  return readStudentsFromDatabase(getDatabase(getPortalApp()))
}

const authorizePulseUser = createPulseAuthorizer({
  getAuthClient: () => {
    try {
      return getAuth(getPulseApp())
    } catch (error) {
      if (typeof error?.code === 'string' && error.code.startsWith('PULSE_')) throw error
      throw configurationError(
        'PULSE_FIREBASE_ADMIN_INITIALIZATION_FAILED',
        'Pulse Firebase Admin could not be initialized.',
      )
    }
  },
  getProfile: async (uid) => {
    const snapshot = await getFirestore(getPulseApp()).collection('users').doc(uid).get()
    return snapshot.exists ? snapshot.data() : null
  },
})

export const handler = createStudentsHandler({
  authorize: authorizePulseUser,
  readStudents: readPortalStudents,
})
