// CAPA 2 · LÓGICA — pestaña Respaldo (RF-13, RNF-07).
//
// GUÍA DE LECTURA:
//   - estado(): cifras de la base para las tarjetas de la página.
//   - json(): exportación íntegra de sesiones y eventos, con nombres y fechas
//     legibles (hora local del servidor), lista para abrir o verificar.
//   - copia(): el archivo .db completo (el respaldo que sirve para restaurar).

import type { BaseDeDatos } from '../datos/conexion.js'
import { contar, revisarIntegridad, todasLasSesiones, todosLosEventos } from '../datos/respaldo.js'

// Texto de cada tipo de evento de la bitácora.
const EVENTOS: Record<string, string> = {
  connected: 'Se conectó',
  chat_start: 'Inició atención',
  chat_end: 'Terminó atención',
  available: 'Disponible',
  paused: 'Pausó',
  help_request: 'Pidió ayuda',
  help_cancel: 'Canceló ayuda',
  duplicate_alert: 'Duplicidad: dos agentes en el mismo chat',
  disconnected: 'Se desconectó'
}

export class Respaldo {
  constructor(
    private readonly base: BaseDeDatos,
    private readonly archivo: string     // ruta del .db (se muestra en la página)
  ) {}

  estado() {
    const c = contar(this.base)
    return {
      ...c,
      tamanoBytes: this.base.copia().length,
      archivo: this.archivo,
      integra: revisarIntegridad(this.base) === 'ok'
    }
  }

  json() {
    return {
      generado: fechaLocal(Math.floor(Date.now() / 1000)),
      sesiones: todasLasSesiones(this.base).map((s) => ({
        id: s.id,
        agente: s.agente,
        contacto: s.contacto,
        inicio: fechaLocal(s.inicio),
        fin: s.fin === null ? null : fechaLocal(s.fin),
        duracion_segundos: s.segundos,
        estado: s.estado === 'closed' ? 'cerrada' : 'abierta'
      })),
      eventos: todosLosEventos(this.base).map((e) => ({
        id: e.id,
        fecha: fechaLocal(e.cuando),
        agente: e.participantes ?? e.agente,
        tipo: e.tipo,
        detalle: EVENTOS[e.tipo] ?? e.tipo,
        contacto: e.contacto,
        motivo: e.detalle
      }))
    }
  }

  copia(): Uint8Array {
    return this.base.copia()
  }
}

// Segundos Unix -> "2026-11-27T16:49:05" en hora local.
function fechaLocal(segundos: number): string {
  const f = new Date(segundos * 1000)
  const dos = (n: number) => String(n).padStart(2, '0')
  return `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}T${dos(f.getHours())}:${dos(f.getMinutes())}:${dos(f.getSeconds())}`
}
