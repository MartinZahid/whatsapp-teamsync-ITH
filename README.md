# WhatsApp Team Sync

Servidor de presencia en tiempo real para equipos de atención al cliente que
trabajan con WhatsApp Web.

Este repositorio contiene el **servidor WebSocket** (presencia, rooms y
heartbeat) y la **extensión de Chrome** (Manifest V3). El portal de monitoreo se
añadirá más adelante.

## Requisitos

- Node.js 20.19 o superior
- Google Chrome (para cargar la extensión)

## Instalación

```bash
npm install
```

## Scripts

- `npm run build:server` — compila el servidor con TypeScript.
- `npm run server` — inicia el servidor en `http://localhost:3001`.
  Con el servidor corriendo, el portal web (dashboard, carpeta `portal-web/`) se abre en `http://localhost:3001/` y pide usuario y contraseña.
  La primera vez crea el usuario inicial: `ADMIN_CORREO` y `ADMIN_CONTRASENA` del archivo `.env` (copia `.env.example` y cámbiale los datos); si no, `admin@teamsync.local` con una contraseña al azar que aparece en la consola.
- `npm run agentes -- alta "Ana Torres"` — da de alta agentes (también `baja` y `lista`). Detén el servidor antes: sql.js guarda la base en memoria y sobrescribiría el cambio.
- `npm run usuarios -- agregar luis@empresa.com 1234` — usuarios del portal; al final se puede poner el rol, `gestion` (administrador) o `basico` (si no, `basico`). También acepta `lista`, `contrasena <correo> <nueva>`, `desactivar` y `activar`. Detén el servidor antes, igual que con agentes. Lo normal es hacerlo sin consola: en la página Usuarios del portal, con la cuenta del `.env`.
- `npm test` — compila el servidor y corre todas las pruebas: las unitarias de `RoomManager` (RN-01 a RN-07) y las de `tests/e2e`. Solo las unitarias: `npm run test:unitarias`. Si dan resultados raros, borra la carpeta `server/dist` y vuelve a correrlas.
- `npm run prueba-carga` — prueba de rendimiento y carga (semana 14): 4 agentes simulados durante 60 s contra una base temporal. Revisa las cinco condiciones de aceptación y guarda el resultado en `tests/carga/resultados/`. Más corta: `npm run prueba-carga -- 20`.
- `npm run dev:server` — compila el servidor en modo vigilancia.
- `npm run build:extension` — compila la extensión en `extension/dist`.
- `npm run typecheck:extension` — revisa los tipos de la extensión.
- `npm run dev:extension` — recompila la extensión al cambiar archivos.

## Estructura

El servidor está organizado por capas. Ver [docs/arquitectura.md](docs/arquitectura.md).

```
server/
  src/
    server.ts        # Arranque: crea y une las capas
    transporte/
      websocket/     # Transporte en tiempo real con la extensión (WebSocket)
      http/          # Transporte HTTP: http.ts (rutas), api/ y portal-archivos.ts
    logica/
      room-manager.ts  # Lógica: registro de agentes y presencia
    datos/           # Datos: SQLite (sql.js) y bitácora
    pruebas/
      room-manager.test.ts  # Pruebas unitarias (npm run test:unitarias)
    herramientas/
      agentes.ts     # npm run agentes (alta / baja / lista)
      usuarios.ts    # npm run usuarios (usuarios del portal)
  tsconfig.json
shared/
  types.ts           # Tipos y protocolo compartidos
  version.ts         # Versión del protocolo
extension/
  public/
    manifest.json    # Manifest V3
    icons/           # Iconos de la extensión
  src/
    background/      # Service worker
    content/         # Content script (panel en WhatsApp Web)
  popup/             # Interfaz del popup
  options/           # Página de opciones
  vite.config.ts     # Build de páginas y service worker
  vite.content.config.ts  # Build del content script (IIFE)
docs/
  arquitectura.md    # Capas, reglas y orden de trabajo
  protocolo.md       # Descripción del protocolo WebSocket
  decisiones.md      # Decisiones técnicas
```

## Uso

1. Compilar e iniciar el servidor:

   ```bash
   npm run build:server
   npm run agentes -- alta "Ana Torres" "Luis Pérez"   # solo la primera vez
   npm run server
   ```

   Sin agentes dados de alta nadie puede conectarse (`UNKNOWN_AGENT`).

2. Cargar la extensión en Chrome (ver abajo) y abrir WhatsApp Web con un
   agente en cada navegador.

3. Observar cómo se actualiza la presencia. Al cerrar WhatsApp Web el agente se
   marca como `Desconectado`; al volver con el mismo nombre recupera su perfil.

4. Abrir el portal web en `http://localhost:3001/`. Por ahora "Entrar" no valida
   el usuario y las pestañas solo navegan entre páginas.

## Extensión en Chrome

1. Compilar:

   ```bash
   npm run build:extension
   ```

2. Abrir `chrome://extensions`, activar el **Modo de desarrollador** y pulsar
   **Cargar descomprimida**.
3. Seleccionar la carpeta `extension/dist`.
4. Abrir `chrome://extensions` y comprobar que el service worker de
   "WhatsApp Team Sync" aparece activo.

La extensión solo se activa en `https://web.whatsapp.com/`.

## Protocolo

Ver [docs/protocolo.md](docs/protocolo.md).
