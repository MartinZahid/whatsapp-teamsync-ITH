// CONSUMO DE LA API — respaldo (server/src/transporte/http/api/respaldo.ts).

import { pedir } from './comun.js'

const API = '/api/portal/respaldo'

// Cifras de la base: { sesiones, eventos, agentes, contactos, ultimoEvento,
// tamanoBytes, archivo, integra }.
export function obtenerEstado() {
  return pedir('GET', API)
}

// Direcciones de las dos descargas: el navegador las baja como archivo.
export const DESCARGA_JSON = `${API}/json`
export const DESCARGA_BASE = `${API}/base`
