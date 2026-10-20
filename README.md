# ZENT

Sitio oficial de ZENT, con consultoría IT y ZENT 3D Prints. El catálogo público lee únicamente productos publicados de Cloud Firestore. La administración privada permite crear, consultar, editar, publicar, ocultar y eliminar productos, cargar imágenes de producto e importar varias fichas desde CSV.

## Requisitos

- Node.js 20.19+ o 22.12+
- npm 10+

## Instalar y ejecutar

```powershell
npm install
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm run dev
```

Abre la URL local que indique Vite. Completa `.env.local` con la configuración de Firebase Web; el archivo ya está excluido de Git. Para WhatsApp, configura `VITE_WHATSAPP_NUMBER` como código de país y número, solo dígitos.

```bash
npm run typecheck
npm run build
npm run preview
npm run test:firestore-rules
```

Tailwind CSS v4 se integra mediante `@tailwindcss/vite` y `@import "tailwindcss"`. La firma segura de cargas de ImageKit se ejecuta en una función serverless de Vercel, sin backend tradicional.

`npm run test:firestore-rules` ejecuta pruebas contra Firebase Emulator Suite. Requiere Firebase CLI, Java y acceso inicial para descargar los emuladores. No modifica el proyecto Firebase remoto.

## Rutas

- `/`: portada corporativa.
- `/3dprints`: catálogo público, búsqueda y categorías.
- `/3dprints/producto/:slug`: ficha pública por slug.
- `/3dprints/personalizados`: solicitud de cotización.
- `/admin/login`, `/admin`, `/admin/products`: acceso y gestión privada.
- `/admin/products/new` y `/admin/products/:productId/edit`: formulario de producto.
- `/admin/products/import`: vista previa y carga confirmada de productos CSV.

## Firebase y acceso administrador

El SDK Web usa una sola instancia Firebase compartida por Authentication, Firestore y Analytics. El panel usa **Google con Firebase Authentication**. En Firebase Console habilita **Authentication → Sign-in method → Google** y añade el dominio del sitio a **Authorized domains**. La primera autenticación crea una identidad Firebase si aún no existe, pero no concede privilegios.

La autorización está separada: el frontend permite únicamente `AUTHORIZED_ADMIN_UID` (`owm7v8tpMdVV7zhMREuMgdTkr8D2`) y luego lee desde el servidor `admins/{uid}` para exigir `role: "admin"`. Las reglas Firestore aplican la misma allowlist. Para habilitarlo, crea manualmente ese documento en Firebase Console; el cliente no puede crear, editar, borrar ni listar permisos. Una cuenta Google no autorizada queda fuera del panel aunque logre autenticarse. La app no tiene flujo de registro; un inicio Google con una identidad nueva aún puede crear un usuario Firebase, que no recibe acceso administrativo.

Si la identidad existente fue creada con correo y contraseña y Google usa el mismo correo, la pantalla ofrece una vinculación explícita de migración. Esta opción vuelve a autenticar al usuario existente y vincula Google a ese mismo UID; no elimina ni deshabilita el proveedor de contraseña. Si el proveedor Google ya pertenece a otro UID, no se fusionan cuentas automáticamente: conserva ambas y revisa la asignación manual antes de migrar permisos.

La consulta inicial de `/3dprints` necesita un índice compuesto de `products` por `status ASC`, `sortOrder ASC` y `name ASC`. Ese índice ya está declarado en `firestore.indexes.json`. Si Firestore muestra `failed-precondition` con “The query requires an index”, despliega únicamente los índices:

```bash
firebase deploy --only firestore:indexes --project zent-3d-print
```

Espera a que el índice aparezca como **Enabled** en Firebase Console → Firestore Database → Indexes y vuelve a cargar la tienda. Este comando no publica ni cambia las reglas de Firestore.

## Modelo de productos

La colección `products` usa IDs de documento estables de Firestore. Los documentos creados desde `/admin/products` incluyen:

