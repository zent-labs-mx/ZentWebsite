import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAdminAuth } from '../../contexts/AdminAuthContext'

function AccessStatus({ title, message }: { title: string; message: string }) {
  return <section className="admin-state page-shell" role="status"><p className="eyebrow">ZENT / ADMIN</p><h1>{title}</h1><p>{message}</p><Link className="button button-dark" to="/admin/login">Ir al acceso administrativo</Link></section>
}

export function RequireAdmin() {
  const { status, signOutUser, user, verificationError } = useAdminAuth()
  const location = useLocation()

  if (status === 'initializing' || status === 'checking-role') {
    return <AccessStatus title="Verificando acceso…" message="Comprobamos tu sesión y tus permisos antes de cargar el panel." />
  }
  if (status === 'signed-out') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />
  }
  if (status === 'admin') return <Outlet />
  if (status === 'not-admin') {
    return <section className="admin-state page-shell" role="alert"><p className="eyebrow">ZENT / ACCESO RESTRINGIDO</p><h1>Esta cuenta no tiene permisos de administración.</h1><p>La sesión está iniciada, pero no encontramos un permiso activo para esta cuenta.</p>{user && <p className="admin-uid"><span>UID para habilitación manual</span><code>{user.uid}</code></p>}<button className="button button-dark" type="button" onClick={() => void signOutUser()}>Cerrar sesión</button></section>
  }
  if (status === 'unavailable') {
    return <AccessStatus title="Firebase no está configurado" message="Configura las variables VITE_FIREBASE_* necesarias en el entorno para habilitar el acceso." />
  }
  return <AccessStatus title="No pudimos verificar tus permisos" message={`Firestore: ${verificationError ?? 'error desconocido'}. El panel permanece bloqueado hasta que se pueda consultar tu documento admins/{uid}.`} />
}
