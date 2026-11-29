import test from 'node:test'
import assert from 'node:assert/strict'
import {
  iterateSse, readBoundedText, proxyFromEnv, noProxyMatches,
  parseWindowsProxyServer, systemProxy, resetSystemProxyCache,
  AgyTransport,
} from '../lib/core/transport/index.js'
import { parseRetryAfterMs, statusToError, reportsContextOverflow, reportsModelCapacity } from '../lib/shared/errors.js'

function sseResponse(text) {
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text))
      controller.close()
    },
  })
  return new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
}

test('iterateSse yields data payloads and handles multi-line data', async () => {
  const response = sseResponse('data: {"a":1}\n\ndata: line1\ndata: line2\n\n: comment\nevent: message\ndata: {"b":2}\n\n')
  const events = []
  for await (const event of iterateSse(response, {})) events.push(event.data)
  assert.deepEqual(events, ['{"a":1}', 'line1\nline2', '{"b":2}'])
})

test('iterateSse flushes a trailing event without a final blank line', async () => {
  const response = sseResponse('data: last')
  const events = []
  for await (const event of iterateSse(response, {})) events.push(event.data)
  assert.deepEqual(events, ['last'])
})

test('iterateSse enforces the byte cap', async () => {
  const response = sseResponse(`data: ${'x'.repeat(5000)}\n\n`)
  await assert.rejects(
    (async () => {
      for await (const _ of iterateSse(response, { maxBytes: 100 })) {
        // consume
      }
    })(),
    (error) => error.code === 'INVALID_RESPONSE',
  )
})

test('iterateSse stops on abort', async () => {
  const controller = new AbortController()
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode('data: one\n\n'))
      // never closes
    },
  })
  const response = new Response(stream)
  const started = Date.now()
  setTimeout(() => controller.abort(), 20)
  await assert.rejects(
    (async () => {
      for await (const _ of iterateSse(response, { signal: controller.signal, idleTimeoutMs: 5000 })) {
        // consume
      }
    })(),
    (error) => error.code === 'ABORTED',
  )
  assert.ok(Date.now() - started < 1000, 'abort must not stall for idleTimeoutMs')
})

test('readBoundedText reads and caps bodies', async () => {
  assert.equal(await readBoundedText(sseResponse('hello'), 100), 'hello')
  await assert.rejects(readBoundedText(sseResponse('hello world'), 5), (error) => error.code === 'INVALID_RESPONSE')
})

test('readBoundedText aborts immediately on a stalled body and cancels the reader', async () => {
  const controller = new AbortController()
  let cancelled = false
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode('partial'))
    },
    cancel() {
      cancelled = true
    },
  })
  const response = new Response(stream)
  const started = Date.now()
  setTimeout(() => controller.abort(), 20)
  await assert.rejects(
    readBoundedText(response, 1024, controller.signal),
    (error) => error.code === 'ABORTED',
  )
  assert.ok(Date.now() - started < 500, 'readBoundedText must not hang after AbortSignal')
  assert.equal(cancelled, true)
})

test('proxyFromEnv follows the lookup order and rejects non-http schemes', () => {
  assert.equal(proxyFromEnv({ HTTPS_PROXY: 'http://127.0.0.1:7890' }), 'http://127.0.0.1:7890')
  assert.equal(proxyFromEnv({ https_proxy: 'http://127.0.0.1:7891', ALL_PROXY: 'http://127.0.0.1:7892' }), 'http://127.0.0.1:7891')
  assert.equal(proxyFromEnv({ ALL_PROXY: 'socks5://127.0.0.1:1080' }), undefined)
  assert.equal(proxyFromEnv({}), undefined)
})

test('noProxyMatches handles exact, suffix, and wildcard entries', () => {
  const env = { NO_PROXY: 'localhost,127.0.0.1,.internal.corp' }
  assert.equal(noProxyMatches('localhost', env), true)
  assert.equal(noProxyMatches('api.internal.corp', env), true)
  assert.equal(noProxyMatches('googleapis.com', env), false)
  assert.equal(noProxyMatches('anything', { NO_PROXY: '*' }), true)
  assert.equal(noProxyMatches('anything', {}), false)
})

test('parseRetryAfterMs handles seconds and HTTP dates with bounds', () => {
  assert.equal(parseRetryAfterMs('2'), 2000)
  assert.equal(parseRetryAfterMs('0'), 0)
  const now = Date.parse('2026-11-22T00:00:00Z')
  assert.equal(parseRetryAfterMs('Sat, 22 Nov 2026 00:00:10 GMT', now), 10_000)
  assert.equal(parseRetryAfterMs('not a date'), undefined)
  assert.equal(parseRetryAfterMs(null), undefined)
  assert.equal(parseRetryAfterMs('99999999'), 3_600_000)
})

