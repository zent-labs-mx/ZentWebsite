const env = (globalThis as typeof globalThis & {
  process?: { env?: Record<string, string | undefined> }
}).process?.env ?? {}

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' }
const json = (body: Record<string, string | boolean>, status = 200) => new Response(JSON.stringify(body), { status, headers })
const encoder = new TextEncoder()

async function hmac(key: Uint8Array | string, value: string): Promise<Uint8Array> {
  const raw = typeof key === 'string' ? encoder.encode(key) : key
  const cryptoKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(value)))
}

async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
}

async function isAuthorizedAdmin(idToken: string): Promise<boolean> {
  const apiKey = env.FIREBASE_WEB_API_KEY
  const projectId = env.FIREBASE_PROJECT_ID
  if (!apiKey || !projectId) return false
  const identity = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
  })
  if (!identity.ok) return false
  const identityData = await identity.json() as { users?: Array<{ localId?: string }> }
  const uid = identityData.users?.[0]?.localId
  if (!uid) return false
  const roleResponse = await fetch(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admins/${encodeURIComponent(uid)}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  })
  if (!roleResponse.ok) return false
  const roleDocument = await roleResponse.json() as { fields?: { role?: { stringValue?: string } } }
  return roleDocument.fields?.role?.stringValue === 'admin'
}

async function signedPutUrl(key: string, contentType: string): Promise<string> {
  const accountId = env.R2_ACCOUNT_ID!
  const bucket = env.R2_BUCKET_NAME!
  const accessKey = env.R2_ACCESS_KEY_ID!
  const secretKey = env.R2_SECRET_ACCESS_KEY!
  const host = `${accountId}.r2.cloudflarestorage.com`
  const now = new Date()
  const date = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const day = date.slice(0, 8)
  const scope = `${day}/auto/s3/aws4_request`
  const uri = `/${awsEncode(bucket)}/${key.split('/').map(awsEncode).join('/')}`
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKey}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': '600',
    'X-Amz-SignedHeaders': 'content-type;host',
  }
  const canonicalQuery = Object.entries(query).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${awsEncode(name)}=${awsEncode(value)}`).join('&')
  const canonicalRequest = `PUT\n${uri}\n${canonicalQuery}\ncontent-type:${contentType}\nhost:${host}\ncontent-type;host\nUNSIGNED-PAYLOAD`
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, await sha256(canonicalRequest)].join('\n')
  const dateKey = await hmac(`AWS4${secretKey}`, day)
  const regionKey = await hmac(dateKey, 'auto')
  const serviceKey = await hmac(regionKey, 's3')
  const signingKey = await hmac(serviceKey, 'aws4_request')
  const signature = hex(await hmac(signingKey, stringToSign))
  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

async function signedDeleteUrl(key: string): Promise<string> {
  const accountId = env.R2_ACCOUNT_ID!
  const bucket = env.R2_BUCKET_NAME!
  const accessKey = env.R2_ACCESS_KEY_ID!
  const secretKey = env.R2_SECRET_ACCESS_KEY!
  const host = `${accountId}.r2.cloudflarestorage.com`
  const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
  const day = date.slice(0, 8)
  const scope = `${day}/auto/s3/aws4_request`
  const uri = `/${awsEncode(bucket)}/${key.split('/').map(awsEncode).join('/')}`
  const query: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKey}/${scope}`,
    'X-Amz-Date': date,
    'X-Amz-Expires': '600',
    'X-Amz-SignedHeaders': 'host',
  }
  const canonicalQuery = Object.entries(query).sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${awsEncode(name)}=${awsEncode(value)}`).join('&')
  const canonicalRequest = `DELETE\n${uri}\n${canonicalQuery}\nhost:${host}\nhost\nUNSIGNED-PAYLOAD`
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, await sha256(canonicalRequest)].join('\n')
  const dateKey = await hmac(`AWS4${secretKey}`, day)
  const regionKey = await hmac(dateKey, 'auto')
  const serviceKey = await hmac(regionKey, 's3')
  const signingKey = await hmac(serviceKey, 'aws4_request')
  const signature = hex(await hmac(signingKey, stringToSign))
  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'GET') return json({ configured: Boolean(env.R2_ACCOUNT_ID && env.R2_BUCKET_NAME && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_PUBLIC_BASE_URL) })
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405)
    const authorization = request.headers.get('Authorization') ?? ''
    const token = authorization.match(/^Bearer\s+([^\s]+)$/i)?.[1]
    if (!token || token.length > 12000) return json({ error: 'Inicia sesión como administrador para subir imágenes.' }, 401)
    const { R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_BASE_URL } = env
    if (!R2_ACCOUNT_ID || !R2_BUCKET_NAME || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_PUBLIC_BASE_URL) {
      return json({ error: 'Cloudflare R2 aún no está configurado en el backend.' }, 503)
    }
    try {
      if (!await isAuthorizedAdmin(token)) return json({ error: 'Tu cuenta no tiene permisos para subir imágenes.' }, 403)
      const input = await request.json() as { action?: unknown; productId?: unknown; objectKey?: unknown; assetType?: unknown; contentType?: unknown; size?: unknown }
      if (typeof input.productId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.productId)) return json({ error: 'Identificador de producto no válido.' }, 400)
      const assetFolder = input.assetType === 'category' ? 'categories' : 'products'
      if (input.action === 'delete') {
        if (typeof input.objectKey !== 'string' || !input.objectKey.startsWith(`${assetFolder}/${input.productId}/`) || input.objectKey.includes('..') || !/^(products|categories)\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+\.(webp|png|jpg)$/.test(input.objectKey)) {
          return json({ error: 'La clave de imagen no pertenece a este producto.' }, 400)
        }
        return json({ deleteUrl: await signedDeleteUrl(input.objectKey) })
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(String(input.contentType))) return json({ error: 'Formato de imagen no admitido.' }, 400)
      if (typeof input.size !== 'number' || input.size <= 0 || input.size > 5 * 1024 * 1024) return json({ error: 'La imagen supera el tamaño permitido de 5 MB.' }, 400)
      const extension = input.contentType === 'image/jpeg' ? 'jpg' : input.contentType === 'image/png' ? 'png' : 'webp'
      const key = `${assetFolder}/${input.productId}/${crypto.randomUUID()}.${extension}`
      const base = R2_PUBLIC_BASE_URL.replace(/\/+$/, '')
      return json({ uploadUrl: await signedPutUrl(key, String(input.contentType)), objectKey: key, publicUrl: `${base}/${key}` })
    } catch {
      return json({ error: 'No se pudo verificar el acceso o preparar la carga. Inténtalo de nuevo.' }, 503)
    }
  },
}
