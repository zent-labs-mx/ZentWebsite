export interface ProductCategory {
  id: string
  label: string
}

/** Current catalog taxonomy; this project has no Firestore categories collection yet. */
export const productCategories: ProductCategory[] = [
  { id: 'juguetes', label: 'Juguetes y figuras' },
  { id: 'accesorios', label: 'Accesorios' },
  { id: 'hogar', label: 'Hogar y organización' },
  { id: 'regalos', label: 'Llaveros y regalos' },
  { id: 'personalizados', label: 'Personalizados' },
]

export function getCategoryLabel(categoryId: string): string {
  return productCategories.find((category) => category.id === categoryId)?.label ?? 'Sin categoría'
}
