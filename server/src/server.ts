// Punto de entrada del servidor: crea las piezas de cada capa y las conecta.
//
// GUÍA DE LECTURA — arquitectura por capas (ver docs/arquitectura.md):
//   - transporte/  recibe y envía mensajes: websocket/ (extensión) y http/ (portal).
//   - logica/      decide qué pasa con la presencia (RoomManager).
//   - datos/       guarda la base SQLite (sql.js) en disco.
//   Este archivo no tiene lógica propia: solo arranca y une las capas.

import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { BitacoraNula } from './datos/bitacora.js'
import { BitacoraSqlite } from './datos/bitacorasqlite.js'
import { BaseDeDatos } from './datos/conexion.js'
import { Autenticacion } from './logica/autenticacion.js'
import { Avisos } from './logica/avisos.js'
import { Contactos } from './logica/contactos.js'
import { GestionAgentes } from './logica/gestion-agentes.js'
import { Historial } from './logica/historial.js'
import { Reportes } from './logica/reportes.js'
import { Respaldo } from './logica/respaldo.js'
import { RoomManager } from './logica/room-manager.js'
import { GestionUsuarios } from './logica/usuarios.js'
import { crearManejadorHttp } from './transporte/http/http.js'
import { attachWebSocket } from './transporte/websocket/websocket.js'

// Lee el archivo .env si existe (ver .env.example). Lo que ya venga definido en
// la consola tiene prioridad sobre el archivo.
if (existsSync('.env')) process.loadEnvFile('.env')

// Configuración (se puede sobreescribir con variables de entorno PORT y HOST).
const PORT = Number(process.env.PORT) || 3001
const HOST = process.env.HOST || '0.0.0.0'
const HEARTBEAT_CHECK_MS = 5000 // revisión del heartbeat cada 5 s (RN-04)
// Archivo de la base. DB_PATH=off la desactiva (todo queda solo en memoria).
const DB_PATH = process.env.DB_PATH || 'data/whatsapp_team_sync.db'

// Datos: abre o crea la base antes de aceptar conexiones.
const base = DB_PATH === 'off' ? null : await BaseDeDatos.abrir(DB_PATH)

// Bitácora: con base guarda todo en SQLite; sin base no hace nada.
const bitacora = base ? new BitacoraSqlite(base) : new BitacoraNula()

// Minutos sin escribir tras los que una atención deja de contar (aunque el chat
// siga abierto). Variable MINUTOS_SIN_ESCRIBIR; 0 = desactivado. Por defecto 15.
const minutosSinEscribir = Number(process.env.MINUTOS_SIN_ESCRIBIR ?? 15)
const MS_SIN_ESCRIBIR = Number.isFinite(minutosSinEscribir) && minutosSinEscribir >= 0 ? minutosSinEscribir * 60_000 : 15 * 60_000

// Lógica: registro de agentes y presencia (sala compartida). UNA sola instancia.
const roomManager = new RoomManager(bitacora, MS_SIN_ESCRIBIR)

// `setInterval` ejecuta la función cada X milisegundos, para siempre.
// Aquí: revisa cada 5 s qué agentes dejaron de dar señal (más de 1 minuto).
setInterval(() => roomManager.checkHeartbeats(), HEARTBEAT_CHECK_MS)

// Lógica del portal: una pieza por pestaña (solo si hay base).
const gestion = base ? new GestionAgentes(base, roomManager) : null
const avisos = base ? new Avisos(base, roomManager) : null
const historial = base ? new Historial(base) : null
const contactos = base ? new Contactos(base) : null
const reportes = base ? new Reportes(base) : null
const respaldo = base ? new Respaldo(base, DB_PATH) : null

// Inicio de sesión del portal (RF-16). Crea el usuario inicial si no hay ninguno:
// ADMIN_CORREO y ADMIN_CONTRASENA del archivo .env.
const autenticacion = base ? new Autenticacion(base) : null
autenticacion?.asegurarUsuarioInicial(process.env.ADMIN_CORREO, process.env.ADMIN_CONTRASENA)
// Usuarios del portal por API (listar, alta, editar y eliminar), además de
// `npm run usuarios`. Con `autenticacion` cierra las sesiones de quien se edita.
const usuarios = base ? new GestionUsuarios(base, autenticacion) : null

// Transporte HTTP: API para la extensión y el portal, y las páginas del portal.
const httpServer = createServer(crearManejadorHttp(() => bitacora.agentesRegistrados(), gestion, avisos, historial, contactos, reportes, respaldo, autenticacion, usuarios))

// Transporte WebSocket: comparte el puerto del servidor HTTP.
attachWebSocket(httpServer, roomManager)

httpServer.listen(PORT, HOST, () => {
  console.log(`[Servidor] HTTP + WebSocket escuchando en http://${HOST}:${PORT}`)
})

// Al detener el servidor (Ctrl+C) se guarda la base una última vez.
function apagar(): void {
  console.log('[Servidor] Apagando...')
  roomManager.apagar() // cierra sesiones abiertas y registra 'disconnected'
  base?.cerrar()
  process.exit(0)
}
process.on('SIGINT', apagar)
process.on('SIGTERM', apagar)