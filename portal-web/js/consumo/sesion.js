// CONSUMO DE LA API — inicio de sesión (server/src/transporte/http/api/sesion.ts).
//
// La sesión viaja en una cookie que el navegador manda solo; este archivo
// nunca la ve (es HttpOnly).

import { pedir } from './comun.js'

const API = '/api/portal/sesion'

// Responde { usuario } o lanza "Correo o contraseña incorrectos".
export function iniciarSesion(correo, contrasena) {
  return pedir('POST', API, { correo, contrasena })
}

// { usuario } (su correo) de la sesión actual.
export function quienSoy() {
  return pedir('GET', API)
}

export function cerrarSesion() {
  return pedir('DELETE', API)
}
