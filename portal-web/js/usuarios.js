// Comportamiento de la página Usuarios (solo la abre el superadministrador).
//
// GUÍA DE LECTURA:
//   1. Pide los usuarios al servidor y llena la tabla.
//   2. Las ventanas de agregar, editar y eliminar mandan el cambio y vuelven a
//      cargar la tabla. Si el servidor lo rechaza, el mensaje se ve en la ventana.
//   La cuenta del superadministrador solo permite cambiar su contraseña.
//   Lo que habla con el servidor está en js/consumo/usuarios.js.

import { agregarUsuario, editarUsuario, eliminarUsuario, listarUsuarios } from './consumo/usuarios.js'

const ROLES = { superadmin: 'Superadministrador', gestion: 'Administrador', basico: 'Básico' }

const ICONO_EDITAR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>'
const ICONO_ELIMINAR = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>'

const filas = document.getElementById('filas-usuarios')
let usuarios = []       // última lista que mandó el servidor
let seleccionado = null // usuario de la ventana abierta (editar o eliminar)

// ---------- Cargar y pintar ----------

async function cargar() {
  try {
    usuarios = await listarUsuarios()
    filas.innerHTML = usuarios.map(fila).join('')
  } catch (error) {
    filas.innerHTML = `<tr><td colspan="5" class="nota">${escapar(error.message)}</td></tr>`
  }
}

function fila(u) {
  const correo = escapar(u.correo)
  const eliminar = u.rol === 'superadmin' ? '' :
    `<button class="boton-icono" type="button" data-accion="eliminar" aria-label="Eliminar a ${correo}">${ICONO_ELIMINAR}</button>`
  return `
    <tr data-correo="${correo}">
      <td class="nombre">${correo}</td>
      <td>${ROLES[u.rol]}</td>
      <td><span class="estado ${u.activo ? 'estado-disponible' : 'estado-inactivo'}">${u.activo ? 'Activo' : 'Desactivado'}</span></td>
      <td>${u.ultimoAcceso ? new Date(u.ultimoAcceso * 1000).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca'}</td>
      <td class="acciones">
        <button class="boton-icono" type="button" data-accion="editar" aria-label="Editar a ${correo}">${ICONO_EDITAR}</button>
        ${eliminar}
      </td>
    </tr>`
}

// Los correos los escriben personas: se escapan para que no se tomen como HTML.
function escapar(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// ---------- Ventanas ----------

const ventanaAgregar = document.getElementById('ventana-agregar')
const ventanaEditar = document.getElementById('ventana-editar')
const ventanaEliminar = document.getElementById('ventana-eliminar')

function abrir(ventana) {
  ventana.querySelector('form').reset()
  ventana.querySelector('.mensaje-error').hidden = true
  ventana.showModal()
}

document.getElementById('abrir-agregar').addEventListener('click', () => abrir(ventanaAgregar))

// El botón dice qué hacer (data-accion) y su fila trae el correo (data-correo).
filas.addEventListener('click', (evento) => {
  const boton = evento.target.closest('[data-accion]')
  if (!boton) return
  seleccionado = usuarios.find((u) => u.correo === boton.closest('tr').dataset.correo)
  if (!seleccionado) return

  if (boton.dataset.accion === 'eliminar') {
    document.getElementById('eliminar-correo').textContent = seleccionado.correo
    abrir(ventanaEliminar)
    return
  }
  abrir(ventanaEditar)
  const esSuperadmin = seleccionado.rol === 'superadmin'
  document.getElementById('editar-correo').textContent = seleccionado.correo
  document.getElementById('campo-rol').hidden = esSuperadmin
  document.getElementById('campo-activo').hidden = esSuperadmin
  document.getElementById('editar-rol').value = seleccionado.rol
  document.getElementById('editar-activo').value = seleccionado.activo ? 'si' : 'no'
})

// Al confirmar se manda el cambio; la ventana se cierra solo si salió bien.
// "Cancelar" la cierra sin mandar nada.
function alConfirmar(ventana, accion) {
  const formulario = ventana.querySelector('form')
  const error = ventana.querySelector('.mensaje-error')
  formulario.addEventListener('submit', async (evento) => {
    if (evento.submitter?.value === 'cancelar') return
    evento.preventDefault()
    try {
      await accion(new FormData(formulario))
      ventana.close()
      await cargar()
    } catch (e) {
      error.textContent = e.message
      error.hidden = false
    }
  })
}

alConfirmar(ventanaAgregar, (datos) => agregarUsuario(datos.get('correo'), datos.get('contrasena'), datos.get('rol')))
alConfirmar(ventanaEliminar, () => eliminarUsuario(seleccionado.correo))
alConfirmar(ventanaEditar, (datos) => {
  const cambios = {}
  if (datos.get('contrasena')) cambios.contrasena = datos.get('contrasena')
  if (seleccionado.rol !== 'superadmin') {
    cambios.rol = datos.get('rol')
    cambios.activo = datos.get('activo') === 'si'
  }
  return editarUsuario(seleccionado.correo, cambios)
})

// ---------- Arranque ----------
cargar()
