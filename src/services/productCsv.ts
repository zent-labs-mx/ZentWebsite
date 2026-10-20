import { productCategories } from '../data/categories'
import type { ProductInput, ProductSaleType, ProductStatus } from '../types/product'

export const PRODUCT_CSV_HEADERS = [
  'name', 'slug', 'shortDescription', 'description', 'categoryId', 'sku',
  'saleType', 'price', 'status', 'featured', 'isNew', 'sortOrder', 'stock',
  'allowColorCustomization', 'customizationNote',
] as const

export interface CsvProductRow {
  rowNumber: number
  product: ProductInput | null
  errors: string[]
  skippedReason?: 'example' | 'duplicate'
  imported?: boolean
}

export interface ParsedProductCsv {
  delimiter: ',' | ';'
  headerError: string | null
  rows: CsvProductRow[]
}

const requiredHeaders = ['name', 'slug', 'categoryId', 'saleType', 'price']
const maxDescriptionLength = 3000

function splitCsv(text: string, delimiter: ',' | ';'): string[][] {
  const records: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (!quoted && character === delimiter) {
      row.push(field)
      field = ''
    } else if (!quoted && (character === '\n' || character === '\r')) {
      row.push(field)
      records.push(row)
      row = []
      field = ''
      if (character === '\r' && text[index + 1] === '\n') index += 1
    } else {
      field += character
    }
  }

  if (quoted) throw new Error('Hay un campo entre comillas que no se cerró.')
  if (field.length || row.length) {
    row.push(field)
    records.push(row)
  }
  return records
}

function detectDelimiter(text: string): ',' | ';' {
  const header = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? ''
  let commas = 0
  let semicolons = 0
  let quoted = false
  for (let index = 0; index < header.length; index += 1) {
    if (header[index] === '"') {
      if (quoted && header[index + 1] === '"') index += 1
      else quoted = !quoted
    } else if (!quoted && header[index] === ',') commas += 1
    else if (!quoted && header[index] === ';') semicolons += 1
  }
  return semicolons > commas ? ';' : ','
}

function normalizeHeader(value: string): string {
  const normalized = value.trim().replace(/^\uFEFF/, '').toLowerCase()
  return PRODUCT_CSV_HEADERS.find((header) => header.toLowerCase() === normalized) ?? normalized
}

function normalizeSku(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es-MX').replace(/[^a-z0-9]+/g, '').trim()
}

function parseBoolean(value: string, field: string, errors: string[]): boolean {
  const normalized = value.trim().toLocaleLowerCase('es-MX')
  if (!normalized) return false
  if (['true', '1', 'sí', 'si', 'yes'].includes(normalized)) return true
  if (['false', '0', 'no'].includes(normalized)) return false
  errors.push(`${field}: usa true o false.`)
  return false
}

function readCell(record: string[], indexByHeader: Map<string, number>, header: string): string {
  const index = indexByHeader.get(header)
  return index === undefined ? '' : (record[index] ?? '').trim()
}

function parseProductRow(record: string[], indexByHeader: Map<string, number>, rowNumber: number): CsvProductRow {
  const errors: string[] = []
  const name = readCell(record, indexByHeader, 'name')
  if (name.toLocaleUpperCase('es-MX') === 'EJEMPLO - ELIMINAR ESTA FILA') {
    return { rowNumber, product: null, errors, skippedReason: 'example' }
  }

  const slug = readCell(record, indexByHeader, 'slug')
  const shortDescription = readCell(record, indexByHeader, 'shortDescription')
  const description = readCell(record, indexByHeader, 'description')
  const categoryId = readCell(record, indexByHeader, 'categoryId')
  const sku = readCell(record, indexByHeader, 'sku').toUpperCase()
  const saleTypeValue = readCell(record, indexByHeader, 'saleType')
  const priceValue = readCell(record, indexByHeader, 'price')
  const statusValue = readCell(record, indexByHeader, 'status') || 'draft'
  const sortOrderValue = readCell(record, indexByHeader, 'sortOrder')
  const stockValue = readCell(record, indexByHeader, 'stock')
  const featured = parseBoolean(readCell(record, indexByHeader, 'featured'), 'featured', errors)
  const isNew = parseBoolean(readCell(record, indexByHeader, 'isNew'), 'isNew', errors)
  const allowColorCustomization = parseBoolean(readCell(record, indexByHeader, 'allowColorCustomization'), 'allowColorCustomization', errors)

  if (!name) errors.push('name: es obligatorio.')
  if (name.length > 100) errors.push('name: máximo 100 caracteres.')
  if (!slug) errors.push('slug: es obligatorio.')
  else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) errors.push('slug: usa minúsculas, números y guiones; sin espacios ni acentos.')
  if (shortDescription.length > 180) errors.push('shortDescription: máximo 180 caracteres.')
  if (description.length > maxDescriptionLength) errors.push(`description: máximo ${maxDescriptionLength} caracteres.`)
  const customizationNote = readCell(record, indexByHeader, 'customizationNote')
  if (customizationNote.length > 500) errors.push('customizationNote: máximo 500 caracteres.')
  if (!productCategories.some((category) => category.id === categoryId)) {
    errors.push(`categoryId: usa un ID válido: ${productCategories.map((category) => category.id).join(', ')}.`)
  }
  if (sku && !/^[A-Z0-9][A-Z0-9._-]{0,39}$/.test(sku)) errors.push('sku: usa hasta 40 letras, números, puntos, guiones o guiones bajos.')

  let saleType: ProductSaleType = 'fixed'
  if (saleTypeValue === 'fixed' || saleTypeValue === 'quote') saleType = saleTypeValue
  else errors.push('saleType: usa fixed o quote.')

  let price: number | undefined
  if (saleType === 'fixed') {
    price = Number(priceValue)
    if (!priceValue || !Number.isFinite(price) || price < 0) errors.push('price: para fixed, escribe un número MXN igual o mayor que 0, sin símbolo de moneda.')
  } else if (priceValue) {
    errors.push('price: déjalo vacío cuando saleType sea quote.')
  }

  const allowedStatuses: ProductStatus[] = ['draft', 'published', 'hidden']
  const status = statusValue as ProductStatus
  if (!allowedStatuses.includes(status)) errors.push('status: usa draft, published o hidden.')

  const sortOrder = sortOrderValue ? Number(sortOrderValue) : undefined
  if (sortOrderValue && (!Number.isInteger(sortOrder) || (sortOrder ?? -1) < 0)) errors.push('sortOrder: escribe un entero igual o mayor que 0.')
  const stock = stockValue ? Number(stockValue) : undefined
  if (stockValue && (!Number.isInteger(stock) || (stock ?? -1) < 0)) errors.push('stock: escribe un entero igual o mayor que 0.')

  const product: ProductInput = {
    name,
    slug,
    shortDescription,
    description,
    categoryId,
    sku,
    saleType,
    price,
    status: allowedStatuses.includes(status) ? status : 'draft',
    featured,
    isNew,
    sortOrder,
    stock,
    allowColorCustomization,
    customizationNote,
  }
  return { rowNumber, product: errors.length ? null : product, errors }
}

