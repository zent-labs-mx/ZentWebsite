import { firebaseAuth } from './firebase'
import type { ProductImageAsset } from '../types/product'

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

interface R2UploadGrant {
  configured?: boolean
  uploadUrl?: string
  objectKey?: string
  publicUrl?: string
  error?: string
}

export function validateProductImage(file: File): string | null {
  if (!acceptedTypes.has(file.type)) return 'Elige una imagen JPG, PNG o WebP.'
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'La imagen no puede superar 5 MB.'
  return null
}

export function isDisplayableProductImage(value: string | undefined): value is string {
  if (!value || value.startsWith('gs://')) return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export async function uploadProductImage(
  productId: string,
  file: File,
  onProgress?: (percent: number) => void,
  assetType: 'product' | 'category' = 'product',
): Promise<Omit<ProductImageAsset, 'order' | 'isPrimary'>> {
  const validationError = validateProductImage(file)
  if (validationError) throw new Error(validationError)
  const optimized = await optimizeImage(file)
  const uploaded = await uploadToR2(optimized.file, productId, onProgress, assetType)
  return {
    id: globalThis.crypto.randomUUID(),
    url: uploaded.url,
    objectKey: uploaded.objectKey,
    originalName: file.name,
    width: optimized.width,
    height: optimized.height,
    sizeBytes: optimized.file.size,
    format: optimized.file.type.replace('image/', ''),
  }
}

export async function deleteProductImageObject(productId: string, objectKey: string, assetType: 'product' | 'category' = 'product'): Promise<void> {
  const user = firebaseAuth?.currentUser
  if (!user) throw new Error('Inicia sesión como administrador antes de eliminar imágenes.')
  const idToken = await user.getIdToken()
  const response = await fetch('/api/r2-upload-auth', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete', productId, objectKey, assetType }),
  })
  const grant = await response.json() as { deleteUrl?: string; error?: string }
  if (!response.ok || !grant.deleteUrl) throw new Error(grant.error || 'No se pudo autorizar la eliminación de la imagen.')
  const result = await fetch(grant.deleteUrl, { method: 'DELETE' })
  if (!result.ok) throw new Error(`R2 no pudo eliminar la imagen (HTTP ${result.status}).`)
}

async function uploadToR2(file: File, productId: string, onProgress?: (percent: number) => void, assetType: 'product' | 'category' = 'product'): Promise<{ url: string; objectKey: string }> {
  const user = firebaseAuth?.currentUser
  if (!user) throw new Error('Inicia sesión con tu cuenta administradora antes de subir imágenes.')
  const idToken = await user.getIdToken()
  const grantResponse = await fetch('/api/r2-upload-auth', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ productId, contentType: file.type, size: file.size, assetType }),
  })
  if (grantResponse.status === 404) {
    throw new Error('No se encontró la función local de R2. Inicia el proyecto con «npm run dev:vercel» y abre http://localhost:3000 para ejecutar las funciones de Vercel.')
  }
  const grant = await grantResponse.json().catch(() => ({})) as R2UploadGrant
  if (!grantResponse.ok || !grant.uploadUrl || !grant.publicUrl || !grant.objectKey) {
    throw new Error(grant.error || 'No se pudo autorizar la carga segura a Cloudflare R2.')
  }
  await new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('PUT', grant.uploadUrl!)
    request.setRequestHeader('Content-Type', file.type)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    }
    request.onerror = () => reject(new Error('No se pudo conectar con Cloudflare R2. Revisa la política CORS del bucket.'))
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(`Cloudflare R2 rechazó la carga (HTTP ${request.status}).`))
        return
      }
      onProgress?.(100)
      resolve()
    }
    request.send(file)
  })
  return { url: grant.publicUrl, objectKey: grant.objectKey }
}

async function optimizeImage(file: File): Promise<{ file: File; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const sourceWidth = bitmap.width
  const sourceHeight = bitmap.height
  const scale = Math.min(1, 2000 / Math.max(sourceWidth, sourceHeight))
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) { bitmap.close(); throw new Error('No se pudo preparar la imagen en este navegador.') }
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('No se pudo optimizar la imagen.')), 'image/webp', 0.9))
  if (blob.type !== 'image/webp' || blob.size >= file.size) return { file, width: sourceWidth, height: sourceHeight }
  return { file: new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.webp`, { type: 'image/webp', lastModified: Date.now() }), width, height }
}

export function productImageErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'No se pudo procesar la imagen.'
}
