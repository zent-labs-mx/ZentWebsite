import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Product } from '../types/product'
import { ProductVisual } from './ProductVisual'
import { getCategoryLabel } from '../data/categories'

interface ProductCardProps {
  product: Product
  index: number
  featured?: boolean
  categoryLabel?: string
}

export function ProductCard({ product, index, featured = false, categoryLabel }: ProductCardProps) {
  return (
    <article className={`product-card${featured ? ' featured-product-card' : ''}`} style={{ '--card-index': index } as React.CSSProperties}>
      <Link className="product-image-link" to={`/3dprints/producto/${product.slug}`} aria-label={`Ver detalles de ${product.name}`}>
        <ProductVisual product={product} />
        {featured && <span className="featured-product-label">SELECCIÓN ZENT</span>}
        <span className="product-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
      </Link>
      <div className="product-info">
        <div><p className="product-category">{categoryLabel ?? getCategoryLabel(product.categoryId)}</p><h3><Link to={`/3dprints/producto/${product.slug}`}>{product.name}</Link></h3></div>
        <p className="product-price">{product.saleType === 'quote' ? <span className="product-quote">Cotizar</span> : <><span>Ejemplo</span>${(product.price ?? 0).toLocaleString('es-MX')} <small>MXN</small></>}</p>
      </div>
      <Link className="product-details-link" to={`/3dprints/producto/${product.slug}`}>Ver pieza <ArrowRight size={14} /></Link>
    </article>
  )
}
