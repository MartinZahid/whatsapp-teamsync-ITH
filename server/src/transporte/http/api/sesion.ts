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
    const ip = ipDe(req)
    const espera = autenticacion.esperaPara(cuerpo.correo, ip)
    if (espera > 0) {
      res.setHeader('Retry-After', String(espera))
      return responder(res, 429, { error: `Demasiados intentos. Vuelve a intentar en ${Math.ceil(espera / 60)} min.` })
    }
    const token = autenticacion.iniciarSesion(cuerpo.correo, cuerpo.contrasena, ip)
    if (!token) return responder(res, 401, { error: 'Correo o contraseña incorrectos' })
    // "Secure" solo si llegó por HTTPS (túnel/proxy): en http:// local el navegador la descartaría.
    const segura = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${OCHO_HORAS_S}${segura}`)
    return responder(res, 200, autenticacion.sesionDe(token))
  }

  if (req.method === 'GET') {
    // { usuario, rol }: el portal usa el rol para ocultar lo que no puede hacer.
    const sesion = autenticacion.sesionDe(tokenDe(req))
    return sesion ? responder(res, 200, sesion) : responder(res, 401, { error: 'Inicia sesión' })
  }

  if (req.method === 'DELETE') {
    autenticacion.cerrarSesion(tokenDe(req))
    res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`)
    return responder(res, 200, { ok: true })
  }

  responder(res, 405, { error: 'Método no permitido' })
}

// IP de quien hace la petición. Detrás del túnel de Cloudflare todas llegan
// desde 127.0.0.1; la real viene en la cabecera CF-Connecting-IP.
function ipDe(req: IncomingMessage): string {
  const cf = req.headers['cf-connecting-ip']
  return (typeof cf === 'string' && cf) || req.socket.remoteAddress || 'desconocida'
}

// Token de la cookie "sesion" de la petición, o null.
export function tokenDe(req: IncomingMessage): string | null {
  for (const parte of (req.headers.cookie ?? '').split(';')) {
    const [nombre, valor] = parte.trim().split('=')
    if (nombre === COOKIE && valor) return valor
  }
  return null
}
