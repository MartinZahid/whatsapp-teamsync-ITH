// CAPA 1 · TRANSPORTE — clave compartida de la extensión (CLAVE_EXTENSION).
//
// GUÍA DE LECTURA:
//   Cuando el servidor se publica en internet, el WebSocket y GET /api/agentes
//   quedan accesibles para cualquiera. La clave evita que alguien sin ella se
//   haga pasar por un agente. La extensión la manda en la URL: `?clave=...`.
//   - Sin CLAVE_EXTENSION (uso local), no se pide clave: todo funciona como antes.
//   - La comparación es en tiempo constante (no revela cuántos caracteres acertó).
//   - origenPermitido(): los navegadores SIEMPRE mandan "Origin". Solo se acepta
//     el de una extensión de Chrome; una página web (https://...) queda fuera.
//     Sin "Origin" (clientes que no son navegador) decide la clave.

import { createHash, timingSafeEqual } from 'node:crypto'

export type VerificarClave = (recibida: string | null) => boolean

export function crearVerificadorClave(clave: string | undefined): VerificarClave {
  if (!clave) return () => true // sin clave configurada: uso local, como antes
  const esperada = resumen(clave)
  return (recibida) => recibida !== null && timingSafeEqual(resumen(recibida), esperada)
}

export function origenPermitido(origen: string | undefined): boolean {
  return origen === undefined || origen.startsWith('chrome-extension://')
}

// sha256 iguala la longitud de las dos claves (timingSafeEqual lo exige).
function resumen(texto: string): Buffer {
  return createHash('sha256').update(texto).digest()
}
