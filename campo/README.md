# Huddle7 Campo

PWA móvil de Huddle7 para llevar el entrenamiento a la pista.

## Qué incluye

- Acceso con la misma cuenta de Huddle7 (Supabase Auth) o demo sin cuenta.
- Club, equipos, jugadoras y sesiones desde Supabase, con permisos RLS.
- Inicio con próximo entrenamiento, semana y sesiones de hoy.
- Detalle de sesión con plan, ejercicios, material y pizarras adjuntas.
- Asistencia editable por entrenadores, administradores y propietarios.
  - Guarda solo los cambios mediante la RPC `apply_session_changes`.
- Caché local de los últimos datos del club y arranque offline.
- Cola local de asistencia offline; se sincroniza al recuperar la red y se limpia al cerrar sesión.
- Búsqueda instantánea de sesiones por título, equipo o lugar.
- Acceso directo a Pasar lista desde el próximo entrenamiento y acciones masivas de asistencia.
- Instalación como app (manifest, service worker e iconos).
- Sin fuentes externas, sin analítica y con CSP estricta.

## Archivos

- `index.html`: shell de la PWA.
- `campo.css`: sistema visual móvil.
- `campo.js`: auth, datos, vistas, asistencia y offline.
- `manifest.webmanifest`: manifest e iconos.
- `sw.js`: service worker.
- `supabase.js`: copia del bundle de Supabase Auth/PostgREST (clave publicable).
- `assets/ejercicio.svg`: pizarra de ejemplo de la demo.

`supabase.js` se genera a partir de `cuenta-supabase.js`. Al ejecutar
`npm run website:account` se actualizan los dos.

## Probar en local

```powershell
npm run website:preview
# Abre http://localhost:8080/campo/
```

La demo está disponible en `campo/?demo=1`.

## Publicar

El contenido de `website/` se publica en `https://saulcolacao.github.io/huddle7-web/`.
La PWA queda en `/huddle7-web/campo/`. Requiere HTTPS para instalar y usar el service worker.
