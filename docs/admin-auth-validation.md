# Acceso administrativo y reglas de Firestore

## Diagnóstico del repositorio

- `/admin/login` usa Firebase Authentication; el proveedor implementado ahora es Google.
- Tras autenticarse, `src/services/adminAccess.ts` usa `getDocFromServer` para leer exactamente `admins/{user.uid}`.
- La autorización exige el UID `owm7v8tpMdVV7zhMREuMgdTkr8D2` y que `admins/{uid}` exista con `role` string igual a `admin`. El UID también está restringido en las reglas Firestore. Auth por sí solo nunca otorga rol.
- `/admin` y sus descendientes (`/admin/products`, creación y edición) pasan por `AdminRootLayout`, `RequireAdmin` y el estado fail-closed de `AdminAuthContext`.
- La tienda consulta únicamente `products`; las categorías son constantes locales, no una colección Firestore. No se encontró uso de colecciones de órdenes u otros datos privados.
- El código anterior ocultaba todas las excepciones de Firestore bajo un mensaje genérico. Ahora muestra el código y mensaje original que Firebase entrega en el panel de acceso.

Las reglas que venían en el repositorio ya permitían la lectura propia de `admins/{uid}`, lecturas públicas de productos publicados y escrituras de productos para administradores. Se ajustaron para no declarar una regla de `categories` que la tienda no necesita. El usuario reportó que las reglas actualmente desplegadas son `deny all`; no se pudo consultar el estado remoto directamente desde el código local.

## Reglas aplicadas

- `admins/{uid}`: solo el UID autorizado puede hacer `get` de su documento; no se permite list/create/update/delete desde el cliente.
- `products/{productId}`: lectura pública de documentos publicados; lectura administrativa y escrituras exclusivas para `admins/{uid}` autorizado. La validación exige el esquema usado por `src/services/products.ts`.
- Cualquier otra colección, incluidos datos futuros privados, queda denegada por la regla final.
- La consulta de catálogo debe filtrar por `status == "published"`; los borradores y ocultos no pueden aparecer en una consulta pública.

La autorización usa una allowlist de un solo UID y el documento `admins/{uid}` como verificación adicional. Para habilitar al usuario indicado, crea en Firebase Console el documento `admins/owm7v8tpMdVV7zhMREuMgdTkr8D2` con un único campo `role` de tipo **string** y valor `admin`. El UID se toma de Firebase Authentication, no del correo. Otros documentos administrativos no conceden acceso. No se han creado documentos ni modificado datos de Firebase desde esta sesión.

Para reparar las reglas activas, despliega el archivo tras verificar el proyecto seleccionado:

```bash
firebase deploy --only firestore:rules --project zent-3d-print
```

El despliegue de índices de catálogo es independiente y está en `firestore.indexes.json`.

## Habilitar Google y autorizar una cuenta

1. En Firebase Console → Authentication → Sign-in method, habilita Google. Añade el dominio usado por el sitio a Authorized domains (incluye `localhost` para desarrollo si no aparece).
2. Abre `/admin/login` y pulsa **Continuar con Google** con la identidad del UID permitido. Una identidad nueva puede ser creada en Authentication, pero no podrá acceder salvo que sea ese UID.
3. Verifica que el correo Google corresponde al propietario autorizado y que su UID sea exactamente `owm7v8tpMdVV7zhMREuMgdTkr8D2`. En Firestore Console → Firestore Database → `admins`, crea el documento con ese ID y el campo `role` (string) = `admin`.
4. Vuelve a `/admin/login` o reintenta el acceso. Para verificar el rechazo, inicia sesión con otra cuenta Google y confirma que no puede abrir `/admin`.

## Migrar la identidad previa de correo y contraseña

No se borra la cuenta existente ni se deshabilita su proveedor. Si el correo Google coincide con la identidad anterior, utiliza **Vincular Google a mi cuenta existente** en `/admin/login`: el flujo vuelve a autenticar esa cuenta y llama a `linkWithPopup`. Vincular conserva el UID, por lo que también conserva el documento `admins/{UID}`. Confirma después que en Authentication la misma identidad tiene ambos proveedores y que Google puede iniciar sesión.

Si Firebase informa que esa credencial Google ya pertenece a otro UID (`auth/credential-already-in-use`), la aplicación no fusiona ni elimina cuentas. Detén la migración y revisa ambos UID y el permiso en Firebase Console antes de cualquier cambio manual.

## Pruebas

Se añadió configuración local de Firebase Emulator Suite y `npm run test:firestore-rules`, que ejecuta 21 comprobaciones de lectura y escritura con usuarios de prueba. La ejecución de esta sesión no llegó a iniciar los emuladores: Firebase CLI falló al intentar obtener su configuración remota (“Unable to fetch the CLI MOTD and remote config”) bajo las restricciones de red. Por tanto, el script solo pasó el chequeo de sintaxis; las 21 comprobaciones aún no están verificadas. Como el UID real de propietario no se puede emular con esas cuentas temporales, la aceptación de la cuenta propietaria debe comprobarse en el proyecto real tras crear el documento `admins/{UID}`.

Las comprobaciones con el proyecto y cuentas reales también quedan pendientes:

- [ ] Google autorizado: inicia sesión y abre `/admin`.
- [ ] Google no autorizado: Auth puede iniciar sesión, pero la app rechaza su UID sin documento `admins/{uid}`.
- [ ] Cancelar la ventana Google: no concede acceso y muestra un mensaje reintentable.
- [ ] Visitante: las operaciones create/update/delete de `products` son denegadas.
- [ ] Usuario autenticado sin `role: "admin"`: las escrituras de productos siguen denegadas.
- [ ] Cliente: create/update/delete/list sobre `admins` son denegados; solo `get` del propio UID puede verificarse.
- [ ] Consulta pública con `status == "published"`: devuelve productos publicados.
- [ ] Consulta pública que incluya borradores u omita el filtro de estado: Firestore la deniega o no expone borradores.
- [ ] Vinculación de identidad existente: Google y contraseña conservan el mismo UID; no se elimina ningún proveedor.

La compilación no prueba autenticación ni reglas remotas. No se marcaron las pruebas del emulador o manuales como ejecutadas. La sesión de Firebase CLI del entorno tampoco está autenticada, así que no se desplegaron cambios al proyecto remoto.
