import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore'
import { productCategories } from '../data/categories'
import { firestoreDb } from './firebase'
import type { ProductImageAsset } from '../types/product'

export interface ProductCategory { id: string; label: string; description?: string; active: boolean; featured: boolean; sortOrder: number; coverImage?: ProductImageAsset }
const COLLECTION = 'categories'
const PRODUCTS = 'products'

export function categoryIdFromLabel(label: string): string {
  return label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function database() {
  if (!firestoreDb) throw new Error('Firebase no está configurado en este entorno.')
  return firestoreDb
}

export async function getCategories(options: { includeInactive?: boolean } = {}): Promise<ProductCategory[]> {
  let categories: ProductCategory[]
  try {
    const snapshot = await getDocs(query(collection(database(), COLLECTION), orderBy('sortOrder', 'asc')))
    categories = snapshot.empty
      ? productCategories.map((category, index) => ({ ...category, active: true, featured: true, sortOrder: index }))
      : snapshot.docs.map((item) => {
        const data = item.data()
        const cover = data.coverImage && typeof data.coverImage === 'object' && typeof data.coverImage.url === 'string'
          ? { ...data.coverImage, id: String(data.coverImage.id ?? data.coverImage.url), order: 0, isPrimary: true } as ProductImageAsset
          : typeof data.coverImageUrl === 'string' ? { id: data.coverImageUrl, url: data.coverImageUrl, order: 0, isPrimary: true } : undefined
        return { id: item.id, label: String(data.label ?? item.id), description: typeof data.description === 'string' ? data.description : undefined, active: data.active !== false, featured: data.featured !== false, sortOrder: Number(data.sortOrder ?? 0), coverImage: cover }
      })
  } catch {
    categories = productCategories.map((category, index) => ({ ...category, active: true, featured: true, sortOrder: index }))
  }
  return options.includeInactive ? categories : categories.filter((category) => category.active)
}

async function seedCategoriesIfNeeded(db: NonNullable<typeof firestoreDb>) {
  const existing = await getDocs(collection(db, COLLECTION))
  if (existing.empty) {
    const batch = writeBatch(db)
    productCategories.forEach((item, index) => batch.set(doc(db, COLLECTION, item.id), {
      label: item.label, active: true, sortOrder: index, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }))
    await batch.commit()
  }
}

export async function saveCategory(category: { id?: string; previousId?: string; label: string; description?: string; active: boolean; featured?: boolean; sortOrder: number; coverImage?: ProductImageAsset | null }): Promise<void> {
  const db = database()
  await seedCategoriesIfNeeded(db)
  const id = category.id ?? categoryIdFromLabel(category.label)
  if (!id) throw new Error('Escribe un nombre válido para la categoría.')
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error('El ID debe usar minúsculas, números y guiones.')
  const previousId = category.previousId
  const isNewId = !previousId
  const idChanged = Boolean(previousId && previousId !== id)
  if ((isNewId || idChanged) && (await getDoc(doc(db, COLLECTION, id))).exists()) {
    throw new Error('Ya existe una categoría con ese nombre o ID.')
  }
  if (isNewId) {
    await setDoc(doc(db, COLLECTION, id), {
      label: category.label.trim(), description: category.description?.trim() ?? '', active: category.active, featured: category.featured !== false, sortOrder: category.sortOrder,
      ...(category.coverImage !== undefined ? { coverImage: category.coverImage } : {}),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })
    return
  }

  if (idChanged) {
    const oldCategory = await getDoc(doc(db, COLLECTION, previousId))
    if (!oldCategory.exists()) throw new Error('La categoría original ya no existe. Recarga la página.')
    await setDoc(doc(db, COLLECTION, id), {
      label: category.label.trim(), description: category.description?.trim() ?? '', active: category.active, featured: category.featured !== false, sortOrder: category.sortOrder,
      ...(category.coverImage !== undefined ? { coverImage: category.coverImage } : {}),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })
    const products = await getDocs(query(collection(db, PRODUCTS), where('categoryId', '==', previousId)))
    for (let offset = 0; offset < products.docs.length; offset += 450) {
      const batch = writeBatch(db)
      products.docs.slice(offset, offset + 450).forEach((product) => batch.update(product.ref, { categoryId: id, updatedAt: serverTimestamp() }))
      await batch.commit()
    }
    await deleteDoc(doc(db, COLLECTION, previousId))
    return
  }

  await updateDoc(doc(db, COLLECTION, id), {
      label: category.label.trim(), description: category.description?.trim() ?? '', active: category.active, featured: category.featured !== false, sortOrder: category.sortOrder,
      ...(category.coverImage !== undefined ? { coverImage: category.coverImage } : {}), updatedAt: serverTimestamp(),
  })
}

export async function deleteCategory(id: string): Promise<void> {
  const db = database()
  await seedCategoriesIfNeeded(db)
  await deleteDoc(doc(db, COLLECTION, id))
}
