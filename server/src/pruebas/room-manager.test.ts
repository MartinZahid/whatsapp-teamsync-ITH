// PRUEBAS UNITARIAS de RoomManager (reglas de negocio RN-01 a RN-07).
//
// GUÍA DE LECTURA:
//   - Se usa `node:test`, que ya viene con Node: no hay que instalar nada.
//   - No se necesita WhatsApp, red ni base de datos. Se usan tres piezas falsas:
//       · conexionFalsa(): un WebSocket que guarda lo que el servidor le envía.
//       · BitacoraFalsa: anota cada llamada a la bitácora (RN-05, RN-06).
//       · reloj: controla Date.now() para "adelantar" el tiempo sin esperar.
//   - Cada prueba arma su propia sala, así no dependen unas de otras.
//   - Se corren con: npm test

import { test, mock, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import type { WebSocket } from 'ws'
import type { Agent, AgentStatus, ServerToClientMessage } from '../../../shared/types.js'
import type { AgenteRegistrado, Bitacora } from '../datos/bitacora.js'
import { RoomManager } from '../logica/room-manager.js'

// --- Piezas falsas ---

// WebSocket falso: readyState 1 = abierto. `enviados` guarda los mensajes recibidos.
interface ConexionFalsa {
  readyState: number
  enviados: ServerToClientMessage[]
  send(texto: string): void
  close(): void
}

function conexionFalsa(): ConexionFalsa {
  return {
    readyState: 1,
    enviados: [],
    send(texto: string) {
      this.enviados.push(JSON.parse(texto))
    },
    close() {
      this.readyState = 3 // cerrado
    }
  }
}

// La sala espera un WebSocket de verdad; la conexión falsa tiene lo que usa.
const comoWs = (c: ConexionFalsa) => c as unknown as WebSocket

// Bitácora falsa: guarda en `llamadas` cada cosa que la sala le reporta.
class BitacoraFalsa implements Bitacora {
  llamadas: string[] = []
  constructor(private readonly registrados: AgenteRegistrado[] | null = null) {}

  agentesRegistrados(): AgenteRegistrado[] | null {
    return this.registrados
  }
  agenteConectado(agente: Agent): void {
    this.llamadas.push(`conectado ${agente.name}`)
  }
  cambioDeEstado(agente: Agent, antes: AgentStatus, chatAntes: string | null): void {
    this.llamadas.push(
      `${agente.name}: ${antes}${chatAntes ? ` (${chatAntes})` : ''} -> ${agente.status}${agente.contact ? ` (${agente.contact})` : ''}`
    )
  }
  ayuda(agente: Agent, solicita: boolean): void {
    this.llamadas.push(`${agente.name}: ${solicita ? 'pide ayuda' : 'cancela ayuda'}`)
  }
  duplicidad(agentes: Agent[]): void {
    this.llamadas.push(`duplicidad: ${agentes.map((a) => a.name).join(', ')}`)
  }
  bajaAgente(agente: Agent): void {
    this.llamadas.push(`baja ${agente.name}`)
  }
  atencionInactiva(agente: Agent, desde: number): void {
    this.llamadas.push(`${agente.name}: inactiva desde ${desde}`)
  }
  atencionReanudada(agente: Agent): void {
    this.llamadas.push(`${agente.name}: reanuda`)
  }
}

// --- Reloj controlado y consola en silencio ---

let tiempo = 0
const avanzar = (ms: number) => {
  tiempo += ms
}

beforeEach(() => {
  tiempo = 1_000_000
  mock.method(Date, 'now', () => tiempo)
  mock.method(console, 'log', () => {}) // la sala escribe mucho en consola
})

afterEach(() => {
  mock.restoreAll()
})

// --- Ayudas para escribir las pruebas más cortas ---

// Crea una sala y conecta a los agentes dados. Devuelve sus ids y conexiones.
function sala(nombres: string[], bitacora = new BitacoraFalsa()) {
  const room = new RoomManager(bitacora)
  const id: Record<string, string> = {}
  const ws: Record<string, ConexionFalsa> = {}
  for (const nombre of nombres) {
    ws[nombre] = conexionFalsa()
    id[nombre] = room.register(comoWs(ws[nombre]), nombre)!
  }
  const agente = (nombre: string) => room.getAllAgents().find((a) => a.name === nombre)!
  return { room, id, ws, agente, bitacora }
}

// Alertas de duplicidad que recibió una conexión.
const alertas = (c: ConexionFalsa) => c.enviados.filter((m) => m.type === 'DUPLICATE_ALERT')

// ======================= RN-01: Atendiendo =======================

test('RN-01: al abrir un chat pasa a Atendiendo y arranca el cronómetro', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })

  assert.equal(agente('Ana').status, 'attending')
  assert.equal(agente('Ana').contact, 'Juan Pérez')
  assert.equal(agente('Ana').attendingSince, tiempo)
})

