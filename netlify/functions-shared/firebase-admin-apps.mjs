export const PULSE_PROJECT_ID = 'student-progress-system-71bf3'
export const PORTAL_PROJECT_ID = 'techflexmanagementsystem'
export const PORTAL_DATABASE_URL = 'https://techflexmanagementsystem-default-rtdb.firebaseio.com/'

export function createFirebaseAdminApps({ serviceAccount, createCredential, getApps, initializeApp }) {
  const credential = createCredential(serviceAccount)

  function getOrInitializeApp(name, projectId, databaseURL) {
    const existingApp = getApps().find((app) => app.name === name)
    if (existingApp) return existingApp

    return initializeApp({
      credential,
      projectId,
      ...(databaseURL ? { databaseURL } : {}),
    }, name)
  }

  return {
    getPulseApp: () => getOrInitializeApp('student-progress-system-auth', PULSE_PROJECT_ID),
    getPortalApp: () => getOrInitializeApp('techflex-management-portal', PORTAL_PROJECT_ID, PORTAL_DATABASE_URL),
  }
}
