import { collection, doc, getDocsFromServer, query, where, writeBatch } from 'firebase/firestore'
import { firestoreDb } from './firebase'
import { buildNewProductData, normalizeSearch } from './products'
import type { ProductInput } from '../types/product'

const COLLECTION = 'products'
const QUERY_VALUE_LIMIT = 25
const FIRESTORE_BATCH_SIZE = 400

export interface ProductImportCandidate {
  rowNumber: number
  product: ProductInput
}

export interface ProductImportConflicts {
  slugs: Set<string>
  skuNormalized: Set<string>
}

export interface ProductImportResult {
  created: number
  skipped: Array<{ rowNumber: number; reason: string }>
  errors: Array<{ rowNumber: number; reason: string }>
}

function database() {
  if (!firestoreDb) throw new Error('Firebase no está configurado en este entorno.')
  return firestoreDb
}

function slices<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size))
  return result
}

export async function findProductImportConflicts(products: ProductInput[]): Promise<ProductImportConflicts> {
  const slugs = [...new Set(products.map((product) => product.slug.trim()).filter(Boolean))]
  const skus = [...new Set(products.map((product) => normalizeSearch(product.sku).replaceAll(' ', '')).filter(Boolean))]
  const conflicts: ProductImportConflicts = { slugs: new Set(), skuNormalized: new Set() }

  for (const values of slices(slugs, QUERY_VALUE_LIMIT)) {
    const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where('slug', 'in', values)))
    for (const item of snapshot.docs) conflicts.slugs.add(String(item.get('slug')))
  }
  for (const values of slices(skus, QUERY_VALUE_LIMIT)) {
    const snapshot = await getDocsFromServer(query(collection(database(), COLLECTION), where('skuNormalized', 'in', values)))
    for (const item of snapshot.docs) conflicts.skuNormalized.add(String(item.get('skuNormalized')))
  }
  return conflicts
}

function conflictReason(product: ProductInput, conflicts: ProductImportConflicts): string | null {
  if (conflicts.slugs.has(product.slug.trim())) return 'Ya existe un producto con este slug.'
  const sku = normalizeSearch(product.sku).replaceAll(' ', '')
  if (sku && conflicts.skuNormalized.has(sku)) return 'Ya existe un producto con este SKU.'
  return null
}

/** Rechecks duplicates, skips them, and writes at most 400 products per atomic Firestore batch. */
export async function importProductsInBatches(candidates: ProductImportCandidate[]): Promise<ProductImportResult> {
  if (!candidates.length) return { created: 0, skipped: [], errors: [] }
  const conflicts = await findProductImportConflicts(candidates.map((candidate) => candidate.product))
  const ready: ProductImportCandidate[] = []
  const skipped: ProductImportResult['skipped'] = []

  for (const candidate of candidates) {
    const reason = conflictReason(candidate.product, conflicts)
    if (reason) skipped.push({ rowNumber: candidate.rowNumber, reason })
    else ready.push(candidate)
  }

  let created = 0
  const errors: ProductImportResult['errors'] = []
  for (const group of slices(ready, FIRESTORE_BATCH_SIZE)) {
    const batch = writeBatch(database())
    for (const candidate of group) {
      const productRef = doc(collection(database(), COLLECTION))
      batch.set(productRef, buildNewProductData(candidate.product))
    }

    try {
      await batch.commit()
      created += group.length
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Firestore rechazó este lote.'
      errors.push(...group.map((candidate) => ({ rowNumber: candidate.rowNumber, reason })))
    }
  }

  return { created, skipped, errors }
}
