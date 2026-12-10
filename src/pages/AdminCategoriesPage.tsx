import { useEffect, useState, type FormEvent } from 'react'
import { Check, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { categoryIdFromLabel, deleteCategory, getCategories, saveCategory, type ProductCategory } from '../services/categories'
import { deleteProductImageObject, productImageErrorMessage, uploadProductImage, validateProductImage } from '../services/productImages'
import type { ProductImageAsset } from '../types/product'

type CategorySave = { id: string; previousId?: string; label: string; description: string; active: boolean; featured: boolean; sortOrder: number; coverImage?: ProductImageAsset | null }

export function AdminCategoriesPage() {
  const [categories, setCategories] = useState<ProductCategory[]>([])
  const [label, setLabel] = useState('')
  const [newId, setNewId] = useState('')
  const [idWasEdited, setIdWasEdited] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    try { setCategories(await getCategories({ includeInactive: true })); setError('') }
    catch { setError('No se pudieron cargar las categorías de Firebase. Comprueba las reglas y la conexión.') }
  }
  useEffect(() => { void load() }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!label.trim() || !newId.trim()) return
    setBusy(true); setError(''); setNotice('')
    try {
      await saveCategory({ id: newId, label, description: '', active: true, featured: true, sortOrder: categories.length ? Math.max(...categories.map((item) => item.sortOrder)) + 1 : 0 })
      setLabel(''); setNewId(''); setIdWasEdited(false); setNotice('Categoría creada y disponible en la tienda.'); await load()
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'No se pudo guardar la categoría.') }
    finally { setBusy(false) }
  }

  async function update(category: CategorySave) {
    setBusy(true); setError(''); setNotice('')
    try {
      await saveCategory(category)
      setNotice(category.previousId && category.id !== category.previousId ? 'ID actualizado y productos vinculados migrados.' : 'Cambios guardados.')
      await load()
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'No se pudieron guardar los cambios en Firebase.') }
    finally { setBusy(false) }
  }

  async function remove(category: ProductCategory) {
    if (!window.confirm(`¿Eliminar “${category.label}” (${category.id})? Los productos conservarán ese ID hasta que les asignes otra categoría.`)) return
    setBusy(true); setError(''); setNotice('')
    try {
      await deleteCategory(category.id)
      let message = 'Categoría eliminada.'
      if (category.coverImage?.objectKey) {
        try { await deleteProductImageObject(category.id, category.coverImage.objectKey, 'category') }
        catch { message = 'Categoría eliminada. No se pudo retirar su archivo de R2.' }
      }
      setNotice(message); await load()
    }
    catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar la categoría en Firebase.') }
    finally { setBusy(false) }
  }

  return <section className="admin-section page-shell">
    <div className="admin-page-heading"><div><span className="admin-kicker">CATÁLOGO</span><h1>Categorías</h1><p>Configura su nombre, descripción, fotografía de portada y visibilidad. Cambiar el ID migra los productos asociados.</p></div></div>
    {error && <p className="admin-alert admin-alert-error" role="alert">{error}</p>}{notice && <p className="admin-alert admin-alert-success" role="status"><Check size={16}/>{notice}</p>}
    <form className="admin-category-create" onSubmit={(event) => void submit(event)}>
      <label className="admin-field"><span>Nueva categoría</span><input value={label} onChange={(event) => { setLabel(event.target.value); if (!idWasEdited) setNewId(categoryIdFromLabel(event.target.value)) }} maxLength={60} placeholder="Ej. Decoración" required /></label>
      <label className="admin-field"><span>ID</span><input value={newId} onChange={(event) => { setNewId(event.target.value); setIdWasEdited(true) }} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="decoracion" required /></label>
      <button className="button button-dark" disabled={busy || !label.trim() || !newId}><Plus size={17}/> Añadir categoría</button>
    </form>
    <div className="admin-category-list">{categories.map((category) => <CategoryRow key={category.id} category={category} busy={busy} onSave={update} onDelete={() => void remove(category)} />)}</div>
    {!categories.length && !error && <p className="catalog-state">Cargando categorías…</p>}
  </section>
}

