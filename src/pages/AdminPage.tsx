import { useEffect, useState } from 'react'
import { ArrowRight, Boxes, Eye, Layers3, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { getProductCounts } from '../services/products'
import type { ProductCounts } from '../types/product'

export function AdminPage() {
  const [counts, setCounts] = useState<ProductCounts | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { let cancelled = false; void getProductCounts().then((result) => { if (!cancelled) setCounts(result) }).catch(() => { if (!cancelled) setError('No se pudieron consultar las estadísticas de Firestore.') }); return () => { cancelled = true } }, [])
  return <section className="admin-dashboard page-shell" aria-labelledby="admin-heading"><p className="eyebrow">ZENT / ADMINISTRACIÓN</p><h1 id="admin-heading">Panel de control</h1><p className="admin-dashboard-intro">Resumen en tiempo real del catálogo de ZENT 3D Prints.</p>
    {error && <p className="admin-form-message" role="alert">{error}</p>}
    <div className="admin-stat-grid" aria-live="polite">{[{ label: 'Productos', value: counts?.total, icon: Boxes }, { label: 'Publicados', value: counts?.published, icon: Eye }, { label: 'Borradores y ocultos', value: counts?.unpublished, icon: Layers3 }, { label: 'Destacados', value: counts?.featured, icon: Star }].map(({ label, value, icon: Icon }) => <article className="admin-stat-card" key={label}><Icon size={19} /><span>{label}</span><strong>{value ?? '—'}</strong></article>)}</div>
    <Link className="admin-destination-card" to="/admin/products"><span className="admin-destination-icon"><Boxes size={22} /></span><span><strong>Administrar productos</strong><small>Crear, editar, publicar u ocultar productos.</small></span><ArrowRight size={18} /></Link>
  </section>
}
