// Imprime el resultado y lo guarda en tests/carga/resultados/.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const LIMITE_MS = 1000 // criterio 3 del reporte: 1 segundo o menos
const CARPETA = fileURLToPath(new URL('../resultados/', import.meta.url))

const promedio = (lista) => lista.reduce((suma, n) => suma + n, 0) / lista.length
const maximo = (lista) => lista.reduce((mayor, n) => Math.max(mayor, n), 0)
const ms = (n) => `${n.toFixed(1)} ms`
const mb = (n) => (n == null ? 'no disponible' : `${n.toFixed(0)} MB`)
const tiempos = (lista) =>
  lista.length ? `promedio ${ms(promedio(lista))}, máximo ${ms(maximo(lista))} (${lista.length} mediciones)` : 'sin mediciones'

// Devuelve true si se cumplen las cinco condiciones.
export function mostrarInforme(datos) {
  const { fallas, tiemposWs, tiemposHttp } = datos
  // Si la prueba se interrumpió, los pasos que faltaron no cuentan como cumplidos.
  const rapido = tiemposWs.length > 0 && tiemposHttp.length > 0 && maximo([...tiemposWs, ...tiemposHttp]) <= LIMITE_MS
  const condiciones = [
    ['1. 4 conexiones simultáneas sin caída del servidor', fallas.conexion.length === 0],
    ['2. La presencia se actualiza en los agentes y en el portal', tiemposWs.length > 0 && fallas.presencia.length === 0],
    ['3. Tiempo de respuesta de 1 segundo o menos', rapido],
    ['4. Desconexión forzada y reconexión con su información', Boolean(datos.reconexionRevisada) && fallas.reconexion.length === 0],
    ['5. Sin pérdida de sesiones ni eventos en el Respaldo', Boolean(datos.registrosRevisados) && fallas.registros.length === 0],
  ]
  const todas = condiciones.every(([, cumple]) => cumple)
  const detalles = Object.values(fallas).flat()

  const lineas = [
    'PRUEBA DE RENDIMIENTO Y CARGA - WhatsApp Team Sync',
    `Fecha: ${new Date().toLocaleString('es-MX')}`,
    `Agentes conectados: ${datos.agentes}   Carga: ${datos.segundos} s   Chats atendidos: ${datos.atenciones.length}`,
    '',
    ...condiciones.map(([texto, cumple]) => `[${cumple ? '  CUMPLE ' : 'NO CUMPLE'}] ${texto}`),
    '',
    `WebSocket: ${tiempos(tiemposWs)}`,
    `HTTP:      ${tiempos(tiemposHttp)}`,
    `Registros: ${datos.registros ?? 'no se revisaron'}`,
    `RAM del servidor: ${mb(datos.memoriaInicio)} al inicio, ${mb(datos.memoriaFin)} al final`,
    ...(detalles.length ? ['', 'Fallas:', ...detalles.map((d) => `- ${d}`)] : []),
    '',
    `RESULTADO: ${todas ? 'SATISFACTORIA' : 'NO SATISFACTORIA'}`,
  ]
  const texto = lineas.join('\n')
  console.log(`\n${texto}\n`)

  mkdirSync(CARPETA, { recursive: true })
  const archivo = join(CARPETA, `carga-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.txt`)
  writeFileSync(archivo, texto + '\n')
  console.log(`Guardado en ${archivo}`)
  return todas
}
