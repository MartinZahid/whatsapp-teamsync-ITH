// CAPA 3 · DATOS — consultas de la pestaña Respaldo (RF-13).
//
// GUÍA DE LECTURA:
//   - contar(): cuántos registros hay de cada cosa (tarjeta de la página).
//   - revisarIntegridad(): PRAGMA integrity_check de SQLite ("ok" = la base está sana).
//   - todasLasSesiones() / todosLosEventos(): TODO, sin filtros, para el JSON.

import type { BaseDeDatos } from './conexion.js'

export function contar(base: BaseDeDatos): {
  sesiones: number
  eventos: number
  agentes: number
  contactos: number
  ultimoEvento: number | null
} {
  return base.una(
    `SELECT (SELECT COUNT(*) FROM sessions) AS sesiones,
            (SELECT COUNT(*) FROM events) AS eventos,
            (SELECT COUNT(*) FROM agents) AS agentes,
            (SELECT COUNT(*) FROM contacts) AS contactos,
            (SELECT MAX(created_at) FROM events) AS ultimoEvento`
  ) as { sesiones: number; eventos: number; agentes: number; contactos: number; ultimoEvento: number | null }
}

export function revisarIntegridad(base: BaseDeDatos): string {
  return String(base.una<{ integrity_check: string }>('PRAGMA integrity_check')?.integrity_check ?? '')
}

export interface SesionRespaldo {
  id: number
  agente: string
  contacto: string
  inicio: number
  fin: number | null
  segundos: number | null
  estado: 'open' | 'closed'
}

export function todasLasSesiones(base: BaseDeDatos): SesionRespaldo[] {
  return base.todas<SesionRespaldo>(
    `SELECT s.id, s.agent_name AS agente, c.name AS contacto, s.started_at AS inicio,
            s.ended_at AS fin, s.duration_seconds AS segundos, s.status AS estado
     FROM sessions s JOIN contacts c ON c.id = s.contact_ref
     ORDER BY s.id`
  )
}

export interface EventoRespaldo {
  id: number
  cuando: number
  agente: string
  tipo: string
  contacto: string | null
  detalle: string | null
  participantes: string | null   // en duplicidades: "Ana Torres, Luis Ramírez"
}

export function todosLosEventos(base: BaseDeDatos): EventoRespaldo[] {
  return base.todas<EventoRespaldo>(
    `SELECT e.id, e.created_at AS cuando, e.agent_name AS agente, e.type AS tipo,
            c.name AS contacto, e.detail AS detalle,
            (SELECT GROUP_CONCAT(a.name, ', ') FROM event_participants p
               JOIN agents a ON a.id = p.agent_ref WHERE p.event_ref = e.id) AS participantes
     FROM events e LEFT JOIN contacts c ON c.id = e.contact_ref
     ORDER BY e.id`
  )
}
