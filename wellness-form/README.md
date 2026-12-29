# Formulario público de Wellness · Huddle7

Página estática y autocontenida (`form.html`) que responde cada jugadora desde
el móvil cuando recibe su enlace personal por WhatsApp. No tiene build, ni
dependencias externas, ni recursos de terceros: todo el HTML, CSS y JavaScript
va inline.

- URL publicada: <https://raulabellon.github.io/wellness-huddle7/form.html>
- Vista de prueba sin red ni datos reales:
  <https://raulabellon.github.io/wellness-huddle7/form.html?demo=1>
- Documentación completa de Supabase, RPCs, contrato de datos, seguridad y
  pruebas: [`docs/WELLNESS-CLOUD.md`](../../docs/WELLNESS-CLOUD.md).

## Archivos

```text
website/wellness-form/
  form.html    Página pública (única que se despliega)
  README.md    Este archivo
```

El repositorio público de despliegue es
[`RaulAbellon/wellness-huddle7`](https://github.com/RaulAbellon/wellness-huddle7)
(rama `main`, GitHub Pages en la raíz). Su `index.html` es el panel antiguo de
wellness y **no se toca**.

## Enlace que genera Huddle7

```text
https://raulabellon.github.io/wellness-huddle7/form.html?token=<token>#cfg=<base64url(JSON {"url":SUPABASE_URL,"key":SUPABASE_PUBLISHABLE_KEY})>
```

- `token`: token personal de la jugadora para esa toma (48 caracteres hex; se
  genera en Huddle7 con `wellnessToken()`).
- `cfg`: URL del proyecto Supabase y clave **publicable** (anon/publishable),
  codificadas en base64url. Va en el fragmento `#`, que el navegador no envía a
  GitHub Pages. La página la lee con JavaScript.
- Fallback: la página también acepta
  `window.HUDDLE7_WELLNESS_CONFIG = { url, key }`.
- `?demo=1`: carga un formulario de ejemplo local, sin red y sin configuración.
  El envío es simulado y muestra el éxito en la propia página.

La construcción del enlace está en `src/data/wellness.ts` (`wellnessFormLink`).
La URL base se puede cambiar con `VITE_WELLNESS_PUBLIC_URL`; por defecto es
`https://raulabellon.github.io/wellness-huddle7/form.html`.

> La clave del `cfg` debe ser la publicable (`sb_publishable_...` o la `anon`
> clásica). **Nunca** se usa `service_role` ni una clave secreta en la web.
> La clave publicable es pública por diseño; la seguridad real está en RLS y en
> las RPC `security definer`.

## Despliegue (copiar `form.html` a la raíz de `wellness-huddle7`)

Requisito previo: la migración `supabase/migrations/20261229_wellness.sql` debe
estar ejecutada en el proyecto Supabase (ver `docs/WELLNESS-CLOUD.md`). La
página no necesita ninguna otra configuración: la URL y la clave viajan en el
enlace.

Desde la raíz de Huddle7, con el repo público clonado al lado (por ejemplo en
`..\wellness-huddle7`):

```powershell
# 1) Copiar la página a la raíz del repo público (NO tocar index.html).
Copy-Item .\website\wellness-form\form.html ..\wellness-huddle7\form.html -Force

# 2) Revisar que solo cambia/añade form.html.
cd ..\wellness-huddle7
git status --short
git diff --stat

# 3) Commit y push a main (GitHub Pages publica desde main en la raíz).
git add form.html
git commit -m "feat: formulario publico de wellness (form.html)"
git push origin main
```

También se puede hacer desde GitHub: **Add file → Upload files** en la raíz del
repositorio, subir `form.html` y confirmar en `main`. No hace falta tocar
`.nojekyll`, `index.html` ni `robots.txt`.

### Verificar el despliegue

GitHub Pages suele tardar entre unos segundos y un par de minutos. Esperar y
comprobar:

```powershell
# La demo debe responder 200 y contener la página nueva.
Invoke-WebRequest "https://raulabellon.github.io/wellness-huddle7/form.html?demo=1" -UseBasicParsing |
  Select-Object StatusCode, @{n='Bytes';e={$_.RawContentLength}}

# El panel antiguo debe seguir respondiendo 200.
Invoke-WebRequest "https://raulabellon.github.io/wellness-huddle7/" -UseBasicParsing |
  Select-Object StatusCode
```

Comprobaciones manuales:

1. Abrir `https://raulabellon.github.io/wellness-huddle7/form.html?demo=1` en el
   móvil o en una ventana estrecha: debe verse el formulario de ejemplo, el
   aviso de modo demostración y la nota «Solo lo ve el cuerpo técnico».
2. Rellenar y enviar: debe mostrar «Respuesta enviada» y permitir
   «Actualizar mi respuesta».
3. Abrir `form.html` sin `#cfg` ni `window.HUDDLE7_WELLNESS_CONFIG`: debe mostrar
   «Este enlace no está activado...».
4. Abrir el panel antiguo (`.../wellness-huddle7/`) y comprobar que sigue igual.

> GitHub Pages puede cachear la página unos minutos. Si tras el push aún se ve
> la versión anterior, esperar y recargar con `Ctrl+F5` (o probar con un
> parámetro nuevo, por ejemplo `form.html?demo=1&v=2`).

## Probar en local

La demo funciona abriendo el archivo directamente o con cualquier servidor
estático:

```powershell
# Opción A: abrir el archivo (la demo no hace peticiones de red).
Start-Process .\website\wellness-form\form.html

# Opción B: servidor estático local.
npx --yes serve website/wellness-form -l 4173
# → http://localhost:4173/form.html?demo=1
```

Para probar un enlace real con Supabase en local hace falta servir la página por
HTTP(S) y que Supabase acepte el origen (CORS). En local se puede usar:

```text
http://localhost:4173/form.html?token=<token>#cfg=<base64url({"url":"https://TU-PROYECTO.supabase.co","key":"sb_publishable_TU_CLAVE"})>
```

Para generar el `cfg` en PowerShell sin escribir la clave en el historial:

```powershell
$cfg = @{ url = 'https://TU-PROYECTO.supabase.co'; key = 'sb_publishable_TU_CLAVE' } | ConvertTo-Json -Compress
$b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($cfg)).TrimEnd('=').Replace('+','-').Replace('/','_')
"#cfg=$b64"
```

No guardes claves reales en el repositorio, en capturas ni en la documentación.
Para pruebas reales, usa preferiblemente un proyecto Supabase de desarrollo.

## Qué hace la página

- Lee el token de la URL y la configuración de `#cfg` (o del fallback
  `window.HUDDLE7_WELLNESS_CONFIG`).
- Llama a Supabase por `fetch`:
  - `POST ${url}/rest/v1/rpc/get_wellness_public_form` con `{ "p_token": token }`.
  - `POST ${url}/rest/v1/rpc/submit_wellness_response` con
    `{ "p_token": token, "p_answers": { ... } }`.
  - Cabeceras: `apikey`, `Authorization: Bearer <clave publicable>`,
    `Content-Type: application/json`.
- Pinta el formulario del equipo: escalas (botones para rangos de hasta 10
  valores; slider para rangos mayores), Sí/No, selección, número, texto y texto
  largo; preguntas condicionales (`showWhen`, por ejemplo la nota de molestia
  cuando se marca «Sí»); ayuda; obligatorias; nota de privacidad; carga; errores
  y éxito.
- Si ya había respondido y la toma sigue abierta, precarga sus respuestas y
  permite corregirlas («Actualizar mi respuesta»).
- Si la toma está cerrada y ya había respondido, muestra un resumen en solo
  lectura.
- Gestiona enlace inválido/caducado, formulario desactivado, toma cerrada,
  fallos de red y errores del servidor con mensajes en español y, cuando tiene
  sentido, botón de reintentar.
- Sin emojis, sin analítica, sin cookies, sin `localStorage`, sin recursos
  externos. `noindex` y `referrer: no-referrer` para no filtrar el token.
- Accesible en móvil desde 320 px: etiquetas asociadas, grupos de radios
  nativos, foco visible, resumen de errores, foco en el primer campo inválido y
  objetivos táctiles de al menos 44 px.

El detalle de estados, reglas de validación, contrato de las RPC y límites está
en [`docs/WELLNESS-CLOUD.md`](../../docs/WELLNESS-CLOUD.md).

## Seguridad y privacidad

- La página no contiene claves: la clave publicable llega en el `cfg` del
  enlace o en `window.HUDDLE7_WELLNESS_CONFIG`.
- No se usa `service_role` en ningún punto de la web.
- El token solo se envía a Supabase dentro del cuerpo de las RPC; no se incluye
  en la URL de las peticiones ni se pinta en el DOM. El `cfg` va en el fragmento
  `#`, que no llega al servidor de GitHub Pages.
- La página no carga fuentes, scripts, imágenes ni analítica de terceros.
- Los datos de salud solo los lee el cuerpo técnico (`owner`, `admin`, `coach`)
  mediante RLS. `anon` solo puede ejecutar las dos RPC públicas.
- No compartir enlaces personales en grupos ni capturas con tokens.

## Estado verificado

- `form.html` publicado en `wellness-huddle7` (rama `main`, commit
  `6869291`, 29/12/2026; primer alta en `911b333`).
- `https://raulabellon.github.io/wellness-huddle7/form.html?demo=1` responde 200
  y carga el formulario; `https://raulabellon.github.io/wellness-huddle7/`
  (panel antiguo) sigue respondiendo 200.
- Probado en Chrome headless con emulación móvil (390 px y 320 px), con demo
  local y con un mock de las RPC; ver `docs/WELLNESS-CLOUD.md` para el detalle
  de pruebas y limitaciones (falta la prueba contra un proyecto Supabase real).
