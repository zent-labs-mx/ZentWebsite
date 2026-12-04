import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { ArrowLeft, ImagePlus, LoaderCircle, Save } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { getCategories, type ProductCategory } from '../services/categories'
import { createProductId, getAdminProduct, saveNewProductAtId, saveProduct } from '../services/products'
import { isDisplayableProductImage, isImageKitProductUrl, productImageErrorMessage, uploadProductImage, validateProductImage } from '../services/productImages'
import type { Product, ProductInput, ProductSaleType, ProductStatus } from '../types/product'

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
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [localImagePreview, setLocalImagePreview] = useState<string | null>(null)
  const [uploadProgress, setUploadProgress] = useState<number | null>(null)
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const errorRef = useRef<HTMLParagraphElement>(null)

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
        setSlugWasEdited(true)
      }
    }).catch(() => {
      if (!cancelled) setErrorMessage('No se pudo cargar el producto desde Firestore. Revisa la conexión y tus permisos.')
    }).finally(() => {
      if (!cancelled) setIsLoading(false)
    })
    return () => { cancelled = true }
  }, [productId])

  useEffect(() => {
    if (!selectedImage) {
      setLocalImagePreview(null)
      return
    }
    const preview = URL.createObjectURL(selectedImage)
    setLocalImagePreview(preview)
    return () => URL.revokeObjectURL(preview)
  }, [selectedImage])

  const heading = useMemo(() => isNew ? 'Nuevo producto' : product?.name ?? 'Editar producto', [isNew, product?.name])

  function update<K extends keyof FormValues>(field: K, value: FormValues[K]) {
    setForm((current) => ({ ...current, [field]: value }))
  }

  function handleImageSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    const imageError = validateProductImage(file)
    if (imageError) {
      setSelectedImage(null)
      setErrorMessage(imageError)
      return
    }
    setErrorMessage('')
    setUploadProgress(null)
    update('imageUrl', '')
    setSelectedImage(file)
  }

  function handleImageUrlChange(value: string) {
    update('imageUrl', value)
    setSelectedImage(null)
    setUploadProgress(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setErrorMessage('')
    const validationError = validate(form, confirmedFreePrice, categories, product?.categoryId)
    if (validationError || (form.imageUrl.trim() !== (product?.imageUrl ?? '') && form.imageUrl.trim() && !isImageKitProductUrl(form.imageUrl.trim()))) {
      setErrorMessage(validationError ?? 'La URL debe ser HTTPS y pertenecer a https://ik.imagekit.io/gtnqnatrb/.')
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
      let selectedImageUrl = form.imageUrl.trim()
      const targetProductId = product?.id ?? (selectedImage ? createProductId() : undefined)
      if (selectedImage) {
        selectedImageUrl = await uploadProductImage(targetProductId as string, selectedImage, setUploadProgress)
      }
      if (selectedImageUrl && selectedImageUrl !== product?.imageUrl) input = { ...input, imageUrl: selectedImageUrl }
      if (!product && selectedImage && targetProductId) await saveNewProductAtId(input, targetProductId)
      else await saveProduct(input, product?.id)
      navigate('/admin/products', { replace: true, state: { notice: selectedImage ? product ? 'Cambios guardados e imagen actualizada.' : 'Producto creado con imagen.' : product ? 'Cambios guardados.' : selectedImageUrl ? 'Producto creado con imagen.' : 'Producto creado.' } })
    } catch (error) {
      setErrorMessage(selectedImage ? productImageErrorMessage(error) : error instanceof Error ? error.message : 'No se pudo guardar el producto. Inténtalo de nuevo.')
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
      <p className="admin-dashboard-intro">Guarda la ficha en Firestore. Las imágenes seleccionadas se cargan de forma segura a ImageKit.</p>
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
          <legend>Imagen principal</legend>
          <div className="admin-image-uploader">
            <div className="admin-image-preview" aria-live="polite">
              {(localImagePreview || isDisplayableProductImage(form.imageUrl) && form.imageUrl) ? <img src={localImagePreview ?? form.imageUrl} alt={`Vista previa de ${form.name || 'producto'}`} /> : <div><ImagePlus size={26} /><span>Sin imagen de producto</span></div>}
            </div>
            <div className="admin-image-controls">
              <label className="admin-image-select"><ImagePlus size={17} />{selectedImage ? 'Elegir otra imagen' : product?.imageUrl ? 'Reemplazar imagen' : 'Seleccionar imagen'}<input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={handleImageSelection} /></label>
              <label className="admin-field admin-image-url"><span>O pega una URL existente de ImageKit</span><input type="url" inputMode="url" value={form.imageUrl} onChange={(event) => handleImageUrlChange(event.target.value)} placeholder="https://ik.imagekit.io/gtnqnatrb/imagen.png" /></label>
              <p>JPG, PNG o WebP · máximo 5 MB. La imagen se sube al guardar. También puedes pegar una URL ImageKit completa, sin volver a cargarla.</p>
              {product?.imageUrl?.startsWith('gs://') && <p role="status">Este producto aún conserva una referencia antigua de Firebase Storage. Se dejará intacta hasta que indiques una URL ImageKit o cargues una imagen nueva.</p>}
              {product?.imageUrl && product.imageUrl !== form.imageUrl && <p>La imagen anterior permanecerá en su almacenamiento; este formulario no elimina archivos.</p>}
              {selectedImage && <p className="admin-image-file-name">{selectedImage.name} · {(selectedImage.size / 1024 / 1024).toFixed(2)} MB</p>}
              {uploadProgress !== null && <div className="admin-upload-progress"><label htmlFor="image-upload-progress">Subiendo imagen · {uploadProgress}%</label><progress id="image-upload-progress" max="100" value={uploadProgress} /></div>}
            </div>
          </div>
        </fieldset>
        <div className="admin-form-actions"><Link to="/admin/products" className="admin-cancel-link">Cancelar</Link><button className="button button-dark" type="submit" disabled={isSaving}>{isSaving ? <><LoaderCircle className="admin-spinner" size={17} /> Guardando…</> : <><Save size={17} /> {form.status === 'draft' ? 'Guardar borrador' : 'Guardar producto'}</>}</button></div>
      </form>
    </section>
  )
}