- `name`, `slug`, `shortDescription`, `description`, `categoryId` y `searchPrefixes`.
- `sku` y `skuNormalized` opcionales; el panel consulta duplicados antes de guardar. Los nombres y SKU se buscan por prefijos normalizados.
- `saleType: "fixed" | "quote"`; con `fixed`, `price` es MXN no negativo. Con `quote`, el campo se omite.
- `status: "draft" | "published" | "hidden"`, `featured`, `isNew`, `sortOrder` y `stock` opcional.
- `allowColorCustomization`, `customizationNote` opcional, `imageUrl` y `gallery` opcional.
- `createdAt` y `updatedAt` con timestamps de servidor.

Las categorías actuales son constantes locales en `src/data/categories.ts`, para que el modelo de productos no dependa de una colección de categorías inexistente. El catálogo público consulta Firestore directamente y muestra solo `status: "published"`; una colección vacía produce un estado vacío real, sin insertar productos demo.

El formulario guarda una URL HTTPS completa de ImageKit en el campo existente `imageUrl`. Las imágenes seleccionadas se envían directamente del navegador a ImageKit usando una firma temporal emitida por `api/imagekit-auth.ts`. La función valida el token con Firebase Authentication, comprueba el UID autorizado y lee `admins/{uid}.role` en Firestore con ese mismo token. Solo entonces devuelve la firma; la clave privada de ImageKit permanece en variables server-side de Vercel. También se puede pegar una URL completa `https://ik.imagekit.io/gtnqnatrb/...` y guardarla sin volver a cargar el archivo. Las referencias `gs://` antiguas se conservan en Firestore y sus archivos no se borran, pero la tienda ya no las resuelve mediante Firebase Storage. Consulta [docs/admin-product-operations.md](docs/admin-product-operations.md) para configurar variables y probar el flujo.

La importación CSV usa los campos reales del modelo, valida y compara slugs/SKU con los existentes, y escribe en lotes de hasta 400 solo después de la confirmación en pantalla. La plantilla no contiene ni procesa imágenes.

Si ya existen productos en Firestore creados con otro esquema, revisa y migra esos documentos antes de publicarlos. En particular, los documentos antiguos que usan `published: true` deben actualizarse a `status: "published"`; también se requieren campos de orden y búsqueda para las consultas actuales. El cliente no hace una migración automática ni mezcla documentos locales.

Las reglas limitan las lecturas públicas a documentos publicados, validan los campos principales y permiten escrituras/borrados solo a administradores autorizados. `categories` no es una colección usada por la tienda y, al igual que cualquier ruta no declarada, queda denegada. La unicidad de slug y SKU se comprueba desde el panel antes de escribir; Cloud Firestore Rules no pueden imponer por sí solas unicidad frente a dos escrituras simultáneas.

## Credenciales y variables

Las variables `VITE_*` son visibles en el navegador, por lo que solo deben contener configuración pública del SDK Web; nunca claves privadas. Para ImageKit no se necesita el JSON del Firebase Admin SDK. Configura en Vercel las variables server-side `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `FIREBASE_WEB_API_KEY` y `FIREBASE_PROJECT_ID`; los pasos están en la guía de imágenes.

## Estructura

```text
src/
  components/   UI pública y componentes de layout/admin
  contexts/     estado de autenticación en memoria
  data/         taxonomía local de categorías
  pages/        páginas públicas y privadas
  services/     Firebase, autorización, catálogo y contacto
  styles/       tokens y estilos globales
  types/        tipos compartidos
  router.tsx    rutas y división de código
firestore.rules
firestore.indexes.json
api/imagekit-auth.ts
```

## Despliegue

Vercel compila la aplicación Vite con `npm run build` y publica `api/imagekit-auth.ts` como función serverless. Además de Firebase Web, configura las cuatro variables server-side indicadas arriba. `vercel.json` define el fallback SPA para las rutas internas.

## Validación pendiente

`npm run typecheck` y `npm run build` verifican el frontend. `npm run test:firestore-rules` verifica las reglas localmente; la suite se añadió, pero su ejecución depende de descargar e iniciar los emuladores. Antes de producción, valida login, allowlist, reglas, índices y operaciones de lectura/escritura en el proyecto Firebase objetivo. El detalle del modelo de autorización y de las verificaciones está en `docs/admin-auth-validation.md`.
