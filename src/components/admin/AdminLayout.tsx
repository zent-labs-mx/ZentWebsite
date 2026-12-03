import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { useAdminAuth } from '../../contexts/AdminAuthContext'

export function AdminLayout() {
  const { user, signOutUser } = useAdminAuth()
  const navigate = useNavigate()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  async function handleSignOut() {
    setIsSigningOut(true)
    setSignOutError('')
    try {
      await signOutUser()
      navigate('/admin/login', { replace: true })
    } catch {
      setSignOutError('No se pudo cerrar la sesión. Inténtalo de nuevo.')
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <div className="admin-layout">
      <div className="admin-toolbar page-shell">
        <div><span className="admin-toolbar-label">PANEL PRIVADO</span><span className="admin-user-email">{user?.email ?? 'Administrador'}</span></div>
        <button className="admin-signout" type="button" onClick={() => void handleSignOut()} disabled={isSigningOut}><LogOut size={16} />{isSigningOut ? 'Cerrando…' : 'Cerrar sesión'}</button>
      </div>
      {signOutError && <p className="admin-signout-error page-shell" role="alert">{signOutError}</p>}
      <nav className="admin-subnav page-shell" aria-label="Navegación administrativa">
        <NavLink to="/admin" end>Resumen</NavLink>
        <NavLink to="/admin/products">Productos</NavLink>
        <NavLink to="/admin/categories">Categorías</NavLink>
        <Link to="/3dprints">Ver tienda ↗</Link>
      </nav>
      <Outlet />
    </div>
  )
}
