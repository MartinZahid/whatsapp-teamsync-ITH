# Decisiones técnicas

Registro breve de las decisiones que afectan al diseño del sistema.

## ADR-001: gestión de agentes (RF-14)

**Contexto.** El reporte preliminar pide "gestión de agentes" y el dashboard
incluye un control de acceso con permisos de consulta y de gestión. La extensión
solo necesita saber qué agente está en uso en ese navegador.

**Decisión.**

- El **alta y la eliminación de agentes** se hacen desde el **dashboard**, con
  un usuario de rol `gestion`.
- El **popup de la extensión solo elige** un agente de la lista; no crea ni
  elimina.
- El agente se identifica por **nombre**, y el servidor genera un **id interno**
  (`nombre-fecha-aleatorio`). Al reconectarse con el mismo nombre se reutiliza
  el registro para no perder su identidad.
- Los agentes viven en la tabla `agents`. Mientras el dashboard no exista, el
  alta y la baja se hacen con `npm run agentes` (con el servidor detenido). La
  extensión solo lee la lista con `GET /api/agentes`.

**Consecuencias.**

- Un mismo nombre no puede usarse en dos navegadores a la vez: el servidor
  considera la segunda conexión una reconexión y cierra la anterior.
- La baja se hace en el servidor (`RoomManager.darDeBaja`), que usará el
  dashboard. Se quitó `DELETE_AGENT` del WebSocket (18/11/2026) porque
  cualquier extensión podía darse de baja a sí misma.
- La extensión no requiere permisos especiales para gestionar agentes.

**Alternativas descartadas.**

- Gestionar agentes desde el popup: duplicaría funciones del dashboard y
  rompería la separación de permisos (`consulta` / `gestion`).
- Identificar solo por id generado: menos legible para el agente y para el
  historial del reporte.

## ADR-002: nombre y teléfono de los contactos (24/11/2026)

**Contexto.** La extensión solo conoce el nombre del chat tal como lo muestra
WhatsApp Web. Los chats no agendados aparecen como número
("+52 662 184 3920"). Desde el dashboard se quiere poder ponerles un nombre.

**Decisión.**

- El contacto se identifica por `wa_id` (el nombre del chat normalizado). Eso
  no cambia.
- `name` se guarda la primera vez y ya no se sobrescribe al abrir el chat. El
  nombre que se ponga desde el dashboard es solo visual: no cambia cómo se
  reconoce el contacto.
- Si el nombre del chat es un número (solo dígitos, espacios, `+`, `(`, `)`
  o `-`, y entre 8 y 15 dígitos), se guarda en `phone` solo con dígitos.

**Consecuencias / limitación.**

- Si después el número se agenda en el teléfono, el chat cambia de nombre y
  se registra como un contacto nuevo; el historial anterior se queda en el
  contacto del número. Lo mismo si un establecimiento escribe desde varios
  números: cada uno es un contacto.

**Alternativas descartadas (trabajo futuro).**

- "Unir contactos" desde el dashboard: requiere una columna nueva
  (`merged_into`), migrar la base y actualizar el diagrama ER y el
  diccionario. Se dejó fuera por tiempo.
- Leer el identificador interno del chat de WhatsApp (número con `@c.us`):
  lo resolvería de raíz, pero cambia la extensión y el protocolo y depende de
  la estructura de la página de WhatsApp Web.

## ADR-003: la duplicidad cuenta al escribir (25/11/2026)

**Contexto.** RN-07 avisaba en cuanto dos agentes tenían abierto el mismo chat.
Eso daba falsas alarmas: un agente que solo se asomaba a un chat ya contaba
como duplicidad, y el aviso era un texto pequeño en el panel.

**Decisión.**

- Es duplicidad cuando **los dos agentes escribieron** en el mismo chat. Abrirlo
  no cuenta.
- El aviso llega **solo a los agentes involucrados**, no a todo el equipo.
- El aviso es una **ventana al centro de WhatsApp** que oscurece la página:
  "Luis Ramírez también está atendiendo a "Carlos Peña"", con el botón
  **Entendido**.
- En la bitácora no cambia nada: `duplicate_alert` + `event_participants`.

**Consecuencias.**

- Los reportes de duplicidad cuentan menos casos (solo los conflictos reales).
- Detectar que se escribe depende del HTML de WhatsApp Web (selector de la caja
  de mensaje en `extension/src/content/escritura.ts`): hay que comprobarlo con
  WhatsApp real y ajustarlo si WhatsApp cambia.
- Cambia RN-07 del reporte preliminar: consultarlo con el asesor.

**Alternativa descartada.** Botones "Tomar" y "Ceder" en el aviso: se
probaron y se quitaron para mantenerlo sencillo.

