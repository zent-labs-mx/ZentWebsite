import assert from 'node:assert/strict'

const projectId = 'demo-zent-rules'
const authBase = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1'
const firestoreBase = `http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)`
const key = 'fake-api-key'

function typedFields(values) {
  return Object.fromEntries(Object.entries(values).map(([field, value]) => {
    if (typeof value === 'string') return [field, { stringValue: value }]
    if (typeof value === 'boolean') return [field, { booleanValue: value }]
    if (typeof value === 'number') return [field, { integerValue: String(value) }]
    if (Array.isArray(value)) return [field, { arrayValue: { values: value.map((item) => ({ stringValue: item })) } }]
    if (value?.timestampValue) return [field, value]
    throw new TypeError(`Unsupported test field: ${field}`)
  }))
}

async function request(url, { method = 'GET', token, body } = {}) {
  const response = await fetch(url, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  return { response, data }
}

function assertAllowed(result, label) {
  assert.equal(result.response.ok, true, `${label}: expected allowed, got HTTP ${result.response.status}`)
}

function assertDenied(result, label) {
  assert.equal(result.response.ok, false, `${label}: expected denied, got HTTP ${result.response.status}`)
  assert.ok([401, 403].includes(result.response.status), `${label}: unexpected HTTP ${result.response.status}`)
}

async function createAuthUser(email) {
  const { response, data } = await request(`${authBase}/accounts:signUp?key=${key}`, {
    method: 'POST',
    body: { email, password: 'RulesTest!12345', returnSecureToken: true },
  })
  assert.equal(response.ok, true, `Auth emulator signup failed: HTTP ${response.status}`)
  return { uid: data.localId, token: data.idToken }
}

async function seedDocument(collection, id, values) {
  const { response } = await request(`${firestoreBase}/documents/${collection}?documentId=${encodeURIComponent(id)}`, {
    method: 'POST', token: 'owner', body: { fields: typedFields(values) },
  })
  assert.equal(response.ok, true, `Emulator fixture seed failed for ${collection}/${id}: HTTP ${response.status}`)
}

async function commitProduct(token, id, product, create = false) {
  const fields = { ...product, updatedAt: null }
  const transforms = [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
  if (create) {
    fields.createdAt = null
    transforms.push({ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' })
  }
  delete fields.updatedAt
  if (create) delete fields.createdAt
  const { response, data } = await request(`${firestoreBase}/documents:commit`, {
    method: 'POST', token,
    body: { writes: [{ update: { name: `projects/${projectId}/databases/(default)/documents/products/${id}`, fields: typedFields(fields) }, updateTransforms: transforms }] },
  })
  return { response, data }
}

async function run() {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const admin = await createAuthUser(`admin-${suffix}@example.test`)
  const member = await createAuthUser(`member-${suffix}@example.test`)

  await seedDocument('admins', admin.uid, { role: 'admin' })
  await seedDocument('admins', member.uid, { role: 'member' })
  await seedDocument('products', `published-${suffix}`, { name: 'Pieza publicada', status: 'published' })
  await seedDocument('products', `draft-${suffix}`, { name: 'Borrador privado', status: 'draft' })

  assertAllowed(await request(`${firestoreBase}/documents/admins/${admin.uid}`, { token: admin.token }), 'Administrador consulta su documento de rol')
  assertDenied(await request(`${firestoreBase}/documents/admins/${admin.uid}`, { token: member.token }), 'Usuario no lee autorización ajena')
  assertAllowed(await request(`${firestoreBase}/documents/admins/${member.uid}`, { token: member.token }), 'Usuario consulta su propio documento de rol')
  assertDenied(await request(`${firestoreBase}/documents/admins`, { token: admin.token }), 'Cliente no lista documentos de autorización')
  assertDenied(await request(`${firestoreBase}/documents/admins/${member.uid}`, { method: 'PATCH', token: member.token, body: { fields: typedFields({ role: 'admin' }) } }), 'Cliente no se concede rol')
  assertDenied(await request(`${firestoreBase}/documents/admins/${member.uid}`, { method: 'DELETE', token: member.token }), 'Cliente no borra su permiso')
  assertDenied(await request(`${firestoreBase}/documents/admins?documentId=${member.uid}`, { method: 'POST', token: member.token, body: { fields: typedFields({ role: 'admin' }) } }), 'Cliente no crea permiso')

  assertAllowed(await request(`${firestoreBase}/documents/products/published-${suffix}`), 'Visitante lee producto publicado')
  assertDenied(await request(`${firestoreBase}/documents/products/draft-${suffix}`), 'Visitante no lee borrador')
  assertAllowed(await request(`${firestoreBase}/documents:runQuery`, {
    method: 'POST',
    body: { structuredQuery: { from: [{ collectionId: 'products' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'published' } } } } },
  }), 'Consulta pública filtrada')
  assertDenied(await request(`${firestoreBase}/documents:runQuery`, {
    method: 'POST', body: { structuredQuery: { from: [{ collectionId: 'products' }] } },
  }), 'Consulta pública sin filtro de publicación')

  const productId = `created-${suffix}`
  const product = { name: 'Prueba autorizada', slug: `prueba-${suffix}`, shortDescription: '', description: '', categoryId: 'accesorios', saleType: 'fixed', price: 50, status: 'draft', featured: false, isNew: false, sortOrder: 1000, allowColorCustomization: false, searchPrefixes: ['prueba'] }
  assertDenied(await commitProduct('', `visitor-${suffix}`, product, true), 'Visitante no crea productos')
  assertDenied(await commitProduct(member.token, `member-${suffix}`, product, true), 'Usuario sin rol no crea productos')
  assertDenied(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'PATCH', body: { fields: typedFields({ status: 'hidden' }) } }), 'Visitante no edita productos')
  assertDenied(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'DELETE' }), 'Visitante no elimina productos')
  assertDenied(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'PATCH', token: member.token, body: { fields: typedFields({ status: 'hidden' }) } }), 'Usuario sin rol no edita productos')
  assertDenied(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'DELETE', token: member.token }), 'Usuario sin rol no elimina productos')
  assertAllowed(await commitProduct(admin.token, productId, product, true), 'Administrador con rol crea producto en panel administrativo')
  assertAllowed(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'PATCH', token: admin.token, body: { fields: typedFields({ status: 'hidden' }) } }), 'Administrador con rol edita producto en panel administrativo')
  assertAllowed(await request(`${firestoreBase}/documents/products/published-${suffix}`, { method: 'DELETE', token: admin.token }), 'Administrador con rol puede eliminar desde el panel de tienda')
  await seedDocument('billingOrders', `private-${suffix}`, { amount: 123 })
  assertDenied(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, {}), 'Visitante no lee pedidos de Billing')
  assertDenied(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, { token: member.token }), 'Usuario sin rol no lee pedidos de Billing')
  assertAllowed(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, { token: admin.token }), 'Administrador con rol consulta pedidos de Billing')
  assertDenied(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, { method: 'PATCH', body: { fields: typedFields({ amount: 999 }) } }), 'Visitante no modifica pedidos de Billing')
  assertDenied(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, { method: 'PATCH', token: member.token, body: { fields: typedFields({ amount: 999 }) } }), 'Usuario sin rol no modifica pedidos de Billing')
  assertAllowed(await request(`${firestoreBase}/documents/billingOrders/private-${suffix}`, { method: 'PATCH', token: admin.token, body: { fields: typedFields({ amount: 456 }) } }), 'Administrador con rol modifica pedidos de Billing')
  assertDenied(await request(`${firestoreBase}/documents/private/example`, { token: admin.token }), 'Colección privada no declarada permanece bloqueada')

  console.log('Firestore rules emulator checks passed: 27 authorization/read/write assertions; a real owner-account write still requires a Firebase Console smoke test.')
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Firestore rule check failed.')
  process.exitCode = 1
})
