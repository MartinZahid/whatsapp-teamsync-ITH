// API de usuarios del portal: GET y POST /api/portal/usuarios.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciarServidor, CORREO_PRUEBA } from './helpers.mjs'

const alta = (srv, cuerpo, opts = {}) =>
  srv.json('/api/portal/usuarios', {
    ...opts,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(cuerpo),
  })

test('sin sesión: listar y dar de alta responden 401', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await srv.get('/api/portal/usuarios', { sinSesion: true })).status, 401)
    assert.equal((await alta(srv, { correo: 'x@y.com', contrasena: '12345678' }, { sinSesion: true })).status, 401)
  } finally { await srv.detener() }
})

test('listar devuelve correo, activo y último acceso, nunca la contraseña', async () => {
  const srv = await iniciarServidor()
  try {
    const r = await srv.json('/api/portal/usuarios')
    assert.equal(r.status, 200)
    const yo = r.body.find((u) => u.correo === CORREO_PRUEBA)
    assert.ok(yo)
    assert.equal(yo.activo, true)
    assert.equal(typeof yo.ultimoAcceso, 'number')
    assert.equal(yo.rol, 'gestion') // el usuario inicial administra
    assert.deepEqual(Object.keys(yo).sort(), ['activo', 'correo', 'rol', 'ultimoAcceso'])
  } finally { await srv.detener() }
})

test('alta: 201, aparece en la lista y puede iniciar sesión (correo en minúsculas)', async () => {
  const srv = await iniciarServidor()
  try {
    const r = await alta(srv, { correo: '  Nuevo@Ejemplo.com ', contrasena: 'clave-larga' })
    assert.equal(r.status, 201)
    assert.equal(r.body.correo, 'nuevo@ejemplo.com')
    const lista = (await srv.json('/api/portal/usuarios')).body.map((u) => u.correo)
    assert.ok(lista.includes('nuevo@ejemplo.com'))
    assert.equal(await srv.iniciarSesion('nuevo@ejemplo.com', 'clave-larga'), 200)
  } finally { await srv.detener() }
})

test('alta: correo inválido o contraseña corta -> 400; repetido -> 409', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await alta(srv, { correo: 'no-es-correo', contrasena: 'clave-larga' })).status, 400)
    assert.equal((await alta(srv, { correo: 'a@b.com', contrasena: '123' })).status, 400)
    assert.equal((await alta(srv, { correo: 'a@b.com' })).status, 400)
    const repetido = await alta(srv, { correo: CORREO_PRUEBA.toUpperCase(), contrasena: 'clave-larga' })
    assert.equal(repetido.status, 409)
    assert.match(repetido.body.error, /Ya existe/)
  } finally { await srv.detener() }
})

test('otros métodos -> 405; rutas de más -> 404', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await srv.json('/api/portal/usuarios', { method: 'DELETE' })).status, 405)
    // /usuarios/:correo existe (PUT y DELETE): otro método -> 405
    assert.equal((await srv.json('/api/portal/usuarios/3')).status, 405)
    assert.equal((await srv.json('/api/portal/usuarios/3/otra')).status, 404)
  } finally { await srv.detener() }
})
