// CAPA 3 · DATOS — tabla `users` (usuarios del portal web).
//
// GUÍA DE LECTURA:
//   La columna `username` guarda el CORREO del usuario (en minúsculas).
//   La contraseña NUNCA se guarda en texto: aquí solo llega ya cifrada
//   (`password_hash`, la cifra logica/autenticacion.ts).
//   La columna `role` existe en la base, pero el portal no usa roles:
//   todos los usuarios se guardan como 'gestion'.

import type { BaseDeDatos } from './conexion.js'
import { ahora } from './tiempo.js'

export interface Usuario {
  id: number
  usuario: string
  hash: string
  activo: number          // 1 = puede entrar, 0 = desactivado
  ultimoAcceso: number | null
}

const COLUMNAS = 'id, username AS usuario, password_hash AS hash, active AS activo, last_login AS ultimoAcceso'

export function buscarUsuario(base: BaseDeDatos, usuario: string): Usuario | null {
  return base.una<Usuario>(`SELECT ${COLUMNAS} FROM users WHERE username = ?`, [usuario])
}

export function listarUsuarios(base: BaseDeDatos): Usuario[] {
  return base.todas<Usuario>(`SELECT ${COLUMNAS} FROM users ORDER BY username`)
}

export function contarUsuarios(base: BaseDeDatos): number {
  return base.una<{ total: number }>('SELECT COUNT(*) AS total FROM users')?.total ?? 0
}

export function crearUsuario(base: BaseDeDatos, usuario: string, hash: string): void {
  base.ejecutar(
    "INSERT INTO users (username, password_hash, role, active, created_at) VALUES (?, ?, 'gestion', 1, ?)",
    [usuario, hash, ahora()]
  )
}

export function cambiarHash(base: BaseDeDatos, usuario: string, hash: string): void {
  base.ejecutar('UPDATE users SET password_hash = ? WHERE username = ?', [hash, usuario])
}

export function cambiarActivo(base: BaseDeDatos, usuario: string, activo: boolean): void {
  base.ejecutar('UPDATE users SET active = ? WHERE username = ?', [activo ? 1 : 0, usuario])
}

export function registrarAcceso(base: BaseDeDatos, id: number): void {
  base.ejecutar('UPDATE users SET last_login = ? WHERE id = ?', [ahora(), id])
}