## ADR-004: conexión automática al abrir WhatsApp (25/11/2026)

**Contexto.** Si la extensión se quedaba desconectada (otra persona eligió el
mismo agente, el agente no estaba dado de alta, etc.), ya no se volvía a conectar
sola: ni al abrir WhatsApp ni al elegir otra vez el mismo agente (había que
cambiar de agente y regresar).

**Decisión.**

- Al abrir WhatsApp, la extensión intenta conectarse.
- En el popup, elegir el agente (aunque sea el mismo) vuelve a intentar.
- El popup muestra el motivo de la desconexión.

**Limitación conocida (se deja así, por sencillez).** Gana el último que se
conecta: si otra persona elige el mismo agente en su extensión, le quita la
conexión al primero. Va junto con que el agente se identifica solo por su
nombre, sin contraseña. Se descartó la regla "gana el que ya está conectado"
porque agregaba un id por navegador, un error nuevo y más lógica en el servidor.

## ADR-005: inicio de sesión del portal sin roles (30/11/2026)

**Contexto.** RF-16 pide restringir el portal con permisos de consulta y de
gestión. En la empresa el portal lo usa una sola figura (el supervisor), que
necesita todas las pestañas.

**Decisión.**

- Login con correo y contraseña (tabla `users`; el correo va en `username`); contraseñas cifradas con
  scrypt y sal aleatoria; sesión en una cookie HttpOnly de 8 h.
- Sin roles: todo usuario que entra puede usar todo el portal. La columna
  `role` se conserva en la base (todos se guardan como `gestion`), así que
  agregar roles después no requiere cambiar el esquema.
- El usuario inicial se crea al arrancar (`ADMIN_CORREO` / `ADMIN_CONTRASENA`);
  los demás con `npm run usuarios`.
- Cambia RF-16 del reporte preliminar (sin distinción consulta/gestión):
  consultarlo con el asesor.

**Limitación conocida.** Las sesiones viven en memoria: si el servidor se
reinicia hay que volver a entrar.

## ADR-006: roles del portal en tabla aparte, sin JWT (15/12/2026)

**Reemplaza** la parte "sin roles" del ADR-005.

**Decisión.**
- Tabla catálogo `roles` (ids fijos, como `status`): 1 = `gestion`, 2 = `basico`.
  `users.role_ref` es llave foránea a `roles(id)`. Base versión 2; las bases
  v1 se migran solas al arrancar (copia `<base>.antes-v2`, en una transacción).
- `basico` solo consulta: `http.ts` responde 403 a todo `POST`/`PUT`/`DELETE`
  y al respaldo (aunque sea `GET`, entrega toda la base). El portal además
  oculta lo marcado `solo-gestion`, solo por comodidad.
- Sin JWT: el rol se guarda en la sesión del servidor (`token -> { usuario,
  rol, vence }`); la cookie solo lleva un token aleatorio. Así un cambio de
  rol o una baja no queda vigente en un token firmado hasta que caduque.
- Rol por defecto al crear un usuario: `basico`. El usuario inicial y los
  usuarios que ya existían quedan como `gestion`.

**Consecuencias.** Un cambio de rol se aplica en el siguiente inicio de sesión.

## ADR-007: tercer rol y página de usuarios (24/12/2026)

**Amplía** el ADR-006.

**Contexto.** Los usuarios solo se podían agregar por consola o por API. Se
necesita hacerlo desde el portal, pero no cualquier administrador debe poder.

**Decisión.**
- Tercer rol en el catálogo: 3 = `superadmin`, el único que ve, crea, edita y
  elimina usuarios (página `usuarios.html`). Lo tiene la cuenta del `.env`.
- `gestion` se muestra como "Administrador" y conserva todo lo demás. El código
  no cambió de nombre para no tocar el resto del sistema.
- Desde el portal solo se asignan `gestion` y `basico`. Al superadministrador
  solo se le cambia la contraseña: así el portal nunca se queda sin él. Para
  pasar el sistema a otra persona: `npm run usuarios -- agregar <correo> <clave> superadmin`.
- Base versión 3. Las bases anteriores se migran solas (copia `<base>.antes-v3`):
  la cuenta de gestión más antigua pasa a `superadmin`; las demás no cambian.
- Al arrancar, si la cuenta de `ADMIN_CORREO` ya existe con otro rol, recibe
  `superadmin` y quien lo tenía queda como administrador (28/12/2026: en una base
  con una cuenta más antigua, la migración se lo había dado a esa).

**Consecuencias.** RF-16 pide permisos de consulta y de gestión; el tercer rol
los separa más. Consultarlo con el asesor.
