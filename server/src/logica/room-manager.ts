// Gestión de la sala de presencia: registro de agentes y difusión del estado.
//
// GUÍA DE LECTURA — el corazón del servidor:
//   Este es el único archivo con una CLASE (`RoomManager`). La clase agrupa
//   datos (los Map de abajo) y las acciones que los modifican (métodos).
//   El servidor crea UNA instancia y la comparte entre todas las conexiones.
//
//   Flujo general:
//     1. Un cliente se conecta y se identifica  -> register()
//     2. Envía mensajes (atiende, pausa, etc.)  -> handleMessage()
//     3. Al cerrar la pestaña                   -> disconnect()
//     4. Si deja de dar señal (heartbeat)       -> checkHeartbeats()
//     5. Duplicidad (RN-07): cuando DOS agentes ESCRIBEN en el mismo chat al
//        mismo tiempo (menos de 5 s) -> alertDuplicate() (una vez por chat)
//   Cada cambio termina llamando a broadcastPresence(), que reenvía la lista
//   completa de agentes a TODOS los conectados.

import { WebSocket } from 'ws'
import {
  Agent,
  AgentStatus,
  ClientToServerMessage,
  DuplicateAlertMessage,
  ServerToClientMessage,
  normalizeContact
} from '../../../shared/types.js'
import { APP_VERSION } from '../../../shared/version.js'
import { BitacoraNula, type Bitacora } from '../datos/bitacora.js'

// Tiempo sin señal tras el cual un agente se considera desconectado (RN-04).
// La extensión manda señal cada 5 s mientras WhatsApp está abierto.
const HEARTBEAT_TIMEOUT_MS = 60000

// Duplicidad (RN-07): solo cuenta si el otro agente escribió en los últimos
// 5 s, es decir, si están escribiendo AL MISMO TIEMPO. Mientras alguien teclea,
// la extensión avisa cada 2 s, así que su última escritura nunca tiene más de 2 s.
const VENTANA_DUPLICIDAD_MS = 5 * 1000

// `Map<clave, valor>` = diccionario: busca por clave en tiempo constante.
// Aquí la clave es el id interno del agente.
export class RoomManager {
  // Agentes registrados, indexados por su id interno.
  // `private` = estos datos solo se usan dentro de la clase.
  private agents = new Map<string, Agent>()
  // Conexión WebSocket de cada agente, indexada por su id interno.
  private connections = new Map<string, WebSocket>()
  // En qué chat ya ESCRIBIÓ cada agente (nombre normalizado). Se borra al
  // cambiar de chat o de estado. Sirve para la duplicidad (RN-07).
  private escribioEn = new Map<string, string>()
  // Chat en el que ya se le avisó de duplicidad a cada agente: no se repite
  // mientras siga en ese chat. Se borra al cambiar de chat o de estado.
  private alertadoEn = new Map<string, string>()
  // Cuándo escribió por última vez cada agente en el chat que atiende (ms).
  // Al abrir un chat empieza a contar desde ese momento.
  private ultimaEscritura = new Map<string, number>()

  // La bitácora se recibe desde fuera (server.ts). Si no se da, no se guarda nada.
  // Si hay base, solo pueden conectarse los agentes dados de alta en ella.
  private readonly restringido: boolean

  // `msSinEscribir`: tras ese tiempo sin escribir, la atención deja de contar
  // (en la base) aunque el chat siga abierto. 0 = desactivado.
  constructor(
    private readonly bitacora: Bitacora = new BitacoraNula(),
    private readonly msSinEscribir: number = 15 * 60 * 1000
  ) {
    // Al arrancar se cargan los agentes de la base como Desconectados, así la
    // lista de presencia muestra a TODO el equipo aunque nadie se haya conectado.
    const registrados = bitacora.agentesRegistrados()
    this.restringido = registrados !== null
    for (const { agentId, name } of registrados ?? []) {
      this.agents.set(agentId, {
        id: agentId,
        name,
        status: 'offline',
        contact: null,
        lastSeen: 0,
        requesting: false,
        attendingSince: null
      })
    }
    if (registrados) console.log(`[Servidor] ${registrados.length} agentes cargados de la base`)
  }

