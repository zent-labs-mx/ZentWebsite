import { AUTHORIZED_ADMIN_UID } from '../src/config/admin'

const serverEnvironment = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> }
}).process?.env ?? {}

const noStoreHeaders = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' }

function json(data: Record<string, string | number>, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: noStoreHeaders })
}

async function hmacSha1Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function verifyAuthorizedAdmin(idToken: string, apiKey: string, projectId: string): Promise<boolean> {
  const identityResponse = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  })
  if (!identityResponse.ok) return false

  const identityData = await identityResponse.json() as { users?: Array<{ localId?: string }> }
  if (identityData.users?.[0]?.localId !== AUTHORIZED_ADMIN_UID) return false

  // Firestore security rules allow this UID to read only its own admins/{uid} record.
  // The token is forwarded unchanged so the role check is enforced by Firestore too.
  const roleUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admins/${encodeURIComponent(AUTHORIZED_ADMIN_UID)}`
  const roleResponse = await fetch(roleUrl, { headers: { Authorization: `Bearer ${idToken}` } })
  if (!roleResponse.ok) return false
  const roleDocument = await roleResponse.json() as { fields?: { role?: { stringValue?: string } } }
  return roleDocument.fields?.role?.stringValue === 'admin'
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)

    const imageKitPublicKey = serverEnvironment.IMAGEKIT_PUBLIC_KEY
    const imageKitPrivateKey = serverEnvironment.IMAGEKIT_PRIVATE_KEY
    const firebaseApiKey = serverEnvironment.FIREBASE_WEB_API_KEY
    const firebaseProjectId = serverEnvironment.FIREBASE_PROJECT_ID
    if (!imageKitPublicKey || !imageKitPrivateKey || !firebaseApiKey || !firebaseProjectId) {
      return json({ error: 'El servicio de carga de imágenes no está configurado.' }, 503)
    }

    const authorization = request.headers.get('Authorization') ?? ''
    const match = authorization.match(/^Bearer\s+([^\s]+)$/i)
    if (!match || match[1].length > 12000) return json({ error: 'Inicia sesión como administrador para subir imágenes.' }, 401)

    try {
      const isAdmin = await verifyAuthorizedAdmin(match[1], firebaseApiKey, firebaseProjectId)
      if (!isAdmin) return json({ error: 'Tu cuenta no tiene permisos para subir imágenes.' }, 403)

      const token = crypto.randomUUID()
      const expire = Math.floor(Date.now() / 1000) + 10 * 60
      const signature = await hmacSha1Hex(imageKitPrivateKey, `${token}${expire}`)
      return json({ token, expire, signature, publicKey: imageKitPublicKey })
    } catch {
      return json({ error: 'No se pudo verificar la sesión administradora. Inténtalo de nuevo.' }, 503)
    }
  },
}