test('RN-01: un chat sin nombre de contacto se ignora', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: '   ' })

  assert.equal(agente('Ana').status, 'available')
  assert.equal(agente('Ana').contact, null)
})

test('RN-01: el cronómetro sigue en el mismo chat y se reinicia al cambiar de chat', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  const inicio = tiempo

  avanzar(30_000)
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  assert.equal(agente('Ana').attendingSince, inicio)

  avanzar(30_000)
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'María López' })
  assert.equal(agente('Ana').attendingSince, tiempo)
})

// ======================= RN-02: Disponible =======================

test('RN-02: un agente nuevo entra como Disponible', () => {
  const { agente } = sala(['Ana'])
  assert.equal(agente('Ana').status, 'available')
})

test('RN-02: al quedar Disponible se limpian el chat y el cronómetro', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'AVAILABLE', agent: 'Ana' })

  assert.equal(agente('Ana').status, 'available')
  assert.equal(agente('Ana').contact, null)
  assert.equal(agente('Ana').attendingSince, null)
})

// ======================= RN-03: Pausa y ayuda =======================

test('RN-03: la pausa manual pasa a Pausado', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'PAUSED', agent: 'Ana' })
  assert.equal(agente('Ana').status, 'paused')
})

test('RN-03: pedir y cancelar ayuda no cambia el estado', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })

  room.handleMessage(id.Ana, { type: 'HELP_REQUEST', agent: 'Ana', requesting: true })
  assert.equal(agente('Ana').requesting, true)
  assert.equal(agente('Ana').status, 'attending')

  room.handleMessage(id.Ana, { type: 'HELP_REQUEST', agent: 'Ana', requesting: false })
  assert.equal(agente('Ana').requesting, false)
  assert.equal(agente('Ana').status, 'attending')
})

// ======================= RN-04: Desconectado =======================

test('RN-04: con 10 s sin heartbeat sigue conectado', () => {
  const { room, agente } = sala(['Ana'])
  avanzar(10_000)
  room.checkHeartbeats()
  assert.equal(agente('Ana').status, 'available')
})

test('RN-04: con 16 s sin heartbeat pasa a Desconectado y pierde la ayuda pendiente', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'HELP_REQUEST', agent: 'Ana', requesting: true })

  avanzar(16_000)
  room.checkHeartbeats()

  assert.equal(agente('Ana').status, 'offline')
  assert.equal(agente('Ana').requesting, false)
})

test('RN-04: el heartbeat mantiene conectado al agente', () => {
  const { room, id, agente } = sala(['Ana'])
  for (let i = 0; i < 6; i++) {
    avanzar(5_000)
    room.handleMessage(id.Ana, { type: 'HEARTBEAT', agent: 'Ana' })
    room.checkHeartbeats()
  }
  assert.equal(agente('Ana').status, 'available')
})

test('RN-04: al cerrarse la conexión pasa a Desconectado', () => {
  const { room, id, ws, agente } = sala(['Ana'])
  room.disconnect(id.Ana, comoWs(ws.Ana))
  assert.equal(agente('Ana').status, 'offline')
})

