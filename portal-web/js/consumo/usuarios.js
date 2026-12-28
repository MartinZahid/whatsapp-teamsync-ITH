// CONSUMO DE LA API — usuarios del portal (server/src/transporte/http/api/usuarios.ts).
// Solo responde al superadministrador; a los demás, 403.

import { pedir } from './comun.js'

const API = '/api/portal/usuarios'
const rutaDe = (correo) => `${API}/${encodeURIComponent(correo)}`

export function listarUsuarios() {
  return pedir('GET', API)
}

export function agregarUsuario(correo, contrasena, rol) {
  return pedir('POST', API, { correo, contrasena, rol })
}

// `cambios` = { rol?, contrasena?, activo? }; lo que no venga no se toca.
export function editarUsuario(correo, cambios) {
  return pedir('PUT', rutaDe(correo), cambios)
}

export function eliminarUsuario(correo) {
  return pedir('DELETE', rutaDe(correo))
}