test('statusToError maps the failure taxonomy', () => {
  assert.equal(statusToError(401, 'x').code, 'AUTH')
  assert.equal(statusToError(403, 'x').code, 'AUTH')
  assert.equal(statusToError(429, 'x', 1500).code, 'RATE_LIMIT')
  assert.equal(statusToError(429, 'x', 1500).providerRetryAfterMs, 1500)
  assert.equal(statusToError(503, 'x').code, 'SERVER')
  assert.equal(statusToError(400, 'x').code, 'HTTP_400')
})

test('parseWindowsProxyServer accepts host:port, URL, and per-scheme forms', () => {
  assert.equal(parseWindowsProxyServer('127.0.0.1:10808'), 'http://127.0.0.1:10808')
  assert.equal(parseWindowsProxyServer('http://127.0.0.1:10808'), 'http://127.0.0.1:10808')
  assert.equal(parseWindowsProxyServer('https=127.0.0.1:10809;http=127.0.0.1:10808'), 'http://127.0.0.1:10809')
  assert.equal(parseWindowsProxyServer('http=127.0.0.1:10808'), 'http://127.0.0.1:10808')
  assert.equal(parseWindowsProxyServer('socks=127.0.0.1:7891'), 'http://127.0.0.1:7891')
  assert.equal(parseWindowsProxyServer(''), undefined)
  assert.equal(parseWindowsProxyServer('  '), undefined)
})

test('systemProxy caches readings and honors enabled=false', () => {
  resetSystemProxyCache()
  let reads = 0
  const reader = () => {
    reads += 1
    return { enabled: true, server: '127.0.0.1:10808' }
  }
  let tick = 1000
  const now = () => tick
  assert.equal(systemProxy(reader, now), 'http://127.0.0.1:10808')
  assert.equal(systemProxy(reader, now), 'http://127.0.0.1:10808')
  assert.equal(reads, 1)
  tick += 6 * 60_000 // past the TTL
  assert.equal(systemProxy(reader, now), 'http://127.0.0.1:10808')
  assert.equal(reads, 2)

  resetSystemProxyCache()
  const disabled = systemProxy(() => ({ enabled: false }), now)
  assert.equal(disabled, undefined)

  resetSystemProxyCache()
  const missing = systemProxy(() => ({ enabled: true }), now)
  assert.equal(missing, undefined)
})

