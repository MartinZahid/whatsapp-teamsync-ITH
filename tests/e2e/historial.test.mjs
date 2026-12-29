// Filtro por tipo de evento en la bitácora del Historial.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { iniciarServidor } from './helpers.mjs'
import { conectarAgente } from '../carga/utilidades/agente.mjs'

test('la bitácora se filtra por tipo de evento; las sesiones no cambian', async () => {
  const srv = await iniciarServidor()
  try {
    await srv.altaAgente('1', 'Ana')
    await srv.altaAgente('2', 'Luis')
    const ana = await conectarAgente(srv.puerto, 'Ana')
    const luis = await conectarAgente(srv.puerto, 'Luis')
    const visto = luis.esperarVer('Ana', 'attending', 'Cliente 1')
    ana.atender('Cliente 1')
    await visto

    const eventos = async (q) => (await srv.json(`/api/portal/historial/eventos?${q}`)).body
    const total = (await eventos('')).total
    assert.ok(total >= 3) // al menos dos conexiones y un chat

    const conexiones = await eventos('tipo=connected')
    assert.equal(conexiones.total, 2)
    assert.ok(conexiones.filas.every((e) => e.tipo === 'connected'))
    assert.equal((await eventos('tipo=chat_start')).total, 1)
    assert.equal((await eventos('tipo=connected&contacto=Cliente')).total, 0) // se combina con los demás
    assert.equal((await eventos('tipo=')).total, total)                       // vacío = todos
    assert.equal((await eventos('tipo=no-existe')).total, 0)
    assert.equal((await srv.json('/api/portal/historial/sesiones?tipo=connected')).body.total, 1)
    ana.cerrar(); luis.cerrar()
  } finally { await srv.detener() }
})
