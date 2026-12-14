// E2E de la API de Respaldo: servidor real + clientes WebSocket (node:test).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import initSqlJs from 'sql.js'
import { iniciarServidor, esperarHasta, dormir } from './helpers.mjs'

// Ejecuta `fn` con un servidor propio y lo detiene siempre al terminar.
async function conServidor(opts, fn) {
  if (typeof opts === 'function') { fn = opts; opts = {} }
  const srv = await iniciarServidor(opts)
  try { await fn(srv) } finally { await srv.detener() }
}

// Da de alta a Ana y Luis.
async function altaEquipo(srv) {
  assert.equal((await srv.altaAgente('100', 'Ana Torres')).status, 201)
  assert.equal((await srv.altaAgente('200', 'Luis Pérez')).status, 201)
}

// Genera actividad: dos agentes atendiendo al mismo contacto (duplicidad), ayuda, pausa y desconexión.
async function generarActividad(srv) {
  await altaEquipo(srv)
  const ana = await srv.cliente('Ana Torres')
  const luis = await srv.cliente('Luis Pérez')
  ana.enviar({ type: 'ATTENDING', contact: 'Cliente Ñandú' })
  luis.enviar({ type: 'ATTENDING', contact: 'cliente  ñandú' })
  await esperarHasta(async () => (await srv.estado()).sesiones === 2)
  ana.enviar({ type: 'WRITING', contact: 'Cliente Ñandú' })
  luis.enviar({ type: 'WRITING', contact: 'cliente  ñandú' })
  await dormir(200)
  ana.enviar({ type: 'HELP_REQUEST', requesting: true })
  ana.enviar({ type: 'HELP_REQUEST', requesting: false })
  luis.enviar({ type: 'PAUSED', reason: 'comida' })
  ana.enviar({ type: 'AVAILABLE' })
  await dormir(300)
  luis.cerrar()
  await esperarHasta(async () => (await srv.json('/api/portal/respaldo/json')).body.eventos.some((x) => x.tipo === 'disconnected'))
  return { ana, luis }
}

const abrirCopia = async (srv) => {
  const r = await srv.get('/api/portal/respaldo/base')
  const bytes = new Uint8Array(await r.arrayBuffer())
  const SQL = await initSqlJs()
  return { r, bytes, db: new SQL.Database(bytes) }
}

test('alta de agentes responde 201', () => conServidor(async (srv) => {
  const r = await srv.altaAgente('100', 'Ana Torres')
  assert.equal(r.status, 201)
}))

test('estado con base vacía: ceros, íntegra y sin último evento', () => conServidor(async (srv) => {
  const e = await srv.json('/api/portal/respaldo')
  assert.equal(e.status, 200)
  assert.equal(e.body.sesiones, 0)
  assert.equal(e.body.eventos, 0)
  assert.equal(e.body.contactos, 0)
  assert.equal(e.body.integra, true)
  assert.equal(e.body.ultimoEvento, null)
  assert.equal(e.body.archivo, srv.dbPath)
}))

test('con base vacía el JSON no trae sesiones ni eventos y la copia .db es válida', () => conServidor(async (srv) => {
  const j = (await srv.json('/api/portal/respaldo/json')).body
  assert.deepEqual([j.sesiones.length, j.eventos.length], [0, 0])
  const { db } = await abrirCopia(srv)
  assert.equal(db.exec('SELECT COUNT(*) FROM sessions')[0].values[0][0], 0)
}))

test('el estado refleja sesiones, eventos y contacto normalizado único', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const e = await srv.estado()
  assert.equal(e.sesiones, 2)
  assert.ok(e.eventos >= 8, `eventos: ${e.eventos}`)
  assert.equal(e.contactos, 1)
  assert.equal(typeof e.ultimoEvento, 'number')
  assert.equal(e.archivo, srv.dbPath)
  assert.ok(e.tamanoBytes > 0)
  assert.equal(e.integra, true)
}))

test('descarga JSON: cabeceras, fecha legible y textos traducidos', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const e = await srv.estado()
  const r = await srv.get('/api/portal/respaldo/json')
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-disposition'), /attachment; filename="respaldo-\d{4}-\d{2}-\d{2}\.json"/)
  assert.ok(r.headers.get('content-type').startsWith('application/json'))
  const j = await r.json()
  assert.equal(j.sesiones.length, 2)
  assert.equal(j.eventos.length, e.eventos)
  assert.match(j.generado, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
  assert.ok(j.sesiones.every((s) => s.estado === 'cerrada' || s.estado === 'abierta'))
  assert.ok(j.sesiones.some((s) => s.contacto))
  assert.ok(j.eventos.every((x) => x.detalle && x.detalle !== x.tipo))
}))

test('el JSON registra la alerta de duplicidad con ambos agentes y la desconexión', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const j = (await srv.json('/api/portal/respaldo/json')).body
  const dup = j.eventos.find((x) => x.tipo === 'duplicate_alert')
  assert.ok(dup, 'falta duplicate_alert')
  assert.ok(dup.agente.includes('Ana Torres') && dup.agente.includes('Luis Pérez'), dup.agente)
  assert.ok(j.eventos.some((x) => x.tipo === 'disconnected'))
}))

