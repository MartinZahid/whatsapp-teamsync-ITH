// Comportamiento de la página Respaldo.
//
// GUÍA DE LECTURA:
//   Este archivo solo maneja la pantalla. Lo que habla con el servidor está en
//   js/consumo/respaldo.js.
//   1. Al abrir pide las cifras de la base y llena las tarjetas.
//   2. Los dos botones son enlaces de descarga: el navegador guarda el archivo
//      que manda el servidor (JSON o .db) sin salir de la página.

import { DESCARGA_BASE, DESCARGA_JSON, obtenerEstado } from './consumo/respaldo.js'

document.getElementById('descargar-json').href = DESCARGA_JSON
document.getElementById('descargar-base').href = DESCARGA_BASE

async function cargar() {
  try {
    const e = await obtenerEstado()
    escribir('total-sesiones', `${miles(e.sesiones)} registros`)
    escribir('total-eventos', `${miles(e.eventos)} registros`)
    escribir('total-agentes', miles(e.agentes))
    escribir('total-contactos', miles(e.contactos))
    escribir('ultimo-evento', e.ultimoEvento ? fechaHora(e.ultimoEvento) : 'Sin eventos')
    escribir('tamano', tamano(e.tamanoBytes))
    escribir('archivo', e.archivo)

    const integridad = document.getElementById('integridad')
    integridad.textContent = e.integra ? 'Sin errores' : 'Con errores'
    integridad.className = e.integra ? 'texto-disponible' : 'texto-atendiendo'
  } catch {
    escribir('total-sesiones', 'Sin conexión con el servidor')
  }
}

// ---------- Ayudantes ----------

// 1247 -> "1,247"
function miles(n) {
  return n.toLocaleString('es-MX')
}

// Bytes -> "2.4 MB" / "512 KB"
function tamano(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

// Segundos Unix -> "27/11/2026 16:49" (hora local)
function fechaHora(segundos) {
  const fecha = new Date(segundos * 1000)
  const dia = fecha.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const hora = fecha.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
  return `${dia} ${hora}`
}

function escribir(id, valor) {
  document.getElementById(id).textContent = valor
}

cargar()
