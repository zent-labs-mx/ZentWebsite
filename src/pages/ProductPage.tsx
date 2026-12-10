import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, CheckCircle2, LoaderCircle, MessageCircle, Ruler, ShoppingCart, Truck } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { NotFoundPage } from './NotFoundPage'
import { getWhatsAppLink, hasDirectWhatsAppNumber } from '../services/contact'
import { getPublishedProductBySlug, getRelatedPublishedProducts } from '../services/products'
import { getCategories, type ProductCategory } from '../services/categories'
import { ProductGallery } from '../components/ProductGallery'
import { ProductCard } from '../components/ProductCard'
import { getCategoryLabel } from '../data/categories'
import type { Product } from '../types/product'
import { useCart } from '../contexts/CartContext'

export function ProductPage() {
  const { addItem } = useCart()
  const { slug } = useParams()
  const [product, setProduct] = useState<Product | null>(null)
  const [related, setRelated] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [categories, setCategories] = useState<ProductCategory[]>([])

  useEffect(() => { void getCategories().then(setCategories).catch(() => setCategories([])) }, [])

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setHasError(false)
    setProduct(null)
    setRelated([])
    void getPublishedProductBySlug(slug ?? '').then((item) => {
      if (!cancelled) setProduct(item)
    }).catch(() => { if (!cancelled) setHasError(true) }).finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [slug])

  useEffect(() => {
    if (!product) return
    let cancelled = false
    void getRelatedPublishedProducts(product, 4).then((items) => { if (!cancelled) setRelated(items) }).catch(() => { if (!cancelled) setRelated([]) })
    return () => { cancelled = true }
  }, [product])

  useEffect(() => {
    if (!product) return
    const originalTitle = document.title
    const description = product.shortDescription || product.description.slice(0, 155)
    document.title = `${product.name} | ZENT 3D Prints`
    const tags = [
      ['name', 'description', description],
      ['property', 'og:title', `${product.name} | ZENT 3D Prints`],
      ['property', 'og:description', description],
      ['property', 'og:type', 'product'],
      ['property', 'og:url', window.location.href],
      ...(product.imageUrl ? [['property', 'og:image', product.imageUrl]] : []),
    ] as const
    const changed: Array<{ element: HTMLMetaElement; created: boolean; previous: string | null }> = []
    for (const [attribute, key, value] of tags) {
      let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
      const created = !element
      if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, key); document.head.append(element) }
      changed.push({ element, created, previous: element.getAttribute('content') })
      element.setAttribute('content', value)
    }
    const structured = document.createElement('script')
    structured.type = 'application/ld+json'
    structured.dataset.product = 'true'
    structured.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'Product', name: product.name,
      description: product.description || product.shortDescription,
      image: [product.imageUrl, ...product.gallery].filter((image): image is string => Boolean(image)),
      ...(product.sku ? { sku: product.sku } : {}), category: categoryLabelFor(product.categoryId, categories),
      ...(product.saleType === 'fixed' && typeof product.price === 'number' ? { offers: { '@type': 'Offer', price: product.price, priceCurrency: 'MXN', url: window.location.href } } : {}),
    }).replace(/</g, '\\u003c')
    document.head.append(structured)
    return () => {
      document.title = originalTitle
      changed.forEach(({ element, created, previous }) => { if (created) element.remove(); else if (previous === null) element.removeAttribute('content'); else element.setAttribute('content', previous) })
      structured.remove()
    }
  }, [product, categories])

  if (isLoading) return <section className="page-shell catalog-state" role="status"><LoaderCircle className="admin-spinner" size={18} /> Cargando producto…</section>
  if (hasError) return <section className="page-shell catalog-state" role="alert">No se pudo cargar este producto. Inténtalo más tarde.</section>
  if (!product) return <NotFoundPage />

  const whatsappUrl = getWhatsAppLink(`Hola, me interesa ${product.name}${product.sku ? ` (${product.sku})` : ''}.`)
  const categoryLabel = categories.find((category) => category.id === product.categoryId)?.label ?? getCategoryLabel(product.categoryId)
  return <>
    <section className="product-detail page-shell">
      <Link to={`/3dprints?categoria=${encodeURIComponent(product.categoryId)}#catalogo`} className="back-link"><ArrowLeft size={16} /> Volver a {categoryLabel}</Link>
      <div className="detail-grid">
        <ProductGallery product={product} />
        <div className="detail-product-copy">
          <p className="product-category">{categoryLabel}</p>
          {product.sku && <p className="detail-sku">SKU {product.sku}</p>}
          <h1>{product.name}</h1>
          {product.shortDescription && <p className="detail-lede">{product.shortDescription}</p>}
          {product.saleType === 'quote'
            ? <p className="detail-price">Precio bajo cotización</p>
            : <p className="detail-price">${(product.price ?? 0).toLocaleString('es-MX')} <small>MXN</small></p>}
          <p className="detail-availability"><CheckCircle2 size={16} /> Disponibilidad y tiempo de fabricación se confirman al solicitar.</p>
          {(product.dimensions || product.deliveryEstimate) && <div className="detail-specs">{product.dimensions && <p><Ruler size={18} aria-hidden="true" /><span><small>Dimensiones</small>{product.dimensions}</span></p>}{product.deliveryEstimate && <p><Truck size={18} aria-hidden="true" /><span><small>Plazo estimado</small>{product.deliveryEstimate}</span></p>}</div>}
          {product.allowColorCustomization && <div className="detail-colors"><strong>Consulta opciones de color</strong><p>{product.customizationNote || 'La disponibilidad depende del material y los colores disponibles al confirmar tu pedido.'}</p></div>}
          <div className="detail-order-actions"><button className="button button-outline" type="button" onClick={() => addItem(product)}><ShoppingCart size={17} /> Agregar al carrito</button><a className="button button-dark" href={whatsappUrl} target="_blank" rel="noreferrer">Pedir por WhatsApp <ArrowUpRight size={17} /></a></div>
          {!hasDirectWhatsAppNumber && <p className="notice">Elige ZENT en tus contactos de WhatsApp. Para abrir el chat directamente, falta configurar el número oficial.</p>}
          <div className="detail-trust" aria-label="Información de compra"><p><MessageCircle size={17} /><span><strong>Atención directa</strong><small>Resolvemos dudas y confirmamos los detalles por WhatsApp.</small></span></p><p><CheckCircle2 size={17} /><span><strong>Confirmación antes de fabricar</strong><small>Acordamos precio final, materiales y entrega contigo.</small></span></p></div>
        </div>
      </div>
      {(product.description || product.dimensions) && <section className="detail-description-panel" aria-labelledby="detail-description-title"><p className="eyebrow">DETALLES DE LA PIEZA</p><h2 id="detail-description-title">Sobre este producto</h2>{product.description && <p className="detail-description">{product.description}</p>}{product.dimensions && <p><strong>Dimensiones:</strong> {product.dimensions}</p>}<p className="detail-color-disclaimer">El color puede variar ligeramente según la pantalla y el material disponible.</p></section>}
      <section className="detail-faq" aria-labelledby="detail-faq-title"><p className="eyebrow">ANTES DE PEDIR</p><h2 id="detail-faq-title">Preguntas frecuentes</h2><details><summary>¿Puedo elegir otro color?</summary><p>{product.allowColorCustomization ? 'Sí, consulta las opciones disponibles al solicitar. Confirmaremos el color antes de fabricar.' : 'Pregunta por WhatsApp; te confirmaremos si hay opciones para esta pieza.'}</p></details><details><summary>¿Cuánto tarda y cómo se entrega?</summary><p>{product.deliveryEstimate ? `${product.deliveryEstimate}. La disponibilidad y la forma de entrega se confirman al hacer tu pedido.` : 'El tiempo de fabricación y la opción de entrega o envío se cotizan según la pieza y tu ubicación.'}</p></details><details><summary>¿Cómo confirmo mi compra?</summary><p>Escríbenos por WhatsApp. Acordaremos disponibilidad, precio final, entrega y forma de pago antes de iniciar.</p></details></section>
      <p className="detail-demo-note">Los detalles finales de fabricación, disponibilidad, entrega y pago se confirman antes de iniciar el pedido.</p>
    </section>
    {related.length > 0 && <section className="related-products page-shell" aria-labelledby="related-products-title"><div className="related-products-heading"><div><p className="eyebrow">SIGUE EXPLORANDO</p><h2 id="related-products-title">También podría interesarte</h2></div><Link to={`/3dprints?categoria=${encodeURIComponent(product.categoryId)}#catalogo`}>Ver categoría <ArrowUpRight size={16} /></Link></div><div className="related-products-grid">{related.map((item, index) => <ProductCard key={item.id} product={item} index={index} categoryLabel={categories.find((category) => category.id === item.categoryId)?.label} />)}</div></section>}
  </>
}

function categoryLabelFor(categoryId: string, categories: ProductCategory[]) {
  return categories.find((category) => category.id === categoryId)?.label ?? getCategoryLabel(categoryId)
}
