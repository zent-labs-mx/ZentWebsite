import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ArrowLeft, ImagePlus, LoaderCircle, Save } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getCategories, type ProductCategory } from '../services/categories'
import { createProductId, getAdminProduct, saveNewProductAtId, saveProduct } from '../services/products'
import { deleteProductImageObject, productImageErrorMessage, uploadProductImage, validateProductImage } from '../services/productImages'
import type { Product, ProductImageAsset, ProductInput, ProductSaleType, ProductStatus } from '../types/product'

interface DraftImage extends ProductImageAsset { file?: File }

interface FormValues {
  name: string
  slug: string
  shortDescription: string
  description: string
  categoryId: string
  sku: string
  saleType: ProductSaleType
  price: string
  dimensions: string
  deliveryEstimate: string
  status: ProductStatus
  featured: boolean
  isNew: boolean
  sortOrder: string
  stock: string
  allowColorCustomization: boolean
  customizationNote: string
  imageUrl: string
}

const blankForm: FormValues = {
  name: '', slug: '', shortDescription: '', description: '', categoryId: '', sku: '',
  saleType: 'fixed', price: '', dimensions: '', deliveryEstimate: '', status: 'draft', featured: false, isNew: false,
  sortOrder: '', stock: '', allowColorCustomization: false, customizationNote: '', imageUrl: '',
}

function slugify(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function formFromProduct(product: Product): FormValues {
  return {
    name: product.name,
    slug: product.slug,
    shortDescription: product.shortDescription,
    description: product.description,
    categoryId: product.categoryId,
    sku: product.sku ?? '',
    saleType: product.saleType,
    price: product.price === undefined ? '' : String(product.price),
    dimensions: product.dimensions ?? '',
    deliveryEstimate: product.deliveryEstimate ?? '',
    status: product.status,
    featured: product.featured,
    isNew: product.isNew,
    sortOrder: product.sortOrder === 1000 ? '' : String(product.sortOrder),
    stock: product.stock === undefined ? '' : String(product.stock),
    allowColorCustomization: product.allowColorCustomization,
    customizationNote: product.customizationNote ?? '',
    imageUrl: product.imageUrl?.startsWith('gs://') ? '' : product.imageUrl ?? '',
  }
}

function validate(values: FormValues, confirmedFreePrice: boolean, categories: ProductCategory[], existingCategoryId?: string): string | null {
  if (!values.name.trim()) return 'Escribe el nombre del producto.'
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.slug)) return 'El slug debe contener minúsculas, números y guiones, sin espacios ni acentos.'
  if (!categories.some((category) => category.id === values.categoryId) && values.categoryId !== existingCategoryId) return 'Selecciona una categoría válida.'
  if (values.sku.trim() && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(values.sku.trim())) return 'El código admite hasta 40 letras, números, puntos, guiones o guiones bajos.'
  if (values.saleType === 'fixed') {
    if (!values.price.trim() || !Number.isFinite(Number(values.price))) return 'Introduce un precio válido en MXN.'
    if (Number(values.price) < 0) return 'El precio no puede ser negativo.'
    if (Number(values.price) === 0 && !confirmedFreePrice) return 'Confirma que el precio de $0 es una decisión comercial intencional.'
  }
  if (values.sortOrder && (!Number.isInteger(Number(values.sortOrder)) || Number(values.sortOrder) < 0)) return 'El orden debe ser un número entero igual o mayor que cero.'
  if (values.stock && (!Number.isInteger(Number(values.stock)) || Number(values.stock) < 0)) return 'El stock debe ser un entero igual o mayor que cero.'
  return null
}

