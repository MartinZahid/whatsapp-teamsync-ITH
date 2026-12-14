// Migración de la base v1 (rol como texto en users.role) a v2 (tabla roles).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import initSqlJs from 'sql.js'
import { iniciarServidor, CORREO_PRUEBA } from './helpers.mjs'

// Convierte una base v2 en una v1 tal como era antes de los roles.
function convertirAV1(db) {
  db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE users_v1 (
      id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('consulta','gestion')), active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL, last_login INTEGER);
    INSERT INTO users_v1 SELECT id, username, password_hash, CASE role_ref WHEN 1 THEN 'gestion' ELSE 'consulta' END,
      active, created_at, last_login FROM users;
    DROP TABLE users; ALTER TABLE users_v1 RENAME TO users; DROP TABLE roles;
    PRAGMA user_version = 1;`)
}

test('una base v1 se migra a v2 al arrancar, sin perder datos, y deja copia .antes-v2', async () => {
  // 1) Base con datos: usuario inicial (gestión), un básico y un agente.
  const srv = await iniciarServidor()
  const ruta = join(srv.dir, 'v1.db')
  try {
    const alta = (r, c) => srv.json(r, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c) })
    assert.equal((await alta('/api/portal/usuarios', { correo: 'basico@x.com', contrasena: 'clave-basica' })).status, 201)
    assert.equal((await alta('/api/portal/agentes', { empleado: '7', nombre: 'Ana' })).status, 201)
  } finally { await srv.detener({ borrar: false }) }

  // 2) Convertirla a v1 y contar sus filas.
  const SQL = await initSqlJs()
  const db = new SQL.Database(readFileSync(srv.dbPath))
  convertirAV1(db)
  const contar = (d) => ['users', 'agents', 'events', 'sessions', 'contacts']
    .map((t) => `${t}=${d.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0]}`).join(' ')
  const antes = contar(db)
  writeFileSync(ruta, db.export())

  // 3) Arrancar el servidor con la base v1: debe migrarla.
  const srv2 = await iniciarServidor({ db: ruta })
  try {
    assert.match(srv2.log, /migrada a la versión 2/)
    const usuarios = (await srv2.json('/api/portal/usuarios')).body
    assert.equal(usuarios.find((u) => u.correo === CORREO_PRUEBA).rol, 'gestion')
    assert.equal(usuarios.find((u) => u.correo === 'basico@x.com').rol, 'basico')
    assert.equal(await srv2.iniciarSesion('basico@x.com', 'clave-basica'), 200) // la contraseña sigue sirviendo
  } finally { await srv2.detener({ borrar: false }) }

  assert.ok(existsSync(`${ruta}.antes-v2`), 'falta la copia previa')
  const migrada = new SQL.Database(readFileSync(ruta))
  assert.equal(migrada.exec('PRAGMA user_version')[0].values[0][0], 2)
  assert.equal(migrada.exec('SELECT COUNT(*) FROM roles')[0].values[0][0], 2)
  assert.equal(contar(migrada), antes) // mismas filas en todas las tablas
  assert.equal(migrada.exec('PRAGMA integrity_check')[0].values[0][0], 'ok')
  assert.equal(migrada.exec('PRAGMA foreign_key_check').length, 0)
})
