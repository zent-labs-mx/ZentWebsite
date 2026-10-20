import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return <section className="simple-page page-shell"><p className="eyebrow">404 / NO ENCONTRADO</p><h1>Esta página aún no toma forma.</h1><Link className="text-link" to="/">Volver al inicio ↗</Link></section>
}
