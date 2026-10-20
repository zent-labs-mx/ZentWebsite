import { Outlet } from 'react-router-dom'
import { AdminAuthProvider } from '../../contexts/AdminAuthContext'

export function AdminRootLayout() {
  return <AdminAuthProvider><Outlet /></AdminAuthProvider>
}
