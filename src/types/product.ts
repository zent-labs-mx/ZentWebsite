export type ProductStatus = 'draft' | 'published' | 'hidden'
export type ProductSaleType = 'fixed' | 'quote'

export interface ProductImageAsset {
  id: string
  url: string
  objectKey?: string
  originalName?: string
  width?: number
  height?: number
  sizeBytes?: number
  format?: string
  order: number
  isPrimary: boolean
}

/** Firestore catalog document mapped into a UI-safe, typed product record. */
export interface Product {
  id: string
  name: string
  slug: string
  shortDescription: string
  description: string
  categoryId: string
  sku?: string
  saleType: ProductSaleType
  price?: number
  dimensions?: string
  deliveryEstimate?: string
  status: ProductStatus
  featured: boolean
  isNew: boolean
  sortOrder: number
  stock?: number
  allowColorCustomization: boolean
  customizationNote?: string
  imageUrl?: string
  gallery: string[]
  images: ProductImageAsset[]
  createdAt: Date | null
  updatedAt: Date | null
}

export interface ProductInput {
  name: string
  slug: string
  shortDescription: string
  description: string
  categoryId: string
  sku: string
  saleType: ProductSaleType
  price?: number
  dimensions?: string
  deliveryEstimate?: string
  status: ProductStatus
  featured: boolean
  isNew: boolean
  sortOrder?: number
  stock?: number
  allowColorCustomization: boolean
  customizationNote: string
  imageUrl?: string
  gallery?: string[]
  images?: ProductImageAsset[]
}

export interface ProductCounts {
  total: number
  published: number
  unpublished: number
  featured: number
}
