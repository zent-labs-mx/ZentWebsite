import { Navigate, Outlet } from 'react-router-dom';
import { AdminAuthProvider, useAdminAuth } from '../../contexts/AdminAuthContext';
function BillingGate() {
    const { status } = useAdminAuth();
    if (status === 'initializing' || status === 'checking-role')
        return <main className="billing-state">Verificando acceso administrativo…</main>;
    if (status === 'signed-out')
        return <Navigate to="/admin/login" replace state={{ from: '/billing' }}/>;
    if (status === 'not-admin')
        return <main className="billing-state"><h1>Acceso denegado</h1><p>La cuenta está autenticada, pero no tiene el rol admin en admins/{'{uid}'}.</p></main>;
    if (status !== 'admin')
        return <main className="billing-state"><h1>No se pudo verificar el acceso</h1><p>Billing permanece bloqueado hasta que Firebase confirme admins/{'{uid}'}.role.</p></main>;
    return <Outlet />;
}
export function BillingRoot() {
    return <AdminAuthProvider><BillingGate /></AdminAuthProvider>;
}
