import type { Product } from '../types/product'
import { isDisplayableProductImage } from '../services/productImages'

interface ProductVisualProps {
  product: Product
  className?: string
}

/** Neutral, local artwork keeps the catalog usable until approved product photography is supplied. */
export function ProductVisual({ product, className = '' }: ProductVisualProps) {
  const imageUrl = isDisplayableProductImage(product.imageUrl) ? product.imageUrl : null
  return (
    <div className={`product-visual product-visual-${product.categoryId}${className ? ` ${className}` : ''}`}>
      {imageUrl ? <img className="product-photo" src={imageUrl} alt={product.name} loading="lazy" decoding="async" /> : (
        <>
          <span className="visual-stamp">ZENT 3D <i>·</i> ESTUDIO DE FORMAS</span>
          <div className="visual-object" aria-hidden="true"><span /><span /><span /></div>
          <span className="visual-caption"><span>IMAGEN DE PRODUCTO</span><b>En preparación</b></span>
        </>
      )}
    </div>
  )
}
