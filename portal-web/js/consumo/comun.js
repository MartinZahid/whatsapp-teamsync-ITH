// CONSUMO DE LA API — ayudante que usan todos los archivos de esta carpeta.
//
// pedir() es el ÚNICO lugar del portal que hace `fetch` al servidor.
// Devuelve la respuesta en JSON. Si el servidor responde con error, lanza un
// Error con su mensaje (p. ej. "Ya hay un agente activo llamado ...").
// Si la sesión venció (401) en cualquier página que no sea el login, manda al login.

export async function pedir(metodo, ruta, datos) {
  const respuesta = await fetch(ruta, {
    method: metodo,
    headers: datos ? { 'Content-Type': 'application/json' } : undefined,
    body: datos ? JSON.stringify(datos) : undefined
  })
  if (respuesta.status === 401 && !enLogin()) window.location.href = 'login.html'
  const cuerpo = await respuesta.json().catch(() => ({}))
  if (!respuesta.ok) throw new Error(cuerpo.error || 'No se pudo completar la acción')
  return cuerpo
}

function enLogin() {
  return window.location.pathname === '/' || window.location.pathname.endsWith('login.html')
}
