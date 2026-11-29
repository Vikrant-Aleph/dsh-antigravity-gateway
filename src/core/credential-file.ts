import fs from 'node:fs'
import { writeFileAtomicSync } from '../shared/fs-atomic.js'

/** Internal file-mirror boundary. CredentialStore owns parsing and fallback policy. */
export const credentialFile = {
  read(file: string): unknown {
    if (!fs.existsSync(file)) return undefined
    return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
  },

  write(file: string, payload: unknown): void {
    writeFileAtomicSync(file, JSON.stringify(payload, null, 2), { mode: 0o600 })
  },

  remove(file: string): void {
    if (fs.existsSync(file)) fs.unlinkSync(file)
  },

  exists(file: string): boolean {
    return fs.existsSync(file)
  },
}