> Web publicada: https://saulcolacao.github.io/huddle7-web/

# Web de Huddle7

Landing estÃ¡tica, sin dependencias, sin fuentes externas y sin analÃ­tica. Se puede
abrir en local y publicar mÃ¡s adelante en GitHub Pages o Cloudflare Pages sin
cambiar los enlaces.

## Ver en local

Desde la raÃ­z del proyecto:

```powershell
npm run website:preview
```

Abre `http://localhost:8080`. TambiÃ©n se puede usar Python:

```powershell
cd website
python -m http.server 8080
```

## Estructura

La portada sigue una estructura comercial inspirada en btodigital.es, con contenido
propio: hero centrado con luz,
mÃ©tricas, objetivos por pestaÃ±as, showcase del producto, CTA, mÃ³dulos, preguntas
frecuentes y contacto. La identidad, los textos y los recursos son propios de
Huddle7.

- `index.html`: landing principal.
- `estilos.css`: sistema visual, responsive, secciones claras/oscuras y legales.
- `producto.html`: pÃ¡gina de producto con las secciones Analizar, Preparar, Decidir y
  Local-first; recibe los enlaces de detalle de cada objetivo.
- `interacciones.js`: menÃº mÃ³vil, pestaÃ±as de objetivos, detalle al hacer clic en
  cada fila y formulario de contacto.
- `privacidad.html`, `terminos.html`, `eliminar-cuenta.html`: documentos legales.
- `favicon.svg`: icono.
- `robots.txt`, `sitemap.xml`: indexaciÃ³n.

El formulario de contacto no tiene backend: prepara un correo a
`soporte@huddle7.app` y abre el cliente de correo del visitante. Cuando haya host
y backend, se puede sustituir por un formulario real.

## Pendiente antes de publicar

- Sustituir el formulario mailto por un formulario con backend.
- AÃ±adir el enlace real de descarga o Microsoft Store.
- Revisar el titular legal y el correo de soporte.
- Publicar y comprobar las URLs legales en el dominio definitivo.
- Valorar capturas reales de la app para sustituir las maquetas visuales.

## Legal

- Las tres pÃ¡ginas legales estÃ¡n redactadas para un proyecto individual sin
  empresa.
- El titular indicado es RaÃºl AbellÃ³n Losa. Si el proyecto tiene dos titulares
  o querÃ©is otro nombre, actualizad las pÃ¡ginas antes de publicar.
- La web no usa cookies ni analÃ­tica.

