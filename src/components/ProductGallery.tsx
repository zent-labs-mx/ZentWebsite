import { useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react'
import type { Product } from '../types/product'
import { isDisplayableProductImage } from '../services/productImages'
import { ProductVisual } from './ProductVisual'

export function ProductGallery({ product }: { product: Product }) {
  const images = [...new Set([product.imageUrl, ...product.gallery].filter(isDisplayableProductImage))]
  const [activeIndex, setActiveIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const activeImage = images[activeIndex]
  const move = (step: number) => setActiveIndex((index) => (index + step + images.length) % images.length)

  return <div className="product-gallery">
    <div className="product-gallery-stage">
      {activeImage ? <button className="product-gallery-zoom" type="button" onClick={() => setZoomed(true)} aria-label="Ampliar fotografía"><img src={activeImage} alt={`${product.name}, fotografía ${activeIndex + 1}`} fetchPriority="high" decoding="async" /><span><Expand size={16} /> Ampliar</span></button> : <ProductVisual product={product} />}
      {images.length > 1 && <>
        <button className="product-gallery-arrow is-prev" type="button" onClick={() => move(-1)} aria-label="Fotografía anterior"><ChevronLeft size={21} /></button>
        <button className="product-gallery-arrow is-next" type="button" onClick={() => move(1)} aria-label="Fotografía siguiente"><ChevronRight size={21} /></button>
      </>}
    </div>
    {images.length > 1 && <div className="product-gallery-thumbs" role="group" aria-label="Elegir fotografía del producto">{images.map((image, index) => <button type="button" key={image} className={index === activeIndex ? 'is-active' : ''} onClick={() => setActiveIndex(index)} aria-label={`Ver fotografía ${index + 1}`} aria-pressed={index === activeIndex}><img src={image} alt="" loading="lazy" decoding="async" /></button>)}</div>}
    {zoomed && activeImage && <div className="product-lightbox" role="dialog" aria-modal="true" aria-label={`Fotografía ampliada de ${product.name}`} onClick={() => setZoomed(false)} onKeyDown={(event) => { if (event.key === 'Escape') setZoomed(false); if (event.key === 'ArrowLeft') move(-1); if (event.key === 'ArrowRight') move(1) }} tabIndex={-1}>
      <button className="product-lightbox-close" type="button" aria-label="Cerrar fotografía ampliada" onClick={() => setZoomed(false)}><X /></button>
      {images.length > 1 && <button className="product-gallery-arrow is-prev" type="button" onClick={(event) => { event.stopPropagation(); move(-1) }} aria-label="Fotografía anterior"><ChevronLeft /></button>}
      <img src={activeImage} alt={`${product.name}, fotografía ${activeIndex + 1}`} onClick={(event) => event.stopPropagation()} />
      {images.length > 1 && <button className="product-gallery-arrow is-next" type="button" onClick={(event) => { event.stopPropagation(); move(1) }} aria-label="Fotografía siguiente"><ChevronRight /></button>}
    </div>}
  </div>
}
