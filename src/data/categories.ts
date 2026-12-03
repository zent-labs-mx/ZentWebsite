export interface ProductCategory {
  id: string
  label: string
}

/** Fallback taxonomy and seed records used when the Firestore categories collection is empty. */
export const productCategories: ProductCategory[] = [
  { id: 'organizacion-oficina', label: 'Organización y oficina' },
  { id: 'hogar-decoracion', label: 'Hogar y decoración' },
  { id: 'personalizados', label: 'Personalizados' },
  { id: 'accesorios-soportes', label: 'Accesorios y soportes' },
  { id: 'gaming-cultura-pop', label: 'Gaming y cultura pop' },
  { id: 'halloween-temporada', label: 'Halloween y temporada' },
  { id: 'accesorios-personales', label: 'Accesorios personales' },
  { id: 'ikea-skadis', label: 'IKEA SKÅDIS' },
]

export function getCategoryLabel(categoryId: string): string {
  return productCategories.find((category) => category.id === categoryId)?.label ?? 'Sin categoría'
}
