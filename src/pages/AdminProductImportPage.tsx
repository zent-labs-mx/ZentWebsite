import { useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Check, Download, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { productCategories } from '../data/categories'
import { findProductImportConflicts, importProductsInBatches, type ProductImportMatches } from '../services/productImport'
import { createProductCsvTemplate, parseProductCsv, type CsvDelimiter, type CsvProductRow } from '../services/productCsv'
import { normalizeSearch } from '../services/products'

const CSV_MAX_BYTES = 5 * 1024 * 1024
type DelimiterChoice = 'auto' | CsvDelimiter
interface Summary { created: number; updated: number; skipped: number; errors: number }

function downloadTemplate() {
  const blob = new Blob([createProductCsvTemplate()], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'zent-plantilla-productos.csv'
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
function matchRows(rows: CsvProductRow[], matches: ProductImportMatches): CsvProductRow[] {
  return rows.map((row) => {
    if (!row.product || row.errors.length || row.skippedReason) return row
    const key = normalizeSearch(row.product.sku).replaceAll(' ', '')
    const existing = matches.bySku.get(key) ?? []
    const slugOwner = matches.bySlug.get(row.product.slug)
    if (existing.length > 1) return { ...row, product: null, errors: [`sku: hay ${existing.length} productos actuales con este SKU; corrige el catálogo.`] }
    if (existing.length === 1 && slugOwner && slugOwner.id !== existing[0].id) return { ...row, product: null, errors: ['slug: ya pertenece a otro producto con un SKU diferente.'] }
    if (!existing.length && slugOwner) return { ...row, product: null, errors: ['slug: ya pertenece a un producto con otro SKU; no se sobrescribirá.'] }
    return existing.length ? { ...row, existingProductId: existing[0].id } : row
  })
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
  const [summary, setSummary] = useState<Summary | null>(null)
  const [delimiterChoice, setDelimiterChoice] = useState<DelimiterChoice>('auto')
  const [detectedDelimiter, setDetectedDelimiter] = useState<CsvDelimiter>(';')
  const [delimiterAmbiguous, setDelimiterAmbiguous] = useState(false)
  const [badImageRows, setBadImageRows] = useState<number[]>([])
  const textRef = useRef('')
  const importInFlight = useRef(false)

  async function preview(text: string, choice: DelimiterChoice) {
    const parsed = parseProductCsv(text, choice === 'auto' ? undefined : choice)
    setDetectedDelimiter(parsed.delimiter)
    setDelimiterAmbiguous(parsed.delimiterAmbiguous)
    setHeaderError(parsed.headerError ?? '')
    setRows([])
    setHasCheckedCatalog(false)
    setSummary(null)
    if (parsed.headerError) return
    setRows(parsed.rows)
    const candidates = parsed.rows.flatMap((row) => row.product && !row.errors.length ? [row.product] : [])
    if (!candidates.length) { setHasCheckedCatalog(true); return }
    if (parsed.delimiterAmbiguous && choice === 'auto') return
    setIsChecking(true)
    try {
      const conflicts = await findProductImportConflicts(candidates)
      setRows(matchRows(parsed.rows, conflicts))
      setHasCheckedCatalog(true)
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'No se pudo comprobar el catálogo.')
    } finally { setIsChecking(false) }
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setErrorMessage(''); setNotice(''); setRows([]); setHeaderError(''); setSummary(null)
    setHasCheckedCatalog(false); setDelimiterChoice('auto'); setBadImageRows([])
    if (!file) return
    setFileName(file.name)
    if (!file.name.toLocaleLowerCase('es-MX').endsWith('.csv')) { setErrorMessage('Selecciona un archivo .csv. La importación XLSX no está implementada.'); return }
    if (file.size > CSV_MAX_BYTES) { setErrorMessage('El archivo supera el límite de 5 MB.'); return }
    try {
      textRef.current = await file.text()
      await preview(textRef.current, 'auto')
    } catch (error) { setErrorMessage(error instanceof Error ? error.message : 'No se pudo leer el CSV.') }
  }

  async function confirmImport() {
    const candidates = rows.flatMap((row) => row.product && !row.errors.length && !row.skippedReason && !row.imported ? [{ rowNumber: row.rowNumber, product: row.product }] : [])
    if (!candidates.length || isImporting || isChecking || !hasCheckedCatalog || importInFlight.current) return
    importInFlight.current = true; setIsImporting(true); setErrorMessage(''); setNotice('')
    try {
      const result = await importProductsInBatches(candidates)
      const errorsByRow = new Map(result.errors.map((item) => [item.rowNumber, item.reason]))
      setRows((current) => current.map((row) => {
        const error = errorsByRow.get(row.rowNumber)
        if (error) return { ...row, product: null, errors: [error] }
        return result.succeededRows.includes(row.rowNumber) ? { ...row, imported: true } : row
      }))
      const earlierInvalid = rows.filter((row) => !row.product && !row.skippedReason && row.errors.length).length
      setSummary({ created: result.created, updated: result.updated, skipped: rows.filter((row) => row.skippedReason).length, errors: result.errors.length + earlierInvalid })
      setNotice(`Importación finalizada: ${result.created} nuevos y ${result.updated} actualizados.`)
      if (result.errors.length) setErrorMessage('Algunas filas no se guardaron. Las filas exitosas se muestran como importadas y puedes corregir y reintentar las demás.')
    } catch (error) { setErrorMessage(error instanceof Error ? error.message : 'No se pudo guardar la importación.') }
    finally { importInFlight.current = false; setIsImporting(false) }
  }

  const newCount = rows.filter((row) => row.product && !row.existingProductId && !row.imported).length
  const updateCount = rows.filter((row) => row.product && row.existingProductId && !row.imported).length
  const skippedCount = rows.filter((row) => row.skippedReason).length
  const invalidCount = rows.filter((row) => !row.skippedReason && row.errors.length > 0).length
  const delimiterNeedsChoice = delimiterAmbiguous && delimiterChoice === 'auto'

  return <section className="admin-dashboard page-shell admin-import-page" aria-labelledby="admin-import-heading">
    <Link to="/admin/products" className="back-link"><ArrowLeft size={16} /> Volver a productos</Link>
    <p className="eyebrow">ZENT / CATÁLOGO</p>
    <h1 id="admin-import-heading">Importar productos</h1>
    <p className="admin-dashboard-intro">Importa archivos CSV UTF-8 con coma o punto y coma. Revisa las filas y confirma antes de escribir en Firestore. Las imágenes deben usar URLs públicas de Cloudflare R2.</p>

    <div className="admin-import-guide">
      <div><span className="admin-import-guide-icon"><FileSpreadsheet size={20} /></span><div><h2>Descarga la plantilla</h2><p>CSV UTF-8 con BOM, separador punto y coma y las 16 columnas oficiales.</p><button className="button button-outline" type="button" onClick={downloadTemplate}><Download size={16} /> Descargar plantilla CSV</button></div></div>
      <div><span className="admin-import-guide-icon">18</span><div><h2>Formato y valores</h2><p><code>name, slug, categoryId</code> y <code>sku</code> son obligatorios. Encabezados exactos:</p><p className="admin-import-header-list"><code>name;slug;shortDescription;description;categoryId;sku;saleType;price;status;featured;isNew;sortOrder;stock;allowColorCustomization;customizationNote;imageUrl;dimensions;deliveryEstimate</code></p><ul><li><strong>categoryId:</strong> {productCategories.map((category) => `${category.id} (${category.label})`).join(' · ')}. Estos son los IDs actuales del catálogo; <code>CAT-001</code> no existe en este proyecto.</li><li><strong>saleType:</strong> <code>fixed</code> requiere precio ≥ 0; <code>quote</code> requiere precio vacío.</li><li><strong>status:</strong> <code>draft</code>, <code>published</code> o <code>hidden</code>; vacío usa <code>draft</code>.</li><li><strong>Booleanos:</strong> <code>TRUE/FALSE</code> (acepta también sí/no y 1/0). <code>stock</code> vacío queda desconocido.</li><li><strong>SKU:</strong> se usa para actualizar el producto existente y evitar duplicados. Las filas con SKU repetido se bloquean.</li><li><strong>imageUrl:</strong> URL HTTPS pública de Cloudflare R2 dentro de products/. Vacía en actualización conserva la imagen existente.</li><li><strong>dimensions / deliveryEstimate:</strong> opcionales; dimensiones y plazo estimado se muestran solo cuando se capturan.</li></ul><p>Las dos columnas nuevas son opcionales en archivos anteriores. La plantilla incluye una fila de ejemplo que se omite automáticamente. XLSX no está habilitado en este proyecto.</p></div></div>
      <div><span className="admin-import-guide-icon">3</span><div><h2>Revisa y confirma</h2><p>Se crea un SKU nuevo o se actualiza el producto con ese SKU. No se escribe nada antes de confirmar.</p></div></div>
    </div>

    <label className="admin-import-file"><Upload size={18} /><span><strong>Seleccionar archivo CSV</strong><small>{fileName || 'CSV · máximo 5 MB'}</small></span><input type="file" accept=".csv,text/csv" onChange={(event) => void handleFile(event)} disabled={isChecking || isImporting} /></label>
    {fileName && <label className="admin-field admin-import-delimiter"><span>Delimitador</span><select value={delimiterChoice} onChange={(event) => {
      const choice = event.target.value as DelimiterChoice
      setDelimiterChoice(choice)
      setErrorMessage('')
      if (textRef.current) void preview(textRef.current, choice)
    }}><option value="auto">Automático ({detectedDelimiter === ';' ? 'punto y coma' : 'coma'})</option><option value=";">Punto y coma (;)</option><option value=",">Coma (,)</option></select></label>}
    {delimiterNeedsChoice && <p className="admin-form-message" role="status">La detección es ambigua. Selecciona coma o punto y coma para revisar el archivo.</p>}
    {isChecking && <p className="admin-loading" role="status"><LoaderCircle className="admin-spinner" size={18} /> Comprobando SKU existentes y categorías…</p>}
    {headerError && <p className="admin-form-message" role="alert">{headerError}</p>}
    {errorMessage && <p className="admin-form-message" role="alert">{errorMessage}</p>}
    {notice && <p className="admin-success" role="status"><Check size={17} />{notice}</p>}
    {summary && <div className="admin-import-summary" role="status"><strong>Resultado</strong><span>{summary.created} nuevos</span><span>{summary.updated} actualizados</span><span>{summary.skipped} omitidos</span><span>{summary.errors} filas con errores</span></div>}

    {rows.length > 0 && <>
      <div className="admin-import-counts" aria-live="polite"><strong>Vista previa</strong><span>{newCount} nuevos</span><span>{updateCount} se actualizarán</span><span>{skippedCount} omitidos</span><span>{invalidCount} con errores</span></div>
      <div className="admin-import-table-wrap"><table className="admin-import-table"><thead><tr><th>Fila</th><th>Producto</th><th>Categoría</th><th>Precio</th><th>Estado</th><th>Imagen</th><th>Validación</th></tr></thead><tbody>{rows.map((row) => <tr key={row.rowNumber} className={row.errors.length ? 'has-row-error' : ''}>
        <td>{row.rowNumber}</td><td><strong>{row.product?.name ?? (row.skippedReason === 'example' ? 'Fila de ejemplo' : '—')}</strong><small>{row.product?.sku ? `SKU ${row.product.sku} · ${row.product.slug}` : row.product?.slug ?? ''}</small></td>
        <td>{row.product?.categoryId ? productCategories.find((category) => category.id === row.product?.categoryId)?.label : '—'}</td>
        <td>{row.product?.saleType === 'quote' ? 'Cotización' : row.product?.price === undefined ? '—' : `$${row.product.price.toLocaleString('es-MX')} MXN`}</td><td>{row.product?.status ?? '—'}</td>
        <td>{row.product?.imageUrl ? badImageRows.includes(row.rowNumber) ? <span>URL no disponible</span> : <img className="admin-import-image-preview" src={row.product.imageUrl} alt={`Vista previa de ${row.product.name}`} onError={() => setBadImageRows((current) => current.includes(row.rowNumber) ? current : [...current, row.rowNumber])} /> : <span>Sin imagen</span>}</td>
        <td>{row.imported ? `Importado${row.existingProductId ? ' (actualizado)' : ''}.` : row.skippedReason === 'example' ? 'Se omitirá la fila de ejemplo.' : row.errors.length ? row.errors.join(' ') : row.existingProductId ? 'SKU encontrado; se actualizará.' : 'Lista para crear'}</td>
      </tr>)}</tbody></table></div>
      <div className="admin-form-actions"><Link to="/admin/products" className="admin-cancel-link">Cancelar</Link><button className="button button-dark" type="button" onClick={() => void confirmImport()} disabled={!hasCheckedCatalog || delimiterNeedsChoice || !(newCount + updateCount) || isChecking || isImporting}>{isImporting ? <><LoaderCircle className="admin-spinner" size={17} /> Importando…</> : `Confirmar importación · ${newCount + updateCount}`}</button></div>
    </>}
  </section>
}