test('transport keeps caller fetch options separate from private POST headers and leaves the fetch body readable', async (t) => {
  const calls = []
  const responseText = 'data: fixture\n\n'
  const transport = new AgyTransport({
    proxyUrl: 'http://127.0.0.1:10808',
    fetchImpl: async (url, init) => {
      calls.push({ url, method: init.method, headers: new Headers(init.headers), body: init.body })
      return sseResponse(responseText)
    },
  })
  t.after(() => transport.close())

  const userInfoUrl = 'https://oauth.example.test/userinfo'
  const response = await transport.fetch(userInfoUrl, {
    method: 'GET',
    headers: new Headers({ Authorization: 'Bearer fixture-oauth-token', 'User-Agent': 'oauth-test' }),
  })
  assert.equal(response.bodyUsed, false)
  assert.equal(await response.text(), responseText)

  const privateUrl = 'https://private.example.test/v1internal:loadCodeAssist'
  const body = '{"fixture":true}'
  await transport.request({ url: privateUrl, accessToken: 'fixture-private-token', body })

  assert.equal(calls.length, 2)
  const [plain, privatePost] = calls
  assert.equal(plain.url, userInfoUrl)
  assert.equal(plain.method, 'GET')
  assert.deepEqual(Object.fromEntries(plain.headers), {
    authorization: 'Bearer fixture-oauth-token',
    'user-agent': 'oauth-test',
  })
  assert.equal(privatePost.url, privateUrl)
  assert.equal(privatePost.method, 'POST')
  assert.equal(privatePost.body, body)
  assert.equal(privatePost.headers.get('authorization'), 'Bearer fixture-private-token')
  assert.equal(privatePost.headers.get('content-type'), 'application/json')
  assert.equal(privatePost.headers.get('accept-encoding'), 'gzip')
  assert.match(privatePost.headers.get('user-agent') ?? '', /^antigravity\/cli\//)
})

test('private POST maps a body getter error without changing URL or plain fetch errors', async (t) => {
  const failure = new Error('fixture body unavailable')
  const plainFailure = new Error('fixture fetch rejected')
  const calls = []
  const transport = new AgyTransport({
    useSystemProxy: false,
    async fetchImpl(url) { calls.push(url); throw plainFailure },
  })
  t.after(() => transport.close())

  const privateInput = {
    url: 'https://private.example.test/v1internal:loadCodeAssist',
    accessToken: 'fixture-token',
    get body() { throw failure },
  }
  await assert.rejects(transport.request(privateInput), (error) => {
    assert.equal(error.code, 'TRANSPORT')
    assert.equal(error.cause, failure)
    return true
  })
  privateInput.url = 'not a URL'
  await assert.rejects(transport.request(privateInput), { code: 'INVALID_REQUEST' })
  assert.deepEqual(calls, [])

  const plainUrl = 'https://oauth.example.test/userinfo'
  await assert.rejects(transport.fetch(plainUrl), (error) => error === plainFailure)
  assert.deepEqual(calls, [plainUrl])
})

test('a stream reader failure is classified as transport, not as a stall', async () => {
  const stream = new ReadableStream({
    pull() { throw new Error('socket reset') },
  })
  const response = new Response(stream, { headers: { 'content-type': 'text/event-stream' } })
  await assert.rejects(
    (async () => { for await (const _event of iterateSse(response, {})) { /* consume */ } })(),
    (error) => error.code === 'TRANSPORT',
  )
})

test('transport refuses new work after close() so unload cannot reopen the pool', async (t) => {
  const transport = new AgyTransport({
    useSystemProxy: false,
    async fetchImpl() { return new Response('ok') },
  })
  t.after(() => transport.close())
  await transport.close()
  await assert.rejects(
    transport.request({ url: 'https://private.example.test/a', accessToken: 't', body: '{}' }),
    (error) => error.code === 'TRANSPORT',
  )
  await assert.rejects(transport.fetch('https://oauth.example.test/userinfo'), (error) => error.code === 'TRANSPORT')
})

test('close() aborts every pending request, not only the most recent ones', async () => {
  const transport = new AgyTransport({
    useSystemProxy: false,
    fetchImpl: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted by close')), { once: true })
      }),
  })
  const pending = Array.from({ length: 20 }, () =>
    transport.request({ url: 'https://private.example.test/a', accessToken: 't', body: '{}' }),
  )
  const settled = Promise.allSettled(pending)
  await new Promise((resolve) => setTimeout(resolve, 5))
  await transport.close()
  const results = await settled
  assert.equal(results.filter((result) => result.status === 'rejected').length, 20)
})

test('close() also aborts a response body that was already handed to the caller', async () => {
  const transport = new AgyTransport({
    useSystemProxy: false,
    async fetchImpl(_url, init) {
      const body = new ReadableStream({
        start(controller) {
          init.signal.addEventListener('abort', () => controller.error(new Error('aborted by close')), { once: true })
          controller.enqueue(new TextEncoder().encode('data: first\n\n'))
        },
      })
      return new Response(body, { status: 200 })
    },
  })
  const response = await transport.request({ url: 'https://private.example.test/a', accessToken: 't', body: '{}' })
  const reader = response.body.getReader()
  const first = await reader.read()
  assert.equal(first.done, false)
  await transport.close()
  await assert.rejects(reader.read())
})

test('transport falls back to the Windows system proxy when env and config name none', async () => {
  resetSystemProxyCache()
  const seenDispatchers = []
  const fetchImpl = async (_url, init) => {
    seenDispatchers.push(init?.dispatcher)
    return new Response('ok', { status: 200 })
  }
  const transport = new AgyTransport({
    fetchImpl,
    systemProxyReader: () => ({ enabled: true, server: '127.0.0.1:10808' }),
  })
  try {
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist', accessToken: 't', body: '{}' })
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist', accessToken: 't', body: '{}' })
    assert.equal(seenDispatchers.length, 2)
    // Same cached proxy config reuses one dispatcher instance.
    assert.equal(seenDispatchers[0], seenDispatchers[1])
    assert.ok(seenDispatchers[0]?.constructor?.name?.includes('ProxyAgent'))
  } finally {
    await transport.close()
    resetSystemProxyCache()
  }
})

