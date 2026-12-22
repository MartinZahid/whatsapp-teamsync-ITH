// Memoria RAM (MB) que ocupa un proceso, en Windows o en Linux/Mac.
import { execFileSync } from 'node:child_process'

export function memoriaMB(pid) {
  try {
    if (process.platform === 'win32') {
      // "node.exe","1234","Console","1","45,678 KB" -> el último dato es la memoria
      const linea = execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' })
      const kb = Number(linea.trim().split('","').pop().replace(/\D/g, ''))
      return kb ? kb / 1024 : null
    }
    return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' })) / 1024
  } catch {
    return null // es un dato extra: si no se puede leer, la prueba sigue
  }
}
