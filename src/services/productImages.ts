import { firebaseAuth } from './firebase'

export const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const IMAGEKIT_ENDPOINT = 'https://ik.imagekit.io/gtnqnatrb/'
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

interface ImageKitAuthResponse {
  token: string
  expire: number
  signature: string
  publicKey: string
}

interface ImageKitUploadResponse {
  url?: string
  message?: string
  help?: string
}

export function validateProductImage(file: File): string | null {
  if (!acceptedTypes.has(file.type)) return 'Elige una imagen JPG, PNG o WebP.'
  if (file.size > PRODUCT_IMAGE_MAX_BYTES) return 'La imagen no puede superar 5 MB.'
  return null
}

export function isImageKitProductUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'ik.imagekit.io'
      && url.pathname.startsWith('/gtnqnatrb/')
  } catch {
    return false
  }
}

export function isDisplayableProductImage(value: string | undefined): value is string {
  if (!value || value.startsWith('gs://')) return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function responseError(payload: ImageKitUploadResponse, fallback: string): Error {
  return new Error(payload.message || payload.help || fallback)
}

async function requestUploadSignature(): Promise<ImageKitAuthResponse> {
  const user = firebaseAuth?.currentUser
  if (!user) throw new Error('Inicia sesión con tu cuenta administradora antes de subir imágenes.')
  const idToken = await user.getIdToken()
  const response = await fetch('/api/imagekit-auth', {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  })
  const payload = await response.json() as Partial<ImageKitAuthResponse> & ImageKitUploadResponse
  if (!response.ok) throw responseError(payload, 'No se pudo autorizar la carga segura de la imagen.')
  if (!payload.token || !payload.signature || !payload.publicKey || typeof payload.expire !== 'number') {
    throw new Error('El servicio de firma devolvió una respuesta incompleta.')
  }
  return payload as ImageKitAuthResponse
}

function uploadWithProgress(file: File, productId: string, auth: ImageKitAuthResponse, onProgress?: (percent: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', 'https://upload.imagekit.io/api/v1/files/upload')
    request.responseType = 'json'
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    }
    request.onerror = () => reject(new Error('No se pudo conectar con ImageKit. Revisa tu conexión e inténtalo de nuevo.'))
    request.onabort = () => reject(new Error('La carga de imagen se canceló.'))
    request.onload = () => {
      const payload = request.response as ImageKitUploadResponse | null
      if (request.status < 200 || request.status >= 300) {
        reject(responseError(payload ?? {}, `ImageKit rechazó la carga (HTTP ${request.status}).`))
        return
      }
      if (!payload?.url || !isImageKitProductUrl(payload.url)) {
        reject(new Error('ImageKit devolvió una URL que no pertenece al endpoint configurado.'))
        return
      }
      onProgress?.(100)
      resolve(payload.url)
    }

    const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp'
    const formData = new FormData()
    formData.append('file', file)
    formData.append('fileName', `${productId}-${globalThis.crypto.randomUUID()}.${extension}`)
    formData.append('folder', '/zent/products')
    formData.append('useUniqueFileName', 'true')
    formData.append('publicKey', auth.publicKey)
    formData.append('token', auth.token)
    formData.append('expire', String(auth.expire))
    formData.append('signature', auth.signature)
    request.send(formData)
  })
}

export async function uploadProductImage(
  productId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const validationError = validateProductImage(file)
  if (validationError) throw new Error(validationError)
  const auth = await requestUploadSignature()
  return uploadWithProgress(file, productId, auth, onProgress)
}

export function productImageErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'No se pudo procesar la imagen.'
}
