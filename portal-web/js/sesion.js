// Sesión en las páginas del portal (todas menos el login).
//
//   - Pone el nombre del usuario arriba a la derecha.
//   - Rol básico: agrega la clase `rol-basico` a la página y el CSS oculta todo
//     lo marcado `solo-gestion` (botones de alta, editar, eliminar, Respaldo).
//     Es solo comodidad: el servidor responde 403 si lo intenta igual.
//   - "Salir" cierra la sesión en el servidor y regresa al login.
//   Si no hay sesión, el servidor ni siquiera entrega la página (manda al login).

import { cerrarSesion, quienSoy } from './consumo/sesion.js'

quienSoy()
  .then((sesion) => {
    document.getElementById('usuario-nombre').textContent = sesion.usuario
    document.body.classList.toggle('rol-basico', sesion.rol === 'basico')
  })
  .catch(() => {})   // sin sesión, pedir() ya manda al login

document.getElementById('salir').addEventListener('click', async (evento) => {
  evento.preventDefault()
  await cerrarSesion().catch(() => {})
  window.location.href = 'login.html'
})
