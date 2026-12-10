# Operación de productos ZENT

## Acceso de administración y cuentas Auth

La aplicación no tiene página, botón ni llamada de registro público (`createUserWithEmailAndPassword`). El acceso privado usa Firebase Authentication con Google y ofrece una vinculación explícita del proveedor Google a una cuenta anterior de correo y contraseña. La autorización del panel requiere el UID `owm7v8tpMdVV7zhMREuMgdTkr8D2` y el documento `admins/{uid}` con `role: "admin"`.

El código local no puede comprobar qué proveedores ni usuarios existen en Authentication. Para confirmar que Google se vinculó a la cuenta existente, abre Firebase Console → Authentication → Users, busca el UID que usa el panel y comprueba que Google aparece entre sus proveedores en esa misma fila. No elimines usuarios ni proveedores sin revisar primero sus UID.

## Imágenes de productos con Cloudflare R2

El editor admite galerías de hasta 12 imágenes por producto y portada opcional por categoría. Optimiza las cargas a WebP (máximo 2000 px) y guarda URL, `objectKey`, dimensiones, formato y tamaño; mantiene `imageUrl` y `gallery` para compatibilidad con los documentos actuales. Las nuevas imágenes se cargan solo a R2.

La función `api/r2-upload-auth.ts` verifica el Firebase ID token y `admins/{uid}.role` antes de firmar una carga o eliminación temporal. Las claves S3 permanecen en el servidor. El navegador sube directamente al bucket con una URL firmada y usa el dominio público configurado.

### Variables y desarrollo local

Configura en `.env.local` (solo local, ignorado por Git) y en Vercel las variables server-side `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`, `FIREBASE_WEB_API_KEY` y `FIREBASE_PROJECT_ID`. Define también `VITE_R2_PUBLIC_BASE_URL` con el mismo dominio público para validar URLs importadas por CSV. Nunca uses prefijo `VITE_` para secretos.

Para probar cargas, detén los servidores anteriores, ejecuta `npm run dev:vercel` y abre la dirección indicada por `Ready! Available at` (por defecto `http://localhost:3000`). El comando carga `.env.local` y usa `vercel.dev.json`, que deja a Vite atender sus recursos y rutas de SPA mientras Vercel sirve `/api/r2-upload-auth` desde el mismo origen. `npm run dev` inicia solo Vite en `http://localhost:5173` y no ejecuta las funciones de `/api`.

En Cloudflare R2, configura CORS para permitir `PUT` y `DELETE` desde el origen local y el dominio de producción, con el encabezado `Content-Type`. La función limita las imágenes a JPG, PNG o WebP de hasta 5 MB. La carga se autoriza solo con cuenta administradora.

### Comprobación manual

1. Abre el panel con una cuenta que tenga `admins/{uid}.role == "admin"`.
2. Edita un producto de prueba, carga una imagen y confirma que el objeto aparece bajo `products/{productId}/` en el bucket y que Firestore guarda su URL pública y `objectKey`.
3. Comprueba que la URL pública abre la imagen y que la tienda muestra la nueva foto.
4. Repite con la portada de una categoría; su objeto debe quedar bajo `categories/{categoryId}/`.
5. Con una sesión no administradora, la función debe rechazar la solicitud con `401` o `403`.

Las URLs de ImageKit que ya estén guardadas en productos existentes siguen en Firestore y pueden continuar mostrando esas imágenes hasta reemplazarlas desde la galería. El código ya no llama a ImageKit; las cargas nuevas van solo a R2.
## Índice compuesto del catálogo público

La consulta pública usa `where("status", "==", "published")` y ordena por `sortOrder ASC`, `name ASC`. Su índice de colección está en `firestore.indexes.json`. Ante `failed-precondition` / “The query requires an index”, despliega solo ese recurso:

```bash
firebase deploy --only firestore:indexes --project zent-3d-print
```

