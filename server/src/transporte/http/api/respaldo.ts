// CAPA 1 · TRANSPORTE — API de Respaldo del portal (RF-13).
//
// GUÍA DE LECTURA:
//   GET /api/portal/respaldo          -> cifras de la base (tarjetas de la página)
//   GET /api/portal/respaldo/json     -> descarga respaldo-AAAA-MM-DD.json (sesiones y eventos)
//   GET /api/portal/respaldo/base     -> descarga respaldo-AAAA-MM-DD.db (la base completa)
//   Las dos descargas llevan "Content-Disposition: attachment" para que el
//   navegador las guarde como archivo en lugar de mostrarlas.

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Respaldo } from '../../../logica/respaldo.js'
import { responder } from './comun.js'

// `respaldo` = null si el servidor corre sin base (DB_PATH=off).
export function apiRespaldo(req: IncomingMessage, res: ServerResponse, ruta: string, respaldo: Respaldo | null): void {
  if (!respaldo) return responder(res, 503, { error: 'El servidor corre sin base de datos' })
  if (req.method !== 'GET') return responder(res, 405, { error: 'Método no permitido' })

  if (ruta === '/api/portal/respaldo') return responder(res, 200, respaldo.estado())

  if (ruta === '/api/portal/respaldo/json') {
    return descargar(res, `respaldo-${hoy()}.json`, 'application/json; charset=utf-8', JSON.stringify(respaldo.json(), null, 2))
  }

  if (ruta === '/api/portal/respaldo/base') {
    return descargar(res, `respaldo-${hoy()}.db`, 'application/vnd.sqlite3', respaldo.copia())
  }

  responder(res, 404, { error: 'Ruta no encontrada' })
}

function descargar(res: ServerResponse, nombre: string, tipo: string, contenido: string | Uint8Array): void {
  res.writeHead(200, {
    'Content-Type': tipo,
    'Content-Disposition': `attachment; filename="${nombre}"`
  })
  res.end(contenido)
}

// "2026-11-27" (hora local)
function hoy(): string {
  const f = new Date()
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, '0')}-${String(f.getDate()).padStart(2, '0')}`
}