export function AdminProductFormPage() {
  const { productId } = useParams()
  const isNew = !productId
  const navigate = useNavigate()
  const [product, setProduct] = useState<Product | null>(null)
  const [form, setForm] = useState<FormValues>(blankForm)
  const [confirmedFreePrice, setConfirmedFreePrice] = useState(false)
  const [isLoading, setIsLoading] = useState(!isNew)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [slugWasEdited, setSlugWasEdited] = useState(false)
  const [images, setImages] = useState<DraftImage[]>([])
  const [imagesToDelete, setImagesToDelete] = useState<string[]>([])
  const [draggingImage, setDraggingImage] = useState<number | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const errorRef = useRef<HTMLParagraphElement>(null)
  const previewUrlsRef = useRef<string[]>([])

  useEffect(() => {
    if (errorMessage) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [errorMessage])

  useEffect(() => { void getCategories({ includeInactive: true }).then(setCategories).catch(() => setCategories([])) }, [])

  useEffect(() => {
    if (!productId) return
    let cancelled = false
    setIsLoading(true)
    void getAdminProduct(productId).then((loadedProduct) => {
      if (cancelled) return
      if (!loadedProduct) {
        setErrorMessage('No encontramos este producto. Puede haber sido eliminado.')
      } else {
        setProduct(loadedProduct)
        setForm(formFromProduct(loadedProduct))
        setImages(loadedProduct.images)
        setSlugWasEdited(true)
      }
    }).catch(() => {
      if (!cancelled) setErrorMessage('No se pudo cargar el producto desde Firestore. Revisa la conexión y tus permisos.')
    }).finally(() => {
      if (!cancelled) setIsLoading(false)
    })
    return () => { cancelled = true }
  }, [productId])

  useEffect(() => () => { previewUrlsRef.current.forEach((url) => URL.revokeObjectURL(url)) }, [])

  const heading = useMemo(() => isNew ? 'Nuevo producto' : product?.name ?? 'Editar producto', [isNew, product?.name])

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    addImageFiles(files)
  }

  function addImageFiles(files: File[]) {
    if (!files.length) return
    const allowed = Math.max(0, 12 - images.length)
    const accepted: DraftImage[] = []
    let firstError = ''
    for (const file of files.slice(0, allowed)) {
      const imageError = validateProductImage(file)
      if (imageError) { firstError ||= `${file.name}: ${imageError}`; continue }
      const url = URL.createObjectURL(file)
      previewUrlsRef.current.push(url)
      accepted.push({ id: globalThis.crypto.randomUUID(), url, originalName: file.name, format: file.type.replace('image/', ''), order: images.length + accepted.length, isPrimary: false, file })
    }
    setErrorMessage(firstError || (files.length > allowed ? 'La galería admite hasta 12 fotografías.' : ''))
    setUploadProgress(null)
    setImages((current) => [...current, ...accepted].map((image, order) => ({ ...image, order, isPrimary: order === 0 })))
  }

  function removeImage(index: number) {
    const removed = images[index]
    if (!window.confirm(`¿Quitar la fotografía ${index + 1}${removed.originalName ? ` (${removed.originalName})` : ''} de la galería?`)) return
    if (removed.file && removed.url.startsWith('blob:')) URL.revokeObjectURL(removed.url)
    if (removed.objectKey) setImagesToDelete((current) => [...current, removed.objectKey!])
    setImages((current) => current.filter((_, itemIndex) => itemIndex !== index).map((image, order) => ({ ...image, order, isPrimary: order === 0 })))
  }

  function reorderImage(from: number, to: number) {
    if (from === to) return
    setImages((current) => {
      const reordered = [...current]
      const [moved] = reordered.splice(from, 1)
      reordered.splice(to, 0, moved)
      return reordered.map((image, order) => ({ ...image, order, isPrimary: order === 0 }))
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setErrorMessage('')
    const validationError = validate(form, confirmedFreePrice, categories, product?.categoryId)
    if (validationError) {
      setErrorMessage(validationError)
      return
    }
    setIsSaving(true)
    let input: ProductInput = {
      name: form.name.trim(),
      slug: form.slug,
      shortDescription: form.shortDescription,
      description: form.description,
      categoryId: form.categoryId,
      sku: form.sku.trim(),
      saleType: form.saleType,
      price: form.saleType === 'fixed' ? Number(form.price) : undefined,
      dimensions: form.dimensions,
      deliveryEstimate: form.deliveryEstimate,
      status: form.status,
      featured: form.featured,
      isNew: form.isNew,
      sortOrder: form.sortOrder ? Number(form.sortOrder) : undefined,
      stock: form.stock ? Number(form.stock) : undefined,
      allowColorCustomization: form.allowColorCustomization,
      customizationNote: form.customizationNote,
    }
    try {
      const targetProductId = product?.id ?? createProductId()
      const savedImages: ProductImageAsset[] = []
      for (const [index, image] of images.entries()) {
        if (image.file) {
          const uploaded = await uploadProductImage(targetProductId, image.file, (percent) => setUploadProgress(Math.round(((index + percent / 100) / Math.max(images.length, 1)) * 100)))
          savedImages.push({ ...uploaded, order: index, isPrimary: index === 0 })
        } else {
          const { file: _file, ...saved } = image
          savedImages.push({ ...saved, order: index, isPrimary: index === 0 })
        }
      }
      input = { ...input, images: savedImages }
      if (!product && targetProductId) await saveNewProductAtId(input, targetProductId)
      else await saveProduct(input, product?.id)
      const deleteFailures: string[] = []
      for (const objectKey of imagesToDelete) {
        try { await deleteProductImageObject(targetProductId, objectKey) } catch { deleteFailures.push(objectKey) }
      }
      const saveNotice = images.some((image) => image.file) ? product ? 'Cambios y galería guardados.' : 'Producto y galería creados.' : product ? 'Cambios guardados.' : 'Producto creado.'
      navigate('/admin/products', { replace: true, state: { notice: deleteFailures.length ? `${saveNotice} No se pudieron eliminar ${deleteFailures.length} archivo(s) anteriores de R2.` : saveNotice } })
    } catch (error) {
      setErrorMessage(error instanceof Error ? productImageErrorMessage(error) : 'No se pudo guardar el producto. Inténtalo de nuevo.')
    } finally {
      setIsSaving(false)
      setUploadProgress(null)
    }
  }

  if (isLoading) return <section className="admin-dashboard page-shell" role="status"><p className="eyebrow">ZENT / CATÁLOGO</p><h1>Cargando producto…</h1></section>
  if (productId && !product) return <section className="admin-dashboard page-shell" aria-labelledby="product-form-heading"><Link to="/admin/products" className="back-link"><ArrowLeft size={16} /> Volver a productos</Link><p className="eyebrow">ZENT / CATÁLOGO</p><h1 id="product-form-heading">No se pudo abrir el producto</h1><p className="admin-form-message" role="alert">{errorMessage || 'No encontramos este producto. Puede haber sido eliminado.'}</p></section>

  return (
    <section className="admin-dashboard page-shell admin-product-form-page" aria-labelledby="product-form-heading">
      <Link to="/admin/products" className="back-link"><ArrowLeft size={16} /> Volver a productos</Link>
      <p className="eyebrow">ZENT / CATÁLOGO</p>
      <h1 id="product-form-heading">{heading}</h1>
      <p className="admin-dashboard-intro">Guarda la ficha y administra las fotografías desde la galería. Las imágenes nuevas se cargan en Cloudflare R2.</p>
      {errorMessage && <p ref={errorRef} className="admin-form-message" role="alert" tabIndex={-1}>{errorMessage}</p>}

      <form className="admin-product-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
        <fieldset disabled={isSaving}>
          <legend>Información básica</legend>
          <div className="admin-form-grid">
            <label className="admin-field"><span>Nombre <b>*</b></span><input maxLength={100} required value={form.name} onChange={(event) => { const name = event.target.value; update('name', name); if (!slugWasEdited) update('slug', slugify(name)) }} /></label>
            <label className="admin-field"><span>Slug de URL <b>*</b></span><input maxLength={120} required value={form.slug} onChange={(event) => { setSlugWasEdited(true); update('slug', slugify(event.target.value)) }} /><small>Se genera desde el nombre; puedes editarlo.</small></label>
            <label className="admin-field"><span>Categoría <b>*</b></span><select required value={form.categoryId} onChange={(event) => update('categoryId', event.target.value)}><option value="">Selecciona una categoría</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}{category.active ? '' : ' (inactiva)'}</option>)}{form.categoryId && !categories.some((category) => category.id === form.categoryId) && <option value={form.categoryId}>{form.categoryId} (categoría anterior)</option>}</select></label>
            <label className="admin-field"><span>Código / SKU</span><input maxLength={40} value={form.sku} onChange={(event) => update('sku', event.target.value.toUpperCase())} placeholder="Opcional, debe ser único" /></label>
            <label className="admin-field admin-field-full"><span>Descripción breve</span><input maxLength={180} value={form.shortDescription} onChange={(event) => update('shortDescription', event.target.value)} placeholder="Una frase para la tarjeta de producto" /></label>
            <label className="admin-field admin-field-full"><span>Descripción detallada</span><textarea rows={4} maxLength={3000} value={form.description} onChange={(event) => update('description', event.target.value)} /></label>
          </div>
        </fieldset>

        <fieldset disabled={isSaving}>
          <legend>Precio y catálogo</legend>
          <div className="admin-form-grid">
            <label className="admin-field"><span>Tipo de venta <b>*</b></span><select value={form.saleType} onChange={(event) => { const saleType = event.target.value as ProductSaleType; update('saleType', saleType); if (saleType === 'quote') setConfirmedFreePrice(false) }}><option value="fixed">Precio fijo en MXN</option><option value="quote">Bajo cotización</option></select></label>
            {form.saleType === 'fixed' ? <label className="admin-field"><span>Precio (MXN) <b>*</b></span><input type="number" inputMode="decimal" min="0" step="0.01" required value={form.price} onChange={(event) => update('price', event.target.value)} placeholder="0.00" />{Number(form.price) === 0 && form.price !== '' && <span className="admin-check admin-zero-confirm"><input type="checkbox" checked={confirmedFreePrice} onChange={(event) => setConfirmedFreePrice(event.target.checked)} /> Confirmo que $0 es intencional</span>}</label> : <div className="admin-quote-note">No se mostrará un precio. La cotización se confirma con el cliente.</div>}
            <label className="admin-field"><span>Estado</span><select value={form.status} onChange={(event) => update('status', event.target.value as ProductStatus)}><option value="draft">Borrador</option><option value="published">Publicado</option><option value="hidden">Oculto</option></select></label>
            <label className="admin-field"><span>Orden de presentación</span><input type="number" min="0" step="1" value={form.sortOrder} onChange={(event) => update('sortOrder', event.target.value)} placeholder="Automático" /></label>
            <label className="admin-field"><span>Stock (opcional)</span><input type="number" min="0" step="1" value={form.stock} onChange={(event) => update('stock', event.target.value)} placeholder="Sin control de stock" /></label>
            <div className="admin-check-group"><label className="admin-check"><input type="checkbox" checked={form.featured} onChange={(event) => update('featured', event.target.checked)} /> Producto destacado</label><label className="admin-check"><input type="checkbox" checked={form.isNew} onChange={(event) => update('isNew', event.target.checked)} /> Marcar como novedad</label></div>
          </div>
        </fieldset>

        <fieldset disabled={isSaving}>
          <legend>Dimensiones y entrega</legend>
          <div className="admin-form-grid">
            <label className="admin-field"><span>Dimensiones</span><input maxLength={80} value={form.dimensions} onChange={(event) => update('dimensions', event.target.value)} placeholder="8 × 7 × 10 cm" /><small>Especifica ancho × fondo × alto y unidades, si aplica.</small></label>
            <label className="admin-field"><span>Plazo de entrega estimado</span><input maxLength={80} value={form.deliveryEstimate} onChange={(event) => update('deliveryEstimate', event.target.value)} placeholder="Por ejemplo: 3 a 5 días hábiles" /><small>Opcional; déjalo vacío si depende de la solicitud.</small></label>
          </div>
        </fieldset>

        <fieldset disabled={isSaving}>
          <legend>Personalización</legend>
          <div className="admin-form-grid">
            <label className="admin-check admin-field-full"><input type="checkbox" checked={form.allowColorCustomization} onChange={(event) => update('allowColorCustomization', event.target.checked)} /> Admite solicitud en otros colores, sujeto a disponibilidad</label>
            <label className="admin-field admin-field-full"><span>Nota para personalización</span><textarea rows={3} maxLength={500} value={form.customizationNote} onChange={(event) => update('customizationNote', event.target.value)} placeholder="Opcional" /></label>
          </div>
        </fieldset>

        <fieldset className="admin-image-fieldset" disabled={isSaving}>
          <legend>Galería de imágenes</legend>
          <div className="admin-gallery-dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); addImageFiles([...event.dataTransfer.files]) }}>
            <ImagePlus size={22} /><strong>Arrastra fotografías aquí</strong><span>o selecciona varias desde tu computadora · JPG, PNG o WebP · máximo 5 MB por imagen</span>
            <label className="admin-image-select">Seleccionar fotografías<input type="file" multiple accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={handleImageSelection} /></label>
          </div>
          {images.length > 0 ? <div className="admin-gallery-grid">{images.map((image, index) => <article className={`admin-gallery-item${index === 0 ? ' is-primary' : ''}${draggingImage === index ? ' is-dragging' : ''}`} key={image.id} draggable onDragStart={() => setDraggingImage(index)} onDragEnd={() => setDraggingImage(null)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggingImage !== null) reorderImage(draggingImage, index); setDraggingImage(null) }}>
            <img src={image.url} alt={`Vista previa de ${form.name || 'producto'}, fotografía ${index + 1}`} loading="lazy" decoding="async" />
            <span className="admin-gallery-order">{index + 1}</span>{index === 0 && <span className="admin-gallery-primary">Principal</span>}
            <div className="admin-gallery-item-controls">{index > 0 && <button type="button" onClick={() => reorderImage(index, 0)}>Hacer principal</button>}<button type="button" className="is-remove" onClick={() => removeImage(index)} aria-label={`Eliminar fotografía ${index + 1}`}>Eliminar</button></div>
            <small title={image.originalName}>{image.originalName || image.url.split('/').at(-1)}</small>
          </article>)}</div> : <p className="admin-gallery-empty">Aún no hay fotografías. Agrega una para que aparezca en el catálogo.</p>}
          {uploadProgress !== null && <div className="admin-upload-progress"><label htmlFor="image-upload-progress">Subiendo galería · {uploadProgress}%</label><progress id="image-upload-progress" max="100" value={uploadProgress} /></div>}
          <p>La primera imagen será la portada. Arrastra las miniaturas para cambiar el orden. Puedes añadir hasta 12 fotografías por producto.</p>
        </fieldset>
        <div className="admin-form-actions"><Link to="/admin/products" className="admin-cancel-link">Cancelar</Link><button className="button button-dark" type="submit" disabled={isSaving}>{isSaving ? <><LoaderCircle className="admin-spinner" size={17} /> Guardando…</> : <><Save size={17} /> {form.status === 'draft' ? 'Guardar borrador' : 'Guardar producto'}</>}</button></div>
      </form>
    </section>
  )
}
