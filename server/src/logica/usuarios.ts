// CAPA 2 · LÓGICA — usuarios del portal desde la API (los mismos que maneja
// `npm run usuarios`).
//
// GUÍA DE LECTURA:
//   - listar(): correo, si está activo y su último acceso. NUNCA la contraseña
//     (ni cifrada).
//   - alta(correo, contrasena): mismas reglas que la herramienta de consola:
//     correo válido, contraseña de al menos 4 caracteres y correo no repetido.
//     La contraseña se guarda cifrada (scrypt, ver autenticacion.ts).
//   Sin roles: cualquier usuario con sesión puede dar de alta a otro.

import type { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, crearUsuario, listarUsuarios } from '../datos/usuarios.js'
import { cifrarContrasena, esCorreo, normalizarCorreo } from './autenticacion.js'
import type { ErrorGestion } from './gestion-agentes.js'

const MINIMO_CONTRASENA = 4

export interface UsuarioPortal {
  correo: string
  activo: boolean
  ultimoAcceso: number | null   // segundos Unix
}

export class GestionUsuarios {
  constructor(private readonly base: BaseDeDatos) {}

  listar(): UsuarioPortal[] {
    return listarUsuarios(this.base).map((u) => ({
      correo: u.usuario,
      activo: u.activo === 1,
      ultimoAcceso: u.ultimoAcceso
    }))
  }

  alta(correo: unknown, contrasena: unknown): ErrorGestion {
    const nombre = typeof correo === 'string' ? normalizarCorreo(correo) : ''
    if (!esCorreo(nombre)) return { codigo: 400, mensaje: 'Escribe un correo válido (ejemplo: luis@empresa.com)' }
    if (typeof contrasena !== 'string' || contrasena.length < MINIMO_CONTRASENA) {
      return { codigo: 400, mensaje: `La contraseña debe tener al menos ${MINIMO_CONTRASENA} caracteres` }
    }
    if (buscarUsuario(this.base, nombre)) return { codigo: 409, mensaje: `Ya existe el usuario ${nombre}` }
    crearUsuario(this.base, nombre, cifrarContrasena(contrasena))
    return null
  }
}
