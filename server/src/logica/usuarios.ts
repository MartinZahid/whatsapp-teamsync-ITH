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
import {
  buscarUsuario, cambiarActivo, cambiarHash, cambiarRol, contarGestionActivos, crearUsuario,
  eliminarUsuario, listarUsuarios, ROLES, type CodigoRol
} from '../datos/usuarios.js'
import { cifrarContrasena, esCorreo, normalizarCorreo, type Autenticacion } from './autenticacion.js'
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
  // `autenticacion` sirve para cerrar las sesiones de un usuario que se edita o elimina.
  constructor(
    private readonly base: BaseDeDatos,
    private readonly autenticacion: Autenticacion | null = null
  ) {}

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

  // Cambia rol, contraseña y/o si está activo. Lo que no venga, no se toca.
  // No deja el portal sin ningún usuario de gestión activo.
  editar(correo: string, cambios: Record<string, unknown>): ErrorGestion {
    const nombre = normalizarCorreo(correo)
    const actual = buscarUsuario(this.base, nombre)
    if (!actual) return { codigo: 404, mensaje: `No existe el usuario ${nombre}` }
    const { rol, contrasena, activo } = cambios
    if (rol === undefined && contrasena === undefined && activo === undefined) {
      return { codigo: 400, mensaje: 'Indica qué cambiar: rol, contrasena o activo' }
    }
    if (rol !== undefined && !ROLES.includes(rol as CodigoRol)) return { codigo: 400, mensaje: `El rol debe ser: ${ROLES.join(' o ')}` }
    if (contrasena !== undefined && (typeof contrasena !== 'string' || contrasena.length < MINIMO_CONTRASENA)) {
      return { codigo: 400, mensaje: `La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres` }
    }
    if (activo !== undefined && typeof activo !== 'boolean') return { codigo: 400, mensaje: 'activo debe ser true o false' }

    const dejaDeGestionar = actual.rol === 'gestion' && actual.activo === 1 && (rol === 'basico' || activo === false)
    if (dejaDeGestionar && contarGestionActivos(this.base) <= 1) {
      return { codigo: 409, mensaje: 'Es el último usuario de gestión activo: el portal no puede quedarse sin administrador' }
    }

    this.base.transaccion(() => {
      if (rol !== undefined) cambiarRol(this.base, nombre, rol as CodigoRol)
      if (contrasena !== undefined) cambiarHash(this.base, nombre, cifrarContrasena(contrasena as string))
      if (activo !== undefined) cambiarActivo(this.base, nombre, activo as boolean)
    })
    this.autenticacion?.cerrarSesionesDe(nombre)
    return null
  }

  // Elimina al usuario. No puedes eliminarte a ti mismo ni al último de gestión activo.
  eliminar(correo: string, quien: string | null): ErrorGestion {
    const nombre = normalizarCorreo(correo)
    const actual = buscarUsuario(this.base, nombre)
    if (!actual) return { codigo: 404, mensaje: `No existe el usuario ${nombre}` }
    if (quien && normalizarCorreo(quien) === nombre) return { codigo: 409, mensaje: 'No puedes eliminar tu propio usuario' }
    if (actual.rol === 'gestion' && actual.activo === 1 && contarGestionActivos(this.base) <= 1) {
      return { codigo: 409, mensaje: 'Es el último usuario de gestión activo: el portal no puede quedarse sin administrador' }
    }
    eliminarUsuario(this.base, nombre)
    this.autenticacion?.cerrarSesionesDe(nombre)
    return null
  }
}
