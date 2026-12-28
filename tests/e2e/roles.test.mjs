// Roles del portal: básico solo consulta (GET); gestión (administrador), todo
// menos los usuarios; superadmin (la cuenta del .env), todo.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciarServidor } from './helpers.mjs'

const json = (metodo, cuerpo) => ({
  method: metodo,
  headers: { 'content-type': 'application/json' },
  body: cuerpo ? JSON.stringify(cuerpo) : undefined,
})

// Crea (como superadmin) un usuario básico e inicia sesión con él.
async function comoBasico(srv) {
  const alta = await srv.json('/api/portal/usuarios', json('POST', { correo: 'basico@ejemplo.com', contrasena: 'clave-basica' }))
  assert.equal(alta.status, 201)
  assert.equal(alta.body.rol, 'basico') // sin indicar rol -> básico
  assert.equal(await srv.iniciarSesion('basico@ejemplo.com', 'clave-basica'), 200)
}

test('la sesión informa el rol (superadmin para el usuario inicial)', async () => {
  const srv = await iniciarServidor()
  try {
    const r = await srv.json('/api/portal/sesion')
    assert.equal(r.body.rol, 'superadmin')
  } finally { await srv.detener() }
})

test('básico: puede consultar (GET 200)', async () => {
  const srv = await iniciarServidor()
  try {
    await comoBasico(srv)
    assert.equal((await srv.json('/api/portal/sesion')).body.rol, 'basico')
    for (const ruta of ['/api/portal/agentes', '/api/portal/historial/sesiones', '/api/portal/historial/eventos',
      '/api/portal/contactos', '/api/portal/reportes', '/api/portal/avisos/ayuda']) {
      assert.equal((await srv.get(ruta)).status, 200, ruta)
    }
  } finally { await srv.detener() }
})

test('básico: no puede modificar nada (403) ni ver el respaldo', async () => {
  const srv = await iniciarServidor()
  try {
    await comoBasico(srv)
    const intentos = [
      ['/api/portal/agentes', json('POST', { empleado: '9', nombre: 'X' })],
      ['/api/portal/agentes/1', json('PUT', { empleado: '9', nombre: 'X' })],
      ['/api/portal/agentes/1', json('DELETE')],
      ['/api/portal/contactos/1', json('PUT', { nombre: 'X' })],
      ['/api/portal/usuarios', json('POST', { correo: 'otro@x.com', contrasena: 'clave-larga', rol: 'gestion' })],
      ['/api/portal/respaldo', {}],
      ['/api/portal/respaldo/base', {}],
    ]
    for (const [ruta, opts] of intentos) {
      const r = await srv.json(ruta, opts)
      assert.equal(r.status, 403, `${opts.method ?? 'GET'} ${ruta}`)
      assert.equal(r.body.error, 'Tu usuario solo puede consultar')
    }
    const pagina = await srv.get('/respaldo.html', { redirect: 'manual' })
    assert.equal(pagina.status, 302)
    // Cerrar su propia sesión sí puede.
    assert.equal((await srv.json('/api/portal/sesion', json('DELETE'))).status, 200)
  } finally { await srv.detener() }
})

test('superadmin: crea administradores y básicos; otro superadmin o un rol inválido -> 400', async () => {
  const srv = await iniciarServidor()
  try {
    const g = await srv.json('/api/portal/usuarios', json('POST', { correo: 'jefa@x.com', contrasena: 'clave-larga', rol: 'gestion' }))
    assert.equal(g.status, 201)
    assert.equal(g.body.rol, 'gestion')
    const malo = await srv.json('/api/portal/usuarios', json('POST', { correo: 'y@x.com', contrasena: 'clave-larga', rol: 'admin' }))
    assert.equal(malo.status, 400)
    const otro = await srv.json('/api/portal/usuarios', json('POST', { correo: 'z@x.com', contrasena: 'clave-larga', rol: 'superadmin' }))
    assert.equal(otro.status, 400)
    const lista = (await srv.json('/api/portal/usuarios')).body
    assert.equal(lista.find((u) => u.correo === 'jefa@x.com').rol, 'gestion')
    assert.equal((await srv.get('/api/portal/respaldo')).status, 200)
  } finally { await srv.detener() }
})

test('administrador (gestión): todo menos los usuarios', async () => {
  const srv = await iniciarServidor()
  try {
    await srv.json('/api/portal/usuarios', json('POST', { correo: 'jefa@x.com', contrasena: 'clave-larga', rol: 'gestion' }))
    assert.equal(await srv.iniciarSesion('jefa@x.com', 'clave-larga'), 200)
    assert.equal((await srv.json('/api/portal/agentes', json('POST', { empleado: '9', nombre: 'X' }))).status, 201)
    assert.equal((await srv.get('/api/portal/respaldo')).status, 200)
    for (const [ruta, opts] of [
      ['/api/portal/usuarios', {}],
      ['/api/portal/usuarios', json('POST', { correo: 'otro@x.com', contrasena: 'clave-larga' })],
      ['/api/portal/usuarios/jefa%40x.com', json('PUT', { rol: 'basico' })],
      ['/api/portal/usuarios/jefa%40x.com', json('DELETE')],
    ]) assert.equal((await srv.json(ruta, opts)).status, 403, `${opts.method ?? 'GET'} ${ruta}`)
    assert.equal((await srv.get('/usuarios.html', { redirect: 'manual' })).status, 302)
  } finally { await srv.detener() }
})
