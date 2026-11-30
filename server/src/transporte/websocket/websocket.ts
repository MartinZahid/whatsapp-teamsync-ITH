// CAPA 2 · TRANSPORTE — canal WebSocket con la extensión.
//
// GUÍA DE LECTURA — qué hace este archivo:
//   - Recibe las conexiones y los mensajes de las extensiones.
//   - Convierte el texto a JSON y revisa lo mínimo (formato y nombre).
//   - NO decide nada sobre la presencia: todo se lo pasa a la lógica
//     (`roomManager`). Esta capa solo entrega y recibe.
//   - Todo es ORIENTADO A EVENTOS: registramos funciones que se ejecutan
//     cuando pasa algo:
//       · wss.on('connection', ...) -> llegó un cliente nuevo
//       · ws.on('message', ...)     -> llegó un mensaje
//       · ws.on('close', ...)       -> se cerró la conexión

import type { Server } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import type { RoomManager } from '../../logica/room-manager.js'
import type { ClientToServerMessage, ErrorCode } from '../../../../shared/types.js'
import { APP_VERSION } from '../../../../shared/version.js'
import { origenPermitido, type VerificarClave } from '../clave-extension.js'

function sendError(ws: WebSocket, code: ErrorCode, message: string): void {
  ws.send(JSON.stringify({ type: 'ERROR', code, message }))
}

// Tamaño máximo de un mensaje. Los de la extensión ocupan menos de 1 KB;
// sin límite, `ws` aceptaba hasta 100 MB por mensaje.
const MAX_BYTES_MENSAJE = 4 * 1024

// Monta el WebSocket sobre el servidor HTTP: así el mismo puerto atiende
// HTTP y WebSocket a la vez.
// Antes de aceptar la conexión se revisa el origen (solo extensiones de Chrome)
// y la clave `?clave=` (ver transporte/clave-extension.ts); si falla, 401/403.
export function attachWebSocket(httpServer: Server, roomManager: RoomManager, verificarClave: VerificarClave): WebSocketServer {
  const wss = new WebSocketServer({
    server: httpServer,
    maxPayload: MAX_BYTES_MENSAJE,
    verifyClient: ({ origin, req }, aceptar) => {
      if (!origenPermitido(origin)) return aceptar(false, 403, 'Origen no permitido')
      const clave = new URL(req.url ?? '/', 'http://localhost').searchParams.get('clave')
      if (!verificarClave(clave)) return aceptar(false, 401, 'Clave incorrecta')
      aceptar(true)
    }
  })

  wss.on('connection', (ws, req) => {
    // Envía los mensajes pequeños sin esperar, para reducir la latencia.
    req.socket.setNoDelay(true)

    // Id del agente, una vez que se identifica.
    let agentId: string | null = null

    // `JSON.stringify` convierte un objeto en texto para enviarlo por el socket.
    ws.send(JSON.stringify({
      type: 'WELCOME',
      message: 'Conectado al servidor de WhatsApp Team Sync',
      protocol: APP_VERSION
    }))

    ws.on('message', (data) => {
      let message: ClientToServerMessage
      try {
        message = JSON.parse(data.toString())
      } catch {
        sendError(ws, 'PARSE_ERROR', 'Formato de mensaje inválido')
        return
      }
      // JSON válido pero que no es un mensaje (p. ej. `null`, `5` o `[]`):
      // sin esta revisión, `message.type` lanzaría un error y tumbaría el servidor.
      if (typeof message !== 'object' || message === null || typeof message.type !== 'string') {
        sendError(ws, 'PARSE_ERROR', 'El mensaje debe ser un objeto con "type"')
        return
      }

      // El primer mensaje (cualquiera) identifica al agente por su nombre.
      if (!agentId) {
        if (typeof message?.agent !== 'string' || !message.agent.trim()) {
          sendError(ws, 'AUTH_REQUIRED', 'El primer mensaje debe incluir el nombre del agente')
          return
        }
        const id = roomManager.register(ws, message.agent.trim())
        if (!id) {
          sendError(ws, 'UNKNOWN_AGENT', 'Este agente no está dado de alta')
          ws.close()
          return
        }
        agentId = id
        // Primero se aplica el estado que trae el mensaje y luego se manda el
        // estado inicial, para que el agente ya se vea con su estado real.
        roomManager.handleMessage(agentId, message)
        roomManager.sendInitialState(agentId)
        return
      }

      roomManager.handleMessage(agentId, message)
    })

    ws.on('error', (err) => console.error('[Servidor] Error de WebSocket:', err))
    ws.on('close', () => {
      if (agentId) roomManager.disconnect(agentId, ws)
    })
  })

  wss.on('error', (err) => console.error('[Servidor] Error del servidor:', err))
  return wss
}
