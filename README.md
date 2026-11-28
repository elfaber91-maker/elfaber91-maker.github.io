# Calendario Escolar: app instalable y gratuita

Es una app que se instala desde el navegador, sin pasar por las tiendas. El docente publica exámenes, tareas y proyectos, y alumnos y padres reciben avisos en su celular:

- un aviso cuando se publica o cambia una actividad de su curso (llega en unos 10 minutos);
- un recordatorio la tarde anterior (por defecto a las 18:00).

Funciona en Android (Chrome) y en iPhone (iOS 16.4 o posterior, una vez añadida a la pantalla de inicio).

**Todo es gratis y no pide tarjeta:**

| Servicio | Para qué | Plan |
|---|---|---|
| GitHub Pages | Aloja la app y le da su enlace | Gratis (repositorio público) |
| GitHub Actions | Envía los avisos cada 10 minutos | Gratis e ilimitado en repositorios públicos |
| Firebase (plan Spark) | Guarda las actividades, el acceso del docente y los teléfonos suscritos | Gratis, sin tarjeta |

Que el repositorio sea público no expone nada privado. Los datos de `firebase-config.js` son públicos por diseño, y la clave secreta queda guardada en los «Secrets» de GitHub, que nadie puede ver.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `public/` | La app que ven docentes, alumnos y padres |
| `public/firebase-config.js` | Datos de su proyecto de Firebase (lo único que hay que rellenar) |
| `scripts/avisos.js` | Envía los avisos push |
| `.github/workflows/avisos.yml` | Ejecuta `avisos.js` cada 10 minutos |
| `.github/workflows/publicar.yml` | Publica la app en GitHub Pages cada vez que cambia algo en `public/` |
| `firestore.rules` | Seguridad: todos ven el calendario, solo los docentes pueden cambiarlo y solo quien tenga el código puede registrarse como docente |

## Probarla ya (modo demostración)

Mientras `firebase-config.js` diga `PEGAR_AQUI`, la app funciona en modo demostración: guarda todo en el propio teléfono y no avisa a nadie más.

## Ponerla en marcha (sin línea de comandos)

### A. Firebase (unos 10 minutos)
1. Entre en https://console.firebase.google.com con su cuenta de Google y pulse «Crear proyecto». Si le ofrece Google Analytics, puede desactivarlo. El proyecto queda en el plan gratuito Spark.
2. **App web:** en ⚙ «Configuración del proyecto» > «Tus apps», pulse `</>` y registre la app. Copie los valores de `firebaseConfig` en `public/firebase-config.js`.
3. **Clave de avisos:** en ⚙ > «Cloud Messaging» > «Certificados push web», pulse «Generar par de claves». Copie la clave en `FIREBASE_VAPID_KEY`.
4. **Base de datos:** en «Firestore Database» > «Crear base de datos», elija el modo producción y la ubicación más cercana. Después, en la pestaña «Reglas», borre lo que haya, pegue el contenido de `firestore.rules` y pulse «Publicar».
5. **Acceso de docentes:** en «Authentication» > «Comenzar» > «Método de acceso», active «Correo electrónico/contraseña». No hace falta crear usuarios: cada docente se registra solo desde la app.
6. **Usted es el primer docente.** Cuando la app esté publicada (parte B), pulse «Soy docente» > «Registrarme» e invente un **código de docentes** (por ejemplo, `COLEGIO-2026`). Quedará como administrador. Comparta ese código solo con sus colegas: con él podrán registrarse, y sin él nadie más puede hacerlo. Desde «Docentes y código de registro» puede cambiar el código o quitar a un docente.
7. **Clave secreta para los avisos:** en ⚙ > «Cuentas de servicio», pulse «Generar nueva clave privada». Se descarga un archivo `.json`. Guárdelo y no lo comparta con nadie.

### B. GitHub (unos 10 minutos)
1. Cree una cuenta gratuita en https://github.com.
2. Pulse «New repository», márquelo **Public** y créelo. Si piensa publicar en Google Play, nómbrelo exactamente `SU-USUARIO.github.io` (con su usuario de GitHub). Si no, puede llamarlo `calendario`.
3. Pulse «uploading an existing file» y arrastre el **contenido** de esta carpeta. Si la carpeta `.github` no aparece (está oculta en algunos equipos), créela a mano: pulse «Add file» > «Create new file», escriba `.github/workflows/avisos.yml` como nombre, pegue el contenido y guarde. Haga lo mismo con `publicar.yml`.
4. **Secreto:** en «Settings» > «Secrets and variables» > «Actions», pulse «New repository secret». Nómbrelo `FIREBASE_SERVICE_ACCOUNT` y pegue todo el contenido del archivo `.json` del paso A7.
5. **Publicar la app:** en «Settings» > «Pages», en «Source», elija «GitHub Actions». Luego, en la pestaña «Actions», abra «Publicar la app» y pulse «Run workflow».
6. Cuando termine, la app quedará en `https://SU-USUARIO.github.io/` (o en `https://SU-USUARIO.github.io/calendario/` si usó ese nombre). Ese es el enlace que se comparte.
7. **Zona horaria:** en `.github/workflows/avisos.yml`, cambie `America/Bogota` por la de su país si es otra (por ejemplo, `America/Mexico_City`, `America/Lima` o `Europe/Madrid`).

