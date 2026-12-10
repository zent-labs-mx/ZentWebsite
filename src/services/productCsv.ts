import { productCategories } from '../data/categories'
import type { ProductInput, ProductSaleType, ProductStatus } from '../types/product'

export const PRODUCT_CSV_HEADERS = [
  'name', 'slug', 'shortDescription', 'description', 'categoryId', 'sku',
  'saleType', 'price', 'status', 'featured', 'isNew', 'sortOrder', 'stock',
  'allowColorCustomization', 'customizationNote', 'imageUrl', 'dimensions', 'deliveryEstimate',
] as const
const OPTIONAL_CSV_HEADERS = ['dimensions', 'deliveryEstimate'] as const
const REQUIRED_CSV_HEADERS = PRODUCT_CSV_HEADERS.filter((header) => !OPTIONAL_CSV_HEADERS.includes(header as typeof OPTIONAL_CSV_HEADERS[number]))

export type CsvDelimiter = ',' | ';'
export interface CsvProductRow {
  rowNumber: number
  product: ProductInput | null
  errors: string[]
  skippedReason?: 'example' | 'duplicate'
  imported?: boolean
  existingProductId?: string
  imageWarning?: string
}
export interface ParsedProductCsv {
  delimiter: CsvDelimiter
  delimiterAmbiguous: boolean
  headerError: string | null
  rows: CsvProductRow[]
}

const maxDescriptionLength = 3000

function splitCsv(text: string, delimiter: CsvDelimiter): string[][] {
  const records: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { field += '"'; index += 1 }
      else quoted = !quoted
    } else if (!quoted && character === delimiter) { row.push(field); field = '' }
    else if (!quoted && (character === '\n' || character === '\r')) {
      row.push(field); records.push(row); row = []; field = ''
      if (character === '\r' && text[index + 1] === '\n') index += 1
    } else field += character
  }
  if (quoted) throw new Error('Hay un campo entre comillas que no se cerró.')
  if (field.length || row.length) { row.push(field); records.push(row) }
  return records
}

function headerCells(text: string, delimiter: CsvDelimiter): string[] {
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  let parsed = splitCsv(firstLine, delimiter)[0] ?? []
  // Recover the common Excel case where the entire delimited header was copied into one cell.
  if (parsed.length === 1 && REQUIRED_CSV_HEADERS.every((header) => parsed[0].toLowerCase().includes(header.toLowerCase()))) {
    parsed = parsed[0].split(delimiter)
  }
  return parsed.map((value) => normalizeHeader(value))
}

function normalizeHeader(value: string): string {
  const normalized = value.trim().replace(/^\uFEFF/, '').toLowerCase()
  return PRODUCT_CSV_HEADERS.find((header) => header.toLowerCase() === normalized) ?? normalized
}

function detectDelimiter(text: string): { delimiter: CsvDelimiter; ambiguous: boolean } {
  const candidates = ([',', ';'] as CsvDelimiter[]).map((delimiter) => {
    const headers = headerCells(text, delimiter)
    return { delimiter, score: headers.filter((header) => PRODUCT_CSV_HEADERS.includes(header as typeof PRODUCT_CSV_HEADERS[number])).length }
  })
  candidates.sort((a, b) => b.score - a.score)
  return { delimiter: candidates[0].delimiter, ambiguous: candidates[0].score === candidates[1].score }
}

function normalizeSku(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, '').trim()
}
function parseBoolean(value: string, field: string, errors: string[]): boolean {
  const normalized = value.trim().toLocaleLowerCase('es-MX')
  if (!normalized) return false
  if (['true', '1', 'sí', 'si', 'yes'].includes(normalized)) return true
  if (['false', '0', 'no'].includes(normalized)) return false
  errors.push(`${field}: usa TRUE o FALSE (también se acepta sí/no y 1/0).`)
  return false
}
function readCell(record: string[], indexes: Map<string, number>, header: string): string {
  const index = indexes.get(header)
  return index === undefined ? '' : (record[index] ?? '').trim()
}
function parseNumber(value: string, field: string, errors: string[], integer = false): number | undefined {
  if (!value) return undefined
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0 || (integer && !Number.isInteger(number))) {
    errors.push(`${field}: escribe un ${integer ? 'entero' : 'número'} igual o mayor que 0, sin separadores de miles ni símbolo de moneda.`)
    return undefined
  }
  return number
}
const R2_PUBLIC_BASE_URL = import.meta.env?.VITE_R2_PUBLIC_BASE_URL || 'https://pub-a636136169ac48cd81072ada8a8658fa.r2.dev'

