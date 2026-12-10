import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getCountFromServer,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type FirestoreError,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QueryConstraint,
  type UpdateData,
} from 'firebase/firestore'
import { firestoreDb } from './firebase'
import type { Product, ProductCounts, ProductInput, ProductStatus } from '../types/product'

const COLLECTION = 'products'
export const PRODUCT_PAGE_SIZE = 30
export const PUBLIC_PRODUCT_PAGE_SIZE = 16
export type ProductCursor = QueryDocumentSnapshot<DocumentData> | null

export interface ProductFilters {
  search: string
  status: ProductStatus | 'all'
  categoryId: string | 'all'
}

export interface ProductPage {
  products: Product[]
  cursor: ProductCursor
  hasMore: boolean
}

export interface PublicProductFilters {
  search: string
  categoryId: string
}

/** Log only Firebase's error code/message and query shape; never log document data or credentials. */
export function logPublicCatalogError(context: 'initial query' | 'load more', error: unknown, filters: PublicProductFilters): void {
  if (!import.meta.env.DEV) return
  const detail = error && typeof error === 'object' ? error as { code?: unknown; message?: unknown } : {}
  console.error('[ZENT public catalog] Firestore read failed', {
    context,
    code: typeof detail.code === 'string' ? detail.code : 'unknown',
    message: typeof detail.message === 'string' ? detail.message : 'Unknown Firestore error',
    collection: COLLECTION,
    statusFilter: 'published',
    categoryFilter: filters.categoryId,
    searchFilterApplied: Boolean(filters.search.trim()),
  })
}

export function publicCatalogErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  if (code === 'permission-denied') return 'No pudimos consultar el catálogo en este momento. Inténtalo de nuevo más tarde.'
  if (code === 'failed-precondition') return 'El catálogo no está disponible temporalmente. Inténtalo de nuevo más tarde.'
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'No pudimos conectar con el catálogo. Revisa tu conexión e inténtalo de nuevo.'
  return 'No pudimos cargar el catálogo. Inténtalo de nuevo más tarde.'
}

function database() {
  if (!firestoreDb) throw new Error('Firebase no está configurado en este entorno.')
  return firestoreDb
}

/** Reserve a Firestore ID locally before uploading its optional R2 image. */
export function createProductId(): string {
  return doc(collection(database(), COLLECTION)).id
}

export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, ' ').trim()
}

function createSearchPrefixes(name: string, sku: string) {
  const candidates = [normalizeSearch(name), normalizeSearch(sku)]
  const prefixes = new Set<string>()
  for (const candidate of candidates) {
    if (!candidate) continue
    for (let length = 1; length <= Math.min(candidate.length, 80); length += 1) prefixes.add(candidate.slice(0, length))
    for (const word of candidate.split(' ')) {
      for (let length = 1; length <= Math.min(word.length, 40); length += 1) prefixes.add(word.slice(0, length))
    }
  }
  return [...prefixes]
}

function dateFrom(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate()
  if (value instanceof Date) return value
  return null
}

