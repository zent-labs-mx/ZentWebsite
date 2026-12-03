# Operación de productos ZENT

## Acceso de administración y cuentas Auth

La aplicación no tiene página, botón ni llamada de registro público (`createUserWithEmailAndPassword`). El acceso privado usa Firebase Authentication con Google y ofrece una vinculación explícita del proveedor Google a una cuenta anterior de correo y contraseña. La autorización del panel requiere el UID `owm7v8tpMdVV7zhMREuMgdTkr8D2` y el documento `admins/{uid}` con `role: "admin"`.

El código local no puede comprobar qué proveedores ni usuarios existen en Authentication. Para confirmar que Google se vinculó a la cuenta existente, abre Firebase Console → Authentication → Users, busca el UID que usa el panel y comprueba que Google aparece entre sus proveedores en esa misma fila. No elimines usuarios ni proveedores sin revisar primero sus UID.

## Imágenes de productos con ImageKit

El modelo mantiene `products/{id}.imageUrl` y almacena una URL HTTPS completa de ImageKit, por ejemplo `https://ik.imagekit.io/gtnqnatrb/ZNT-002-01.png`. El panel permite elegir JPG, PNG o WebP de hasta 5 MB con vista previa y progreso, o pegar una URL ImageKit existente sin volver a cargar el archivo. La URL completa que devuelve ImageKit se guarda tal cual; no se antepone ni duplica el endpoint.

La carga usa `api/imagekit-auth.ts`, una función serverless de Vercel. Verifica el Firebase ID token con Authentication, exige el UID autorizado, y consulta `admins/{uid}` en Firestore usando el mismo token antes de firmar. La clave privada de ImageKit nunca se incluye en el frontend. La función no ofrece firmas a visitantes ni a otras cuentas.

### Variables de entorno en Vercel

En **Project → Settings → Environment Variables**, añade estas variables para los entornos en los que publicarás la función y vuelve a desplegar después de guardarlas:

| Variable | Valor |
| --- | --- |
| `IMAGEKIT_PUBLIC_KEY` | Public Key de tu cuenta ImageKit. Es pública, pero se entrega desde el servidor junto con la firma. |
| `IMAGEKIT_PRIVATE_KEY` | Private Key de ImageKit. Solo server-side; nunca uses prefijo `VITE_`. |
| `FIREBASE_WEB_API_KEY` | La API key pública de la app Firebase Web, igual a `VITE_FIREBASE_API_KEY`. |
| `FIREBASE_PROJECT_ID` | `zent-3d-print` para este proyecto. |

No se requiere JSON de Firebase Admin SDK, un backend tradicional, Storage de Firebase ni cambios a las reglas de Firestore. Para desarrollo local, Vite por sí solo no ejecuta `/api`; usa el entorno local de Vercel (`vercel dev`) y define allí estas mismas variables server-side. No coloques la clave privada en `.env.local` con prefijo `VITE_`.

Las imágenes antiguas guardadas como `gs://` no se borran ni se modifican por esta migración. El formulario informa si detecta una referencia de ese tipo. Editar otros campos la conserva; al elegir una imagen nueva o pegar una URL ImageKit, el campo `imageUrl` se actualiza, pero el archivo antiguo permanece en Firebase Storage.

### Prueba manual del flujo

1. Publica la función con las cuatro variables configuradas y confirma que Firestore contiene `admins/owm7v8tpMdVV7zhMREuMgdTkr8D2` con `role` de tipo string igual a `admin`.
2. Entra al panel con ese usuario, abre un producto de prueba, elige una imagen y guarda. Comprueba en Firestore que `imageUrl` comienza por `https://ik.imagekit.io/gtnqnatrb/` y en ImageKit que el archivo aparece.
3. Prueba pegar `https://ik.imagekit.io/gtnqnatrb/ZNT-002-01.png`; debe guardarse sin seleccionar ni subir el archivo.
4. Abre el formulario con un usuario diferente o sin sesión e intenta llamar `POST /api/imagekit-auth`; el endpoint debe responder `401` o `403` y no devolver `signature`.
5. Confirma que editar los datos de un producto sin tocar su imagen conserva exactamente su `imageUrl` anterior.

No se ha probado una carga real durante esta migración: hacen falta las claves ImageKit en el entorno desplegado y un inicio de sesión admin para validarla. Las reglas locales de Firestore no se han desplegado ni modificado en este cambio.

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
- `imageUrl` puede estar vacío o contener la URL HTTPS pública completa de ImageKit para la cuenta configurada. Se conserva la URL y sus parámetros. Una imagen que no cargue produce un aviso visual. Si se actualiza un SKU existente con `imageUrl` vacío, su imagen actual permanece.

Ejemplo correspondiente al modelo (la primera fila de datos de la plantilla es demostrativa y se excluye):

```csv
name;slug;shortDescription;description;categoryId;sku;saleType;price;status;featured;isNew;sortOrder;stock;allowColorCustomization;customizationNote
Llavero geométrico;llavero-geometrico;Un detalle compacto para tus llaves;Pieza impresa en 3D con diseño geométrico.;regalos;ZEN-LLA-001;fixed;149.00;draft;false;true;100;12;true;Disponible bajo solicitud en otros colores;https://ik.imagekit.io/gtnqnatrb/ZNT-001-01.png?updatedAt=1792457028315
```

La pantalla lee el archivo localmente, valida las filas y busca productos existentes por `skuNormalized` (también consulta SKU y slug para compatibilidad con documentos antiguos). Un SKU existente actualiza ese mismo documento y conserva su ID, marcas de tiempo de creación e imagen si la celda está vacía; un SKU nuevo crea un documento con ID interno nuevo. Si un slug pertenece a otro SKU, la fila se bloquea para evitar sobrescritura. Los SKU duplicados dentro del archivo marcan todas sus filas como error. No escribe en Firestore hasta pulsar **Confirmar importación**. La escritura se separa en lotes atómicos de 400 documentos y muestra los números de fila que fallaron. Los reintentos vuelven a resolver cada SKU existente antes de escribir. Las imágenes solo se asocian como URLs y nunca se descargan ni se suben a Firebase Storage.
