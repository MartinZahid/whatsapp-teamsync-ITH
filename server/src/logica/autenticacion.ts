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
//   - La cuenta de ADMIN_CORREO es la del superadministrador: si ya existe con
//     otro rol, al arrancar lo recibe (y quien lo tenía queda como administrador).
//   Qué puede hacer cada rol se decide en transporte/http/http.ts.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { BaseDeDatos } from '../datos/conexion.js'
import { buscarUsuario, cambiarRol, contarUsuarios, crearUsuario, listarUsuarios, registrarAcceso, type CodigoRol } from '../datos/usuarios.js'

// Lo que el servidor recuerda de cada sesión (el rol NO viaja en la cookie:
// la cookie solo lleva un token aleatorio).
export interface Sesion {
  usuario: string
  rol: CodigoRol
}

const DURACION_SESION_MS = 8 * 60 * 60 * 1000 // 8 horas
const CORREO_INICIAL = 'admin@teamsync.local'

// Límite de intentos (contra quien prueba contraseñas sin parar):
// 5 fallos del mismo correo o 20 de la misma IP en 15 min bloquean hasta que
// el fallo más viejo de la ventana caduque. Entrar bien borra los del correo.
const VENTANA_FALLOS_MS = 15 * 60 * 1000
const MAX_FALLOS_CORREO = 5
const MAX_FALLOS_IP = 20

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
  // token -> a quién pertenece, con qué rol y cuándo vence
  private readonly sesiones = new Map<string, Sesion & { vence: number }>()
  // "c:<correo>" o "ip:<ip>" -> instantes (ms) de los fallos recientes, del más viejo al más nuevo
  private readonly fallos = new Map<string, number[]>()

  constructor(private readonly base: BaseDeDatos) {}

  // Segundos que faltan para poder intentar de nuevo (0 = puede intentar ya).
  esperaPara(correo: unknown, ip: string): number {
    const ahora = Date.now()
    const espera = (clave: string, maximo: number): number => {
      const lista = this.recientes(clave, ahora)
      return lista.length >= maximo ? lista[lista.length - maximo] + VENTANA_FALLOS_MS - ahora : 0
    }
    const porCorreo = typeof correo === 'string' ? espera(`c:${normalizarCorreo(correo)}`, MAX_FALLOS_CORREO) : 0
    return Math.ceil(Math.max(porCorreo, espera(`ip:${ip}`, MAX_FALLOS_IP)) / 1000)
  }

  // Devuelve el token de la sesión nueva, o null si el usuario o la contraseña no son válidos.
  // `ip` sirve para el límite de intentos (ver esperaPara).
  iniciarSesion(correo: unknown, contrasena: unknown, ip: string): string | null {
    if (typeof correo !== 'string' || typeof contrasena !== 'string') {
      this.anotarFallo(`ip:${ip}`)
      return null
    }
    const nombre = normalizarCorreo(correo)
    const encontrado = buscarUsuario(this.base, nombre)
    if (!encontrado || !encontrado.activo || !contrasenaCorrecta(contrasena, encontrado.hash)) {
      this.anotarFallo(`c:${nombre}`)
      this.anotarFallo(`ip:${ip}`)
      return null
    }

    this.fallos.delete(`c:${nombre}`)
    registrarAcceso(this.base, encontrado.id)
    const token = randomBytes(32).toString('hex')
    this.sesiones.set(token, { usuario: encontrado.usuario, rol: encontrado.rol, vence: Date.now() + DURACION_SESION_MS })
    return token
  }

  // Usuario y rol del dueño del token, o null si no hay sesión válida.
  sesionDe(token: string | null): Sesion | null {
    if (!token) return null
    const sesion = this.sesiones.get(token)
    if (!sesion) return null
    if (sesion.vence < Date.now()) {
      this.sesiones.delete(token)
      return null
    }
    return { usuario: sesion.usuario, rol: sesion.rol }
  }

  cerrarSesion(token: string | null): void {
    if (token) this.sesiones.delete(token)
  }

  // Cierra TODAS las sesiones de un usuario (al cambiarle rol, contraseña o
  // estado, o al eliminarlo): el cambio se aplica al instante.
  cerrarSesionesDe(usuario: string): void {
    for (const [token, sesion] of this.sesiones) if (sesion.usuario === usuario) this.sesiones.delete(token)
  }

  // Fallos de esa clave dentro de la ventana (y olvida los que ya caducaron).
  private recientes(clave: string, ahora: number): number[] {
    const lista = (this.fallos.get(clave) ?? []).filter((t) => t > ahora - VENTANA_FALLOS_MS)
    if (lista.length) this.fallos.set(clave, lista)
    else this.fallos.delete(clave)
    return lista
  }

  private anotarFallo(clave: string): void {
    const ahora = Date.now()
    // Si alguien prueba miles de correos distintos, se limpia lo caducado para no llenar la memoria.
    if (this.fallos.size > 10_000) for (const c of [...this.fallos.keys()]) this.recientes(c, ahora)
    this.fallos.set(clave, [...this.recientes(clave, ahora), ahora])
  }

  // Crea el primer usuario si la base todavía no tiene ninguno.
  asegurarUsuarioInicial(correo: string | undefined, contrasena: string | undefined): void {
    const dado = normalizarCorreo(correo ?? '')
    if (contarUsuarios(this.base) > 0) return this.asegurarSuperadmin(dado)
    if (dado && !esCorreo(dado)) console.log(`[Portal] ADMIN_CORREO no es un correo válido; se usa ${CORREO_INICIAL}`)
    const nombre = esCorreo(dado) ? dado : CORREO_INICIAL
    const clave = contrasena || randomBytes(6).toString('hex')
    crearUsuario(this.base, nombre, cifrarContrasena(clave), 'superadmin') // el único que administra usuarios
    console.log(`[Portal] Usuario inicial creado: ${nombre}`)
    if (!contrasena) console.log(`[Portal] Contraseña generada (anótala, no se vuelve a mostrar): ${clave}`)
  }

  // La cuenta del .env es el superadministrador. Si está activa y tiene otro rol, se le da.
  private asegurarSuperadmin(correo: string): void {
    const cuenta = buscarUsuario(this.base, correo)
    if (!cuenta || !cuenta.activo || cuenta.rol === 'superadmin') return
    this.base.transaccion(() => {
      for (const u of listarUsuarios(this.base)) if (u.rol === 'superadmin') cambiarRol(this.base, u.usuario, 'gestion')
      cambiarRol(this.base, correo, 'superadmin')
    })
    console.log(`[Portal] Superadministrador: ${correo} (la cuenta del .env)`)
  }
}