  // Registra una conexión y devuelve el id del agente. Si ya existe un agente
  // con el mismo nombre, reutiliza su registro (reconexión) para que conserve
  // su identidad. No difunde nada: el mensaje que identificó al agente se
  // procesa justo después con handleMessage() y ese ya difunde el estado real.
  // Devuelve null si hay base y el nombre no está dado de alta.
  register(ws: WebSocket, name: string): string | null {
    const existing = this.getAllAgents().find((a) => a.name === name) ?? this.cargarDeLaBase(name)
    if (!existing && this.restringido) {
      console.log(`[Servidor] Rechazado: "${name}" no está dado de alta`)
      return null
    }

    if (existing) {
      const previous = this.connections.get(existing.id)
      if (previous && previous !== ws && previous.readyState === WebSocket.OPEN) {
        // El mismo nombre entró desde otro navegador. Avisamos a la conexión
        // vieja para que NO intente reconectarse (si no, se tumban en bucle).
        this.send(previous, {
          type: 'ERROR',
          code: 'REPLACED',
          message: 'Este agente se conectó desde otro navegador'
        })
        previous.close()
      }
      this.connections.set(existing.id, ws)
      existing.lastSeen = Date.now()
      console.log(`[Servidor] Agente conectado: ${name}`)
      this.bitacora.agenteConectado(existing)
      return existing.id
    }

    const id = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    this.connections.set(id, ws)
    const agent: Agent = {
      id,
      name,
      status: 'available',
      contact: null,
      lastSeen: Date.now(),
      requesting: false,
      attendingSince: null
    }
    this.agents.set(id, agent)
    console.log(`[Servidor] Agente registrado: ${name}`)
    this.bitacora.agenteConectado(agent)
    return id
  }

  // Cambia el estado de un agente y lleva el cronómetro de atención
  // (`attendingSince`): arranca al empezar a atender un chat y se limpia al salir.
  private setStatus(agent: Agent, status: AgentStatus, contact: string | null = null, reason?: string): void {
    const before = agent.status
    const contactBefore = agent.contact
    const sameChat = agent.status === 'attending' && status === 'attending' && agent.contact === contact
    // Si deja el chat (o cambia a otro), ya no cuenta que haya escrito en él.
    if (!sameChat) {
      this.escribioEn.delete(agent.id)
      this.alertadoEn.delete(agent.id)
    }
    agent.status = status
    agent.contact = contact
    if (status !== 'attending') agent.attendingSince = null
    else if (!sameChat || agent.attendingSince === null) agent.attendingSince = Date.now()
    // Chat nuevo (o deja de atender): el reloj de "sin escribir" vuelve a empezar.
    if (!sameChat) {
      agent.inactiveSince = null
      if (status === 'attending') this.ultimaEscritura.set(agent.id, Date.now())
      else this.ultimaEscritura.delete(agent.id)
    }
    this.bitacora.cambioDeEstado(agent, before, contactBefore, reason)
  }

  // Pasa a Desconectado. Una ayuda pendiente no sobrevive a una desconexión.
  // La bitácora registra `disconnected` con el motivo.
  private goOffline(agent: Agent, reason: string): void {
    this.setStatus(agent, 'offline', null, reason)
    agent.requesting = false
    console.log(`[Servidor] ${agent.name} desconectado (${reason})`)
  }