test('transport.useSystemProxy=false ignores the Windows system proxy', async () => {
  resetSystemProxyCache()
  let sawProxy = false
  const fetchImpl = async (_url, init) => {
    sawProxy = String(init?.dispatcher?.constructor?.name ?? '').includes('ProxyAgent') || sawProxy
    return new Response('ok', { status: 200 })
  }
  const transport = new AgyTransport({
    fetchImpl,
    useSystemProxy: false,
    systemProxyReader: () => ({ enabled: true, server: '127.0.0.1:10808' }),
  })
  try {
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/v1internal:loadCodeAssist', accessToken: 't', body: '{}' })
    assert.equal(sawProxy, false)
  } finally {
    await transport.close()
    resetSystemProxyCache()
  }
})

test('overflow and capacity wording detectors', () => {
  assert.equal(reportsContextOverflow('Request context length exceeded the limit'), true)
  assert.equal(reportsContextOverflow('the input is too large for this model'), true)
  assert.equal(reportsContextOverflow('all good'), false)
  assert.equal(reportsModelCapacity('The model is currently at capacity. Try again later.'), true)
  assert.equal(reportsModelCapacity('quota exhausted for project'), false)
})

test('transport reuses distinct direct/proxy dispatchers without leaking and closes all on close()', async () => {
  resetSystemProxyCache()
  const prevNoProxy = process.env.NO_PROXY
  process.env.NO_PROXY = 'localhost'
  const seen = []
  const closed = []
  const transport = new AgyTransport({
    proxyUrl: 'http://127.0.0.1:10808',
    fetchImpl: async (_url, init) => {
      const d = init?.dispatcher
      if (d && !seen.includes(d)) {
        const mark = () => { if (!closed.includes(d)) closed.push(d) }
        const origClose = d.close
        d.close = (...args) => {
          if (typeof args[0] !== 'function') mark()
          return origClose.apply(d, args)
        }
        const origDestroy = d.destroy
        d.destroy = (...args) => {
          mark()
          return origDestroy.apply(d, args)
        }
        seen.push(d)
      }
      return new Response('ok', { status: 200 })
    },
  })
  try {
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/a', accessToken: 't', body: '{}' })
    await transport.request({ url: 'http://localhost:1234/b', accessToken: 't', body: '{}' })
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/c', accessToken: 't', body: '{}' })
    await transport.request({ url: 'http://localhost:1234/d', accessToken: 't', body: '{}' })
    // Alternation between proxy and direct keeps exactly 2 pooled dispatchers without rebuilding or closing prematurely.
    assert.equal(seen.length, 2)
    assert.equal(closed.length, 0)
  } finally {
    await transport.close()
    assert.equal(closed.length, 2)
    if (prevNoProxy === undefined) delete process.env.NO_PROXY
    else process.env.NO_PROXY = prevNoProxy
    resetSystemProxyCache()
  }
})

test('transport evicts and closes oldest dispatcher when exceeding MAX_DISPATCHERS (4)', async () => {
  resetSystemProxyCache()
  const prevProxy = process.env.HTTPS_PROXY
  const created = []
  const closed = []
  const transport = new AgyTransport({
    useSystemProxy: false,
    fetchImpl: async (_url, init) => {
      const d = init?.dispatcher
      if (d && !created.includes(d)) {
        const mark = () => { if (!closed.includes(d)) closed.push(d) }
        const origClose = d.close
        d.close = (...args) => {
          if (typeof args[0] !== 'function') mark()
          return origClose.apply(d, args)
        }
        const origDestroy = d.destroy
        d.destroy = (...args) => {
          mark()
          return origDestroy.apply(d, args)
        }
        created.push(d)
      }
      return new Response('ok', { status: 200 })
    },
  })
  try {
    // Trigger 5 distinct keys: 1 direct + 4 distinct proxy URLs.
    delete process.env.HTTPS_PROXY
    await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/0', accessToken: 't', body: '{}' })
    for (let i = 1; i <= 4; i++) {
      process.env.HTTPS_PROXY = `http://127.0.0.1:${10810 + i}`
      await transport.request({ url: 'https://daily-cloudcode-pa.googleapis.com/' + i, accessToken: 't', body: '{}' })
    }
    // Wait a tick for async void oldest.close() to run.
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(created.length, 5)
    assert.equal(closed.length, 1, 'oldest dispatcher must be evicted and closed when pool exceeds 4')
  } finally {
    await transport.close()
    assert.equal(closed.length, 5)
    if (prevProxy === undefined) delete process.env.HTTPS_PROXY
    else process.env.HTTPS_PROXY = prevProxy
    resetSystemProxyCache()
  }
})
