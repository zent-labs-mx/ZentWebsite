import { doc, getDocFromServer } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { firestoreDb } from './firebase'

/** Authorization comes only from the server-backed admins/{uid} document. */
export async function hasAdminAccess(user: User): Promise<boolean> {
  if (!firestoreDb) throw new Error('Firebase no está configurado.')
  const adminDocument = await getDocFromServer(doc(firestoreDb, 'admins', user.uid))
  return adminDocument.exists() && adminDocument.get('role') === 'admin'
}
