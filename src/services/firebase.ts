import { getAuth, type Auth } from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { firebaseApp } from './firebaseApp'

/** Shared Firebase Authentication instance; never initialized in page components. */
export const firebaseAuth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null

/** Shared Cloud Firestore instance used to verify the admins/{uid} allowlist. */
export const firestoreDb: Firestore | null = firebaseApp ? getFirestore(firebaseApp) : null

