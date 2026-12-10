import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Search, Sparkles, X, LoaderCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { getCategories, type ProductCategory } from '../services/categories'
import { ProductCard } from '../components/ProductCard'
import { SectionEyebrow } from '../components/SectionEyebrow'
import { getNextPublishedProducts, logPublicCatalogError, publicCatalogErrorMessage, subscribePublishedProducts, type ProductCursor } from '../services/products'
import type { Product } from '../types/product'

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'recent'
const sortLabels: Record<SortOption, string> = { featured: 'Destacados', 'price-asc': 'Precio: menor a mayor', 'price-desc': 'Precio: mayor a menor', recent: 'Más recientes' }

export function PrintsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [products, setProducts] = useState<Product[]>([])
  const [cursor, setCursor] = useState<ProductCursor>(null)
  const [hasMore, setHasMore] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState(searchParams.get('categoria') || 'todos')
  const [sortBy, setSortBy] = useState<SortOption>('featured')
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const [loadMoreError, setLoadMoreError] = useState('')
  const [queryAttempt, setQueryAttempt] = useState(0)
  const loadMoreRef = useRef<HTMLDivElement>(null)
  const loadingMoreRef = useRef(false)

  useEffect(() => { setActiveCategory(searchParams.get('categoria') || 'todos') }, [searchParams])

  useEffect(() => { void getCategories().then(setCategories).catch(() => setCategories([])) }, [])

  useEffect(() => {
    setIsLoading(true)
    setProducts([])
    setCursor(null)
    setHasMore(false)
    setError('')
    setLoadMoreError('')
    loadingMoreRef.current = false
    let unsubscribe: (() => void) | undefined
    const timer = window.setTimeout(() => {
      unsubscribe = subscribePublishedProducts((page) => {
        setProducts(page.products)
        setCursor(page.cursor)
        setHasMore(page.hasMore)
        setLoadMoreError('')
        setError('')
        setIsLoading(false)
      }, (readError) => {
        const filters = { search: query, categoryId: activeCategory }
        logPublicCatalogError('initial query', readError, filters)
        setError(publicCatalogErrorMessage(readError))
        setIsLoading(false)
      }, { search: query, categoryId: activeCategory })
    }, query ? 220 : 0)
    return () => { window.clearTimeout(timer); unsubscribe?.() }
  }, [query, activeCategory, queryAttempt])

  const visibleProducts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('es-MX')
    return products.filter((product) => {
      const matchesCategory = activeCategory === 'todos'
        || (activeCategory === 'destacados' ? product.featured : product.categoryId === activeCategory)
      const searchableText = `${product.name} ${product.shortDescription} ${product.description} ${product.sku ?? ''} ${categories.find((category) => category.id === product.categoryId)?.label ?? product.categoryId}`.toLocaleLowerCase('es-MX')
      return matchesCategory && (!normalizedQuery || searchableText.includes(normalizedQuery))
    }).sort((a, b) => {
      if (sortBy === 'price-asc') return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER)
      if (sortBy === 'price-desc') return (b.price ?? -1) - (a.price ?? -1)
      if (sortBy === 'recent') return (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0)
      return Number(b.featured) - Number(a.featured) || a.sortOrder - b.sortOrder
    })
  }, [products, activeCategory, query, sortBy, categories])

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMoreRef.current) return
    loadingMoreRef.current = true
    setIsLoadingMore(true)
    setLoadMoreError('')
    try {
      const page = await getNextPublishedProducts(cursor, { search: query, categoryId: activeCategory })
      setProducts((current) => {
        const seen = new Set(current.map((product) => product.id))
        return [...current, ...page.products.filter((product) => !seen.has(product.id))]
      })
      setCursor(page.cursor)
      setHasMore(page.hasMore)
    } catch (loadError) {
      logPublicCatalogError('load more', loadError, { search: query, categoryId: activeCategory })
      setLoadMoreError(publicCatalogErrorMessage(loadError))
    } finally { loadingMoreRef.current = false; setIsLoadingMore(false) }
  }, [cursor, query, activeCategory])

  useEffect(() => {
    const target = loadMoreRef.current
    if (!target || !hasMore || isLoading || isLoadingMore || loadMoreError || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void loadMore()
    }, { rootMargin: '480px 0px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasMore, isLoading, isLoadingMore, loadMoreError, loadMore])

  function chooseCategory(categoryId: string) {
    setActiveCategory(categoryId)
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (categoryId === 'todos') next.delete('categoria')
      else next.set('categoria', categoryId)
      return next
    })
  }

  const currentCategory = categories.find((category) => category.id === activeCategory)
  const resultTitle = activeCategory === 'todos' ? 'Todos los productos' : activeCategory === 'destacados' ? 'Selección ZENT' : currentCategory?.label ?? 'Todos los productos'

  return (
    <div className="prints-page catalog-page">
      <section className="catalog-page-head page-shell" aria-labelledby="store-title">
        <div><SectionEyebrow>CATÁLOGO DE PRODUCTOS · ZENT 3D PRINTS</SectionEyebrow><h1 id="store-title">{activeCategory !== 'todos' && activeCategory !== 'destacados' && currentCategory ? currentCategory.label : <>Catálogo de <span>productos</span></>}</h1><p>Objetos funcionales impresos en 3D. Revisa dimensiones y consulta disponibilidad de color y material antes de pedir.</p></div>
        <Link className="catalog-custom-link" to="/3dprints/personalizados"><Sparkles size={17} /> ¿Tienes una idea propia? <ArrowRight size={16} /></Link>
      </section>
      <section className="category-featured page-shell" aria-labelledby="category-featured-title"><div className="category-featured-heading"><div><SectionEyebrow>ENCUENTRA TU PRÓXIMA PIEZA</SectionEyebrow><h2 id="category-featured-title">Explora por categoría</h2></div><Link to="#catalogo">Ver todo el catálogo <ArrowRight size={15} /></Link></div><div className="category-featured-grid">{categories.filter((category) => category.active && category.featured).slice(0, 6).map((category, index) => {
        const cover = category.coverImage?.url ?? products.find((product) => product.categoryId === category.id && product.imageUrl)?.imageUrl
        return <Link className={`category-feature-card category-feature-card-${index % 3}${activeCategory === category.id ? ' is-active' : ''}`} key={category.id} to={`/3dprints?categoria=${encodeURIComponent(category.id)}#catalogo`} aria-current={activeCategory === category.id ? 'page' : undefined}>{cover && <img src={cover} alt="" loading="lazy" decoding="async" />}<span className="category-feature-shade" /><span className="category-feature-name">{category.label}<ArrowRight size={16} /></span></Link>
      })}</div></section>
      <section className="catalog-explore catalog-shop" id="catalogo" aria-labelledby="catalog-heading"><div className="page-shell catalog-inner">
        <label className="catalog-search catalog-search-prominent"><Search size={21} aria-hidden="true" /><span className="sr-only">Buscar productos por nombre o descripción</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar productos..." />{query && <button type="button" className="search-clear" aria-label="Limpiar búsqueda" onClick={() => setQuery('')}><X size={18} /></button>}</label>
        <div className="category-list category-scroll" role="group" aria-label="Filtrar productos por categoría" tabIndex={0}>
          {[{ id: 'todos', label: 'Todo' }, { id: 'destacados', label: 'Destacados' }, ...categories].map((category) => <button key={category.id} type="button" className={`category-filter${activeCategory === category.id ? ' is-selected' : ''}`} aria-pressed={activeCategory === category.id} onClick={() => chooseCategory(category.id)}>{category.label}</button>)}
        </div>
        <div className="catalog-results catalog-toolbar"><div className="catalog-results-title"><h2 id="catalog-heading">{resultTitle}</h2><span>{visibleProducts.length} {visibleProducts.length === 1 ? 'producto' : 'productos'}{hasMore ? '+' : ''}</span></div><label className="sort-control"><span>Ordenar por</span><select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortOption)} aria-label="Ordenar productos">{Object.entries(sortLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label></div>
        {isLoading && <p className="catalog-state" role="status"><LoaderCircle className="admin-spinner" size={18} /> Cargando catálogo…</p>}
        {error && <p className="catalog-error" role="alert">{error} <button type="button" onClick={() => setQueryAttempt((attempt) => attempt + 1)}>Reintentar</button></p>}
        {!isLoading && !error && visibleProducts.length > 0 && <div className="catalog-grid">{visibleProducts.map((product, index) => <ProductCard key={product.id} product={product} index={index} featured={product.featured} categoryLabel={categories.find((category) => category.id === product.categoryId)?.label} />)}</div>}
        {!isLoading && !error && products.length === 0 && <div className="catalog-empty" role="status"><span>CATÁLOGO EN PREPARACIÓN</span><h3>Pronto habrá nuevas piezas para descubrir.</h3><p>Si tienes una idea, podemos explorarla contigo.</p><Link to="/3dprints/personalizados" className="text-link">Solicitar una cotización <ArrowRight size={15} /></Link></div>}
        {!isLoading && !error && products.length > 0 && visibleProducts.length === 0 && <div className="catalog-empty" role="status"><span>SIN RESULTADOS</span><h3>Prueba con otro nombre o categoría.</h3><div><button type="button" className="button button-dark" onClick={() => { setQuery(''); setActiveCategory('todos') }}>Limpiar filtros</button><Link to="/3dprints/personalizados" className="text-link">Explorar personalizados <ArrowRight size={15} /></Link></div></div>}
        <div ref={loadMoreRef} className="catalog-load-more" aria-live="polite">{hasMore ? <>{loadMoreError && <p className="catalog-error" role="alert">{loadMoreError}</p>}<button className="button button-outline" type="button" onClick={() => void loadMore()} disabled={isLoadingMore}>{isLoadingMore ? <><LoaderCircle className="admin-spinner" size={16} /> Cargando…</> : loadMoreError ? 'Reintentar carga' : 'Cargar más productos'} <ArrowRight size={16} /></button></> : products.length > 0 && <p className="catalog-end-message">Has llegado al final del catálogo.</p>}</div>
      </div></section>
      <section className="catalog-info page-shell"><div><span>¿BUSCAS ALGO ÚNICO?</span><h2>Lo imaginamos contigo.</h2><p>Llaveros, regalos, pedidos para eventos y proyectos empresariales.</p></div><Link className="button button-dark" to="/3dprints/personalizados">Solicitar una cotización <ArrowRight size={16} /></Link></section>
      <p className="color-note catalog-color-note page-shell"><span className="color-note-mark" aria-hidden="true">↗</span>Todos los productos pueden solicitarse en diferentes colores, sujeto a disponibilidad.</p>
    </div>
  )
}
