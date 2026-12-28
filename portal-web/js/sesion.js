// Sesión en las páginas del portal (todas menos el login).
//
//   - Pone el nombre del usuario arriba a la derecha.
//   - Agrega la clase del rol a la página (`rol-basico`, `rol-gestion` o
//     `rol-superadmin`) y el CSS oculta lo que ese rol no puede usar:
//     `solo-gestion` (altas, editar, eliminar, Respaldo) y `solo-superadmin` (Usuarios).
//     Es solo comodidad: el servidor responde 403 si lo intenta igual.
//   - "Salir" cierra la sesión en el servidor y regresa al login.
//   Si no hay sesión, el servidor ni siquiera entrega la página (manda al login).

import { cerrarSesion, quienSoy } from './consumo/sesion.js'

quienSoy()
  .then((sesion) => {
    document.getElementById('usuario-nombre').textContent = sesion.usuario
    document.body.classList.add(`rol-${sesion.rol}`)
  })
  .catch(() => {})   // sin sesión, pedir() ya manda al login

document.getElementById('salir').addEventListener('click', async (evento) => {
  evento.preventDefault()
  await cerrarSesion().catch(() => {})
  window.location.href = 'login.html'
})