function mapProduct(id: string, data: DocumentData): Product {
  const status: ProductStatus = data.status === 'published' || data.status === 'hidden' ? data.status : 'draft'
  const saleType = data.saleType === 'quote' ? 'quote' : 'fixed'
  const savedImages = Array.isArray(data.images) ? data.images.flatMap((image, order) => {
    if (!image || typeof image !== 'object' || typeof image.url !== 'string') return []
    return [{
      id: typeof image.id === 'string' ? image.id : image.url,
      url: image.url,
      objectKey: typeof image.objectKey === 'string' ? image.objectKey : undefined,
      originalName: typeof image.originalName === 'string' ? image.originalName : undefined,
      width: typeof image.width === 'number' ? image.width : undefined,
      height: typeof image.height === 'number' ? image.height : undefined,
      sizeBytes: typeof image.sizeBytes === 'number' ? image.sizeBytes : undefined,
      format: typeof image.format === 'string' ? image.format : undefined,
      order: typeof image.order === 'number' ? image.order : order,
      isPrimary: image.isPrimary === true,
    }]
  }) : []
  const legacyUrls = [...new Set([data.imageUrl, ...(Array.isArray(data.gallery) ? data.gallery : [])].filter((url): url is string => typeof url === 'string'))]
  const images = savedImages.length ? savedImages : legacyUrls.map((url, order) => ({ id: url, url, order, isPrimary: order === 0 }))
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    slug: typeof data.slug === 'string' ? data.slug : id,
    shortDescription: typeof data.shortDescription === 'string' ? data.shortDescription : '',
    description: typeof data.description === 'string' ? data.description : '',
    categoryId: typeof data.categoryId === 'string' ? data.categoryId : '',
    sku: typeof data.sku === 'string' ? data.sku : undefined,
    saleType,
    price: typeof data.price === 'number' ? data.price : undefined,
    dimensions: typeof data.dimensions === 'string' ? data.dimensions : undefined,
    deliveryEstimate: typeof data.deliveryEstimate === 'string' ? data.deliveryEstimate : undefined,
    status,
    featured: data.featured === true,
    isNew: data.isNew === true,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 1000,
    stock: typeof data.stock === 'number' ? data.stock : undefined,
    allowColorCustomization: data.allowColorCustomization === true,
    customizationNote: typeof data.customizationNote === 'string' ? data.customizationNote : undefined,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    gallery: Array.isArray(data.gallery) ? data.gallery.filter((item): item is string => typeof item === 'string') : [],
    images,
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt),
  }
}

function productConstraints(filters: ProductFilters): QueryConstraint[] {
  const constraints: QueryConstraint[] = []
  if (filters.status !== 'all') constraints.push(where('status', '==', filters.status))
  if (filters.categoryId !== 'all') constraints.push(where('categoryId', '==', filters.categoryId))
  const search = normalizeSearch(filters.search)
  if (search) constraints.push(where('searchPrefixes', 'array-contains', search))
  return constraints
}

export async function getAdminProductsPage(filters: ProductFilters, cursor: ProductCursor = null): Promise<ProductPage> {
  const constraints = productConstraints(filters)
  constraints.push(orderBy('updatedAt', 'desc'))
  if (cursor) constraints.push(startAfter(cursor))
  constraints.push(limit(PRODUCT_PAGE_SIZE))
  const snapshot = await getDocs(query(collection(database(), COLLECTION), ...constraints))
  return {
    products: snapshot.docs.map((item) => mapProduct(item.id, item.data())),
    cursor: snapshot.docs.at(-1) ?? null,
    hasMore: snapshot.docs.length === PRODUCT_PAGE_SIZE,
  }
}

export function subscribePublishedProducts(
  onProducts: (page: ProductPage) => void,
  onError: (error: FirestoreError) => void,
  filters: PublicProductFilters = { search: '', categoryId: 'todos' },
) {
  const constraints: QueryConstraint[] = [where('status', '==', 'published')]
  if (filters.categoryId === 'destacados') constraints.push(where('featured', '==', true))
  else if (filters.categoryId !== 'todos') constraints.push(where('categoryId', '==', filters.categoryId))
  const searchPrefix = normalizeSearch(filters.search).split(' ')[0]
  if (searchPrefix) constraints.push(where('searchPrefixes', 'array-contains', searchPrefix))
  constraints.push(orderBy('sortOrder', 'asc'), orderBy('name', 'asc'), limit(PUBLIC_PRODUCT_PAGE_SIZE))
  const catalogQuery = query(
    collection(database(), COLLECTION),
    ...constraints,
  )
  return onSnapshot(catalogQuery, (snapshot) => {
    onProducts({
      products: snapshot.docs.map((item) => mapProduct(item.id, item.data())),
      cursor: snapshot.docs.at(-1) ?? null,
      hasMore: snapshot.docs.length === PUBLIC_PRODUCT_PAGE_SIZE,
    })
  }, (error) => onError(error))
}

