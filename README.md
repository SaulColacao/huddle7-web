> Web publicada: https://saulcolacao.github.io/huddle7-web/

# Web de Huddle7

Landing estática, sin fuentes externas y sin analítica. El acceso a la cuenta web usa
Supabase Auth mediante un bundle local. Se puede abrir en local y publicar en
GitHub Pages o Cloudflare Pages sin cambiar los enlaces.

## Ver en local

Desde la raíz del proyecto:

```powershell
npm run website:preview
```

Abre `http://localhost:8080`. También se puede usar Python:

```powershell
cd website
python -m http.server 8080
```

## Estructura

La portada sigue una estructura comercial inspirada en btodigital.es, con contenido
propio: hero centrado con luz,
métricas, objetivos por pestañas, showcase del producto, CTA, módulos, preguntas
frecuentes y contacto. La identidad, los textos y los recursos son propios de
Huddle7.

- `index.html`: landing principal.
- `estilos.css`: sistema visual, responsive, secciones claras/oscuras y legales.
- `producto.html`: página de producto con las secciones Analizar, Preparar, Decidir y
  Local-first; recibe los enlaces de detalle de cada objetivo.
- `demo.html`: capturas reales de la app con datos de demostración; las imágenes
  están en `assets/demo/`.
- `seguridad.html`: controles, permisos y límites de la beta.
- `novedades.html`: estado del producto, siguiente bloque y cosas en exploración.
- `entrar.html`: cuenta web real. Permite crear cuenta, iniciar sesión, recuperar
  la contraseña, cerrar sesión, editar nombre/club y cambiar la contraseña. El botón
  de la cabecera lleva aquí.
- `interacciones.js`: menú móvil, pestañas de objetivos, detalle al hacer clic en
  cada fila y formulario de contacto.
- `cuenta.js`: lógica de la cuenta web (auth, perfil y contraseña).
- `cuenta-supabase.js`: bundle local de Supabase Auth generado por
  `npm run website:account` a partir de `.env.local`. Solo usa la clave publicable;
  nunca la service role.
- `privacidad.html`, `terminos.html`, `eliminar-cuenta.html`: documentos legales.
- `assets/demo/`: capturas reales de panel, club, temporada y xG.
- `favicon.svg`: icono.
- `robots.txt`, `sitemap.xml`: indexación.

El formulario de contacto no tiene backend: prepara un correo a
`soporte@huddle7.app` y abre el cliente de correo del visitante. Cuando haya host
y backend, se puede sustituir por un formulario real.

## Cuenta web

La cuenta web está conectada al mismo Supabase que la aplicación. Para regenerar el
bundle local después de cambiar `.env.local`:

```powershell
npm run website:account
```

En Supabase Dashboard, añade a **Authentication > URL Configuration > Redirect URLs**
las URLs desde las que se abra la cuenta web, por ejemplo:

```text
http://localhost:8080/entrar.html
https://saulcolacao.github.io/huddle7-web/entrar.html
https://huddle7.app/entrar.html
```

La confirmación de email y la recuperación de contraseña dependen de la
configuración de Supabase Auth y del correo (SMTP) del proyecto. Si se activa la
confirmación, la web muestra el aviso correspondiente. En este proyecto la
autenticación tiene `mailer_autoconfirm` activado, por lo que el alta entra
directamente; antes de abrir el registro al público conviene valorar activar la
confirmación de email y CAPTCHA. La autenticación de la web no guarda la contraseña
en el sitio: la gestiona Supabase Auth.

## Descarga

- Página: `descargar.html`.
- Release 0.16.0: https://github.com/SaulColacao/huddle7-web/releases/tag/v0.16.0
- Instalador y portable para Windows 10/11 x64; build beta sin firmar.
- Incluye el buscador global Ctrl/Cmd + K del escritorio.
- Los enlaces descargan directamente los assets de la release pública.

- Página 404 propia (`404.html`).
- Canal de seguridad RFC 9116 en `.well-known/security.txt`.

## Dominio y SEO

La URL pública actual es `https://saulcolacao.github.io/huddle7-web/`. `sitemap.xml`, `robots.txt`, `canonical`, `og:image` y el QR de Campo (`assets/qr-campo.png`) usan esa URL porque `huddle7.app` aún no resuelve en DNS. Cuando se conecte el dominio propio, actualizar esos valores y el archivo `website/CNAME` si se usa GitHub Pages con dominio personalizado.

- Campo permite trabajar sin red y guardar la asistencia en una cola local que se sincroniza al volver la conexión.

## Huddle7 Campo

`campo/` es una PWA móvil de campo con acceso mediante Supabase Auth, demo sin cuenta y caché offline.

- `campo/index.html`, `campo/campo.css`, `campo/campo.js`.
- `campo/manifest.webmanifest`, `campo/sw.js` y `campo/icons/`.
- `campo/supabase.js`: copia del bundle de Supabase; se regenera con `npm run website:account`.
- En local: `http://localhost:8080/campo/`; demo en `campo/?demo=1`.
- En GitHub Pages: `https://saulcolacao.github.io/huddle7-web/campo/`.

## Pendiente antes de publicar

- Sustituir el formulario de contacto mailto por un formulario con backend.
- Añadir el enlace real de descarga o Microsoft Store.
- Revisar el titular legal y el correo de soporte.
- Publicar y comprobar las URLs legales en el dominio definitivo.
- Valorar capturas reales de la app para sustituir las maquetas visuales.
- Configurar las Redirect URLs de Supabase para el dominio definitivo.
- Valorar CAPTCHA y límites de registro antes de abrir la beta al público.

## Legal

- Las tres páginas legales están redactadas para un proyecto individual sin
  empresa.
- El titular indicado es Raúl Abellón Losa. Si el proyecto tiene dos titulares
  o queréis otro nombre, actualizad las páginas antes de publicar.
- La web no usa cookies ni analítica.
