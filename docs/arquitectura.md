# Arquitectura

Cliente-servidor, organizada en **4 capas**. `shared/types.ts` es el contrato
común entre todas.

| Capa | Dónde corre | Archivos | Estado |
|---|---|---|---|
| 1. Presentación | Navegador | `extension/` | Ya existe, sin cambios |
| | | `portal-web/` (dashboard) | Existe: pantallas y navegación (sin datos todavía) |
| 2. Transporte | Servidor | `server/src/transporte/websocket/websocket.ts` | Ya existe |
| | | `server/src/transporte/http/`: `http.ts` (reparte rutas), `api/` (una API por recurso) y `portal-archivos.ts` (archivos de `portal-web/`) | Existe, con inicio de sesión (`api/sesion.ts`) |
| 3. Lógica | Servidor | `server/src/logica/room-manager.ts` | Ya existe; llama a la bitácora |
| 4. Datos | Servidor | `server/src/datos/` + SQLite en `data/` | Ya existe (agentes, contactos, sesiones, bitácora) |

```
 Navegador                     Servidor (Node)
┌──────────────┐  WebSocket  ┌──────────────┐   ┌──────────────────┐   ┌─────────────┐
│ extension/   │◄───────────►│ websocket/   │──►│                  │   │ datos/      │
│ (service     │             ├──────────────┤   │ room-manager.ts  │──►│ repos + SQL │──► data/*.db
│  worker)     │             │ http/        │──►│                  │   │             │
├──────────────┤    HTTP     │ (router,     │   └──────────────────┘   └─────────────┘
│ portal-web/  │◄───────────►│  auth)       │
│ (api.js)     │             └──────────────┘
└──────────────┘
  1. Presentación             2. Transporte       3. Lógica             4. Datos
```

## Carpetas del servidor

Cada capa del servidor tiene su carpeta, así la arquitectura se ve al abrir
el proyecto:

```
server/src/
  server.ts            # Arranque: crea las piezas y las une (sin lógica)
  transporte/
    websocket/         # Canal de la EXTENSIÓN (WebSocket)
      websocket.ts
    http/              # Canal del PORTAL (HTTP/JSON)
      http.ts          #   solo decide a qué archivo va cada URL
      portal-archivos.ts # entrega los HTML/CSS/JS de portal-web/
      api/             #   APIs: un archivo por recurso
        comun.ts       #     responder() y leerJson()
        extension.ts   #     GET /api/agentes (lista del popup de la extensión)
        agentes.ts     #     CRUD de agentes (/api/portal/agentes)
        avisos.ts      #     ayuda y duplicidades (/api/portal/avisos/...)
        historial.ts   #     sesiones y bitácora (/api/portal/historial/...)
        contactos.ts   #     lista y editar nombre (/api/portal/contactos)
        reportes.ts    #     tarjetas y gráficas (/api/portal/reportes)
        respaldo.ts    #     exportar JSON y la base (/api/portal/respaldo...)
        sesion.ts      #     entrar y salir del portal (/api/portal/sesion)
  logica/
    room-manager.ts    # Presencia, estados, duplicidad, heartbeat
    autenticacion.ts   # Contraseñas (scrypt) y sesiones del portal
  datos/               # SQLite (sql.js): conexión, esquema, agentes, contactos, bitácora
  herramientas/
    agentes.ts         # npm run agentes: alta/baja mientras no hay dashboard
    usuarios.ts        # npm run usuarios: usuarios del portal (login)
```

Los dos canales corren en el mismo programa y el mismo puerto (3001) porque
comparten la base (sql.js la tiene cargada en memoria) y la presencia en vivo
(`RoomManager`); cada uno tiene su carpeta y no se llaman entre sí.

La extensión no se reorganiza: toda ella es la capa de presentación y su
estructura (`content/`, `background/`, `popup/`, `options/`) la marca Chrome.

## Reglas

1. Cada capa solo habla con la de al lado.
2. La presentación nunca toca la lógica ni la base.
3. Solo `datos/` tiene SQL.
4. En la extensión, solo el service worker habla con el servidor; en el
   dashboard, solo `api.js`.

## Contenido previsto de cada carpeta nueva

Estas carpetas se crean cuando empiece su paso del plan; hoy no existen.

- `server/src/datos/`
  - `database.ts` — abre SQLite y crea las tablas.
  - `sessions-repo.ts` — sesiones de trabajo (conexión → desconexión).
  - `events-repo.ts` — bitácora de cambios de estado, ayuda y duplicidad.
  - `contacts-repo.ts` — contactos atendidos y duración de cada atención.
  - `agent-status-repo.ts` — último estado de cada agente (para reinicios).
- `server/src/transporte/http/api/`
  - Cada API nueva es un archivo aquí más su `if` en `http/http.ts`.
  - `sesion.ts` — login del portal. `http.ts` revisa la cookie de sesión antes
    de cada página y API del portal (la extensión no usa sesión).
- `portal-web/` — el dashboard (ya existe: una página HTML por pestaña, sin JavaScript todavía)
  - `login.html` — inicio de sesión ("/" del servidor).
  - `en-vivo.html`, `historial.html`, `reportes.html`, `respaldo.html`.
  - `css/comun.css` — lo que comparten todas (colores, barra, pestañas, tablas).
  - `css/<página>.css` — un archivo por página con sus estilos propios
    (`login.css`, `en-vivo.css`, ...). Cada HTML carga `comun.css` y el suyo.
  - `js/<página>.js` — solo la pantalla de cada página (tablas, ventanas, botones).
  - `js/consumo/` — consumo de la API, un archivo por recurso (igual que
    `server/src/transporte/http/api/`):
    - `comun.js` — `pedir()`, el único lugar con `fetch` (si la sesión venció, manda al login).
    - `sesion.js` — `iniciarSesion()`, `quienSoy()`, `cerrarSesion()`.
    - `agentes.js` — `listarAgentes()`, `agregarAgente()`, `editarAgente()`,
      `eliminarAgente()`, `reactivarAgente()`.
    - `avisos.js` — `listarAyuda()`, `listarDuplicidades(desde)`.
    - `historial.js` — `listarSesiones(filtros, pagina)`, `listarEventos(filtros, pagina)`.
    - `contactos.js` — `listarContactos()`, `editarContacto(id, nombre, numero)`.
    - `reportes.js` — `obtenerReportes(filtros)`.
    - `respaldo.js` — `obtenerEstado()` y las direcciones de descarga.
  - `js/login.js` — formulario de login; `js/sesion.js` — nombre del usuario y "Salir" en cada página.
  - `js/lib/chart.umd.min.js` — Chart.js 4 (copia local, funciona sin internet).
- `data/` — archivo SQLite (no se versiona).

## Orden de trabajo

1. Probar la rama `fix/estados-y-simplificacion` con WhatsApp real y
   fusionarla a `main`.
2. Capa de datos: implementar `datos/` (`database.ts` y los repos).
3. Conectar la lógica: agregar en `RoomManager` las llamadas a `datos/`
   (sesiones, eventos, contactos, agent_status).
4. Transporte HTTP: implementar `transporte/http/` con el login y las rutas del dashboard.
5. Presentación: el dashboard (En vivo, Historial, Reportes, Respaldo).
6. Pruebas de integración (iteración 4).

Con esto no se reescribe nada de lo que ya funciona: solo se agregan capas.
