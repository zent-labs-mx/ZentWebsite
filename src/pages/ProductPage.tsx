import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, LoaderCircle, Ruler, ShoppingCart, Truck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { NotFoundPage } from './NotFoundPage'
import { getWhatsAppLink, hasDirectWhatsAppNumber } from '../services/contact'
import { getPublishedProductBySlug } from '../services/products'
import { getCategories, type ProductCategory } from '../services/categories'
import { ProductVisual } from '../components/ProductVisual'
import { getCategoryLabel } from '../data/categories'
import type { Product } from '../types/product'
import { useCart } from '../contexts/CartContext'

export function ProductPage() {
  const { addItem, openCart } = useCart()
  const { slug } = useParams()
  const [product, setProduct] = useState<Product | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [categories, setCategories] = useState<ProductCategory[]>([])

  useEffect(() => { void getCategories().then(setCategories).catch(() => setCategories([])) }, [])

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    void getPublishedProductBySlug(slug ?? '').then((item) => {
      if (!cancelled) setProduct(item)
    }).catch(() => { if (!cancelled) setHasError(true) }).finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [slug])

  if (isLoading) return <section className="page-shell catalog-state" role="status"><LoaderCircle className="admin-spinner" size={18} /> Cargando producto…</section>
  if (hasError) return <section className="page-shell catalog-state" role="alert">No se pudo cargar este producto. Inténtalo más tarde.</section>
  if (!product) return <NotFoundPage />

  const whatsappUrl = getWhatsAppLink(`Hola, me interesa ${product.name}${product.sku ? ` (${product.sku})` : ''}.`)
  return <section className="product-detail page-shell"><Link to="/3dprints#catalogo" className="back-link"><ArrowLeft size={16} /> Volver al catálogo</Link><div className="detail-grid"><ProductVisual product={product} /><div><p className="product-category">{categories.find((category) => category.id === product.categoryId)?.label ?? getCategoryLabel(product.categoryId)}</p><h1>{product.name}</h1><p className="detail-description">{product.description || product.shortDescription}</p><p className="detail-price">{product.saleType === 'quote' ? 'Precio bajo cotización' : `Precio de ejemplo · $${(product.price ?? 0).toLocaleString('es-MX')} MXN`}</p>{(product.dimensions || product.deliveryEstimate) && <div className="detail-specs">{product.dimensions && <p><Ruler size={18} aria-hidden="true" /><span><small>Dimensiones</small>{product.dimensions}</span></p>}{product.deliveryEstimate && <p><Truck size={18} aria-hidden="true" /><span><small>Entrega estimada</small>{product.deliveryEstimate}</span></p>}</div>}{product.allowColorCustomization && <div className="detail-colors"><span>Personalización de color disponible bajo solicitud</span>{product.customizationNote && <p>{product.customizationNote}</p>}</div>}<div className="detail-order-actions"><button className="button button-outline" type="button" onClick={() => { addItem(product); openCart() }}><ShoppingCart size={17} /> Agregar al carrito</button><a className="button button-dark" href={whatsappUrl} target="_blank" rel="noreferrer">Pedir solo esta pieza <ArrowUpRight size={17} /></a></div>{!hasDirectWhatsAppNumber && <p className="notice">Elige ZENT en tus contactos de WhatsApp. Para abrir el chat directamente, falta configurar el número oficial.</p>}</div></div><p className="detail-demo-note">Precios de ejemplo; los detalles finales se confirman para cada solicitud.</p></section>
}
