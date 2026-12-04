import { useEffect } from 'react'
import { ArrowUpRight, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react'
import { useCart } from '../contexts/CartContext'
import { getWhatsAppLink } from '../services/contact'

const money = (value: number) => `$${value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`

export function CartPanel() {
  const { items, itemCount, subtotal, hasQuoteItems, isCartOpen, closeCart, setQuantity, removeItem } = useCart()

  useEffect(() => {
    if (!isCartOpen) return
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeCart() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [isCartOpen, closeCart])

  if (!isCartOpen) return null

  const lines = items.map((item) => `• ${item.quantity} × ${item.name}${item.saleType === 'quote' ? ' — precio por cotizar' : ` — ${money((item.price ?? 0) * item.quantity)}`}`)
  const quoteNote = hasQuoteItems ? '\n\nLas piezas bajo cotización requieren confirmar precio y disponibilidad.' : ''
  const message = `Hola, quiero pedir estas piezas:\n\n${lines.join('\n')}\n\nSubtotal de productos con precio fijo: ${money(subtotal)}${quoteNote}\n\n¿Me ayudan a confirmar disponibilidad y entrega?`
  const orderUrl = getWhatsAppLink(message)

  return <div className="cart-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCart() }}>
    <aside className="cart-panel" role="dialog" aria-modal="true" aria-labelledby="cart-title">
      <div className="cart-panel-head"><div><span className="cart-panel-eyebrow">ZENT · IMPRESIÓN 3D</span><h2 id="cart-title">Tu carrito <small>({itemCount})</small></h2></div><button className="cart-close" type="button" onClick={closeCart} aria-label="Cerrar carrito"><X size={21} /></button></div>
      {items.length === 0 ? <div className="cart-empty"><ShoppingCart size={30} /><h3>Tu carrito está vacío</h3><p>Agrega piezas del catálogo y aquí podrás revisar tu pedido.</p></div> : <>
        <div className="cart-items" aria-live="polite">{items.map((item) => <article className="cart-item" key={item.id}>
          {item.imageUrl ? <img src={item.imageUrl} alt="" /> : <div className="cart-item-no-image"><ShoppingCart size={18} /></div>}
          <div className="cart-item-info"><strong>{item.name}</strong><span>{item.saleType === 'quote' ? 'Precio por cotizar' : money(item.price ?? 0)}</span><div className="cart-quantity" aria-label={`Cantidad de ${item.name}`}><button type="button" aria-label={`Quitar una pieza de ${item.name}`} onClick={() => setQuantity(item.id, item.quantity - 1)} disabled={item.quantity <= 1}><Minus size={14} /></button><span>{item.quantity}</span><button type="button" aria-label={`Agregar una pieza de ${item.name}`} onClick={() => setQuantity(item.id, item.quantity + 1)}><Plus size={14} /></button></div></div>
          <button className="cart-remove" type="button" aria-label={`Quitar ${item.name} del carrito`} onClick={() => removeItem(item.id)}><Trash2 size={17} /></button>
        </article>)}</div>
        <div className="cart-summary"><div><span>Piezas</span><strong>{itemCount}</strong></div><div><span>{hasQuoteItems ? 'Subtotal de piezas con precio fijo' : 'Subtotal estimado'}</span><strong>{money(subtotal)}</strong></div>{hasQuoteItems && <p>Los artículos bajo cotización se confirman por WhatsApp.</p>}<p>El pedido se prepara por WhatsApp. No se realiza ningún pago en este sitio.</p><a className="button button-dark cart-order-button" href={orderUrl} target="_blank" rel="noreferrer" onClick={closeCart}>Enviar pedido por WhatsApp <ArrowUpRight size={17} /></a></div>
      </>}
    </aside>
  </div>
}
