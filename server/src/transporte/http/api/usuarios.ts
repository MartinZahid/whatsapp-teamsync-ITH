// CAPA 1 · TRANSPORTE — API de usuarios del portal.
//
// GUÍA DE LECTURA:
//   GET    /api/portal/usuarios           -> [{ correo, rol, activo, ultimoAcceso }]
//   POST   /api/portal/usuarios           { correo, contrasena, rol? } -> 201
//   PUT    /api/portal/usuarios/:correo   { rol?, contrasena?, activo? } -> 200
//   DELETE /api/portal/usuarios/:correo   -> 200
//   Errores: { "error": "mensaje" } con 400, 404 o 409.
//   Como todo /api/portal/*, exige sesión; escribir, rol gestión (http.ts).
//   Las reglas están en logica/usuarios.ts.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ErrorGestion } from '../../../logica/gestion-agentes.js'
import type { GestionUsuarios } from '../../../logica/usuarios.js'
import { leerJson, responder } from './comun.js'

// `usuarios` = null si el servidor corre sin base (DB_PATH=off).
// `quien` = correo de quien hace la petición (para no eliminarse a sí mismo).
export async function apiUsuarios(
  req: IncomingMessage,
  res: ServerResponse,
  ruta: string,
  usuarios: GestionUsuarios | null,
  quien: string | null = null
): Promise<void> {
  if (!usuarios) return responder(res, 503, { error: 'El servidor corre sin base de datos' })

  // "/api/portal/usuarios" o "/api/portal/usuarios/ana%40empresa.com"
  const partes = ruta.match(/^\/api\/portal\/usuarios(?:\/([^/]+))?$/)
  if (!partes) return responder(res, 404, { error: 'Ruta no encontrada' })
  if (partes[1]) {
    let correo: string
    try { correo = decodeURIComponent(partes[1]) } catch { return responder(res, 404, { error: 'Ruta no encontrada' }) }
    if (req.method === 'PUT') return contestar(res, usuarios.editar(correo, await leerJson(req)))
    if (req.method === 'DELETE') return contestar(res, usuarios.eliminar(correo, quien))
    return responder(res, 405, { error: 'Método no permitido' })
  }

  if (req.method === 'GET') return responder(res, 200, usuarios.listar())

  if (req.method === 'POST') {
    const cuerpo = await leerJson(req)
    const rol = cuerpo.rol ?? 'basico'
    const error = usuarios.alta(cuerpo.correo, cuerpo.contrasena, rol)
    if (error) return responder(res, error.codigo, { error: error.mensaje })
    return responder(res, 201, { correo: String(cuerpo.correo).trim().toLowerCase(), rol })
  }

  responder(res, 405, { error: 'Método no permitido' })
}

function contestar(res: ServerResponse, error: ErrorGestion): void {
  if (error) return responder(res, error.codigo, { error: error.mensaje })
  responder(res, 200, { ok: true })
}
