import { useCallback, useEffect, useState } from 'react'
import { Check, CircleAlert, Eye, EyeOff, FileSpreadsheet, LoaderCircle, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { getCategories, type ProductCategory } from '../services/categories'
import { deleteProduct, getAdminProductsPage, PRODUCT_PAGE_SIZE, setProductStatus, type ProductCursor } from '../services/products'
import type { Product, ProductStatus } from '../types/product'
import { isDisplayableProductImage } from '../services/productImages'

type StatusFilter = ProductStatus | 'all'
interface LocationState { notice?: string }
const statusLabels: Record<ProductStatus, string> = { draft: 'Borrador', published: 'Publicado', hidden: 'Oculto' }

export function AdminProductsPage() {
  const location = useLocation()
  const [products, setProducts] = useState<Product[]>([])
  const [cursor, setCursor] = useState<ProductCursor>(null)
  const [hasMore, setHasMore] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [categoryId, setCategoryId] = useState('all')
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState((location.state as LocationState | null)?.notice ?? '')
  const [categories, setCategories] = useState<ProductCategory[]>([])
  useEffect(() => { void getCategories({ includeInactive: true }).then(setCategories).catch(() => setCategories([])) }, [])
  const categoryLabel = (id: string) => categories.find((category) => category.id === id)?.label ?? 'Sin categoría'

  const load = useCallback(async (append = false, nextCursor: ProductCursor = null) => {
    setIsLoading(true)
    setError('')
    try {
      const page = await getAdminProductsPage({ search, status, categoryId }, append ? nextCursor : null)
      setProducts((current) => append ? [...current, ...page.products] : page.products)
      setCursor(page.cursor)
      setHasMore(page.hasMore)
    } catch {
      setError('No se pudo consultar Firestore. Comprueba tu conexión, las reglas y los índices del proyecto.')
    } finally { setIsLoading(false) }
  }, [search, status, categoryId])

  useEffect(() => { const timer = window.setTimeout(() => { void load() }, 250); return () => window.clearTimeout(timer) }, [load])

  async function updateStatus(product: Product, nextStatus: ProductStatus) {
    setBusyId(product.id); setError(''); setNotice('')
    try { await setProductStatus(product.id, nextStatus); setNotice(`“${product.name}” ahora está ${statusLabels[nextStatus].toLocaleLowerCase('es-MX')}.`); await load() }
    catch { setError('No se pudo cambiar el estado del producto. Revisa permisos y conexión.') }
    finally { setBusyId('') }
  }

  async function removeProduct(product: Product) {
    const confirmed = window.confirm(`¿Eliminar “${product.name}” permanentemente? Se eliminarán sus datos y referencias de imagen del catálogo. Si el producto se usa en otro sistema o historial, es preferible ocultarlo.`)
    if (!confirmed) return
    setBusyId(product.id); setError(''); setNotice('')
    try { await deleteProduct(product.id); setNotice(`“${product.name}” se eliminó.`); await load() }
    catch { setError('No se pudo eliminar el producto. Revisa permisos y conexión.') }
    finally { setBusyId('') }
  }

  const empty = !isLoading && !error && products.length === 0
  return <section className="admin-dashboard page-shell admin-products-page" aria-labelledby="admin-products-heading">
    <div className="admin-list-head"><div><p className="eyebrow">ZENT / CATÁLOGO</p><h1 id="admin-products-heading">Productos</h1><p className="admin-dashboard-intro">Administra las piezas que aparecen en ZENT 3D Prints.</p></div><div className="admin-product-header-actions"><Link className="button button-outline" to="/admin/products/import"><FileSpreadsheet size={17} /> Importar productos CSV</Link><Link className="button button-dark" to="/admin/products/new"><Plus size={17} /> Nuevo producto</Link></div></div>
    {notice && <p className="admin-success" role="status"><Check size={17} />{notice}<button type="button" aria-label="Cerrar aviso" onClick={() => setNotice('')}>×</button></p>}
    {error && <p className="admin-form-message" role="alert"><CircleAlert size={17} />{error}</p>}
    <div className="admin-product-filters"><label className="admin-search"><Search size={17} /><span className="sr-only">Buscar por nombre o SKU</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar nombre o SKU" /></label><label><span className="sr-only">Filtrar por estado</span><select value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)}><option value="all">Todos los estados</option><option value="published">Publicado</option><option value="draft">Borrador</option><option value="hidden">Oculto</option></select></label><label><span className="sr-only">Filtrar por categoría</span><select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="all">Todas las categorías</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></label><span className="admin-list-count">{products.length}{hasMore ? '+' : ''} en esta vista</span></div>
    {isLoading && <p className="admin-loading" role="status"><LoaderCircle className="admin-spinner" size={18} /> Cargando productos…</p>}
    {!isLoading && products.length > 0 && <>
      <div className="admin-product-table-wrap"><table className="admin-product-table"><thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Estado</th><th>Visibilidad</th><th><span className="sr-only">Acciones</span></th></tr></thead><tbody>{products.map((product) => <tr key={product.id}><td><div className="admin-product-identity">{isDisplayableProductImage(product.imageUrl) ? <img src={product.imageUrl} alt="" loading="lazy" decoding="async" /> : <span className="admin-product-thumb-fallback" aria-hidden="true">Z</span>}<div><strong>{product.name}</strong><small>{product.sku ? `SKU ${product.sku}` : `/${product.slug}`}{product.featured && <span className="admin-featured"><Star size={12} fill="currentColor" /> Destacado</span>}</small></div></div></td><td>{categoryLabel(product.categoryId)}</td><td>{product.saleType === 'quote' ? 'Cotización' : `$${(product.price ?? 0).toLocaleString('es-MX')} MXN`}</td><td><span className={`admin-status admin-status-${product.status}`}>{statusLabels[product.status]}</span></td><td>{product.status === 'published' ? 'Público' : 'Solo admin'}</td><td className="admin-row-actions"><Link to={`/admin/products/${product.id}/edit`} aria-label={`Editar ${product.name}`} title="Editar"><Pencil size={16} /></Link>{product.status === 'published' ? <button type="button" aria-label={`Ocultar ${product.name}`} title="Ocultar" disabled={busyId === product.id} onClick={() => void updateStatus(product, 'hidden')}><EyeOff size={16} /></button> : <button type="button" aria-label={`Publicar ${product.name}`} title="Publicar" disabled={busyId === product.id} onClick={() => void updateStatus(product, 'published')}><Eye size={16} /></button>}<button type="button" aria-label={`Eliminar ${product.name}`} title="Eliminar" disabled={busyId === product.id} onClick={() => void removeProduct(product)}><Trash2 size={16} /></button></td></tr>)}</tbody></table></div>
      <div className="admin-product-cards">{products.map((product) => <article className="admin-product-card" key={product.id}><div className="admin-product-card-head"><div className="admin-product-card-identity">{isDisplayableProductImage(product.imageUrl) ? <img src={product.imageUrl} alt="" loading="lazy" decoding="async" /> : <span className="admin-product-thumb-fallback" aria-hidden="true">Z</span>}<div><strong>{product.name}</strong><small>{product.sku ? `SKU ${product.sku}` : `/${product.slug}`}</small></div></div><span className={`admin-status admin-status-${product.status}`}>{statusLabels[product.status]}</span></div><p>{categoryLabel(product.categoryId)} · {product.saleType === 'quote' ? 'Cotización' : `$${(product.price ?? 0).toLocaleString('es-MX')} MXN`}</p><div className="admin-row-actions"><Link to={`/admin/products/${product.id}/edit`} aria-label={`Editar ${product.name}`}><Pencil size={17} /></Link>{product.status === 'published' ? <button type="button" aria-label={`Ocultar ${product.name}`} disabled={busyId === product.id} onClick={() => void updateStatus(product, 'hidden')}><EyeOff size={17} /></button> : <button type="button" aria-label={`Publicar ${product.name}`} disabled={busyId === product.id} onClick={() => void updateStatus(product, 'published')}><Eye size={17} /></button>}<button type="button" aria-label={`Eliminar ${product.name}`} disabled={busyId === product.id} onClick={() => void removeProduct(product)}><Trash2 size={17} /></button></div></article>)}</div>
      {hasMore && <div className="catalog-load-more"><button className="button button-outline" type="button" onClick={() => void load(true, cursor)} disabled={isLoading}>Cargar siguientes {PRODUCT_PAGE_SIZE}</button></div>}
    </>}
    {empty && <div className="catalog-empty"><span>{search || status !== 'all' || categoryId !== 'all' ? 'SIN RESULTADOS' : 'CATÁLOGO VACÍO'}</span><h2>{search || status !== 'all' || categoryId !== 'all' ? 'No hay productos con esos filtros.' : 'Todavía no hay productos en Firestore.'}</h2><p>Crea una ficha para comenzar a preparar el catálogo.</p>{!search && status === 'all' && categoryId === 'all' && <Link className="button button-dark" to="/admin/products/new"><Plus size={17} /> Crear producto</Link>}</div>}
  </section>
}
