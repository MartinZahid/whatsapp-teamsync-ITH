// CAPA 2 · LÓGICA — usuarios del portal desde la API (los mismos que maneja
// `npm run usuarios`).
//
// GUÍA DE LECTURA:
//   - listar(): correo, rol, si está activo y su último acceso. NUNCA la
//     contraseña (ni cifrada).
//   - alta(correo, contrasena, rol): mismas reglas que la herramienta de consola:
//     correo válido, contraseña de al menos 4 caracteres y correo no repetido.
//     Rol 'gestion' o 'basico'; si no se indica, 'basico'.
//     La contraseña se guarda cifrada (scrypt, ver autenticacion.ts).
//   Solo un usuario de gestión llega aquí con POST (http.ts bloquea al básico).

import type { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, crearUsuario, listarUsuarios, ROLES, type CodigoRol } from '../datos/usuarios.js'
import { cifrarContrasena, esCorreo, normalizarCorreo } from './autenticacion.js'
import type { ErrorGestion } from './gestion-agentes.js'

const MINIMO_CONTRASENA = 4
const ROL_POR_DEFECTO: CodigoRol = 'basico'

export interface UsuarioPortal {
  correo: string
  rol: CodigoRol
  activo: boolean
  ultimoAcceso: number | null   // segundos Unix
}

export class GestionUsuarios {
  constructor(private readonly base: BaseDeDatos) {}

  listar(): UsuarioPortal[] {
    return listarUsuarios(this.base).map((u) => ({
      correo: u.usuario,
      rol: u.rol,
      activo: u.activo === 1,
      ultimoAcceso: u.ultimoAcceso
    }))
  }

  alta(correo: unknown, contrasena: unknown, rol: unknown = ROL_POR_DEFECTO): ErrorGestion {
    const nombre = typeof correo === 'string' ? normalizarCorreo(correo) : ''
    if (!esCorreo(nombre)) return { codigo: 400, mensaje: 'Escribe un correo válido (ejemplo: luis@empresa.com)' }
    if (typeof contrasena !== 'string' || contrasena.length < MINIMO_CONTRASENA) {
      return { codigo: 400, mensaje: `La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres` }
    }
    if (!ROLES.includes(rol as CodigoRol)) return { codigo: 400, mensaje: `El rol debe ser: ${ROLES.join(' o ')}` }
    if (buscarUsuario(this.base, nombre)) return { codigo: 409, mensaje: `Ya existe el usuario ${nombre}` }
    crearUsuario(this.base, nombre, cifrarContrasena(contrasena), rol as CodigoRol)
    return null
  }
}
