import {
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { auth, db, isFirebaseConfigured } from './firebase'

function ensureFirebaseConfigured() {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase is not configured. Add the TechFlex Pulse project values to your local .env file.')
  }
}

export async function signIn(email, password) {
  ensureFirebaseConfigured()
  return signInWithEmailAndPassword(auth, email.trim(), password)
}

export async function signOutUser() {
  ensureFirebaseConfigured()
  return signOut(auth)
}

export async function sendPasswordReset(email) {
  ensureFirebaseConfigured()
  return sendPasswordResetEmail(auth, email.trim())
}

export function subscribeToAuth(callback, onError) {
  if (!isFirebaseConfigured) {
    callback(null)
    return () => {}
  }
  return onAuthStateChanged(auth, callback, onError)
}

export async function getUserProfile(uid) {
  ensureFirebaseConfigured()
  const profileSnapshot = await getDoc(doc(db, 'users', uid))
  if (!profileSnapshot.exists()) return null
  return { uid, ...profileSnapshot.data() }
}

export function getAuthErrorMessage(error) {
  const messages = {
    'auth/invalid-credential': 'The email or password is incorrect.',
    'auth/user-not-found': 'No account was found for this email.',
    'auth/wrong-password': 'The email or password is incorrect.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'auth/user-disabled': 'This account has been disabled. Contact your administrator.',
  }
  return messages[error?.code] || error?.message || 'Something went wrong. Please try again.'
}
