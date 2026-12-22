// Paso 2 (condición 4): se corta la conexión de un agente a medio chat y se
// reconecta. Mientras está fuera, otro agente sigue trabajando.
import { conectarAgente } from '../utilidades/agente.mjs'
import { verEnPortal } from '../utilidades/portal.mjs'
import { cambiar } from './1-carga.mjs'

export async function pasoDesconexion(servidor, agentes, datos) {
  const falla = (texto) => datos.fallas.reconexion.push(texto)
  const [agente, testigo] = agentes
  const contacto = 'Cliente de la desconexión'

  await cambiar(servidor, agente, agentes, datos, 'attending', contacto)
  datos.atenciones.push({ agente: agente.nombre, contacto })

  // 1) Corte de golpe: los demás y el portal deben verlo Desconectado.
  const seFue = testigo.esperarVer(agente.nombre, 'offline')
  agente.cortar()
  if ((await seFue) === null) falla('Los demás no vieron la desconexión')
  if ((await verEnPortal(servidor, agente.nombre, datos)).estado !== 'offline') falla('El portal no mostró la desconexión')

  // 2) Mientras tanto otro agente atiende: esos eventos no se deben perder.
  const conectados = agentes.slice(1)
  const otroContacto = 'Cliente durante la desconexión'
  await cambiar(servidor, testigo, conectados, datos, 'attending', otroContacto)
  datos.atenciones.push({ agente: testigo.nombre, contacto: otroContacto })
  await cambiar(servidor, testigo, conectados, datos, 'available', null)

  // 3) Se reconecta como la extensión: manda el chat que tenía abierto.
  const volvio = testigo.esperarVer(agente.nombre, 'attending', contacto)
  const nuevo = await conectarAgente(servidor.puerto, agente.nombre, contacto)
  agentes[0] = nuevo
  datos.atenciones.push({ agente: nuevo.nombre, contacto })
  if ((await volvio) === null) falla('Los demás no lo vieron regresar a su chat')
  if (nuevo.id !== agente.id) falla('El servidor no recuperó el mismo perfil')
  const enPortal = await verEnPortal(servidor, nuevo.nombre, datos)
  if (enPortal.estado !== 'attending' || enPortal.conversacion !== contacto) falla('El portal no lo mostró de regreso en su chat')

  await cambiar(servidor, nuevo, agentes, datos, 'available', null)
  datos.reconexionRevisada = true
}
