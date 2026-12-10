import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Product, ProductSaleType } from '../types/product'

export interface CartItem {
  id: string
  slug: string
  name: string
  price?: number
  saleType: ProductSaleType
  imageUrl?: string
  quantity: number
}

interface CartContextValue {
  items: CartItem[]
  itemCount: number
  subtotal: number
  hasQuoteItems: boolean
  isCartOpen: boolean
  toastMessage: string | null
  addItem: (product: Product, quantity?: number) => void
  setQuantity: (id: string, quantity: number) => void
  removeItem: (id: string) => void
  openCart: () => void
  closeCart: () => void
  dismissToast: () => void
}

const STORAGE_KEY = 'zent-3d-cart-v1'
const CartContext = createContext<CartContextValue | null>(null)

function readStoredCart(): CartItem[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((item): item is CartItem => item && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.quantity === 'number' && item.quantity > 0 && (item.saleType === 'fixed' || item.saleType === 'quote'))
  } catch { return [] }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(readStoredCart)
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  useEffect(() => () => { if (toastTimer.current !== null) window.clearTimeout(toastTimer.current) }, [])

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items)) } catch { /* Keep the in-memory cart usable when storage is unavailable. */ }
  }, [items])

  const value = useMemo<CartContextValue>(() => {
    const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
    const subtotal = items.reduce((sum, item) => sum + (item.saleType === 'fixed' ? (item.price ?? 0) * item.quantity : 0), 0)
    return {
      items, itemCount, subtotal, hasQuoteItems: items.some((item) => item.saleType === 'quote'), isCartOpen, toastMessage,
      addItem(product, quantity = 1) {
        setItems((current) => {
          const existing = current.find((item) => item.id === product.id)
          if (existing) return current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + quantity } : item)
          return [...current, { id: product.id, slug: product.slug, name: product.name, price: product.price, saleType: product.saleType, imageUrl: product.imageUrl, quantity }]
        })
        setToastMessage(`${product.name} se agregó al carrito`)
        if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
        toastTimer.current = window.setTimeout(() => setToastMessage(null), 2800)
      },
      setQuantity(id, quantity) { setItems((current) => current.map((item) => item.id === id ? { ...item, quantity: Math.max(1, Math.floor(quantity)) } : item)) },
      removeItem(id) { setItems((current) => current.filter((item) => item.id !== id)) },
      openCart() { setIsCartOpen(true) },
      closeCart() { setIsCartOpen(false) },
      dismissToast() { setToastMessage(null); if (toastTimer.current !== null) window.clearTimeout(toastTimer.current) },
    }
  }, [items, isCartOpen, toastMessage])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de CartProvider.')
  return context
}
