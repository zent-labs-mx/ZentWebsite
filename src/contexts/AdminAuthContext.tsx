import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { GoogleAuthProvider, linkWithPopup, onAuthStateChanged, signInWithEmailAndPassword, signInWithPopup, signOut, type User } from 'firebase/auth'
import { FirebaseError } from 'firebase/app'
import { firebaseAuth } from '../services/firebase'
import { hasAdminAccess } from '../services/adminAccess'

export type AdminAuthStatus = 'initializing' | 'checking-role' | 'signed-out' | 'admin' | 'not-admin' | 'error' | 'unavailable'

interface AdminAuthState {
  user: User | null
  status: AdminAuthStatus
  verificationError: string | null
}

interface AdminAuthContextValue extends AdminAuthState {
  signInWithGoogle: () => Promise<void>
  linkGoogleToExistingAccount: (email: string, password: string) => Promise<void>
  signOutUser: () => Promise<void>
}

function describeError(error: unknown): string {
  if (error instanceof FirebaseError) return `${error.code}: ${error.message}`
  return error instanceof Error ? error.message : 'Error desconocido al verificar permisos.'
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null)

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AdminAuthState>({
    user: null,
    status: 'initializing',
    verificationError: null,
  })

  useEffect(() => {
    if (!firebaseAuth) {
      setAuthState({ user: null, status: 'unavailable', verificationError: null })
      return
    }

    let isMounted = true
    let eventSequence = 0
    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
      const currentSequence = ++eventSequence
      if (!user) {
        setAuthState({ user: null, status: 'signed-out', verificationError: null })
        return
      }

      setAuthState({ user, status: 'checking-role', verificationError: null })
      void hasAdminAccess(user).then((isAdmin) => {
        if (isMounted && currentSequence === eventSequence) {
          setAuthState({ user, status: isAdmin ? 'admin' : 'not-admin', verificationError: null })
        }
      }).catch((error: unknown) => {
        if (isMounted && currentSequence === eventSequence) {
          // Fail closed: never expose the panel if the role could not be verified.
          setAuthState({ user, status: 'error', verificationError: describeError(error) })
        }
      })
    }, () => {
      if (isMounted) setAuthState({ user: null, status: 'error', verificationError: 'Firebase Authentication no pudo restaurar la sesión.' })
    })

    return () => {
      isMounted = false
      eventSequence += 1
      unsubscribe()
    }
  }, [])

  const signInWithGoogle = useCallback(async () => {
    if (!firebaseAuth) throw new Error('Firebase no está configurado.')
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    await signInWithPopup(firebaseAuth, provider)
  }, [])

  const linkGoogleToExistingAccount = useCallback(async (email: string, password: string) => {
    if (!firebaseAuth) throw new Error('Firebase no está configurado.')
    // Explicit one-time migration path: linking preserves the existing Firebase UID
    // and therefore its admins/{uid} authorization document.
    const existingAccount = await signInWithEmailAndPassword(firebaseAuth, email, password)
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    await linkWithPopup(existingAccount.user, provider)
  }, [])

  const signOutUser = useCallback(async () => {
    if (!firebaseAuth) {
      setAuthState({ user: null, status: 'signed-out', verificationError: null })
      return
    }
    await signOut(firebaseAuth)
    setAuthState({ user: null, status: 'signed-out', verificationError: null })
  }, [])

  const value = useMemo(() => ({ ...authState, signInWithGoogle, linkGoogleToExistingAccount, signOutUser }), [authState, signInWithGoogle, linkGoogleToExistingAccount, signOutUser])
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext)
  if (!context) throw new Error('useAdminAuth debe usarse dentro de AdminAuthProvider.')
  return context
}
