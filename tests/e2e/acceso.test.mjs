// Inicio de sesión del portal (RF-16): qué se protege y el límite de intentos.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciarServidor, CORREO_PRUEBA, CONTRASENA_PRUEBA } from './helpers.mjs'

const entrar = (srv, correo, contrasena) =>
  srv.json('/api/portal/sesion', {
    sinSesion: true,
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ correo, contrasena }),
  })

test('sin sesión: la API del portal responde 401 y las páginas mandan al login', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await srv.get('/api/portal/respaldo', { sinSesion: true })).status, 401)
    const pagina = await srv.get('/en-vivo.html', { sinSesion: true, redirect: 'manual' })
    assert.equal(pagina.status, 302)
    assert.match(pagina.headers.get('location'), /login\.html$/)
    // El login y la API de la extensión siguen abiertos.
    assert.equal((await srv.get('/login.html', { sinSesion: true })).status, 200)
    assert.equal((await srv.get('/api/agentes', { sinSesion: true })).status, 200)
  } finally { await srv.detener() }
})

test('contraseña incorrecta: 401; correcta: 200 con cookie HttpOnly', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await entrar(srv, CORREO_PRUEBA, 'mala')).status, 401)
    const ok = await entrar(srv, CORREO_PRUEBA.toUpperCase(), CONTRASENA_PRUEBA)
    assert.equal(ok.status, 200)
    assert.equal(ok.body.usuario, CORREO_PRUEBA)
    assert.match(ok.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  } finally { await srv.detener() }
})

test('con sesión se accede; al cerrarla vuelve a pedir login', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await srv.json('/api/portal/sesion')).body.usuario, CORREO_PRUEBA)
    assert.equal((await srv.get('/api/portal/respaldo')).status, 200)
    assert.equal((await srv.json('/api/portal/sesion', { method: 'DELETE' })).status, 200)
    assert.equal((await srv.get('/api/portal/respaldo')).status, 401)
  } finally { await srv.detener() }
})

test('5 contraseñas incorrectas bloquean ese correo (429) aunque luego sea correcta', async () => {
  const srv = await iniciarServidor()
  try {
    for (let i = 0; i < 5; i++) assert.equal((await entrar(srv, CORREO_PRUEBA, 'mala')).status, 401)
    const bloqueado = await entrar(srv, CORREO_PRUEBA, CONTRASENA_PRUEBA)
    assert.equal(bloqueado.status, 429)
    assert.ok(Number(bloqueado.headers.get('retry-after')) > 0)
  } finally { await srv.detener() }
})
