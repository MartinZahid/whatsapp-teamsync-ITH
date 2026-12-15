// CAPA 3 · DATOS — tabla `users` (usuarios del portal web).
//
// GUÍA DE LECTURA:
//   La columna `username` guarda el CORREO del usuario (en minúsculas).
//   La contraseña NUNCA se guarda en texto: aquí solo llega ya cifrada
//   (`password_hash`, la cifra logica/autenticacion.ts).
//   El rol está en la tabla `roles`; `users.role_ref` apunta a ella. Aquí se
//   trabaja con su `codigo` ('gestion' | 'basico').

import type { BaseDeDatos } from './conexion.js'
import { ahora } from './tiempo.js'

export type CodigoRol = 'gestion' | 'basico'
export const ROLES: readonly CodigoRol[] = ['gestion', 'basico']

export interface Usuario {
  id: number
  usuario: string
  hash: string
  activo: number          // 1 = puede entrar, 0 = desactivado
  ultimoAcceso: number | null
  rol: CodigoRol
}

const CONSULTA = `SELECT u.id, u.username AS usuario, u.password_hash AS hash, u.active AS activo,
                         u.last_login AS ultimoAcceso, r.codigo AS rol
                    FROM users u JOIN roles r ON r.id = u.role_ref`

export function buscarUsuario(base: BaseDeDatos, usuario: string): Usuario | null {
  return base.una<Usuario>(`${CONSULTA} WHERE u.username = ?`, [usuario])
}

export function listarUsuarios(base: BaseDeDatos): Usuario[] {
  return base.todas<Usuario>(`${CONSULTA} ORDER BY u.username`)
}

export function contarUsuarios(base: BaseDeDatos): number {
  return base.una<{ total: number }>('SELECT COUNT(*) AS total FROM users')?.total ?? 0
}

export function crearUsuario(base: BaseDeDatos, usuario: string, hash: string, rol: CodigoRol): void {
  base.ejecutar(
    `INSERT INTO users (username, password_hash, role_ref, active, created_at)
     VALUES (?, ?, (SELECT id FROM roles WHERE codigo = ?), 1, ?)`,
    [usuario, hash, rol, ahora()]
  )
}

export function cambiarHash(base: BaseDeDatos, usuario: string, hash: string): void {
  base.ejecutar('UPDATE users SET password_hash = ? WHERE username = ?', [hash, usuario])
}

export function cambiarActivo(base: BaseDeDatos, usuario: string, activo: boolean): void {
  base.ejecutar('UPDATE users SET active = ? WHERE username = ?', [activo ? 1 : 0, usuario])
}

export function cambiarRol(base: BaseDeDatos, usuario: string, rol: CodigoRol): void {
  base.ejecutar('UPDATE users SET role_ref = (SELECT id FROM roles WHERE codigo = ?) WHERE username = ?', [rol, usuario])
}

export function eliminarUsuario(base: BaseDeDatos, usuario: string): void {
  base.ejecutar('DELETE FROM users WHERE username = ?', [usuario])
}

// Usuarios activos con rol de gestión (no se puede quedar en 0).
export function contarGestionActivos(base: BaseDeDatos): number {
  return base.una<{ total: number }>(
    "SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.id = u.role_ref WHERE r.codigo = 'gestion' AND u.active = 1"
  )?.total ?? 0
}

export function registrarAcceso(base: BaseDeDatos, id: number): void {
  base.ejecutar('UPDATE users SET last_login = ? WHERE id = ?', [ahora(), id])
}
