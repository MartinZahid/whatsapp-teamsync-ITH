// CAPA 1 · TRANSPORTE — API de usuarios del portal.
//
// GUÍA DE LECTURA:
//   GET  /api/portal/usuarios   -> [{ correo, activo, ultimoAcceso }]
//   POST /api/portal/usuarios   { correo, contrasena } -> 201 { correo }
//   Errores: { "error": "mensaje" } con 400 (datos inválidos) o 409 (ya existe).
//   Como todo /api/portal/*, exige sesión (lo revisa http.ts).
//   Las reglas están en logica/usuarios.ts.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { GestionUsuarios } from '../../../logica/usuarios.js'
import { leerJson, responder } from './comun.js'

// `usuarios` = null si el servidor corre sin base (DB_PATH=off).
export async function apiUsuarios(
  req: IncomingMessage,
  res: ServerResponse,
  ruta: string,
  usuarios: GestionUsuarios | null
): Promise<void> {
  if (!usuarios) return responder(res, 503, { error: 'El servidor corre sin base de datos' })
  if (ruta !== '/api/portal/usuarios') return responder(res, 404, { error: 'Ruta no encontrada' })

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
