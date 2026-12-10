import { useEffect, useState, type FormEvent } from 'react'
import { FirebaseError } from 'firebase/app'
import { ArrowLeft, LoaderCircle, LockKeyhole, LogIn } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAdminAuth } from '../contexts/AdminAuthContext'

function authErrorMessage(error: unknown): string {
  if (!(error instanceof FirebaseError)) return error instanceof Error ? error.message : 'No se pudo completar el acceso.'
  switch (error.code) {
    case 'auth/popup-closed-by-user': return 'Se cerró la ventana de Google antes de terminar. Puedes volver a intentarlo.'
    case 'auth/cancelled-popup-request': return 'Se canceló la ventana anterior de Google. Vuelve a intentarlo.'
    case 'auth/popup-blocked': return 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes para este sitio e inténtalo de nuevo.'
    case 'auth/unauthorized-domain': return 'Este dominio no está autorizado en Firebase Authentication. Añádelo en Authentication → Settings → Authorized domains.'
    case 'auth/operation-not-allowed': return 'Habilita el proveedor Google en Firebase Console → Authentication → Sign-in method.'
    case 'auth/account-exists-with-different-credential': return 'Este correo ya corresponde a una cuenta creada con otro proveedor. Usa “Vincular Google a mi cuenta existente” para conservar su UID y permisos.'
    case 'auth/credential-already-in-use': return 'Esta cuenta de Google ya está vinculada a otro usuario de Firebase. No se combinaron ni eliminaron cuentas; revisa la migración manual antes de continuar.'
    case 'auth/invalid-credential': return 'No se pudieron validar las credenciales. Comprueba la cuenta e inténtalo otra vez.'
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email': return 'El correo o la contraseña de la cuenta existente no son correctos.'
    case 'auth/network-request-failed': return 'No hay conexión con Firebase Authentication. Revisa la conexión e inténtalo de nuevo.'
    default: return `${error.code}: ${error.message}`
  }
}

export function AdminLoginPage() {
  const { status, signInWithGoogle, linkGoogleToExistingAccount, signOutUser, user, verificationError } = useAdminAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isLinking, setIsLinking] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    if (status !== 'admin' || isLinking) return
    const from = (location.state as { from?: string } | null)?.from
    navigate(from === '/billing' || (from?.startsWith('/admin/') && from !== '/admin/login') ? from : '/admin', { replace: true })
  }, [isLinking, location.state, navigate, status])

  async function handleGoogleSignIn() {
    if (isSubmitting) return
    setErrorMessage('')
    setSuccessMessage('')
    setIsSubmitting(true)
    try {
      await signInWithGoogle()
    } catch (error) {
      setErrorMessage(authErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleLinkGoogle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isLinking) return
    setErrorMessage('')
    setSuccessMessage('')
    setIsLinking(true)
    try {
      await linkGoogleToExistingAccount(email.trim(), password)
      setPassword('')
      setSuccessMessage('Google quedó vinculado a la cuenta existente. Se conserva su UID y su permiso administrativo.')
    } catch (error) {
      setErrorMessage(authErrorMessage(error))
    } finally {
      setIsLinking(false)
    }
  }

  const isUnavailable = status === 'unavailable'
  const isBusy = isSubmitting || isLinking || status === 'checking-role'

  return (
    <section className="admin-login-page page-shell" aria-labelledby="admin-login-title">
      <div className="admin-login-card">
        <div className="admin-login-icon" aria-hidden="true"><LockKeyhole size={21} /></div>
        <p className="eyebrow">ZENT / ESPACIO PRIVADO</p>
        <h1 id="admin-login-title">Acceso administrativo</h1>
        <p className="admin-login-intro">Continúa con Google. Solo las cuentas autorizadas en Firestore pueden entrar al panel.</p>

        {status === 'not-admin' && <div className="admin-message admin-message-error" role="alert"><strong>Esta cuenta de Google no tiene acceso administrativo.</strong><span>Iniciar sesión no concede permisos. UID de Google para autorizar manualmente:</span>{user && <code className="admin-uid-value">{user.uid}</code>}<button type="button" onClick={() => { void signOutUser(); setErrorMessage(''); setSuccessMessage('') }}>Cerrar sesión y usar otra cuenta</button></div>}
        {status === 'error' && <div className="admin-message admin-message-error" role="alert"><strong>No se pudieron verificar los permisos en Firestore.</strong><span className="admin-firestore-error">{verificationError ?? 'No se recibió detalle del error.'}</span><span>Comprueba que las reglas desplegadas permitan leer únicamente el documento admins/UID de la sesión.</span></div>}
        {isUnavailable && <div className="admin-message admin-message-error" role="alert">Firebase no está configurado para este entorno. Completa las variables VITE_FIREBASE_* requeridas.</div>}
        {errorMessage && <div className="admin-message admin-message-error" role="alert">{errorMessage}</div>}
        {successMessage && <div className="admin-message admin-message-success" role="status">{successMessage}</div>}

        <button className="button button-dark admin-submit google-submit" type="button" onClick={() => void handleGoogleSignIn()} disabled={isBusy || isUnavailable || status === 'initializing'}>
          {isSubmitting ? <><LoaderCircle className="admin-spinner" size={18} /> Conectando con Google…</> : <><LogIn size={18} /> Continuar con Google</>}
        </button>
        <p className="admin-login-footnote">La tienda no ofrece registro público. Google puede crear una identidad de Firebase si se usa una cuenta nueva; eso no concede permisos del panel. Para evitar por completo nuevas identidades OAuth se requiere una restricción del lado servidor.</p>

        <details className="admin-first-access">
          <summary>¿Es tu primer acceso o estás migrando la cuenta actual?</summary>
          <ol>
            <li>Habilita Google en Firebase Console → Authentication → Sign-in method. Autoriza también el dominio del sitio en <strong>Authorized domains</strong>.</li>
            <li>Continúa con Google. Si es una cuenta nueva, copia su UID aquí y crea manualmente <code>admins/UID</code> en Firestore con <code>role: "admin"</code>.</li>
            <li>Si quieres conservar los permisos del usuario existente, usa la opción de vinculación de abajo antes de autorizar otro UID.</li>
          </ol>
          <p>La tienda pública no requiere autenticación. Este permiso solo controla el panel administrativo.</p>
        </details>

        <details className="admin-link-existing">
          <summary>Vincular Google a mi cuenta existente (migración única)</summary>
          <p>Inicia sesión con las credenciales actuales; luego confirma la cuenta Google en la ventana emergente. El vínculo conserva el UID existente y no borra ni deshabilita el proveedor anterior.</p>
          <form className="admin-login-form" onSubmit={(event) => void handleLinkGoogle(event)}>
            <label htmlFor="legacy-email">Correo de la cuenta existente</label>
            <input id="legacy-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} disabled={isBusy} />
            <label htmlFor="legacy-password">Contraseña actual</label>
            <input id="legacy-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} disabled={isBusy} />
            <button className="button button-outline admin-link-submit" type="submit" disabled={isBusy || isUnavailable}>{isLinking ? <><LoaderCircle className="admin-spinner" size={16} /> Vinculando…</> : 'Verificar cuenta y vincular Google'}</button>
          </form>
        </details>

        <Link className="admin-back-link" to="/"><ArrowLeft size={15} /> Volver a ZENT Studio</Link>
      </div>
    </section>
  )
}
