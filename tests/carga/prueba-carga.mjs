// Prueba de rendimiento y carga (actividad 14, semana 14 del cronograma).
//
//   npm run prueba-carga          -> 60 segundos de carga
//   npm run prueba-carga -- 20    -> 20 segundos
//
// GUÍA DE LECTURA:
//   1. Levanta el servidor real en un puerto libre con una base TEMPORAL
//      (la base de verdad no se toca).
//   2. pasos/1-carga.mjs        -> 4 agentes trabajando a la vez
//   3. pasos/2-desconexion.mjs  -> se corta a un agente y se reconecta
//   4. pasos/3-registros.mjs    -> se compara el Respaldo con lo enviado
//   5. utilidades/informe.mjs   -> imprime las 5 condiciones del reporte
import { iniciarServidor } from '../e2e/helpers.mjs'
import { conectarAgente } from './utilidades/agente.mjs'
import { memoriaMB } from './utilidades/memoria.mjs'
import { mostrarInforme } from './utilidades/informe.mjs'
import { pasoCarga } from './pasos/1-carga.mjs'
import { pasoDesconexion } from './pasos/2-desconexion.mjs'
import { pasoRegistros } from './pasos/3-registros.mjs'

const NOMBRES = ['Agente 1', 'Agente 2', 'Agente 3', 'Agente 4']
const segundos = Number(process.argv[2] ?? 60)
if (!(segundos > 0)) {
  console.error('Los segundos deben ser un número mayor que 0. Ejemplo: npm run prueba-carga -- 20')
  process.exit(1)
}

// Lo que se va anotando durante la prueba; al final el informe lo revisa.
const datos = {
  segundos,
  agentes: NOMBRES.length,
  tiemposWs: [],     // ms que tardó cada agente en ver el cambio de otro
  tiemposHttp: [],   // ms que tardó en responder cada consulta del portal
  atenciones: [],    // chats atendidos: { agente, contacto }
  fallas: { conexion: [], presencia: [], reconexion: [], registros: [] },
}

const servidor = await iniciarServidor()
const agentes = []
try {
  for (const [i, nombre] of NOMBRES.entries()) {
    await servidor.altaAgente(String(i + 1), nombre)
    agentes.push(await conectarAgente(servidor.puerto, nombre))
  }
  datos.memoriaInicio = memoriaMB(servidor.proc.pid)

  console.log(`\nPaso 1 de 3: ${agentes.length} agentes trabajando durante ${segundos} s...`)
  await pasoCarga(servidor, agentes, datos)

  console.log('Paso 2 de 3: desconexión forzada y reconexión...')
  await pasoDesconexion(servidor, agentes, datos)

  console.log('Paso 3 de 3: revisando los registros en el Respaldo...')
  await pasoRegistros(servidor, datos)

  datos.memoriaFin = memoriaMB(servidor.proc.pid)
  for (const a of agentes) if (a.seCayo) datos.fallas.conexion.push(`Se cortó la conexión de ${a.nombre}`)
  if (servidor.proc.exitCode !== null) datos.fallas.conexion.push('El servidor se cayó')
} catch (error) {
  // Un error inesperado (p. ej. el servidor se cayó) también es un resultado.
  datos.fallas.conexion.push(`La prueba no terminó: ${error.message}`)
} finally {
  for (const a of agentes) a.cerrar()
  await servidor.detener()
}

process.exitCode = mostrarInforme(datos) ? 0 : 1
