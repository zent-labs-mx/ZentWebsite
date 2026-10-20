import { useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Check, Download, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { productCategories } from '../data/categories'
import { findProductImportConflicts, importProductsInBatches } from '../services/productImport'
import { createProductCsvTemplate, parseProductCsv, type CsvProductRow } from '../services/productCsv'
import { normalizeSearch } from '../services/products'
import type { ProductInput } from '../types/product'

const CSV_MAX_BYTES = 5 * 1024 * 1024

function downloadTemplate() {
  const blob = new Blob([createProductCsvTemplate()], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'zent-plantilla-productos.csv'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function duplicateReason(product: ProductInput, conflicts: { slugs: Set<string>; skuNormalized: Set<string> }): string | null {
  if (conflicts.slugs.has(product.slug.trim())) return 'Slug existente; no se sobrescribirá.'
  const sku = normalizeSearch(product.sku).replaceAll(' ', '')
  if (sku && conflicts.skuNormalized.has(sku)) return 'SKU existente; no se sobrescribirá.'
  return null
}

export function AdminProductImportPage() {
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<CsvProductRow[]>([])
  const [headerError, setHeaderError] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [isChecking, setIsChecking] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [hasCheckedCatalog, setHasCheckedCatalog] = useState(false)
  const [summary, setSummary] = useState<{ created: number; skipped: number; errors: number } | null>(null)
  const importInFlight = useRef(false)

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setErrorMessage('')
    setNotice('')
    setSummary(null)
    setRows([])
    setHeaderError('')
    setHasCheckedCatalog(false)
    if (!file) return
    setFileName(file.name)
    if (!file.name.toLocaleLowerCase('es-MX').endsWith('.csv')) {
      setErrorMessage('Selecciona un archivo con extensión .csv.')
      return
    }
    if (file.size > CSV_MAX_BYTES) {
      setErrorMessage('El archivo supera el límite de 5 MB.')
      return
    }

    try {
      const parsed = parseProductCsv(await file.text())
      if (parsed.headerError) {
        setHeaderError(parsed.headerError)
        return
      }
      setRows(parsed.rows)
      const candidates = parsed.rows.flatMap((row) => row.product ? [row.product] : [])
      if (!candidates.length) {
        setHasCheckedCatalog(true)
        return
      }

      setIsChecking(true)
      const conflicts = await findProductImportConflicts(candidates)
      setRows((currentRows) => currentRows.map((row) => {
        if (!row.product || row.skippedReason) return row
        const reason = duplicateReason(row.product, conflicts)
        return reason ? { ...row, product: null, skippedReason: 'duplicate', errors: [reason] } : row
      }))
      setHasCheckedCatalog(true)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo leer el CSV ni comprobar los productos existentes.')
    } finally {
      setIsChecking(false)
    }
  }

  async function confirmImport() {
    const candidates = rows.flatMap((row) => row.product && !row.errors.length && !row.skippedReason ? [{ rowNumber: row.rowNumber, product: row.product }] : [])
    if (!candidates.length || isImporting || isChecking || importInFlight.current) return
    importInFlight.current = true
    setIsImporting(true)
    setErrorMessage('')
    setNotice('')
    try {
      const result = await importProductsInBatches(candidates)
      const failedRows = new Set(result.errors.map((item) => item.rowNumber))
      const skippedRows = new Map(result.skipped.map((item) => [item.rowNumber, item.reason]))
      setRows((currentRows) => currentRows.map((row) => {
        const duplicate = skippedRows.get(row.rowNumber)
        if (duplicate) return { ...row, product: null, skippedReason: 'duplicate', errors: [duplicate] }
        const failure = result.errors.find((item) => item.rowNumber === row.rowNumber)
        if (failure) return { ...row, errors: [failure.reason] }
        return row.product ? { ...row, imported: true } : row
      }))
      setSummary({ created: result.created, skipped: result.skipped.length, errors: result.errors.length + rows.filter((row) => !row.product && !row.skippedReason && row.errors.length).length })
      setNotice(result.created ? `Importación terminada: ${result.created} productos creados.` : 'La importación terminó sin crear productos.')
      if (failedRows.size) setErrorMessage('Uno o más lotes no se guardaron. Revisa las filas señaladas; podrás corregirlas y volver a importar solo esos registros con un CSV nuevo.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo verificar o guardar el lote de productos.')
    } finally {
      importInFlight.current = false
      setIsImporting(false)
    }
  }

  const readyCount = rows.filter((row) => row.product && !row.errors.length && !row.skippedReason && !row.imported).length
  const skippedCount = rows.filter((row) => row.skippedReason).length
  const invalidCount = rows.filter((row) => !row.skippedReason && row.errors.length > 0).length

  return (
    <section className="admin-dashboard page-shell admin-import-page" aria-labelledby="admin-import-heading">
      <Link to="/admin/products" className="back-link"><ArrowLeft size={16} /> Volver a productos</Link>
      <p className="eyebrow">ZENT / CATÁLOGO</p>
      <h1 id="admin-import-heading">Importar productos CSV</h1>
      <p className="admin-dashboard-intro">Carga una hoja de cálculo, revisa sus filas y confirma antes de guardar en Firestore. Esta importación no incorpora imágenes.</p>

      <div className="admin-import-guide">
        <div><span className="admin-import-guide-icon"><FileSpreadsheet size={20} /></span><div><h2>1. Descarga la plantilla</h2><p>UTF-8 con BOM y separador punto y coma para abrirse bien en Excel y Google Sheets.</p><button className="button button-outline" type="button" onClick={downloadTemplate}><Download size={16} /> Descargar plantilla CSV</button></div></div>
        <div><span className="admin-import-guide-icon">2</span><div><h2>2. Completa las columnas</h2><p><code>name</code> y <code>slug</code> son obligatorios. Usa el ID de categoría y los valores indicados:</p><ul><li><strong>categoryId:</strong> {productCategories.map((category) => `${category.id} (${category.label})`).join(' · ')}.</li><li><strong>saleType:</strong> <code>fixed</code> requiere <code>price</code> en MXN, sin símbolo; <code>quote</code> requiere precio vacío.</li><li><strong>status:</strong> <code>draft</code>, <code>published</code> o <code>hidden</code>. Vacío equivale a <code>draft</code>.</li><li><strong>featured, isNew, allowColorCustomization:</strong> <code>true</code> o <code>false</code>.</li><li><strong>sku, sortOrder, stock, descripciones y customizationNote:</strong> opcionales. Orden y stock son enteros no negativos.</li></ul><p>Elimina o deja la fila <code>EJEMPLO - ELIMINAR ESTA FILA</code>; se omite automáticamente. No añadas columnas de imágenes.</p></div></div>
        <div><span className="admin-import-guide-icon">3</span><div><h2>3. Revisa y confirma</h2><p>Se omiten slugs o SKU duplicados; no se sobrescriben productos. No se escribe nada en Firestore hasta pulsar confirmar.</p></div></div>
      </div>

      <label className="admin-import-file"><Upload size={18} /><span><strong>Seleccionar archivo CSV</strong><small>{fileName || 'Coma o punto y coma · máximo 5 MB'}</small></span><input type="file" accept=".csv,text/csv" onChange={(event) => void handleFile(event)} disabled={isChecking || isImporting} /></label>

      {isChecking && <p className="admin-loading" role="status"><LoaderCircle className="admin-spinner" size={18} /> Comprobando duplicados en el catálogo…</p>}
      {headerError && <p className="admin-form-message" role="alert">{headerError}</p>}
      {errorMessage && <p className="admin-form-message" role="alert">{errorMessage}</p>}
      {notice && <p className="admin-success" role="status"><Check size={17} />{notice}</p>}
      {summary && <div className="admin-import-summary" role="status"><strong>Resultado</strong><span>{summary.created} creados</span><span>{summary.skipped} duplicados omitidos</span><span>{summary.errors} filas con errores</span></div>}

      {rows.length > 0 && <>
        <div className="admin-import-counts" aria-live="polite"><strong>Vista previa</strong><span>{readyCount} se crearán</span><span>{skippedCount + invalidCount} se omitirán ({skippedCount} duplicados o ejemplo; {invalidCount} con errores)</span></div>
        <div className="admin-import-table-wrap"><table className="admin-import-table"><thead><tr><th>Fila</th><th>Producto</th><th>Categoría</th><th>Precio</th><th>Estado</th><th>Validación</th></tr></thead><tbody>{rows.map((row) => <tr key={row.rowNumber} className={row.errors.length ? 'has-row-error' : ''}><td>{row.rowNumber}</td><td><strong>{row.product?.name ?? (row.skippedReason === 'example' ? 'Fila de ejemplo' : '—')}</strong><small>{row.product?.slug ?? ''}</small></td><td>{row.product?.categoryId ?? '—'}</td><td>{row.product?.saleType === 'quote' ? 'Cotización' : row.product?.price === undefined ? '—' : `$${row.product.price.toLocaleString('es-MX')} MXN`}</td><td>{row.product?.status ?? '—'}</td><td>{row.imported ? 'Importado.' : row.skippedReason === 'example' ? 'Se omitirá la fila de ejemplo.' : row.errors.length ? row.errors.join(' ') : row.skippedReason === 'duplicate' ? 'Duplicado; se omitirá.' : 'Lista para importar'}</td></tr>)}</tbody></table></div>
        <div className="admin-form-actions"><Link to="/admin/products" className="admin-cancel-link">Cancelar</Link><button className="button button-dark" type="button" onClick={() => void confirmImport()} disabled={!readyCount || !hasCheckedCatalog || isChecking || isImporting}>{isImporting ? <><LoaderCircle className="admin-spinner" size={17} /> Importando…</> : `Confirmar importación · ${readyCount}`}</button></div>
      </>}
    </section>
  )
}
