// Pruebas de robustez: peticiones malformadas NO deben tumbar el servidor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connect } from 'node:net'
import { iniciarServidor } from './helpers.mjs'

function peticionCruda(puerto, destino) {
  return new Promise((res, rej) => {
    const s = connect(puerto, '127.0.0.1', () => {
      s.write(`GET ${destino} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`)
    })
    let datos = ''
    s.on('data', (d) => (datos += d))
    s.on('end', () => res(Number(datos.split(' ')[1]) || 0))
    s.on('error', () => res(0))
  })
}

async function sigueVivo(srv) {
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(srv.proc.exitCode, null, 'el proceso terminó:\n' + srv.log)
  assert.equal((await srv.get('/api/agentes')).status, 200)
}

test('un "%" mal formado en la ruta responde 404 y el servidor sigue vivo', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal(await peticionCruda(srv.puerto, '/%E0%A4%A'), 404)
    await sigueVivo(srv)
  } finally { await srv.detener() }
})

test('una URL imposible de interpretar responde 400 y el servidor sigue vivo', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal(await peticionCruda(srv.puerto, 'http://['), 400)
    await sigueVivo(srv)
  } finally { await srv.detener() }
})

test('una página gigante en el historial no tumba el servidor', async () => {
  const srv = await iniciarServidor()
  try {
    for (const p of ['1e300', '99999999999999999', '-5', 'abc']) {
      assert.equal((await srv.json(`/api/portal/historial/eventos?pagina=${p}`)).status, 200, `eventos pagina=${p}`)
      assert.equal((await srv.json(`/api/portal/historial/sesiones?pagina=${p}`)).status, 200, `sesiones pagina=${p}`)
    }
    await sigueVivo(srv)
  } finally { await srv.detener() }
})

test('filtros numéricos absurdos se ignoran', async () => {
  const srv = await iniciarServidor()
  try {
    assert.equal((await srv.json('/api/portal/historial/eventos?desde=1e300&agente=abc')).status, 200)
    assert.equal((await srv.json('/api/portal/avisos/duplicidades?desde=1e300')).status, 200)
    assert.equal((await srv.json('/api/portal/avisos/duplicidades?desde=abc')).status, 200)
    await sigueVivo(srv)
  } finally { await srv.detener() }
})