test('descarga .db: cabeceras y firma SQLite', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const { r, bytes } = await abrirCopia(srv)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'application/vnd.sqlite3')
  assert.match(r.headers.get('content-disposition'), /filename="respaldo-.*\.db"/)
  assert.equal(new TextDecoder().decode(bytes.slice(0, 15)), 'SQLite format 3')
}))

test('la copia .db abre con sql.js, conserva datos, user_version e integridad', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const e = await srv.estado()
  const { db } = await abrirCopia(srv)
  const n = (q) => db.exec(q)[0].values[0][0]
  assert.equal(n('SELECT COUNT(*) FROM sessions'), 2)
  assert.equal(n('SELECT COUNT(*) FROM events'), e.eventos)
  assert.equal(n('PRAGMA user_version'), 2)
  assert.equal(n('PRAGMA integrity_check'), 'ok')
}))

test('la copia .db contiene las 9 tablas del esquema (v2: con roles)', () => conServidor(async (srv) => {
  const { db } = await abrirCopia(srv)
  const tablas = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")[0].values.map((v) => v[0])
  assert.deepEqual(tablas, ['agent_status', 'agents', 'contacts', 'event_participants', 'events', 'roles', 'sessions', 'status', 'users'])
}))

test('/json y /base son consistentes: mismas sesiones y eventos', () => conServidor(async (srv) => {
  await generarActividad(srv)
  const j = (await srv.json('/api/portal/respaldo/json')).body
  const { db } = await abrirCopia(srv)
  const n = (q) => db.exec(q)[0].values[0][0]
  assert.equal(n('SELECT COUNT(*) FROM sessions'), j.sesiones.length)
  assert.equal(n('SELECT COUNT(*) FROM events'), j.eventos.length)
}))

test('el servidor sigue aceptando escrituras tras exportar', () => conServidor(async (srv) => {
  const { ana } = await generarActividad(srv)
  await abrirCopia(srv)
  ana.enviar({ type: 'ATTENDING', contact: 'Otro cliente' })
  await esperarHasta(async () => (await srv.estado()).sesiones === 3)
}))

test('el servidor sigue aceptando escrituras tras varias descargas seguidas', () => conServidor(async (srv) => {
  const { ana } = await generarActividad(srv)
  for (let i = 0; i < 5; i++) {
    assert.equal((await srv.get('/api/portal/respaldo/base')).status, 200)
    assert.equal((await srv.get('/api/portal/respaldo/json')).status, 200)
  }
  await Promise.all(Array.from({ length: 5 }, () => srv.get('/api/portal/respaldo/base').then((r) => r.arrayBuffer())))
  const antes = await srv.estado()
  ana.enviar({ type: 'ATTENDING', contact: 'Cliente tras descargas' })
  await esperarHasta(async () => (await srv.estado()).sesiones === antes.sesiones + 1)
  const despues = await srv.estado()
  assert.ok(despues.eventos > antes.eventos)
  assert.equal(despues.integra, true)
  assert.equal((await srv.altaAgente('300', 'Marta Ruiz')).status, 201)
}))

test('método no permitido y rutas desconocidas', () => conServidor(async (srv) => {
  assert.equal((await srv.get('/api/portal/respaldo', { method: 'POST' })).status, 405)
  assert.equal((await srv.get('/api/portal/respaldo/otra')).status, 404)
  assert.equal((await srv.get('/api/portal/respaldoX')).status, 404)
}))

test('se sirven la página y el script de respaldo', () => conServidor(async (srv) => {
  assert.equal((await srv.get('/respaldo.html')).status, 200)
  assert.equal((await srv.get('/js/respaldo.js')).status, 200)
}))

test('al apagar con SIGINT la base se guarda en disco', async () => {
  const srv = await iniciarServidor()
  try {
    await altaEquipo(srv)
    await srv.detener({ borrar: false })
    assert.ok(existsSync(srv.dbPath) && readFileSync(srv.dbPath).length > 0)
  } finally { await srv.detener() }
})

test('el servidor arranca con una copia restaurada', async () => {
  const origen = await iniciarServidor()
  let bytes
  try {
    await generarActividad(origen)
    bytes = new Uint8Array(await (await origen.get('/api/portal/respaldo/base')).arrayBuffer())
  } finally { await origen.detener() }
  const dir = (await iniciarServidor()) // solo para obtener un directorio temporal propio
  try {
    const ruta = join(dir.dir, 'restaurada.db')
    writeFileSync(ruta, bytes)
    await conServidor({ db: ruta }, async (srv) => {
      const e = await srv.estado()
      assert.equal(e.sesiones, 2)
      assert.equal(e.integra, true)
    })
  } finally { await dir.detener() }
})

test('con DB_PATH=off las tres rutas de respaldo responden 503', () => conServidor({ db: 'off' }, async (srv) => {
  for (const p of ['', '/json', '/base']) {
    assert.equal((await srv.get('/api/portal/respaldo' + p)).status, 503, `ruta ${p || '/'}`)
  }
}))
