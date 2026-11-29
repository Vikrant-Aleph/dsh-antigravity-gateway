/**
 * Credential durability across Host boots with different service activation
 * order: the grant must survive whether or not the DSH credentials service
 * is mounted when the plugin activates.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CredentialStore, credentialRecordKey } from '../lib/core/credentials.js'
import { credentialFile } from '../lib/core/credential-file.js'
import { writeFileAtomicSync } from '../lib/shared/fs-atomic.js'
import { noopLogger } from '../lib/core/logger.js'

const GRANT = { refreshToken: '1//test', accessToken: 'ya29.test', expiresAt: Date.now() + 3_600_000, email: 'u@example.com' }

function fakeService() {
  const records = new Map()
  const calls = []
  return {
    calls,
    records,
    async readRecord(key) { calls.push(['read', key]); return records.get(key) },
    async modifyRecord(key, mutate) {
      calls.push(['modify', key])
      const next = await mutate(records.get(key))
      if (next === undefined) return records.get(key)
      records.set(key, next)
      return next
    },
    async deleteRecord(key) { calls.push(['delete', key]); records.delete(key) },
  }
}

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-cred-'))
  return { dir, file: path.join(dir, 'credential.json') }
}

test('no service: write and read use the owner-only file', async () => {
  const { dir, file } = tempFile()
  try {
    const store = new CredentialStore({ file, logger: noopLogger })
    assert.equal(store.backend, 'file')
    await store.write(GRANT)
    assert.deepEqual(await store.read(), GRANT)
    // POSIX mode bits are meaningful only off Windows; there the file stays
    // inside the user profile with user-data ACLs instead.
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('service present: write mirrors to BOTH backends', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    assert.equal(store.backend, 'credentials-service')
    await store.write(GRANT)
    assert.deepEqual(service.records.get(credentialRecordKey()).payload, GRANT)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), GRANT)
    assert.deepEqual(await store.read(), GRANT)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('service mounts late: file mirror is adopted and migrated', async () => {
  const { dir, file } = tempFile()
  try {
    // Boot 1: service absent â†?grant lands in the file only.
    const early = new CredentialStore({ getService: () => undefined, file, logger: noopLogger })
    await early.write(GRANT)
    assert.equal(fs.existsSync(file), true)

    // Boot 2: service present but empty â†?read must NOT report "signed out".
    const service = fakeService()
    const late = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    const read = await late.read()
    assert.deepEqual(read, GRANT)
    assert.deepEqual(service.records.get(credentialRecordKey()).payload, GRANT)
    assert.ok(service.calls.some(([op]) => op === 'modify'))
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('service record wins over an older file mirror', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const newer = { ...GRANT, accessToken: 'ya29.newer' }
    service.records.set(credentialRecordKey(), { kind: 'grant', payload: newer })
    fs.writeFileSync(file, JSON.stringify(GRANT))
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    assert.deepEqual(await store.read(), newer)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('lazy getService: service appearing after construction is picked up', async () => {
  const { dir, file } = tempFile()
  try {
    let service
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    assert.equal(store.backend, 'file')
    service = fakeService()
    assert.equal(store.backend, 'credentials-service')
    assert.deepEqual(await store.read(), GRANT)
    assert.deepEqual(service.records.get(credentialRecordKey()).payload, GRANT)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('delete removes both backends', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    await store.delete()
    assert.equal(fs.existsSync(file), false)
    assert.equal(service.records.size, 0)
    assert.equal(await store.read(), undefined)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('service read failure falls back to the file mirror', async () => {
  const { dir, file } = tempFile()
  try {
    fs.writeFileSync(file, JSON.stringify(GRANT))
    const service = {
      async readRecord() { throw new Error('store unavailable') },
      async modifyRecord() { throw new Error('store unavailable') },
      async deleteRecord() {},
    }
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    assert.deepEqual(await store.read(), GRANT)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('file mirror boundary allows a synthetic read failure, write, and removal without file I/O', async (t) => {
  const { dir, file } = tempFile()
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  let payload
  let unavailable = true
  t.mock.method(credentialFile, 'read', (target) => {
    assert.equal(target, file)
    if (unavailable) throw new Error('fixture mirror unavailable')
    return payload
  })
  t.mock.method(credentialFile, 'write', (target, value) => {
    assert.equal(target, file)
    payload = value
  })
  t.mock.method(credentialFile, 'remove', (target) => {
    assert.equal(target, file)
    payload = undefined
  })

  const store = new CredentialStore({ file })
  assert.equal(await store.readVault(), undefined)
  unavailable = false
  await store.write(GRANT)
  assert.deepEqual(payload, GRANT)
  assert.deepEqual(await store.read(), GRANT)
  await store.delete()
  assert.equal(await store.read(), undefined)
  assert.equal(fs.existsSync(file), false)
})

test('concurrent atomic writes leave valid JSON and zero orphaned temp files', async () => {
  const { dir, file } = tempFile()
  try {
    const store = new CredentialStore({ file, logger: noopLogger })
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        store.write({ ...GRANT, accessToken: `ya29.concurrent-${i}` }),
      ),
    )
    const saved = await store.read()
    assert.match(saved.accessToken, /^ya29\.concurrent-\d+$/)
    const entries = fs.readdirSync(dir)
    assert.deepEqual(entries, ['credential.json'])

    // Failed write (target path is an existing directory) cleans up its temp file.
    const dirTarget = path.join(dir, 'occupied-dir')
    fs.mkdirSync(dirTarget)
    assert.throws(() => writeFileAtomicSync(dirTarget, '{}'))
    const leftovers = fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))
    assert.deepEqual(leftovers, [])
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('multi-account vault upgrades from v1, deduplicates identities, switches with CAS, and removes cleanly', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })

    // 1. Legacy v1 single-account write remains v1 shape on disk/service.
    await store.write({ refreshToken: '1//a', accessToken: 'ya29.a', expiresAt: 10_000, email: 'a@example.com', projectId: 'proj-a' })
    const rawV1 = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(rawV1.version, undefined)
    assert.equal(rawV1.email, 'a@example.com')

    // 2. Adding second account upgrades to v2 vault and activates account B.
    const accB = await store.addAccount({ refreshToken: '1//b', accessToken: 'ya29.b', expiresAt: 20_000, email: 'b@example.com', projectId: 'proj-b' })
    const listed = await store.listAccounts()
    assert.equal(listed.accounts.length, 2)
    assert.equal(listed.activeAccountId, accB.id)
    assert.equal((await store.read()).email, 'b@example.com')

    const accA = listed.accounts.find((a) => a.email === 'a@example.com')
    assert.ok(accA)

    // 3. Updating non-active account A preserves active B.
    await store.updateAccount(accA.id, { refreshToken: '1//a', accessToken: 'ya29.a2', expiresAt: 30_000, email: 'a@example.com', projectId: 'proj-a' })
    assert.equal((await store.read()).email, 'b@example.com')

    // 4. Duplicate email updates in place without creating a 3rd entry.
    await store.addAccount({ refreshToken: '1//a-new', accessToken: 'ya29.a3', expiresAt: 40_000, email: 'A@example.com', projectId: 'proj-a' }, { activate: false })
    assert.equal((await store.listAccounts()).accounts.length, 2)
    assert.equal((await store.read()).email, 'b@example.com')

    // 5. CAS switchAccountIfCurrent prevents double-skipping.
    assert.equal(await store.switchAccountIfCurrent('wrong-id', accA.id), false)
    assert.equal(await store.switchAccountIfCurrent(accB.id, accA.id), true)
    assert.equal((await store.read()).email, 'A@example.com')

    // 6. Removing active account A promotes B back to active; removing B clears storage.
    const rem1 = await store.removeAccount(accA.id)
    assert.equal(rem1.removed, true)
    assert.equal(rem1.nextActiveId, accB.id)
    assert.equal((await store.read()).email, 'b@example.com')

    const rem2 = await store.removeAccount()
    assert.equal(rem2.removed, true)
    assert.equal(rem2.nextActiveId, undefined)
    assert.equal(await store.read(), undefined)
    assert.equal(fs.existsSync(file), false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('reopens a persisted v2 vault and mirrors it without changing account identities', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const first = { id: 'fixture-a', refreshToken: 'fixture-refresh-a', email: 'a@example.test', addedAt: 1000 }
    const second = { id: 'fixture-b', refreshToken: 'fixture-refresh-b', email: 'b@example.test', addedAt: 2000 }
    const saved = { version: 2, activeAccountId: second.id, accounts: [first, second] }
    fs.writeFileSync(file, JSON.stringify(saved))

    const fallback = new CredentialStore({ file })
    assert.deepEqual(await fallback.readVault(), saved)
    const mounted = new CredentialStore({ file, getService: () => service })
    assert.deepEqual(await mounted.readVault(), saved)
    assert.deepEqual(service.records.get(credentialRecordKey()), { kind: 'grant', payload: saved })

    await mounted.setActiveAccount(first.id)
    const switched = { ...saved, activeAccountId: first.id }
    // Inspect the service before any readVault() can repopulate it from disk.
    assert.deepEqual(service.records.get(credentialRecordKey()), { kind: 'grant', payload: switched })
    assert.deepEqual(await new CredentialStore({ file }).readVault(), switched)
    assert.deepEqual(await new CredentialStore({ file, service }).readVault(), switched)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), switched)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a sign-out that starts during a migration still prevents restoration', async () => {
  const { dir, file } = tempFile()
  try {
    fs.writeFileSync(file, JSON.stringify(GRANT))
    const records = new Map()
    let releaseDelete
    const deleteGate = new Promise((resolve) => { releaseDelete = resolve })
    let deleteEntered
    const deleteStarted = new Promise((resolve) => { deleteEntered = resolve })
    const service = {
      async readRecord(key) { return records.get(key) },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key))
        if (next !== undefined) records.set(key, next)
        return records.get(key)
      },
      async deleteRecord(key) {
        deleteEntered()
        await deleteGate
        records.delete(key)
      },
    }
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    // Delete owns the write lock first; the read is queued behind it.
    const deleting = store.delete()
    await deleteStarted
    const reading = store.readVault()
    releaseDelete()
    await deleting
    assert.equal(await reading, undefined, 'the queued read must not migrate the deleted grant back')
    assert.equal(records.size, 0, 'the host slot stays empty')
    assert.equal(fs.existsSync(file), false, 'the mirror stays deleted')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a parseable record created concurrently wins over the mirror', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const concurrent = { id: 'acct:concurrent', refreshToken: '1//concurrent', email: 'concurrent@example.test' }
    fs.writeFileSync(file, JSON.stringify(GRANT))
    let firstRead = true
    service.readRecord = async (key) => {
      if (firstRead) {
        firstRead = false
        return undefined
      }
      return service.records.get(key)
    }
    service.records.set(credentialRecordKey(), { kind: 'grant', payload: concurrent })
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    const vault = await store.readVault()
    assert.equal(vault.accounts[0].email, 'concurrent@example.test', 'the service record is authoritative')
    assert.equal(service.records.get(credentialRecordKey()).payload.email, 'concurrent@example.test')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('an unparseable record seen only inside the migration returns no vault', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    fs.writeFileSync(file, JSON.stringify(GRANT))
    let firstRead = true
    service.readRecord = async (key) => {
      if (firstRead) {
        firstRead = false
        return undefined
      }
      return service.records.get(key)
    }
    service.records.set(credentialRecordKey(), { kind: 'grant', payload: { future: 'format' } })
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    assert.equal(await store.readVault(), undefined, 'the unrecognized winner is not replaced by the mirror')
    assert.equal(service.records.get(credentialRecordKey()).payload.future, 'format', 'the record is not overwritten')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('switchAccountIfCurrent re-checks the caller guard inside the write lock', async () => {
  const { dir, file } = tempFile()
  try {
    const store = new CredentialStore({ file, logger: noopLogger })
    await store.addAccount({ refreshToken: '1//a', email: 'a@example.test' })
    const second = await store.addAccount({ refreshToken: '1//b', email: 'b@example.test' }, { activate: false })
    const first = (await store.listAccounts()).accounts.find((account) => account.email === 'a@example.test')
    let allowed = false
    assert.equal(await store.switchAccountIfCurrent(first.id, second.id, () => allowed), false)
    assert.equal((await store.read()).email, 'a@example.test', 'the guard blocks the write')
    allowed = true
    assert.equal(await store.switchAccountIfCurrent(first.id, second.id, () => allowed), true)
    assert.equal((await store.read()).email, 'b@example.test')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})


test('an unparseable host record counts as present during sign-out', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    // Another writer replaced the payload with a shape this version cannot read.
    service.records.set(credentialRecordKey(), { kind: 'grant', payload: { future: 'format' } })
    service.deleteRecord = async () => { throw new Error('store refuses deletes') }
    await assert.rejects(store.delete(), (error) => error.code === 'TRANSPORT')
    assert.equal(fs.existsSync(file), true, 'the mirror is restored so the state stays consistent')
    assert.equal(service.records.has(credentialRecordKey()), true, 'the unknown record is left alone')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('sign-out is not reported as done while the host still holds the grant', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    service.deleteRecord = async () => { throw new Error('store locked') }
    await assert.rejects(store.delete(), (error) => error.code === 'TRANSPORT')
    assert.deepEqual(await store.read(), GRANT, 'the grant is still in effect')
    assert.equal(fs.existsSync(file), true, 'both backends still agree')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('sign-out succeeds when the store throws after the record is already gone', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    service.deleteRecord = async (key) => {
      service.records.delete(key)
      throw new Error('connection reset after delete')
    }
    await store.delete()
    assert.equal(await store.read(), undefined)
    assert.equal(fs.existsSync(file), false)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('a rejected host write is reported and the old record stays authoritative', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    await store.write(GRANT)
    service.modifyRecord = async () => { throw new Error('store is read-only') }
    await assert.rejects(store.write({ ...GRANT, accessToken: 'ya29.newer' }), (error) => error.code === 'TRANSPORT')
    assert.equal((await store.read()).accessToken, GRANT.accessToken)
    assert.equal(service.records.size, 1, 'the existing record is never deleted on a failed write')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('mirror migration never overwrites an existing host record, even an unparseable one', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const opaque = { kind: 'grant', payload: { unexpected: 'shape from another writer' } }
    fs.writeFileSync(file, JSON.stringify(GRANT))
    service.readRecord = async () => ({ kind: 'grant', payload: undefined })
    service.modifyRecord = async (key, mutate) => {
      const next = await mutate(opaque)
      if (next !== undefined) service.records.set(key, next)
      return service.records.get(key)
    }
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    // An unrecognized record wins over the mirror: refuse to serve a substitute grant.
    assert.equal(await store.readVault(), undefined)
    assert.equal(service.records.size, 0, 'the opaque record was left untouched')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('mirror migration never overwrites a record created concurrently', async () => {
  const { dir, file } = tempFile()
  try {
    const service = fakeService()
    const concurrent = { id: 'acct:concurrent', refreshToken: '1//concurrent', email: 'concurrent@example.test' }
    fs.writeFileSync(file, JSON.stringify(GRANT))
    // The slot looks empty at read time; another writer fills it before the migrate callback.
    let firstRead = true
    service.readRecord = async (key) => {
      if (firstRead) {
        firstRead = false
        return undefined
      }
      return service.records.get(key)
    }
    service.records.set(credentialRecordKey(), { kind: 'grant', payload: concurrent })
    const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
    const vault = await store.readVault()
    assert.equal(vault.accounts[0].email, 'concurrent@example.test')
    assert.equal(service.records.get(credentialRecordKey()).payload.email, 'concurrent@example.test')
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})

test('accounts sharing aicode-consumers projectId do not overwrite each other', async () => {
  const { dir, file } = tempFile()
  try {
    const store = new CredentialStore({ file, logger: noopLogger })
    await store.addAccount({
      refreshToken: '1//alice',
      accessToken: 'ya29.alice',
      expiresAt: 10_000,
      email: 'alice@gmail.com',
      projectId: 'aicode-consumers',
    })
    await store.addAccount({
      refreshToken: '1//bob',
      accessToken: 'ya29.bob',
      expiresAt: 20_000,
      email: 'bob@gmail.com',
      projectId: 'aicode-consumers',
    })
    // Even without email, shared projectId aicode-consumers must not merge distinct refreshTokens.
    await store.addAccount({
      refreshToken: '1//charlie',
      accessToken: 'ya29.charlie',
      expiresAt: 30_000,
      projectId: 'aicode-consumers',
    })

    const listed = await store.listAccounts()
    assert.equal(listed.accounts.length, 3)
    assert.ok(listed.accounts.some((a) => a.email === 'alice@gmail.com'))
    assert.ok(listed.accounts.some((a) => a.email === 'bob@gmail.com'))
    assert.ok(listed.accounts.some((a) => a.refreshToken === '1//charlie'))

    // No-email accounts with shared projectId derive unique token-hashed IDs (never proj:aicode-consumers).
    const noEmailA = await store.addAccount({ refreshToken: '1//noemail-a', accessToken: 'ya29.na', expiresAt: 10_000, projectId: 'aicode-consumers' })
    const noEmailB = await store.addAccount({ refreshToken: '1//noemail-b', accessToken: 'ya29.nb', expiresAt: 10_000, projectId: 'aicode-consumers' })
    assert.ok(noEmailA.id.startsWith('acct:'))
    assert.ok(noEmailB.id.startsWith('acct:'))
    assert.notEqual(noEmailA.id, noEmailB.id)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
})
