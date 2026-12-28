// Editar (PUT) y eliminar (DELETE) usuarios del portal: /api/portal/usuarios/:correo
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciarServidor, CORREO_PRUEBA } from './helpers.mjs'

const pedir = (srv, metodo, ruta, cuerpo) => srv.json(ruta, {
  method: metodo, headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined,
})
const url = (correo) => `/api/portal/usuarios/${encodeURIComponent(correo)}`
const buscar = async (srv, correo) => (await srv.json('/api/portal/usuarios')).body.find((u) => u.correo === correo)
const entrar = (srv, correo, contrasena) => fetch(srv.url + '/api/portal/sesion', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo, contrasena }),
}).then((r) => r.headers.get('set-cookie').split(';')[0])

test('editar: cambiar rol, contraseña y activo', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await pedir(srv, 'POST', '/api/portal/usuarios', { correo: 'ana@x.com', contrasena: 'clave-ana' })).status, 201)
    assert.equal((await pedir(srv, 'PUT', url('ana@x.com'), { rol: 'gestion' })).status, 200)
    assert.equal((await buscar(srv, 'ana@x.com')).rol, 'gestion')
    assert.equal((await pedir(srv, 'PUT', url('ANA@x.com'), { contrasena: 'nueva-clave' })).status, 200)
    assert.equal((await pedir(srv, 'PUT', url('ana@x.com'), { activo: false })).status, 200)
    assert.equal((await buscar(srv, 'ana@x.com')).activo, false)
  } finally { await srv.detener() }
})

test('editar: datos inválidos -> 400; usuario inexistente -> 404', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), {})).status, 400)
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { rol: 'admin' })).status, 400)
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { contrasena: '12' })).status, 400)
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { activo: 'no' })).status, 400)
    assert.equal((await pedir(srv, 'PUT', url('nadie@x.com'), { rol: 'basico' })).status, 404)
    assert.equal((await pedir(srv, 'DELETE', url('nadie@x.com'))).status, 404)
  } finally { await srv.detener() }
})

test('al superadmin solo se le cambia la contraseña; no se degrada, desactiva ni elimina (409)', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { rol: 'basico' })).status, 409)
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { activo: false })).status, 409)
    assert.equal((await pedir(srv, 'DELETE', url(CORREO_PRUEBA))).status, 409)
    assert.equal((await buscar(srv, CORREO_PRUEBA)).rol, 'superadmin')
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { contrasena: 'clave-nueva' })).status, 200)
    assert.equal(await srv.iniciarSesion(CORREO_PRUEBA, 'clave-nueva'), 200)
  } finally { await srv.detener() }
})

test('eliminar a otro usuario: 200, desaparece y su sesión deja de valer', async () => {
  const srv = await iniciarServidor()
  try {
    await pedir(srv, 'POST', '/api/portal/usuarios', { correo: 'luis@x.com', contrasena: 'clave-luis' })
    const cookieLuis = await entrar(srv, 'luis@x.com', 'clave-luis')
    const verLuis = () => fetch(srv.url + '/api/portal/agentes', { headers: { cookie: cookieLuis } }).then((x) => x.status)
    assert.equal(await verLuis(), 200)
    assert.equal((await pedir(srv, 'DELETE', url('luis@x.com'))).status, 200)
    assert.equal(await buscar(srv, 'luis@x.com'), undefined)
    assert.equal(await verLuis(), 401)
  } finally { await srv.detener() }
})

test('cambiarle el rol a alguien cierra su sesión', async () => {
  const srv = await iniciarServidor()
  try {
    await pedir(srv, 'POST', '/api/portal/usuarios', { correo: 'eva@x.com', contrasena: 'clave-eva', rol: 'gestion' })
    const cookieEva = await entrar(srv, 'eva@x.com', 'clave-eva')
    assert.equal((await pedir(srv, 'PUT', url('eva@x.com'), { rol: 'basico' })).status, 200)
    assert.equal(await fetch(srv.url + '/api/portal/sesion', { headers: { cookie: cookieEva } }).then((x) => x.status), 401)
  } finally { await srv.detener() }
})

test('un básico no puede editar ni eliminar (403)', async () => {
  const srv = await iniciarServidor()
  try {
    await pedir(srv, 'POST', '/api/portal/usuarios', { correo: 'b@x.com', contrasena: 'clave-b' })
    await srv.iniciarSesion('b@x.com', 'clave-b')
    assert.equal((await pedir(srv, 'PUT', url(CORREO_PRUEBA), { rol: 'basico' })).status, 403)
    assert.equal((await pedir(srv, 'DELETE', url(CORREO_PRUEBA))).status, 403)
  } finally { await srv.detener() }
})
