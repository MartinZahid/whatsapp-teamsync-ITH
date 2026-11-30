// HERRAMIENTA de consola para los usuarios del portal web (los que entran
// por login.html). Usa las mismas capas de datos y lógica que el servidor.
//
//   npm run usuarios -- lista
//   npm run usuarios -- agregar luis 1234
//   npm run usuarios -- contrasena luis nueva123
//   npm run usuarios -- desactivar luis
//   npm run usuarios -- activar luis
//
// IMPORTANTE: detén el servidor antes de usarla. sql.js tiene la base EN
// MEMORIA y la guarda cada 2 s, así que si el servidor está corriendo
// sobrescribiría estos cambios.

import { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, cambiarActivo, cambiarHash, crearUsuario, listarUsuarios } from '../datos/usuarios.js'
import { cifrarContrasena } from '../logica/autenticacion.js'

const DB_PATH = process.env.DB_PATH || 'data/whatsapp_team_sync.db'
const MINIMO_CONTRASENA = 4
const [accion, usuario = '', contrasena = ''] = process.argv.slice(2)
const nombre = usuario.trim()

const base = await BaseDeDatos.abrir(DB_PATH)
const existe = nombre ? buscarUsuario(base, nombre) : null

switch (accion) {
  case 'agregar':
    if (!nombre) console.log('Falta el nombre de usuario')
    else if (existe) console.log(`Ya existe el usuario "${nombre}"`)
    else if (contrasena.length < MINIMO_CONTRASENA) console.log(`La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres`)
    else {
      crearUsuario(base, nombre, cifrarContrasena(contrasena))
      console.log(`Usuario agregado: ${nombre}`)
    }
    break
  case 'contrasena':
    if (!existe) console.log(`No existe el usuario "${nombre}"`)
    else if (contrasena.length < MINIMO_CONTRASENA) console.log(`La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres`)
    else {
      cambiarHash(base, nombre, cifrarContrasena(contrasena))
      console.log(`Contraseña cambiada: ${nombre}`)
    }
    break
  case 'desactivar':
  case 'activar':
    if (!existe) console.log(`No existe el usuario "${nombre}"`)
    else {
      cambiarActivo(base, nombre, accion === 'activar')
      console.log(`${accion === 'activar' ? 'Activado' : 'Desactivado'}: ${nombre}`)
    }
    break
  case 'lista':
  case undefined:
    break
  default:
    console.log('Uso: npm run usuarios -- [lista | agregar <usuario> <contraseña> | contrasena <usuario> <nueva> | desactivar <usuario> | activar <usuario>]')
}

console.log('\nUsuarios del portal:')
for (const u of listarUsuarios(base)) {
  const acceso = u.ultimoAcceso ? new Date(u.ultimoAcceso * 1000).toLocaleString('es-MX') : 'nunca'
  console.log(`  ${u.usuario}${u.activo ? '' : ' (desactivado)'} · último acceso: ${acceso}`)
}

base.cerrar()