function validR2ProductUrl(value: string): boolean {
  try {
    const url = new URL(value)
    const base = new URL(R2_PUBLIC_BASE_URL)
    const basePath = base.pathname.replace(/\/+$/, '')
    return url.protocol === 'https:' && url.origin === base.origin && url.pathname.startsWith(`${basePath}/products/`)
  } catch { return false }
}

function parseProductRow(record: string[], indexes: Map<string, number>, rowNumber: number): CsvProductRow {
  const errors: string[] = []
  const name = readCell(record, indexes, 'name')
  if (name.toLocaleUpperCase('es-MX') === 'EJEMPLO - ELIMINAR ESTA FILA') return { rowNumber, product: null, errors, skippedReason: 'example' }
  const slug = readCell(record, indexes, 'slug')
  const shortDescription = readCell(record, indexes, 'shortDescription')
  const description = readCell(record, indexes, 'description')
  const categoryId = readCell(record, indexes, 'categoryId')
  const sku = readCell(record, indexes, 'sku').toUpperCase()
  const saleTypeValue = readCell(record, indexes, 'saleType').toLowerCase()
  const priceValue = readCell(record, indexes, 'price')
  const statusValue = readCell(record, indexes, 'status') || 'draft'
  const customizationNote = readCell(record, indexes, 'customizationNote')
  const imageUrl = readCell(record, indexes, 'imageUrl')
  const dimensions = readCell(record, indexes, 'dimensions')
  const deliveryEstimate = readCell(record, indexes, 'deliveryEstimate')
  const featured = parseBoolean(readCell(record, indexes, 'featured'), 'featured', errors)
  const isNew = parseBoolean(readCell(record, indexes, 'isNew'), 'isNew', errors)
  const allowColorCustomization = parseBoolean(readCell(record, indexes, 'allowColorCustomization'), 'allowColorCustomization', errors)

  if (!name) errors.push('name: es obligatorio.')
  if (name.length > 100) errors.push('name: máximo 100 caracteres.')
  if (!slug) errors.push('slug: es obligatorio.')
  else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('slug: usa minúsculas, números y guiones, sin espacios ni acentos.')
  if (shortDescription.length > 180) errors.push('shortDescription: máximo 180 caracteres.')
  if (description.length > maxDescriptionLength) errors.push(`description: máximo ${maxDescriptionLength} caracteres.`)
  if (!categoryId) errors.push('categoryId: es obligatorio.')
  else if (!productCategories.some((category) => category.id === categoryId)) errors.push(`categoryId: ID inexistente. Usa uno de: ${productCategories.map((category) => category.id).join(', ')}.`)
  if (!sku) errors.push('sku: es obligatorio para identificar el producto al actualizarlo.')
  else if (!/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(sku)) errors.push('sku: usa hasta 40 letras, números, puntos, guiones o guiones bajos.')
  if (customizationNote.length > 500) errors.push('customizationNote: máximo 500 caracteres.')
  if (dimensions.length > 80) errors.push('dimensions: máximo 80 caracteres.')
  if (deliveryEstimate.length > 80) errors.push('deliveryEstimate: máximo 80 caracteres.')

  const saleType: ProductSaleType = saleTypeValue === 'quote' ? 'quote' : 'fixed'
  if (!['fixed', 'quote'].includes(saleTypeValue)) errors.push('saleType: usa fixed o quote.')
  const price = parseNumber(priceValue, 'price', errors)
  if (saleType === 'fixed' && price === undefined && !priceValue) errors.push('price: obligatorio para saleType fixed.')
  if (saleType === 'quote' && priceValue) errors.push('price: déjalo vacío cuando saleType sea quote.')
  const allowedStatuses: ProductStatus[] = ['draft', 'published', 'hidden']
  const status = statusValue as ProductStatus
  if (!allowedStatuses.includes(status)) errors.push('status: usa draft, published o hidden.')
  const sortOrder = parseNumber(readCell(record, indexes, 'sortOrder'), 'sortOrder', errors, true)
  const stock = parseNumber(readCell(record, indexes, 'stock'), 'stock', errors, true)
  if (imageUrl && !validR2ProductUrl(imageUrl)) errors.push('imageUrl: usa una URL pública de Cloudflare R2 dentro de la carpeta products/.')

  const product: ProductInput = {
    name, slug, shortDescription, description, categoryId, sku, saleType,
    price: saleType === 'fixed' ? price : undefined,
    status: allowedStatuses.includes(status) ? status : 'draft',
    featured, isNew, sortOrder, stock, allowColorCustomization, customizationNote,
    imageUrl: imageUrl || undefined,
    dimensions: dimensions || undefined,
    deliveryEstimate: deliveryEstimate || undefined,
  }
  return { rowNumber, product: errors.length ? null : product, errors }
}

