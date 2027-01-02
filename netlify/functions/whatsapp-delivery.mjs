import { FieldValue } from 'firebase-admin/firestore'
import { authorizePulseUser, getPulseFirestore, getReadOnlyPortalDatabase } from '../functions-shared/portal-access.mjs'
import { readPortalStudents } from '../functions-shared/student-data.mjs'
import { createWhatsAppDeliveryHandler } from '../functions-shared/whatsapp-delivery-handler.mjs'

async function readSingleStudentContact(sourceStudentKey) {
  const database = getReadOnlyPortalDatabase()
  const snapshot = await database.ref('students').child(sourceStudentKey).once('value')
  const record = snapshot.val()
  if (!record || typeof record !== 'object') return null
  return record.parent_whatsapp ?? record.contact ?? null
}

export const handler = createWhatsAppDeliveryHandler({
  authorize: authorizePulseUser,
  getFirestore: getPulseFirestore,
  readStudents: () => readPortalStudents(getReadOnlyPortalDatabase()),
  readStudentContact: readSingleStudentContact,
  serverTimestamp: FieldValue.serverTimestamp,
  fallbackOrigin: process.env.URL || '',
})