  // Procesa un mensaje del agente y actualiza su estado.
  handleMessage(agentId: string, message: ClientToServerMessage): void {
    const agent = this.agents.get(agentId)
    if (!agent) return

    // Cualquier mensaje cuenta como señal de actividad.
    agent.lastSeen = Date.now()

    // `switch` sobre `type`: en cada caso TypeScript ya sabe qué campos trae.
    switch (message.type) {
      case 'ATTENDING': {
        // Sin nombre de contacto no hay chat que atender: se ignora el mensaje.
        if (typeof message.contact !== 'string' || !message.contact.trim()) return
        const sameChat = agent.status === 'attending' && agent.contact === message.contact
        this.setStatus(agent, 'attending', message.contact)
        this.broadcastPresence()
        // Abrir un chat ya NO es duplicidad: solo cuenta al escribir (WRITING).
        if (!sameChat) console.log(`[Servidor] ${agent.name} atiende: ${message.contact}`)
        return
      }
      case 'WRITING':
        if (this.escribeEnSuChat(agent, message.contact)) {
          this.ultimaEscritura.set(agent.id, Date.now())
          // Estaba inactivo y volvió a escribir: la atención vuelve a contar.
          if (agent.inactiveSince) {
            agent.inactiveSince = null
            this.bitacora.atencionReanudada(agent)
            console.log(`[Servidor] ${agent.name} vuelve a escribir en: ${agent.contact}`)
          }
          this.escribioEn.set(agent.id, normalizeContact(agent.contact!))
          this.alertDuplicate(agent)
        }
        return
      case 'AVAILABLE':
        this.setStatus(agent, 'available')
        console.log(`[Servidor] ${agent.name} disponible`)
        break
      case 'PAUSED':
        this.setStatus(agent, 'paused')
        console.log(`[Servidor] ${agent.name} en pausa`)
        break
      case 'OFFLINE':
        this.goOffline(agent, 'manual')
        break
      case 'HELP_REQUEST':
        // Solicita o cancela ayuda SIN tocar el estado.
        if (agent.requesting !== message.requesting) this.bitacora.ayuda(agent, message.requesting)
        agent.requesting = message.requesting
        console.log(
          `[Servidor] ${agent.name} ${message.requesting ? 'solicita ayuda' : 'cancela la solicitud de ayuda'}`
        )
        break
      default:
        // HEARTBEAT (u otro) solo actualiza la actividad.
        return
    }

    this.broadcastPresence()
  }

  // Agrega a la presencia un agente recién dado de alta (o reactivado) desde
  // el portal, como Desconectado, y avisa a todos.
  agregarAgente(name: string): void {
    if (this.getAllAgents().some((a) => a.name === name)) return
    if (this.cargarDeLaBase(name)) this.broadcastPresence()
  }

  // Busca en la base un agente que se dio de alta después de arrancar el
  // servidor (p. ej. desde el dashboard) y lo agrega a la sala como Desconectado.
  private cargarDeLaBase(name: string): Agent | undefined {
    if (!this.restringido) return undefined
    const fila = this.bitacora.agentesRegistrados()?.find((a) => a.name === name)
    if (!fila) return undefined
    const agent: Agent = {
      id: fila.agentId,
      name,
      status: 'offline',
      contact: null,
      lastSeen: 0,
      requesting: false,
      attendingSince: null
    }
    this.agents.set(agent.id, agent)
    return agent
  }

  // Baja de un agente (ADR-001: la pide el dashboard, NO la extensión).
  // Cierra su conexión si estaba conectado y lo quita de la presencia.
  darDeBaja(name: string): boolean {
    const agent = this.getAllAgents().find((a) => a.name === name)
    if (!agent) return false
    const ws = this.connections.get(agent.id)
    this.connections.delete(agent.id)
    if (agent.status !== 'offline') this.goOffline(agent, 'baja del agente')
    this.bitacora.bajaAgente(agent)
    this.agents.delete(agent.id)
    this.escribioEn.delete(agent.id)
    this.alertadoEn.delete(agent.id)
    this.ultimaEscritura.delete(agent.id)
    ws?.close()
    console.log(`[Servidor] Agente dado de baja: ${agent.name}`)
    this.broadcastPresence()
    return true
  }

  // Al detener el servidor: deja a todos Desconectados para que la bitácora
  // cierre las sesiones abiertas con la hora real (si no, quedan 'open').
  apagar(): void {
    for (const agent of this.agents.values()) {
      if (agent.status !== 'offline') this.goOffline(agent, 'servidor detenido')
    }
  }

  // true si el aviso de escritura es del chat que el servidor sabe que tiene abierto.
  private escribeEnSuChat(agent: Agent, contact: unknown): boolean {
    if (typeof contact !== 'string' || agent.status !== 'attending' || !agent.contact) return false
    const key = normalizeContact(agent.contact)
    return key !== '' && normalizeContact(contact) === key
  }

  // Los OTROS agentes que tienen abierto el mismo chat y escribieron en él
  // HACE POCO (VENTANA_DUPLICIDAD_MS). Quien escribió hace rato y dejó el chat
  // abierto ya no cuenta.
  private otrosQueEscribieron(agent: Agent): Agent[] {
    const key = this.escribioEn.get(agent.id)
    if (!key) return []
    const ahora = Date.now()
    return this.getAllAgents().filter(
      (other) =>
        other.id !== agent.id &&
        other.status === 'attending' &&
        this.escribioEn.get(other.id) === key &&
        ahora - (this.ultimaEscritura.get(other.id) ?? 0) < VENTANA_DUPLICIDAD_MS
    )
  }

