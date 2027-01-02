import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { getAuthErrorMessage, getUserProfile, sendPasswordReset, signIn, signOutUser, subscribeToAuth } from '../services/authService'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  useEffect(() => subscribeToAuth(async (firebaseUser) => {
    if (!firebaseUser) {
      setUser(null)
      setLoading(false)
      return
    }

    setAuthError('')
    setLoading(true)
    try {
      const profile = await getUserProfile(firebaseUser.uid)
      if (!profile || profile.isActive !== true || !['admin', 'instructor'].includes(profile.role)) {
        setUser(null)
        setAuthError('Your account is not authorized for TechFlex Pulse. Contact an administrator.')
        await signOutUser()
        return
      }
      setUser({ ...profile, email: profile.email || firebaseUser.email })
    } catch (error) {
      setUser(null)
      setAuthError(getAuthErrorMessage(error))
      await signOutUser().catch(() => {})
    } finally {
      setLoading(false)
    }
  }, (error) => {
    setAuthError(getAuthErrorMessage(error))
    setLoading(false)
  }), [])

  const login = useCallback(async (email, password) => {
    setAuthError('')
    try {
      await signIn(email, password)
    } catch (error) {
      throw new Error(getAuthErrorMessage(error), { cause: error })
    }
  }, [])

  const logout = useCallback(async () => {
    await signOutUser()
    setUser(null)
    setAuthError('')
  }, [])

  const resetPassword = useCallback(async (email) => {
    try {
      await sendPasswordReset(email)
    } catch (error) {
      throw new Error(getAuthErrorMessage(error), { cause: error })
    }
  }, [])

  const value = useMemo(() => ({ user, loading, authError, login, logout, resetPassword }), [user, loading, authError, login, logout, resetPassword])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