test('RN-04: cerrar una conexión vieja no desconecta al agente que ya se reconectó', () => {
  const { room, id, ws, agente } = sala(['Ana'])
  const nueva = conexionFalsa()
  assert.equal(room.register(comoWs(nueva), 'Ana'), id.Ana) // conserva su id

  room.disconnect(id.Ana, comoWs(ws.Ana))
  assert.equal(agente('Ana').status, 'available')
})

test('RN-04: si el agente entra desde otro navegador, la conexión vieja recibe REPLACED', () => {
  const { room, ws } = sala(['Ana'])
  room.register(comoWs(conexionFalsa()), 'Ana')

  const error = ws.Ana.enviados.find((m) => m.type === 'ERROR')
  assert.ok(error && error.type === 'ERROR')
  assert.equal(error.code, 'REPLACED')
  assert.equal(ws.Ana.readyState, 3) // la vieja quedó cerrada
})

// ======================= RN-05 y RN-06: Bitácora y sesiones =======================

test('RN-05: cada cambio de estado se registra en la bitácora con el estado anterior', () => {
  const { room, id, bitacora } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'PAUSED', agent: 'Ana' })
  room.handleMessage(id.Ana, { type: 'OFFLINE', agent: 'Ana' })

  assert.deepEqual(bitacora.llamadas, [
    'conectado Ana',
    'Ana: available -> attending (Juan Pérez)',
    'Ana: attending (Juan Pérez) -> paused',
    'Ana: paused -> offline'
  ])
})

test('RN-05: la ayuda se registra una sola vez aunque se repita el mensaje', () => {
  const { room, id, bitacora } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'HELP_REQUEST', agent: 'Ana', requesting: true })
  room.handleMessage(id.Ana, { type: 'HELP_REQUEST', agent: 'Ana', requesting: true })

  assert.equal(bitacora.llamadas.filter((l) => l === 'Ana: pide ayuda').length, 1)
})

test('RN-06: al cambiar de chat se informa el chat anterior para cerrar su sesión', () => {
  const { room, id, bitacora } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'María López' })

  assert.equal(bitacora.llamadas.at(-1), 'Ana: attending (Juan Pérez) -> attending (María López)')
})

// ======================= RN-07: Duplicidad =======================

test('RN-07: dos agentes con el mismo chat abierto, sin escribir, no generan alerta', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 0)
  assert.equal(alertas(ws.Luis).length, 0)
})

test('RN-07: si los dos escriben en el mismo chat, la alerta llega solo a ellos', () => {
  const { room, id, ws, bitacora } = sala(['Ana', 'Luis', 'Pedro'])
  // Mismo chat escrito distinto: se compara normalizado.
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'juan  pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'juan  pérez' })

  assert.equal(alertas(ws.Ana).length, 1)
  assert.equal(alertas(ws.Luis).length, 1)
  assert.equal(alertas(ws.Pedro).length, 0)

  const alerta = alertas(ws.Ana)[0]
  assert.ok(alerta.type === 'DUPLICATE_ALERT')
  assert.deepEqual(alerta.agents.map((a) => a.name), ['Luis', 'Ana'])
  assert.ok(bitacora.llamadas.includes('duplicidad: Luis, Ana'))
})

test('RN-07: volver a escribir en el mismo chat no repite la alerta', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 1)
  assert.equal(alertas(ws.Luis).length, 1)
})

test('RN-07: escribir en un chat distinto al que tiene abierto no cuenta', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'María López' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 0)
  assert.equal(alertas(ws.Luis).length, 0)
})

test('RN-07: escribir con 3 s de diferencia es "a la vez": sí avisa', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  avanzar(3_000)
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 1)
  assert.equal(alertas(ws.Luis).length, 1)
})

test('RN-07: escribir con 10 s de diferencia no es "a la vez": no avisa', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  avanzar(10_000)
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 0)
  assert.equal(alertas(ws.Luis).length, 0)
})

test('RN-07: quien escribió hace rato y solo dejó el chat abierto no cuenta', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })

  avanzar(3 * 60_000) // Ana ya no escribe, pero sigue con el chat abierto
  room.handleMessage(id.Ana, { type: 'HEARTBEAT', agent: 'Ana' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Ana).length, 0)
  assert.equal(alertas(ws.Luis).length, 0)
})