export function parseProductCsv(text: string): ParsedProductCsv {
  const delimiter = detectDelimiter(text)
  let records: string[][]
  try {
    records = splitCsv(text.replace(/^\uFEFF/, ''), delimiter)
  } catch (error) {
    return { delimiter, headerError: error instanceof Error ? error.message : 'No se pudo interpretar el CSV.', rows: [] }
  }
  const nonEmptyRecords = records.filter((record) => record.some((cell) => cell.trim() !== ''))
  if (!nonEmptyRecords.length) return { delimiter, headerError: 'El archivo está vacío.', rows: [] }

  const headers = nonEmptyRecords[0].map(normalizeHeader)
  while (headers.at(-1) === '') headers.pop()
  const duplicates = headers.filter((header, index) => headers.indexOf(header) !== index)
  const missing = requiredHeaders.filter((header) => !headers.includes(header))
  const unknown = headers.filter((header) => !PRODUCT_CSV_HEADERS.includes(header as typeof PRODUCT_CSV_HEADERS[number]))
  const imageHeader = unknown.some((header) => /image|photo|imagen|foto|url/i.test(header))
  const headerProblems = [
    ...(missing.length ? [`Faltan columnas requeridas: ${missing.join(', ')}.`] : []),
    ...(duplicates.length ? [`Hay encabezados duplicados: ${[...new Set(duplicates)].join(', ')}.`] : []),
    ...(unknown.length ? [`Columnas no reconocidas${imageHeader ? ' (la importación no admite imágenes)' : ''}: ${[...new Set(unknown)].join(', ')}.`] : []),
  ]
  if (headerProblems.length) return { delimiter, headerError: headerProblems.join(' '), rows: [] }
  if (nonEmptyRecords.length === 1) return { delimiter, headerError: 'El CSV contiene encabezados, pero no tiene filas de productos.', rows: [] }

  const indexByHeader = new Map(headers.map((header, index) => [header, index]))
  const rows = nonEmptyRecords.slice(1).map((record, index) => {
    const parsed = parseProductRow(record, indexByHeader, index + 2)
    const extraValues = record.slice(headers.length).filter((cell) => cell.trim())
    if (extraValues.length && !parsed.skippedReason) {
      parsed.product = null
      parsed.errors.push('La fila tiene más campos que los encabezados; revisa separadores y comillas.')
    }
    return parsed
  })
  const firstSlug = new Set<string>()
  const firstSku = new Set<string>()
  for (const row of rows) {
    if (!row.product) continue
    const slug = row.product.slug
    const sku = normalizeSku(row.product.sku)
    if (firstSlug.has(slug) || (sku && firstSku.has(sku))) {
      row.product = null
      row.skippedReason = 'duplicate'
      row.errors = [firstSlug.has(slug) ? `slug duplicado dentro del archivo (fila anterior).` : 'sku duplicado dentro del archivo (fila anterior).']
      continue
    }
    firstSlug.add(slug)
    if (sku) firstSku.add(sku)
  }
  return { delimiter, headerError: null, rows }
}

export function createProductCsvTemplate(): string {
  const example = [
    'EJEMPLO - ELIMINAR ESTA FILA', 'ejemplo-eliminar-esta-fila', 'Pieza de demostración',
    'Esta fila solo muestra el formato y se omitirá automáticamente.', 'regalos', '',
    'fixed', '149.00', 'draft', 'false', 'false', '100', '', 'true',
    'Personalización de ejemplo',
  ]
  const escape = (value: string) => /[";\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
  return `\uFEFF${PRODUCT_CSV_HEADERS.join(';')}\r\n${example.map(escape).join(';')}\r\n`
}
