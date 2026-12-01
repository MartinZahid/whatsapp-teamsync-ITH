// CAPA 2 · LÓGICA — inicio de sesión del portal web (RF-16).
//
// GUÍA DE LECTURA:
//   - Contraseñas: se guardan cifradas con scrypt + una "sal" aleatoria
//     ("scrypt$<sal>$<cifra>"). Para revisar una, se cifra igual y se compara.
//   - Sesiones: al entrar se crea un token aleatorio que el navegador guarda en
//     una cookie. Viven en memoria y duran 8 h; si el servidor se reinicia,
//     hay que volver a entrar.
//   - Se entra con el CORREO (se guarda en minúsculas en la columna `username`).
//   - Usuario inicial: si la base no tiene usuarios, se crea uno con
//     ADMIN_CORREO / ADMIN_CONTRASENA (o "admin@teamsync.local" con una
//     contraseña al azar que se muestra en la consola). Más: npm run usuarios.
//   Sin roles: cualquier usuario que entra puede usar todo el portal.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, contarUsuarios, crearUsuario, registrarAcceso } from '../datos/usuarios.js'

const DURACION_SESION_MS = 8 * 60 * 60 * 1000 // 8 horas
const CORREO_INICIAL = 'admin@teamsync.local'

// --- Correos (también los usa la herramienta npm run usuarios) ---

// " Luis@Empresa.com " -> "luis@empresa.com"
export function normalizarCorreo(texto: string): string {
  return texto.trim().toLowerCase()
}

// Forma básica de un correo: algo@algo.algo, sin espacios.
export function esCorreo(texto: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto)
}

// --- Contraseñas (también las usa la herramienta npm run usuarios) ---

export function cifrarContrasena(contrasena: string): string {
  const sal = randomBytes(16).toString('hex')
  const cifra = scryptSync(contrasena, sal, 64).toString('hex')
  return `scrypt$${sal}$${cifra}`
}

export function contrasenaCorrecta(contrasena: string, guardado: string): boolean {
  const [tipo, sal, cifra] = guardado.split('$')
  if (tipo !== 'scrypt' || !sal || !cifra) return false
  const esperada = Buffer.from(cifra, 'hex')
  const recibida = scryptSync(contrasena, sal, esperada.length)
  return timingSafeEqual(recibida, esperada) // compara sin revelar en qué letra falló
}

// --- Sesiones ---

export class Autenticacion {
  // token -> a quién pertenece y cuándo vence
  private readonly sesiones = new Map<string, { usuario: string; vence: number }>()

  constructor(private readonly base: BaseDeDatos) {}

  // Devuelve el token de la sesión nueva, o null si el usuario o la contraseña no son válidos.
  iniciarSesion(correo: unknown, contrasena: unknown): string | null {
    if (typeof correo !== 'string' || typeof contrasena !== 'string') return null
    const encontrado = buscarUsuario(this.base, normalizarCorreo(correo))
    if (!encontrado || !encontrado.activo || !contrasenaCorrecta(contrasena, encontrado.hash)) return null

    registrarAcceso(this.base, encontrado.id)
    const token = randomBytes(32).toString('hex')
    this.sesiones.set(token, { usuario: encontrado.usuario, vence: Date.now() + DURACION_SESION_MS })
    return token
  }

  // Correo del usuario dueño del token, o null si no hay sesión válida.
  usuarioDe(token: string | null): string | null {
    if (!token) return null
    const sesion = this.sesiones.get(token)
    if (!sesion) return null
    if (sesion.vence < Date.now()) {
      this.sesiones.delete(token)
      return null
    }
    return sesion.usuario
  }

  cerrarSesion(token: string | null): void {
    if (token) this.sesiones.delete(token)
  }

  // Crea el primer usuario si la base todavía no tiene ninguno.
  asegurarUsuarioInicial(correo: string | undefined, contrasena: string | undefined): void {
    if (contarUsuarios(this.base) > 0) return
    const dado = normalizarCorreo(correo ?? '')
    if (dado && !esCorreo(dado)) console.log(`[Portal] ADMIN_CORREO no es un correo válido; se usa ${CORREO_INICIAL}`)
    const nombre = esCorreo(dado) ? dado : CORREO_INICIAL
    const clave = contrasena || randomBytes(6).toString('hex')
    crearUsuario(this.base, nombre, cifrarContrasena(clave))
    console.log(`[Portal] Usuario inicial creado: ${nombre}`)
    if (!contrasena) console.log(`[Portal] Contraseña generada (anótala, no se vuelve a mostrar): ${clave}`)
  }
}