test('RN-07: si los dos siguen escribiendo, el aviso sale una sola vez en ese chat', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  for (let minuto = 0; minuto < 5; minuto++) {
    room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
    room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })
    avanzar(60_000)
    room.handleMessage(id.Ana, { type: 'HEARTBEAT', agent: 'Ana' })
    room.handleMessage(id.Luis, { type: 'HEARTBEAT', agent: 'Luis' })
  }
  assert.equal(alertas(ws.Ana).length, 1)
  assert.equal(alertas(ws.Luis).length, 1)
})

test('RN-07: si uno cambia de chat y vuelven a coincidir, se avisa de nuevo', () => {
  const { room, id, ws } = sala(['Ana', 'Luis'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'María López' })
  room.handleMessage(id.Luis, { type: 'ATTENDING', agent: 'Luis', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Luis, { type: 'WRITING', agent: 'Luis', contact: 'Juan Pérez' })

  assert.equal(alertas(ws.Luis).length, 2)
})

// ======================= Inactividad: chat abierto sin escribir =======================

// Mantiene vivo al agente (heartbeat) mientras avanza el reloj de minuto en minuto.
function esperarMinutos(room: RoomManager, idAgente: string, nombre: string, minutos: number) {
  for (let i = 0; i < minutos; i++) {
    avanzar(60_000)
    room.handleMessage(idAgente, { type: 'HEARTBEAT', agent: nombre })
    room.checkHeartbeats()
  }
}

test('Inactividad: 15 min sin escribir deja de contar, pero el agente sigue viéndose Atendiendo', () => {
  const { room, id, agente, bitacora } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  const ultimaEscritura = tiempo

  esperarMinutos(room, id.Ana, 'Ana', 14)
  assert.equal(agente('Ana').inactiveSince ?? null, null)

  esperarMinutos(room, id.Ana, 'Ana', 2)
  assert.equal(agente('Ana').status, 'attending') // lo que ve el agente no cambia
  assert.equal(agente('Ana').inactiveSince, ultimaEscritura)
  assert.ok(bitacora.llamadas.includes(`Ana: inactiva desde ${ultimaEscritura}`))
})

test('Inactividad: al volver a escribir en el mismo chat la atención vuelve a contar', () => {
  const { room, id, agente, bitacora } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  esperarMinutos(room, id.Ana, 'Ana', 16)
  assert.ok(agente('Ana').inactiveSince)

  room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  assert.equal(agente('Ana').inactiveSince, null)
  assert.equal(bitacora.llamadas.at(-1), 'Ana: reanuda')
})

test('Inactividad: escribir cada pocos minutos la mantiene activa', () => {
  const { room, id, agente } = sala(['Ana'])
  room.handleMessage(id.Ana, { type: 'ATTENDING', agent: 'Ana', contact: 'Juan Pérez' })
  for (let i = 0; i < 6; i++) {
    esperarMinutos(room, id.Ana, 'Ana', 10)
    room.handleMessage(id.Ana, { type: 'WRITING', agent: 'Ana', contact: 'Juan Pérez' })
  }
  assert.equal(agente('Ana').inactiveSince ?? null, null)
})

// ======================= Agentes dados de alta =======================

test('Alta: con base, los agentes registrados aparecen como Desconectados al arrancar', () => {
  const room = new RoomManager(new BitacoraFalsa([{ agentId: '1', name: 'Ana' }]))
  const [ana] = room.getAllAgents()
  assert.equal(ana.name, 'Ana')
  assert.equal(ana.status, 'offline')
})

test('Alta: con base, un nombre que no está dado de alta se rechaza', () => {
  const room = new RoomManager(new BitacoraFalsa([{ agentId: '1', name: 'Ana' }]))
  assert.equal(room.register(comoWs(conexionFalsa()), 'Intruso'), null)
  assert.equal(room.register(comoWs(conexionFalsa()), 'Ana'), '1')
})
