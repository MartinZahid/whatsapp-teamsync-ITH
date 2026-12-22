// Paso 3 (condición 5): descarga el Respaldo y lo compara con lo enviado.
import { consultarPortal } from '../utilidades/portal.mjs'

export async function pasoRegistros(servidor, datos) {
  const { sesiones, eventos } = await consultarPortal(servidor, '/api/portal/respaldo/json', datos)
  const contar = (tipo) => eventos.filter((e) => e.tipo === tipo).length
  const chats = datos.atenciones.length

  // Cuántos registros debe haber de cada cosa. Hay una conexión por agente más
  // la reconexión, y una sola desconexión.
  const esperado = [
    ['sesiones', chats, sesiones.length],
    ['sesiones cerradas', chats, sesiones.filter((s) => s.estado === 'cerrada').length],
    ['eventos chat_start', chats, contar('chat_start')],
    ['eventos chat_end', chats, contar('chat_end')],
    ['eventos connected', datos.agentes + 1, contar('connected')],
    ['eventos disconnected', 1, contar('disconnected')],
  ]
  for (const [que, debe, hay] of esperado) {
    if (hay !== debe) datos.fallas.registros.push(`${que}: se esperaban ${debe} y hay ${hay}`)
  }

  // Y que cada chat esté guardado con su agente y su contacto.
  const clave = (x) => `${x.agente} / ${x.contacto}`
  const guardadas = new Set(sesiones.map(clave))
  for (const a of datos.atenciones) {
    if (!guardadas.has(clave(a))) datos.fallas.registros.push(`Falta la sesión ${clave(a)}`)
  }

  datos.registros = `${sesiones.length} de ${chats} sesiones, ${eventos.length} eventos`
  datos.registrosRevisados = true
}
