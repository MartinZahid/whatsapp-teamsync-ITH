// Utilidades para las pruebas E2E: servidor real, base temporal y clientes WebSocket.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SERVIDOR = join(RAIZ, 'server/dist/server/src/server.js')

export const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

// Pide al sistema un puerto libre.
export function puertoLibre() {
  return new Promise((res, rej) => {
    const s = createServer()
    s.on('error', rej)
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) })
  })
}

// Repite `fn` hasta que devuelva algo verdadero (o se agote el tiempo).
export async function esperarHasta(fn, { tiempo = 5000, paso = 50 } = {}) {
  const fin = Date.now() + tiempo
  let ultimo
  while (Date.now() < fin) {
    ultimo = await fn()
    if (ultimo) return ultimo
    await dormir(paso)
  }
  throw new Error('esperarHasta: se agotó el tiempo')
}

// Usuario del portal que se crea en cada base de prueba (ADMIN_CORREO).
export const CORREO_PRUEBA = 'prueba@ejemplo.com'
export const CONTRASENA_PRUEBA = 'secreto123'

// Arranca el servidor y, si hay base, inicia sesión en el portal: `get` y `json`
// mandan la cookie salvo que se pida `{ sinSesion: true }`.
// `db`: 'temporal' (base nueva en os.tmpdir()), 'off' o una ruta.
export async function iniciarServidor({ db = 'temporal', env = {} } = {}) {
  const puerto = await puertoLibre()
  const dir = mkdtempSync(join(tmpdir(), 'teamsync-e2e-'))
  const dbPath = db === 'temporal' ? join(dir, 'prueba.db') : db
  let cookie = ''
  const conSesion = (opts = {}) => {
    const { sinSesion, ...resto } = opts
    return sinSesion || !cookie ? resto : { ...resto, headers: { ...(resto.headers ?? {}), cookie } }
  }
  const proc = spawn(process.execPath, [SERVIDOR], {
    cwd: RAIZ,
    env: {
      ...process.env, PORT: String(puerto), HOST: '127.0.0.1', DB_PATH: dbPath,
      ADMIN_CORREO: CORREO_PRUEBA, ADMIN_CONTRASENA: CONTRASENA_PRUEBA, ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  proc.stdout.on('data', (d) => (log += d))
  proc.stderr.on('data', (d) => (log += d))
  const salida = new Promise((r) => proc.once('exit', r))
  const url = `http://127.0.0.1:${puerto}`
  const clientes = new Set()

  const servidor = {
    puerto, url, dir, dbPath, proc, get log() { return log },
    get: (ruta, opts) => fetch(url + ruta, conSesion(opts)),
    async json(ruta, opts) { const r = await fetch(url + ruta, conSesion(opts)); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers } },
    // Inicia sesión (lo hace solo al arrancar) y guarda la cookie.
    async iniciarSesion(correo = CORREO_PRUEBA, contrasena = CONTRASENA_PRUEBA) {
      const r = await fetch(url + '/api/portal/sesion', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo, contrasena }) })
      const sc = r.headers.get('set-cookie')
      if (r.ok && sc) cookie = sc.split(';')[0]
      return r.status
    },
    estado: async () => (await servidor.json('/api/portal/respaldo')).body,
    async altaAgente(empleado, nombre) {
      return servidor.json('/api/portal/agentes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ empleado, nombre }) })
    },
    async cliente(nombre) { const c = await crearCliente(puerto, nombre); clientes.add(c); return c },
    // Apaga con SIGINT (guarda la base) y limpia el directorio temporal.
    async detener({ borrar = true } = {}) {
      for (const c of clientes) c.cerrar()
      if (proc.exitCode === null && proc.signalCode === null) {
        proc.kill('SIGINT')
        const t = setTimeout(() => proc.kill('SIGKILL'), 5000)
        await salida
        clearTimeout(t)
      }
      if (borrar) rmSync(dir, { recursive: true, force: true })
    },
  }
  try {
    await esperarHasta(async () => {
      if (proc.exitCode !== null) throw new Error('El servidor terminó al arrancar:\n' + log)
      try { await fetch(url + '/api/agentes'); return true } catch { return false }
    }, { tiempo: 10000, paso: 100 })
    if (db !== 'off') await servidor.iniciarSesion()
  } catch (e) { await servidor.detener(); throw e }
  return servidor
}

// Cliente WebSocket que se anuncia como AVAILABLE y espera a que quede abierto.
export function crearCliente(puerto, nombre) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${puerto}`)
    const c = {
      nombre, ws,
      enviar: (m) => ws.send(JSON.stringify({ agent: nombre, ...m })),
      cerrar: () => { try { ws.close() } catch { /* ya cerrado */ } },
    }
    ws.once('error', rej)
    ws.once('open', async () => { c.enviar({ type: 'AVAILABLE' }); await dormir(100); res(c) })
  })
}
