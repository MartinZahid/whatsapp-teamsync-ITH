// Paso 1 (condiciones 1, 2 y 3): los agentes abren y dejan chats a la vez.
import { dormir } from '../../e2e/helpers.mjs'
import { ESPERA_MAXIMA_MS } from '../utilidades/agente.mjs'
import { consultarPortal, verEnPortal } from '../utilidades/portal.mjs'

const PAUSA_MS = 500 // entre un cambio y otro

export async function pasoCarga(servidor, agentes, datos) {
  const fin = Date.now() + datos.segundos * 1000
  await Promise.all([
    ...agentes.map((agente) => trabajar(servidor, agente, agentes, datos, fin)),
    supervisor(servidor, datos, fin),
  ])
}

// Un agente: abre un chat, queda disponible y vuelve a empezar.
async function trabajar(servidor, agente, agentes, datos, fin) {
  for (let n = 1; Date.now() < fin; n++) {
    const contacto = `Cliente ${n} de ${agente.nombre}`
    await cambiar(servidor, agente, agentes, datos, 'attending', contacto)
    datos.atenciones.push({ agente: agente.nombre, contacto })
    await dormir(PAUSA_MS)
    await cambiar(servidor, agente, agentes, datos, 'available', null)
    await dormir(PAUSA_MS)
  }
}

// Cambia el estado y mide cuánto tardan los DEMÁS en verlo.
// Después revisa que el portal muestre lo mismo.
export async function cambiar(servidor, agente, agentes, datos, estado, contacto) {
  const otros = agentes.filter((a) => a !== agente)
  const esperas = otros.map((otro) => otro.esperarVer(agente.nombre, estado, contacto))
  const inicio = performance.now()
  if (estado === 'attending') agente.atender(contacto)
  else agente.disponible()

  for (const [i, hora] of (await Promise.all(esperas)).entries()) {
    if (hora === null) datos.fallas.presencia.push(`${otros[i].nombre} no vio a ${agente.nombre} en "${estado}"`)
    datos.tiemposWs.push(hora === null ? ESPERA_MAXIMA_MS : hora - inicio)
  }

  const enPortal = await verEnPortal(servidor, agente.nombre, datos)
  if (enPortal?.estado !== estado || enPortal?.conversacion !== contacto) {
    datos.fallas.presencia.push(`El portal no mostró a ${agente.nombre} en "${estado}"`)
  }
}

// El supervisor con el portal abierto: consulta Historial y Reportes.
async function supervisor(servidor, datos, fin) {
  while (Date.now() < fin) {
    const ahora = Math.floor(Date.now() / 1000)
    await consultarPortal(servidor, '/api/portal/historial/sesiones', datos)
    await consultarPortal(servidor, `/api/portal/reportes?desde=${ahora - 86400}&hasta=${ahora}`, datos)
    await dormir(1000)
  }
}
