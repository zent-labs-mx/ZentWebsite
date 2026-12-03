import { collection, doc, getDocsFromServer, query, where, writeBatch, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore'
import { firestoreDb } from './firebase'
import { buildNewProductData, buildProductData, normalizeSearch } from './products'
import type { ProductInput } from '../types/product'

const COLLECTION = 'products'
const QUERY_VALUE_LIMIT = 25
const FIRESTORE_BATCH_SIZE = 400
export interface ProductImportCandidate { rowNumber: number; product: ProductInput }
export interface ExistingProductMatch { id: string; sku: string; slug: string }
export interface ProductImportMatches { bySku: Map<string, ExistingProductMatch[]>; bySlug: Map<string, ExistingProductMatch> }
export interface ProductImportResult {
  created: number
  updated: number
  skipped: Array<{ rowNumber: number; reason: string }>
  errors: Array<{ rowNumber: number; reason: string }>
  succeededRows: number[]
  createdRows: number[]
  updatedRows: number[]
}
function database() {
  if (!firestoreDb) throw new Error('Firebase no está configurado en este entorno.')
  return firestoreDb
}
function slices<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size))
  return groups
}
function skuKey(value: string) { return normalizeSearch(value).replaceAll(' ', '') }
function addDocMatch(target: Map<string, ExistingProductMatch[]>, snapshot: QueryDocumentSnapshot<DocumentData>) {
  const sku = String(snapshot.get('sku') ?? '')
  if (!sku) return
  const key = skuKey(sku)
  const current = target.get(key) ?? []
  if (!current.some((match) => match.id === snapshot.id)) current.push({ id: snapshot.id, sku, slug: String(snapshot.get('slug') ?? '') })
  target.set(key, current)
}
export async function findProductImportConflicts(products: ProductInput[]): Promise<ProductImportMatches> {
  const slugs = [...new Set(products.map((product) => product.slug.trim()).filter(Boolean))]
  const skus = [...new Set(products.map((product) => product.sku.trim().toUpperCase()).filter(Boolean))]
  const normalizedSkus = [...new Set(skus.map(skuKey))]
  const matches: ProductImportMatches = { bySku: new Map(), bySlug: new Map() }
  const foundById = new Map<string, QueryDocumentSnapshot<DocumentData>>()
  for (const values of slices(normalizedSkus, QUERY_VALUE_LIMIT)) {
    const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where('skuNormalized', 'in', values)))
    snapshot.docs.forEach((item) => foundById.set(item.id, item))
  }
  // Include old records that have a sku but predate skuNormalized.
  for (const values of slices(skus, QUERY_VALUE_LIMIT)) {
    const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where('sku', 'in', values)))
    snapshot.docs.forEach((item) => foundById.set(item.id, item))
  }
  for (const values of slices(slugs, QUERY_VALUE_LIMIT)) {
    const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where('slug', 'in', values)))
    snapshot.docs.forEach((item) => foundById.set(item.id, item))
  }
  for (const snapshot of foundById.values()) {
    addDocMatch(matches.bySku, snapshot)
    const slug = String(snapshot.get('slug') ?? '')
    if (slug) matches.bySlug.set(slug, { id: snapshot.id, sku: String(snapshot.get('sku') ?? ''), slug })
  }
  return matches
}
function resolveTarget(candidate: ProductImportCandidate, matches: ProductImportMatches): { id?: string; error?: string } {
  const sku = skuKey(candidate.product.sku)
  const existing = matches.bySku.get(sku) ?? []
  if (existing.length > 1) return { error: `sku: hay ${existing.length} productos actuales con este SKU; corrige el catálogo antes de importar.` }
  const slugOwner = matches.bySlug.get(candidate.product.slug.trim())
  if (existing.length === 1) {
    if (slugOwner && slugOwner.id !== existing[0].id) return { error: 'slug: ya pertenece a otro producto; no se actualizó ningún registro.' }
    return { id: existing[0].id }
  }
  if (slugOwner) return { error: 'slug: ya pertenece a un producto con otro SKU; no se sobrescribió.' }
  return {}
}
/** Rechecks SKU/slug ownership, then performs idempotent creates or updates in Firestore batches. */
export async function importProductsInBatches(candidates: ProductImportCandidate[]): Promise<ProductImportResult> {
  const result: ProductImportResult = { created: 0, updated: 0, skipped: [], errors: [], succeededRows: [], createdRows: [], updatedRows: [] }
  if (!candidates.length) return result
  const matches = await findProductImportConflicts(candidates.map(({ product }) => product))
  const ready: Array<ProductImportCandidate & { existingId?: string }> = []
  for (const candidate of candidates) {
    const target = resolveTarget(candidate, matches)
    if (target.error) result.errors.push({ rowNumber: candidate.rowNumber, reason: target.error })
    else ready.push({ ...candidate, existingId: target.id })
  }
  for (const group of slices(ready, FIRESTORE_BATCH_SIZE)) {
    const batch = writeBatch(database())
    for (const candidate of group) {
      const reference = candidate.existingId
        ? doc(database(), COLLECTION, candidate.existingId)
        : doc(collection(database(), COLLECTION))
      const data = candidate.existingId ? buildProductData(candidate.product, true) : buildNewProductData(candidate.product)
      batch.set(reference, data, { merge: Boolean(candidate.existingId) })
    }
    try {
      await batch.commit()
      for (const candidate of group) {
        result.succeededRows.push(candidate.rowNumber)
        if (candidate.existingId) { result.updated += 1; result.updatedRows.push(candidate.rowNumber) }
        else { result.created += 1; result.createdRows.push(candidate.rowNumber) }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Firestore rechazó este lote.'
      result.errors.push(...group.map((candidate) => ({ rowNumber: candidate.rowNumber, reason })))
    }
  }
  return result
}
