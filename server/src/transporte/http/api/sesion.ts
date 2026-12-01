// CAPA 1 · TRANSPORTE — API de inicio de sesión del portal (RF-16).
//
// GUÍA DE LECTURA:
//   POST   /api/portal/sesion  { correo, contrasena }   -> entra; manda la cookie "sesion"
//   GET    /api/portal/sesion                           -> { usuario } (su correo) de la sesión actual (o 401)
//   DELETE /api/portal/sesion                           -> sale; borra la cookie
//   La cookie es HttpOnly (el JavaScript de la página no puede leerla) y
//   SameSite=Strict (otra página web no puede usarla).

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Autenticacion } from '../../../logica/autenticacion.js'
import { leerJson, responder } from './comun.js'

const COOKIE = 'sesion'
const OCHO_HORAS_S = 8 * 60 * 60

export async function apiSesion(req: IncomingMessage, res: ServerResponse, autenticacion: Autenticacion): Promise<void> {
  if (req.method === 'POST') {
    const cuerpo = await leerJson(req)
    const token = autenticacion.iniciarSesion(cuerpo.correo, cuerpo.contrasena)
    if (!token) return responder(res, 401, { error: 'Correo o contraseña incorrectos' })
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${OCHO_HORAS_S}`)
    return responder(res, 200, { usuario: autenticacion.usuarioDe(token) })
  }

  if (req.method === 'GET') {
    const usuario = autenticacion.usuarioDe(tokenDe(req))
    return usuario ? responder(res, 200, { usuario }) : responder(res, 401, { error: 'Inicia sesión' })
  }

  if (req.method === 'DELETE') {
    autenticacion.cerrarSesion(tokenDe(req))
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`)
    return responder(res, 200, { ok: true })
  }

  responder(res, 405, { error: 'Método no permitido' })
}

// Token de la cookie "sesion" de la petición, o null.
export function tokenDe(req: IncomingMessage): string | null {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [nombre, valor] = parte.trim().split('=')
    if (nombre === COOKIE && valor) return valor
  }
  return null
}