export function parseProductCsv(text: string, selectedDelimiter?: CsvDelimiter): ParsedProductCsv {
  const detected = detectDelimiter(text)
  const delimiter = selectedDelimiter ?? detected.delimiter
  let records: string[][]
  try { records = splitCsv(text.replace(/^\uFEFF/, ''), delimiter) }
  catch (error) { return { delimiter, delimiterAmbiguous: detected.ambiguous, headerError: error instanceof Error ? error.message : 'No se pudo interpretar el CSV.', rows: [] } }
  const nonEmpty = records.map((record, index) => ({ record, rowNumber: index + 1 })).filter(({ record }) => record.some((cell) => cell.trim() !== ''))
  if (!nonEmpty.length) return { delimiter, delimiterAmbiguous: detected.ambiguous, headerError: 'El archivo está vacío.', rows: [] }
  let rawHeaders = nonEmpty[0].record
  if (rawHeaders.length === 1 && REQUIRED_CSV_HEADERS.every((header) => rawHeaders[0].toLowerCase().includes(header.toLowerCase()))) rawHeaders = rawHeaders[0].split(delimiter)
  const headers = rawHeaders.map(normalizeHeader)
  const duplicates = headers.filter((header, index) => headers.indexOf(header) !== index)
  const missing = REQUIRED_CSV_HEADERS.filter((header) => !headers.includes(header))
  const unknown = headers.filter((header) => !PRODUCT_CSV_HEADERS.includes(header as typeof PRODUCT_CSV_HEADERS[number]))
  if (missing.length || duplicates.length || unknown.length) {
    const issues = [missing.length ? `Faltan encabezados: ${missing.join(', ')}.` : '', duplicates.length ? `Encabezados duplicados: ${[...new Set(duplicates)].join(', ')}.` : '', unknown.length ? `Encabezados no reconocidos: ${[...new Set(unknown)].join(', ')}.` : ''].filter(Boolean)
    return { delimiter, delimiterAmbiguous: detected.ambiguous, headerError: issues.join(' '), rows: [] }
  }
  if (nonEmpty.length === 1) return { delimiter, delimiterAmbiguous: detected.ambiguous, headerError: 'El CSV tiene encabezados, pero no tiene filas de productos.', rows: [] }
  const indexes = new Map(headers.map((header, index) => [header, index]))
  // Keep row width aligned when an exported header arrived as one quoted cell.
  if (nonEmpty[0].record.length === 1 && headers.length === PRODUCT_CSV_HEADERS.length) nonEmpty[0].record = headers
  const rows = nonEmpty.slice(1).map(({ record, rowNumber }) => {
    const parsed = parseProductRow(record, indexes, rowNumber)
    if (!parsed.skippedReason && record.length !== headers.length) {
      parsed.product = null
      parsed.errors.push(`columnas: la fila tiene ${record.length} campos y se esperaban ${headers.length}.`)
    }
    return parsed
  })
  const bySku = new Map<string, CsvProductRow[]>()
  for (const row of rows) {
    const sku = row.product?.sku
    if (!sku) continue
    const key = normalizeSku(sku)
    bySku.set(key, [...(bySku.get(key) ?? []), row])
  }
  for (const duplicatesForSku of bySku.values()) if (duplicatesForSku.length > 1) {
    for (const row of duplicatesForSku) { row.product = null; row.errors = [`sku: duplicado en las filas ${duplicatesForSku.map((entry) => entry.rowNumber).join(', ')}.`] }
  }
  return { delimiter, delimiterAmbiguous: detected.ambiguous, headerError: null, rows }
}

export function createProductCsvTemplate(): string {
  const example = [
    'EJEMPLO - ELIMINAR ESTA FILA', 'ejemplo-eliminar-esta-fila', 'Pieza de demostración',
    'Esta fila solo muestra el formato y se omitirá automáticamente.', 'regalos', 'ZNT-EJEMPLO',
    'fixed', '149.00', 'draft', 'false', 'false', '100', '', 'true',
    'Personalización de ejemplo', `${R2_PUBLIC_BASE_URL.replace(/\/+$/, '')}/products/ejemplo/ejemplo.webp`,
  ]
  const escape = (value: string) => /[";\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
  return `\uFEFF${PRODUCT_CSV_HEADERS.join(';')}\r\n${example.map(escape).join(';')}\r\n`
}