export async function getNextPublishedProducts(cursor: ProductCursor, filters: PublicProductFilters = { search: '', categoryId: 'todos' }): Promise<ProductPage> {
  if (!cursor) return { products: [], cursor: null, hasMore: false }
  const constraints: QueryConstraint[] = [where('status', '==', 'published')]
  if (filters.categoryId === 'destacados') constraints.push(where('featured', '==', true))
  else if (filters.categoryId !== 'todos') constraints.push(where('categoryId', '==', filters.categoryId))
  const searchPrefix = normalizeSearch(filters.search).split(' ')[0]
  if (searchPrefix) constraints.push(where('searchPrefixes', 'array-contains', searchPrefix))
  constraints.push(orderBy('sortOrder', 'asc'), orderBy('name', 'asc'), startAfter(cursor), limit(PUBLIC_PRODUCT_PAGE_SIZE))
  const snapshot = await getDocs(query(collection(database(), COLLECTION), ...constraints))
  return {
    products: snapshot.docs.map((item) => mapProduct(item.id, item.data())),
    cursor: snapshot.docs.at(-1) ?? null,
    hasMore: snapshot.docs.length === PUBLIC_PRODUCT_PAGE_SIZE,
  }
}

export async function getPublishedProductBySlug(slug: string): Promise<Product | null> {
  const snapshot = await getDocs(query(
    collection(database(), COLLECTION),
    where('slug', '==', slug),
    where('status', '==', 'published'),
    limit(1),
  ))
  const result = snapshot.docs[0]
  return result ? mapProduct(result.id, result.data()) : null
}

/** Read the same published ordering as the storefront, then choose matching and featured products without requiring a new composite index. */
export async function getRelatedPublishedProducts(product: Product, count = 4): Promise<Product[]> {
  const db = database()
  const pool = await getDocs(query(
    collection(db, COLLECTION),
    where('status', '==', 'published'),
    orderBy('sortOrder', 'asc'), orderBy('name', 'asc'), limit(60),
  ))
  const candidates = pool.docs.filter((item) => item.id !== product.id).map((item) => mapProduct(item.id, item.data()))
  const sameCategory = candidates.filter((item) => item.categoryId === product.categoryId)
  const featured = candidates.filter((item) => item.featured && item.categoryId !== product.categoryId)
  return [...sameCategory, ...featured].slice(0, count)
}

export async function getAdminProduct(id: string): Promise<Product | null> {
  const snapshot = await getDocFromServer(doc(database(), COLLECTION, id))
  return snapshot.exists() ? mapProduct(snapshot.id, snapshot.data()) : null
}

export async function getProductCounts(): Promise<ProductCounts> {
  const productsRef = collection(database(), COLLECTION)
  const [total, published, unpublished, featured] = await Promise.all([
    getCountFromServer(productsRef),
    getCountFromServer(query(productsRef, where('status', '==', 'published'))),
    getCountFromServer(query(productsRef, where('status', 'in', ['draft', 'hidden']))),
    getCountFromServer(query(productsRef, where('featured', '==', true))),
  ])
  return {
    total: total.data().count,
    published: published.data().count,
    unpublished: unpublished.data().count,
    featured: featured.data().count,
  }
}

async function assertUnique(field: 'slug' | 'skuNormalized', value: string, exceptId?: string) {
  const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where(field, '==', value), limit(2)))
  if (snapshot.docs.some((item) => item.id !== exceptId)) {
    throw new Error(field === 'slug' ? 'Ese slug ya está en uso. Prueba con otro.' : 'Ese código de producto ya está en uso.')
  }
}

