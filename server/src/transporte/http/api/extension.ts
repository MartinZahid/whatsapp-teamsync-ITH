// CAPA 1 · TRANSPORTE — API que usa la extensión (no el portal).
//
// GUÍA DE LECTURA:
//   GET /api/agentes?clave=...  -> [{ name }]  agentes dados de alta; el popup de la
//                        extensión los muestra para elegir con quién conectarse.
//   - Pide la misma clave que el WebSocket (CLAVE_EXTENSION); sin ella, 401.
//   - CORS solo para extensiones de Chrome: se responde con el mismo
//     "chrome-extension://..." que hizo la petición. Una página web no puede
//     leer la lista (antes se permitía a todos con "*").
//   El tiempo real (presencia, heartbeat, duplicidad) NO va aquí: va por
//   WebSocket (transporte/websocket/).

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AgenteRegistrado } from '../../../datos/bitacora.js'
import type { VerificarClave } from '../../clave-extension.js'

// Quien lea los agentes (la bitácora). null = no hay base.
export type FuenteAgentes = () => AgenteRegistrado[] | null

export function apiExtensionAgentes(
  req: IncomingMessage,
  res: ServerResponse,
  agentes: FuenteAgentes,
  verificarClave: VerificarClave
): void {
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' }
  const origen = req.headers.origin
  if (origen?.startsWith('chrome-extension://')) cabeceras['Access-Control-Allow-Origin'] = origen

  const clave = new URL(req.url ?? '/', 'http://localhost').searchParams.get('clave')
  if (!verificarClave(clave)) {
    res.writeHead(401, cabeceras)
    res.end(JSON.stringify({ error: 'Clave incorrecta' }))
    return
  }

  const lista = agentes()
  res.writeHead(lista ? 200 : 503, cabeceras)
  res.end(JSON.stringify(lista ? lista.map((a) => ({ name: a.name })) : { error: 'Sin base de datos' }))
}