## Cómo la instala cada persona
- **Android:** abrir el enlace en Chrome y pulsar «Instalar app». Después, «Activar avisos».
- **iPhone:** abrir el enlace en Safari, pulsar Compartir y luego «Añadir a pantalla de inicio». Abrir la app desde el icono y pulsar «Activar avisos».
- **Docente:** pulsar «Soy docente» > «Registrarme», escribir su nombre, correo, una contraseña y el código de docentes. Las siguientes veces basta con «Entrar».

## Mantenimiento
- **Cambiar la app:** edite los archivos en GitHub y suba `APP_VERSION` en `firebase-config.js` (de `v1` a `v2`). La app se vuelve a publicar sola y los teléfonos se actualizan al abrirla.
- **Si los avisos dejan de llegar:** GitHub pausa las tareas programadas cuando un repositorio pasa 60 días sin cambios y avisa por correo. Para reactivarla, entre en «Actions» > «Enviar avisos» y pulse «Enable workflow».
- **Probar los avisos a mano:** en «Actions» > «Enviar avisos», pulse «Run workflow».

## Límites del plan gratuito
Firebase Spark permite 50 000 lecturas y 20 000 escrituras al día, y el envío de avisos no tiene límite. Alcanza de sobra para un colegio entero.

## Publicar en las tiendas (opcional)

En iPhone no hace falta la App Store: la app ya se instala desde Safari con «Añadir a pantalla de inicio». Las tiendas son opcionales y tienen costo.

### Google Play (25 USD, un solo pago)
1. **Use un enlace en la raíz del dominio.** Google exige el archivo `.well-known/assetlinks.json` en la raíz, por ejemplo `https://SU-USUARIO.github.io/.well-known/assetlinks.json`. Por eso, en GitHub el repositorio debe llamarse exactamente `SU-USUARIO.github.io`, no `calendario`. Así la app queda en `https://SU-USUARIO.github.io/`.
2. **Empaquete la app:** entre en https://www.pwabuilder.com, pegue el enlace de su app y pulse «Package for stores» > «Android» > «Generate Package». Se descarga un zip con el archivo `.aab` (la app para Play Store), un archivo `signing.keystore` y un `assetlinks.json`. **Guarde el `signing.keystore` y sus contraseñas en un lugar seguro:** sin ellos no podrá actualizar la app nunca más.
3. **Vincule la app con su sitio:** abra el `assetlinks.json` que generó PWABuilder, copie su contenido en `public/.well-known/assetlinks.json` (reemplazando el que trae el ejemplo) y súbalo a GitHub. Si falta este paso, la app se abrirá con la barra de direcciones del navegador arriba.
4. **Cuenta de desarrollador:** regístrese en https://play.google.com/console y pague los 25 USD. Google pide verificar su identidad con un documento.
5. **Cree la app en la consola:** nombre «Calendario Escolar», categoría Educación, gratuita. Suba el `.aab`, el icono (`public/icons/icon-512.png`), la captura (`public/icons/captura-movil.png`) y una política de privacidad (puede ser una página sencilla que diga qué datos guarda la app: correo de los docentes y preferencias de aviso).
6. **Prueba cerrada obligatoria:** las cuentas personales nuevas deben probar la app con al menos 12 personas durante 14 días antes de publicarla para todos. Invite a colegas y familias como probadores desde «Pruebas cerradas».
7. Cuando terminen los 14 días, solicite el acceso a producción. La revisión de Google suele tardar unos días.

### App Store de Apple (99 USD al año)
- Necesita una cuenta de Apple Developer (99 USD al año) y una **Mac** con Xcode para compilar y enviar la app.
- PWABuilder también genera el proyecto para iOS («Package for stores» > «iOS»), pero Apple suele rechazar las apps que solo muestran un sitio web (norma 4.2). Habría que añadirle funciones propias del iPhone.
- Recomendación: no publicar en la App Store por ahora. En iPhone, la instalación desde Safari funciona igual, incluidos los avisos.