  // RN-07: dos o más agentes ESCRIBIERON en el mismo chat. Avisa SOLO a ellos,
  // y una sola vez por chat (si ya se le avisó en este chat, no se repite).
  private alertDuplicate(agent: Agent): void {
    const key = this.escribioEn.get(agent.id)
    if (!key || this.alertadoEn.get(agent.id) === key) return
    const others = this.otrosQueEscribieron(agent)
    if (others.length === 0 || !agent.contact) return

    const involucrados = [agent, ...others]
    const alert: DuplicateAlertMessage = {
      type: 'DUPLICATE_ALERT',
      contact: agent.contact,
      agents: involucrados.map((a) => ({ id: a.id, name: a.name })),
      at: Date.now()
    }
    console.log(
      `[Servidor] Atención duplicada en "${agent.contact}": ${alert.agents.map((a) => a.name).join(', ')}`
    )
    this.bitacora.duplicidad(involucrados)
    for (const a of involucrados) {
      this.alertadoEn.set(a.id, normalizeContact(agent.contact))
      this.sendTo(a.id, alert)
    }
  }

  // Marca al agente como desconectado cuando se cierra SU conexión actual.
  disconnect(agentId: string, ws: WebSocket): void {
    // Si ya hay otra conexión (reconexión o reemplazo), esta no cuenta.
    if (this.connections.get(agentId) !== ws) return

    this.connections.delete(agentId)
    const agent = this.agents.get(agentId)
    if (agent && agent.status !== 'offline') {
      this.goOffline(agent, 'conexión cerrada')
      agent.lastSeen = Date.now()
      this.broadcastPresence()
    }
  }

  // Marca como desconectados a los agentes que llevan mucho tiempo sin dar señal.
  // Si después vuelve a llegar un heartbeat, la extensión nota la diferencia en
  // la presencia y reenvía su estado (ver service-worker.ts).
  checkHeartbeats(): void {
    const now = Date.now()
    let changed = false
    for (const agent of this.agents.values()) {
      if (agent.status !== 'offline' && now - agent.lastSeen > HEARTBEAT_TIMEOUT_MS) {
        this.goOffline(agent, 'sin heartbeat')
        changed = true
      } else if (this.msSinEscribir > 0 && agent.status === 'attending' && !agent.inactiveSince) {
        // Chat abierto pero sin escribir: la atención deja de contar en la base.
        // El agente no ve nada (su estado y su cronómetro siguen igual).
        const ultima = this.ultimaEscritura.get(agent.id) ?? agent.attendingSince ?? now
        if (now - ultima > this.msSinEscribir) {
          agent.inactiveSince = ultima
          this.bitacora.atencionInactiva(agent, ultima)
          console.log(`[Servidor] ${agent.name} sin escribir en "${agent.contact}": la atención deja de contar`)
        }
      }
    }
    if (changed) this.broadcastPresence()
  }

  // Lista de agentes para enviar al cliente.
  getAllAgents(): Agent[] {
    return Array.from(this.agents.values())
  }

  // Envía la versión y la lista de agentes al agente que acaba de entrar.
  sendInitialState(agentId: string): void {
    const ws = this.connections.get(agentId)
    if (ws) this.send(ws, { type: 'SERVER_INFO', version: APP_VERSION, agents: this.getAllAgents() })
  }

  // Envía la lista completa de agentes a todos los conectados.
  private broadcastPresence(): void {
    this.sendToAll({ type: 'PRESENCE_UPDATE', agents: this.getAllAgents() })
  }

  // Envía un mensaje a UN agente (si está conectado).
  private sendTo(agentId: string, message: ServerToClientMessage): void {
    const ws = this.connections.get(agentId)
    if (ws) this.send(ws, message)
  }

  private sendToAll(message: ServerToClientMessage): void {
    for (const ws of this.connections.values()) this.send(ws, message)
  }

  private send(ws: WebSocket, message: ServerToClientMessage): void {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
  }
}