import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom'
import { useEffect } from 'react'

export function RouteErrorPage() {
  const error = useRouteError()
  const message = isRouteErrorResponse(error)
    ? `La página respondió con el error ${error.status}.`
    : error instanceof Error && /dynamically imported module|importing a module script/i.test(error.message)
      ? 'No se pudo cargar un módulo de la aplicación. Comprueba que el servidor local siga ejecutándose e inténtalo de nuevo.'
      : 'Ocurrió un error al cargar esta página. Inténtalo de nuevo.'

  useEffect(() => {
    if (import.meta.env.DEV) console.error('[ZENT router] route rendering failed', error)
  }, [error])

  return (
    <main className="route-error page-shell" role="alert">
      <p className="eyebrow">ZENT / ERROR</p>
      <h1>No se pudo cargar esta página</h1>
      <p>{message}</p>
      <div className="route-error-actions">
        <button className="button button-dark" type="button" onClick={() => window.location.reload()}>Reintentar</button>
        <Link className="button button-outline" to="/">Volver al inicio</Link>
      </div>
    </main>
  )
}
