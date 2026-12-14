# Changuito para Android

App para controlar las compras del supermercado, que se instala en el teléfono. Todo se guarda en el propio teléfono y no tiene costo.

## Qué hace

- **Escanea productos** con la cámara del teléfono: lee el precio y la promo del cartel. Si la promo es por cantidad, te pregunta cuántas unidades llevás.
- **Detecta el supermercado por GPS**: usa la ubicación oficial de cada sucursal (SEPA), el mapa de OpenStreetMap y los lugares donde ya compraste.
- **Promos del día** según tus tarjetas y suscripciones. Las de Jumbo vienen cargadas; para cualquier otro súper, sacale una foto al cartel de promos o cargalas a mano.
- **Revisa el ticket** y te dice si te cobraron de más, con la foto del precio de góndola como respaldo.
- **Favoritos con escáner de código de barras en vivo.** Busca ofertas en Jumbo, Disco, Vea y Carrefour online cada día que abrís la app y te avisa con una notificación. Todas las mañanas a las 8:30 te recuerda revisarlas.
- **Consultar precio oficial**: escaneás el código de barras en la góndola y ves el precio que ese súper informó al Gobierno para esa sucursal (SEPA – Precios Claros), con sus promos, y cuánto sale en los otros súper de Salta y Tucumán.
- **Historial y estadísticas**: gasto mensual e inflación personal. Exportás todo a Excel.
- **Copia de seguridad** para no perder los datos si cambiás de teléfono.

## Paso 1: compilar la APK gratis con GitHub (una sola vez, unos 15 minutos)

1. Creá una cuenta gratuita en **github.com**.
2. Arriba a la derecha tocá **+ → New repository**. Ponele de nombre `changuito`, marcá **Public** y tocá **Create repository**.
3. Tocá **uploading an existing file**, arrastrá **todo el contenido** de la carpeta descomprimida (no la carpeta en sí) y tocá **Commit changes**.
   - Importante: tiene que subirse la carpeta oculta `.github`. Si en tu compu no la ves, activá "mostrar archivos ocultos". Si igual no se sube: en GitHub tocá **Add file → Create new file**, escribí como nombre `.github/workflows/compilar-apk.yml`, pegá el contenido de ese archivo y guardá.
4. Entrá a la pestaña **Actions**. Si te lo pide, tocá **I understand my workflows, go ahead and enable them**.
5. Elegí **Compilar APK de Changuito → Run workflow**. Tarda unos 10 minutos.
6. Cuando termine con una tilde verde, andá a la página principal del repositorio → **Releases** (columna derecha) → **Changuito.apk**.

Cada vez que cambies algo en el repositorio, GitHub compila una versión nueva sola.

7. **Activá los precios oficiales**: en **Actions**, elegí **Actualizar precios oficiales (SEPA) → Run workflow**. Tarda unos minutos y crea la rama `datos` con los precios de Salta y Tucumán. Desde ahí se actualiza solo todos los días a las 9:17.
8. Si el repositorio es **privado**, la app no puede bajar los precios: tiene que ser **público**. Los precios son datos abiertos del Gobierno, así que no hay nada privado ahí.

## Paso 2: instalarla en el teléfono

1. Desde el teléfono, abrí el link de **Releases** y descargá **Changuito.apk**.
2. Abrí el archivo. Android te va a pedir permiso para **instalar apps desconocidas** desde el navegador: permitilo.
3. Si aparece un aviso de Play Protect, tocá **Más detalles → Instalar de todas formas**. El aviso sale porque la app no está en Play Store.
4. Al abrirla, aceptá los permisos de **cámara, ubicación y notificaciones**.

Para compartirla, pasá el link de Releases: cualquiera con Android la puede instalar. Cada persona tiene sus propios datos en su teléfono.

Las versiones nuevas se instalan encima de la anterior sin perder los datos.

## Paso 3 (opcional, gratis): activar Gemini para leer mejor tickets y carteles

Sin este paso, la app lee los carteles y tickets con el lector de texto de Google que trae el teléfono: funciona sin internet, pero es menos preciso. Con Gemini, la lectura es mucho mejor.

1. Entrá a **console.firebase.google.com** con tu cuenta de Google y tocá **Crear un proyecto** (por ejemplo, "changuito"). Google Analytics no hace falta.
2. En el menú, andá a **Compilación (Build) → AI Logic → Comenzar**, elegí **Gemini Developer API** y seguí los pasos. **No hace falta tarjeta**: usá el plan gratuito (Spark).
3. En **Configuración del proyecto → General → Tus apps**, agregá una app **Web** (ícono `</>`). Copiá los datos de `firebaseConfig` (apiKey, authDomain, projectId, storageBucket, messagingSenderId y appId).
4. En GitHub, abrí `src/config.js`, tocá el lápiz para editar, pegá esos datos dentro de `firebase: { ... }` y tocá **Commit changes**.
5. GitHub compila la versión nueva. Instalala encima de la anterior.

El plan gratuito de Gemini tiene un límite de uso por día que comparten todas las personas que usen tu app; para uso personal y familiar alcanza de sobra.

## Paso 4 (opcional): actualizar las promos de Jumbo sin reinstalar

1. En tu repositorio de GitHub, editá `www/promos.json` cuando cambien las promos.
2. Abrí ese archivo en GitHub, tocá **Raw** y copiá el link.
3. Pegalo en `src/config.js`, en `promosUrl: ""`.

Desde ahí, cada vez que se abre, la app baja las promos actualizadas.

## Precios oficiales (SEPA)

- Los supermercados grandes están obligados a informar sus precios todos los días al **SEPA – Precios Claros** (Secretaría de Comercio). El Gobierno los publica como datos abiertos (datos.produccion.gob.ar, licencia CC-BY 4.0).
- La tarea automática de GitHub baja el archivo del día, se queda con las sucursales de **Salta y Tucumán** y deja un archivo chico por provincia en la rama `datos`. La app lo descarga una vez por día; en **Historial** podés elegir qué provincias bajar y actualizar a mano.
- Es el precio que el súper informó, normalmente del día anterior. Si en la góndola o en la caja es distinto, sirve para reclamar.

## Para quien programe

- `scripts/sepa.py` procesa el SEPA (`python3 scripts/sepa.py carpeta_salida`); lo corre `.github/workflows/precios-sepa.yml`.
- La app es web (`www/index.html`) dentro de Capacitor 9. La capa nativa está en `src/native.js`: base de datos local en IndexedDB, Gemini por Firebase AI Logic, ML Kit (texto y códigos de barras), cámara, GPS, notificaciones y búsqueda de ofertas en sitios VTEX.
- Para compilar localmente necesitás Node 24, Java 21 y Android Studio: `npm ci && npm run sync`, y después abrí la carpeta `android` en Android Studio.
- `android/app/changuito.keystore` (clave `changuito`) firma las versiones, para que se actualicen sin perder datos. Para publicar en Play Store, generá una clave propia y guardala fuera del repositorio.
