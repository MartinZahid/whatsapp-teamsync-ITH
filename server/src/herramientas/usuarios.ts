// HERRAMIENTA de consola para los usuarios del portal web (los que entran
// por login.html). Usa las mismas capas de datos y lógica que el servidor.
//
// Cada usuario se identifica con su CORREO.
//
//   npm run usuarios -- lista
//   npm run usuarios -- agregar luis@empresa.com 1234            (rol básico)
//   npm run usuarios -- agregar ana@empresa.com 1234 gestion     (administrador)
//   npm run usuarios -- contrasena luis@empresa.com nueva123
//   npm run usuarios -- desactivar luis@empresa.com
//   npm run usuarios -- activar luis@empresa.com
//
// IMPORTANTE: detén el servidor antes de usarla. sql.js tiene la base EN
// MEMORIA y la guarda cada 2 s, así que si el servidor está corriendo
// sobrescribiría estos cambios.

import { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, cambiarActivo, cambiarHash, crearUsuario, listarUsuarios, ROLES, type CodigoRol } from '../datos/usuarios.js'
import { cifrarContrasena, esCorreo, normalizarCorreo } from '../logica/autenticacion.js'

const DB_PATH = process.env.DB_PATH || 'data/whatsapp_team_sync.db'
const MINIMO_CONTRASENA = 4
const [accion, correo = '', contrasena = '', rol = 'basico'] = process.argv.slice(2)
const nombre = normalizarCorreo(correo)

const base = await BaseDeDatos.abrir(DB_PATH)
const existe = nombre ? buscarUsuario(base, nombre) : null

switch (accion) {
  case 'agregar':
    if (!esCorreo(nombre)) console.log(`"${correo}" no es un correo válido (ejemplo: luis@empresa.com)`)
    else if (existe) console.log(`Ya existe el usuario "${nombre}"`)
    else if (contrasena.length < MINIMO_CONTRASENA) console.log(`La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres`)
    else if (!ROLES.includes(rol as CodigoRol)) console.log(`El rol debe ser: ${ROLES.join(' o ')}`)
    else {
      crearUsuario(base, nombre, cifrarContrasena(contrasena), rol as CodigoRol)
      console.log(`Usuario agregado: ${nombre} (${rol})`)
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
    console.log('Uso: npm run usuarios -- [lista | agregar <correo> <contraseña> | contrasena <correo> <nueva> | desactivar <correo> | activar <correo>]')
}

console.log('\nUsuarios del portal:')
for (const u of listarUsuarios(base)) {
  const acceso = u.ultimoAcceso ? new Date(u.ultimoAcceso * 1000).toLocaleString('es-MX') : 'nunca'
  console.log(`  ${u.usuario} [${u.rol}]${u.activo ? '' : ' (desactivado)'} · último acceso: ${acceso}`)
}

base.cerrar()
