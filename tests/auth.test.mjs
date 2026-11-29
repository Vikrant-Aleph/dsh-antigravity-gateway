import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { AuthManager, antigravityAuthStorePath } from '../lib/core/auth.js'
import { CredentialStore } from '../lib/core/credentials.js'
import { loginListener } from '../lib/core/login-listener.js'
import { AgyTransport } from '../lib/core/transport/index.js'
import { noopLogger } from '../lib/core/logger.js'

test('importFromAntigravityAuth reads sibling auth.json read-only and stores refreshed grant', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-import-'))
  const envKey = process.platform === 'win32' ? 'LOCALAPPDATA' : 'XDG_DATA_HOME'
  const prevEnv = process.env[envKey]
  process.env[envKey] = dir
  try {
    const store = new CredentialStore({ file: path.join(dir, 'gateway-cred.json'), logger: noopLogger })
    const transport = new AgyTransport({})
    const plainFetch = async (url) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(
          JSON.stringify({ access_token: 'ya29.imported', refresh_token: '1//rotated', expires_in: 3600 }),
          { status: 200 },
        )
      }
      if (String(url).includes('userinfo')) {
        return new Response(JSON.stringify({ email: 'imported@example.com' }), { status: 200 })
      }
      throw new Error(`unexpected fetch: ${url}`)
    }
    const auth = new AuthManager({ store, transport, plainFetch, logger: noopLogger })

    await assert.rejects(auth.importFromAntigravityAuth(), (err) => err.code === 'MISSING_CREDENTIAL')

    const siblingFile = antigravityAuthStorePath()
    fs.mkdirSync(path.dirname(siblingFile), { recursive: true })
    fs.writeFileSync(siblingFile, '{not-json', 'utf8')
    await assert.rejects(auth.importFromAntigravityAuth(), (err) => err.code === 'INVALID_CREDENTIAL')

    fs.writeFileSync(siblingFile, JSON.stringify({ projectId: 'p1' }), 'utf8')
    await assert.rejects(auth.importFromAntigravityAuth(), (err) => err.code === 'INVALID_CREDENTIAL')

    const originalContent = JSON.stringify({ refreshToken: '1//sibling', projectId: 'proj-sibling' })
    fs.writeFileSync(siblingFile, originalContent, 'utf8')
    const result = await auth.importFromAntigravityAuth()
    assert.deepEqual(result, { email: 'imported@example.com', projectId: 'proj-sibling' })

    // Sibling file was never mutated.
    assert.equal(fs.readFileSync(siblingFile, 'utf8'), originalContent)
    const saved = await store.read()
    assert.equal(saved.refreshToken, '1//rotated')
    assert.equal(saved.accessToken, 'ya29.imported')
    assert.equal(saved.projectId, 'proj-sibling')

    await transport.close()
  } finally {
    if (prevEnv === undefined) delete process.env[envKey]
    else process.env[envKey] = prevEnv
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('discoverAccountMetadata extracts projectId and tier across endpoint fallbacks', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-meta-'))
  try {
    const store = new CredentialStore({ file: path.join(dir, 'cred.json'), logger: noopLogger })
    const seen = []
    const transport = {
      async request({ url }) {
        seen.push(url)
        if (String(url).startsWith('https://first.invalid')) {
          return new Response('unavailable', { status: 503 })
        }
        return new Response(
          JSON.stringify({
            cloudaicompanionProject: { id: 'proj-obj' },
            currentTier: { id: 'free-tier', name: 'Antigravity' },
            paidTier: { id: 'g1-pro-tier', name: 'Google AI Pro' },
          }),
          { status: 200 },
        )
      },
      idleTimeoutMs: 5000,
      async close() {},
    }
    const auth = new AuthManager({
      store,
      transport,
      endpoints: ['https://first.invalid', 'https://second.invalid'],
      logger: noopLogger,
    })

    const meta = await auth.discoverAccountMetadata('ya29.token')
    assert.equal(seen.length, 2)
    assert.equal(meta.projectId, 'proj-obj')
    assert.deepEqual(meta.tier, {
      current: { id: 'free-tier', name: 'Antigravity' },
      paid: { id: 'g1-pro-tier', name: 'Google AI Pro' },
    })

    const status = await auth.status()
    assert.equal(status.tier, undefined) // not logged in yet
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('AuthManager waits for the listener to bind, then cancels and closes it', async (t) => {
  for (const [key, value] of Object.entries({
    ANTIGRAVITY_OAUTH_CLIENT_ID: 'synthetic-client-id',
    ANTIGRAVITY_OAUTH_CLIENT_SECRET: 'synthetic-client-secret',
  })) {
    const original = process.env[key]
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
    process.env[key] = value
  }

  let finishBinding
  const binding = new Promise((resolve) => { finishBinding = resolve })
  let rejectCallback
  const completed = new Promise((_resolve, reject) => { rejectCallback = reject })
  const cancellation = new Error('synthetic listener cancellation')
  const start = t.mock.method(loginListener, 'start', (_expected, { signal }) => {
    signal.addEventListener('abort', () => rejectCallback(cancellation), { once: true })
    return binding
  })
  const openUrl = t.mock.fn(() => true)
  const plainFetch = t.mock.fn(() => assert.fail('Cancelling before a callback must not fetch tokens'))
  const auth = new AuthManager({
    store: { backend: 'credentials-service', async listAccounts() { return { accounts: [] } } },
    transport: {},
    openUrl,
    plainFetch,
  })

  let loginSettled = false
  const login = auth.login({ port: 0, timeoutMs: 10_000 })
  void login.finally(() => { loginSettled = true }).catch(() => {})
  assert.equal(start.mock.callCount(), 1)
  const [, { port, timeoutMs, signal }] = start.mock.calls[0].arguments
  assert.equal(port, 0)
  assert.equal(timeoutMs, 10_000)
  const bindingStatus = await auth.status()
  assert.equal(loginSettled, false)
  assert.equal(bindingStatus.loginPending, false)
  assert.equal(bindingStatus.loginUrl, undefined)
  assert.equal(openUrl.mock.callCount(), 0)

  const close = t.mock.fn(() => assert.equal(signal.aborted, true))
  finishBinding({ port: 43210, completed, close })
  const handle = await login
  const pending = await auth.status()
  assert.equal(pending.loginPending, true)
  assert.equal(pending.loginUrl, handle.url)
  assert.equal(new URL(handle.url).searchParams.get('redirect_uri'), 'http://localhost:43210/oauth-callback')
  assert.equal(openUrl.mock.callCount(), 1)
  assert.deepEqual(openUrl.mock.calls[0].arguments, [handle.url])
  assert.equal(signal.aborted, false)
  assert.equal(close.mock.callCount(), 0)

  assert.equal(auth.cancelLogin(), true)
  assert.equal(signal.aborted, true)
  assert.equal(close.mock.callCount(), 1)
  await assert.rejects(handle.done, (error) => error === cancellation)
  const cancelled = await auth.status()
  assert.equal(cancelled.loginPending, false)
  assert.equal(cancelled.loginUrl, undefined)
  assert.equal(auth.cancelLogin(), false)
  assert.equal(plainFetch.mock.callCount(), 0)
})

test('AuthManager handle cancellation preserves the active account and allows a successful retry', async (t) => {
  const oauthEnv = {
    ANTIGRAVITY_OAUTH_CLIENT_ID: 'synthetic-client-id',
    ANTIGRAVITY_OAUTH_CLIENT_SECRET: 'synthetic-client-secret',
  }
  for (const [key, value] of Object.entries(oauthEnv)) {
    const original = process.env[key]
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
    process.env[key] = value
  }

  const oldAccount = { id: 'old', email: 'old@example.test', refreshToken: 'synthetic-old-refresh' }
  const accounts = [oldAccount]
  let activeAccountId = oldAccount.id
  const store = {
    backend: 'credentials-service',
    async listAccounts() { return { activeAccountId, accounts: [...accounts] } },
    async addAccount(credential, { activate }) {
      const account = { ...credential, id: 'new' }
      accounts.push(account)
      if (activate) activeAccountId = account.id
      return account
    },
  }
  let releaseExchange
  const exchangeGate = new Promise((resolve) => { releaseExchange = resolve })
  let plainFetchCalls = 0
  const auth = new AuthManager({
    store,
    openUrl: () => true,
    endpoints: [],
    transport: {},
    async plainFetch(url, { signal }) {
      plainFetchCalls += 1
      if (url === 'https://oauth2.googleapis.com/token') {
        await exchangeGate
        signal.throwIfAborted()
        return Response.json({ access_token: 'synthetic-access', refresh_token: 'synthetic-new-refresh' })
      }
      assert.equal(url, 'https://www.googleapis.com/oauth2/v2/userinfo')
      return Response.json({ email: 'new@example.test' })
    },
  })
  t.after(() => {
    auth.cancelLogin()
    releaseExchange()
  })

  const before = await auth.status()
  const first = await auth.login({ port: 0, timeoutMs: 10_000 })
  const pending = await auth.status()
  assert.equal(pending.loginPending, true)
  assert.equal(pending.loginUrl, first.url)
  assert.equal(pending.activeAccountId, oldAccount.id)

  first.cancel()
  await assert.rejects(first.done, { code: 'ABORTED' })
  const cancelled = await auth.status()
  assert.equal(cancelled.loginPending, false)
  assert.equal(cancelled.loginUrl, undefined)
  assert.equal(cancelled.activeAccountId, oldAccount.id)
  assert.deepEqual(cancelled.accounts, before.accounts)
  assert.equal(plainFetchCalls, 0)

  // Reuse the same port to verify cancellation also released the callback listener.
  const firstRedirect = new URL(new URL(first.url).searchParams.get('redirect_uri'))
  const port = Number(firstRedirect.port)
  assert.ok(port > 0)
  const retry = await auth.login({ port, timeoutMs: 10_000 })
  const retryPending = await auth.status()
  assert.equal(retryPending.loginPending, true)
  assert.equal(retryPending.loginUrl, retry.url)
  assert.equal(retryPending.loginError, undefined)

  const authorization = new URL(retry.url)
  const redirect = new URL(authorization.searchParams.get('redirect_uri'))
  const callback = new URL(`http://127.0.0.1:${port}`)
  callback.pathname = redirect.pathname
  callback.searchParams.set('code', 'synthetic-code')
  callback.searchParams.set('state', authorization.searchParams.get('state'))
  // Drain a direct loopback response before completing sign-in and closing the listener.
  const statusCode = await new Promise((resolve, reject) => {
    http.get(callback, { agent: false, signal: AbortSignal.timeout(10_000) }, (response) => {
      response.on('error', reject)
      response.on('end', () => resolve(response.statusCode))
      response.resume()
    }).on('error', reject)
  })
  assert.equal(statusCode, 200)
  assert.equal((await auth.status()).loginPending, true)
  releaseExchange()

  const completed = await retry.done
  assert.deepEqual(completed, { accountId: 'new', email: 'new@example.test' })
  const after = await auth.status()
  assert.equal(after.loginPending, false)
  assert.equal(after.loginUrl, undefined)
  assert.equal(after.loginError, undefined)
  assert.equal(after.activeAccountId, completed.accountId)
  assert.equal(after.accounts.length, 2)
  assert.deepEqual(after.accounts.find(({ id }) => id === oldAccount.id), { ...before.accounts[0], active: false })
  assert.equal(auth.cancelLogin(), false)
})

test('cancelling a real callback listener settles the login promise promptly', async () => {
  const auth = new AuthManager({
    store: { backend: 'credentials-service', async listAccounts() { return { accounts: [] } } },
    transport: {},
    openUrl: () => true,
  })
  const started = Date.now()
  const pending = auth.login({ port: 0, timeoutMs: 20_000 })
  assert.equal(auth.cancelLogin(), true)
  await assert.rejects(pending, (error) => error.code === 'ABORTED')
  assert.ok(Date.now() - started < 5_000, 'cancellation must not wait for the login timeout')
})

test('cancelling while the callback listener is still binding is effective', async (t) => {
  let finishBinding
  const binding = new Promise((resolve) => { finishBinding = resolve })
  const close = t.mock.fn()
  t.mock.method(loginListener, 'start', async (_expected, { signal }) => {
    await binding
    if (signal.aborted) {
      const error = new Error('synthetic cancel')
      error.code = 'ABORTED'
      throw error
    }
    return { port: 43213, completed: new Promise(() => {}), close }
  })
  const auth = new AuthManager({
    store: { backend: 'credentials-service', async listAccounts() { return { accounts: [] } } },
    transport: {},
    openUrl: () => true,
  })
  const pending = auth.login({ port: 0, timeoutMs: 10_000 })
  assert.equal(auth.cancelLogin(), true, 'cancel must work before the listener resolves')
  finishBinding()
  await assert.rejects(pending, (error) => error.code === 'ABORTED')
  const status = await auth.status()
  assert.equal(status.loginPending, false)
  assert.equal(status.loginUrl, undefined)
  assert.equal(close.mock.callCount(), 0, 'a cancelled binding never exposes a listener')
})

test('a cancelled sign-in cannot persist after the callback wins the race', async (t) => {
  let resolveCallback
  const completed = new Promise((resolve) => { resolveCallback = resolve })
  const close = t.mock.fn()
  t.mock.method(loginListener, 'start', async () => ({ port: 43211, completed, close }))
  let metadataEntered
  const entered = new Promise((resolve) => { metadataEntered = resolve })
  let releaseMetadata
  const metadataGate = new Promise((resolve) => { releaseMetadata = resolve })
  let added = 0
  const store = {
    backend: 'credentials-service',
    async listAccounts() { return { accounts: [] } },
    async addAccount() { added += 1; return { id: 'synthetic' } },
  }
  const auth = new AuthManager({
    store,
    openUrl: () => true,
    endpoints: ['https://metadata.invalid'],
    transport: {
      async request() {
        metadataEntered()
        await metadataGate
        return Response.json({ cloudaicompanionProject: 'synthetic-project' })
      },
    },
    async plainFetch(url) {
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        return Response.json({ access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_in: 3600 })
      }
      return Response.json({ email: 'synthetic@example.test' })
    },
  })
  const handle = await auth.login({ port: 0, timeoutMs: 10_000 })
  resolveCallback({ code: 'synthetic-code', verifier: 'synthetic-verifier' })
  // Cancel while the flow is past the token exchange but before it commits.
  await entered
  assert.equal(auth.cancelLogin(), true)
  releaseMetadata()
  await assert.rejects(handle.done, (error) => error.code === 'ABORTED')
  assert.equal(added, 0, 'a cancelled sign-in must not store credentials')
  const status = await auth.status()
  assert.equal(status.loginPending, false)
  assert.equal(status.loginUrl, undefined)
})

test('once the credential write starts, cancellation is refused and the sign-in completes', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-store-race-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  let resolveCallback
  const completed = new Promise((resolve) => { resolveCallback = resolve })
  t.mock.method(loginListener, 'start', async () => ({ port: 43212, completed, close: () => {} }))
  const file = path.join(dir, 'credential.json')
  let releaseRead
  const readGate = new Promise((resolve) => { releaseRead = resolve })
  let readEntered
  const entered = new Promise((resolve) => { readEntered = resolve })
  const records = new Map()
  const service = {
    async readRecord(key) {
      readEntered()
      await readGate
      return records.get(key)
    },
    async modifyRecord(key, mutate) {
      const next = await mutate(records.get(key))
      if (next !== undefined) records.set(key, next)
      return records.get(key)
    },
    async deleteRecord(key) { records.delete(key) },
  }
  const store = new CredentialStore({ getService: () => service, file, logger: noopLogger })
  const auth = new AuthManager({
    store,
    openUrl: () => true,
    endpoints: ['https://metadata.invalid'],
    transport: { async request() { return Response.json({ cloudaicompanionProject: 'synthetic-project' }) } },
    async plainFetch(url) {
      if (String(url) === 'https://oauth2.googleapis.com/token') {
        return Response.json({ access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_in: 3600 })
      }
      return Response.json({ email: 'synthetic@example.test' })
    },
  })
  const handle = await auth.login({ port: 0, timeoutMs: 10_000 })
  resolveCallback({ code: 'synthetic-code', verifier: 'synthetic-verifier' })
  // The flow reaches the store write and blocks inside its read.
  await entered
  assert.equal(auth.cancelLogin(), false, 'a started commit must not be reported as cancelled')
  releaseRead()
  const done = await handle.done
  assert.match(done.accountId, /^acct:[0-9a-f]{12}$/)
  assert.equal(records.size, 1, 'the account is committed')
  assert.equal(fs.existsSync(file), true, 'the mirror is written')
  assert.equal((await auth.status()).loginPending, false)
})

test('getCredential decouples caller abort signals from shared single-flight token refresh', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-abort-'))
  try {
    const file = path.join(dir, 'cred.json')
    fs.writeFileSync(file, JSON.stringify({ refreshToken: '1//r', accessToken: 'ya29.expired', expiresAt: 1 }))
    const store = new CredentialStore({ file, logger: noopLogger })
    const transport = new AgyTransport({})

    let refreshCalls = 0
    let releaseRefresh
    const refreshGate = new Promise((resolve) => {
      releaseRefresh = resolve
    })

    const plainFetch = async (_url, init) => {
      refreshCalls += 1
      await refreshGate
      assert.equal(init?.signal?.aborted, false)
      return new Response(JSON.stringify({ access_token: 'ya29.fresh', expires_in: 3600 }), { status: 200 })
    }

    const auth = new AuthManager({ store, transport, plainFetch, logger: noopLogger })
    const controllerA = new AbortController()
    const controllerB = new AbortController()

    const reqA = auth.getCredential(controllerA.signal)
    const reqB = auth.getCredential(controllerB.signal)

    // Allow store.read() to enter refreshInFlight, then abort caller A only.
    await new Promise((r) => setTimeout(r, 15))
    controllerA.abort()

    await assert.rejects(reqA, (err) => err.code === 'ABORTED')
    releaseRefresh()

    const credB = await reqB
    assert.equal(credB.accessToken, 'ya29.fresh')
    assert.equal(refreshCalls, 1)

    await transport.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('logout() during an in-flight refresh prevents stale credential write-back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-logout-race-'))
  try {
    const file = path.join(dir, 'cred.json')
    fs.writeFileSync(file, JSON.stringify({ refreshToken: '1//r', accessToken: 'ya29.expired', expiresAt: 1 }))
    const store = new CredentialStore({ file, logger: noopLogger })
    const transport = new AgyTransport({})

    let releaseRefresh
    const refreshGate = new Promise((resolve) => {
      releaseRefresh = resolve
    })
    const plainFetch = async () => {
      await refreshGate
      return new Response(JSON.stringify({ access_token: 'ya29.zombie', expires_in: 3600 }), { status: 200 })
    }

    const auth = new AuthManager({ store, transport, plainFetch, logger: noopLogger })
    const pendingRefresh = auth.getCredential()
    await new Promise((r) => setTimeout(r, 15))

    await auth.logout()
    releaseRefresh()

    await assert.rejects(pendingRefresh, (err) => err.code === 'ABORTED')
    assert.equal(await store.read(), undefined)
    assert.equal(fs.existsSync(file), false)

    await transport.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('AuthManager manages multiple accounts, isolated refreshes, switchAccount, and per-account logout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-multi-'))
  try {
    const file = path.join(dir, 'cred.json')
    const store = new CredentialStore({ file, logger: noopLogger })
    const acc1 = await store.addAccount({ refreshToken: '1//one', accessToken: 'ya29.one', expiresAt: Date.now() + 3_600_000, email: 'one@example.com', projectId: 'p1' })
    const acc2 = await store.addAccount({ refreshToken: '1//two', accessToken: 'ya29.expired', expiresAt: 1, email: 'two@example.com', projectId: 'p2' }, { activate: false })

    const transport = new AgyTransport({})
    const plainFetch = async (_url, init) => {
      const form = new URLSearchParams(String(init?.body ?? ''))
      const rt = form.get('refresh_token')
      return new Response(JSON.stringify({ access_token: `ya29.refreshed.${rt}`, expires_in: 3600 }), { status: 200 })
    }
    const auth = new AuthManager({ store, transport, plainFetch, logger: noopLogger })

    const st1 = await auth.status()
    assert.equal(st1.loggedIn, true)
    assert.equal(st1.email, 'one@example.com')
    assert.equal(st1.accounts.length, 2)
    assert.equal(st1.activeAccountId, acc1.id)

    // Background refresh for acc2 does not alter active acc1.
    const refreshed2 = await auth.getCredentialForAccount(acc2.id)
    assert.equal(refreshed2.accessToken, 'ya29.refreshed.1//two')
    assert.equal((await auth.getCredential()).email, 'one@example.com')

    await auth.switchAccount(acc2.id)
    assert.equal((await auth.status()).email, 'two@example.com')

    // Removing acc1 leaves acc2 active.
    await auth.logout(acc1.id)
    const st2 = await auth.status()
    assert.equal(st2.accounts.length, 1)
    assert.equal(st2.email, 'two@example.com')

    await auth.logout(undefined, true)
    assert.equal((await auth.status()).loggedIn, false)
    await transport.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('switchAccount does not abort an in-flight token refresh for another account', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agw-auth-switch-race-'))
  try {
    const file = path.join(dir, 'cred.json')
    const store = new CredentialStore({ file, logger: noopLogger })
    const acc1 = await store.addAccount({ refreshToken: '1//one', accessToken: 'ya29.exp', expiresAt: 1, email: 'one@example.com' })
    const acc2 = await store.addAccount({ refreshToken: '1//two', accessToken: 'ya29.two', expiresAt: Date.now() + 3_600_000, email: 'two@example.com' }, { activate: false })

    const transport = new AgyTransport({})
    let releaseRefresh
    const plainFetch = async () => {
      await new Promise((resolve) => { releaseRefresh = resolve })
      return new Response(JSON.stringify({ access_token: 'ya29.fresh-one', expires_in: 3600 }), { status: 200 })
    }
    const auth = new AuthManager({ store, transport, plainFetch, logger: noopLogger })

    const inflight = auth.getCredentialForAccount(acc1.id)
    while (!releaseRefresh) await new Promise((r) => setTimeout(r, 5))

    await auth.switchAccount(acc2.id)
    releaseRefresh()

    const refreshed = await inflight
    assert.equal(refreshed.accessToken, 'ya29.fresh-one')
    assert.equal((await auth.status()).activeAccountId, acc2.id)
    await transport.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
