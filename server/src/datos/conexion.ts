// CAPA 3 · DATOS — conexión con SQLite (sql.js).
//
// GUÍA DE LECTURA — qué hace este archivo:
//   sql.js es SQLite compilado a WebAssembly: la base vive EN MEMORIA.
//   Por eso este archivo se encarga de:
//     1. Cargar el archivo .db al arrancar (o crearlo con esquema.ts).
//     2. Guardar la memoria al disco cada pocos segundos si hubo cambios.
//     3. Guardar una última vez al cerrar el servidor.
//   El guardado es ATÓMICO: se escribe un archivo temporal y luego se
//   renombra, para que un corte a la mitad no deje el .db dañado.

import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import initSqlJs, { type Database, type SqlValue } from 'sql.js'
import { ESQUEMA, MIGRACION_V2, MIGRACION_V3 } from './esquema.js'


// Versión del esquema guardada en PRAGMA user_version.
//   1 = las 8 tablas · 2 = + tabla `roles` (users.role_ref) · 3 = + rol superadmin
// Si el esquema cambia, se sube este número y se agrega una migración.
const VERSION_ESQUEMA = 3
const INTERVALO_GUARDADO_MS = 2000


export class BaseDeDatos {
  private sucia = false
  private temporizador: NodeJS.Timeout | null = null

  private constructor(
    readonly db: Database,
    private readonly ruta: string | null
  ) {}

  // Abre (o crea) la base. Con ruta = null trabaja solo en memoria (pruebas).
  static async abrir(ruta: string | null): Promise<BaseDeDatos> {
    const SQL = await initSqlJs()
    const existe = ruta !== null && existsSync(ruta)
    const db = existe ? new SQL.Database(readFileSync(ruta)) : new SQL.Database()
    db.exec('PRAGMA foreign_keys = ON;')

    const base = new BaseDeDatos(db, ruta)
    base.prepararEsquema()
    if (ruta) {
      console.log(`[Datos] Base ${existe ? 'cargada' : 'creada'}: ${ruta}`)
      base.temporizador = setInterval(() => base.guardar(), INTERVALO_GUARDADO_MS)
    }
    return base
  }

  // Crea las tablas si la base es nueva; si viene de una versión anterior, la
  // migra; si es de una versión más nueva, no la toca.
  private prepararEsquema(): void {
    const version = this.db.exec('PRAGMA user_version;')[0].values[0][0] as number
    if (version === 0) {
      this.db.exec(ESQUEMA)
      this.db.exec(`PRAGMA user_version = ${VERSION_ESQUEMA};`)
      this.marcarCambio()
    } else if (version > VERSION_ESQUEMA) {
      throw new Error(`La base tiene la versión ${version}; este servidor solo conoce hasta la ${VERSION_ESQUEMA}`)
    } else if (version < VERSION_ESQUEMA) {
      this.migrar(version)
    }
  }

  // Aplica las migraciones que le falten a la base. Antes se copia el archivo
  // tal como está (<base>.antes-v2 o .antes-v3) y todo corre en UNA transacción:
  // si algo falla, la base queda como estaba y el servidor no arranca.
  private migrar(version: number): void {
    const respaldo = this.ruta ? `${this.ruta}.antes-v${version + 1}` : null
    if (this.ruta && respaldo && existsSync(this.ruta)) copyFileSync(this.ruta, respaldo)
    this.transaccion(() => {
      if (version < 2) this.db.exec(MIGRACION_V2)
      if (version < 3) this.db.exec(MIGRACION_V3)
      this.db.exec(`PRAGMA user_version = ${VERSION_ESQUEMA};`)
    })
    console.log(`[Datos] Base migrada a la versión ${VERSION_ESQUEMA}${respaldo ? `; copia previa: ${respaldo}` : ''}`)
  }

  // Ejecuta varias escrituras como una sola unidad: o se guardan todas o ninguna.
  transaccion<T>(trabajo: () => T): T {
    this.db.exec('BEGIN;')
    try {
      const resultado = trabajo()
      this.db.exec('COMMIT;')
      this.marcarCambio()
      return resultado
    } catch (err) {
      this.db.exec('ROLLBACK;')
      throw err
    }
  }

  // --- Los 3 métodos con los que el resto de la capa de datos habla con SQL ---
  // `?` en el SQL = parámetro; sql.js lo rellena con `parametros` en orden.
  // Así el texto del usuario nunca se mezcla con el SQL (evita inyección SQL).

  // INSERT / UPDATE / DELETE. Devuelve el id generado (útil tras un INSERT).
  ejecutar(sql: string, parametros: SqlValue[] = []): { ultimoId: number } {
    this.db.run(sql, parametros)
    this.marcarCambio()
    const ultimoId = this.db.exec('SELECT last_insert_rowid()')[0].values[0][0] as number
    return { ultimoId }
  }

  // SELECT que devuelve TODAS las filas como objetos { columna: valor }.
  todas<T = Record<string, SqlValue>>(sql: string, parametros: SqlValue[] = []): T[] {
    const consulta = this.db.prepare(sql)
    try {
      consulta.bind(parametros)
      const filas: T[] = []
      while (consulta.step()) filas.push(consulta.getAsObject() as T)
      return filas
    } finally {
      consulta.free() // libera la memoria de la consulta aunque haya error
    }
  }

  // SELECT de UNA fila (la primera) o null si no hay.
  una<T = Record<string, SqlValue>>(sql: string, parametros: SqlValue[] = []): T | null {
    return this.todas<T>(sql, parametros)[0] ?? null
  }

  marcarCambio(): void {
    this.sucia = true
  }

  // Escribe la base al disco solo si hubo cambios desde el último guardado.
  guardar(): void {
    if (!this.ruta || !this.sucia) return
    // Si el disco falla (lleno, sin permisos, archivo bloqueado) se avisa y se
    // reintenta en el siguiente ciclo; el servidor NO debe caerse por esto.
    try {
      mkdirSync(dirname(this.ruta), { recursive: true })
      const temporal = `${this.ruta}.tmp`
      writeFileSync(temporal, this.db.export())
      renameSync(temporal, this.ruta)
      this.sucia = false
    } catch (err) {
      console.error('[Datos] No se pudo guardar la base en disco:', err)
    } finally {
      // export() reabre la base internamente y se pierden los PRAGMA de sesión.
      this.db.exec('PRAGMA foreign_keys = ON;')
    }
  }

  // Copia exacta de la base (el mismo contenido del archivo .db), para Respaldo.
  copia(): Uint8Array {
    try {
      return this.db.export()
    } finally {
      // export() reabre la base internamente y se pierden los PRAGMA de sesión.
      this.db.exec('PRAGMA foreign_keys = ON;')
    }
  }

  cerrar(): void {
    if (this.temporizador) clearInterval(this.temporizador)
    this.guardar()
    this.db.close()
  }
}