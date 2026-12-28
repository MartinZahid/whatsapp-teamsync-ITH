// CAPA 1 · TRANSPORTE — reparte las peticiones HTTP (portal web y popup).
// El canal de la extensión en tiempo real (WebSocket) está aparte, en
// `transporte/websocket/`.
//
// GUÍA DE LECTURA — este archivo solo decide a dónde va cada URL:
//   /api/portal/sesion        -> api/sesion.ts     (entrar y salir del portal)
//   Sin sesión: las APIs del portal responden 401 y las páginas mandan al login.
//   Rol básico: solo GET (y sin respaldo); lo demás responde 403.
//   Usuarios del portal: solo el superadministrador.
//   La extensión (/api/agentes y WebSocket) no usa sesión.
//   /api/agentes              -> api/extension.ts  (lista del popup de la extensión)
//   /api/portal/agentes...    -> api/agentes.ts    (CRUD de agentes)
//   /api/portal/avisos/...    -> api/avisos.ts     (ayuda y duplicidades)
//   /api/portal/historial/... -> api/historial.ts  (sesiones y bitácora)
//   /api/portal/contactos...  -> api/contactos.ts  (lista y editar nombre)
//   /api/portal/reportes      -> api/reportes.ts   (tarjetas y gráficas)
//   /api/portal/respaldo...   -> api/respaldo.ts   (exportar JSON y la base)
//   /api/portal/usuarios      -> api/usuarios.ts   (usuarios del portal)
//   cualquier otro GET        -> portal-archivos.ts (páginas de portal-web/)
//   Para agregar una API nueva: crear api/<recurso>.ts y agregar aquí su `if`.
//   Cualquier error inesperado responde 500 y el servidor sigue funcionando.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Autenticacion } from '../../logica/autenticacion.js'
import type { Avisos } from '../../logica/avisos.js'
import type { Contactos } from '../../logica/contactos.js'
import type { GestionAgentes } from '../../logica/gestion-agentes.js'
import type { Historial } from '../../logica/historial.js'
import type { Reportes } from '../../logica/reportes.js'
import type { Respaldo } from '../../logica/respaldo.js'
import type { GestionUsuarios } from '../../logica/usuarios.js'
import { apiAgentes } from './api/agentes.js'
import { apiUsuarios } from './api/usuarios.js'
import { apiAvisos } from './api/avisos.js'
import { apiContactos } from './api/contactos.js'
import { apiExtensionAgentes, type FuenteAgentes } from './api/extension.js'
import { apiHistorial } from './api/historial.js'
import { apiReportes } from './api/reportes.js'
import { apiRespaldo } from './api/respaldo.js'
import { apiSesion, tokenDe } from './api/sesion.js'
import { responder } from './api/comun.js'
import { servirPortal } from './portal-archivos.js'

// La lógica del portal (`gestion`, `avisos`, ...) = null si el servidor corre sin base (DB_PATH=off).
export function crearManejadorHttp(
  agentes: FuenteAgentes,
  gestion: GestionAgentes | null,
  avisos: Avisos | null,
  historial: Historial | null,
  contactos: Contactos | null,
  reportes: Reportes | null,
  respaldo: Respaldo | null,
  autenticacion: Autenticacion | null,
  usuarios: GestionUsuarios | null = null
) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    // Red de seguridad: un error inesperado en cualquier ruta responde 500
    // en lugar de tumbar el proceso (y con él la presencia de todos los agentes).
    const errorDelServidor = (err: unknown): void => {
      console.error(`[HTTP] Error en ${req.method} ${req.url}:`, err)
      if (!res.headersSent) responder(res, 500, { error: 'Error del servidor' })
      else res.destroy()
    }

    try {
      // Solo la ruta, sin "?usuario=..." ni otros parámetros.
      // Una URL imposible de interpretar (p. ej. "http://[") responde 400.
      let ruta: string
      try {
        ruta = new URL(req.url ?? '/', 'http://localhost').pathname
      } catch {
        return responder(res, 400, { error: 'URL inválida' })
      }

      // --- Inicio de sesión del portal ---
      if (ruta === '/api/portal/sesion') {
        if (!autenticacion) return responder(res, 503, { error: 'El servidor corre sin base de datos' })
        apiSesion(req, res, autenticacion).catch(errorDelServidor)
        return
      }

      if (autenticacion) {
        const sesion = autenticacion.sesionDe(tokenDe(req))
        const esLogin = ruta === '/' || ruta === '/login.html'
        if (!sesion && ruta.startsWith('/api/portal/')) return responder(res, 401, { error: 'Inicia sesión' })
        if (!sesion && ruta.endsWith('.html') && !esLogin) return redirigir(res, '/login.html')
        if (sesion && esLogin) return redirigir(res, '/en-vivo.html')

        // Rol básico: solo consulta. Cualquier escritura (POST, PUT, DELETE) y
        // el respaldo (descarga toda la base) responden 403. La seguridad está
        // aquí; el portal solo oculta los botones por comodidad.
        if (sesion?.rol === 'basico') {
          const esRespaldo = ruta.startsWith('/api/portal/respaldo')
          if (ruta.startsWith('/api/portal/') && (req.method !== 'GET' || esRespaldo)) {
            return responder(res, 403, { error: 'Tu usuario solo puede consultar' })
          }
          if (ruta === '/respaldo.html') return redirigir(res, '/en-vivo.html')
        }

        // Los usuarios del portal son solo del superadministrador (ni verlos).
        if (sesion && sesion.rol !== 'superadmin') {
          if (ruta.startsWith('/api/portal/usuarios')) {
            return responder(res, 403, { error: 'Solo el superadministrador puede administrar usuarios' })
          }
          if (ruta === '/usuarios.html') return redirigir(res, '/en-vivo.html')
        }
      }

      if (ruta.startsWith('/api/portal/agentes')) {
        // Leer el cuerpo es asíncrono; un error inesperado responde 500.
        apiAgentes(req, res, ruta, gestion).catch(errorDelServidor)
        return
      }

      if (ruta.startsWith('/api/portal/usuarios')) {
        apiUsuarios(req, res, ruta, usuarios).catch(errorDelServidor)
        return
      }

      if (ruta.startsWith('/api/portal/avisos/')) {
        apiAvisos(req, res, avisos)
        return
      }

      if (ruta.startsWith('/api/portal/historial/')) {
        apiHistorial(req, res, historial)
        return
      }

      if (ruta.startsWith('/api/portal/reportes')) {
        apiReportes(req, res, reportes)
        return
      }

      if (ruta.startsWith('/api/portal/respaldo')) {
        apiRespaldo(req, res, ruta, respaldo)
        return
      }

      if (ruta.startsWith('/api/portal/contactos')) {
        apiContactos(req, res, ruta, contactos).catch(errorDelServidor)
        return
      }

      if (req.method === 'GET' && ruta === '/api/agentes') {
        apiExtensionAgentes(res, agentes)
        return
      }

      if (req.method === 'GET') {
        servirPortal(ruta, res)
        return
      }

      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Método no permitido\n')
    } catch (err) {
      // Las APIs síncronas (avisos, historial, reportes, respaldo) caen aquí.
      errorDelServidor(err)
    }
  }
}

// Manda al navegador a otra página (302 = "está en otro lado, ve allá").
function redirigir(res: ServerResponse, destino: string): void {
  res.writeHead(302, { Location: destino })
  res.end()
}