También puedes abrir el enlace de creación que Firestore incluye en el error de consola. Confirma que el índice quede **Enabled** antes de probar `/3dprints`. No hace falta modificar reglas: la consulta mantiene el filtro de publicados y las reglas actuales conservan el acceso de escritura solo para el administrador autorizado.

## Plantilla CSV

Desde Panel → Productos → **Importar productos**, descarga `zent-plantilla-productos.csv`. Tiene codificación UTF-8 con BOM, separador `;` y una fila demostrativa que se omite automáticamente. Se puede abrir en Excel o Google Sheets. La importación acepta separador coma o punto y coma, comillas CSV estándar y saltos de línea en campos entrecomillados. XLSX no está implementado. Si la detección del delimitador es ambigua, selecciónalo en pantalla.

Encabezados exactos:

```text
name;slug;shortDescription;description;categoryId;sku;saleType;price;status;featured;isNew;sortOrder;stock;allowColorCustomization;customizationNote;imageUrl
```

- Los 16 encabezados deben existir; el orden no afecta el mapeo. `name`, `slug`, `categoryId`, `sku` y `saleType` son obligatorios. El slug usa minúsculas, números y guiones, sin espacios ni acentos. SKU es obligatorio en CSV aunque sigue siendo opcional en el esquema para conservar compatibilidad con productos antiguos.
- `categoryId` debe ser uno de los IDs locales actuales: `juguetes`, `accesorios`, `hogar`, `regalos`, `personalizados`. El catálogo no usa una colección `categories`; valores como `CAT-001` no identifican una categoría válida en este esquema y se rechazan explícitamente.
- `saleType`: `fixed` requiere `price` numérico en MXN, sin símbolo; `quote` requiere `price` vacío.
- `status`: `draft`, `published` o `hidden`; vacío se interpreta como `draft`.
- `featured`, `isNew` y `allowColorCustomization`: `true` o `false` (también se reconocen `sí/no` y `1/0`).
- `sortOrder`, `stock`, `shortDescription`, `description` y `customizationNote` pueden estar vacíos. Orden y stock, si se incluyen, deben ser números enteros no negativos; `stock` vacío no se convierte en cero.
- `imageUrl` puede estar vacío o contener la URL HTTPS pública completa de Cloudflare R2 para la cuenta configurada. Se conserva la URL y sus parámetros. Una imagen que no cargue produce un aviso visual. Si se actualiza un SKU existente con `imageUrl` vacío, su imagen actual permanece.

Ejemplo correspondiente al modelo (la primera fila de datos de la plantilla es demostrativa y se excluye):

```csv
name;slug;shortDescription;description;categoryId;sku;saleType;price;status;featured;isNew;sortOrder;stock;allowColorCustomization;customizationNote
"Llavero geométrico";llavero-geometrico;Un detalle compacto para tus llaves;Pieza impresa en 3D con diseño geométrico.;regalos;ZEN-LLA-001;fixed;149.00;draft;false;true;100;12;true;Disponible bajo solicitud en otros colores;https://pub-a636136169ac48cd81072ada8a8658fa.r2.dev/products/example/ZNT-001.webp
```

La pantalla lee el archivo localmente, valida las filas y busca productos existentes por `skuNormalized` (también consulta SKU y slug para compatibilidad con documentos antiguos). Un SKU existente actualiza ese mismo documento y conserva su ID, marcas de tiempo de creación e imagen si la celda está vacía; un SKU nuevo crea un documento con ID interno nuevo. Si un slug pertenece a otro SKU, la fila se bloquea para evitar sobrescritura. Los SKU duplicados dentro del archivo marcan todas sus filas como error. No escribe en Firestore hasta pulsar **Confirmar importación**. La escritura se separa en lotes atómicos de 400 documentos y muestra los números de fila que fallaron. Los reintentos vuelven a resolver cada SKU existente antes de escribir. Las imágenes solo se asocian como URLs y nunca se descargan ni se suben a Firebase Storage.