function CategoryRow({ category, busy, onSave, onDelete }: { category: ProductCategory; busy: boolean; onSave: (input: CategorySave) => Promise<void>; onDelete: () => void }) {
  const [label, setLabel] = useState(category.label)
  const [id, setId] = useState(category.id)
  const [description, setDescription] = useState(category.description ?? '')
  const [featured, setFeatured] = useState(category.featured)
  const [coverImage, setCoverImage] = useState<ProductImageAsset | undefined>(category.coverImage)
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [coverPreview, setCoverPreview] = useState<string | undefined>(category.coverImage?.url)
  const [coverError, setCoverError] = useState('')
  const [sortOrder, setSortOrder] = useState(String(category.sortOrder))
  useEffect(() => { setLabel(category.label); setId(category.id); setDescription(category.description ?? ''); setFeatured(category.featured); setCoverImage(category.coverImage); setSortOrder(String(category.sortOrder)) }, [category.id, category.label, category.description, category.featured, category.coverImage, category.sortOrder])
  useEffect(() => {
    if (!coverFile) { setCoverPreview(coverImage?.url); return }
    const preview = URL.createObjectURL(coverFile)
    setCoverPreview(preview)
    return () => URL.revokeObjectURL(preview)
  }, [coverFile, coverImage?.url])
  async function save(active = category.active) {
    if (coverFile) {
      const error = validateProductImage(coverFile)
      if (error) { setCoverError(error); return }
      try {
        const uploaded = await uploadProductImage(id, coverFile, undefined, 'category')
        setCoverImage({ ...uploaded, order: 0, isPrimary: true })
        setCoverFile(null)
        setCoverError('')
        const oldObjectKey = coverImage?.objectKey
        await onSave({ id, previousId: category.id, label: label.trim(), description, active, featured, sortOrder: Math.max(0, Number(sortOrder) || 0), coverImage: { ...uploaded, order: 0, isPrimary: true } })
        if (oldObjectKey && oldObjectKey !== uploaded.objectKey) {
          try { await deleteProductImageObject(category.id, oldObjectKey, 'category') }
          catch { setCoverError('Portada guardada; no se pudo eliminar el archivo anterior de R2.') }
        }
      } catch (error) { setCoverError(productImageErrorMessage(error)) }
      return
    }
    const oldObjectKey = coverImage?.objectKey
    await onSave({ id, previousId: category.id, label: label.trim(), description, active, featured, sortOrder: Math.max(0, Number(sortOrder) || 0), coverImage: coverImage ?? null })
    if (!coverImage && oldObjectKey) {
      try { await deleteProductImageObject(category.id, oldObjectKey, 'category') }
      catch { setCoverError('Portada quitada; no se pudo eliminar el archivo de R2.') }
    }
  }
  return <form className={`admin-category-row${category.active ? '' : ' is-inactive'}`} onSubmit={(event) => { event.preventDefault(); void save() }}>
    <label className="admin-field"><span>Nombre</span><input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={60} required /></label>
    <label className="admin-field"><span>ID de categoría</span><input value={id} onChange={(event) => setId(event.target.value)} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" required /></label>
    <label className="admin-field"><span>Orden</span><input type="number" min="0" step="1" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} /></label>
    <label className="admin-field admin-field-full"><span>Descripción</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} rows={2} /></label>
    <div className="admin-category-cover">{coverPreview ? <img src={coverPreview} alt={`Portada de ${label}`} /> : <span>Sin fotografía de portada</span>}<label className="admin-image-select">{coverFile || coverImage ? 'Cambiar fotografía' : 'Subir portada'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0] ?? null; event.target.value = ''; if (file) { setCoverFile(file); setCoverError('') } }} /></label>{coverImage && <button className="button button-outline" type="button" onClick={() => { setCoverImage(undefined); setCoverFile(null); setCoverError('') }}>Quitar portada</button>}{coverError && <small role="alert">{coverError}</small>}</div>
    <label className="admin-check"><input type="checkbox" checked={featured} onChange={(event) => setFeatured(event.target.checked)} /> Destacar en inicio</label>
    <button className="button button-outline" type="submit" disabled={busy || !label.trim() || !id}><Save size={16}/> Guardar</button>
    <button className="button button-outline" type="button" disabled={busy} onClick={() => void save(!category.active)}>{category.active ? 'Ocultar' : <><RotateCcw size={15}/> Mostrar</>}</button>
    <button className="button button-outline" type="button" disabled={busy} onClick={onDelete}><Trash2 size={15}/> Eliminar</button>
  </form>
}
