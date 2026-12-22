// Agente simulado: se conecta y manda los mismos mensajes que la extensión.
import WebSocket from 'ws'

const HEARTBEAT_MS = 5000   // igual que la extensión
export const ESPERA_MAXIMA_MS = 5000

// `chat`: si ya tenía un chat abierto (reconexión), entra Atendiendo.
export function conectarAgente(puerto, nombre, chat = null) {
  return new Promise((listo, fallo) => {
    const ws = new WebSocket(`ws://127.0.0.1:${puerto}`)
    const pendientes = new Set() // esperas de un cambio de presencia
    let heartbeat
    let cierreEsperado = false

    const agente = {
      nombre,
      id: null,          // id que le da el servidor
      seCayo: false,     // true si la conexión se cerró sin que la prueba lo pidiera
      enviar: (mensaje) => ws.send(JSON.stringify({ agent: nombre, ...mensaje })),
      atender: (contacto) => agente.enviar({ type: 'ATTENDING', contact: contacto }),
      disponible: () => agente.enviar({ type: 'AVAILABLE' }),

      // Espera a que ESTE agente vea a `otro` con ese estado y chat.
      // Devuelve la hora en que lo vio, o null si se agotó el tiempo.
      esperarVer(otro, estado, contacto = null) {
        return new Promise((ver) => {
          const espera = { otro, estado, contacto, terminar }
          const limite = setTimeout(() => terminar(null), ESPERA_MAXIMA_MS)
          function terminar(hora) {
            clearTimeout(limite)
            pendientes.delete(espera)
            ver(hora)
          }
          pendientes.add(espera)
        })
      },

      cerrar() { cierreEsperado = true; ws.close() },
      cortar() { cierreEsperado = true; ws.terminate() }, // de golpe, sin despedirse
    }

    ws.on('open', () => {
      if (chat) agente.atender(chat)
      else agente.disponible()
      heartbeat = setInterval(() => agente.enviar({ type: 'HEARTBEAT' }), HEARTBEAT_MS)
    })

    ws.on('message', (texto) => {
      const hora = performance.now()
      const mensaje = JSON.parse(texto)
      if (mensaje.type === 'SERVER_INFO') {
        agente.id = mensaje.agents.find((a) => a.name === nombre)?.id
        listo(agente)
      }
      if (mensaje.type !== 'PRESENCE_UPDATE') return
      for (const p of [...pendientes]) {
        const visto = mensaje.agents.find((a) => a.name === p.otro)
        if (visto?.status === p.estado && visto.contact === p.contacto) p.terminar(hora)
      }
    })

    ws.on('close', () => {
      clearInterval(heartbeat)
      if (!cierreEsperado) agente.seCayo = true
      fallo(new Error(`${nombre} no pudo conectarse`)) // no hace nada si ya estaba conectado
    })
    ws.on('error', fallo)
  })
}
