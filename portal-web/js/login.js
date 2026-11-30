// Comportamiento de la página de inicio de sesión (login.html).
//
// Manda usuario y contraseña al servidor. Si son correctos, el servidor deja
// la cookie de sesión y se pasa a En vivo; si no, se muestra el error.

import { iniciarSesion } from './consumo/sesion.js'

const formulario = document.getElementById('form-login')
const mensajeError = document.getElementById('error-login')

formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault()   // el formulario no viaja en la URL: lo manda iniciarSesion()
  const datos = new FormData(formulario)
  mensajeError.hidden = true
  try {
    await iniciarSesion(datos.get('usuario'), datos.get('contrasena'))
    window.location.href = 'en-vivo.html'
  } catch (e) {
    mensajeError.textContent = e.message
    mensajeError.hidden = false
  }
})
