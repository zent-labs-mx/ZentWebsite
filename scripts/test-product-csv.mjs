import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const csvSource = await readFile(new URL('../src/services/productCsv.ts', import.meta.url), 'utf8')
const sourceWithCategories = csvSource.replace(
  "import { productCategories } from '../data/categories'",
  "const productCategories = [{ id: 'juguetes' }, { id: 'accesorios' }, { id: 'hogar' }, { id: 'regalos' }, { id: 'personalizados' }]",
)
assert.notEqual(sourceWithCategories, csvSource, 'test harness should inject the live category IDs')
const javascript = ts.transpileModule(sourceWithCategories, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const csv = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)
const headers = csv.PRODUCT_CSV_HEADERS

function row(overrides = {}) {
  const values = {
    name: 'Porta Kleenex “Crayola”', slug: 'porta-kleenex-crayola', shortDescription: 'Accesorio con diseño de lápiz.',
    description: 'Descripción con acentos, “comillas” y separador; incluido.', categoryId: 'regalos', sku: 'ZNT-001',
    saleType: 'fixed', price: '60', status: 'published', featured: 'TRUE', isNew: 'sí', sortOrder: '1000', stock: '',
    allowColorCustomization: 'FALSE', customizationNote: 'Sujeto a disponibilidad', imageUrl: 'https://pub-a636136169ac48cd81072ada8a8658fa.r2.dev/products/test/ZNT-001.webp',
    ...overrides,
  }
  return headers.map((header) => {
    const value = String(values[header] ?? '')
    return /[;",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
  }).join(';')
}
function document(...rows) { return `${headers.join(';')}\r\n${rows.join('\r\n')}\r\n` }

test('detects semicolon and comma delimiters', () => {
  assert.equal(csv.parseProductCsv(document(row())).delimiter, ';')
  const commaHeaders = headers.join(',')
  const commaRow = headers.map(() => '').join(',')
  assert.equal(csv.parseProductCsv(`${commaHeaders}\n${commaRow}\n`).delimiter, ',')
})
test('parses accented text, quotes and embedded separators with real data types', () => {
  const parsed = csv.parseProductCsv(document(row()))
  assert.equal(parsed.headerError, null)
  assert.equal(parsed.rows[0].product.name, 'Porta Kleenex “Crayola”')
  assert.equal(parsed.rows[0].product.description, 'Descripción con acentos, “comillas” y separador; incluido.')
  assert.equal(parsed.rows[0].product.featured, true)
  assert.equal(parsed.rows[0].product.isNew, true)
  assert.equal(typeof parsed.rows[0].product.price, 'number')
  assert.equal(parsed.rows[0].product.stock, undefined)
  assert.equal(parsed.rows[0].product.imageUrl, 'https://pub-a636136169ac48cd81072ada8a8658fa.r2.dev/products/test/ZNT-001.webp')
})
test('parses a new fixed price product with a Cloudflare R2 URL', () => {
  const product = csv.parseProductCsv(document(row())).rows[0].product
  assert.equal(product.saleType, 'fixed')
  assert.equal(product.price, 60)
  assert.equal(product.imageUrl.includes('.r2.dev/products/'), true)
})
test('accepts color customization and quote products without a price', () => {
  const parsed = csv.parseProductCsv(document(row({ sku: 'ZNT-002', allowColorCustomization: 'TRUE' }), row({ sku: 'ZNT-003', saleType: 'quote', price: '' })))
  assert.equal(parsed.rows[0].product.allowColorCustomization, true)
  assert.equal(parsed.rows[1].product.saleType, 'quote')
  assert.equal(parsed.rows[1].product.price, undefined)
})
test('marks an existing-product shaped row with blank stock as unknown', () => {
  const product = csv.parseProductCsv(document(row({ stock: '' }))).rows[0].product
  assert.equal(product.stock, undefined)
})
test('rejects nonexistent categories', () => {
  assert.match(csv.parseProductCsv(document(row({ categoryId: 'CAT-001' }))).rows[0].errors.join(' '), /categoryId/)
})
test('marks both rows when the file repeats a SKU', () => {
  const parsed = csv.parseProductCsv(document(row(), row({ name: 'Otro producto', slug: 'otro-producto' })))
  assert.equal(parsed.rows.every((item) => !item.product && item.errors.some((error) => error.includes('sku: duplicado'))), true)
})
test('rejects invalid prices', () => {
  assert.match(csv.parseProductCsv(document(row({ price: 'sesenta' }))).rows[0].errors.join(' '), /price/)
})
test('allows products without an image and rejects a malformed image URL', () => {
  const noImage = csv.parseProductCsv(document(row({ imageUrl: '' }))).rows[0]
  assert.equal(noImage.product.imageUrl, undefined)
  assert.match(csv.parseProductCsv(document(row({ imageUrl: 'http://example.com/p.png' }))).rows[0].errors.join(' '), /imageUrl/)
})
test('rejects incorrect and duplicate headers and recovers a one-cell pasted header', () => {
  assert.match(csv.parseProductCsv(`name;slug\nA;b\n`).headerError, /Faltan encabezados/)
  assert.match(csv.parseProductCsv(`${headers.join(';')};sku\n${row()}\n`).headerError, /duplicados/)
  const oneCellHeader = `"${headers.join(';')}"\r\n${row()}\r\n`
  assert.equal(csv.parseProductCsv(oneCellHeader).headerError, null)
  assert.ok(csv.parseProductCsv(oneCellHeader).rows[0].product)
})
