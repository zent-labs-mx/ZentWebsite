import { doc, getDocFromServer } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { firestoreDb } from './firebase'
import { AUTHORIZED_ADMIN_UID } from '../config/admin'

/** Authorization comes only from the server-backed admins/{uid} document. */
export async function hasAdminAccess(user: User): Promise<boolean> {
  if (!firestoreDb) throw new Error('Firebase no está configurado.')
  if (user.uid !== AUTHORIZED_ADMIN_UID) return false
  const adminDocument = await getDocFromServer(doc(firestoreDb, 'admins', user.uid))
  return adminDocument.exists() && adminDocument.get('role') === 'admin'
}