export function buildProductData(input: ProductInput, forUpdate: boolean) {
  const name = input.name.trim()
  const slug = input.slug.trim()
  const sku = input.sku.trim().toUpperCase()
  const data: Record<string, unknown> = {
    name,
    slug,
    shortDescription: input.shortDescription.trim(),
    description: input.description.trim(),
    categoryId: input.categoryId,
    saleType: input.saleType,
    status: input.status,
    featured: input.featured,
    isNew: input.isNew,
    sortOrder: input.sortOrder ?? 1000,
    allowColorCustomization: input.allowColorCustomization,
    searchPrefixes: createSearchPrefixes(name, sku),
    updatedAt: serverTimestamp(),
  }
  if (sku) {
    data.sku = sku
    data.skuNormalized = normalizeSearch(sku).replaceAll(' ', '')
  } else {
    if (forUpdate) {
      data.sku = deleteField()
      data.skuNormalized = deleteField()
    }
  }
  if (input.saleType === 'fixed' && typeof input.price === 'number') data.price = input.price
  else if (forUpdate) data.price = deleteField()
  if (input.dimensions?.trim()) data.dimensions = input.dimensions.trim()
  else if (forUpdate) data.dimensions = deleteField()
  if (input.deliveryEstimate?.trim()) data.deliveryEstimate = input.deliveryEstimate.trim()
  else if (forUpdate) data.deliveryEstimate = deleteField()
  if (typeof input.stock === 'number') data.stock = input.stock
  else if (forUpdate) data.stock = deleteField()
  if (input.customizationNote.trim()) data.customizationNote = input.customizationNote.trim()
  else if (forUpdate) data.customizationNote = deleteField()
  if (input.images) {
    const normalizedImages = input.images.map((image, order) => ({ ...image, order, isPrimary: order === 0 }))
    const primary = normalizedImages[0]
    if (primary) {
      data.imageUrl = primary.url
      data.gallery = normalizedImages.slice(1).map((image) => image.url)
      data.images = normalizedImages
    } else if (forUpdate) {
      data.imageUrl = deleteField()
      data.gallery = deleteField()
      data.images = deleteField()
    }
  } else {
    if (typeof input.imageUrl === 'string' && input.imageUrl.trim()) data.imageUrl = input.imageUrl.trim()
    const gallery = input.gallery?.map((url) => url.trim()).filter(Boolean) ?? []
    if (gallery.length) data.gallery = gallery
    else if (input.gallery !== undefined && forUpdate) data.gallery = deleteField()
  }
  return data
}

/** Firestore fields used when creating products, shared by single and CSV entry flows. */
export function buildNewProductData(input: ProductInput) {
  return { ...buildProductData(input, false), createdAt: serverTimestamp() }
}

async function assertProductIsUnique(input: ProductInput) {
  await assertUnique('slug', input.slug.trim())
  const normalizedSku = normalizeSearch(input.sku).replaceAll(' ', '')
  if (normalizedSku) await assertUnique('skuNormalized', normalizedSku)
}

/** Creates a product at a reserved ID after its optional image has uploaded. */
export async function saveNewProductAtId(input: ProductInput, id: string): Promise<string> {
  await assertProductIsUnique(input)
  await setDoc(doc(database(), COLLECTION, id), buildNewProductData(input))
  return id
}

export async function saveProduct(input: ProductInput, id?: string): Promise<string> {
  await assertUnique('slug', input.slug.trim(), id)
  const normalizedSku = normalizeSearch(input.sku).replaceAll(' ', '')
  if (normalizedSku) await assertUnique('skuNormalized', normalizedSku, id)

  const data = buildProductData(input, Boolean(id))
  if (id) {
    await updateDoc(doc(database(), COLLECTION, id), data as UpdateData<DocumentData>)
    return id
  }
  data.createdAt = serverTimestamp()
  const created = await addDoc(collection(database(), COLLECTION), data)
  return created.id
}

export async function setProductStatus(id: string, status: ProductStatus): Promise<void> {
  await updateDoc(doc(database(), COLLECTION, id), { status, updatedAt: serverTimestamp() })
}

export async function deleteProduct(id: string): Promise<void> {
  await deleteDoc(doc(database(), COLLECTION, id))
}
