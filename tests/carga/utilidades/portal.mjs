// Consultas al portal (las mismas que hace la página) midiendo cuánto tardan.
export async function consultarPortal(servidor, ruta, datos) {
  const inicio = performance.now()
  const { status, body } = await servidor.json(ruta)
  datos.tiemposHttp.push(performance.now() - inicio)
  if (status !== 200) throw new Error(`${ruta} respondió ${status}`)
  return body
}

// Cómo ve el portal (pestaña En vivo) a un agente.
export async function verEnPortal(servidor, nombre, datos) {
  const lista = await consultarPortal(servidor, '/api/portal/agentes', datos)
  return lista.find((a) => a.nombre === nombre)
}
